import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, recurringRules } from "@/db";
import { getRequestUser } from "@/lib/auth";

const updateRecurringSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  categoryId: z.string().uuid().optional(),
  expectedAmount: z.coerce.number().positive().optional(),
  owner: z.enum(["BOGIE", "KWANG", "SHARED"]).optional(),
  account: z.enum(["SCB", "KBANK", "CASH", "DIME", "OTHER"]).optional(),
  dueDay: z.coerce.number().int().min(1).max(31).optional(),
  mode: z.enum(["REMIND_ONLY", "AUTO_CREATE"]).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json();
  const parsed = updateRecurringSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const payload: Record<string, unknown> = {};
  if (d.title !== undefined) payload.title = d.title;
  if (d.categoryId !== undefined) payload.categoryId = d.categoryId;
  if (d.expectedAmount !== undefined)
    payload.expectedAmount = d.expectedAmount.toFixed(2);
  if (d.owner !== undefined) payload.owner = d.owner;
  if (d.account !== undefined) payload.account = d.account;
  if (d.dueDay !== undefined) payload.dueDay = d.dueDay;
  if (d.mode !== undefined) payload.mode = d.mode;
  if (d.isActive !== undefined) payload.isActive = d.isActive;

  const [updated] = await db
    .update(recurringRules)
    .set(payload)
    .where(eq(recurringRules.id, id))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "ไม่พบรายจ่ายคงที่" }, { status: 404 });
  }

  return NextResponse.json({ rule: updated });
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
    .delete(recurringRules)
    .where(eq(recurringRules.id, id))
    .returning({ id: recurringRules.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "ไม่พบรายจ่ายคงที่" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
