import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, savingsGoals, savingsLedger, users } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { shiftMonthKey } from "@/lib/constants";
import { dispatchToHousehold } from "@/lib/notifications";
import { formatBaht, getCurrentMonthKey } from "@/lib/utils";

const createLedgerSchema = z.object({
  goalId: z.string().uuid("กรุณาเลือกเป้าหมายการออม"),
  entryType: z.enum(["DEPOSIT", "WITHDRAWAL", "ROLLOVER_IN", "ROLLOVER_OUT"]),
  amount: z.coerce.number().positive("จำนวนเงินต้องมากกว่า 0"),
  entryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ต้องเป็น YYYY-MM-DD"),
  reason: z.string().trim().max(250).default(""),
});

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const goalId = searchParams.get("goalId");

  const [entries, allLedger] = await Promise.all([
    db
      .select({
        id: savingsLedger.id,
        goalId: savingsLedger.goalId,
        entryType: savingsLedger.entryType,
        amount: savingsLedger.amount,
        entryDate: savingsLedger.entryDate,
        monthKey: savingsLedger.monthKey,
        reason: savingsLedger.reason,
        createdAt: savingsLedger.createdAt,
        goalName: savingsGoals.name,
        goalColor: savingsGoals.color,
        goalIcon: savingsGoals.icon,
        createdByName: users.displayName,
      })
      .from(savingsLedger)
      .innerJoin(savingsGoals, eq(savingsLedger.goalId, savingsGoals.id))
      .leftJoin(users, eq(savingsLedger.createdBy, users.id))
      .where(goalId ? eq(savingsLedger.goalId, goalId) : undefined)
      .orderBy(desc(savingsLedger.entryDate), desc(savingsLedger.createdAt))
      .limit(100),
    db.select().from(savingsLedger),
  ]);

  // Build last 6 months trend (deposited, withdrawn, net, cumulative)
  const currentMonth = getCurrentMonthKey();
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    months.push(shiftMonthKey(currentMonth, -i));
  }

  const byMonth = new Map<string, { deposited: number; withdrawn: number }>();
  let runningBeforeWindow = 0;

  for (const row of allLedger) {
    const amt = Number(row.amount);
    const isAdd =
      row.entryType === "DEPOSIT" || row.entryType === "ROLLOVER_IN";

    if (row.monthKey < months[0]) {
      runningBeforeWindow += isAdd ? amt : -amt;
    } else {
      const bucket = byMonth.get(row.monthKey) ?? { deposited: 0, withdrawn: 0 };
      if (isAdd) bucket.deposited += amt;
      else bucket.withdrawn += amt;
      byMonth.set(row.monthKey, bucket);
    }
  }

  let cumulative = runningBeforeWindow;
  const trend = months.map((mk) => {
    const b = byMonth.get(mk) ?? { deposited: 0, withdrawn: 0 };
    const net = b.deposited - b.withdrawn;
    cumulative += net;
    return {
      monthKey: mk,
      deposited: Number(b.deposited.toFixed(2)),
      withdrawn: Number(b.withdrawn.toFixed(2)),
      net: Number(net.toFixed(2)),
      cumulativeBalance: Number(cumulative.toFixed(2)),
    };
  });

  return NextResponse.json({ entries, trend });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createLedgerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (
      (d.entryType === "WITHDRAWAL" || d.entryType === "ROLLOVER_OUT") &&
      d.reason.length < 2
    ) {
      return NextResponse.json(
        { error: "กรุณาระบุเหตุผลการถอนเงินออม" },
        { status: 400 }
      );
    }

    const monthKey = d.entryDate.slice(0, 7);
    const [created] = await db
      .insert(savingsLedger)
      .values({
        goalId: d.goalId,
        entryType: d.entryType,
        amount: d.amount.toFixed(2),
        entryDate: d.entryDate,
        monthKey,
        reason: d.reason,
        createdBy: authUser.id,
      })
      .returning();

    if (d.entryType === "WITHDRAWAL" || d.entryType === "ROLLOVER_OUT") {
      await dispatchToHousehold({
        excludeUserId: authUser.id,
        type: "PARTNER",
        title: `${authUser.displayName} ถอนเงินออม Dime ${formatBaht(d.amount)}`,
        body: `เหตุผล: ${d.reason}`,
        actionUrl: "/savings",
        dedupKeyPrefix: `savings_wd:${created.id}`,
      });
    }

    return NextResponse.json({ entry: created }, { status: 201 });
  } catch (error) {
    console.error("Create savings ledger error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถบันทึกรายการออมเงินได้" },
      { status: 500 }
    );
  }
}
