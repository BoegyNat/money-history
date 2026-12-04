import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, categories } from "@/db";
import { getRequestUser } from "@/lib/auth";

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  type: z.enum(["INCOME", "EXPENSE", "REIMBURSABLE"]).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "รูปแบบสีไม่ถูกต้อง")
    .optional(),
  defaultOwner: z.enum(["BOGIE", "KWANG", "SHARED"]).optional(),
  sortOrder: z.number().int().min(0).optional(),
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

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateCategorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(categories)
      .set(parsed.data)
      .where(eq(categories.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "ไม่พบหมวดหมู่ที่ระบุ" }, { status: 404 });
    }

    return NextResponse.json({ category: updated });
  } catch (error: unknown) {
    const pgCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "ชื่อหมวดหมู่ซ้ำกับรายการที่มีอยู่แล้ว" },
        { status: 409 }
      );
    }
    console.error("Update category error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถแก้ไขหมวดหมู่ได้" },
      { status: 500 }
    );
  }
}
