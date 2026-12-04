"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  Trash2,
  Loader2,
  Repeat,
  X,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import {
  ACCOUNT_OPTIONS,
  OWNER_OPTIONS,
  formatThaiMonthLabel,
  getAccountLabel,
  getOwnerBadgeClass,
  getOwnerLabel,
  shiftMonthKey,
} from "@/lib/constants";
import { cn, formatBaht, getCurrentMonthKey } from "@/lib/utils";
import type { CategoryDTO } from "@/components/transaction-drawer";
import type { AccountType, OwnerType, RecurringMode } from "@/db/schema";

interface RecurringItemDTO {
  id: string;
  title: string;
  categoryId: string;
  expectedAmount: string;
  owner: OwnerType;
  account: AccountType;
  dueDay: number;
  mode: RecurringMode;
  isActive: boolean;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  effectiveDueDay: number;
  dueDateStr: string;
  monthStatus: "PAID" | "OVERDUE" | "DUE_TODAY" | "DUE_SOON" | "UPCOMING";
  paidTransactionId: string | null;
  paidAmount: number | null;
  paidDate: string | null;
}

interface RecurringSummary {
  totalActive: number;
  paidCount: number;
  unpaidCount: number;
  totalExpected: number;
  totalPaid: number;
}

export default function RecurringPage() {
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [items, setItems] = useState<RecurringItemDTO[]>([]);
  const [summary, setSummary] = useState<RecurringSummary>({
    totalActive: 0,
    paidCount: 0,
    unpaidCount: 0,
    totalExpected: 0,
    totalPaid: 0,
  });
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);

  // Add form state
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [expectedAmount, setExpectedAmount] = useState("");
  const [owner, setOwner] = useState<OwnerType>("SHARED");
  const [account, setAccount] = useState<AccountType>("SCB");
  const [dueDay, setDueDay] = useState("25");
  const [mode, setMode] = useState<RecurringMode>("REMIND_ONLY");
  const [saving, setSaving] = useState(false);

  // Inline pay confirmation state (allows adjusting actual bill amount e.g. electricity/water)
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState("");
  const [submittingPay, setSubmittingPay] = useState(false);

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d) => {
        const expCats: CategoryDTO[] = (d.categories ?? []).filter(
          (c: CategoryDTO) => c.type === "EXPENSE"
        );
        setCategories(expCats);
        if (expCats.length > 0) setCategoryId(expCats[0].id);
      });
  }, []);

  const loadRecurring = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/recurring?month=${monthKey}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.items ?? []);
        if (data.summary) setSummary(data.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    void loadRecurring();
  }, [loadRecurring]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(expectedAmount);
    if (!title.trim() || !categoryId || Number.isNaN(amt) || amt <= 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          categoryId,
          expectedAmount: amt,
          owner,
          account,
          dueDay: Number(dueDay),
          mode,
        }),
      });
      if (res.ok) {
        setTitle("");
        setExpectedAmount("");
        setShowAdd(false);
        await loadRecurring();
      }
    } finally {
      setSaving(false);
    }
  }

  function openPayInline(item: RecurringItemDTO) {
    setPayingId(item.id);
    setPayAmount(String(Number(item.expectedAmount)));
    setPayDate(item.dueDateStr);
  }

  async function confirmPay(id: string) {
    const amt = parseFloat(payAmount);
    if (Number.isNaN(amt) || amt <= 0) return;
    setSubmittingPay(true);
    try {
      const res = await fetch(`/api/recurring/${id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualAmount: amt,
          txDate: payDate,
        }),
      });
      if (res.ok) {
        setPayingId(null);
        await loadRecurring();
      }
    } finally {
      setSubmittingPay(false);
    }
  }

  async function toggleActive(item: RecurringItemDTO) {
    await fetch(`/api/recurring/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !item.isActive }),
    });
    await loadRecurring();
  }

  async function handleDelete(id: string) {
    await fetch(`/api/recurring/${id}`, { method: "DELETE" });
    await loadRecurring();
  }

  function renderStatusBadge(item: RecurringItemDTO) {
    if (!item.isActive) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800">
          ปิดใช้งาน
        </span>
      );
    }
    switch (item.monthStatus) {
      case "PAID":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            จ่ายแล้ว
          </span>
        );
      case "OVERDUE":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
            <AlertCircle className="h-3 w-3" aria-hidden="true" />
            เลยกำหนด (วันที่ {item.effectiveDueDay})
          </span>
        );
      case "DUE_TODAY":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Clock className="h-3 w-3" aria-hidden="true" />
            ครบกำหนดวันนี้
          </span>
        );
      case "DUE_SOON":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
            <Clock className="h-3 w-3" aria-hidden="true" />
            ใกล้ถึง (วันที่ {item.effectiveDueDay})
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            ทุกวันที่ {item.effectiveDueDay}
          </span>
        );
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            รายจ่ายคงที่ประจำเดือน
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            จัดการค่าที่อยู่ ค่าไฟ ค่าน้ำ ค่าเน็ต ค่ามือถือ ค่า AI พร้อมแจ้งเตือนก่อนครบกำหนด
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          เพิ่มรายจ่ายคงที่
        </button>
      </div>

      {/* Inline Add Form */}
      {showAdd && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-500/50 p-5 space-y-4 animate-fade-in">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              สร้างรายจ่ายคงที่ประจำเดือน
            </h2>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              aria-label="ปิดฟอร์ม"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="rec-title" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                ชื่อรายการ
              </label>
              <input
                id="rec-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น ค่าเช่าคอนโด, ค่าไฟ, ChatGPT Plus"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div>
              <label htmlFor="rec-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                หมวดหมู่
              </label>
              <select
                id="rec-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rec-amt" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                ยอดประมาณการ (บาท)
              </label>
              <input
                id="rec-amt"
                type="number"
                inputMode="decimal"
                min="1"
                step="0.01"
                required
                value={expectedAmount}
                onChange={(e) => setExpectedAmount(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="rec-day" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                ครบกำหนดทุกวันที่ (1–31)
              </label>
              <input
                id="rec-day"
                type="number"
                min={1}
                max={31}
                required
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="rec-owner" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  เจ้าของ
                </label>
                <select
                  id="rec-owner"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value as OwnerType)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {OWNER_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rec-acc" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  บัญชี
                </label>
                <select
                  id="rec-acc"
                  value={account}
                  onChange={(e) => setAccount(e.target.value as AccountType)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {ACCOUNT_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="rec-mode" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                โหมดการทำงาน
              </label>
              <select
                id="rec-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as RecurringMode)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="REMIND_ONLY">แจ้งเตือนแล้วกดจ่ายเอง (แก้ยอดจริงได้)</option>
                <option value="AUTO_CREATE">สร้างรายการอัตโนมัติในวันครบกำหนด</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                บันทึกรายจ่ายคงที่
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Month Picker + Fixed Bills Summary Strip */}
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

          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            จ่ายแล้ว {summary.paidCount} / {summary.totalActive} รายการ
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
          <div className="p-4">
            <div className="text-xs text-slate-500">ภาระคงที่รวม/เดือน</div>
            <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {formatBaht(summary.totalExpected)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">จ่ายแล้วเดือนนี้</div>
            <div className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {formatBaht(summary.totalPaid)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">คงเหลือรอจ่าย</div>
            <div className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {formatBaht(Math.max(0, summary.totalExpected - summary.totalPaid))}
            </div>
          </div>
        </div>
      </section>

      {/* Recurring Bills List */}
      {loading ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {[1, 2, 3].map((n) => (
            <div key={n} className="p-4 flex items-center gap-3 animate-pulse">
              <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-28 rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
          <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Repeat className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            ยังไม่มีรายการรายจ่ายคงที่
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            เพิ่มบิลที่ต้องจ่ายทุกเดือน เช่น ค่าที่อยู่ ค่าไฟ ค่าน้ำ ค่าเน็ต ค่ามือถือ หรือค่า AI
            เพื่อให้ระบบเตือนและบันทึกง่ายในคลิกเดียว
          </p>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="mt-4 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            เพิ่มรายจ่ายคงที่แรก
          </button>
        </div>
      ) : (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {items.map((item) => (
            <div
              key={item.id}
              className={cn("p-4 space-y-3", !item.isActive && "opacity-55")}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-10 w-10 rounded-xl text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: item.categoryColor }}
                    aria-hidden="true"
                  >
                    <CategoryIcon name={item.categoryIcon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </span>
                      {renderStatusBadge(item)}
                      {item.mode === "AUTO_CREATE" && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300">
                          อัตโนมัติ
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                      <span>{item.categoryName}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={cn(
                          "px-1.5 py-0.2 rounded text-[11px] font-medium",
                          getOwnerBadgeClass(item.owner)
                        )}
                      >
                        {getOwnerLabel(item.owner)}
                      </span>
                      <span>{getAccountLabel(item.account)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="text-right mr-1">
                    <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {item.paidAmount !== null
                        ? formatBaht(item.paidAmount)
                        : formatBaht(item.expectedAmount)}
                    </div>
                    {item.paidDate && (
                      <div className="text-[11px] text-emerald-600 tabular-nums">
                        จ่ายเมื่อ {item.paidDate}
                      </div>
                    )}
                  </div>

                  {item.isActive && item.monthStatus !== "PAID" && (
                    <button
                      type="button"
                      onClick={() => openPayInline(item)}
                      className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      บันทึกจ่ายแล้ว
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void toggleActive(item)}
                    aria-label={item.isActive ? "ปิดใช้งานชั่วคราว" : "เปิดใช้งาน"}
                    className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {item.isActive ? (
                      <ToggleRight className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <ToggleLeft className="h-5 w-5 text-slate-400" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    aria-label={`ลบ ${item.title}`}
                    className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Inline Pay Confirmation Strip */}
              {payingId === item.id && (
                <div className="flex flex-wrap items-end gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                  <div>
                    <label className="block text-[11px] font-medium text-emerald-900 dark:text-emerald-200 mb-1">
                      ยอดจ่ายจริง (บาท)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-32 min-h-[38px] px-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-emerald-900 dark:text-emerald-200 mb-1">
                      วันที่จ่าย
                    </label>
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="min-h-[38px] px-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-sm tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={submittingPay}
                    onClick={() => void confirmPay(item.id)}
                    className="min-h-[38px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {submittingPay && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    ยืนยันบันทึกเข้าบัญชี
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayingId(null)}
                    className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
