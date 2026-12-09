import { NextResponse } from "next/server";
import { and, asc, count, desc, eq, gte, lte, sql } from "drizzle-orm";
import {
  db,
  budgets,
  categories,
  savingsLedger,
  slipInbox,
  transactions,
  type AccountType,
  type OwnerType,
} from "@/db";
import { getRequestUser } from "@/lib/auth";
import { getLocalDateString, shiftMonthKey } from "@/lib/constants";
import { getCurrentMonthKey } from "@/lib/utils";

type PeriodType = "day" | "month" | "year";

function getPeriodRange(period: PeriodType, dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);

  if (period === "day") {
    const prevDate = new Date(y, m - 1, d - 1);
    const prevStr = getLocalDateString(prevDate);
    return {
      from: dateStr,
      to: dateStr,
      prevFrom: prevStr,
      prevTo: prevStr,
      budgetMonthKey: dateStr.slice(0, 7),
    };
  }

  if (period === "year") {
    const prevY = y - 1;
    const now = new Date();
    const budgetMonthKey =
      y === now.getFullYear() ? getCurrentMonthKey(now) : `${y}-12`;
    return {
      from: `${y}-01-01`,
      to: `${y}-12-31`,
      prevFrom: `${prevY}-01-01`,
      prevTo: `${prevY}-12-31`,
      budgetMonthKey,
    };
  }

  // month
  const mk = `${y}-${String(m).padStart(2, "0")}`;
  const lastDay = new Date(y, m, 0).getDate();
  const prevMk = shiftMonthKey(mk, -1);
  const [py, pm] = prevMk.split("-").map(Number);
  const prevLastDay = new Date(py, pm, 0).getDate();

  return {
    from: `${mk}-01`,
    to: `${mk}-${String(lastDay).padStart(2, "0")}`,
    prevFrom: `${prevMk}-01`,
    prevTo: `${prevMk}-${String(prevLastDay).padStart(2, "0")}`,
    budgetMonthKey: mk,
  };
}

function pctChange(curr: number, prev: number): number | null {
  if (prev === 0) return curr === 0 ? 0 : null;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const periodParam = searchParams.get("period");
  const period: PeriodType =
    periodParam === "day" || periodParam === "year" ? periodParam : "month";
  const dateParam = searchParams.get("date");
  const dateStr =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : getLocalDateString();

  const range = getPeriodRange(period, dateStr);
  const [by, bm] = range.budgetMonthKey.split("-").map(Number);
  const budgetDaysInMonth = new Date(by, bm, 0).getDate();
  const budgetMonthFrom = `${range.budgetMonthKey}-01`;
  const budgetMonthTo = `${range.budgetMonthKey}-${String(budgetDaysInMonth).padStart(2, "0")}`;

  const [
    periodTxs,
    prevTxs,
    allSavings,
    pendingReimbRows,
    pendingSlipsRows,
    monthBudgetRows,
    activeExpenseCats,
    budgetMonthSpendRows,
  ] = await Promise.all([
    db
      .select({
        id: transactions.id,
        type: transactions.type,
        amount: transactions.amount,
        txDate: transactions.txDate,
        txTime: transactions.txTime,
        title: transactions.title,
        note: transactions.note,
        categoryId: transactions.categoryId,
        owner: transactions.owner,
        account: transactions.account,
        reimbursementStatus: transactions.reimbursementStatus,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
      })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(gte(transactions.txDate, range.from), lte(transactions.txDate, range.to))
      )
      .orderBy(desc(transactions.txDate), desc(transactions.txTime)),
    db
      .select({
        type: transactions.type,
        amount: transactions.amount,
      })
      .from(transactions)
      .where(
        and(
          gte(transactions.txDate, range.prevFrom),
          lte(transactions.txDate, range.prevTo)
        )
      ),
    db.select().from(savingsLedger),
    db
      .select({ amount: transactions.amount })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "REIMBURSABLE"),
          eq(transactions.reimbursementStatus, "PENDING")
        )
      ),
    db
      .select({ total: count() })
      .from(slipInbox)
      .where(eq(slipInbox.status, "PENDING_REVIEW")),
    db
      .select()
      .from(budgets)
      .where(eq(budgets.monthKey, range.budgetMonthKey)),
    db
      .select()
      .from(categories)
      .where(
        and(eq(categories.type, "EXPENSE"), eq(categories.isArchived, false))
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name)),
    db
      .select({
        categoryId: transactions.categoryId,
        spent: sql<string>`coalesce(sum(${transactions.amount}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "EXPENSE"),
          gte(transactions.txDate, budgetMonthFrom),
          lte(transactions.txDate, budgetMonthTo)
        )
      )
      .groupBy(transactions.categoryId),
  ]);

  let totalIncome = 0;
  let totalExpense = 0;

  const catTotals = new Map<
    string,
    {
      categoryId: string;
      name: string;
      icon: string;
      color: string;
      amount: number;
      txCount: number;
    }
  >();

  const personTotals: Record<
    OwnerType,
    { owner: OwnerType; expense: number; income: number; txCount: number }
  > = {
    BOGIE: { owner: "BOGIE", expense: 0, income: 0, txCount: 0 },
    KWANG: { owner: "KWANG", expense: 0, income: 0, txCount: 0 },
    SHARED: { owner: "SHARED", expense: 0, income: 0, txCount: 0 },
  };

  const accountTotals: Record<
    AccountType,
    { account: AccountType; expense: number; txCount: number }
  > = {
    SCB: { account: "SCB", expense: 0, txCount: 0 },
    KBANK: { account: "KBANK", expense: 0, txCount: 0 },
    CASH: { account: "CASH", expense: 0, txCount: 0 },
    DIME: { account: "DIME", expense: 0, txCount: 0 },
    OTHER: { account: "OTHER", expense: 0, txCount: 0 },
  };

  for (const tx of periodTxs) {
    const amt = Number(tx.amount);
    if (tx.type === "INCOME") {
      totalIncome += amt;
      personTotals[tx.owner].income += amt;
      personTotals[tx.owner].txCount += 1;
    } else if (tx.type === "EXPENSE") {
      totalExpense += amt;
      personTotals[tx.owner].expense += amt;
      personTotals[tx.owner].txCount += 1;
      accountTotals[tx.account].expense += amt;
      accountTotals[tx.account].txCount += 1;

      const cid = tx.categoryId ?? "uncategorized";
      const existing = catTotals.get(cid) ?? {
        categoryId: cid,
        name: tx.categoryName ?? "ไม่ระบุหมวดหมู่",
        icon: tx.categoryIcon ?? "Tag",
        color: tx.categoryColor ?? "#94a3b8",
        amount: 0,
        txCount: 0,
      };
      existing.amount += amt;
      existing.txCount += 1;
      catTotals.set(cid, existing);
    }
  }

  let prevIncome = 0;
  let prevExpense = 0;
  for (const tx of prevTxs) {
    const amt = Number(tx.amount);
    if (tx.type === "INCOME") prevIncome += amt;
    else if (tx.type === "EXPENSE") prevExpense += amt;
  }

  // Savings KPIs (Total Dime Balance + Period Net Savings)
  let dimeTotalBalance = 0;
  let periodNetSavings = 0;
  for (const s of allSavings) {
    const amt = Number(s.amount);
    const signed =
      s.entryType === "DEPOSIT" || s.entryType === "ROLLOVER_IN" ? amt : -amt;
    dimeTotalBalance += signed;
    if (s.entryDate >= range.from && s.entryDate <= range.to) {
      periodNetSavings += signed;
    }
  }

  const pendingReimbursement = pendingReimbRows.reduce(
    (acc, r) => acc + Number(r.amount),
    0
  );

  // Build Monthly Budget Health & Per-Category Pace Overview
  const budgetLimitByCat = new Map<string, number>();
  let explicitOverallLimit: number | null = null;
  for (const b of monthBudgetRows) {
    if (b.categoryId === null) explicitOverallLimit = Number(b.limitAmount);
    else budgetLimitByCat.set(b.categoryId, Number(b.limitAmount));
  }

  const budgetMonthSpentByCat = new Map<string, number>();
  let budgetMonthTotalSpent = 0;
  for (const row of budgetMonthSpendRows) {
    const val = Number(row.spent);
    budgetMonthTotalSpent += val;
    if (row.categoryId) budgetMonthSpentByCat.set(row.categoryId, val);
  }

  const budgetCategories = activeExpenseCats
    .map((cat) => {
      const limit = budgetLimitByCat.get(cat.id) ?? 0;
      const spent = budgetMonthSpentByCat.get(cat.id) ?? 0;
      const usedPercent =
        limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0;
      const status: "UNSET" | "SAFE" | "WARNING" | "OVER" =
        limit <= 0
          ? "UNSET"
          : usedPercent >= 100
            ? "OVER"
            : usedPercent >= 80
              ? "WARNING"
              : "SAFE";
      return {
        categoryId: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        limitAmount: Number(limit.toFixed(2)),
        spentAmount: Number(spent.toFixed(2)),
        remainingAmount: Number((limit - spent).toFixed(2)),
        usedPercent,
        status,
      };
    })
    .filter((c) => c.limitAmount > 0)
    .sort((a, b) => b.usedPercent - a.usedPercent || b.spentAmount - a.spentAmount);

  const sumCategoryLimits = budgetCategories.reduce(
    (acc, c) => acc + c.limitAmount,
    0
  );
  const overallLimit = explicitOverallLimit ?? sumCategoryLimits;
  const overallRemaining = Number((overallLimit - budgetMonthTotalSpent).toFixed(2));
  const overallPct =
    overallLimit > 0
      ? Math.round((budgetMonthTotalSpent / overallLimit) * 1000) / 10
      : 0;
  const overallStatus: "UNSET" | "SAFE" | "WARNING" | "OVER" =
    overallLimit <= 0
      ? "UNSET"
      : overallPct >= 100
        ? "OVER"
        : overallPct >= 80
          ? "WARNING"
          : "SAFE";

  // Pace calculation (Bangkok ICT time)
  const nowIct = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const currentIctMonth = `${nowIct.getUTCFullYear()}-${String(nowIct.getUTCMonth() + 1).padStart(2, "0")}`;
  const currentIctDay = nowIct.getUTCDate();

  let currentDayOfMonth = budgetDaysInMonth;
  let remainingDays = 0;
  if (range.budgetMonthKey === currentIctMonth) {
    currentDayOfMonth = Math.min(currentIctDay, budgetDaysInMonth);
    remainingDays = Math.max(1, budgetDaysInMonth - currentDayOfMonth + 1);
  } else if (range.budgetMonthKey > currentIctMonth) {
    currentDayOfMonth = 0;
    remainingDays = budgetDaysInMonth;
  }

  const pacePct =
    budgetDaysInMonth > 0
      ? Math.round((currentDayOfMonth / budgetDaysInMonth) * 1000) / 10
      : 0;
  const dailySafeAllowance =
    remainingDays > 0 && overallLimit > 0
      ? Number((Math.max(0, overallRemaining) / remainingDays).toFixed(2))
      : 0;

  const budgetOverview = {
    monthKey: range.budgetMonthKey,
    daysInMonth: budgetDaysInMonth,
    currentDayOfMonth,
    pacePct,
    remainingDays,
    dailySafeAllowance,
    hasExplicitOverallLimit: explicitOverallLimit !== null,
    overallLimit: Number(overallLimit.toFixed(2)),
    overallSpent: Number(budgetMonthTotalSpent.toFixed(2)),
    overallRemaining,
    overallPct,
    overallStatus,
    counts: {
      total: budgetCategories.length,
      over: budgetCategories.filter((c) => c.status === "OVER").length,
      warning: budgetCategories.filter((c) => c.status === "WARNING").length,
      safe: budgetCategories.filter((c) => c.status === "SAFE").length,
    },
    categories: budgetCategories,
  };

  const categoryBreakdown = Array.from(catTotals.values())
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({
      ...c,
      amount: Number(c.amount.toFixed(2)),
      sharePct:
        totalExpense > 0
          ? Math.round((c.amount / totalExpense) * 1000) / 10
          : 0,
      budgetLimit: budgetLimitByCat.get(c.categoryId) ?? 0,
    }));

  const personBreakdown = (["BOGIE", "KWANG", "SHARED"] as const).map((k) => {
    const p = personTotals[k];
    return {
      owner: k,
      expense: Number(p.expense.toFixed(2)),
      income: Number(p.income.toFixed(2)),
      txCount: p.txCount,
      sharePct:
        totalExpense > 0
          ? Math.round((p.expense / totalExpense) * 1000) / 10
          : 0,
    };
  });

  const accountBreakdown = (["SCB", "KBANK", "DIME", "CASH", "OTHER"] as const)
    .map((k) => {
      const a = accountTotals[k];
      return {
        account: k,
        expense: Number(a.expense.toFixed(2)),
        txCount: a.txCount,
        sharePct:
          totalExpense > 0
            ? Math.round((a.expense / totalExpense) * 1000) / 10
            : 0,
      };
    })
    .filter((a) => a.expense > 0 || a.account === "SCB" || a.account === "KBANK");

  const netCashflow = totalIncome - totalExpense;
  const savingsRatePct =
    totalIncome > 0
      ? Math.round((netCashflow / totalIncome) * 1000) / 10
      : 0;

  return NextResponse.json({
    period,
    date: dateStr,
    range: { from: range.from, to: range.to },
    kpis: {
      totalIncome: Number(totalIncome.toFixed(2)),
      totalExpense: Number(totalExpense.toFixed(2)),
      netCashflow: Number(netCashflow.toFixed(2)),
      savingsRatePct,
      dimeTotalBalance: Number(dimeTotalBalance.toFixed(2)),
      periodNetSavings: Number(periodNetSavings.toFixed(2)),
      pendingReimbursement: Number(pendingReimbursement.toFixed(2)),
      pendingSlipsCount: pendingSlipsRows[0]?.total ?? 0,
      txCount: periodTxs.length,
      incomeChangePct: pctChange(totalIncome, prevIncome),
      expenseChangePct: pctChange(totalExpense, prevExpense),
    },
    budgetOverview,
    categoryBreakdown,
    personBreakdown,
    accountBreakdown,
    recentTransactions: periodTxs.slice(0, 6),
  });
}
