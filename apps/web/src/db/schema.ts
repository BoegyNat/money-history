import {
  pgTable,
  uuid,
  text,
  numeric,
  date,
  time,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export type OwnerType = "BOGIE" | "KWANG" | "SHARED";
export type AccountType = "SCB" | "KBANK" | "CASH" | "DIME" | "OTHER";
export type CategoryType = "INCOME" | "EXPENSE" | "REIMBURSABLE";
export type TransactionType = "INCOME" | "EXPENSE" | "TRANSFER" | "REIMBURSABLE";
export type ReimbursementStatus = "PENDING" | "REIMBURSED";
export type TransactionSource =
  | "MANUAL"
  | "OCR_PWA"
  | "OCR_ANDROID"
  | "OCR_IOS"
  | "RECURRING"
  | "CSV_IMPORT";
export type SlipStatus = "PENDING_REVIEW" | "CONFIRMED" | "REJECTED";
export type IngestChannel = "PWA_BATCH" | "ANDROID_APP" | "IOS_SHORTCUT";
export type RecurringMode = "REMIND_ONLY" | "AUTO_CREATE";
export type SavingsEntryType =
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "ROLLOVER_IN"
  | "ROLLOVER_OUT";
export type NotificationType =
  | "BUDGET"
  | "RECURRING"
  | "SLIP_INBOX"
  | "SAVINGS"
  | "ROLLOVER"
  | "PARTNER"
  | "DIGEST";

export interface NotificationPreferences {
  budgetAlerts: boolean;
  recurringReminders: boolean;
  slipInboxReminders: boolean;
  savingsReminders: boolean;
  rolloverReminders: boolean;
  partnerActivity: boolean;
  partnerLargeTxThreshold: number;
  weeklyDigest: boolean;
  monthlyDigest: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // "22:30"
  quietHoursEnd: string; // "07:30"
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  budgetAlerts: true,
  recurringReminders: true,
  slipInboxReminders: true,
  savingsReminders: true,
  rolloverReminders: true,
  partnerActivity: true,
  partnerLargeTxThreshold: 1000,
  weeklyDigest: true,
  monthlyDigest: true,
  quietHoursEnabled: true,
  quietHoursStart: "22:30",
  quietHoursEnd: "07:30",
};

// 1. Household Users (Bogie & Kwang)
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  ownerCode: text("owner_code").$type<"BOGIE" | "KWANG">().notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"ADMIN" | "MEMBER">().notNull().default("MEMBER"),
  notificationPrefs: jsonb("notification_prefs")
    .$type<NotificationPreferences>()
    .notNull()
    .default(DEFAULT_NOTIFICATION_PREFS),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 2. Personal API Tokens (for Android Companion App & iOS Shortcut)
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_api_tokens_user").on(table.userId)]
);

// 3. Dynamic Categories
export const categories = pgTable(
  "categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull().unique(),
    type: text("type").$type<CategoryType>().notNull().default("EXPENSE"),
    icon: text("icon").notNull().default("Tag"),
    color: text("color").notNull().default("#059669"),
    defaultOwner: text("default_owner")
      .$type<OwnerType>()
      .notNull()
      .default("SHARED"),
    sortOrder: integer("sort_order").notNull().default(0),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_categories_sort").on(table.isArchived, table.sortOrder)]
);

// 4. Auto-Categorization Keyword Rules
export const categoryRules = pgTable(
  "category_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    keyword: text("keyword").notNull(),
    matchField: text("match_field")
      .$type<"NOTE" | "RECEIVER" | "ANY">()
      .notNull()
      .default("ANY"),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    suggestedOwner: text("suggested_owner").$type<OwnerType>(),
    priority: integer("priority").notNull().default(100),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_category_rules_active").on(table.isActive, table.priority)]
);

// 5. Monthly Fixed / Recurring Expense Rules
export const recurringRules = pgTable(
  "recurring_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    expectedAmount: numeric("expected_amount", {
      precision: 12,
      scale: 2,
    }).notNull(),
    owner: text("owner").$type<OwnerType>().notNull().default("SHARED"),
    account: text("account").$type<AccountType>().notNull().default("SCB"),
    dueDay: integer("due_day").notNull(), // 1..31
    mode: text("mode").$type<RecurringMode>().notNull().default("REMIND_ONLY"),
    isActive: boolean("is_active").notNull().default(true),
    lastProcessedMonth: text("last_processed_month"), // YYYY-MM
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_recurring_active").on(table.isActive, table.dueDay)]
);

// 6. Core Transactions
export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: text("type").$type<TransactionType>().notNull().default("EXPENSE"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    txDate: date("tx_date").notNull(),
    txTime: time("tx_time").notNull().default("00:00:00"),
    title: text("title").notNull(),
    note: text("note").notNull().default(""),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "restrict",
    }),
    owner: text("owner").$type<OwnerType>().notNull().default("SHARED"),
    account: text("account").$type<AccountType>().notNull().default("SCB"),
    refId: text("ref_id").unique(),
    reimbursementStatus: text("reimbursement_status").$type<ReimbursementStatus>(),
    reimbursedAt: date("reimbursed_at"),
    recurringRuleId: uuid("recurring_rule_id").references(
      () => recurringRules.id,
      { onDelete: "set null" }
    ),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    source: text("source").$type<TransactionSource>().notNull().default("MANUAL"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_tx_date").on(table.txDate),
    index("idx_tx_type_date").on(table.type, table.txDate),
    index("idx_tx_category").on(table.categoryId),
    index("idx_tx_owner").on(table.owner),
    index("idx_tx_reimburse").on(table.type, table.reimbursementStatus),
  ]
);

// 7. Slip Inbox (Zero Permanent Image Storage)
export const slipInbox = pgTable(
  "slip_inbox",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    status: text("status")
      .$type<SlipStatus>()
      .notNull()
      .default("PENDING_REVIEW"),
    refId: text("ref_id").unique(),
    dedupFingerprint: text("dedup_fingerprint").notNull(),
    parsedAmount: numeric("parsed_amount", { precision: 12, scale: 2 }),
    parsedDate: date("parsed_date"),
    parsedTime: time("parsed_time"),
    parsedBank: text("parsed_bank").$type<AccountType>().default("OTHER"),
    parsedNote: text("parsed_note").notNull().default(""),
    parsedReceiver: text("parsed_receiver").notNull().default(""),
    rawOcrText: text("raw_ocr_text").notNull().default(""),
    ocrConfidence: numeric("ocr_confidence", { precision: 4, scale: 3 }),
    suggestedCategoryId: uuid("suggested_category_id").references(
      () => categories.id,
      { onDelete: "set null" }
    ),
    suggestedOwner: text("suggested_owner").$type<OwnerType>(),
    suggestedType: text("suggested_type")
      .$type<TransactionType>()
      .notNull()
      .default("EXPENSE"),
    ingestChannel: text("ingest_channel")
      .$type<IngestChannel>()
      .notNull()
      .default("PWA_BATCH"),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    confirmedTransactionId: uuid("confirmed_transaction_id").references(
      () => transactions.id,
      { onDelete: "set null" }
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_slip_status").on(table.status, table.createdAt),
    index("idx_slip_fingerprint").on(table.dedupFingerprint),
  ]
);

// 8. Monthly Budgets (category_id = NULL represents Overall Monthly Budget)
export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    monthKey: text("month_key").notNull(), // YYYY-MM
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "cascade",
    }),
    limitAmount: numeric("limit_amount", { precision: 12, scale: 2 }).notNull(),
    alert80Sent: boolean("alert_80_sent").notNull().default(false),
    alert100Sent: boolean("alert_100_sent").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_budgets_month_category")
      .on(table.monthKey, table.categoryId)
      .where(sql`${table.categoryId} IS NOT NULL`),
    uniqueIndex("uq_budgets_month_overall")
      .on(table.monthKey)
      .where(sql`${table.categoryId} IS NULL`),
  ]
);

// 9. Dime Savings Goals (Multiple Pots + Combined Dime View)
export const savingsGoals = pgTable("savings_goals", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().unique(),
  icon: text("icon").notNull().default("PiggyBank"),
  color: text("color").notNull().default("#0ea5e9"),
  targetAmount: numeric("target_amount", { precision: 12, scale: 2 }),
  defaultMonthlyTarget: numeric("default_monthly_target", {
    precision: 12,
    scale: 2,
  })
    .notNull()
    .default("0"),
  isPrimary: boolean("is_primary").notNull().default(false),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 10. Monthly Savings Targets (per month override)
export const savingsMonthlyTargets = pgTable(
  "savings_monthly_targets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    monthKey: text("month_key").notNull(), // YYYY-MM
    goalId: uuid("goal_id").references(() => savingsGoals.id, {
      onDelete: "cascade",
    }),
    targetAmount: numeric("target_amount", {
      precision: 12,
      scale: 2,
    }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_savings_target_month_goal")
      .on(table.monthKey, table.goalId)
      .where(sql`${table.goalId} IS NOT NULL`),
    uniqueIndex("uq_savings_target_month_total")
      .on(table.monthKey)
      .where(sql`${table.goalId} IS NULL`),
  ]
);

// 11. Dime Savings Ledger (Immutable Deposit/Withdrawal/Rollover Log)
export const savingsLedger = pgTable(
  "savings_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => savingsGoals.id, { onDelete: "restrict" }),
    entryType: text("entry_type").$type<SavingsEntryType>().notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    entryDate: date("entry_date").notNull(),
    monthKey: text("month_key").notNull(), // YYYY-MM
    reason: text("reason").notNull().default(""),
    linkedTransactionId: uuid("linked_transaction_id").references(
      () => transactions.id,
      { onDelete: "set null" }
    ),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_savings_ledger_month").on(table.monthKey, table.entryDate),
    index("idx_savings_ledger_goal").on(table.goalId),
  ]
);

// 12. PWA Web Push Subscriptions
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    deviceLabel: text("device_label").notNull().default("Unknown Device"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_push_sub_user").on(table.userId)]
);

// 13. In-App Notification Center + Idempotency Log
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<NotificationType>().notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    actionUrl: text("action_url").notNull().default("/"),
    isRead: boolean("is_read").notNull().default(false),
    dedupKey: text("dedup_key").unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_notifications_user_read").on(
      table.userId,
      table.isRead,
      table.createdAt
    ),
  ]
);
