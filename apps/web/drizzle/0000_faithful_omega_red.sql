CREATE TABLE "api_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_prefix" text NOT NULL,
	"token_hash" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month_key" text NOT NULL,
	"category_id" uuid,
	"limit_amount" numeric(12, 2) NOT NULL,
	"alert_80_sent" boolean DEFAULT false NOT NULL,
	"alert_100_sent" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" text DEFAULT 'EXPENSE' NOT NULL,
	"icon" text DEFAULT 'Tag' NOT NULL,
	"color" text DEFAULT '#059669' NOT NULL,
	"default_owner" text DEFAULT 'SHARED' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "category_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"keyword" text NOT NULL,
	"match_field" text DEFAULT 'ANY' NOT NULL,
	"category_id" uuid NOT NULL,
	"suggested_owner" text,
	"priority" integer DEFAULT 100 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"action_url" text DEFAULT '/' NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"dedup_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_dedup_key_unique" UNIQUE("dedup_key")
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"device_label" text DEFAULT 'Unknown Device' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "recurring_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"category_id" uuid NOT NULL,
	"expected_amount" numeric(12, 2) NOT NULL,
	"owner" text DEFAULT 'SHARED' NOT NULL,
	"account" text DEFAULT 'SCB' NOT NULL,
	"due_day" integer NOT NULL,
	"mode" text DEFAULT 'REMIND_ONLY' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_processed_month" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "savings_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"icon" text DEFAULT 'PiggyBank' NOT NULL,
	"color" text DEFAULT '#0ea5e9' NOT NULL,
	"target_amount" numeric(12, 2),
	"default_monthly_target" numeric(12, 2) DEFAULT '0' NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "savings_goals_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "savings_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL,
	"entry_type" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"entry_date" date NOT NULL,
	"month_key" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"linked_transaction_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "savings_monthly_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month_key" text NOT NULL,
	"goal_id" uuid,
	"target_amount" numeric(12, 2) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slip_inbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text DEFAULT 'PENDING_REVIEW' NOT NULL,
	"ref_id" text,
	"dedup_fingerprint" text NOT NULL,
	"parsed_amount" numeric(12, 2),
	"parsed_date" date,
	"parsed_time" time,
	"parsed_bank" text DEFAULT 'OTHER',
	"parsed_note" text DEFAULT '' NOT NULL,
	"parsed_receiver" text DEFAULT '' NOT NULL,
	"raw_ocr_text" text DEFAULT '' NOT NULL,
	"ocr_confidence" numeric(4, 3),
	"suggested_category_id" uuid,
	"suggested_owner" text,
	"suggested_type" text DEFAULT 'EXPENSE' NOT NULL,
	"ingest_channel" text DEFAULT 'PWA_BATCH' NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"confirmed_transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slip_inbox_ref_id_unique" UNIQUE("ref_id")
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text DEFAULT 'EXPENSE' NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"tx_date" date NOT NULL,
	"tx_time" time DEFAULT '00:00:00' NOT NULL,
	"title" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"category_id" uuid,
	"owner" text DEFAULT 'SHARED' NOT NULL,
	"account" text DEFAULT 'SCB' NOT NULL,
	"ref_id" text,
	"reimbursement_status" text,
	"reimbursed_at" date,
	"recurring_rule_id" uuid,
	"created_by" uuid NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_ref_id_unique" UNIQUE("ref_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"display_name" text NOT NULL,
	"owner_code" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'MEMBER' NOT NULL,
	"notification_prefs" jsonb DEFAULT '{"budgetAlerts":true,"recurringReminders":true,"slipInboxReminders":true,"savingsReminders":true,"rolloverReminders":true,"partnerActivity":true,"partnerLargeTxThreshold":1000,"weeklyDigest":true,"monthlyDigest":true,"quietHoursEnabled":true,"quietHoursStart":"22:30","quietHoursEnd":"07:30"}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_owner_code_unique" UNIQUE("owner_code")
);
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_ledger" ADD CONSTRAINT "savings_ledger_goal_id_savings_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."savings_goals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_ledger" ADD CONSTRAINT "savings_ledger_linked_transaction_id_transactions_id_fk" FOREIGN KEY ("linked_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_ledger" ADD CONSTRAINT "savings_ledger_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_monthly_targets" ADD CONSTRAINT "savings_monthly_targets_goal_id_savings_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."savings_goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slip_inbox" ADD CONSTRAINT "slip_inbox_suggested_category_id_categories_id_fk" FOREIGN KEY ("suggested_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slip_inbox" ADD CONSTRAINT "slip_inbox_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slip_inbox" ADD CONSTRAINT "slip_inbox_confirmed_transaction_id_transactions_id_fk" FOREIGN KEY ("confirmed_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_rule_id_recurring_rules_id_fk" FOREIGN KEY ("recurring_rule_id") REFERENCES "public"."recurring_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_api_tokens_user" ON "api_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_budgets_month_category" ON "budgets" USING btree ("month_key","category_id") WHERE "budgets"."category_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_budgets_month_overall" ON "budgets" USING btree ("month_key") WHERE "budgets"."category_id" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_categories_sort" ON "categories" USING btree ("is_archived","sort_order");--> statement-breakpoint
CREATE INDEX "idx_category_rules_active" ON "category_rules" USING btree ("is_active","priority");--> statement-breakpoint
CREATE INDEX "idx_notifications_user_read" ON "notifications" USING btree ("user_id","is_read","created_at");--> statement-breakpoint
CREATE INDEX "idx_push_sub_user" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_recurring_active" ON "recurring_rules" USING btree ("is_active","due_day");--> statement-breakpoint
CREATE INDEX "idx_savings_ledger_month" ON "savings_ledger" USING btree ("month_key","entry_date");--> statement-breakpoint
CREATE INDEX "idx_savings_ledger_goal" ON "savings_ledger" USING btree ("goal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_savings_target_month_goal" ON "savings_monthly_targets" USING btree ("month_key","goal_id") WHERE "savings_monthly_targets"."goal_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_savings_target_month_total" ON "savings_monthly_targets" USING btree ("month_key") WHERE "savings_monthly_targets"."goal_id" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_slip_status" ON "slip_inbox" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_slip_fingerprint" ON "slip_inbox" USING btree ("dedup_fingerprint");--> statement-breakpoint
CREATE INDEX "idx_tx_date" ON "transactions" USING btree ("tx_date");--> statement-breakpoint
CREATE INDEX "idx_tx_type_date" ON "transactions" USING btree ("type","tx_date");--> statement-breakpoint
CREATE INDEX "idx_tx_category" ON "transactions" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "idx_tx_owner" ON "transactions" USING btree ("owner");--> statement-breakpoint
CREATE INDEX "idx_tx_reimburse" ON "transactions" USING btree ("type","reimbursement_status");