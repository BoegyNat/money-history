import { NextResponse } from "next/server";
import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, budgets, categories, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { getCurrentMonthKey } from "@/lib/utils";

const upsertBudgetSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/, "รูปแบบเดือนต้องเป็น YYYY-MM"),
  categoryId: z.string().uuid().nullable(),
  limitAmount: z.coerce.number().min(0, "งบประมาณต้องไม่ติดลบ").max(999_999_999),
});

function getMonthBounds(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    from: `${monthKey}-01`,
    to: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
    daysInMonth: lastDay,
  };
}

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const monthKey = searchParams.get("month") || getCurrentMonthKey();
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return NextResponse.json({ error: "รูปแบบเดือนไม่ถูกต้อง" }, { status: 400 });
  }

  const { from, to, daysInMonth } = getMonthBounds(monthKey);

  const [expenseCats, monthBudgets, spendRows] = await Promise.all([
    db
      .select()
      .from(categories)
      .where(
        and(eq(categories.type, "EXPENSE"), eq(categories.isArchived, false))
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name)),
    db.select().from(budgets).where(eq(budgets.monthKey, monthKey)),
    db
      .select({
        categoryId: transactions.categoryId,
        spent: sql<string>`coalesce(sum(${transactions.amount}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "EXPENSE"),
          gte(transactions.txDate, from),
          lte(transactions.txDate, to)
        )
      )
      .groupBy(transactions.categoryId),
  ]);

  const budgetByCat = new Map<string, (typeof monthBudgets)[number]>();
  let overallBudgetRow: (typeof monthBudgets)[number] | null = null;

  for (const b of monthBudgets) {
    if (b.categoryId === null) overallBudgetRow = b;
    else budgetByCat.set(b.categoryId, b);
  }

  const spentByCat = new Map<string, number>();
  let totalSpent = 0;
  for (const row of spendRows) {
    const val = Number(row.spent);
    totalSpent += val;
    if (row.categoryId) spentByCat.set(row.categoryId, val);
  }

  const items = expenseCats.map((cat) => {
    const b = budgetByCat.get(cat.id);
    const limit = b ? Number(b.limitAmount) : 0;
    const spent = spentByCat.get(cat.id) ?? 0;
    const pct = limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0;
    const status =
      limit <= 0 ? "UNSET" : pct >= 100 ? "OVER" : pct >= 80 ? "WARNING" : "SAFE";

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      categoryIcon: cat.icon,
      categoryColor: cat.color,
      budgetId: b?.id ?? null,
      limitAmount: limit,
      spentAmount: Number(spent.toFixed(2)),
      remainingAmount: Number((limit - spent).toFixed(2)),
      usedPercent: pct,
      status,
    };
  });

  const sumOfCategoryLimits = items.reduce((acc, i) => acc + i.limitAmount, 0);
  const overallLimit = overallBudgetRow
    ? Number(overallBudgetRow.limitAmount)
    : sumOfCategoryLimits;
  const overallPct =
    overallLimit > 0 ? Math.round((totalSpent / overallLimit) * 1000) / 10 : 0;
  const overallStatus =
    overallLimit <= 0
      ? "UNSET"
      : overallPct >= 100
        ? "OVER"
        : overallPct >= 80
          ? "WARNING"
          : "SAFE";

  // Remaining days in this calendar month for daily safe-to-spend metric
  const now = new Date();
  const currentKey = getCurrentMonthKey(now);
  const remainingDays =
    monthKey === currentKey
      ? Math.max(1, daysInMonth - now.getDate() + 1)
      : monthKey > currentKey
        ? daysInMonth
        : 0;
  const overallRemaining = Number((overallLimit - totalSpent).toFixed(2));
  const dailySafeAllowance =
    remainingDays > 0 && overallLimit > 0
      ? Number((Math.max(0, overallRemaining) / remainingDays).toFixed(2))
      : 0;

  return NextResponse.json({
    monthKey,
    overall: {
      budgetId: overallBudgetRow?.id ?? null,
      hasExplicitLimit: overallBudgetRow !== null,
      limitAmount: Number(overallLimit.toFixed(2)),
      sumOfCategoryLimits: Number(sumOfCategoryLimits.toFixed(2)),
      spentAmount: Number(totalSpent.toFixed(2)),
      remainingAmount: overallRemaining,
      usedPercent: overallPct,
      status: overallStatus,
      remainingDays,
      dailySafeAllowance,
    },
    items,
  });
}

export async function PUT(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = upsertBudgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const { monthKey, categoryId, limitAmount } = parsed.data;

    // Delete budget row if set to 0
    if (limitAmount === 0) {
      await db
        .delete(budgets)
        .where(
          categoryId === null
            ? and(eq(budgets.monthKey, monthKey), isNull(budgets.categoryId))
            : and(
                eq(budgets.monthKey, monthKey),
                eq(budgets.categoryId, categoryId)
              )
        );
      return NextResponse.json({ ok: true, deleted: true });
    }

    const existing = await db
      .select()
      .from(budgets)
      .where(
        categoryId === null
          ? and(eq(budgets.monthKey, monthKey), isNull(budgets.categoryId))
          : and(
              eq(budgets.monthKey, monthKey),
              eq(budgets.categoryId, categoryId)
            )
      )
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(budgets)
        .set({
          limitAmount: limitAmount.toFixed(2),
          alert80Sent: false,
          alert100Sent: false,
          updatedAt: new Date(),
        })
        .where(eq(budgets.id, existing[0].id))
        .returning();
      return NextResponse.json({ ok: true, budget: updated });
    }

    const [created] = await db
      .insert(budgets)
      .values({
        monthKey,
        categoryId,
        limitAmount: limitAmount.toFixed(2),
      })
      .returning();

    return NextResponse.json({ ok: true, budget: created }, { status: 201 });
  } catch (error) {
    console.error("Upsert budget error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถบันทึกงบประมาณได้" },
      { status: 500 }
    );
  }
}
