"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  Trash2,
  FlaskConical,
  Loader2,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import {
  OWNER_OPTIONS,
  getOwnerBadgeClass,
  getOwnerLabel,
} from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { CategoryDTO } from "@/components/transaction-drawer";
import type { OwnerType } from "@/db/schema";

interface RuleDTO {
  id: string;
  keyword: string;
  matchField: "NOTE" | "RECEIVER" | "ANY";
  categoryId: string;
  suggestedOwner: OwnerType | null;
  priority: number;
  isActive: boolean;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
}

interface TestResult {
  categoryName: string | null;
  suggestedOwner: OwnerType;
  suggestedType: string;
  matchedBy: "RULE" | "HISTORY" | "DEFAULT";
  matchedRuleKeyword?: string;
}

export default function KeywordRulesSettingsPage() {
  const [rules, setRules] = useState<RuleDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);

  // New rule form
  const [keyword, setKeyword] = useState("");
  const [matchField, setMatchField] = useState<"ANY" | "NOTE" | "RECEIVER">("ANY");
  const [categoryId, setCategoryId] = useState("");
  const [suggestedOwner, setSuggestedOwner] = useState<string>("");
  const [priority, setPriority] = useState("25");
  const [saving, setSaving] = useState(false);

  // Live Rule Tester
  const [testNote, setTestNote] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rulesRes, catsRes] = await Promise.all([
        fetch("/api/category-rules"),
        fetch("/api/categories"),
      ]);
      if (rulesRes.ok) {
        const d = await rulesRes.json();
        setRules(d.rules ?? []);
      }
      if (catsRes.ok) {
        const d = await catsRes.json();
        const list: CategoryDTO[] = d.categories ?? [];
        setCategories(list);
        if (!categoryId && list.length > 0) setCategoryId(list[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [categoryId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    if (!keyword.trim() || !categoryId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/category-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyword: keyword.trim(),
          matchField,
          categoryId,
          suggestedOwner: suggestedOwner || null,
          priority: Number(priority) || 50,
        }),
      });
      if (res.ok) {
        setKeyword("");
        await loadData();
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleRuleActive(rule: RuleDTO) {
    await fetch(`/api/category-rules/${rule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !rule.isActive }),
    });
    await loadData();
  }

  async function deleteRule(id: string) {
    await fetch(`/api/category-rules/${id}`, { method: "DELETE" });
    setRules((prev) => prev.filter((r) => r.id !== id));
  }

  async function handleTestRule(e: React.FormEvent) {
    e.preventDefault();
    if (!testNote.trim()) return;
    setTesting(true);
    try {
      const res = await fetch("/api/category-rules/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: testNote.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setTestResult(data.result);
      }
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Header */}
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
            กฎเดาหมวดหมู่อัตโนมัติจาก Note
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            เมื่อ OCR อ่าน Note ในสลิปเจอคำสำคัญเหล่านี้ ระบบจะเลือกหมวดหมู่และเจ้าของให้อัตโนมัติ
          </p>
        </div>
      </div>

      {/* Live Rule Tester */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <FlaskConical className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          ทดลองข้อความ Note จากสลิป
        </div>
        <form onSubmit={handleTestRule} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={testNote}
            onChange={(e) => setTestNote(e.target.value)}
            placeholder="ลองพิมพ์ Note เช่น ค่าไฟเดือนนี้, เติมน้ำมัน PTT, เบิกบริษัท..."
            aria-label="ข้อความ Note สำหรับทดสอบ"
            className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            disabled={testing}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {testing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            ทดสอบเดาหมวด
          </button>
        </form>

        {testResult && (
          <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-4 py-3 text-xs flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span>
              หมวดที่แนะนำ:{" "}
              <strong className="text-emerald-800 dark:text-emerald-200">
                {testResult.categoryName ?? "โอนระหว่างบัญชี (Dime)"}
              </strong>
            </span>
            <span>
              เจ้าของ:{" "}
              <strong>{getOwnerLabel(testResult.suggestedOwner)}</strong>
            </span>
            <span className="text-slate-500">
              ที่มา:{" "}
              {testResult.matchedBy === "RULE"
                ? `ตรงกฎ "${testResult.matchedRuleKeyword}"`
                : testResult.matchedBy === "HISTORY"
                  ? "จำจากประวัติเก่า"
                  : "ค่าเริ่มต้น"}
            </span>
          </div>
        )}
      </section>

      {/* Add New Rule Form */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          เพิ่มกฎ Keyword ใหม่
        </h2>
        <form
          onSubmit={handleCreateRule}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div className="lg:col-span-2">
            <label
              htmlFor="rule-kw"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              คำสำคัญ (Keyword)
            </label>
            <input
              id="rule-kw"
              type="text"
              required
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="เช่น อเมซอน, ชาบู, ค่าจอดรถ"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="rule-cat"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              จับคู่กับหมวดหมู่
            </label>
            <select
              id="rule-cat"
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
            <label
              htmlFor="rule-owner"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              เจ้าของแนะนำ
            </label>
            <select
              id="rule-owner"
              value={suggestedOwner}
              onChange={(e) => setSuggestedOwner(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="">ตามค่าหมวดหมู่</option>
              {OWNER_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              เพิ่มกฎ
            </button>
          </div>

          <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
            <label className="inline-flex items-center gap-2">
              <span>ตรวจจาก:</span>
              <select
                value={matchField}
                onChange={(e) =>
                  setMatchField(e.target.value as "ANY" | "NOTE" | "RECEIVER")
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="ANY">Note + ชื่อผู้รับ</option>
                <option value="NOTE">เฉพาะ Note</option>
                <option value="RECEIVER">เฉพาะชื่อผู้รับ</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-2">
              <span>ลำดับความสำคัญ (เลขน้อยมาก่อน):</span>
              <input
                type="number"
                min={1}
                max={999}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 tabular-nums"
              />
            </label>
          </div>
        </form>
      </section>

      {/* Rules List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {loading ? (
          [1, 2, 3, 4].map((n) => (
            <div key={n} className="p-4 flex items-center gap-3 animate-pulse">
              <div className="h-8 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-36 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ))
        ) : rules.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            ยังไม่มีกฎ Keyword — เพิ่มด้านบนเพื่อให้ระบบเดาหมวดจาก Note ได้แม่นยำขึ้น
          </div>
        ) : (
          rules.map((r) => (
            <div
              key={r.id}
              className={cn(
                "flex items-center justify-between gap-3 px-4 py-3",
                !r.isActive && "opacity-50"
              )}
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold text-xs text-slate-900 dark:text-white">
                  &ldquo;{r.keyword}&rdquo;
                </span>
                <span className="text-slate-400 text-xs" aria-hidden="true">
                  →
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span
                    className="h-6 w-6 rounded-md text-white inline-flex items-center justify-center"
                    style={{ backgroundColor: r.categoryColor }}
                    aria-hidden="true"
                  >
                    <CategoryIcon name={r.categoryIcon} className="h-3.5 w-3.5" />
                  </span>
                  {r.categoryName}
                </span>
                {r.suggestedOwner && (
                  <span
                    className={cn(
                      "px-1.5 py-0.5 rounded text-[11px] font-medium",
                      getOwnerBadgeClass(r.suggestedOwner)
                    )}
                  >
                    {getOwnerLabel(r.suggestedOwner)}
                  </span>
                )}
                <span className="text-[11px] text-slate-400 tabular-nums">
                  P{r.priority}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleRuleActive(r)}
                  aria-label={r.isActive ? "ปิดกฎนี้ชั่วคราว" : "เปิดใช้กฎนี้"}
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {r.isActive ? (
                    <ToggleRight className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <ToggleLeft className="h-5 w-5 text-slate-400" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => deleteRule(r.id)}
                  aria-label={`ลบกฎ ${r.keyword}`}
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
