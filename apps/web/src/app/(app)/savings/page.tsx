"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ArrowDownToLine,
  ArrowUpFromLine,
  PiggyBank,
  Trash2,
  Loader2,
  Pencil,
  Check,
  X,
  CheckCircle2,
  TrendingUp,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import {
  CATEGORY_COLORS,
  formatThaiMonthLabel,
  getLocalDateString,
  shiftMonthKey,
} from "@/lib/constants";
import { cn, formatBaht, getCurrentMonthKey } from "@/lib/utils";
import type { SavingsEntryType } from "@/db/schema";

interface SavingsGoalDTO {
  id: string;
  name: string;
  icon: string;
  color: string;
  balance: number;
  targetAmountNum: number | null;
  monthlyTarget: number;
  monthNet: number;
  monthDeposited: number;
  monthWithdrawn: number;
  progressPct: number;
  isPrimary: boolean;
}

interface SavingsSummary {
  totalBalance: number;
  totalMonthlyTarget: number;
  totalMonthDeposited: number;
  totalMonthWithdrawn: number;
  totalMonthNet: number;
  monthlyTargetPct: number;
}

interface RolloverSnapshot {
  monthKey: string;
  totalIncome: number;
  totalExpense: number;
  netSavedThisMonth: number;
  remainingCashflow: number;
  suggestedDirection: "ROLLOVER_IN" | "ROLLOVER_OUT" | "BALANCED";
  alreadyRolledOver: boolean;
}

interface LedgerEntryDTO {
  id: string;
  goalId: string;
  entryType: SavingsEntryType;
  amount: string;
  entryDate: string;
  monthKey: string;
  reason: string;
  goalName: string;
  goalColor: string;
  goalIcon: string;
  createdByName: string | null;
}

interface TrendPoint {
  monthKey: string;
  deposited: number;
  withdrawn: number;
  net: number;
  cumulativeBalance: number;
}

const GOAL_ICONS = [
  "PiggyBank",
  "ShieldCheck",
  "Plane",
  "Home",
  "Car",
  "HeartPulse",
  "GraduationCap",
  "Gift",
  "Wallet",
];

export default function SavingsPage() {
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [summary, setSummary] = useState<SavingsSummary | null>(null);
  const [goals, setGoals] = useState<SavingsGoalDTO[]>([]);
  const [rollover, setRollover] = useState<RolloverSnapshot | null>(null);
  const [entries, setEntries] = useState<LedgerEntryDTO[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [goalFilter, setGoalFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

  // Edit monthly total target inline
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState("");

  // Quick Deposit / Withdraw inline panel
  const [txMode, setTxMode] = useState<"DEPOSIT" | "WITHDRAWAL" | null>(null);
  const [txGoalId, setTxGoalId] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDate, setTxDate] = useState(getLocalDateString());
  const [txReason, setTxReason] = useState("");
  const [txError, setTxError] = useState<string | null>(null);
  const [txSaving, setTxSaving] = useState(false);

  // Month-End Rollover execution
  const [rolloverGoalId, setRolloverGoalId] = useState("");
  const [rolloverSubmitting, setRolloverSubmitting] = useState(false);

  // Add Goal inline panel
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [newGoalName, setNewGoalName] = useState("");
  const [newGoalTarget, setNewGoalTarget] = useState("");
  const [newGoalMonthly, setNewGoalMonthly] = useState("");
  const [newGoalColor, setNewGoalColor] = useState<string>(CATEGORY_COLORS[2]);
  const [newGoalIcon, setNewGoalIcon] = useState("PiggyBank");
  const [goalSaving, setGoalSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const ledgerUrl =
        goalFilter === "ALL"
          ? "/api/savings/ledger"
          : `/api/savings/ledger?goalId=${goalFilter}`;

      const [goalsRes, rolloverRes, ledgerRes] = await Promise.all([
        fetch(`/api/savings/goals?month=${monthKey}`),
        fetch(`/api/savings/rollover?month=${monthKey}`),
        fetch(ledgerUrl),
      ]);

      if (goalsRes.ok) {
        const gd = await goalsRes.json();
        setSummary(gd.summary);
        const list: SavingsGoalDTO[] = gd.goals ?? [];
        setGoals(list);
        const primary = list.find((g) => g.isPrimary) ?? list[0];
        if (primary) {
          setTxGoalId((prev) => prev || primary.id);
          setRolloverGoalId((prev) => prev || primary.id);
        }
      }
      if (rolloverRes.ok) {
        setRollover(await rolloverRes.json());
      }
      if (ledgerRes.ok) {
        const ld = await ledgerRes.json();
        setEntries(ld.entries ?? []);
        setTrend(ld.trend ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [monthKey, goalFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function openTxPanel(mode: "DEPOSIT" | "WITHDRAWAL", preselectGoalId?: string) {
    setTxMode(mode);
    setTxError(null);
    setTxAmount("");
    setTxReason("");
    setTxDate(getLocalDateString());
    if (preselectGoalId) setTxGoalId(preselectGoalId);
  }

  async function handleSubmitLedger(e: React.FormEvent) {
    e.preventDefault();
    if (!txMode || !txGoalId) return;
    setTxError(null);
    const amt = parseFloat(txAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      setTxError("กรุณากรอกจำนวนเงินที่มากกว่า 0");
      return;
    }
    if (txMode === "WITHDRAWAL" && txReason.trim().length < 2) {
      setTxError("กรุณาระบุเหตุผลการถอนเงินออม");
      return;
    }

    setTxSaving(true);
    try {
      const res = await fetch("/api/savings/ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalId: txGoalId,
          entryType: txMode,
          amount: amt,
          entryDate: txDate,
          reason:
            txReason.trim() ||
            (txMode === "DEPOSIT" ? "ฝากเงินออม Dime" : ""),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTxError(data.error || "ไม่สามารถบันทึกได้");
        return;
      }
      setTxMode(null);
      await loadAll();
    } finally {
      setTxSaving(false);
    }
  }

  async function handleExecuteRollover() {
    if (!rollover || !rolloverGoalId) return;
    if (rollover.suggestedDirection === "BALANCED") return;

    setRolloverSubmitting(true);
    try {
      const res = await fetch("/api/savings/rollover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthKey,
          goalId: rolloverGoalId,
          direction: rollover.suggestedDirection,
          amount: Math.abs(rollover.remainingCashflow),
        }),
      });
      if (res.ok) {
        await loadAll();
      }
    } finally {
      setRolloverSubmitting(false);
    }
  }

  async function handleSaveMonthlyTarget() {
    const val = parseFloat(targetInput);
    if (Number.isNaN(val) || val < 0) return;
    const res = await fetch("/api/savings/targets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monthKey, goalId: null, targetAmount: val }),
    });
    if (res.ok) {
      setEditingTarget(false);
      await loadAll();
    }
  }

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!newGoalName.trim()) return;
    setGoalSaving(true);
    try {
      const res = await fetch("/api/savings/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newGoalName.trim(),
          icon: newGoalIcon,
          color: newGoalColor,
          targetAmount: newGoalTarget ? parseFloat(newGoalTarget) : null,
          defaultMonthlyTarget: newGoalMonthly ? parseFloat(newGoalMonthly) : 0,
        }),
      });
      if (res.ok) {
        setNewGoalName("");
        setNewGoalTarget("");
        setNewGoalMonthly("");
        setShowAddGoal(false);
        await loadAll();
      }
    } finally {
      setGoalSaving(false);
    }
  }

  async function handleDeleteEntry(id: string) {
    await fetch(`/api/savings/ledger/${id}`, { method: "DELETE" });
    await loadAll();
  }

  const maxTrendAbs = Math.max(
    1,
    ...trend.map((t) => Math.max(t.deposited, t.withdrawn))
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            เงินออม Dime & ปิดงบสิ้นเดือน
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            ติดตามยอดออมรวม เป้าหมายย่อย ฝาก-ถอนพร้อมเหตุผล และโอนเงินเหลือสิ้นเดือนเข้าออม
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openTxPanel("DEPOSIT")}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
            ฝากออม
          </button>
          <button
            type="button"
            onClick={() => openTxPanel("WITHDRAWAL")}
            className="min-h-[42px] px-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowUpFromLine className="h-4 w-4" aria-hidden="true" />
            ถอนออม
          </button>
        </div>
      </div>

      {/* Inline Deposit / Withdrawal Form */}
      {txMode && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-500/50 p-5 space-y-4 animate-fade-in">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {txMode === "DEPOSIT"
                ? "บันทึกฝากเงินออมเข้า Dime"
                : "บันทึกถอนเงินออมจาก Dime"}
            </h2>
            <button
              type="button"
              onClick={() => setTxMode(null)}
              aria-label="ปิดฟอร์ม"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form
            onSubmit={handleSubmitLedger}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
          >
            <div>
              <label
                htmlFor="sav-goal"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                เป้าหมายการออม
              </label>
              <select
                id="sav-goal"
                value={txGoalId}
                onChange={(e) => setTxGoalId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} (คงเหลือ {formatBaht(g.balance)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="sav-amt"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                จำนวนเงิน (บาท)
              </label>
              <input
                id="sav-amt"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0.00"
                autoFocus
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="sav-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                วันที่ทำรายการ
              </label>
              <input
                id="sav-date"
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="sav-reason"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {txMode === "WITHDRAWAL"
                  ? "เหตุผลการถอน (จำเป็น)"
                  : "หมายเหตุ (ถ้ามี)"}
              </label>
              <input
                id="sav-reason"
                type="text"
                required={txMode === "WITHDRAWAL"}
                value={txReason}
                onChange={(e) => setTxReason(e.target.value)}
                placeholder={
                  txMode === "WITHDRAWAL"
                    ? "เช่น ใช้ไม่พอปลายเดือน, ซ่อมรถฉุกเฉิน"
                    : "เช่น หักออมต้นเดือนจากเงินเดือน"
                }
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            {txError && (
              <div
                role="alert"
                className="sm:col-span-2 lg:col-span-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300"
              >
                {txError}
              </div>
            )}

            <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTxMode(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={txSaving}
                className={cn(
                  "min-h-[42px] px-5 rounded-xl text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer",
                  txMode === "DEPOSIT"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                )}
              >
                {txSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                {txMode === "DEPOSIT" ? "ยืนยันฝากออม" : "ยืนยันถอนออม"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main Dime Overview Strip */}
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

          {summary && !editingTarget && (
            <button
              type="button"
              onClick={() => {
                setTargetInput(String(summary.totalMonthlyTarget));
                setEditingTarget(true);
              }}
              className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              แก้เป้าออมเดือนนี้
            </button>
          )}
        </div>

        {loading || !summary ? (
          <div className="p-5 animate-pulse space-y-3">
            <div className="h-8 w-52 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {editingTarget && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <label
                  htmlFor="monthly-target-input"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  เป้าออมรวมเดือน {formatThaiMonthLabel(monthKey)} (บาท):
                </label>
                <input
                  id="monthly-target-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="500"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className="w-36 min-h-[38px] px-3 rounded-lg border border-sky-500 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveMonthlyTarget()}
                  className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  บันทึก
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTarget(false)}
                  aria-label="ยกเลิก"
                  className="h-9 w-9 rounded-lg text-slate-500 hover:bg-slate-200/70 flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500">ยอดออมสะสมรวม (Dime)</div>
                <div className="text-2xl font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
                  {formatBaht(summary.totalBalance)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">ออมสุทธิเดือนนี้</div>
                <div
                  className={cn(
                    "text-xl font-bold tabular-nums mt-0.5",
                    summary.totalMonthNet >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  {formatBaht(summary.totalMonthNet, true)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">เป้าออมเดือนนี้</div>
                <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatBaht(summary.totalMonthlyTarget)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">ฝาก / ถอนเดือนนี้</div>
                <div className="text-sm font-semibold tabular-nums mt-1.5 flex items-center gap-2">
                  <span className="text-emerald-600">
                    +{formatBaht(summary.totalMonthDeposited)}
                  </span>
                  <span className="text-slate-300">/</span>
                  <span className="text-rose-600">
                    -{formatBaht(summary.totalMonthWithdrawn)}
                  </span>
                </div>
              </div>
            </div>

            {summary.totalMonthlyTarget > 0 && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                    ความคืบหน้าเป้าออมเดือนนี้ {summary.monthlyTargetPct}%
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {summary.totalMonthNet >= summary.totalMonthlyTarget
                      ? "ถึงเป้าหมายแล้ว"
                      : `อีก ${formatBaht(summary.totalMonthlyTarget - summary.totalMonthNet)}`}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(0, summary.monthlyTargetPct))}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Month-End Rollover Wizard */}
      {rollover && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                ปิดงบสิ้นเดือน ({formatThaiMonthLabel(monthKey)})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                คำนวณจาก รายรับ ({formatBaht(rollover.totalIncome)}) − รายจ่ายส่วนตัว (
                {formatBaht(rollover.totalExpense)}) − ออมไปแล้ว (
                {formatBaht(rollover.netSavedThisMonth)})
              </p>
            </div>
            {rollover.alreadyRolledOver && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ปิดงบเดือนนี้แล้ว
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
            <div>
              <div className="text-xs text-slate-500">
                {rollover.remainingCashflow > 0
                  ? "เงินคงเหลือพร้อมโอนเข้าออม Dime"
                  : rollover.remainingCashflow < 0
                    ? "ยอดขาดเกินงบ (ต้องถอนจาก Dime มาชดเชย)"
                    : "รายรับ-รายจ่ายและการออมสมดุลพอดีแล้ว"}
              </div>
              <div
                className={cn(
                  "text-xl font-bold tabular-nums mt-0.5",
                  rollover.remainingCashflow > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : rollover.remainingCashflow < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-slate-600 dark:text-slate-300"
                )}
              >
                {formatBaht(rollover.remainingCashflow, true)}
              </div>
            </div>

            {rollover.suggestedDirection !== "BALANCED" && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={rolloverGoalId}
                  onChange={(e) => setRolloverGoalId(e.target.value)}
                  aria-label="เลือกเป้าหมาย Dime สำหรับปิดงบ"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={rolloverSubmitting}
                  onClick={() => void handleExecuteRollover()}
                  className={cn(
                    "min-h-[40px] px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer",
                    rollover.suggestedDirection === "ROLLOVER_IN"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-rose-600 hover:bg-rose-700"
                  )}
                >
                  {rolloverSubmitting && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {rollover.suggestedDirection === "ROLLOVER_IN"
                    ? `โอน ${formatBaht(rollover.remainingCashflow)} เข้า Dime`
                    : `ถอน ${formatBaht(Math.abs(rollover.remainingCashflow))} จาก Dime`}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Savings Sub-Goals (Pots) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            เป้าหมายการออมใน Dime ({goals.length} กระปุก)
          </h2>
          <button
            type="button"
            onClick={() => setShowAddGoal((s) => !s)}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            เพิ่มเป้าหมายย่อย
          </button>
        </div>

        {showAddGoal && (
          <form
            onSubmit={handleCreateGoal}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-sky-500/50 p-4 space-y-3.5 animate-fade-in"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="ng-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ชื่อเป้าหมาย
                </label>
                <input
                  id="ng-name"
                  type="text"
                  required
                  value={newGoalName}
                  onChange={(e) => setNewGoalName(e.target.value)}
                  placeholder="เช่น ดาวน์บ้าน, ทริปญี่ปุ่น"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ng-target" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  เป้าสะสมรวม (บาท - เว้นว่างได้)
                </label>
                <input
                  id="ng-target"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={newGoalTarget}
                  onChange={(e) => setNewGoalTarget(e.target.value)}
                  placeholder="50000"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ng-monthly" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  เป้าออมต่อเดือน (บาท)
                </label>
                <input
                  id="ng-monthly"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={newGoalMonthly}
                  onChange={(e) => setNewGoalMonthly(e.target.value)}
                  placeholder="3000"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {GOAL_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setNewGoalIcon(ic)}
                    aria-label={`ไอคอน ${ic}`}
                    className={cn(
                      "h-9 w-9 rounded-lg border flex items-center justify-center cursor-pointer",
                      newGoalIcon === ic
                        ? "border-transparent text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-500"
                    )}
                    style={
                      newGoalIcon === ic ? { backgroundColor: newGoalColor } : undefined
                    }
                  >
                    <CategoryIcon name={ic} className="h-4 w-4" />
                  </button>
                ))}
                <span className="mx-1 text-slate-300">|</span>
                {CATEGORY_COLORS.slice(0, 8).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewGoalColor(c)}
                    aria-label={`สี ${c}`}
                    className={cn(
                      "h-6 w-6 rounded-md cursor-pointer",
                      newGoalColor === c && "ring-2 ring-offset-1 ring-slate-900 dark:ring-white"
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddGoal(false)}
                  className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-slate-500 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={goalSaving}
                  className="min-h-[38px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                >
                  สร้างเป้าหมาย
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {goals.map((g) => (
            <div
              key={g.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-9 w-9 rounded-xl text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: g.color }}
                    aria-hidden="true"
                  >
                    <CategoryIcon name={g.icon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {g.name}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      เดือนนี้ {formatBaht(g.monthNet, true)}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatBaht(g.balance)}
                </div>
                {g.targetAmountNum && (
                  <div className="mt-1.5 space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>เป้า {formatBaht(g.targetAmountNum)}</span>
                      <span>{g.progressPct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, g.progressPct)}%`,
                          backgroundColor: g.color,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openTxPanel("DEPOSIT", g.id)}
                  className="flex-1 min-h-[36px] rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
                >
                  + ฝาก
                </button>
                <button
                  type="button"
                  onClick={() => openTxPanel("WITHDRAWAL", g.id)}
                  className="flex-1 min-h-[36px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 text-xs font-semibold cursor-pointer"
                >
                  - ถอน
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6-Month Savings Trend Visual */}
      {trend.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                แนวโน้มการออมย้อนหลัง 6 เดือน
              </h2>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                ฝากออม
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                ถอนออม
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-36 pt-2">
            {trend.map((pt) => {
              const depH = Math.round((pt.deposited / maxTrendAbs) * 100);
              const wdH = Math.round((pt.withdrawn / maxTrendAbs) * 100);
              return (
                <div
                  key={pt.monthKey}
                  className="flex flex-col items-center gap-1.5 h-full justify-end"
                >
                  <div className="text-[10px] font-semibold tabular-nums text-slate-500 truncate max-w-full">
                    {pt.net !== 0 ? formatBaht(pt.net, true).replace(".00", "") : "-"}
                  </div>
                  <div className="w-full flex items-end justify-center gap-1 h-24">
                    <div
                      title={`ฝาก: ${formatBaht(pt.deposited)}`}
                      className="w-3 sm:w-5 rounded-t-md bg-emerald-500 transition-all"
                      style={{ height: `${Math.max(pt.deposited > 0 ? 8 : 2, depH)}%` }}
                    />
                    <div
                      title={`ถอน: ${formatBaht(pt.withdrawn)}`}
                      className="w-3 sm:w-5 rounded-t-md bg-rose-400 transition-all"
                      style={{ height: `${Math.max(pt.withdrawn > 0 ? 8 : 2, wdH)}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 tabular-nums">
                    {pt.monthKey.slice(5)}/{pt.monthKey.slice(2, 4)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Savings History Ledger */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            ประวัติการออมและถอนเงิน ({entries.length} รายการ)
          </h2>
          <select
            value={goalFilter}
            onChange={(e) => setGoalFilter(e.target.value)}
            aria-label="กรองประวัติตามเป้าหมาย"
            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
          >
            <option value="ALL">ทุกเป้าหมาย Dime</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        {entries.length === 0 ? (
          <div className="p-8 text-center">
            <PiggyBank
              className="h-8 w-8 text-slate-300 dark:text-slate-700 mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              ยังไม่มีประวัติการฝากหรือถอนเงินออม
            </p>
            <p className="text-xs text-slate-400 mt-1">
              เริ่มต้นด้วยการกดปุ่ม &ldquo;ฝากออม&rdquo; ด้านบนเมื่อหักเงินเดือนเข้า Dime
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {entries.map((e) => {
              const isAdd =
                e.entryType === "DEPOSIT" || e.entryType === "ROLLOVER_IN";
              const typeLabel =
                e.entryType === "DEPOSIT"
                  ? "ฝากออม"
                  : e.entryType === "WITHDRAWAL"
                    ? "ถอนออม"
                    : e.entryType === "ROLLOVER_IN"
                      ? "ปิดงบเข้าออม"
                      : "ปิดงบถอนชดเชย";

              return (
                <li
                  key={e.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="h-9 w-9 rounded-xl text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: e.goalColor }}
                      aria-hidden="true"
                    >
                      <CategoryIcon name={e.goalIcon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {e.reason || typeLabel}
                        </span>
                        <span
                          className={cn(
                            "text-[10px] font-semibold px-1.5 py-0.5 rounded",
                            isAdd
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                          )}
                        >
                          {typeLabel}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {e.goalName} · {e.entryDate}
                        {e.createdByName ? ` · โดย ${e.createdByName}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={cn(
                        "text-sm font-bold tabular-nums",
                        isAdd
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      )}
                    >
                      {isAdd ? formatBaht(e.amount, true) : `-${formatBaht(e.amount)}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteEntry(e.id)}
                      aria-label="ลบรายการออมนี้"
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
