import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import {
  db,
  categories,
  slipInbox,
  transactions,
  type TransactionSource,
} from "@/db";
import { getRequestUser } from "@/lib/auth";

function mapSource(channel: string): TransactionSource {
  if (channel === "ANDROID_APP") return "OCR_ANDROID";
  if (channel === "IOS_SHORTCUT") return "OCR_IOS";
  return "OCR_PWA";
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pendingSlips = await db
    .select()
    .from(slipInbox)
    .where(eq(slipInbox.status, "PENDING_REVIEW"));

  const allCats = await db.select().from(categories);
  const catMap = new Map(allCats.map((c) => [c.id, c]));

  let confirmedCount = 0;
  let skippedCount = 0;

  for (const slip of pendingSlips) {
    const amt = slip.parsedAmount ? Number(slip.parsedAmount) : 0;
    const isTransfer = slip.suggestedType === "TRANSFER";
    const isIncome = slip.suggestedType === "INCOME";

    if (!amt || amt <= 0 || (!isTransfer && !isIncome && !slip.suggestedCategoryId)) {
      skippedCount++;
      continue;
    }

    const cat = slip.suggestedCategoryId
      ? catMap.get(slip.suggestedCategoryId)
      : undefined;
    let txType = slip.suggestedType;
    if (cat?.type === "REIMBURSABLE" && txType === "EXPENSE") {
      txType = "REIMBURSABLE";
    }

    const title =
      slip.parsedNote?.trim() ||
      slip.parsedReceiver?.trim() ||
      cat?.name ||
      (isIncome ? "รายรับ" : isTransfer ? "โอนระหว่างบัญชี" : "รายการจากสลิป");

    try {
      await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(transactions)
          .values({
            type: txType,
            amount: amt.toFixed(2),
            txDate: slip.parsedDate ?? new Date().toISOString().slice(0, 10),
            txTime: slip.parsedTime ?? "00:00:00",
            title,
            note: slip.parsedNote ?? "",
            categoryId: txType === "TRANSFER" ? null : slip.suggestedCategoryId,
            owner: slip.suggestedOwner ?? authUser.ownerCode,
            account: slip.parsedBank ?? "SCB",
            refId: slip.refId,
            reimbursementStatus: txType === "REIMBURSABLE" ? "PENDING" : null,
            createdBy: authUser.id,
            source: mapSource(slip.ingestChannel),
          })
          .returning();

        await tx
          .update(slipInbox)
          .set({
            status: "CONFIRMED",
            confirmedTransactionId: inserted.id,
          })
          .where(eq(slipInbox.id, slip.id));
      });
      confirmedCount++;
    } catch (err) {
      console.error(`Skip slip ${slip.id} during confirm-all:`, err);
      skippedCount++;
    }
  }

  return NextResponse.json({
    ok: true,
    confirmedCount,
    skippedCount,
  });
}
