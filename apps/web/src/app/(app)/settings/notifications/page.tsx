"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  BellOff,
  Send,
  Moon,
  Loader2,
  CheckCircle2,
  Smartphone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { NotificationPreferences } from "@/db/schema";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

const PREF_TOGGLES: Array<{
  key: keyof NotificationPreferences;
  title: string;
  desc: string;
}> = [
  {
    key: "budgetAlerts",
    title: "แจ้งเตือนงบประมาณ (80% / 100% / เกินงบ)",
    desc: "เตือนทันทีเมื่อค่าใช้จ่ายรายหมวดหรืองบรวมแตะเกณฑ์ที่ตั้งไว้",
  },
  {
    key: "recurringReminders",
    title: "แจ้งเตือนรายจ่ายคงที่ประจำเดือน",
    desc: "เตือนล่วงหน้า 3 วัน และเช้าวันครบกำหนดชำระบิลประจำ",
  },
  {
    key: "slipInboxReminders",
    title: "เตือนสลิปค้างรอตรวจ (20:30 น.)",
    desc: "เตือนช่วงค่ำหากยังมีสลิปที่ยังไม่ได้กดยืนยันใน Slip Inbox",
  },
  {
    key: "savingsReminders",
    title: "เตือนหักเงินออม Dime ต้นเดือน",
    desc: "เตือนวันที่ 1 ของทุกเดือนให้หักเงินออมจากเงินเดือนเข้า Dime",
  },
  {
    key: "rolloverReminders",
    title: "เตือนปิดงบสิ้นเดือน (Month-End Rollover)",
    desc: "เตือน 2 วันสุดท้ายของเดือนให้ตรวจเงินเหลือ/ขาดและปิดงบเข้า Dime",
  },
  {
    key: "partnerActivity",
    title: "แจ้งเตือนความเคลื่อนไหวคู่ของคุณ",
    desc: "เตือนเมื่ออีกฝ่ายถอนเงินออมจาก Dime หรือบันทึกรายจ่ายยอดสูง",
  },
  {
    key: "weeklyDigest",
    title: "สรุปรายสัปดาห์ (คืนวันอาทิตย์)",
    desc: "สรุปยอดใช้จ่ายตลอด 7 วันที่ผ่านมาแยก โบกี้ / กวาง",
  },
  {
    key: "monthlyDigest",
    title: "สรุปรายเดือน (วันที่ 1 ของเดือน)",
    desc: "สรุปรายรับ-รายจ่ายและคงเหลือสุทธิของเดือนที่ผ่านมา",
  },
];

export default function NotificationSettingsPage() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [vapidPublicKey, setVapidPublicKey] = useState("");
  const [subscribedDevices, setSubscribedDevices] = useState(0);
  const [pushSupported, setPushSupported] = useState(false);
  const [thisDeviceSubscribed, setThisDeviceSubscribed] = useState(false);

  const [busyPush, setBusyPush] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);

    fetch("/api/notifications/preferences")
      .then((r) => r.json())
      .then((data) => {
        setPrefs(data.preferences);
        setSubscribedDevices(data.subscribedDevices ?? 0);
        setVapidPublicKey(data.vapidPublicKey ?? "");
      });

    if (supported) {
      navigator.serviceWorker.getRegistration("/sw.js").then(async (reg) => {
        if (reg) {
          const sub = await reg.pushManager.getSubscription();
          setThisDeviceSubscribed(Boolean(sub));
        }
      });
    }
  }, []);

  async function handleEnablePush() {
    if (!pushSupported || !vapidPublicKey) {
      setStatusMsg({
        type: "err",
        text: "เบราว์เซอร์นี้ไม่รองรับ Web Push หรือยังไม่ได้ตั้งค่า VAPID Key",
      });
      return;
    }
    setBusyPush(true);
    setStatusMsg(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatusMsg({
          type: "err",
          text: "คุณยังไม่ได้อนุญาตการแจ้งเตือนในเบราว์เซอร์ กรุณาอนุญาตในการตั้งค่าเว็บ",
        });
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
      });

      const subJson = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: {
            p256dh: subJson.keys?.p256dh ?? "",
            auth: subJson.keys?.auth ?? "",
          },
          deviceLabel: navigator.userAgent.slice(0, 60),
        }),
      });

      if (res.ok) {
        setThisDeviceSubscribed(true);
        setSubscribedDevices((c) => c + 1);
        setStatusMsg({
          type: "ok",
          text: "เปิดรับแจ้งเตือนบนเครื่องนี้เรียบร้อยแล้ว! กดปุ่ม 'ส่งแจ้งเตือนทดสอบ' เพื่อเช็กได้ทันที",
        });
      }
    } catch (err) {
      console.error(err);
      setStatusMsg({
        type: "err",
        text: "เปิดรับแจ้งเตือนไม่สำเร็จ (บน iPhone ต้อง Add to Home Screen ก่อนเปิด)",
      });
    } finally {
      setBusyPush(false);
    }
  }

  async function handleDisablePush() {
    setBusyPush(true);
    setStatusMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setThisDeviceSubscribed(false);
      setSubscribedDevices((c) => Math.max(0, c - 1));
      setStatusMsg({ type: "ok", text: "ปิดการแจ้งเตือน Push บนเครื่องนี้แล้ว" });
    } finally {
      setBusyPush(false);
    }
  }

  async function handleSendTest() {
    setTestingPush(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setStatusMsg({
          type: "ok",
          text: `ส่งแจ้งเตือนทดสอบสำเร็จ! (ส่ง Push ไปยัง ${data.pushedCount} อุปกรณ์ และบันทึกในกระดิ่งแล้ว)`,
        });
      }
    } finally {
      setTestingPush(false);
    }
  }

  async function updatePrefs(patch: Partial<NotificationPreferences>) {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSavingPrefs(true);
    try {
      await fetch("/api/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
    } finally {
      setSavingPrefs(false);
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-start gap-3">
        <Link
          href="/settings"
          aria-label="กลับไปหน้าตั้งค่า"
          className="mt-0.5 h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            ตั้งค่าการแจ้งเตือน & PWA Web Push
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            ฟรีไม่จำกัดข้อความ รองรับทั้ง Android Chrome และ iPhone (iOS 16.4+ PWA)
          </p>
        </div>
      </div>

      {/* Push Subscription Control Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
                thisDeviceSubscribed
                  ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-500"
              )}
            >
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {thisDeviceSubscribed
                  ? "เครื่องนี้เปิดรับ Push Notification แล้ว"
                  : "ยังไม่ได้เปิด Push Notification บนเครื่องนี้"}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                อุปกรณ์ที่ลงทะเบียนในบัญชีของคุณ: {subscribedDevices} เครื่อง
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {thisDeviceSubscribed ? (
              <button
                type="button"
                disabled={busyPush}
                onClick={() => void handleDisablePush()}
                className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BellOff className="h-4 w-4" aria-hidden="true" />
                ปิด Push เครื่องนี้
              </button>
            ) : (
              <button
                type="button"
                disabled={busyPush}
                onClick={() => void handleEnablePush()}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {busyPush ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <BellRing className="h-4 w-4" aria-hidden="true" />
                )}
                เปิดแจ้งเตือนบนเครื่องนี้
              </button>
            )}

            <button
              type="button"
              disabled={testingPush}
              onClick={() => void handleSendTest()}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {testingPush ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              ส่งแจ้งเตือนทดสอบ
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3.5 py-2.5">
          สำหรับ <strong>iPhone (iOS 16.4+)</strong>: เปิดเว็บนี้ใน Safari → กดปุ่มแชร์ →
          เลือก <strong>&ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo; (Add to Home Screen)</strong>{" "}
          แล้วเปิดจากไอคอนบนหน้าจอก่อนกดเปิดแจ้งเตือน
        </p>

        {statusMsg && (
          <div
            role="status"
            className={cn(
              "rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 border",
              statusMsg.type === "ok"
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200"
                : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300"
            )}
          >
            {statusMsg.type === "ok" && (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {statusMsg.text}
          </div>
        )}
      </section>

      {/* Granular Alert Toggles */}
      {prefs && (
        <>
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                เลือกประเภทการแจ้งเตือน
              </h2>
              {savingPrefs && (
                <span className="text-[11px] text-emerald-600">กำลังบันทึก...</span>
              )}
            </div>

            {PREF_TOGGLES.map((item) => {
              const checked = Boolean(prefs[item.key]);
              return (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {item.desc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      void updatePrefs({ [item.key]: e.target.checked })
                    }
                    className="h-5 w-5 accent-emerald-600 rounded cursor-pointer shrink-0"
                  />
                </label>
              );
            })}

            {/* Large Expense Threshold */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  เกณฑ์เตือนรายจ่ายใหญ่ของอีกฝ่าย (บาท)
                </div>
                <div className="text-xs text-slate-500">
                  แจ้งเตือนเมื่ออีกคนจดรายจ่ายตั้งแต่ยอดนี้ขึ้นไป
                </div>
              </div>
              <input
                type="number"
                min={0}
                step={100}
                value={prefs.partnerLargeTxThreshold}
                onChange={(e) =>
                  void updatePrefs({
                    partnerLargeTxThreshold: Number(e.target.value) || 0,
                  })
                }
                aria-label="เกณฑ์เตือนรายจ่ายใหญ่"
                className="w-28 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums text-right"
              />
            </div>
          </section>

          {/* Quiet Hours */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <span className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center">
                  <Moon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    ช่วงเวลางดรบกวน (Quiet Hours)
                  </div>
                  <div className="text-xs text-slate-500">
                    งดเด้ง Push นอกแอปช่วงกลางคืน (แต่ยังเก็บประวัติไว้ในกระดิ่งครบ)
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.quietHoursEnabled}
                onChange={(e) =>
                  void updatePrefs({ quietHoursEnabled: e.target.checked })
                }
                className="h-5 w-5 accent-emerald-600 rounded cursor-pointer"
              />
            </label>

            {prefs.quietHoursEnabled && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <span>เริ่ม</span>
                  <input
                    type="time"
                    value={prefs.quietHoursStart}
                    onChange={(e) =>
                      void updatePrefs({ quietHoursStart: e.target.value })
                    }
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                  />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <span>ถึง</span>
                  <input
                    type="time"
                    value={prefs.quietHoursEnd}
                    onChange={(e) =>
                      void updatePrefs({ quietHoursEnd: e.target.value })
                    }
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                  />
                </label>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
