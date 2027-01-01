"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from "recharts";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ScanLine,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Briefcase,
  ArrowUpRight,
  Users,
  Landmark,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import {
  BudgetOverviewCard,
  type BudgetOverviewDTO,
} from "@/components/budget-overview-card";
import {
  TransactionDrawer,
  type CategoryDTO,
} from "@/components/transaction-drawer";
import {
  getAccountLabel,
  getLocalDateString,
  getOwnerBadgeClass,
  getOwnerLabel,
  shiftMonthKey,
} from "@/lib/constants";
import { cn, formatBaht } from "@/lib/utils";
import type { AccountType, OwnerType, TransactionType } from "@/db/schema";

type PeriodType = "day" | "month" | "year";

interface SummaryResponse {
  period: PeriodType;
  date: string;
  range: { from: string; to: string };
  kpis: {
    totalIncome: number;
    totalExpense: number;
    netCashflow: number;
    savingsRatePct: number;
    dimeTotalBalance: number;
    periodNetSavings: number;
    pendingReimbursement: number;
    pendingSlipsCount: number;
    txCount: number;
    incomeChangePct: number | null;
    expenseChangePct: number | null;
  };
  budgetOverview?: BudgetOverviewDTO;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    icon: string;
    color: string;
    amount: number;
    txCount: number;
    sharePct: number;
    budgetLimit: number;
  }>;
  personBreakdown: Array<{
    owner: OwnerType;
    expense: number;
    income: number;
    txCount: number;
    sharePct: number;
  }>;
  accountBreakdown: Array<{
    account: AccountType;
    expense: number;
    txCount: number;
    sharePct: number;
  }>;
  recentTransactions: Array<{
    id: string;
    type: TransactionType;
    amount: string;
    txDate: string;
    txTime: string;
    title: string;
    owner: OwnerType;
    account: AccountType;
    categoryName: string | null;
    categoryIcon: string | null;
    categoryColor: string | null;
  }>;
}

interface TrendsResponse {
  monthlyTrend: Array<{
    monthKey: string;
    label: string;
    income: number;
    expense: number;
    net: number;
    deposited: number;
    withdrawn: number;
    savedNet: number;
    dimeCumulative: number;
  }>;
  yearlyTrend: Array<{
    year: string;
    label: string;
    income: number;
    expense: number;
    net: number;
    savedNet: number;
  }>;
}

const PERSON_COLORS: Record<OwnerType, string> = {
  BOGIE: "#059669",
  KWANG: "#e11d48",
  SHARED: "#0284c7",
};

const ACCOUNT_COLORS: Record<AccountType, string> = {
  SCB: "#6d28d9",
  KBANK: "#15803d",
  DIME: "#0284c7",
  CASH: "#64748b",
  OTHER: "#94a3b8",
};

function formatCompactBaht(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
  return String(value);
}

function formatPeriodHeading(period: PeriodType, dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (period === "day") {
    return dt.toLocaleDateString("th-TH", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  if (period === "year") {
    return `ปี ${y + 543}`;
  }
  return dt.toLocaleDateString("th-TH", { month: "long", year: "numeric" });
}

function shiftPeriodDate(
  period: PeriodType,
  dateStr: string,
  delta: number
): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (period === "day") {
    return getLocalDateString(new Date(y, m - 1, d + delta));
  }
  if (period === "year") {
    return `${y + delta}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const nextMk = shiftMonthKey(`${y}-${String(m).padStart(2, "0")}`, delta);
  return `${nextMk}-01`;
}

export function DashboardView({
  displayName,
  defaultOwner,
}: {
  displayName: string;
  defaultOwner: OwnerType;
}) {
  const [period, setPeriod] = useState<PeriodType>("month");
  const [anchorDate, setAnchorDate] = useState<string>(getLocalDateString());
  const [trendMode, setTrendMode] = useState<"monthly" | "yearly">("monthly");

  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [trends, setTrends] = useState<TrendsResponse | null>(null);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d) => setCategories(d.categories ?? []));
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const endMonth = anchorDate.slice(0, 7);
      const [sumRes, trendRes] = await Promise.all([
        fetch(`/api/analytics/summary?period=${period}&date=${anchorDate}`),
        fetch(`/api/analytics/trends?months=12&endMonth=${endMonth}`),
      ]);
      if (sumRes.ok) setSummary(await sumRes.json());
      if (trendRes.ok) setTrends(await trendRes.json());
    } finally {
      setLoading(false);
    }
  }, [period, anchorDate]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const kpis = summary?.kpis;
  const chartTrendData: Array<{
    label: string;
    income: number;
    expense: number;
    net: number;
  }> =
    trendMode === "monthly"
      ? (trends?.monthlyTrend ?? [])
      : (trends?.yearlyTrend ?? []);

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            ภาพรวมการเงิน — สวัสดีคุณ{displayName}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            สรุปรายรับ-รายจ่าย แยกหมวดหมู่ แยกรายบุคคล และแนวโน้มเงินออม Dime
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/inbox"
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <ScanLine className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <span>สแกนสลิป</span>
            {(kpis?.pendingSlipsCount ?? 0) > 0 && (
              <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-amber-500 text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                {kpis?.pendingSlipsCount}
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            จดรายการ
          </button>
        </div>
      </div>

      {/* Period Selector & Date Navigator */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2.5">
        <div
          className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
          role="tablist"
          aria-label="ช่วงเวลา"
        >
          {(
            [
              { key: "day", label: "รายวัน" },
              { key: "month", label: "รายเดือน" },
              { key: "year", label: "รายปี" },
            ] as const
          ).map((p) => (
            <button
              key={p.key}
              type="button"
              role="tab"
              aria-selected={period === p.key}
              onClick={() => setPeriod(p.key)}
              className={cn(
                "min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                period === p.key
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setAnchorDate((d) => shiftPeriodDate(period, d, -1))
            }
            aria-label="ช่วงเวลาก่อนหน้า"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-[132px] text-center text-sm font-bold text-slate-900 dark:text-white">
            {formatPeriodHeading(period, anchorDate)}
          </span>
          <button
            type="button"
            onClick={() =>
              setAnchorDate((d) => shiftPeriodDate(period, d, 1))
            }
            aria-label="ช่วงเวลาถัดไป"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(getLocalDateString())}
            className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
          >
            ปัจจุบัน
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading || !kpis ? (
          <div className="grid grid-cols-2 lg:grid-cols-6 divide-y lg:divide-y-0 divide-x divide-slate-100 dark:divide-slate-800">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="p-4 space-y-2 animate-pulse">
                <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-6 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-6 divide-y lg:divide-y-0 divide-x divide-slate-100 dark:divide-slate-800">
            <div className="p-4">
              <div className="text-xs text-slate-500">รายรับรวม</div>
              <div className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatBaht(kpis.totalIncome)}
              </div>
              {kpis.incomeChangePct !== null && (
                <div className="text-[11px] text-slate-400 mt-1 inline-flex items-center gap-0.5 tabular-nums">
                  {kpis.incomeChangePct >= 0 ? (
                    <TrendingUp className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-3 w-3 text-rose-500" aria-hidden="true" />
                  )}
                  {kpis.incomeChangePct >= 0 ? "+" : ""}
                  {kpis.incomeChangePct}% เทียบช่วงก่อน
                </div>
              )}
            </div>

            <div className="p-4">
              <div className="text-xs text-slate-500">รายจ่ายส่วนตัว</div>
              <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatBaht(kpis.totalExpense)}
              </div>
              {kpis.expenseChangePct !== null && (
                <div className="text-[11px] text-slate-400 mt-1 inline-flex items-center gap-0.5 tabular-nums">
                  {kpis.expenseChangePct > 0 ? (
                    <TrendingUp className="h-3 w-3 text-rose-500" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                  )}
                  {kpis.expenseChangePct >= 0 ? "+" : ""}
                  {kpis.expenseChangePct}% เทียบช่วงก่อน
                </div>
              )}
            </div>

            <div className="p-4">
              <div className="text-xs text-slate-500">คงเหลือสุทธิ</div>
              <div
                className={cn(
                  "text-lg font-bold tabular-nums mt-0.5",
                  kpis.netCashflow >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {formatBaht(kpis.netCashflow, true)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {kpis.txCount} รายการในช่วงนี้
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-slate-500">อัตราคงเหลือ</div>
              <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                {kpis.savingsRatePct}%
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                ออมช่วงนี้ {formatBaht(kpis.periodNetSavings, true)}
              </div>
            </div>

            <Link
              href="/savings"
              className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <div className="flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 font-medium">
                <PiggyBank className="h-3.5 w-3.5" aria-hidden="true" />
                เงินออม Dime รวม
              </div>
              <div className="text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
                {formatBaht(kpis.dimeTotalBalance)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                จัดการกระปุกออม →
              </div>
            </Link>

            <Link
              href="/transactions"
              className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <div className="flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300 font-medium">
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                รอเบิกบริษัท
              </div>
              <div className="text-lg font-bold tabular-nums text-teal-700 dark:text-teal-300 mt-0.5">
                {formatBaht(kpis.pendingReimbursement)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                แยกจากรายจ่ายส่วนตัว
              </div>
            </Link>
          </div>
        )}
      </section>

      {/* Monthly Budget Health & Per-Category Pace Graphic */}
      <BudgetOverviewCard
        budget={summary?.budgetOverview}
        loading={loading}
        onCopiedPrevious={() => void loadDashboard()}
      />

      {/* Main Analytics Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Chart 1: Income vs Expense & Net Cashflow Trend */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                แนวโน้มรายรับ-รายจ่าย และสุทธิ
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                แท่งเขียว = รายรับ · แท่งเทาเข้ม = รายจ่าย · เส้นฟ้า = คงเหลือสุทธิ
              </p>
            </div>
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setTrendMode("monthly")}
                className={cn(
                  "px-2.5 py-1 rounded-md font-semibold cursor-pointer",
                  trendMode === "monthly"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    : "text-slate-500"
                )}
              >
                12 เดือน
              </button>
              <button
                type="button"
                onClick={() => setTrendMode("yearly")}
                className={cn(
                  "px-2.5 py-1 rounded-md font-semibold cursor-pointer",
                  trendMode === "yearly"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    : "text-slate-500"
                )}
              >
                รายปี
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartTrendData}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactBaht}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value, name) => [
                    formatBaht(Number(value ?? 0)),
                    name === "income"
                      ? "รายรับ"
                      : name === "expense"
                        ? "รายจ่าย"
                        : "คงเหลือสุทธิ",
                  ]}
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #e2e8f0",
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="income" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Bar dataKey="expense" fill="#475569" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Line
                  type="monotone"
                  dataKey="net"
                  stroke="#0284c7"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 2: Category Breakdown (Donut + Ranked List) */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                สัดส่วนรายจ่ายตามหมวดหมู่
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {formatPeriodHeading(period, anchorDate)} · แยกเฉพาะรายจ่ายส่วนตัว
              </p>
            </div>
            <Link
              href="/budgets"
              className="text-xs font-semibold text-emerald-600 hover:underline inline-flex items-center gap-0.5"
            >
              ดูงบประมาณ <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {!summary || summary.categoryBreakdown.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-slate-400">
              ยังไม่มีรายจ่ายในช่วงเวลานี้
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 items-center">
              <div className="sm:col-span-2 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.categoryBreakdown}
                      dataKey="amount"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {summary.categoryBreakdown.map((c) => (
                        <Cell key={c.categoryId} fill={c.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatBaht(Number(val ?? 0))}
                      contentStyle={{
                        borderRadius: 12,
                        border: "1px solid #e2e8f0",
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="sm:col-span-3 space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {summary.categoryBreakdown.slice(0, 7).map((cat) => (
                  <div key={cat.categoryId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="inline-flex items-center gap-2 min-w-0 font-medium text-slate-800 dark:text-slate-200">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="truncate">{cat.name}</span>
                      </span>
                      <span className="tabular-nums shrink-0 font-semibold text-slate-900 dark:text-white">
                        {formatBaht(cat.amount)}{" "}
                        <span className="text-slate-400 font-normal">
                          ({cat.sharePct}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, cat.sharePct)}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Chart 3: Person (Bogie vs Kwang vs Shared) & Account Breakdown */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          {/* By Person */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                รายจ่ายแยกตามบุคคล (โบกี้ · กวาง · กองกลาง)
              </h2>
            </div>

            <div className="space-y-2.5">
              {(summary?.personBreakdown ?? []).map((p) => (
                <div key={p.owner} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-md font-semibold",
                          getOwnerBadgeClass(p.owner)
                        )}
                      >
                        {getOwnerLabel(p.owner)}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {p.txCount} รายการ
                      </span>
                    </div>
                    <div className="font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatBaht(p.expense)}{" "}
                      <span className="font-normal text-slate-400">
                        ({p.sharePct}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, p.sharePct)}%`,
                        backgroundColor: PERSON_COLORS[p.owner],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* By Account */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2">
              <Landmark className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                รายจ่ายแยกตามบัญชีธนาคาร
              </h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(summary?.accountBreakdown ?? []).map((a) => (
                <div
                  key={a.account}
                  className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: ACCOUNT_COLORS[a.account] }}
                      />
                      {getAccountLabel(a.account)}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {a.sharePct}%
                    </span>
                  </div>
                  <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                    {formatBaht(a.expense)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Chart 4: Dime Savings Accumulation Trend */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                แนวโน้มยอดเงินออมสะสม (Dime)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ยอดออมสะสมย้อนหลัง 12 เดือน
              </p>
            </div>
            <Link
              href="/savings"
              className="text-xs font-semibold text-sky-600 hover:underline inline-flex items-center gap-0.5"
            >
              ไปหน้าออม Dime <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={trends?.monthlyTrend ?? []}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="dimeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactBaht}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value, name) => [
                    formatBaht(Number(value ?? 0)),
                    name === "dimeCumulative" ? "ยอดออมสะสม Dime" : "ออมสุทธิเดือนนี้",
                  ]}
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #e2e8f0",
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="dimeCumulative"
                  stroke="#0284c7"
                  strokeWidth={2.5}
                  fill="url(#dimeGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Recent Transactions Preview */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            รายการล่าสุดใน{formatPeriodHeading(period, anchorDate)}
          </h2>
          <Link
            href="/transactions"
            className="text-xs font-semibold text-emerald-600 hover:underline inline-flex items-center gap-0.5"
          >
            ดูทั้งหมด <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {!summary || summary.recentTransactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            ยังไม่มีรายการในช่วงเวลานี้ — กด &ldquo;จดรายการ&rdquo; หรือ &ldquo;สแกนสลิป&rdquo; เพื่อเริ่มต้น
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {summary.recentTransactions.map((tx) => (
              <li
                key={tx.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-9 w-9 rounded-xl text-white flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor:
                        tx.categoryColor ??
                        (tx.type === "TRANSFER"
                          ? "#0284c7"
                          : tx.type === "INCOME"
                            ? "#10b981"
                            : "#64748b"),
                    }}
                    aria-hidden="true"
                  >
                    <CategoryIcon
                      name={
                        tx.categoryIcon ??
                        (tx.type === "INCOME" ? "Wallet" : null)
                      }
                      className="h-4 w-4"
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {tx.title}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                      <span>
                        {tx.categoryName ??
                          (tx.type === "TRANSFER"
                            ? "โอนระหว่างบัญชี"
                            : tx.type === "INCOME"
                              ? "รายรับ"
                              : tx.type === "REIMBURSABLE"
                                ? "รอเบิกบริษัท"
                                : "ไม่ระบุหมวดหมู่")}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{tx.txDate}</span>
                      <span
                        className={cn(
                          "px-1.5 py-0.2 rounded text-[11px] font-medium",
                          getOwnerBadgeClass(tx.owner)
                        )}
                      >
                        {getOwnerLabel(tx.owner)}
                      </span>
                    </div>
                  </div>
                </div>
                <div
                  className={cn(
                    "text-sm font-bold tabular-nums shrink-0",
                    tx.type === "INCOME"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-900 dark:text-white"
                  )}
                >
                  {tx.type === "INCOME"
                    ? formatBaht(tx.amount, true)
                    : `-${formatBaht(tx.amount)}`}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Quick Manual Entry Drawer right from Dashboard */}
      <TransactionDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => void loadDashboard()}
        categories={categories}
        defaultOwner={defaultOwner}
      />
    </div>
  );
}
