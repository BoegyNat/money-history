import { NextResponse } from "next/server";
import { and, count, eq, gte, isNotNull, lte, or } from "drizzle-orm";
import {
  db,
  recurringRules,
  savingsLedger,
  slipInbox,
  transactions,
  users,
} from "@/db";
import {
  checkAndTriggerBudgetAlerts,
  dispatchToHousehold,
} from "@/lib/notifications";
import { shiftMonthKey } from "@/lib/constants";
import { formatBaht } from "@/lib/utils";

function getBangkokDateParts(overrideDate?: string | null) {
  if (overrideDate && /^\d{4}-\d{2}-\d{2}$/.test(overrideDate)) {
    const [y, m, d] = overrideDate.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      year: y,
      month: m,
      day: d,
      dayOfWeek: dt.getUTCDay(), // 0 = Sunday
      lastDay,
      dateStr: overrideDate,
      monthKey: overrideDate.slice(0, 7),
    };
  }

  const ict = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const year = ict.getUTCFullYear();
  const month = ict.getUTCMonth() + 1;
  const day = ict.getUTCDate();
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const dateStr = `${monthKey}-${String(day).padStart(2, "0")}`;
  return {
    year,
    month,
    day,
    dayOfWeek: ict.getUTCDay(),
    lastDay,
    dateStr,
    monthKey,
  };
}

export async function POST(request: Request) {
  const expectedSecret =
    process.env.CRON_SECRET ?? "dev-cron-shared-secret";
  const providedHeader =
    request.headers.get("x-cron-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (providedHeader !== expectedSecret) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const slot = searchParams.get("slot") ?? "all"; // morning | evening | all
  const overrideDate = searchParams.get("date"); // optional YYYY-MM-DD for testing
  const now = getBangkokDateParts(overrideDate);

  const report = {
    slot,
    date: now.dateStr,
    recurringAutoCreated: 0,
    recurringReminded: 0,
    slipInboxReminded: false,
    savingsStartMonthReminded: false,
    rolloverReminded: false,
    weeklyDigestSent: false,
    monthlyDigestSent: false,
    ocrKeepWarmOk: false,
  };

  // 1. Morning Tasks (08:00 ICT): Recurring bills, 1st-of-month Dime savings & Monthly Digest
  if (slot === "morning" || slot === "all") {
    const activeRules = await db
      .select()
      .from(recurringRules)
      .where(eq(recurringRules.isActive, true));

    const monthFrom = `${now.monthKey}-01`;
    const monthTo = `${now.monthKey}-${String(now.lastDay).padStart(2, "0")}`;
    const paidTxs = await db
      .select({ recurringRuleId: transactions.recurringRuleId })
      .from(transactions)
      .where(
        and(
          isNotNull(transactions.recurringRuleId),
          gte(transactions.txDate, monthFrom),
          lte(transactions.txDate, monthTo)
        )
      );
    const paidSet = new Set(
      paidTxs.map((t) => t.recurringRuleId).filter(Boolean)
    );

    const adminUserRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, "ADMIN"))
      .limit(1);
    const systemCreatorId = adminUserRows[0]?.id;

    for (const rule of activeRules) {
      if (paidSet.has(rule.id)) continue;
      const effDue = Math.min(rule.dueDay, now.lastDay);
      const diffDays = effDue - now.day;

      if (
        rule.mode === "AUTO_CREATE" &&
        diffDays === 0 &&
        rule.lastProcessedMonth !== now.monthKey &&
        systemCreatorId
      ) {
        await db.transaction(async (tx) => {
          await tx.insert(transactions).values({
            type: "EXPENSE",
            amount: rule.expectedAmount,
            txDate: now.dateStr,
            txTime: "08:00:00",
            title: rule.title,
            note: `สร้างอัตโนมัติจากรายจ่ายคงที่ประจำเดือน ${now.monthKey}`,
            categoryId: rule.categoryId,
            owner: rule.owner,
            account: rule.account,
            recurringRuleId: rule.id,
            createdBy: systemCreatorId,
            source: "RECURRING",
          });
          await tx
            .update(recurringRules)
            .set({ lastProcessedMonth: now.monthKey })
            .where(eq(recurringRules.id, rule.id));
        });

        await checkAndTriggerBudgetAlerts(now.monthKey, rule.categoryId);
        await dispatchToHousehold({
          type: "RECURRING",
          title: `บันทึกรายจ่ายคงที่อัตโนมัติ: ${rule.title}`,
          body: `ยอด ${formatBaht(rule.expectedAmount)} ถูกบันทึกเข้าเดือน ${now.monthKey} แล้ว`,
          actionUrl: "/recurring",
          dedupKeyPrefix: `rec_auto:${now.monthKey}:${rule.id}`,
        });
        report.recurringAutoCreated++;
      } else if (diffDays === 0 || diffDays === 3) {
        await dispatchToHousehold({
          type: "RECURRING",
          title:
            diffDays === 0
              ? `ครบกำหนดจ่ายวันนี้: ${rule.title}`
              : `อีก 3 วันครบกำหนด: ${rule.title}`,
          body: `ยอดประมาณ ${formatBaht(rule.expectedAmount)} (ครบกำหนดวันที่ ${effDue})`,
          actionUrl: "/recurring",
          dedupKeyPrefix: `rec_rem:${now.monthKey}:${rule.id}:d${diffDays}`,
        });
        report.recurringReminded++;
      }
    }

    // 1st of the Month: Dime Savings Deduction Reminder + Previous Month Digest
    if (now.day === 1) {
      await dispatchToHousehold({
        type: "SAVINGS",
        title: "ต้นเดือนแล้ว! อย่าลืมหักเงินออมเข้า Dime",
        body: `เริ่มต้นเดือน ${now.monthKey} ด้วยการหักเงินออมจากเงินเดือนเข้ากระปุก Dime ตามเป้าหมาย`,
        actionUrl: "/savings",
        dedupKeyPrefix: `savings_start:${now.monthKey}`,
      });
      report.savingsStartMonthReminded = true;

      const prevMonth = shiftMonthKey(now.monthKey, -1);
      const [py, pm] = prevMonth.split("-").map(Number);
      const prevLast = new Date(py, pm, 0).getDate();
      const prevTxs = await db
        .select({ type: transactions.type, amount: transactions.amount })
        .from(transactions)
        .where(
          and(
            gte(transactions.txDate, `${prevMonth}-01`),
            lte(
              transactions.txDate,
              `${prevMonth}-${String(prevLast).padStart(2, "0")}`
            )
          )
        );
      let inc = 0;
      let exp = 0;
      for (const t of prevTxs) {
        if (t.type === "INCOME") inc += Number(t.amount);
        if (t.type === "EXPENSE") exp += Number(t.amount);
      }

      await dispatchToHousehold({
        type: "DIGEST",
        title: `สรุปการเงินประจำเดือน ${prevMonth}`,
        body: `รายรับ ${formatBaht(inc)} · รายจ่าย ${formatBaht(exp)} · สุทธิ ${formatBaht(inc - exp, true)}`,
        actionUrl: "/",
        dedupKeyPrefix: `digest_month:${prevMonth}`,
      });
      report.monthlyDigestSent = true;
    }
  }

  // 2. Evening Tasks (20:30 ICT): Slip Inbox Backlog, Month-End Rollover, Sunday Weekly Digest
  if (slot === "evening" || slot === "all") {
    const pendingRows = await db
      .select({ total: count() })
      .from(slipInbox)
      .where(eq(slipInbox.status, "PENDING_REVIEW"));
    const pendingSlips = pendingRows[0]?.total ?? 0;

    if (pendingSlips > 0) {
      await dispatchToHousehold({
        type: "SLIP_INBOX",
        title: `มีสลิปรอตรวจยืนยัน ${pendingSlips} ใบใน Slip Inbox`,
        body: "เข้ามาตรวจและกด Confirm All เพื่อให้กราฟและงบประมาณอัปเดตล่าสุด",
        actionUrl: "/inbox",
        dedupKeyPrefix: `slip_backlog:${now.dateStr}`,
      });
      report.slipInboxReminded = true;
    }

    // Last 2 days of month: Month-End Rollover Reminder (if not rolled over yet)
    if (now.day >= now.lastDay - 1) {
      const rolledRows = await db
        .select({ id: savingsLedger.id })
        .from(savingsLedger)
        .where(
          and(
            eq(savingsLedger.monthKey, now.monthKey),
            or(
              eq(savingsLedger.entryType, "ROLLOVER_IN"),
              eq(savingsLedger.entryType, "ROLLOVER_OUT")
            )
          )
        )
        .limit(1);

      if (rolledRows.length === 0) {
        await dispatchToHousehold({
          type: "ROLLOVER",
          title: `ใกล้สิ้นเดือน ${now.monthKey} แล้ว — พร้อมปิดงบเข้า Dime`,
          body: "ตรวจสอบยอดคงเหลือสิ้นเดือนเพื่อโอนเงินเหลือเข้ากระปุกออม Dime หรือถอนชดเชย",
          actionUrl: "/savings",
          dedupKeyPrefix: `rollover_rem:${now.monthKey}:${now.day}`,
        });
        report.rolloverReminded = true;
      }
    }

    // Sunday evening: Weekly Digest (last 7 days)
    if (now.dayOfWeek === 0) {
      const startDt = new Date(Date.UTC(now.year, now.month - 1, now.day - 6));
      const startStr = startDt.toISOString().slice(0, 10);
      const weekTxs = await db
        .select({
          type: transactions.type,
          amount: transactions.amount,
          owner: transactions.owner,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.type, "EXPENSE"),
            gte(transactions.txDate, startStr),
            lte(transactions.txDate, now.dateStr)
          )
        );
      let total = 0;
      let bogie = 0;
      let kwang = 0;
      for (const t of weekTxs) {
        const a = Number(t.amount);
        total += a;
        if (t.owner === "BOGIE") bogie += a;
        if (t.owner === "KWANG") kwang += a;
      }
      await dispatchToHousehold({
        type: "DIGEST",
        title: `สรุปรายจ่ายสัปดาห์นี้ (${startStr} – ${now.dateStr})`,
        body: `รวม ${formatBaht(total)} (โบกี้ ${formatBaht(bogie)} · กวาง ${formatBaht(kwang)})`,
        actionUrl: "/",
        dedupKeyPrefix: `digest_week:${now.dateStr}`,
      });
      report.weeklyDigestSent = true;
    }
  }

  // 3. Keep Hugging Face Spaces OCR warm (prevent 48-hour sleep)
  const ocrUrl = process.env.OCR_SERVICE_URL;
  if (ocrUrl) {
    try {
      const ping = await fetch(`${ocrUrl.replace(/\/$/, "")}/health`, {
        signal: AbortSignal.timeout(8_000),
      });
      report.ocrKeepWarmOk = ping.ok;
    } catch {
      report.ocrKeepWarmOk = false;
    }
  }

  return NextResponse.json({ ok: true, report });
}
