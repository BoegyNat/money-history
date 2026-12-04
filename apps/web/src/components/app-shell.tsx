"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ScanLine,
  ReceiptText,
  Target,
  PiggyBank,
  Repeat,
  Settings,
  LogOut,
  Bell,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuthenticatedUser } from "@/lib/auth";

const NAV_ITEMS = [
  { href: "/", label: "ภาพรวม", icon: LayoutDashboard, mobile: true },
  { href: "/inbox", label: "Slip Inbox", icon: ScanLine, mobile: true },
  { href: "/transactions", label: "รายการ", icon: ReceiptText, mobile: true },
  { href: "/budgets", label: "งบประมาณ", icon: Target, mobile: false },
  { href: "/savings", label: "ออม Dime", icon: PiggyBank, mobile: true },
  { href: "/recurring", label: "รายจ่ายคงที่", icon: Repeat, mobile: false },
  { href: "/notifications", label: "แจ้งเตือน", icon: Bell, mobile: false },
  { href: "/settings", label: "ตั้งค่า", icon: Settings, mobile: true },
] as const;

export function AppShell({
  user,
  children,
}: {
  user: AuthenticatedUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.unreadCount === "number") {
          setUnreadCount(d.unreadCount);
        }
      })
      .catch(() => {});
  }, [pathname]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const avatarColor =
    user.ownerCode === "BOGIE" ? "bg-emerald-600" : "bg-rose-500";
  const avatarText = user.ownerCode === "BOGIE" ? "BG" : "KW";

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 z-30">
        <div className="flex items-center gap-3 px-6 h-16 border-b border-slate-100 dark:border-slate-800">
          <div className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <div className="font-bold text-sm text-slate-900 dark:text-white leading-tight">
              Money History
            </div>
            <div className="text-[11px] text-slate-400">โบกี้ & กวาง</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors",
                  active
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.href === "/notifications" && unreadCount > 0 && (
                  <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <div
              className={cn(
                "h-8 w-8 rounded-lg text-white text-xs font-bold flex items-center justify-center shrink-0",
                avatarColor
              )}
            >
              {avatarText}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {user.displayName}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                @{user.username}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="ออกจากระบบ"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
            <Wallet className="h-4 w-4" />
          </div>
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            Money History
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/notifications"
            className="relative p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="ศูนย์การแจ้งเตือน"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Link>
          <div
            className={cn(
              "h-8 px-2.5 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5",
              avatarColor
            )}
          >
            <span>{user.displayName}</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 pb-safe">
        <div className="grid grid-cols-5 h-16 px-1">
          {NAV_ITEMS.filter((item) => item.mobile).map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  active
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-slate-400 dark:text-slate-500"
                )}
              >
                <Icon className={cn("h-5 w-5", active && "stroke-[2.25]")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
