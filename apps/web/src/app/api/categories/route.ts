import { NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, categories } from "@/db";
import { getRequestUser } from "@/lib/auth";

const createCategorySchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อหมวดหมู่").max(50),
  type: z.enum(["INCOME", "EXPENSE", "REIMBURSABLE"]).default("EXPENSE"),
  icon: z.string().trim().min(1).max(40).default("Tag"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "รูปแบบสีไม่ถูกต้อง")
    .default("#059669"),
  defaultOwner: z.enum(["BOGIE", "KWANG", "SHARED"]).default("SHARED"),
});

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const includeArchived = searchParams.get("includeArchived") === "true";

  const rows = includeArchived
    ? await db
        .select()
        .from(categories)
        .orderBy(asc(categories.isArchived), asc(categories.sortOrder), asc(categories.name))
    : await db
        .select()
        .from(categories)
        .where(eq(categories.isArchived, false))
        .orderBy(asc(categories.sortOrder), asc(categories.name));

  return NextResponse.json({ categories: rows });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createCategorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const maxOrderRows = await db
      .select({ maxOrder: sql<number>`coalesce(max(${categories.sortOrder}), 0)` })
      .from(categories);
    const nextOrder = Number(maxOrderRows[0]?.maxOrder ?? 0) + 1;

    const [created] = await db
      .insert(categories)
      .values({
        ...parsed.data,
        sortOrder: nextOrder,
      })
      .returning();

    return NextResponse.json({ category: created }, { status: 201 });
  } catch (error: unknown) {
    const pgCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "มีชื่อหมวดหมู่นี้อยู่ในระบบแล้ว" },
        { status: 409 }
      );
    }
    console.error("Create category error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถสร้างหมวดหมู่ได้" },
      { status: 500 }
    );
  }
}
