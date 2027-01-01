"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Upload,
  Check,
  CheckCheck,
  X,
  ScanLine,
  ShieldCheck,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CopyCheck,
  RefreshCw,
  ExternalLink,
  PenLine,
} from "lucide-react";
import {
  ACCOUNT_OPTIONS,
  OWNER_OPTIONS,
  TRANSACTION_TYPE_OPTIONS,
  getAccountLabel,
  getLocalDateString,
  getOwnerLabel,
} from "@/lib/constants";
import { cn, formatBaht } from "@/lib/utils";
import type { CategoryDTO } from "@/components/transaction-drawer";
import type { AccountType, OwnerType, SlipStatus, TransactionType } from "@/db/schema";

interface SlipInboxDTO {
  id: string;
  status: SlipStatus;
  refId: string | null;
  parsedAmount: string | null;
  parsedDate: string | null;
  parsedTime: string | null;
  parsedBank: AccountType | null;
  parsedNote: string;
  parsedReceiver: string;
  rawOcrText: string;
  ocrConfidence: string | null;
  suggestedCategoryId: string | null;
  suggestedOwner: OwnerType | null;
  suggestedType: TransactionType;
  ingestChannel: string;
  createdAt: string;
  suggestedCategoryName: string | null;
  uploadedByName: string | null;
  uploadedByOwnerCode: OwnerType | null;
}

interface SlipDraft {
  type: TransactionType;
  amount: string;
  txDate: string;
  txTime: string;
  title: string;
  note: string;
  categoryId: string;
  owner: OwnerType;
  account: AccountType;
}

interface BatchProgress {
  total: number;
  done: number;
  queued: number;
  duplicates: number;
  failed: number;
  errors: string[];
}

interface OcrHealthState {
  status: "CHECKING" | "READY" | "WAKING" | "DOWN" | "UNREACHABLE";
  message: string;
  httpStatus?: number;
  latencyMs?: number;
}

async function compressSlipImage(file: File): Promise<File> {
  // Keep small images untouched; resize large phone screenshots > 1280px wide
  if (file.size < 350_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxWidth = 1280;
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const targetW = Math.round(bitmap.width * scale);
    const targetH = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88)
    );
    if (!blob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export default function SlipInboxPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<SlipStatus>("PENDING_REVIEW");
  const [slips, setSlips] = useState<SlipInboxDTO[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [drafts, setDrafts] = useState<Record<string, SlipDraft>>({});
  const [expandedRawId, setExpandedRawId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [rowError, setRowError] = useState<Record<string, string>>({});

  // Batch upload state
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [ocrHealth, setOcrHealth] = useState<OcrHealthState>({
    status: "CHECKING",
    message: "กำลังตรวจสอบ/ปลุกเซิร์ฟเวอร์ OpenThai 2.2 OCR...",
  });

  const checkOcrHealth = useCallback(async () => {
    setOcrHealth((prev) => ({
      ...prev,
      status: "CHECKING",
      message: "กำลังตรวจสอบ/ปลุกเซิร์ฟเวอร์ OpenThai 2.2 OCR...",
    }));
    try {
      const res = await fetch("/api/slips/warmup", { cache: "no-store" });
      if (!res.ok) {
        setOcrHealth({
          status: "UNREACHABLE",
          message: `ตรวจสอบสถานะ OCR ไม่สำเร็จ (HTTP ${res.status})`,
          httpStatus: res.status,
        });
        return;
      }
      const data = await res.json();
      setOcrHealth({
        status: data.status ?? (data.ready ? "READY" : "DOWN"),
        message:
          data.message ??
          (data.ready
            ? "ระบบ OpenThai 2.2 OCR พร้อมใช้งาน"
            : "เซิร์ฟเวอร์ OCR ไม่พร้อมใช้งานชั่วคราว"),
        httpStatus: data.httpStatus,
        latencyMs: data.latencyMs,
      });
    } catch {
      setOcrHealth({
        status: "UNREACHABLE",
        message: "ไม่สามารถเชื่อมต่อตรวจสอบสถานะ OCR ได้ในขณะนี้",
      });
    }
  }, []);

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d) => setCategories(d.categories ?? []));
    // Quietly wake & check Render Free Tier OCR worker while user browses or picks slips
    void checkOcrHealth();
  }, [checkOcrHealth]);

  const loadSlips = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/slips/inbox?status=${tab}`);
      if (res.ok) {
        const data = await res.json();
        const list: SlipInboxDTO[] = data.slips ?? [];
        setSlips(list);
        setPendingCount(data.pendingCount ?? 0);

        // Initialize drafts for pending slips
        const nextDrafts: Record<string, SlipDraft> = {};
        for (const s of list) {
          nextDrafts[s.id] = {
            type: s.suggestedType,
            amount: s.parsedAmount ? String(Number(s.parsedAmount)) : "",
            txDate: s.parsedDate ?? getLocalDateString(),
            txTime: s.parsedTime ? s.parsedTime.slice(0, 5) : "00:00",
            title:
              s.parsedNote?.trim() ||
              s.parsedReceiver?.trim() ||
              s.suggestedCategoryName ||
              "",
            note: s.parsedNote ?? "",
            categoryId: s.suggestedCategoryId ?? "",
            owner: s.suggestedOwner ?? s.uploadedByOwnerCode ?? "BOGIE",
            account: s.parsedBank ?? "SCB",
          };
        }
        setDrafts(nextDrafts);
      }
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void loadSlips();
  }, [loadSlips]);

  function updateDraft(id: string, patch: Partial<SlipDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
    setRowError((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  async function processFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList)
      .filter((f) => f.type.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(f.name))
      .slice(0, 20);

    if (files.length === 0) return;

    setUploading(true);
    const state: BatchProgress = {
      total: files.length,
      done: 0,
      queued: 0,
      duplicates: 0,
      failed: 0,
      errors: [],
    };
    setProgress({ ...state });

    // If Render worker isn't confirmed READY yet, wake it via lightweight GET /health first
    // so parallel multipart uploads don't hit a cold-starting Free Tier proxy simultaneously.
    if (ocrHealth.status !== "READY") {
      await checkOcrHealth();
    }

    // Parallel queue of concurrency = 2
    let cursor = 0;
    let sawServiceError = false;
    async function worker() {
      while (cursor < files.length) {
        const idx = cursor++;
        const rawFile = files[idx];
        try {
          const readyFile = await compressSlipImage(rawFile);
          const fd = new FormData();
          fd.append("file", readyFile, rawFile.name);
          fd.append("channel", "PWA_BATCH");

          const res = await fetch("/api/slips/ingest", {
            method: "POST",
            body: fd,
          });
          const data = await res.json().catch(() => ({}));

          if (res.status === 201 && data.status === "QUEUED") {
            state.queued++;
          } else if (res.ok && data.status === "DUPLICATE") {
            state.duplicates++;
          } else {
            state.failed++;
            if (
              res.status === 502 ||
              res.status === 503 ||
              res.status === 504 ||
              data.code === "OCR_UPSTREAM_UNAVAILABLE" ||
              data.code === "OCR_TIMEOUT" ||
              data.code === "OCR_UNREACHABLE"
            ) {
              sawServiceError = true;
            }
            state.errors.push(`${rawFile.name}: ${data.error || "อ่านไม่สำเร็จ"}`);
          }
        } catch {
          state.failed++;
          sawServiceError = true;
          state.errors.push(`${rawFile.name}: เชื่อมต่อเซิร์ฟเวอร์ไม่ได้`);
        } finally {
          state.done++;
          setProgress({ ...state, errors: [...state.errors] });
        }
      }
    }

    await Promise.all([worker(), worker()]);
    setUploading(false);
    setTab("PENDING_REVIEW");
    await loadSlips();
    if (sawServiceError) {
      void checkOcrHealth();
    } else if (state.queued > 0 || state.duplicates > 0) {
      setOcrHealth((prev) =>
        prev.status === "READY"
          ? prev
          : {
              status: "READY",
              message: "ระบบ OpenThai 2.2 OCR พร้อมใช้งาน",
            }
      );
    }
  }

  async function handleConfirmOne(slipId: string) {
    const draft = drafts[slipId];
    if (!draft) return;

    const amt = parseFloat(draft.amount);
    if (Number.isNaN(amt) || amt <= 0) {
      setRowError((prev) => ({
        ...prev,
        [slipId]: "กรุณากรอกจำนวนเงินที่ถูกต้องก่อนยืนยัน",
      }));
      return;
    }
    if (draft.type !== "TRANSFER" && draft.type !== "INCOME" && !draft.categoryId) {
      setRowError((prev) => ({
        ...prev,
        [slipId]: "กรุณาเลือกหมวดหมู่ก่อนยืนยัน",
      }));
      return;
    }

    setBusyId(slipId);
    try {
      const res = await fetch(`/api/slips/${slipId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: draft.type,
          amount: amt,
          txDate: draft.txDate,
          txTime: draft.txTime,
          title: draft.title.trim(),
          note: draft.note.trim(),
          categoryId:
            draft.type === "TRANSFER" ? null : draft.categoryId || null,
          owner: draft.owner,
          account: draft.account,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRowError((prev) => ({
          ...prev,
          [slipId]: data.error || "ไม่สามารถยืนยันสลิปได้",
        }));
        return;
      }
      setSlips((prev) => prev.filter((s) => s.id !== slipId));
      setPendingCount((c) => Math.max(0, c - 1));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectOne(slipId: string) {
    setBusyId(slipId);
    try {
      const res = await fetch(`/api/slips/${slipId}/reject`, {
        method: "POST",
      });
      if (res.ok) {
        setSlips((prev) => prev.filter((s) => s.id !== slipId));
        setPendingCount((c) => Math.max(0, c - 1));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmAll() {
    setConfirmingAll(true);
    try {
      const res = await fetch("/api/slips/confirm-all", { method: "POST" });
      if (res.ok) {
        await loadSlips();
      }
    } finally {
      setConfirmingAll(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Slip Inbox (OpenThai 2.2 OCR)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            อัปโหลดสลิป SCB / กสิกร / Dime / เป๋าตัง ทีละหลายใบ — ตรวจแล้วกดยืนยันใน 1 คลิก
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Live OCR Health Pill */}
          <button
            type="button"
            onClick={() => void checkOcrHealth()}
            disabled={ocrHealth.status === "CHECKING"}
            title={ocrHealth.message}
            className={cn(
              "min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:cursor-wait",
              ocrHealth.status === "READY" &&
                "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70",
              (ocrHealth.status === "CHECKING" || ocrHealth.status === "WAKING") &&
                "border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300",
              (ocrHealth.status === "DOWN" || ocrHealth.status === "UNREACHABLE") &&
                "border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100/80 dark:hover:bg-rose-950/70"
            )}
          >
            {ocrHealth.status === "CHECKING" || ocrHealth.status === "WAKING" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <span
                className={cn(
                  "h-2 w-2 rounded-full shrink-0",
                  ocrHealth.status === "READY" ? "bg-emerald-500" : "bg-rose-500"
                )}
                aria-hidden="true"
              />
            )}
            <span>
              {ocrHealth.status === "READY" && "OCR พร้อมใช้งาน"}
              {ocrHealth.status === "CHECKING" && "กำลังเช็ก/ปลุก OCR..."}
              {ocrHealth.status === "WAKING" && "OCR กำลังปลุกเครื่อง..."}
              {(ocrHealth.status === "DOWN" || ocrHealth.status === "UNREACHABLE") &&
                `OCR ขัดข้องชั่วคราว${ocrHealth.httpStatus ? ` (${ocrHealth.httpStatus})` : ""}`}
            </span>
            {ocrHealth.status === "READY" && typeof ocrHealth.latencyMs === "number" && (
              <span className="text-[11px] opacity-75 tabular-nums">
                {ocrHealth.latencyMs}ms
              </span>
            )}
            <RefreshCw
              className={cn(
                "h-3 w-3 opacity-70 shrink-0",
                ocrHealth.status === "CHECKING" && "animate-spin"
              )}
              aria-hidden="true"
            />
          </button>

          {tab === "PENDING_REVIEW" && slips.length > 1 && (
            <button
              type="button"
              disabled={confirmingAll}
              onClick={handleConfirmAll}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              {confirmingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
              )}
              ยืนยันทั้งหมด ({slips.length} ใบ)
            </button>
          )}
        </div>
      </div>

      {/* OCR Outage / Unreachable Callout Banner */}
      {(ocrHealth.status === "DOWN" || ocrHealth.status === "UNREACHABLE") && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-semibold text-rose-900 dark:text-rose-200">
                {ocrHealth.message}
              </p>
              <p className="text-rose-700/90 dark:text-rose-300/80 text-xs">
                รูปสลิปของคุณไม่ได้เสีย — ปัญหาเกิดจากเซิร์ฟเวอร์ OCR ฝั่ง Render หยุดตอบสนองชั่วคราว สามารถรอแล้วกดเช็กใหม่ หรือจดรายการเองก่อนได้ครับ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
            <button
              type="button"
              onClick={() => void checkOcrHealth()}
              className="min-h-[38px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              เช็กอีกครั้ง
            </button>
            <a
              href="https://status.render.com"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-white/80 dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              Render Status
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <Link
              href="/transactions"
              className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              จดรายการเอง
            </Link>
          </div>
        </div>
      )}

      {/* Batch Upload Zone */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) {
            void processFiles(e.dataTransfer.files);
          }
        }}
        className={cn(
          "rounded-2xl border-2 border-dashed p-5 sm:p-6 text-center transition-colors",
          dragOver
            ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
            : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void processFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        <div className="h-11 w-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center mx-auto mb-3">
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="h-5 w-5" aria-hidden="true" />
          )}
        </div>

        <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
          {uploading
            ? "กำลังอ่านสลิปด้วย OpenThai 2.2 OCR..."
            : "เลือกรูปสลิปทีละหลายรูป (Batch Upload สูงสุด 20 ใบ)"}
        </h2>
        <p className="text-xs text-slate-500 mt-1 flex items-center justify-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
          ประมวลผลใน RAM แล้วลบรูปทิ้งทันที ไม่เก็บรูปลงระบบ · กันสลิปซ้ำด้วย MiniQR Ref ID
        </p>

        <div className="mt-4">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
          >
            <ScanLine className="h-4 w-4" aria-hidden="true" />
            เลือกรูปสลิปจากเครื่อง
          </button>
        </div>

        {/* Batch Upload Progress */}
        {progress && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 max-w-lg mx-auto text-left space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                ประมวลผลแล้ว {progress.done} / {progress.total} ใบ
              </span>
              <span className="flex items-center gap-2.5 tabular-nums">
                <span className="text-emerald-600 font-semibold">
                  ใหม่ {progress.queued}
                </span>
                {progress.duplicates > 0 && (
                  <span className="text-amber-600 font-semibold inline-flex items-center gap-1">
                    <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    ซ้ำข้าม {progress.duplicates}
                  </span>
                )}
                {progress.failed > 0 && (
                  <span className="text-rose-600 font-semibold">
                    ผิดพลาด {progress.failed}
                  </span>
                )}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-200"
                style={{
                  width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
            {progress.errors.length > 0 && (
              <ul className="text-[11px] text-rose-600 dark:text-rose-400 space-y-0.5 pt-1">
                {progress.errors.slice(0, 3).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Status Tabs */}
      <div
        className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80"
        role="tablist"
      >
        {(
          [
            { key: "PENDING_REVIEW", label: `รอตรวจยืนยัน (${pendingCount})` },
            { key: "CONFIRMED", label: "ยืนยันแล้ว" },
            { key: "REJECTED", label: "ปฏิเสธแล้ว" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
              tab === t.key
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Slip List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 animate-pulse"
            >
              <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800" />
                <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800" />
                <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800" />
                <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      ) : slips.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
          <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <ScanLine className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {tab === "PENDING_REVIEW"
              ? "ไม่มีสลิปค้างรอตรวจ"
              : tab === "CONFIRMED"
                ? "ยังไม่มีสลิปที่ยืนยันแล้ว"
                : "ไม่มีสลิปที่ถูกปฏิเสธ"}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {tab === "PENDING_REVIEW"
              ? "กดปุ่มเลือกรูปสลิปด้านบน หรือส่งสลิปจาก Android Companion App / iOS Shortcut"
              : "ประวัติสลิปที่ดำเนินการแล้วจะแสดงที่นี่"}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {slips.map((slip) => {
            const draft = drafts[slip.id];
            const isPending = slip.status === "PENDING_REVIEW";
            const missingAmount = !draft?.amount || Number(draft.amount) <= 0;
            const rawOpen = expandedRawId === slip.id;
            const confPct = slip.ocrConfidence
              ? Math.round(Number(slip.ocrConfidence) * 100)
              : null;

            return (
              <article
                key={slip.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5"
              >
                {/* Card Top Meta Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-md font-bold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900">
                      {getAccountLabel(slip.parsedBank ?? "OTHER")}
                    </span>
                    {slip.parsedReceiver && (
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[220px]">
                        → {slip.parsedReceiver}
                      </span>
                    )}
                    {confPct !== null && (
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        OCR {confPct}%
                      </span>
                    )}
                    {slip.refId && (
                      <code className="text-[11px] text-slate-400 font-mono">
                        Ref: {slip.refId.slice(0, 14)}
                        {slip.refId.length > 14 ? "…" : ""}
                      </code>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span>โดย {slip.uploadedByName ?? "-"}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRawId(rawOpen ? null : slip.id)
                      }
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-medium cursor-pointer"
                    >
                      ข้อความ OCR
                      {rawOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Collapsible Raw OCR Text */}
                {rawOpen && (
                  <pre className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap font-mono max-h-44 overflow-y-auto">
                    {slip.rawOcrText || "(ไม่มีข้อความ)"}
                  </pre>
                )}

                {isPending && draft ? (
                  <>
                    {/* Editable Fields Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          จำนวนเงิน (บาท)
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          value={draft.amount}
                          onChange={(e) =>
                            updateDraft(slip.id, { amount: e.target.value })
                          }
                          placeholder="0.00"
                          className={cn(
                            "w-full min-h-[42px] px-3 rounded-xl border text-sm font-bold tabular-nums",
                            missingAmount
                              ? "border-amber-400 bg-amber-50/70 dark:bg-amber-950/30"
                              : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                          )}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          วันที่
                        </label>
                        <input
                          type="date"
                          value={draft.txDate}
                          onChange={(e) =>
                            updateDraft(slip.id, { txDate: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          เวลา
                        </label>
                        <input
                          type="time"
                          value={draft.txTime}
                          onChange={(e) =>
                            updateDraft(slip.id, { txTime: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          ประเภท
                        </label>
                        <select
                          value={draft.type}
                          onChange={(e) => {
                            const nextType = e.target.value as TransactionType;
                            const patch: Partial<SlipDraft> = { type: nextType };
                            if (nextType === "TRANSFER") {
                              patch.categoryId = "";
                            } else {
                              const exactCats = categories.filter(
                                (c) => !c.isArchived && c.type === nextType
                              );
                              if (exactCats.length === 1) {
                                patch.categoryId = exactCats[0].id;
                              } else {
                                const stillValid = categories.some(
                                  (c) =>
                                    c.id === draft.categoryId &&
                                    !c.isArchived &&
                                    c.type === nextType
                                );
                                if (!stillValid) patch.categoryId = "";
                              }
                            }
                            updateDraft(slip.id, patch);
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                        >
                          {TRANSACTION_TYPE_OPTIONS.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-2">
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          ชื่อรายการ / Note จากสลิป
                        </label>
                        <input
                          type="text"
                          value={draft.title}
                          onChange={(e) =>
                            updateDraft(slip.id, {
                              title: e.target.value,
                              note: e.target.value,
                            })
                          }
                          placeholder="ระบุรายละเอียดรายการ"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                        />
                      </div>

                      {draft.type !== "TRANSFER" && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            หมวดหมู่ (ระบบแนะนำ)
                          </label>
                          <select
                            value={draft.categoryId}
                            onChange={(e) =>
                              updateDraft(slip.id, {
                                categoryId: e.target.value,
                              })
                            }
                            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                          >
                            <option value="">
                              {draft.type === "INCOME"
                                ? "-- ไม่ระบุ (รายรับทั่วไป) --"
                                : "-- เลือกหมวดหมู่ --"}
                            </option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            เจ้าของ
                          </label>
                          <select
                            value={draft.owner}
                            onChange={(e) =>
                              updateDraft(slip.id, {
                                owner: e.target.value as OwnerType,
                              })
                            }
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
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            บัญชี
                          </label>
                          <select
                            value={draft.account}
                            onChange={(e) =>
                              updateDraft(slip.id, {
                                account: e.target.value as AccountType,
                              })
                            }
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
                    </div>

                    {rowError[slip.id] && (
                      <div
                        role="alert"
                        className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {rowError[slip.id]}
                      </div>
                    )}

                    {/* Action Row */}
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === slip.id}
                        onClick={() => handleRejectOne(slip.id)}
                        className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                        ปฏิเสธ
                      </button>
                      <button
                        type="button"
                        disabled={busyId === slip.id}
                        onClick={() => handleConfirmOne(slip.id)}
                        className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {busyId === slip.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        )}
                        ยืนยันบันทึก
                      </button>
                    </div>
                  </>
                ) : (
                  /* Read-Only Summary for Confirmed / Rejected Tabs */
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {slip.parsedNote || slip.parsedReceiver || "ไม่มีหมายเหตุ"}
                      </div>
                      <div className="text-xs text-slate-500">
                        {slip.parsedDate ?? "-"} {slip.parsedTime?.slice(0, 5) ?? ""} ·{" "}
                        {slip.suggestedCategoryName ?? "โอนระหว่างบัญชี"} ·{" "}
                        {getOwnerLabel(slip.suggestedOwner ?? "SHARED")}
                      </div>
                    </div>
                    <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {slip.parsedAmount ? formatBaht(slip.parsedAmount) : "-"}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
