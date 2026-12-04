import { NextResponse } from "next/server";
import { count, desc, eq } from "drizzle-orm";
import { db, categories, slipInbox, users } from "@/db";
import { getRequestUser } from "@/lib/auth";

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const statusParam = searchParams.get("status") ?? "PENDING_REVIEW";

  const statusFilter =
    statusParam === "PENDING_REVIEW" ||
    statusParam === "CONFIRMED" ||
    statusParam === "REJECTED"
      ? eq(slipInbox.status, statusParam)
      : undefined;

  const [rows, pendingCountRows] = await Promise.all([
    db
      .select({
        id: slipInbox.id,
        status: slipInbox.status,
        refId: slipInbox.refId,
        parsedAmount: slipInbox.parsedAmount,
        parsedDate: slipInbox.parsedDate,
        parsedTime: slipInbox.parsedTime,
        parsedBank: slipInbox.parsedBank,
        parsedNote: slipInbox.parsedNote,
        parsedReceiver: slipInbox.parsedReceiver,
        rawOcrText: slipInbox.rawOcrText,
        ocrConfidence: slipInbox.ocrConfidence,
        suggestedCategoryId: slipInbox.suggestedCategoryId,
        suggestedOwner: slipInbox.suggestedOwner,
        suggestedType: slipInbox.suggestedType,
        ingestChannel: slipInbox.ingestChannel,
        confirmedTransactionId: slipInbox.confirmedTransactionId,
        createdAt: slipInbox.createdAt,
        suggestedCategoryName: categories.name,
        suggestedCategoryIcon: categories.icon,
        suggestedCategoryColor: categories.color,
        uploadedByName: users.displayName,
        uploadedByOwnerCode: users.ownerCode,
      })
      .from(slipInbox)
      .leftJoin(categories, eq(slipInbox.suggestedCategoryId, categories.id))
      .leftJoin(users, eq(slipInbox.uploadedBy, users.id))
      .where(statusFilter)
      .orderBy(desc(slipInbox.createdAt))
      .limit(100),
    db
      .select({ total: count() })
      .from(slipInbox)
      .where(eq(slipInbox.status, "PENDING_REVIEW")),
  ]);

  return NextResponse.json({
    slips: rows,
    pendingCount: pendingCountRows[0]?.total ?? 0,
  });
}
