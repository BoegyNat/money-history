"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  Plus,
  Trash2,
  Copy,
  Check,
  Lock,
  Smartphone,
  LogOut,
  Loader2,
  QrCode,
  Tag,
  Sparkles,
  ChevronRight,
  Target,
  Repeat,
  FileSpreadsheet,
  Bell,
} from "lucide-react";

interface ApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

interface CreatedTokenResult {
  token: ApiTokenItem;
  rawToken: string;
  qrDataUrl: string;
  apiUrl: string;
}

export default function SettingsPage() {
  const router = useRouter();

  // Tokens state
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [tokenName, setTokenName] = useState("");
  const [creatingToken, setCreatingToken] = useState(false);
  const [newTokenResult, setNewTokenResult] =
    useState<CreatedTokenResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function loadTokens() {
    setLoadingTokens(true);
    try {
      const res = await fetch("/api/tokens");
      if (res.ok) {
        const data = await res.json();
        setTokens(data.tokens ?? []);
      }
    } finally {
      setLoadingTokens(false);
    }
  }

  useEffect(() => {
    void loadTokens();
  }, []);

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    if (!tokenName.trim()) return;
    setCreatingToken(true);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tokenName.trim() }),
      });
      if (res.ok) {
        const data: CreatedTokenResult = await res.json();
        setNewTokenResult(data);
        setTokenName("");
        await loadTokens();
      }
    } finally {
      setCreatingToken(false);
    }
  }

  async function handleRevokeToken(id: string) {
    const res = await fetch(`/api/tokens/${id}`, { method: "DELETE" });
    if (res.ok) {
      setTokens((prev) => prev.filter((t) => t.id !== id));
    }
  }

  async function handleCopyToken() {
    if (!newTokenResult) return;
    await navigator.clipboard.writeText(newTokenResult.rawToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword !== confirmPassword) {
      setPwMessage({ type: "err", text: "รหัสผ่านใหม่ทั้ง 2 ช่องไม่ตรงกัน" });
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwMessage({ type: "err", text: data.error || "เปลี่ยนรหัสผ่านไม่สำเร็จ" });
      } else {
        setPwMessage({ type: "ok", text: data.message });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } finally {
      setPwSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          ตั้งค่า & การเชื่อมต่ออุปกรณ์
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          จัดการหมวดหมู่ กฎเดา Note, API Token สำหรับ Android/iOS และเปลี่ยนรหัสผ่าน
        </p>
      </div>

      {/* Quick Navigation to Categories & Rules */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        <Link
          href="/settings/categories"
          className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <span className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0">
              <Tag className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                จัดการหมวดหมู่ (Dynamic Categories)
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                เพิ่ม แก้ไข เปลี่ยนสี-ไอคอน จัดลำดับ หรือซ่อนหมวดหมู่ได้ทันทีโดยไม่ต้อง Build ใหม่
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href="/settings/rules"
          className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <span className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                กฎเดาหมวดหมู่จาก Note (Keyword Rules)
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                ตั้งคำสำคัญและทดสอบการจับคู่หมวดหมู่ + เจ้าของรายการอัตโนมัติ
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href="/budgets"
          className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <span className="h-10 w-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center shrink-0">
              <Target className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                งบประมาณรายเดือน (Budgets)
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                ตั้งขอบเขตการใช้จ่ายรายหมวดและงบรวมต่อเดือน
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href="/recurring"
          className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <span className="h-10 w-10 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 flex items-center justify-center shrink-0">
              <Repeat className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                รายจ่ายคงที่ประจำเดือน (Recurring Bills)
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                จัดการบิลประจำทุกเดือน พร้อมแจ้งเตือนและบันทึกจ่ายใน 1 คลิก
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href="/settings/import"
          className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <span className="h-10 w-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                นำเข้า Google Sheet (CSV) & ส่งออกสำรองข้อมูล
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                ย้ายข้อมูลย้อนหลัง 4–5 เดือนเข้าแอปใหม่ หรือดาวน์โหลด CSV สำรอง
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href="/settings/notifications"
          className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <span className="h-10 w-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                การแจ้งเตือน & PWA Web Push
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                เปิดรับแจ้งเตือนบนมือถือ (Android & iPhone) และตั้งค่า Quiet Hours
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
        </Link>
      </section>

      {/* Personal API Tokens Section */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-semibold text-base text-slate-900 dark:text-white">
              Personal API Tokens (Android App & iOS Shortcut)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ใช้ยืนยันตัวตนเวลาส่งสลิปอัตโนมัติเข้า Slip Inbox โดยระบุว่าเป็นสลิปของคุณทันที
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateToken} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={tokenName}
            onChange={(e) => setTokenName(e.target.value)}
            placeholder="เช่น Android โบกี้ หรือ iOS Shortcut กวาง"
            required
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={creatingToken}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {creatingToken ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            สร้าง Token + QR
          </button>
        </form>

        {/* Newly Created Token Display (Shown Once) */}
        {newTokenResult && (
          <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 text-sm font-semibold">
                <QrCode className="h-4 w-4" />
                สร้าง Token &ldquo;{newTokenResult.token.name}&rdquo; สำเร็จ!
              </div>
              <button
                type="button"
                onClick={() => setNewTokenResult(null)}
                className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                ปิดหน้าต่างนี้
              </button>
            </div>

            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              กรุณาคัดลอก Token หรือสแกน QR Code เก็บไว้ตอนนี้ เพราะระบบจะไม่แสดง Token
              ฉบับเต็มอีกเพื่อความปลอดภัย
            </p>

            <div className="flex flex-col sm:flex-row gap-4 items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={newTokenResult.qrDataUrl}
                alt="Device Pairing QR Code"
                className="h-40 w-40 rounded-xl border border-emerald-200 bg-white p-1.5 shrink-0"
              />
              <div className="flex-1 w-full space-y-2.5">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Bearer Token
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs font-mono break-all">
                    {newTokenResult.rawToken}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="p-2.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shrink-0 cursor-pointer"
                    title="คัดลอก Token"
                  >
                    {copied ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <div className="text-[11px] text-slate-500">
                  Endpoint: <code>{newTokenResult.apiUrl}/api/slips/ingest</code>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Existing Tokens List */}
        <div className="space-y-2">
          {loadingTokens ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-3">
              <Loader2 className="h-4 w-4 animate-spin" />
              กำลังโหลดรายการ Token...
            </div>
          ) : tokens.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-400">
              ยังไม่มี API Token — สร้างด้านบนเพื่อเชื่อมต่อ Android Companion App หรือ iOS Shortcut
            </div>
          ) : (
            tokens.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span className="font-medium text-sm text-slate-900 dark:text-white truncate">
                      {t.name}
                    </span>
                    <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                      {t.tokenPrefix}
                    </code>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    สร้างเมื่อ {new Date(t.createdAt).toLocaleDateString("th-TH")}
                    {t.lastUsedAt
                      ? ` · ใช้ล่าสุด ${new Date(t.lastUsedAt).toLocaleString("th-TH")}`
                      : " · ยังไม่เคยถูกใช้งาน"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRevokeToken(t.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title="ยกเลิก Token"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Change Password Section */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-semibold text-base text-slate-900 dark:text-white">
              เปลี่ยนรหัสผ่าน
            </h2>
            <p className="text-xs text-slate-500">
              แนะนำให้เปลี่ยนจากรหัสผ่านเริ่มต้นก่อน Deploy ขึ้นใช้งานจริง
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="รหัสผ่านปัจจุบัน"
            required
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)"
            minLength={6}
            required
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm"
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="ยืนยันรหัสผ่านใหม่"
            minLength={6}
            required
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm"
          />

          {pwMessage && (
            <div
              className={`rounded-xl px-3.5 py-2 text-xs ${
                pwMessage.type === "ok"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-rose-50 text-rose-700 border border-rose-200"
              }`}
            >
              {pwMessage.text}
            </div>
          )}

          <button
            type="submit"
            disabled={pwSaving}
            className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {pwSaving ? "กำลังบันทึก..." : "บันทึกรหัสผ่านใหม่"}
          </button>
        </form>
      </section>

      {/* Mobile Logout Button */}
      <div className="lg:hidden">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-3 rounded-2xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          ออกจากระบบ
        </button>
      </div>
    </div>
  );
}
