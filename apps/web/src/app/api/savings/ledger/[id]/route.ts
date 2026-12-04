import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, savingsLedger } from "@/db";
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
    .delete(savingsLedger)
    .where(eq(savingsLedger.id, id))
    .returning({ id: savingsLedger.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "ไม่พบรายการออมเงิน" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
