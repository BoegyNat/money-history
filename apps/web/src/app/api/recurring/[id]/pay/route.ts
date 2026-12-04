import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, recurringRules, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { getLocalDateString, getLocalTimeString } from "@/lib/constants";
import { checkAndTriggerBudgetAlerts } from "@/lib/notifications";

const paySchema = z.object({
  actualAmount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0").optional(),
  txDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  owner: z.enum(["BOGIE", "KWANG", "SHARED"]).optional(),
  account: z.enum(["SCB", "KBANK", "CASH", "DIME", "OTHER"]).optional(),
  note: z.string().trim().max(250).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = paySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  const ruleRows = await db
    .select()
    .from(recurringRules)
    .where(eq(recurringRules.id, id))
    .limit(1);

  if (ruleRows.length === 0) {
    return NextResponse.json({ error: "ไม่พบรายจ่ายคงที่" }, { status: 404 });
  }

  const rule = ruleRows[0];
  const d = parsed.data;
  const txDate = d.txDate ?? getLocalDateString();
  const monthKey = txDate.slice(0, 7);
  const amount = d.actualAmount ?? Number(rule.expectedAmount);

  const createdTx = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(transactions)
      .values({
        type: "EXPENSE",
        amount: amount.toFixed(2),
        txDate,
        txTime: `${getLocalTimeString()}:00`,
        title: rule.title,
        note: d.note ?? `รายจ่ายคงที่ประจำเดือน ${monthKey}`,
        categoryId: rule.categoryId,
        owner: d.owner ?? rule.owner,
        account: d.account ?? rule.account,
        recurringRuleId: rule.id,
        createdBy: authUser.id,
        source: "RECURRING",
      })
      .returning();

    await tx
      .update(recurringRules)
      .set({ lastProcessedMonth: monthKey })
      .where(eq(recurringRules.id, rule.id));

    return inserted;
  });

  await checkAndTriggerBudgetAlerts(monthKey, rule.categoryId);

  return NextResponse.json({ ok: true, transaction: createdTx }, { status: 201 });
}
