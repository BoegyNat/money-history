import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, categoryRules } from "@/db";
import { getRequestUser } from "@/lib/auth";

const updateRuleSchema = z.object({
  keyword: z.string().trim().min(1).max(80).optional(),
  matchField: z.enum(["NOTE", "RECEIVER", "ANY"]).optional(),
  categoryId: z.string().uuid().optional(),
  suggestedOwner: z.enum(["BOGIE", "KWANG", "SHARED"]).nullable().optional(),
  priority: z.coerce.number().int().min(1).max(999).optional(),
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

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(categoryRules)
      .set(parsed.data)
      .where(eq(categoryRules.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "ไม่พบกฎที่ระบุ" }, { status: 404 });
    }

    return NextResponse.json({ rule: updated });
  } catch (error) {
    console.error("Update rule error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถแก้ไขกฎ Keyword ได้" },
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
    .delete(categoryRules)
    .where(eq(categoryRules.id, id))
    .returning({ id: categoryRules.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "ไม่พบกฎที่ระบุ" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
