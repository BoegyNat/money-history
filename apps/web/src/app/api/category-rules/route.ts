import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, categories, categoryRules } from "@/db";
import { getRequestUser } from "@/lib/auth";

const createRuleSchema = z.object({
  keyword: z.string().trim().min(1, "กรุณากรอกคำสำคัญ (Keyword)").max(80),
  matchField: z.enum(["NOTE", "RECEIVER", "ANY"]).default("ANY"),
  categoryId: z.string().uuid("กรุณาเลือกหมวดหมู่"),
  suggestedOwner: z.enum(["BOGIE", "KWANG", "SHARED"]).nullable().optional(),
  priority: z.coerce.number().int().min(1).max(999).default(50),
  isActive: z.boolean().default(true),
});

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select({
      id: categoryRules.id,
      keyword: categoryRules.keyword,
      matchField: categoryRules.matchField,
      categoryId: categoryRules.categoryId,
      suggestedOwner: categoryRules.suggestedOwner,
      priority: categoryRules.priority,
      isActive: categoryRules.isActive,
      createdAt: categoryRules.createdAt,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
    })
    .from(categoryRules)
    .innerJoin(categories, eq(categoryRules.categoryId, categories.id))
    .orderBy(asc(categoryRules.priority), asc(categoryRules.keyword));

  return NextResponse.json({ rules: rows });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(categoryRules)
      .values({
        keyword: parsed.data.keyword,
        matchField: parsed.data.matchField,
        categoryId: parsed.data.categoryId,
        suggestedOwner: parsed.data.suggestedOwner ?? null,
        priority: parsed.data.priority,
        isActive: parsed.data.isActive,
      })
      .returning();

    return NextResponse.json({ rule: created }, { status: 201 });
  } catch (error) {
    console.error("Create category rule error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถสร้างกฎ Keyword ได้" },
      { status: 500 }
    );
  }
}
