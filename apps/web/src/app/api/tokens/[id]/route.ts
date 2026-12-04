import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, apiTokens } from "@/db";
import { getRequestUser } from "@/lib/auth";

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
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, authUser.id)))
    .returning({ id: apiTokens.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "ไม่พบ Token ที่ระบุ" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
