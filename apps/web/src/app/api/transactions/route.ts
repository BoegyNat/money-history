import { NextResponse } from "next/server";
import { and, desc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, categories, transactions, users } from "@/db";
import { getRequestUser } from "@/lib/auth";
import {
  checkAndTriggerBudgetAlerts,
  notifyPartnerLargeExpense,
} from "@/lib/notifications";

const createTransactionSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE", "TRANSFER", "REIMBURSABLE"]).default("EXPENSE"),
  amount: z.coerce
    .number()
    .positive("จำนวนเงินต้องมากกว่า 0")
    .max(999_999_999, "จำนวนเงินสูงเกินไป"),
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ต้องเป็น YYYY-MM-DD"),
  txTime: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, "รูปแบบเวลาไม่ถูกต้อง")
    .default("00:00"),
  title: z.string().trim().max(120).optional().default(""),
  note: z.string().trim().max(500).optional().default(""),
  categoryId: z.string().uuid().nullable().optional(),
  owner: z.enum(["BOGIE", "KWANG", "SHARED"]).default("SHARED"),
  account: z.enum(["SCB", "KBANK", "CASH", "DIME", "OTHER"]).default("SCB"),
  refId: z.string().trim().max(120).nullable().optional(),
  reimbursementStatus: z.enum(["PENDING", "REIMBURSED"]).nullable().optional(),
});

function getMonthDateBounds(monthKey: string): { from: string; to: string } | null {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return null;
  const [y, m] = monthKey.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    from: `${monthKey}-01`,
    to: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
}

function normalizeTime(timeStr: string): string {
  return timeStr.length === 5 ? `${timeStr}:00` : timeStr;
}

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month");
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const type = searchParams.get("type");
  const categoryId = searchParams.get("categoryId");
  const owner = searchParams.get("owner");
  const account = searchParams.get("account");
  const reimbursementStatus = searchParams.get("reimbursementStatus");
  const q = searchParams.get("q")?.trim();
  const limit = Math.min(Number(searchParams.get("limit") ?? 200), 500);

  const conditions: SQL[] = [];

  if (month && month !== "all") {
    const bounds = getMonthDateBounds(month);
    if (bounds) {
      conditions.push(gte(transactions.txDate, bounds.from));
      conditions.push(lte(transactions.txDate, bounds.to));
    }
  } else {
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      conditions.push(gte(transactions.txDate, from));
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      conditions.push(lte(transactions.txDate, to));
    }
  }

  if (
    type === "INCOME" ||
    type === "EXPENSE" ||
    type === "TRANSFER" ||
    type === "REIMBURSABLE"
  ) {
    conditions.push(eq(transactions.type, type));
  }
  if (categoryId) {
    conditions.push(eq(transactions.categoryId, categoryId));
  }
  if (owner === "BOGIE" || owner === "KWANG" || owner === "SHARED") {
    conditions.push(eq(transactions.owner, owner));
  }
  if (
    account === "SCB" ||
    account === "KBANK" ||
    account === "CASH" ||
    account === "DIME" ||
    account === "OTHER"
  ) {
    conditions.push(eq(transactions.account, account));
  }
  if (reimbursementStatus === "PENDING" || reimbursementStatus === "REIMBURSED") {
    conditions.push(eq(transactions.reimbursementStatus, reimbursementStatus));
  }
  if (q) {
    const pattern = `%${q}%`;
    const searchCond = or(
      ilike(transactions.title, pattern),
      ilike(transactions.note, pattern),
      ilike(transactions.refId, pattern),
      ilike(categories.name, pattern)
    );
    if (searchCond) conditions.push(searchCond);
  }

  const rows = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      txDate: transactions.txDate,
      txTime: transactions.txTime,
      title: transactions.title,
      note: transactions.note,
      categoryId: transactions.categoryId,
      owner: transactions.owner,
      account: transactions.account,
      refId: transactions.refId,
      reimbursementStatus: transactions.reimbursementStatus,
      reimbursedAt: transactions.reimbursedAt,
      source: transactions.source,
      createdAt: transactions.createdAt,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      createdByName: users.displayName,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(users, eq(transactions.createdBy, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(
      desc(transactions.txDate),
      desc(transactions.txTime),
      desc(transactions.createdAt)
    )
    .limit(limit);

  let totalIncome = 0;
  let totalExpense = 0;
  let pendingReimbursement = 0;
  let reimbursedTotal = 0;

  for (const r of rows) {
    const amt = Number(r.amount);
    if (r.type === "INCOME") totalIncome += amt;
    else if (r.type === "EXPENSE") totalExpense += amt;
    else if (r.type === "REIMBURSABLE") {
      if (r.reimbursementStatus === "REIMBURSED") reimbursedTotal += amt;
      else pendingReimbursement += amt;
    }
  }

  return NextResponse.json({
    transactions: rows,
    summary: {
      totalIncome: Number(totalIncome.toFixed(2)),
      totalExpense: Number(totalExpense.toFixed(2)),
      net: Number((totalIncome - totalExpense).toFixed(2)),
      pendingReimbursement: Number(pendingReimbursement.toFixed(2)),
      reimbursedTotal: Number(reimbursedTotal.toFixed(2)),
      count: rows.length,
    },
  });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createTransactionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    let resolvedType = data.type;
    let resolvedTitle = data.title;

    // Look up category if provided to auto-fill title & reimbursable type
    if (data.categoryId) {
      const catRows = await db
        .select()
        .from(categories)
        .where(eq(categories.id, data.categoryId))
        .limit(1);
      if (catRows.length === 0) {
        return NextResponse.json(
          { error: "ไม่พบหมวดหมู่ที่เลือก" },
          { status: 400 }
        );
      }
      if (catRows[0].type === "REIMBURSABLE" && resolvedType === "EXPENSE") {
        resolvedType = "REIMBURSABLE";
      }
      if (!resolvedTitle) {
        resolvedTitle = data.note || catRows[0].name;
      }
    } else if (!resolvedTitle) {
      resolvedTitle =
        data.note ||
        (resolvedType === "TRANSFER"
          ? "โอนระหว่างบัญชี"
          : resolvedType === "INCOME"
            ? "รายรับ"
            : "รายการทั่วไป");
    }

    const reimbursementStatus =
      resolvedType === "REIMBURSABLE"
        ? (data.reimbursementStatus ?? "PENDING")
        : null;

    const [created] = await db
      .insert(transactions)
      .values({
        type: resolvedType,
        amount: data.amount.toFixed(2),
        txDate: data.txDate,
        txTime: normalizeTime(data.txTime),
        title: resolvedTitle,
        note: data.note,
        categoryId: data.categoryId ?? null,
        owner: data.owner,
        account: data.account,
        refId: data.refId || null,
        reimbursementStatus,
        reimbursedAt:
          reimbursementStatus === "REIMBURSED" ? data.txDate : null,
        createdBy: authUser.id,
        source: "MANUAL",
      })
      .returning();

    if (resolvedType === "EXPENSE") {
      await Promise.all([
        checkAndTriggerBudgetAlerts(
          data.txDate.slice(0, 7),
          data.categoryId ?? null
        ),
        notifyPartnerLargeExpense({
          actorId: authUser.id,
          actorName: authUser.displayName,
          title: resolvedTitle,
          amount: data.amount,
          txId: created.id,
        }),
      ]);
    }

    return NextResponse.json({ transaction: created }, { status: 201 });
  } catch (error: unknown) {
    const pgCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "รหัสอ้างอิงสลิป (Ref ID) นี้ถูกบันทึกไปแล้ว" },
        { status: 409 }
      );
    }
    console.error("Create transaction error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถบันทึกรายการได้" },
      { status: 500 }
    );
  }
}
