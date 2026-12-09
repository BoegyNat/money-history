import { NextResponse } from "next/server";
import { and, asc, count, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, savingsGoals, savingsLedger } from "@/db";
import { getRequestUser } from "@/lib/auth";

const updateGoalSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อเป้าหมาย").max(60).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "รูปแบบสีไม่ถูกต้อง")
    .optional(),
  targetAmount: z.coerce.number().min(0).nullable().optional(),
  defaultMonthlyTarget: z.coerce.number().min(0).optional(),
  isPrimary: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

const deleteGoalSchema = z.object({
  mode: z.enum(["delete", "archive", "transfer", "purge"]).default("delete"),
  transferToGoalId: z.string().uuid().optional(),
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

    const updated = await db.transaction(async (tx) => {
      if (d.isPrimary === true) {
        await tx
          .update(savingsGoals)
          .set({ isPrimary: false })
          .where(ne(savingsGoals.id, id));
        updateData.isPrimary = true;
      }

      const [row] = await tx
        .update(savingsGoals)
        .set(updateData)
        .where(eq(savingsGoals.id, id))
        .returning();
      return row;
    });

    if (!updated) {
      return NextResponse.json({ error: "ไม่พบเป้าหมายการออม" }, { status: 404 });
    }

    return NextResponse.json({ goal: updated });
  } catch (error: unknown) {
    const pgCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "มีชื่อเป้าหมายการออมนี้อยู่แล้ว" },
        { status: 409 }
      );
    }
    console.error("Update savings goal error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถแก้ไขเป้าหมายการออมได้" },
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

  try {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => ({}));
    const parsed = deleteGoalSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "รูปแบบคำขอลบไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const { mode, transferToGoalId } = parsed.data;

    const targetRows = await db
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.id, id))
      .limit(1);

    if (targetRows.length === 0) {
      return NextResponse.json({ error: "ไม่พบเป้าหมายการออม" }, { status: 404 });
    }
    const targetGoal = targetRows[0];

    // Guardrail: must retain at least 1 active savings goal
    const remainingActive = await db
      .select({ id: savingsGoals.id })
      .from(savingsGoals)
      .where(and(eq(savingsGoals.isArchived, false), ne(savingsGoals.id, id)))
      .orderBy(asc(savingsGoals.createdAt));

    if (remainingActive.length === 0) {
      return NextResponse.json(
        { error: "ต้องมีเป้าหมายการออมอย่างน้อย 1 กระปุกในระบบ" },
        { status: 400 }
      );
    }

    const ledgerCountRows = await db
      .select({ total: count() })
      .from(savingsLedger)
      .where(eq(savingsLedger.goalId, id));
    const ledgerCount = ledgerCountRows[0]?.total ?? 0;

    if (ledgerCount > 0 && mode === "delete") {
      return NextResponse.json(
        {
          error:
            "กระปุกนี้มีประวัติการออมอยู่ กรุณาเลือกซ่อน (archive), ย้ายประวัติ (transfer), หรือลบพร้อมประวัติ (purge)",
          ledgerCount,
        },
        { status: 409 }
      );
    }

    if (mode === "transfer") {
      if (!transferToGoalId || transferToGoalId === id) {
        return NextResponse.json(
          { error: "กรุณาเลือกกระปุกปลายทางที่ต้องการย้ายประวัติไปรวม" },
          { status: 400 }
        );
      }
      const destExists = remainingActive.some((g) => g.id === transferToGoalId);
      if (!destExists) {
        return NextResponse.json(
          { error: "ไม่พบกระปุกปลายทางที่เลือก" },
          { status: 404 }
        );
      }
    }

    await db.transaction(async (tx) => {
      // Promote next active goal if deleting/archiving the primary goal
      if (targetGoal.isPrimary) {
        const nextPrimaryId =
          mode === "transfer" && transferToGoalId
            ? transferToGoalId
            : remainingActive[0].id;
        await tx
          .update(savingsGoals)
          .set({ isPrimary: true })
          .where(eq(savingsGoals.id, nextPrimaryId));
      }

      if (mode === "archive") {
        await tx
          .update(savingsGoals)
          .set({ isArchived: true, isPrimary: false })
          .where(eq(savingsGoals.id, id));
      } else if (mode === "transfer" && transferToGoalId) {
        await tx
          .update(savingsLedger)
          .set({ goalId: transferToGoalId })
          .where(eq(savingsLedger.goalId, id));
        await tx.delete(savingsGoals).where(eq(savingsGoals.id, id));
      } else if (mode === "purge") {
        await tx.delete(savingsLedger).where(eq(savingsLedger.goalId, id));
        await tx.delete(savingsGoals).where(eq(savingsGoals.id, id));
      } else {
        // ledgerCount === 0
        await tx.delete(savingsGoals).where(eq(savingsGoals.id, id));
      }
    });

    return NextResponse.json({ ok: true, mode, movedEntries: ledgerCount });
  } catch (error) {
    console.error("Delete savings goal error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถลบเป้าหมายการออมได้" },
      { status: 500 }
    );
  }
}
