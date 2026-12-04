import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, savingsMonthlyTargets } from "@/db";
import { getRequestUser } from "@/lib/auth";

const targetSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  goalId: z.string().uuid().nullable().default(null),
  targetAmount: z.coerce.number().min(0).max(999_999_999),
});

export async function PUT(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = targetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  const { monthKey, goalId, targetAmount } = parsed.data;
  const whereClause =
    goalId === null
      ? and(
          eq(savingsMonthlyTargets.monthKey, monthKey),
          isNull(savingsMonthlyTargets.goalId)
        )
      : and(
          eq(savingsMonthlyTargets.monthKey, monthKey),
          eq(savingsMonthlyTargets.goalId, goalId)
        );

  const existing = await db
    .select()
    .from(savingsMonthlyTargets)
    .where(whereClause)
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(savingsMonthlyTargets)
      .set({ targetAmount: targetAmount.toFixed(2), updatedAt: new Date() })
      .where(eq(savingsMonthlyTargets.id, existing[0].id))
      .returning();
    return NextResponse.json({ ok: true, target: updated });
  }

  const [created] = await db
    .insert(savingsMonthlyTargets)
    .values({
      monthKey,
      goalId,
      targetAmount: targetAmount.toFixed(2),
    })
    .returning();

  return NextResponse.json({ ok: true, target: created }, { status: 201 });
}
