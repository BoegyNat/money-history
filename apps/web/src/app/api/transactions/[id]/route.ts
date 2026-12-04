import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";

const updateTransactionSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE", "TRANSFER", "REIMBURSABLE"]).optional(),
  amount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0").optional(),
  txDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง")
    .optional(),
  txTime: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, "รูปแบบเวลาไม่ถูกต้อง")
    .optional(),
  title: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(500).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  owner: z.enum(["BOGIE", "KWANG", "SHARED"]).optional(),
  account: z.enum(["SCB", "KBANK", "CASH", "DIME", "OTHER"]).optional(),
  reimbursementStatus: z.enum(["PENDING", "REIMBURSED"]).nullable().optional(),
  reimbursedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateTransactionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (data.type !== undefined) updatePayload.type = data.type;
    if (data.amount !== undefined) updatePayload.amount = data.amount.toFixed(2);
    if (data.txDate !== undefined) updatePayload.txDate = data.txDate;
    if (data.txTime !== undefined) {
      updatePayload.txTime =
        data.txTime.length === 5 ? `${data.txTime}:00` : data.txTime;
    }
    if (data.title !== undefined) updatePayload.title = data.title;
    if (data.note !== undefined) updatePayload.note = data.note;
    if (data.categoryId !== undefined) updatePayload.categoryId = data.categoryId;
    if (data.owner !== undefined) updatePayload.owner = data.owner;
    if (data.account !== undefined) updatePayload.account = data.account;
    if (data.reimbursementStatus !== undefined) {
      updatePayload.reimbursementStatus = data.reimbursementStatus;
      if (data.reimbursementStatus === "REIMBURSED" && data.reimbursedAt === undefined) {
        updatePayload.reimbursedAt = new Date().toISOString().slice(0, 10);
      } else if (data.reimbursementStatus === "PENDING") {
        updatePayload.reimbursedAt = null;
      }
    }
    if (data.reimbursedAt !== undefined) {
      updatePayload.reimbursedAt = data.reimbursedAt;
    }

    const [updated] = await db
      .update(transactions)
      .set(updatePayload)
      .where(eq(transactions.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "ไม่พบรายการที่ระบุ" }, { status: 404 });
    }

    return NextResponse.json({ transaction: updated });
  } catch (error) {
    console.error("Update transaction error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถแก้ไขรายการได้" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await db
    .delete(transactions)
    .where(eq(transactions.id, id))
    .returning({ id: transactions.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "ไม่พบรายการที่ระบุ" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
