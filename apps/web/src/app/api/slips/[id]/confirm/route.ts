import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  categories,
  slipInbox,
  transactions,
  type TransactionSource,
} from "@/db";
import { getRequestUser } from "@/lib/auth";
import {
  checkAndTriggerBudgetAlerts,
  notifyPartnerLargeExpense,
} from "@/lib/notifications";

const confirmSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE", "TRANSFER", "REIMBURSABLE"]).optional(),
  amount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0").optional(),
  txDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  txTime: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/)
    .optional(),
  title: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  owner: z.enum(["BOGIE", "KWANG", "SHARED"]).optional(),
  account: z.enum(["SCB", "KBANK", "CASH", "DIME", "OTHER"]).optional(),
});

function mapSource(channel: string): TransactionSource {
  if (channel === "ANDROID_APP") return "OCR_ANDROID";
  if (channel === "IOS_SHORTCUT") return "OCR_IOS";
  return "OCR_PWA";
}

export async function POST(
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
    const parsed = confirmSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const slipRows = await db
      .select()
      .from(slipInbox)
      .where(eq(slipInbox.id, id))
      .limit(1);

    if (slipRows.length === 0) {
      return NextResponse.json({ error: "ไม่พบสลิปใน Inbox" }, { status: 404 });
    }

    const slip = slipRows[0];
    if (slip.status !== "PENDING_REVIEW") {
      return NextResponse.json(
        { error: "สลิปนี้ถูกดำเนินการไปแล้ว" },
        { status: 409 }
      );
    }

    const overrides = parsed.data;
    const finalAmount =
      overrides.amount ?? (slip.parsedAmount ? Number(slip.parsedAmount) : 0);
    if (!finalAmount || finalAmount <= 0) {
      return NextResponse.json(
        { error: "กรุณาระบุจำนวนเงินก่อนกดยืนยัน" },
        { status: 400 }
      );
    }

    const finalDate =
      overrides.txDate ??
      slip.parsedDate ??
      new Date().toISOString().slice(0, 10);
    const rawTime = overrides.txTime ?? slip.parsedTime ?? "00:00:00";
    const finalTime = rawTime.length === 5 ? `${rawTime}:00` : rawTime;

    let finalType = overrides.type ?? slip.suggestedType;
    const finalCategoryId =
      overrides.categoryId !== undefined
        ? overrides.categoryId
        : slip.suggestedCategoryId;

    let categoryName = "";
    if (finalType !== "TRANSFER" && finalType !== "INCOME" && !finalCategoryId) {
      return NextResponse.json(
        { error: "กรุณาเลือกหมวดหมู่ก่อนกดยืนยัน" },
        { status: 400 }
      );
    }
    if (finalType !== "TRANSFER" && finalCategoryId) {
      const catRows = await db
        .select()
        .from(categories)
        .where(eq(categories.id, finalCategoryId))
        .limit(1);
      if (catRows.length > 0) {
        categoryName = catRows[0].name;
        if (catRows[0].type === "REIMBURSABLE" && finalType === "EXPENSE") {
          finalType = "REIMBURSABLE";
        }
      }
    }

    const finalNote = overrides.note ?? slip.parsedNote ?? "";
    const finalTitle =
      overrides.title?.trim() ||
      finalNote ||
      slip.parsedReceiver ||
      categoryName ||
      (finalType === "INCOME"
        ? "รายรับ"
        : finalType === "TRANSFER"
          ? "โอนระหว่างบัญชี"
          : "รายการจากสลิป");

    const finalOwner = overrides.owner ?? slip.suggestedOwner ?? authUser.ownerCode;
    const finalAccount = overrides.account ?? slip.parsedBank ?? "SCB";

    const createdTx = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(transactions)
        .values({
          type: finalType,
          amount: finalAmount.toFixed(2),
          txDate: finalDate,
          txTime: finalTime,
          title: finalTitle,
          note: finalNote,
          categoryId: finalType === "TRANSFER" ? null : (finalCategoryId ?? null),
          owner: finalOwner,
          account: finalAccount,
          refId: slip.refId,
          reimbursementStatus:
            finalType === "REIMBURSABLE" ? "PENDING" : null,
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

      return inserted;
    });

    if (finalType === "EXPENSE") {
      await Promise.all([
        checkAndTriggerBudgetAlerts(
          finalDate.slice(0, 7),
          finalCategoryId ?? null
        ),
        notifyPartnerLargeExpense({
          actorId: authUser.id,
          actorName: authUser.displayName,
          title: finalTitle,
          amount: finalAmount,
          txId: createdTx.id,
        }),
      ]);
    }

    return NextResponse.json({ ok: true, transaction: createdTx });
  } catch (error) {
    console.error("Confirm slip error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถยืนยันสลิปได้" },
      { status: 500 }
    );
  }
}
