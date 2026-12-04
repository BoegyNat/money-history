import { NextResponse } from "next/server";
import { count, eq } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  pushSubscriptions,
  users,
  DEFAULT_NOTIFICATION_PREFS,
} from "@/db";
import { getRequestUser } from "@/lib/auth";

const prefsSchema = z.object({
  budgetAlerts: z.boolean().optional(),
  recurringReminders: z.boolean().optional(),
  slipInboxReminders: z.boolean().optional(),
  savingsReminders: z.boolean().optional(),
  rolloverReminders: z.boolean().optional(),
  partnerActivity: z.boolean().optional(),
  partnerLargeTxThreshold: z.coerce.number().min(0).max(9_999_999).optional(),
  weeklyDigest: z.boolean().optional(),
  monthlyDigest: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [userRows, subCountRows] = await Promise.all([
    db
      .select({ notificationPrefs: users.notificationPrefs })
      .from(users)
      .where(eq(users.id, authUser.id))
      .limit(1),
    db
      .select({ total: count() })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, authUser.id)),
  ]);

  const prefs = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(userRows[0]?.notificationPrefs ?? {}),
  };

  return NextResponse.json({
    preferences: prefs,
    subscribedDevices: subCountRows[0]?.total ?? 0,
    vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
  });
}

export async function PATCH(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = prefsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "ข้อมูลตั้งค่าไม่ถูกต้อง" }, { status: 400 });
  }

  const currentRows = await db
    .select({ notificationPrefs: users.notificationPrefs })
    .from(users)
    .where(eq(users.id, authUser.id))
    .limit(1);

  const merged = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(currentRows[0]?.notificationPrefs ?? {}),
    ...parsed.data,
  };

  await db
    .update(users)
    .set({ notificationPrefs: merged })
    .where(eq(users.id, authUser.id));

  return NextResponse.json({ ok: true, preferences: merged });
}
