"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Briefcase,
  CheckCircle2,
  RotateCcw,
  Tag,
  Sparkles,
  ReceiptText,
  ArrowLeftRight,
  X,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import {
  TransactionDrawer,
  type CategoryDTO,
  type TransactionDTO,
} from "@/components/transaction-drawer";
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
import type { AccountType, OwnerType, TransactionType } from "@/db/schema";

interface TxSummary {
  totalIncome: number;
  totalExpense: number;
  net: number;
  pendingReimbursement: number;
  reimbursedTotal: number;
  count: number;
}

export default function TransactionsPage() {
  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey());
  const [allMonths, setAllMonths] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TransactionType | "ALL">("ALL");
  const [ownerFilter, setOwnerFilter] = useState<OwnerType | "ALL">("ALL");
  const [accountFilter, setAccountFilter] = useState<AccountType | "ALL">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [reimburseOnlyPending, setReimburseOnlyPending] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // Data
  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [summary, setSummary] = useState<TxSummary>({
    totalIncome: 0,
    totalExpense: 0,
    net: 0,
    pendingReimbursement: 0,
    reimbursedTotal: 0,
    count: 0,
  });
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [currentOwner, setCurrentOwner] = useState<OwnerType>("BOGIE");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDTO | null>(null);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  // Initial load: categories + current user
  useEffect(() => {
    Promise.all([
      fetch("/api/categories?includeArchived=true").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([catData, meData]) => {
      setCategories(catData.categories ?? []);
      if (meData.user?.ownerCode) {
        setCurrentOwner(meData.user.ownerCode);
      }
    });
  }, []);

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("month", allMonths ? "all" : monthKey);
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (ownerFilter !== "ALL") params.set("owner", ownerFilter);
      if (accountFilter !== "ALL") params.set("account", accountFilter);
      if (categoryFilter !== "ALL") params.set("categoryId", categoryFilter);
      if (reimburseOnlyPending) {
        params.set("type", "REIMBURSABLE");
        params.set("reimbursementStatus", "PENDING");
      }
      if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());

      const res = await fetch(`/api/transactions?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setTransactions(data.transactions ?? []);
        if (data.summary) setSummary(data.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [
    allMonths,
    monthKey,
    typeFilter,
    ownerFilter,
    accountFilter,
    categoryFilter,
    reimburseOnlyPending,
    debouncedSearch,
  ]);

  useEffect(() => {
    void fetchTransactions();
  }, [fetchTransactions]);

  // Group transactions by date
  const groupedByDate = useMemo(() => {
    const groups = new Map<
      string,
      { date: string; items: TransactionDTO[]; dayExpense: number; dayIncome: number }
    >();

    for (const tx of transactions) {
      const entry = groups.get(tx.txDate) ?? {
        date: tx.txDate,
        items: [],
        dayExpense: 0,
        dayIncome: 0,
      };
      entry.items.push(tx);
      const amt = Number(tx.amount);
      if (tx.type === "EXPENSE") entry.dayExpense += amt;
      if (tx.type === "INCOME") entry.dayIncome += amt;
      groups.set(tx.txDate, entry);
    }

    return Array.from(groups.values());
  }, [transactions]);

  const activeFilterCount =
    (typeFilter !== "ALL" ? 1 : 0) +
    (ownerFilter !== "ALL" ? 1 : 0) +
    (accountFilter !== "ALL" ? 1 : 0) +
    (categoryFilter !== "ALL" ? 1 : 0) +
    (reimburseOnlyPending ? 1 : 0);

  function resetFilters() {
    setTypeFilter("ALL");
    setOwnerFilter("ALL");
    setAccountFilter("ALL");
    setCategoryFilter("ALL");
    setReimburseOnlyPending(false);
    setSearch("");
  }

  async function toggleReimbursementStatus(tx: TransactionDTO) {
    setUpdatingId(tx.id);
    const nextStatus =
      tx.reimbursementStatus === "REIMBURSED" ? "PENDING" : "REIMBURSED";
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reimbursementStatus: nextStatus }),
      });
      if (res.ok) {
        await fetchTransactions();
      }
    } finally {
      setUpdatingId(null);
    }
  }

  function formatThaiDateHeading(isoDate: string): string {
    const [y, m, d] = isoDate.split("-").map(Number);
    if (!y || !m || !d) return isoDate;
    return new Date(y, m - 1, d).toLocaleDateString("th-TH", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            รายการรายรับ-รายจ่าย
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            บันทึกรายการ ค้นหา กรองย้อนหลัง และติดตามค่าใช้จ่ายบริษัทรอเบิก
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/settings/categories"
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
          >
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            หมวดหมู่
          </Link>
          <Link
            href="/settings/rules"
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            กฎ Note
          </Link>
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setDrawerOpen(true);
            }}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            บันทึกรายการ
          </button>
        </div>
      </div>

      {/* Month Navigator & Summary Strip */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={allMonths}
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              aria-label="เดือนก่อนหน้า"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[140px] text-center text-sm font-bold text-slate-900 dark:text-white">
              {allMonths ? "ทั้งหมดทุกเดือน" : formatThaiMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              disabled={allMonths}
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              aria-label="เดือนถัดไป"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            aria-pressed={allMonths}
            onClick={() => setAllMonths((prev) => !prev)}
            className={cn(
              "min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer",
              allMonths
                ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            )}
          >
            {allMonths ? "กลับดูรายเดือน" : "ดูทุกเดือน"}
          </button>
        </div>

        {/* 4-Column Financial Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-100 dark:divide-slate-800">
          <div className="p-3.5 sm:p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">รายรับรวม</div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {formatBaht(summary.totalIncome, true)}
            </div>
          </div>
          <div className="p-3.5 sm:p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">รายจ่ายส่วนตัว</div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {formatBaht(summary.totalExpense)}
            </div>
          </div>
          <div className="p-3.5 sm:p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">คงเหลือสุทธิ</div>
            <div
              className={cn(
                "text-base sm:text-lg font-bold tabular-nums mt-0.5",
                summary.net >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              )}
            >
              {formatBaht(summary.net, true)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setReimburseOnlyPending((prev) => !prev);
              setTypeFilter("ALL");
            }}
            className={cn(
              "p-3.5 sm:p-4 text-left transition-colors cursor-pointer",
              reimburseOnlyPending
                ? "bg-teal-50 dark:bg-teal-950/40"
                : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
            )}
          >
            <div className="flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300 font-medium">
              <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
              รอเบิกบริษัท
            </div>
            <div className="text-base sm:text-lg font-bold tabular-nums text-teal-700 dark:text-teal-300 mt-0.5">
              {formatBaht(summary.pendingReimbursement)}
            </div>
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อรายการ, Note, หมวดหมู่ หรือ Ref ID..."
              aria-label="ค้นหารายการ"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((s) => !s)}
            className={cn(
              "min-h-[44px] px-3.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0",
              showFilters || activeFilterCount > 0
                ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            )}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">ตัวกรอง</span>
            {activeFilterCount > 0 && (
              <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Collapsible Filter Panel */}
        {showFilters && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3.5 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="filter-type"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  ประเภท
                </label>
                <select
                  id="filter-type"
                  value={typeFilter}
                  onChange={(e) => {
                    setReimburseOnlyPending(false);
                    setTypeFilter(e.target.value as TransactionType | "ALL");
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="ALL">ทุกประเภท</option>
                  <option value="EXPENSE">รายจ่าย</option>
                  <option value="INCOME">รายรับ</option>
                  <option value="REIMBURSABLE">ค่าใช้จ่ายบริษัท</option>
                  <option value="TRANSFER">โอนระหว่างบัญชี</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-owner"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  เจ้าของรายการ
                </label>
                <select
                  id="filter-owner"
                  value={ownerFilter}
                  onChange={(e) =>
                    setOwnerFilter(e.target.value as OwnerType | "ALL")
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="ALL">ทุกคน</option>
                  {OWNER_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-account"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  บัญชี
                </label>
                <select
                  id="filter-account"
                  value={accountFilter}
                  onChange={(e) =>
                    setAccountFilter(e.target.value as AccountType | "ALL")
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="ALL">ทุกบัญชี</option>
                  {ACCOUNT_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-category"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  หมวดหมู่
                </label>
                <select
                  id="filter-category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="ALL">ทุกหมวดหมู่</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.isArchived ? " (ปิดใช้งาน)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeFilterCount > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  ล้างตัวกรองทั้งหมด
                </button>
              </div>
            )}
          </div>
        )}

        {/* Active Reimburse-only Notice */}
        {reimburseOnlyPending && (
          <div className="flex items-center justify-between rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 px-4 py-2.5 text-xs text-teal-800 dark:text-teal-200">
            <span className="font-medium">
              กำลังแสดงเฉพาะค่าใช้จ่ายบริษัทที่สถานะ &ldquo;รอเบิกคืน&rdquo;
            </span>
            <button
              type="button"
              onClick={() => setReimburseOnlyPending(false)}
              className="font-semibold underline cursor-pointer"
            >
              แสดงทั้งหมด
            </button>
          </div>
        )}
      </div>

      {/* Transaction List */}
      {loading ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="flex items-center gap-3.5 p-4 animate-pulse">
              <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
              <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
          <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <ReceiptText className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            ยังไม่มีรายการในช่วงเวลานี้
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
            {activeFilterCount > 0 || search
              ? "ลองล้างตัวกรองหรือเปลี่ยนช่วงเดือนที่ค้นหา"
              : "เริ่มต้นจดรายรับ-รายจ่ายด้วยปุ่มด้านล่าง หรือรออัปโหลดสลิปใน Slip Inbox"}
          </p>
          <div className="mt-5 flex items-center justify-center gap-2.5">
            {(activeFilterCount > 0 || search) && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                ล้างตัวกรอง
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setDrawerOpen(true);
              }}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              บันทึกรายการใหม่
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <section
              key={group.date}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              {/* Date Group Header */}
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {formatThaiDateHeading(group.date)}
                </h2>
                <div className="flex items-center gap-3 text-xs tabular-nums">
                  {group.dayIncome > 0 && (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatBaht(group.dayIncome, true)}
                    </span>
                  )}
                  {group.dayExpense > 0 && (
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      -{formatBaht(group.dayExpense)}
                    </span>
                  )}
                </div>
              </div>

              {/* Rows */}
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {group.items.map((tx) => {
                  const isIncome = tx.type === "INCOME";
                  const isTransfer = tx.type === "TRANSFER";
                  const isReimbursable = tx.type === "REIMBURSABLE";
                  const isReimbursed = tx.reimbursementStatus === "REIMBURSED";

                  return (
                    <li
                      key={tx.id}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Clickable Main Row Area -> Opens Edit Drawer */}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTx(tx);
                          setDrawerOpen(true);
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <span
                          className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0 text-white"
                          style={{
                            backgroundColor: isTransfer
                              ? "#0284c7"
                              : (tx.categoryColor ??
                                (isIncome ? "#10b981" : "#64748b")),
                          }}
                          aria-hidden="true"
                        >
                          {isTransfer ? (
                            <ArrowLeftRight className="h-4 w-4" />
                          ) : (
                            <CategoryIcon
                              name={tx.categoryIcon ?? (isIncome ? "Wallet" : null)}
                              className="h-4 w-4"
                            />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {tx.title}
                            </span>
                            {isReimbursable && (
                              <span
                                className={cn(
                                  "text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0",
                                  isReimbursed
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                    : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                )}
                              >
                                {isReimbursed ? "เบิกคืนแล้ว" : "รอเบิกบริษัท"}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            <span>
                              {tx.categoryName ??
                                (isTransfer
                                  ? "โอนระหว่างบัญชี"
                                  : isIncome
                                    ? "รายรับ"
                                    : isReimbursable
                                      ? "รอเบิกบริษัท"
                                      : "ไม่ระบุหมวดหมู่")}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {tx.txTime.slice(0, 5)}
                            </span>
                            <span
                              className={cn(
                                "px-1.5 py-0.2 rounded text-[11px] font-medium",
                                getOwnerBadgeClass(tx.owner)
                              )}
                            >
                              {getOwnerLabel(tx.owner)}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {getAccountLabel(tx.account)}
                            </span>
                            {tx.note && tx.note !== tx.title && (
                              <span className="truncate max-w-[180px] text-slate-400">
                                — {tx.note}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-2">
                          <div
                            className={cn(
                              "text-sm sm:text-base font-bold tabular-nums",
                              isIncome
                                ? "text-emerald-600 dark:text-emerald-400"
                                : isTransfer
                                  ? "text-sky-600 dark:text-sky-400"
                                  : isReimbursable
                                    ? "text-teal-700 dark:text-teal-300"
                                    : "text-slate-900 dark:text-white"
                            )}
                          >
                            {isIncome
                              ? formatBaht(tx.amount, true)
                              : isTransfer
                                ? formatBaht(tx.amount)
                                : `-${formatBaht(tx.amount)}`}
                          </div>
                        </div>
                      </button>

                      {/* 1-Click Reimburse Action Button */}
                      {isReimbursable && (
                        <button
                          type="button"
                          disabled={updatingId === tx.id}
                          onClick={() => toggleReimbursementStatus(tx)}
                          title={
                            isReimbursed
                              ? "เปลี่ยนกลับเป็นรอเบิก"
                              : "ทำเครื่องหมายว่าได้รับเงินคืนแล้ว"
                          }
                          aria-label={
                            isReimbursed
                              ? "เปลี่ยนกลับเป็นรอเบิก"
                              : "ได้รับเงินคืนแล้ว"
                          }
                          className={cn(
                            "min-h-[38px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 border transition-colors shrink-0 cursor-pointer",
                            isReimbursed
                              ? "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              : "border-teal-600 bg-teal-600 hover:bg-teal-700 text-white"
                          )}
                        >
                          {isReimbursed ? (
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <>
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span className="hidden sm:inline">คืนแล้ว</span>
                            </>
                          )}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Floating Quick-Add Button on Mobile */}
      <button
        type="button"
        onClick={() => {
          setEditingTx(null);
          setDrawerOpen(true);
        }}
        aria-label="เพิ่มรายการใหม่"
        className="lg:hidden fixed right-4 bottom-20 z-30 h-14 w-14 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
      >
        <Plus className="h-6 w-6" aria-hidden="true" />
      </button>

      {/* Quick Manual Entry / Edit Drawer */}
      <TransactionDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => void fetchTransactions()}
        categories={categories}
        defaultOwner={currentOwner}
        editingTx={editingTx}
      />
    </div>
  );
}
