"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  Settings,
  AlertTriangle,
  Repeat,
  ScanLine,
  PiggyBank,
  Users,
  BarChart3,
  ArrowUpRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { NotificationType } from "@/db/schema";

interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl: string;
  isRead: boolean;
  createdAt: string;
}

function getTypeStyle(type: NotificationType) {
  switch (type) {
    case "BUDGET":
      return {
        icon: AlertTriangle,
        bg: "bg-amber-50 dark:bg-amber-950/60 text-amber-600",
      };
    case "RECURRING":
      return {
        icon: Repeat,
        bg: "bg-violet-50 dark:bg-violet-950/60 text-violet-600",
      };
    case "SLIP_INBOX":
      return {
        icon: ScanLine,
        bg: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600",
      };
    case "SAVINGS":
    case "ROLLOVER":
      return {
        icon: PiggyBank,
        bg: "bg-sky-50 dark:bg-sky-950/60 text-sky-600",
      };
    case "PARTNER":
      return {
        icon: Users,
        bg: "bg-rose-50 dark:bg-rose-950/60 text-rose-600",
      };
    default:
      return {
        icon: BarChart3,
        bg: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300",
      };
  }
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const data = await res.json();
        setItems(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function markRead(id: string) {
    await fetch("/api/notifications/read", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
  }

  async function markAllRead() {
    await fetch("/api/notifications/read", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            ศูนย์การแจ้งเตือน
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            แจ้งเตือนงบประมาณ บิลประจำเดือน สลิปค้าง Inbox เงินออม Dime และความเคลื่อนไหวคู่ของคุณ
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              อ่านทั้งหมด ({unreadCount})
            </button>
          )}
          <Link
            href="/settings/notifications"
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            ตั้งค่า Push
          </Link>
        </div>
      </div>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {loading ? (
          [1, 2, 3, 4].map((n) => (
            <div key={n} className="p-4 flex items-start gap-3 animate-pulse">
              <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-64 rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>
          ))
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Bell className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ยังไม่มีการแจ้งเตือน
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              เมื่อมีการแจ้งเตือนงบใกล้เต็ม บิลใกล้ถึงกำหนด หรือสลิปค้าง Inbox จะแสดงที่นี่
            </p>
            <Link
              href="/settings/notifications"
              className="mt-4 inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              เปิดรับแจ้งเตือนบนมือถือ (Web Push)
            </Link>
          </div>
        ) : (
          items.map((n) => {
            const { icon: Icon, bg } = getTypeStyle(n.type);
            return (
              <div
                key={n.id}
                className={cn(
                  "flex items-start gap-3.5 px-4 py-3.5 transition-colors",
                  !n.isRead && "bg-emerald-50/40 dark:bg-emerald-950/20"
                )}
              >
                <span
                  className={cn(
                    "h-10 w-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5",
                    bg
                  )}
                  aria-hidden="true"
                >
                  <Icon className="h-4 w-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {n.title}
                    </div>
                    {!n.isRead && (
                      <span
                        className="h-2 w-2 rounded-full bg-emerald-600 shrink-0 mt-1.5"
                        aria-label="ยังไม่อ่าน"
                      />
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    {n.body}
                  </p>
                  <div className="flex items-center gap-3 mt-2 text-[11px] text-slate-400">
                    <span className="tabular-nums">
                      {new Date(n.createdAt).toLocaleString("th-TH")}
                    </span>
                    <Link
                      href={n.actionUrl || "/"}
                      onClick={() => {
                        if (!n.isRead) void markRead(n.id);
                      }}
                      className="font-semibold text-emerald-600 hover:underline inline-flex items-center gap-0.5"
                    >
                      เปิดดู <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      >
                        ทำเครื่องหมายว่าอ่านแล้ว
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
