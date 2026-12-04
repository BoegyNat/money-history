import { NextResponse } from "next/server";
import { and, count, desc, eq, gte, lte } from "drizzle-orm";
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
      monthKey: dateStr.slice(0, 7),
    };
  }

  if (period === "year") {
    const prevY = y - 1;
    return {
      from: `${y}-01-01`,
      to: `${y}-12-31`,
      prevFrom: `${prevY}-01-01`,
      prevTo: `${prevY}-12-31`,
      monthKey: null,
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
    monthKey: mk,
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

  const [
    periodTxs,
    prevTxs,
    allSavings,
    pendingReimbRows,
    pendingSlipsRows,
    monthBudgetRows,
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
    range.monthKey
      ? db.select().from(budgets).where(eq(budgets.monthKey, range.monthKey))
      : Promise.resolve([]),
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

  const budgetLimitByCat = new Map<string, number>();
  for (const b of monthBudgetRows) {
    if (b.categoryId) budgetLimitByCat.set(b.categoryId, Number(b.limitAmount));
  }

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
    categoryBreakdown,
    personBreakdown,
    accountBreakdown,
    recentTransactions: periodTxs.slice(0, 6),
  });
}
