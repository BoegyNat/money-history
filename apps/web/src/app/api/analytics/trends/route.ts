import { NextResponse } from "next/server";
import { db, savingsLedger, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { shiftMonthKey } from "@/lib/constants";
import { getCurrentMonthKey } from "@/lib/utils";

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

function formatShortMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const shortBeYear = String((y + 543) % 100).padStart(2, "0");
  return `${THAI_SHORT_MONTHS[(m - 1) % 12]} ${shortBeYear}`;
}

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const monthsCount = Math.min(24, Math.max(3, Number(searchParams.get("months") ?? 12)));
  const endMonth = searchParams.get("endMonth") || getCurrentMonthKey();

  const monthKeys: string[] = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    monthKeys.push(shiftMonthKey(endMonth, -i));
  }

  const [allTxs, allSavings] = await Promise.all([
    db
      .select({
        type: transactions.type,
        amount: transactions.amount,
        txDate: transactions.txDate,
      })
      .from(transactions),
    db
      .select({
        entryType: savingsLedger.entryType,
        amount: savingsLedger.amount,
        monthKey: savingsLedger.monthKey,
      })
      .from(savingsLedger),
  ]);

  const txByMonth = new Map<string, { income: number; expense: number }>();
  const txByYear = new Map<string, { income: number; expense: number }>();

  for (const t of allTxs) {
    if (t.type !== "INCOME" && t.type !== "EXPENSE") continue;
    const amt = Number(t.amount);
    const mk = t.txDate.slice(0, 7);
    const yr = t.txDate.slice(0, 4);

    const mb = txByMonth.get(mk) ?? { income: 0, expense: 0 };
    if (t.type === "INCOME") mb.income += amt;
    else mb.expense += amt;
    txByMonth.set(mk, mb);

    const yb = txByYear.get(yr) ?? { income: 0, expense: 0 };
    if (t.type === "INCOME") yb.income += amt;
    else yb.expense += amt;
    txByYear.set(yr, yb);
  }

  const savByMonth = new Map<string, { deposited: number; withdrawn: number }>();
  const savByYear = new Map<string, number>();
  let savingsBeforeWindow = 0;

  for (const s of allSavings) {
    const amt = Number(s.amount);
    const isAdd =
      s.entryType === "DEPOSIT" || s.entryType === "ROLLOVER_IN";
    const signed = isAdd ? amt : -amt;
    const yr = s.monthKey.slice(0, 4);

    savByYear.set(yr, (savByYear.get(yr) ?? 0) + signed);

    if (s.monthKey < monthKeys[0]) {
      savingsBeforeWindow += signed;
    } else {
      const sb = savByMonth.get(s.monthKey) ?? { deposited: 0, withdrawn: 0 };
      if (isAdd) sb.deposited += amt;
      else sb.withdrawn += amt;
      savByMonth.set(s.monthKey, sb);
    }
  }

  let runningDime = savingsBeforeWindow;
  const monthlyTrend = monthKeys.map((mk) => {
    const tb = txByMonth.get(mk) ?? { income: 0, expense: 0 };
    const sb = savByMonth.get(mk) ?? { deposited: 0, withdrawn: 0 };
    const savedNet = sb.deposited - sb.withdrawn;
    runningDime += savedNet;

    return {
      monthKey: mk,
      label: formatShortMonthLabel(mk),
      income: Number(tb.income.toFixed(2)),
      expense: Number(tb.expense.toFixed(2)),
      net: Number((tb.income - tb.expense).toFixed(2)),
      deposited: Number(sb.deposited.toFixed(2)),
      withdrawn: Number(sb.withdrawn.toFixed(2)),
      savedNet: Number(savedNet.toFixed(2)),
      dimeCumulative: Number(runningDime.toFixed(2)),
    };
  });

  const allYears = Array.from(
    new Set([...txByYear.keys(), ...savByYear.keys(), endMonth.slice(0, 4)])
  ).sort();

  const yearlyTrend = allYears.map((yr) => {
    const yb = txByYear.get(yr) ?? { income: 0, expense: 0 };
    const savedNet = savByYear.get(yr) ?? 0;
    return {
      year: yr,
      label: String(Number(yr) + 543),
      income: Number(yb.income.toFixed(2)),
      expense: Number(yb.expense.toFixed(2)),
      net: Number((yb.income - yb.expense).toFixed(2)),
      savedNet: Number(savedNet.toFixed(2)),
    };
  });

  return NextResponse.json({
    monthlyTrend,
    yearlyTrend,
  });
}
