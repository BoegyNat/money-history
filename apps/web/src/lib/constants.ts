import type {
  AccountType,
  CategoryType,
  OwnerType,
  TransactionType,
} from "@/db/schema";

export const OWNER_OPTIONS: Array<{
  value: OwnerType;
  label: string;
  short: string;
  badgeClass: string;
}> = [
  {
    value: "BOGIE",
    label: "โบกี้",
    short: "BG",
    badgeClass:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300",
  },
  {
    value: "KWANG",
    label: "กวาง",
    short: "KW",
    badgeClass:
      "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300",
  },
  {
    value: "SHARED",
    label: "กองกลาง",
    short: "ร่วม",
    badgeClass:
      "bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300",
  },
];

export const ACCOUNT_OPTIONS: Array<{
  value: AccountType;
  label: string;
  color: string;
}> = [
  { value: "SCB", label: "SCB", color: "#4e2a84" },
  { value: "KBANK", label: "กสิกร", color: "#138f2d" },
  { value: "CASH", label: "เงินสด", color: "#64748b" },
  { value: "DIME", label: "Dime", color: "#0ea5e9" },
  { value: "OTHER", label: "อื่นๆ", color: "#94a3b8" },
];

export const TRANSACTION_TYPE_OPTIONS: Array<{
  value: TransactionType;
  label: string;
  shortLabel: string;
}> = [
  { value: "EXPENSE", label: "รายจ่าย", shortLabel: "รายจ่าย" },
  { value: "INCOME", label: "รายรับ", shortLabel: "รายรับ" },
  { value: "REIMBURSABLE", label: "เบิกบริษัท", shortLabel: "เบิกบริษัท" },
  { value: "TRANSFER", label: "โอนบัญชี", shortLabel: "โอน" },
];

export const CATEGORY_TYPE_OPTIONS: Array<{
  value: CategoryType;
  label: string;
}> = [
  { value: "EXPENSE", label: "รายจ่าย" },
  { value: "INCOME", label: "รายรับ" },
  { value: "REIMBURSABLE", label: "ค่าใช้จ่ายบริษัท (รอเบิก)" },
];

export const CATEGORY_COLORS = [
  "#10b981",
  "#059669",
  "#0ea5e9",
  "#2563eb",
  "#3b82f6",
  "#6366f1",
  "#7c3aed",
  "#8b5cf6",
  "#d946ef",
  "#ec4899",
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#eab308",
  "#14b8a6",
  "#0f766e",
  "#64748b",
  "#94a3b8",
] as const;

export function getOwnerLabel(owner: OwnerType): string {
  return OWNER_OPTIONS.find((o) => o.value === owner)?.label ?? owner;
}

export function getOwnerBadgeClass(owner: OwnerType): string {
  return (
    OWNER_OPTIONS.find((o) => o.value === owner)?.badgeClass ??
    "bg-slate-100 text-slate-700"
  );
}

export function getAccountLabel(account: AccountType): string {
  return ACCOUNT_OPTIONS.find((a) => a.value === account)?.label ?? account;
}

export function formatThaiMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString("th-TH", { month: "long", year: "numeric" });
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getLocalTimeString(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
