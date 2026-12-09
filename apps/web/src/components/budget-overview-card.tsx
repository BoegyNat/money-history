"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Loader2,
  Target,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { formatThaiMonthLabel } from "@/lib/constants";
import { cn, formatBaht } from "@/lib/utils";

export interface BudgetCategoryOverviewDTO {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  limitAmount: number;
  spentAmount: number;
  remainingAmount: number;
  usedPercent: number;
  status: "UNSET" | "SAFE" | "WARNING" | "OVER";
}

export interface BudgetOverviewDTO {
  monthKey: string;
  daysInMonth: number;
  currentDayOfMonth: number;
  pacePct: number;
  remainingDays: number;
  dailySafeAllowance: number;
  hasExplicitOverallLimit: boolean;
  overallLimit: number;
  overallSpent: number;
  overallRemaining: number;
  overallPct: number;
  overallStatus: "UNSET" | "SAFE" | "WARNING" | "OVER";
  counts: {
    total: number;
    over: number;
    warning: number;
    safe: number;
  };
  categories: BudgetCategoryOverviewDTO[];
}

type StatusFilter = "ALL" | "OVER" | "WARNING" | "SAFE";

const ARC_LENGTH = 251.3;

export function BudgetOverviewCard({
  budget,
  loading,
  onCopiedPrevious,
}: {
  budget: BudgetOverviewDTO | null | undefined;
  loading: boolean;
  onCopiedPrevious: () => void;
}) {
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [copying, setCopying] = useState(false);
  const [copyMsg, setCopyMsg] = useState<string | null>(null);

  async function handleCopyPrevious() {
    if (!budget) return;
    setCopying(true);
    setCopyMsg(null);
    try {
      const res = await fetch("/api/budgets/copy-previous", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetMonth: budget.monthKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCopyMsg(data.error || "ไม่พบงบเดือนก่อนหน้า");
      } else {
        onCopiedPrevious();
      }
    } finally {
      setCopying(false);
    }
  }

  if (loading || !budget) {
    return (
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 animate-pulse">
        <div className="h-5 w-52 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-4 h-28 rounded-xl bg-slate-100 dark:bg-slate-800" />
          <div className="md:col-span-8 h-28 rounded-xl bg-slate-100 dark:bg-slate-800" />
        </div>
      </section>
    );
  }

  const monthLabel = formatThaiMonthLabel(budget.monthKey);

  // Empty State when no budgets configured yet for this month
  if (budget.overallLimit <= 0 && budget.categories.length === 0) {
    return (
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="h-11 w-11 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
              <Target className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                งบประมาณรายเดือน — {monthLabel}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                ยังไม่ได้ตั้งงบประมาณสำหรับเดือนนี้ ตั้งงบรายหมวดเพื่อดูเกจภาพรวมและแถบเทียบจังหวะการใช้จ่ายที่นี่
              </p>
              {copyMsg && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 font-medium">
                  {copyMsg}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={copying}
              onClick={() => void handleCopyPrevious()}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              คัดลอกงบเดือนก่อน
            </button>
            <Link
              href="/budgets"
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              ตั้งงบเดือนนี้
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const clampedPct = Math.min(100, Math.max(0, budget.overallPct));
  const dashOffset = ARC_LENGTH * (1 - clampedPct / 100);
  const overallStrokeColor =
    budget.overallStatus === "OVER"
      ? "#e11d48"
      : budget.overallStatus === "WARNING"
        ? "#f59e0b"
        : "#059669";

  // Pace insight relative to day of month
  const paceDiff = Math.round(budget.overallPct - budget.pacePct);
  let paceLabel = "อยู่ในจังหวะปกติของเดือน";
  let pacePillClass =
    "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300";

  if (budget.overallStatus === "OVER") {
    paceLabel = `เกินงบรวมแล้ว ${formatBaht(Math.abs(budget.overallRemaining))}`;
    pacePillClass =
      "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300";
  } else if (budget.currentDayOfMonth > 0 && paceDiff > 12) {
    paceLabel = `ใช้เร็วกว่าเวลาของเดือน +${paceDiff}%`;
    pacePillClass =
      "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300";
  } else if (budget.currentDayOfMonth > 0 && paceDiff < -5) {
    paceLabel = `คุมงบดีมาก ช้ากว่าเวลา ${Math.abs(paceDiff)}%`;
    pacePillClass =
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300";
  }

  const filteredCats = budget.categories.filter(
    (c) => filter === "ALL" || c.status === filter
  );

  const filterDefs: Array<{ key: StatusFilter; label: string }> = [
    { key: "ALL", label: `ทั้งหมด (${budget.counts.total})` },
    { key: "OVER", label: `เกินงบ (${budget.counts.over})` },
    { key: "WARNING", label: `ใกล้เต็ม (${budget.counts.warning})` },
    { key: "SAFE", label: `ปกติ (${budget.counts.safe})` },
  ];

  return (
    <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            งบประมาณรายเดือน — {monthLabel}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            เทียบยอดใช้จริงกับงบที่ตั้งไว้ พร้อมเส้นบอกจังหวะเวลาของเดือน
          </p>
        </div>
        <Link
          href="/budgets"
          className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1 transition-colors"
        >
          ตั้ง / แก้งบประมาณ
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Top Overall Gauge + 4 KPI Tiles + Pace Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-5 border-b border-slate-100 dark:border-slate-800 items-center">
        {/* Semi-Circle SVG Arc Gauge */}
        <div className="md:col-span-4 flex flex-col items-center justify-center">
          <svg
            viewBox="0 0 200 118"
            className="w-48 h-28 overflow-visible"
            role="img"
            aria-label={`ใช้งบประมาณไปแล้ว ${budget.overallPct} เปอร์เซ็นต์`}
          >
            {/* Track */}
            <path
              d="M 20 104 A 80 80 0 0 1 180 104"
              fill="none"
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth="15"
              strokeLinecap="round"
            />
            {/* 80% warning reference dot */}
            <circle cx="164.7" cy="57" r="2.5" fill="#f59e0b" />
            {/* Progress Arc */}
            <path
              d="M 20 104 A 80 80 0 0 1 180 104"
              fill="none"
              stroke={overallStrokeColor}
              strokeWidth="15"
              strokeLinecap="round"
              strokeDasharray={ARC_LENGTH}
              strokeDashoffset={dashOffset}
              style={{
                transition:
                  "stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)",
              }}
            />
            <text
              x="100"
              y="82"
              textAnchor="middle"
              className="fill-slate-900 dark:fill-white font-bold tabular-nums"
              fontSize="26"
            >
              {budget.overallPct}%
            </text>
            <text
              x="100"
              y="102"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400"
              fontSize="11.5"
            >
              ใช้ไปจากงบรวม
            </text>
          </svg>

          <span
            className={cn(
              "mt-1 px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums",
              pacePillClass
            )}
          >
            {paceLabel}
          </span>
        </div>

        {/* 4 Summary Tiles + Overall Horizontal Pace Bar */}
        <div className="md:col-span-8 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3">
              <div className="text-[11px] text-slate-500">
                งบรวม{budget.hasExplicitOverallLimit ? "" : " (รวมหมวด)"}
              </div>
              <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatBaht(budget.overallLimit)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3">
              <div className="text-[11px] text-slate-500">ใช้ไปแล้ว</div>
              <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatBaht(budget.overallSpent)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3">
              <div className="text-[11px] text-slate-500">
                {budget.overallRemaining >= 0 ? "งบคงเหลือ" : "ใช้เกินงบ"}
              </div>
              <div
                className={cn(
                  "text-base font-bold tabular-nums mt-0.5",
                  budget.overallRemaining >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {formatBaht(Math.abs(budget.overallRemaining))}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3">
              <div className="text-[11px] text-slate-500 tabular-nums">
                {budget.remainingDays > 0
                  ? `เฉลี่ย/วัน (${budget.remainingDays} วัน)`
                  : "จบเดือนแล้ว"}
              </div>
              <div className="text-base font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
                {budget.remainingDays > 0
                  ? formatBaht(budget.dailySafeAllowance)
                  : "-"}
              </div>
            </div>
          </div>

          {/* Horizontal Overall Pace Track */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                เทียบจังหวะเวลาของเดือน
              </span>
              <span className="text-slate-500 tabular-nums">
                วันที่ {budget.currentDayOfMonth}/{budget.daysInMonth} (ผ่านเดือนมา{" "}
                {budget.pacePct}%) · ใช้งบไปแล้ว {budget.overallPct}%
              </span>
            </div>

            <div className="relative h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-visible">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${clampedPct}%`,
                  backgroundColor: overallStrokeColor,
                }}
              />
              {/* 80% warning threshold marker */}
              <div
                className="absolute top-0 bottom-0 w-px bg-slate-400/60"
                style={{ left: "80%" }}
                title="เกณฑ์เตือน 80%"
              />
              {/* Today's pace marker pin */}
              {budget.pacePct > 0 && budget.pacePct < 100 && (
                <div
                  className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-slate-900 dark:bg-white"
                  style={{ left: `${budget.pacePct}%` }}
                  title={`ตำแหน่งวันนี้ (${budget.pacePct}% ของเดือน)`}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>0%</span>
              <span className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-slate-900 dark:bg-white" />
                  วันนี้
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  ใกล้เต็ม 80%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-600" />
                  เกินงบ 100%
                </span>
              </span>
              <span>100%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Category Filter Pills & Per-Category Bullet Bars */}
      {budget.categories.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              งบแยกตามหมวดหมู่ (เรียงหมวดที่ใช้งบสูงสุดขึ้นก่อน)
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="กรองสถานะงบหมวดหมู่">
              {filterDefs.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={cn(
                    "min-h-[30px] px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer",
                    filter === f.key
                      ? "bg-emerald-600 text-white border-transparent"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredCats.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              ไม่มีหมวดหมู่ในสถานะนี้
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCats.map((cat) => {
                const barColor =
                  cat.status === "OVER"
                    ? "#e11d48"
                    : cat.status === "WARNING"
                      ? "#f59e0b"
                      : "#059669";

                return (
                  <Link
                    key={cat.categoryId}
                    href="/transactions"
                    className="block px-5 py-3.5 space-y-2 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-7 w-7 rounded-lg text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: cat.color }}
                          aria-hidden="true"
                        >
                          <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {cat.name}
                        </span>

                        {cat.status === "OVER" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 tabular-nums">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            เกินงบ {cat.usedPercent}%
                          </span>
                        ) : cat.status === "WARNING" ? (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 tabular-nums">
                            ใกล้เต็ม {cat.usedPercent}%
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            ปกติ {cat.usedPercent}%
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs tabular-nums">
                        <span className="text-slate-500">
                          {formatBaht(cat.spentAmount)} / {formatBaht(cat.limitAmount)}
                        </span>
                        <span
                          className={cn(
                            "font-bold",
                            cat.remainingAmount >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          {cat.remainingAmount >= 0
                            ? `เหลือ ${formatBaht(cat.remainingAmount)}`
                            : `เกิน ${formatBaht(Math.abs(cat.remainingAmount))}`}
                        </span>
                      </div>
                    </div>

                    {/* Bullet Track Bar with 80% tick & Today's Pace pin */}
                    <div className="relative h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-visible">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, cat.usedPercent)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-px bg-slate-400/50"
                        style={{ left: "80%" }}
                      />
                      {budget.pacePct > 0 && budget.pacePct < 100 && (
                        <div
                          className="absolute -top-0.5 -bottom-0.5 w-0.5 rounded-full bg-slate-900/75 dark:bg-white/75"
                          style={{ left: `${budget.pacePct}%` }}
                        />
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
