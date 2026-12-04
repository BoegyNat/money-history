import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, budgets } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { shiftMonthKey } from "@/lib/constants";

const copySchema = z.object({
  targetMonth: z.string().regex(/^\d{4}-\d{2}$/),
});

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = copySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "เดือนเป้าหมายไม่ถูกต้อง" }, { status: 400 });
  }

  const { targetMonth } = parsed.data;
  const prevMonth = shiftMonthKey(targetMonth, -1);

  const prevBudgets = await db
    .select()
    .from(budgets)
    .where(eq(budgets.monthKey, prevMonth));

  if (prevBudgets.length === 0) {
    return NextResponse.json(
      { error: `ไม่พบงบประมาณที่ตั้งไว้ในเดือนก่อนหน้า (${prevMonth})` },
      { status: 404 }
    );
  }

  let copiedCount = 0;
  for (const pb of prevBudgets) {
    const existing = await db
      .select()
      .from(budgets)
      .where(
        pb.categoryId === null
          ? and(eq(budgets.monthKey, targetMonth), isNull(budgets.categoryId))
          : and(
              eq(budgets.monthKey, targetMonth),
              eq(budgets.categoryId, pb.categoryId)
            )
      )
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(budgets)
        .set({ limitAmount: pb.limitAmount, updatedAt: new Date() })
        .where(eq(budgets.id, existing[0].id));
    } else {
      await db.insert(budgets).values({
        monthKey: targetMonth,
        categoryId: pb.categoryId,
        limitAmount: pb.limitAmount,
      });
    }
    copiedCount++;
  }

  return NextResponse.json({ ok: true, copiedCount, fromMonth: prevMonth });
}
