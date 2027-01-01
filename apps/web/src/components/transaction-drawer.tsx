"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { X, Loader2, Trash2, Check } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import {
  ACCOUNT_OPTIONS,
  OWNER_OPTIONS,
  TRANSACTION_TYPE_OPTIONS,
  getLocalDateString,
  getLocalTimeString,
} from "@/lib/constants";
import { cn } from "@/lib/utils";
import type {
  AccountType,
  CategoryType,
  OwnerType,
  ReimbursementStatus,
  TransactionType,
} from "@/db/schema";

export interface CategoryDTO {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  defaultOwner: OwnerType;
  sortOrder: number;
  isArchived: boolean;
}

export interface TransactionDTO {
  id: string;
  type: TransactionType;
  amount: string;
  txDate: string;
  txTime: string;
  title: string;
  note: string;
  categoryId: string | null;
  owner: OwnerType;
  account: AccountType;
  refId: string | null;
  reimbursementStatus: ReimbursementStatus | null;
  reimbursedAt: string | null;
  source: string;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  createdByName: string | null;
}

interface TransactionDrawerProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  categories: CategoryDTO[];
  defaultOwner: OwnerType;
  editingTx?: TransactionDTO | null;
}

export function TransactionDrawer({
  open,
  onClose,
  onSaved,
  categories,
  defaultOwner,
  editingTx,
}: TransactionDrawerProps) {
  const amountRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<TransactionType>("EXPENSE");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [owner, setOwner] = useState<OwnerType>(defaultOwner);
  const [account, setAccount] = useState<AccountType>("SCB");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [txDate, setTxDate] = useState(getLocalDateString());
  const [txTime, setTxTime] = useState(getLocalTimeString());
  const [reimbursementStatus, setReimbursementStatus] =
    useState<ReimbursementStatus>("PENDING");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync form state whenever drawer opens
  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);

    if (editingTx) {
      setType(editingTx.type);
      setAmount(String(Number(editingTx.amount)));
      setCategoryId(editingTx.categoryId);
      setOwner(editingTx.owner);
      setAccount(editingTx.account);
      setTitle(editingTx.title);
      setNote(editingTx.note);
      setTxDate(editingTx.txDate);
      setTxTime(editingTx.txTime.slice(0, 5));
      setReimbursementStatus(editingTx.reimbursementStatus ?? "PENDING");
    } else {
      setType("EXPENSE");
      setAmount("");
      setCategoryId(null);
      setOwner(defaultOwner);
      setAccount("SCB");
      setTitle("");
      setNote("");
      setTxDate(getLocalDateString());
      setTxTime(getLocalTimeString());
      setReimbursementStatus("PENDING");
    }

    const timer = setTimeout(() => amountRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [open, editingTx, defaultOwner]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.isArchived),
    [categories]
  );

  // Guard against race condition when categories finish loading after the drawer opens
  // and the user already switched to INCOME (or REIMBURSABLE) with a single matching category.
  useEffect(() => {
    if (!open || editingTx || categoryId) return;
    if (type !== "INCOME" && type !== "REIMBURSABLE") return;
    const exactCats = activeCategories.filter((c) => c.type === type);
    if (exactCats.length === 1) {
      setCategoryId(exactCats[0].id);
      setOwner(exactCats[0].defaultOwner);
    }
  }, [open, editingTx, type, categoryId, activeCategories]);

  if (!open) return null;

  const filteredCategories =
    type === "TRANSFER"
      ? []
      : activeCategories.filter((c) =>
          type === "INCOME"
            ? c.type === "INCOME"
            : type === "REIMBURSABLE"
              ? c.type === "REIMBURSABLE" || c.type === "EXPENSE"
              : c.type === "EXPENSE"
        );

  function handleTypeSwitch(nextType: TransactionType) {
    setType(nextType);
    setError(null);
    if (nextType === "TRANSFER") {
      setCategoryId(null);
      return;
    }
    // Auto-select matching single category (e.g., รายได้ or ค่าใช้จ่ายจากบริษัท)
    const exactCats = activeCategories.filter((c) => c.type === nextType);
    if (exactCats.length === 1) {
      setCategoryId(exactCats[0].id);
      if (!editingTx) setOwner(exactCats[0].defaultOwner);
    } else {
      const stillValid = activeCategories.some(
        (c) => c.id === categoryId && c.type === nextType
      );
      if (!stillValid) setCategoryId(null);
    }
  }

  function handleSelectCategory(cat: CategoryDTO) {
    setCategoryId(cat.id);
    setError(null);
    if (!editingTx) {
      setOwner(cat.defaultOwner);
    }
    if (cat.type === "REIMBURSABLE" && type === "EXPENSE") {
      setType("REIMBURSABLE");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedAmount = parseFloat(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setError("กรุณากรอกจำนวนเงินที่มากกว่า 0 บาท");
      amountRef.current?.focus();
      return;
    }

    if (type !== "TRANSFER" && type !== "INCOME" && !categoryId) {
      setError("กรุณาเลือกหมวดหมู่ของรายการ");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type,
        amount: parsedAmount,
        txDate,
        txTime,
        title: title.trim(),
        note: note.trim(),
        categoryId: type === "TRANSFER" ? null : categoryId,
        owner,
        account,
        reimbursementStatus:
          type === "REIMBURSABLE" ? reimbursementStatus : null,
      };

      const url = editingTx
        ? `/api/transactions/${editingTx.id}`
        : "/api/transactions";
      const method = editingTx ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ไม่สามารถบันทึกรายการได้");
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editingTx) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/transactions/${editingTx.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "ไม่สามารถลบรายการได้");
        return;
      }
      onSaved();
      onClose();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl animate-sheet-in">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
          <h2
            id="tx-drawer-title"
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white"
          >
            {editingTx ? "แก้ไขรายการ" : "บันทึกรายการใหม่"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
        >
          {/* 1. Transaction Type Segmented Control */}
          <div
            className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
            role="group"
            aria-label="ประเภทรายการ"
          >
            {TRANSACTION_TYPE_OPTIONS.map((opt) => {
              const active = type === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleTypeSwitch(opt.value)}
                  className={cn(
                    "min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? opt.value === "INCOME"
                        ? "bg-emerald-600 text-white"
                        : opt.value === "REIMBURSABLE"
                          ? "bg-teal-600 text-white"
                          : opt.value === "TRANSFER"
                            ? "bg-sky-600 text-white"
                            : "bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>

          {/* 2. Prominent Amount Input */}
          <div>
            <label
              htmlFor="tx-amount"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              จำนวนเงิน (บาท)
            </label>
            <div className="relative flex items-center">
              <span
                className="absolute left-4 text-xl font-bold text-slate-400 select-none"
                aria-hidden="true"
              >
                ฿
              </span>
              <input
                ref={amountRef}
                id="tx-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-2xl font-bold tabular-nums text-slate-900 dark:text-white focus:border-emerald-600"
              />
            </div>
          </div>

          {/* 3. Visual Category Picker */}
          {type !== "TRANSFER" && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  หมวดหมู่
                </span>
                <span className="text-[11px] text-slate-400">
                  {type === "INCOME"
                    ? "ไม่บังคับ (บันทึกเป็นรายรับทั่วไปได้)"
                    : "แตะเลือก 1 หมวด"}
                </span>
              </div>
              {filteredCategories.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {type === "INCOME"
                      ? "ยังไม่มีหมวดหมู่รายรับที่เปิดใช้งาน — กดบันทึกเป็นรายรับทั่วไปได้เลย"
                      : "ยังไม่มีหมวดหมู่ที่เปิดใช้งาน"}
                  </span>
                  <Link
                    href="/settings/categories"
                    onClick={onClose}
                    className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
                  >
                    จัดการหมวดหมู่
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {filteredCategories.map((cat) => {
                    const selected = categoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectCategory(cat)}
                        className={cn(
                          "min-h-[44px] flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer",
                          selected
                            ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100"
                            : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200"
                        )}
                      >
                        <span
                          className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 text-white"
                          style={{ backgroundColor: cat.color }}
                          aria-hidden="true"
                        >
                          <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                        </span>
                        <span className="text-xs font-medium leading-tight line-clamp-2">
                          {cat.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. Owner & Account Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                รายการของใคร
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {OWNER_OPTIONS.map((opt) => {
                  const active = owner === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setOwner(opt.value)}
                      className={cn(
                        "min-h-[44px] px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
                        active
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                บัญชีที่ใช้
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ACCOUNT_OPTIONS.map((opt) => {
                  const active = account === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setAccount(opt.value)}
                      className={cn(
                        "min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
                        active
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 5. Title & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="tx-title"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                ชื่อรายการ (เว้นว่างได้ ระบบใช้ชื่อหมวดแทน)
              </label>
              <input
                id="tx-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น กาแฟอเมซอน, ข้าวเที่ยง"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="tx-note"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                หมายเหตุ (Note)
              </label>
              <input
                id="tx-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* 6. Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="tx-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                วันที่
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm tabular-nums text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="tx-time"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                เวลา
              </label>
              <input
                id="tx-time"
                type="time"
                required
                value={txTime}
                onChange={(e) => setTxTime(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm tabular-nums text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* 7. Reimbursement Status (when REIMBURSABLE) */}
          {type === "REIMBURSABLE" && (
            <div className="rounded-xl bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 p-3.5">
              <span className="block text-xs font-semibold text-teal-900 dark:text-teal-200 mb-2">
                สถานะการเบิกคืนจากบริษัท (ไม่นับรวมในรายจ่ายส่วนตัว)
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(["PENDING", "REIMBURSED"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={reimbursementStatus === st}
                    onClick={() => setReimbursementStatus(st)}
                    className={cn(
                      "min-h-[40px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer",
                      reimbursementStatus === st
                        ? "bg-teal-600 border-teal-600 text-white"
                        : "bg-white dark:bg-slate-900 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200"
                    )}
                  >
                    {st === "PENDING" ? "รอเบิกคืน" : "ได้รับเงินคืนแล้ว"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {/* Footer Action Buttons */}
          <div className="pt-2 pb-safe flex items-center gap-2.5">
            {editingTx &&
              (confirmDelete ? (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  ยืนยันลบ
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="ลบรายการนี้"
                  className="min-h-[44px] w-11 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              ))}

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              ยกเลิก
            </button>

            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  กำลังบันทึก...
                </>
              ) : editingTx ? (
                "บันทึกการแก้ไข"
              ) : (
                "บันทึกรายการ"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
