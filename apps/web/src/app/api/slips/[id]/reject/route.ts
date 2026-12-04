import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, slipInbox } from "@/db";
import { getRequestUser } from "@/lib/auth";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const [updated] = await db
    .update(slipInbox)
    .set({ status: "REJECTED" })
    .where(eq(slipInbox.id, id))
    .returning({ id: slipInbox.id });

  if (!updated) {
    return NextResponse.json({ error: "ไม่พบสลิปใน Inbox" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
