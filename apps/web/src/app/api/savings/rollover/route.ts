import { NextResponse } from "next/server";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, savingsLedger, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { getCurrentMonthKey } from "@/lib/utils";

const executeRolloverSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  goalId: z.string().uuid("กรุณาเลือกเป้าหมายเงินออม Dime"),
  direction: z.enum(["ROLLOVER_IN", "ROLLOVER_OUT"]),
  amount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0"),
  reason: z.string().trim().max(250).optional().default(""),
});

function getMonthBounds(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    from: `${monthKey}-01`,
    to: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
}

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const monthKey = searchParams.get("month") || getCurrentMonthKey();
  const { from, to } = getMonthBounds(monthKey);

  const [txAgg, monthLedger] = await Promise.all([
    db
      .select({
        type: transactions.type,
        total: sql<string>`coalesce(sum(${transactions.amount}), 0)`,
      })
      .from(transactions)
      .where(and(gte(transactions.txDate, from), lte(transactions.txDate, to)))
      .groupBy(transactions.type),
    db
      .select()
      .from(savingsLedger)
      .where(eq(savingsLedger.monthKey, monthKey)),
  ]);

  let totalIncome = 0;
  let totalExpense = 0;
  for (const r of txAgg) {
    if (r.type === "INCOME") totalIncome = Number(r.total);
    if (r.type === "EXPENSE") totalExpense = Number(r.total);
  }

  let depositedThisMonth = 0;
  let withdrawnThisMonth = 0;
  let alreadyRolledOver = false;

  for (const l of monthLedger) {
    const amt = Number(l.amount);
    if (l.entryType === "DEPOSIT" || l.entryType === "ROLLOVER_IN") {
      depositedThisMonth += amt;
    } else {
      withdrawnThisMonth += amt;
    }
    if (l.entryType === "ROLLOVER_IN" || l.entryType === "ROLLOVER_OUT") {
      alreadyRolledOver = true;
    }
  }

  const netSavedThisMonth = depositedThisMonth - withdrawnThisMonth;
  // Remaining cashflow after income, personal expenses, and savings already set aside
  const remainingCashflow = Number(
    (totalIncome - totalExpense - netSavedThisMonth).toFixed(2)
  );

  return NextResponse.json({
    monthKey,
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpense: Number(totalExpense.toFixed(2)),
    netSavedThisMonth: Number(netSavedThisMonth.toFixed(2)),
    remainingCashflow,
    suggestedDirection:
      remainingCashflow > 0
        ? "ROLLOVER_IN"
        : remainingCashflow < 0
          ? "ROLLOVER_OUT"
          : "BALANCED",
    alreadyRolledOver,
  });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = executeRolloverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const { to } = getMonthBounds(d.monthKey);
  const today = new Date().toISOString().slice(0, 10);
  const entryDate = today.startsWith(d.monthKey) ? today : to;

  const defaultReason =
    d.direction === "ROLLOVER_IN"
      ? `ปิดงบสิ้นเดือน ${d.monthKey} — โอนเงินเหลือเข้าออม Dime`
      : `ปิดงบสิ้นเดือน ${d.monthKey} — ถอนเงินออม Dime ชดเชยยอดติดลบ`;

  const [entry] = await db
    .insert(savingsLedger)
    .values({
      goalId: d.goalId,
      entryType: d.direction,
      amount: d.amount.toFixed(2),
      entryDate,
      monthKey: d.monthKey,
      reason: d.reason || defaultReason,
      createdBy: authUser.id,
    })
    .returning();

  return NextResponse.json({ ok: true, entry }, { status: 201 });
}
