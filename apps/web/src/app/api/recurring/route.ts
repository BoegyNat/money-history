import { NextResponse } from "next/server";
import { and, asc, eq, gte, isNotNull, lte } from "drizzle-orm";
import { z } from "zod";
import { db, categories, recurringRules, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { getCurrentMonthKey } from "@/lib/utils";

const createRecurringSchema = z.object({
  title: z.string().trim().min(1, "กรุณากรอกชื่อรายจ่ายคงที่").max(80),
  categoryId: z.string().uuid("กรุณาเลือกหมวดหมู่"),
  expectedAmount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0"),
  owner: z.enum(["BOGIE", "KWANG", "SHARED"]).default("SHARED"),
  account: z.enum(["SCB", "KBANK", "CASH", "DIME", "OTHER"]).default("SCB"),
  dueDay: z.coerce.number().int().min(1).max(31),
  mode: z.enum(["REMIND_ONLY", "AUTO_CREATE"]).default("REMIND_ONLY"),
});

function getMonthBounds(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    year: y,
    month: m,
    lastDay,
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
  const { lastDay, from, to } = getMonthBounds(monthKey);

  const [rules, paidTxs] = await Promise.all([
    db
      .select({
        id: recurringRules.id,
        title: recurringRules.title,
        categoryId: recurringRules.categoryId,
        expectedAmount: recurringRules.expectedAmount,
        owner: recurringRules.owner,
        account: recurringRules.account,
        dueDay: recurringRules.dueDay,
        mode: recurringRules.mode,
        isActive: recurringRules.isActive,
        lastProcessedMonth: recurringRules.lastProcessedMonth,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
      })
      .from(recurringRules)
      .innerJoin(categories, eq(recurringRules.categoryId, categories.id))
      .orderBy(asc(recurringRules.isActive), asc(recurringRules.dueDay)),
    db
      .select({
        id: transactions.id,
        recurringRuleId: transactions.recurringRuleId,
        amount: transactions.amount,
        txDate: transactions.txDate,
      })
      .from(transactions)
      .where(
        and(
          isNotNull(transactions.recurringRuleId),
          gte(transactions.txDate, from),
          lte(transactions.txDate, to)
        )
      ),
  ]);

  const paidByRule = new Map(
    paidTxs
      .filter((t) => t.recurringRuleId)
      .map((t) => [t.recurringRuleId as string, t])
  );

  const now = new Date();
  const currentMonth = getCurrentMonthKey(now);
  const todayDay = now.getDate();

  const items = rules.map((r) => {
    const paidTx = paidByRule.get(r.id);
    const effectiveDueDay = Math.min(r.dueDay, lastDay);
    const dueDateStr = `${monthKey}-${String(effectiveDueDay).padStart(2, "0")}`;

    let monthStatus: "PAID" | "OVERDUE" | "DUE_TODAY" | "DUE_SOON" | "UPCOMING" =
      "UPCOMING";
    if (paidTx) {
      monthStatus = "PAID";
    } else if (monthKey < currentMonth) {
      monthStatus = "OVERDUE";
    } else if (monthKey === currentMonth) {
      const diff = effectiveDueDay - todayDay;
      if (diff < 0) monthStatus = "OVERDUE";
      else if (diff === 0) monthStatus = "DUE_TODAY";
      else if (diff <= 3) monthStatus = "DUE_SOON";
    }

    return {
      ...r,
      effectiveDueDay,
      dueDateStr,
      monthStatus,
      paidTransactionId: paidTx?.id ?? null,
      paidAmount: paidTx ? Number(paidTx.amount) : null,
      paidDate: paidTx?.txDate ?? null,
    };
  });

  const activeItems = items.filter((i) => i.isActive);
  const totalExpected = activeItems.reduce(
    (acc, i) => acc + Number(i.expectedAmount),
    0
  );
  const totalPaid = activeItems.reduce(
    (acc, i) => acc + (i.paidAmount ?? 0),
    0
  );
  const paidCount = activeItems.filter((i) => i.monthStatus === "PAID").length;

  return NextResponse.json({
    monthKey,
    summary: {
      totalActive: activeItems.length,
      paidCount,
      unpaidCount: activeItems.length - paidCount,
      totalExpected: Number(totalExpected.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
    },
    items,
  });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createRecurringSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const [created] = await db
      .insert(recurringRules)
      .values({
        title: d.title,
        categoryId: d.categoryId,
        expectedAmount: d.expectedAmount.toFixed(2),
        owner: d.owner,
        account: d.account,
        dueDay: d.dueDay,
        mode: d.mode,
      })
      .returning();

    return NextResponse.json({ rule: created }, { status: 201 });
  } catch (error) {
    console.error("Create recurring rule error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถสร้างรายจ่ายคงที่ได้" },
      { status: 500 }
    );
  }
}
