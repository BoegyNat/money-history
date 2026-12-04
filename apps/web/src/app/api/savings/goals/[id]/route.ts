import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, savingsGoals } from "@/db";
import { getRequestUser } from "@/lib/auth";

const updateGoalSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  targetAmount: z.coerce.number().min(0).nullable().optional(),
  defaultMonthlyTarget: z.coerce.number().min(0).optional(),
  isArchived: z.boolean().optional(),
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
  const parsed = updateGoalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const updateData: Record<string, unknown> = {};
  if (d.name !== undefined) updateData.name = d.name;
  if (d.icon !== undefined) updateData.icon = d.icon;
  if (d.color !== undefined) updateData.color = d.color;
  if (d.targetAmount !== undefined) {
    updateData.targetAmount =
      d.targetAmount && d.targetAmount > 0 ? d.targetAmount.toFixed(2) : null;
  }
  if (d.defaultMonthlyTarget !== undefined) {
    updateData.defaultMonthlyTarget = d.defaultMonthlyTarget.toFixed(2);
  }
  if (d.isArchived !== undefined) updateData.isArchived = d.isArchived;

  const [updated] = await db
    .update(savingsGoals)
    .set(updateData)
    .where(eq(savingsGoals.id, id))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "ไม่พบเป้าหมายการออม" }, { status: 404 });
  }

  return NextResponse.json({ goal: updated });
}
