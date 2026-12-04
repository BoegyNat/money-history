"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  Pencil,
  Archive,
  ArchiveRestore,
  ChevronUp,
  ChevronDown,
  Loader2,
  X,
} from "lucide-react";
import {
  CATEGORY_ICON_NAMES,
  CategoryIcon,
} from "@/components/category-icon";
import {
  CATEGORY_COLORS,
  CATEGORY_TYPE_OPTIONS,
  OWNER_OPTIONS,
  getOwnerBadgeClass,
  getOwnerLabel,
} from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { CategoryDTO } from "@/components/transaction-drawer";
import type { CategoryType, OwnerType } from "@/db/schema";

export default function CategoriesSettingsPage() {
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);

  // Create/Edit form state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryDTO | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<CategoryType>("EXPENSE");
  const [icon, setIcon] = useState("Tag");
  const [color, setColor] = useState<string>(CATEGORY_COLORS[0]);
  const [defaultOwner, setDefaultOwner] = useState<OwnerType>("SHARED");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/categories?includeArchived=true");
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  function openCreate() {
    setEditing(null);
    setName("");
    setType("EXPENSE");
    setIcon("Tag");
    setColor(CATEGORY_COLORS[0]);
    setDefaultOwner("SHARED");
    setError(null);
    setFormOpen(true);
  }

  function openEdit(cat: CategoryDTO) {
    setEditing(cat);
    setName(cat.name);
    setType(cat.type);
    setIcon(cat.icon);
    setColor(cat.color);
    setDefaultOwner(cat.defaultOwner);
    setError(null);
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const url = editing
        ? `/api/categories/${editing.id}`
        : "/api/categories";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          type,
          icon,
          color,
          defaultOwner,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ไม่สามารถบันทึกหมวดหมู่ได้");
        return;
      }
      setFormOpen(false);
      await loadCategories();
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive(cat: CategoryDTO) {
    await fetch(`/api/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: !cat.isArchived }),
    });
    await loadCategories();
  }

  async function moveOrder(cat: CategoryDTO, direction: -1 | 1) {
    const activeList = categories.filter((c) => !c.isArchived);
    const idx = activeList.findIndex((c) => c.id === cat.id);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= activeList.length) return;

    const other = activeList[swapIdx];
    await Promise.all([
      fetch(`/api/categories/${cat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sortOrder: other.sortOrder }),
      }),
      fetch(`/api/categories/${other.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sortOrder: cat.sortOrder }),
      }),
    ]);
    await loadCategories();
  }

  const visibleCategories = showArchived
    ? categories
    : categories.filter((c) => !c.isArchived);

  const archivedCount = categories.filter((c) => c.isArchived).length;

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <Link
            href="/settings"
            aria-label="กลับไปหน้าตั้งค่า"
            className="mt-0.5 h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              จัดการหมวดหมู่ (Dynamic)
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              เพิ่ม แก้ไข เปลี่ยนสี-ไอคอน หรือซ่อนหมวดหมู่ได้ทันทีโดยไม่กระทบข้อมูลเก่า
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          เพิ่มหมวดหมู่ใหม่
        </button>
      </div>

      {/* Inline Create / Edit Panel */}
      {formOpen && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-500/50 p-5 space-y-4 animate-fade-in">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {editing ? `แก้ไขหมวดหมู่: ${editing.name}` : "สร้างหมวดหมู่ใหม่"}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="ปิดฟอร์ม"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="cat-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  ชื่อหมวดหมู่
                </label>
                <input
                  id="cat-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น ค่าสัตว์เลี้ยง, ค่าฟิตเนส"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="cat-type"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  ประเภทหลัก
                </label>
                <select
                  id="cat-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as CategoryType)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {CATEGORY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cat-owner"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  เจ้าของแนะนำ (Default)
                </label>
                <select
                  id="cat-owner"
                  value={defaultOwner}
                  onChange={(e) =>
                    setDefaultOwner(e.target.value as OwnerType)
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {OWNER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Color Picker */}
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                สีประจำหมวดหมู่
              </span>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`เลือกสี ${hex}`}
                    aria-pressed={color === hex}
                    onClick={() => setColor(hex)}
                    className={cn(
                      "h-8 w-8 rounded-lg transition-transform cursor-pointer",
                      color === hex &&
                        "ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110"
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Icon Picker */}
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                ไอคอน
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_ICON_NAMES.map((iconName) => {
                  const selected = icon === iconName;
                  return (
                    <button
                      key={iconName}
                      type="button"
                      aria-label={`เลือกไอคอน ${iconName}`}
                      aria-pressed={selected}
                      onClick={() => setIcon(iconName)}
                      className={cn(
                        "h-10 w-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer",
                        selected
                          ? "border-transparent text-white"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      )}
                      style={selected ? { backgroundColor: color } : undefined}
                    >
                      <CategoryIcon name={iconName} className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {saving && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {editing ? "บันทึกการแก้ไข" : "สร้างหมวดหมู่"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          แสดง {visibleCategories.length} หมวดหมู่
          {archivedCount > 0 && ` (ซ่อนไว้ ${archivedCount} หมวด)`}
        </span>
        {archivedCount > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived((s) => !s)}
            className="font-semibold text-emerald-600 hover:underline cursor-pointer"
          >
            {showArchived ? "ซ่อนหมวดที่ปิดใช้งาน" : "แสดงหมวดที่ปิดใช้งาน"}
          </button>
        )}
      </div>

      {/* Category List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {loading ? (
          [1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="flex items-center gap-3 p-4 animate-pulse">
              <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-36 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))
        ) : (
          visibleCategories.map((cat, idx) => (
            <div
              key={cat.id}
              className={cn(
                "flex items-center justify-between gap-3 px-4 py-3",
                cat.isArchived && "opacity-55 bg-slate-50/50 dark:bg-slate-800/30"
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="h-10 w-10 rounded-xl text-white flex items-center justify-center shrink-0"
                  style={{ backgroundColor: cat.color }}
                  aria-hidden="true"
                >
                  <CategoryIcon name={cat.icon} className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {cat.name}
                    </span>
                    {cat.type === "INCOME" && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        รายรับ
                      </span>
                    )}
                    {cat.type === "REIMBURSABLE" && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
                        รอเบิกบริษัท
                      </span>
                    )}
                    {cat.isArchived && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        ปิดใช้งาน
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                    <span>แนะนำเจ้าของ:</span>
                    <span
                      className={cn(
                        "px-1.5 py-0.2 rounded text-[11px] font-medium",
                        getOwnerBadgeClass(cat.defaultOwner)
                      )}
                    >
                      {getOwnerLabel(cat.defaultOwner)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!cat.isArchived && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveOrder(cat, -1)}
                      aria-label={`เลื่อน ${cat.name} ขึ้น`}
                      className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={
                        idx ===
                        visibleCategories.filter((c) => !c.isArchived).length - 1
                      }
                      onClick={() => moveOrder(cat, 1)}
                      aria-label={`เลื่อน ${cat.name} ลง`}
                      className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => openEdit(cat)}
                  aria-label={`แก้ไข ${cat.name}`}
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => toggleArchive(cat)}
                  aria-label={
                    cat.isArchived
                      ? `กู้คืนหมวดหมู่ ${cat.name}`
                      : `ปิดใช้งานหมวดหมู่ ${cat.name}`
                  }
                  title={cat.isArchived ? "เปิดใช้งานอีกครั้ง" : "ซ่อน/ปิดใช้งาน"}
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                >
                  {cat.isArchived ? (
                    <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Archive className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
