"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Pencil,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  X,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { formatThaiMonthLabel, shiftMonthKey } from "@/lib/constants";
import { cn, formatBaht, getCurrentMonthKey } from "@/lib/utils";

interface BudgetItemDTO {
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  budgetId: string | null;
  limitAmount: number;
  spentAmount: number;
  remainingAmount: number;
  usedPercent: number;
  status: "UNSET" | "SAFE" | "WARNING" | "OVER";
}

interface OverallBudgetDTO {
  budgetId: string | null;
  hasExplicitLimit: boolean;
  limitAmount: number;
  sumOfCategoryLimits: number;
  spentAmount: number;
  remainingAmount: number;
  usedPercent: number;
  status: "UNSET" | "SAFE" | "WARNING" | "OVER";
  remainingDays: number;
  dailySafeAllowance: number;
}

export default function BudgetsPage() {
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [overall, setOverall] = useState<OverallBudgetDTO | null>(null);
  const [items, setItems] = useState<BudgetItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [copying, setCopying] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Inline editing key: "OVERALL" or categoryId
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const loadBudgets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/budgets?month=${monthKey}`);
      if (res.ok) {
        const data = await res.json();
        setOverall(data.overall);
        setItems(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    void loadBudgets();
  }, [loadBudgets]);

  function startEdit(key: string, currentLimit: number) {
    setEditingKey(key);
    setEditValue(currentLimit > 0 ? String(currentLimit) : "");
    setFeedback(null);
  }

  async function saveBudget(categoryId: string | null, key: string) {
    const val = editValue.trim() === "" ? 0 : parseFloat(editValue);
    if (Number.isNaN(val) || val < 0) return;
    setSavingKey(key);
    try {
      const res = await fetch("/api/budgets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthKey,
          categoryId,
          limitAmount: val,
        }),
      });
      if (res.ok) {
        setEditingKey(null);
        await loadBudgets();
      }
    } finally {
      setSavingKey(null);
    }
  }

  async function handleCopyPrevious() {
    setCopying(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/budgets/copy-previous", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetMonth: monthKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "คัดลอกไม่สำเร็จ" });
      } else {
        setFeedback({
          type: "ok",
          text: `คัดลอกงบประมาณ ${data.copiedCount} รายการจากเดือน ${formatThaiMonthLabel(data.fromMonth)} เรียบร้อยแล้ว`,
        });
        await loadBudgets();
      }
    } finally {
      setCopying(false);
    }
  }

  function statusBarColor(status: BudgetItemDTO["status"]) {
    if (status === "OVER") return "bg-rose-600";
    if (status === "WARNING") return "bg-amber-500";
    if (status === "SAFE") return "bg-emerald-600";
    return "bg-slate-300 dark:bg-slate-700";
  }

  function statusBadge(status: BudgetItemDTO["status"], pct: number) {
    if (status === "OVER") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 tabular-nums">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          เกินงบ {pct}%
        </span>
      );
    }
    if (status === "WARNING") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 tabular-nums">
          ใกล้เต็ม {pct}%
        </span>
      );
    }
    if (status === "SAFE") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          ปกติ {pct}%
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        ยังไม่ตั้งงบ
      </span>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            งบประมาณรายเดือน
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            กำหนดขอบเขตการใช้จ่ายรายหมวด (รอบวันที่ 1 – สิ้นเดือน) พร้อมเตือนเมื่อแตะ 80% และ 100%
          </p>
        </div>

        <button
          type="button"
          disabled={copying}
          onClick={handleCopyPrevious}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          {copying ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          คัดลอกงบจากเดือนก่อนหน้า
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={cn(
            "rounded-xl px-4 py-2.5 text-xs font-medium border",
            feedback.type === "ok"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300"
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* Month Picker + Overall Budget Overview */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              aria-label="เดือนก่อนหน้า"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[140px] text-center text-sm font-bold text-slate-900 dark:text-white">
              {formatThaiMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              aria-label="เดือนถัดไป"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {overall && editingKey !== "OVERALL" && (
            <button
              type="button"
              onClick={() =>
                startEdit(
                  "OVERALL",
                  overall.hasExplicitLimit ? overall.limitAmount : overall.sumOfCategoryLimits
                )
              }
              className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              ตั้งงบรวมทั้งเดือน
            </button>
          )}
        </div>

        {loading || !overall ? (
          <div className="p-5 space-y-3 animate-pulse">
            <div className="h-6 w-48 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {editingKey === "OVERALL" && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <label
                  htmlFor="overall-budget-input"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  งบรวมทั้งเดือน (ใส่ 0 เพื่อใช้ผลรวมจากรายหมวด):
                </label>
                <input
                  id="overall-budget-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="100"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveBudget(null, "OVERALL");
                    if (e.key === "Escape") setEditingKey(null);
                  }}
                  autoFocus
                  className="w-36 min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                />
                <button
                  type="button"
                  disabled={savingKey === "OVERALL"}
                  onClick={() => void saveBudget(null, "OVERALL")}
                  className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  บันทึก
                </button>
                <button
                  type="button"
                  onClick={() => setEditingKey(null)}
                  className="min-h-[38px] px-2.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="ยกเลิก"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500">ใช้ไปแล้วเดือนนี้</div>
                <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatBaht(overall.spentAmount)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">
                  งบรวมทั้งหมด{overall.hasExplicitLimit ? "" : " (รวมรายหมวด)"}
                </div>
                <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {overall.limitAmount > 0 ? formatBaht(overall.limitAmount) : "ยังไม่ตั้งงบ"}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">คงเหลือ</div>
                <div
                  className={cn(
                    "text-xl font-bold tabular-nums mt-0.5",
                    overall.limitAmount === 0
                      ? "text-slate-400"
                      : overall.remainingAmount >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  {overall.limitAmount > 0
                    ? formatBaht(overall.remainingAmount, true)
                    : "-"}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">
                  ใช้ได้เฉลี่ย/วัน ({overall.remainingDays} วัน)
                </div>
                <div className="text-xl font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
                  {overall.limitAmount > 0 && overall.remainingDays > 0
                    ? formatBaht(overall.dailySafeAllowance)
                    : "-"}
                </div>
              </div>
            </div>

            {overall.limitAmount > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  {statusBadge(overall.status, overall.usedPercent)}
                  <span className="text-slate-400 tabular-nums">
                    เกณฑ์แจ้งเตือน: 80% / 100%
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden relative">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-300",
                      statusBarColor(overall.status)
                    )}
                    style={{ width: `${Math.min(100, overall.usedPercent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Per-Category Budgets List */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {loading ? (
          [1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="p-4 space-y-2.5 animate-pulse">
              <div className="flex justify-between">
                <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
            </div>
          ))
        ) : (
          items.map((item) => {
            const isEditing = editingKey === item.categoryId;
            return (
              <div key={item.categoryId} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="h-9 w-9 rounded-xl text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: item.categoryColor }}
                      aria-hidden="true"
                    >
                      <CategoryIcon name={item.categoryIcon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.categoryName}
                        </span>
                        {statusBadge(item.status, item.usedPercent)}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                        ใช้ไป {formatBaht(item.spentAmount)}
                        {item.limitAmount > 0 && (
                          <>
                            {" "}
                            / งบ {formatBaht(item.limitAmount)} ·{" "}
                            <span
                              className={
                                item.remainingAmount >= 0
                                  ? "text-emerald-600 dark:text-emerald-400 font-medium"
                                  : "text-rose-600 dark:text-rose-400 font-semibold"
                              }
                            >
                              {item.remainingAmount >= 0
                                ? `เหลือ ${formatBaht(item.remainingAmount)}`
                                : `เกิน ${formatBaht(Math.abs(item.remainingAmount))}`}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Inline Edit Budget Control */}
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="100"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter")
                            void saveBudget(item.categoryId, item.categoryId);
                          if (e.key === "Escape") setEditingKey(null);
                        }}
                        placeholder="0 = ไม่จำกัด"
                        aria-label={`ตั้งงบหมวด ${item.categoryName}`}
                        autoFocus
                        className="w-28 min-h-[38px] px-2.5 rounded-lg border border-emerald-500 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={savingKey === item.categoryId}
                        onClick={() =>
                          void saveBudget(item.categoryId, item.categoryId)
                        }
                        aria-label="บันทึกงบ"
                        className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center cursor-pointer"
                      >
                        {savingKey === item.categoryId ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        aria-label="ยกเลิก"
                        className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 flex items-center justify-center cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit(item.categoryId, item.limitAmount)}
                      className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.limitAmount > 0 ? "แก้งบ" : "ตั้งงบ"}
                    </button>
                  )}
                </div>

                {item.limitAmount > 0 && (
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-300",
                        statusBarColor(item.status)
                      )}
                      style={{ width: `${Math.min(100, item.usedPercent)}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
