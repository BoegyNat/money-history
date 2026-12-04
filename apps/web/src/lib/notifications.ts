import * as webpush from "web-push";
import { and, eq, gte, isNull, lte, ne, sql } from "drizzle-orm";
import {
  db,
  budgets,
  categories,
  notifications,
  pushSubscriptions,
  users,
  DEFAULT_NOTIFICATION_PREFS,
  type NotificationPreferences,
  type NotificationType,
} from "@/db";
import { formatBaht } from "@/lib/utils";

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:money-history@localhost";
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  vapidConfigured = true;
  return true;
}

function isInQuietHours(prefs: NotificationPreferences, now = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  // Convert to Bangkok ICT (UTC+7)
  const ict = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const currMins = ict.getUTCHours() * 60 + ict.getUTCMinutes();

  const [sh, sm] = prefs.quietHoursStart.split(":").map(Number);
  const [eh, em] = prefs.quietHoursEnd.split(":").map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return false;

  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;

  if (startMins <= endMins) {
    return currMins >= startMins && currMins < endMins;
  }
  // Crosses midnight e.g. 22:30 -> 07:30
  return currMins >= startMins || currMins < endMins;
}

function isTypeEnabled(
  type: NotificationType,
  prefs: NotificationPreferences
): boolean {
  switch (type) {
    case "BUDGET":
      return prefs.budgetAlerts;
    case "RECURRING":
      return prefs.recurringReminders;
    case "SLIP_INBOX":
      return prefs.slipInboxReminders;
    case "SAVINGS":
      return prefs.savingsReminders;
    case "ROLLOVER":
      return prefs.rolloverReminders;
    case "PARTNER":
      return prefs.partnerActivity;
    case "DIGEST":
      return prefs.weeklyDigest || prefs.monthlyDigest;
    default:
      return true;
  }
}

export async function dispatchNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl?: string;
  dedupKey?: string;
  forcePush?: boolean;
}): Promise<{ created: boolean; pushedCount: number }> {
  const userRows = await db
    .select({
      id: users.id,
      notificationPrefs: users.notificationPrefs,
    })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);

  if (userRows.length === 0) return { created: false, pushedCount: 0 };

  const prefs: NotificationPreferences = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(userRows[0].notificationPrefs ?? {}),
  };

  if (!params.forcePush && !isTypeEnabled(params.type, prefs)) {
    return { created: false, pushedCount: 0 };
  }

  // Insert in-app notification with dedupKey idempotency
  const inserted = await db
    .insert(notifications)
    .values({
      userId: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      actionUrl: params.actionUrl ?? "/",
      dedupKey: params.dedupKey ?? null,
    })
    .onConflictDoNothing({ target: notifications.dedupKey })
    .returning({ id: notifications.id });

  if (inserted.length === 0) {
    // Already sent with this dedupKey
    return { created: false, pushedCount: 0 };
  }

  // Skip audible Web Push during quiet hours (still preserved in Notification Center!)
  if (!params.forcePush && isInQuietHours(prefs)) {
    return { created: true, pushedCount: 0 };
  }

  if (!ensureVapidConfigured()) {
    return { created: true, pushedCount: 0 };
  }

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, params.userId));

  let pushedCount = 0;
  const payload = JSON.stringify({
    title: params.title,
    body: params.body,
    url: params.actionUrl ?? "/",
    tag: params.dedupKey ?? params.type,
  });

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payload
      );
      pushedCount++;
    } catch (err: unknown) {
      const statusCode =
        typeof err === "object" && err !== null && "statusCode" in err
          ? (err as { statusCode?: number }).statusCode
          : undefined;
      // Remove dead/unsubscribed endpoints automatically
      if (statusCode === 404 || statusCode === 410) {
        await db
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.id, sub.id))
          .catch(() => {});
      }
    }
  }

  return { created: true, pushedCount };
}

export async function dispatchToHousehold(params: {
  type: NotificationType;
  title: string;
  body: string;
  actionUrl?: string;
  dedupKeyPrefix?: string;
  excludeUserId?: string;
}): Promise<{ createdCount: number; pushedCount: number }> {
  const allUsers = params.excludeUserId
    ? await db
        .select({ id: users.id })
        .from(users)
        .where(ne(users.id, params.excludeUserId))
    : await db.select({ id: users.id }).from(users);

  let createdCount = 0;
  let pushedCount = 0;

  for (const u of allUsers) {
    const res = await dispatchNotification({
      userId: u.id,
      type: params.type,
      title: params.title,
      body: params.body,
      actionUrl: params.actionUrl,
      dedupKey: params.dedupKeyPrefix
        ? `${params.dedupKeyPrefix}:${u.id}`
        : undefined,
    });
    if (res.created) createdCount++;
    pushedCount += res.pushedCount;
  }

  return { createdCount, pushedCount };
}

/**
 * Real-time Budget Alert trigger called after any EXPENSE is created.
 * Checks both the specific category budget and the overall monthly budget (80% & 100%).
 */
export async function checkAndTriggerBudgetAlerts(
  monthKey: string,
  categoryId: string | null
): Promise<void> {
  try {
    const [y, m] = monthKey.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const from = `${monthKey}-01`;
    const to = `${monthKey}-${String(lastDay).padStart(2, "0")}`;

    const targets: Array<{ catId: string | null; label: string }> = [
      { catId: null, label: "งบรวมทั้งเดือน" },
    ];

    if (categoryId) {
      const catRows = await db
        .select({ name: categories.name })
        .from(categories)
        .where(eq(categories.id, categoryId))
        .limit(1);
      if (catRows.length > 0) {
        targets.push({ catId: categoryId, label: `หมวด "${catRows[0].name}"` });
      }
    }

    for (const target of targets) {
      const budgetRows = await db
        .select()
        .from(budgets)
        .where(
          target.catId === null
            ? and(eq(budgets.monthKey, monthKey), isNull(budgets.categoryId))
            : and(
                eq(budgets.monthKey, monthKey),
                eq(budgets.categoryId, target.catId)
              )
        )
        .limit(1);

      if (budgetRows.length === 0) continue;
      const b = budgetRows[0];
      const limit = Number(b.limitAmount);
      if (limit <= 0) continue;

      // Lazy import transactions to avoid circular deps
      const { transactions } = await import("@/db");
      const sumRows = await db
        .select({
          spent: sql<string>`coalesce(sum(${transactions.amount}), 0)`,
        })
        .from(transactions)
        .where(
          target.catId === null
            ? and(
                eq(transactions.type, "EXPENSE"),
                gte(transactions.txDate, from),
                lte(transactions.txDate, to)
              )
            : and(
                eq(transactions.type, "EXPENSE"),
                eq(transactions.categoryId, target.catId),
                gte(transactions.txDate, from),
                lte(transactions.txDate, to)
              )
        );

      const spent = Number(sumRows[0]?.spent ?? 0);
      const pct = Math.round((spent / limit) * 100);
      const scopeKey = target.catId ?? "overall";

      if (pct >= 100 && !b.alert100Sent) {
        await db
          .update(budgets)
          .set({ alert80Sent: true, alert100Sent: true, updatedAt: new Date() })
          .where(eq(budgets.id, b.id));

        await dispatchToHousehold({
          type: "BUDGET",
          title:
            pct > 100
              ? `เกินงบแล้ว! ${target.label} (${pct}%)`
              : `ใช้ครบงบ 100%! ${target.label}`,
          body: `ใช้ไปแล้ว ${formatBaht(spent)} จากงบ ${formatBaht(limit)} ในเดือน ${monthKey}`,
          actionUrl: "/budgets",
          dedupKeyPrefix: `budget100:${monthKey}:${scopeKey}`,
        });
      } else if (pct >= 80 && !b.alert80Sent) {
        await db
          .update(budgets)
          .set({ alert80Sent: true, updatedAt: new Date() })
          .where(eq(budgets.id, b.id));

        await dispatchToHousehold({
          type: "BUDGET",
          title: `ใกล้เกินงบ (${pct}%) — ${target.label}`,
          body: `ใช้ไปแล้ว ${formatBaht(spent)} จากงบ ${formatBaht(limit)} เหลืออีก ${formatBaht(limit - spent)}`,
          actionUrl: "/budgets",
          dedupKeyPrefix: `budget80:${monthKey}:${scopeKey}`,
        });
      }
    }
  } catch (err) {
    console.error("checkAndTriggerBudgetAlerts error:", err);
  }
}

/**
 * Notify the partner when a large expense is logged or savings are withdrawn.
 */
export async function notifyPartnerLargeExpense(params: {
  actorId: string;
  actorName: string;
  title: string;
  amount: number;
  txId: string;
}): Promise<void> {
  try {
    const partners = await db
      .select({
        id: users.id,
        notificationPrefs: users.notificationPrefs,
      })
      .from(users)
      .where(ne(users.id, params.actorId));

    for (const p of partners) {
      const prefs: NotificationPreferences = {
        ...DEFAULT_NOTIFICATION_PREFS,
        ...(p.notificationPrefs ?? {}),
      };
      if (
        prefs.partnerActivity &&
        params.amount >= prefs.partnerLargeTxThreshold
      ) {
        await dispatchNotification({
          userId: p.id,
          type: "PARTNER",
          title: `${params.actorName} บันทึกรายการใหญ่ ${formatBaht(params.amount)}`,
          body: params.title,
          actionUrl: "/transactions",
          dedupKey: `partner_tx:${params.txId}:${p.id}`,
        });
      }
    }
  } catch (err) {
    console.error("notifyPartnerLargeExpense error:", err);
  }
}
