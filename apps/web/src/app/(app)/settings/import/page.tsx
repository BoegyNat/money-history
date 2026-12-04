"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  PiggyBank,
} from "lucide-react";
import { cn, formatBaht } from "@/lib/utils";
import { getOwnerLabel } from "@/lib/constants";
import type { CategoryDTO } from "@/components/transaction-drawer";
import type { CsvColumnMapping } from "@/lib/csv";
import type { OwnerType } from "@/db/schema";

interface PreviewRow {
  rowNumber: number;
  valid: boolean;
  isDuplicate: boolean;
  errors: string[];
  txDate: string | null;
  txTime: string;
  amount: number | null;
  title: string;
  note: string;
  rawCategory: string;
  categoryMatched: boolean;
  categoryName: string;
  owner: OwnerType;
}

interface PreviewResponse {
  headers: string[];
  mapping: CsvColumnMapping;
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  unmatchedCategories: string[];
  sampleRows: PreviewRow[];
}

const MAPPING_FIELDS: Array<{
  key: keyof CsvColumnMapping;
  label: string;
  required?: boolean;
}> = [
  { key: "dateCol", label: "คอลัมน์วันที่", required: true },
  { key: "amountCol", label: "คอลัมน์จำนวนเงิน", required: true },
  { key: "categoryCol", label: "คอลัมน์ประเภท/หมวดหมู่" },
  { key: "titleCol", label: "คอลัมน์ชื่อรายการ" },
  { key: "ownerCol", label: "คอลัมน์ของใคร (โบกี้/กวาง)" },
  { key: "timeCol", label: "คอลัมน์เวลา" },
  { key: "accountCol", label: "คอลัมน์บัญชี" },
  { key: "noteCol", label: "คอลัมน์หมายเหตุ" },
];

export default function ImportExportSettingsPage() {
  const fileRef = useRef<HTMLInputElement>(null);

  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [csvText, setCsvText] = useState<string>("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [categoryOverrides, setCategoryOverrides] = useState<
    Record<string, string>
  >({});

  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<{
    importedCount: number;
    skippedCount: number;
  } | null>(null);

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d) => setCategories(d.categories ?? []));
  }, []);

  async function runPreview(text: string, customMapping?: CsvColumnMapping) {
    setLoadingPreview(true);
    setError(null);
    setCommitResult(null);
    try {
      const res = await fetch("/api/import/csv/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: text, mapping: customMapping }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ไม่สามารถอ่านไฟล์ CSV ได้");
        setPreview(null);
        return;
      }
      setPreview(data);
      setMapping(data.mapping);
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleFileSelect(file: File) {
    setFileName(file.name);
    const text = await file.text();
    setCsvText(text);
    setCategoryOverrides({});
    await runPreview(text);
  }

  function handleMappingChange(key: keyof CsvColumnMapping, val: string) {
    if (!mapping || !csvText) return;
    const next = { ...mapping, [key]: val };
    setMapping(next);
    void runPreview(csvText, next);
  }

  async function handleCommit() {
    if (!csvText || !mapping) return;
    setCommitting(true);
    setError(null);
    try {
      const res = await fetch("/api/import/csv/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText, mapping, categoryOverrides }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "นำเข้าข้อมูลไม่สำเร็จ");
        return;
      }
      setCommitResult({
        importedCount: data.importedCount,
        skippedCount: data.skippedCount,
      });
      await runPreview(csvText, mapping);
    } finally {
      setCommitting(false);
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
            นำเข้า Google Sheet (CSV) & สำรองข้อมูล
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            ย้ายประวัติรายรับ-รายจ่าย 4–5 เดือนเดิมเข้ามาในแอป และดาวน์โหลด CSV สำรองได้ทุกเมื่อ
          </p>
        </div>
      </div>

      {/* Export Backup Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          ส่งออกข้อมูลสำรอง (UTF-8 CSV เปิดใน Excel ภาษาไทยไม่เพี้ยน)
        </h2>
        <div className="flex flex-wrap gap-2.5">
          <a
            href="/api/export/csv?kind=transactions"
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            ส่งออกรายการธุรกรรมทั้งหมด (.csv)
          </a>
          <a
            href="/api/export/csv?kind=savings"
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <PiggyBank className="h-4 w-4 text-sky-600" aria-hidden="true" />
            ส่งออกประวัติเงินออม Dime (.csv)
          </a>
        </div>
      </section>

      {/* Import CSV Wizard */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            นำเข้าข้อมูลจาก Google Sheet เดิม (.csv)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ใน Google Sheet ไปที่ <strong>ไฟล์ → ดาวน์โหลด → ค่าที่คั่นด้วยเครื่องหมายจุลภาค (.csv)</strong>{" "}
            แล้วนำมาอัปโหลดที่นี่ รองรับทั้งวันที่ พ.ศ. และ ค.ศ. พร้อมกันข้อมูลซ้ำอัตโนมัติ
          </p>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              void handleFileSelect(f);
              e.target.value = "";
            }
          }}
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loadingPreview}
            onClick={() => fileRef.current?.click()}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loadingPreview ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            เลือกไฟล์ CSV จาก Google Sheet
          </button>
          {fileName && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              {fileName}
            </span>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-4 py-3 text-xs text-rose-700 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {commitResult && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            นำเข้าสำเร็จ {commitResult.importedCount} รายการ (ข้ามรายการซ้ำ/ไม่สมบูรณ์{" "}
            {commitResult.skippedCount} รายการ)
          </div>
        )}

        {preview && mapping && (
          <div className="space-y-5 pt-2 border-t border-slate-100 dark:border-slate-800">
            {/* Column Mapping Grid */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                1. จับคู่คอลัมน์จากไฟล์ CSV (ระบบเดาให้อัตโนมัติ ปรับแก้ได้)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {MAPPING_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      {f.label}
                      {f.required && <span className="text-rose-500"> *</span>}
                    </label>
                    <select
                      value={mapping[f.key]}
                      onChange={(e) =>
                        handleMappingChange(f.key, e.target.value)
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    >
                      <option value="">-- ไม่ใช้ --</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {/* Unmatched Category Mapping */}
            {preview.unmatchedCategories.length > 0 && (
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  พบชื่อหมวดหมู่ในไฟล์เดิมที่ไม่ตรงกับ 18 หมวดหลัก (เลือกจับคู่ได้เลย)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {preview.unmatchedCategories.map((rawCat) => (
                    <div key={rawCat} className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-[110px] truncate">
                        &ldquo;{rawCat}&rdquo;
                      </span>
                      <span className="text-slate-400 text-xs">→</span>
                      <select
                        value={categoryOverrides[rawCat] ?? ""}
                        onChange={(e) =>
                          setCategoryOverrides((prev) => ({
                            ...prev,
                            [rawCat]: e.target.value,
                          }))
                        }
                        className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value="">ค่าใช้จ่ายอื่นๆ (ค่าเริ่มต้น)</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3">
                <div className="text-[11px] text-slate-500">ทั้งหมดในไฟล์</div>
                <div className="text-lg font-bold tabular-nums">{preview.totalRows}</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-3">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  พร้อมนำเข้าใหม่
                </div>
                <div className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {preview.validCount}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 p-3">
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  ซ้ำข้ามอัตโนมัติ
                </div>
                <div className="text-lg font-bold tabular-nums text-amber-700 dark:text-amber-300">
                  {preview.duplicateCount}
                </div>
              </div>
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3">
                <div className="text-[11px] text-rose-700 dark:text-rose-300">
                  ข้อมูลไม่สมบูรณ์
                </div>
                <div className="text-lg font-bold tabular-nums text-rose-700 dark:text-rose-300">
                  {preview.errorCount}
                </div>
              </div>
            </div>

            {/* Sample Preview Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">แถว</th>
                    <th className="px-3 py-2">วันที่</th>
                    <th className="px-3 py-2">รายการ</th>
                    <th className="px-3 py-2">หมวดหมู่</th>
                    <th className="px-3 py-2">เจ้าของ</th>
                    <th className="px-3 py-2 text-right">จำนวน</th>
                    <th className="px-3 py-2">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.sampleRows.map((r) => (
                    <tr
                      key={r.rowNumber}
                      className={cn(
                        r.isDuplicate && "opacity-50",
                        !r.valid && "bg-rose-50/40 dark:bg-rose-950/20"
                      )}
                    >
                      <td className="px-3 py-2 tabular-nums text-slate-400">
                        {r.rowNumber}
                      </td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                        {r.txDate ?? "-"}
                      </td>
                      <td className="px-3 py-2 max-w-[180px] truncate font-medium">
                        {r.title}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {r.categoryName}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {getOwnerLabel(r.owner)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">
                        {r.amount !== null ? formatBaht(r.amount) : "-"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {!r.valid ? (
                          <span className="text-rose-600 font-medium">
                            {r.errors[0]}
                          </span>
                        ) : r.isDuplicate ? (
                          <span className="text-amber-600 font-medium">ซ้ำข้าม</span>
                        ) : (
                          <span className="text-emerald-600 font-medium">พร้อมนำเข้า</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={committing || preview.validCount === 0}
                onClick={() => void handleCommit()}
                className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {committing && <Loader2 className="h-4 w-4 animate-spin" />}
                ยืนยันนำเข้า {preview.validCount} รายการเข้าฐานข้อมูล
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
