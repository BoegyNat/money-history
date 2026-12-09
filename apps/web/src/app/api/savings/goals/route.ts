import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  savingsGoals,
  savingsLedger,
  savingsMonthlyTargets,
} from "@/db";
import { getRequestUser } from "@/lib/auth";
import { getCurrentMonthKey } from "@/lib/utils";

const createGoalSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อเป้าหมายการออม").max(60),
  icon: z.string().trim().min(1).max(40).default("PiggyBank"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#0ea5e9"),
  targetAmount: z.coerce.number().min(0).nullable().optional(),
  defaultMonthlyTarget: z.coerce.number().min(0).default(0),
});

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const monthKey = searchParams.get("month") || getCurrentMonthKey();

  const [goals, ledgerRows, monthlyTargetRows] = await Promise.all([
    db
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.isArchived, false))
      .orderBy(asc(savingsGoals.createdAt)),
    db.select().from(savingsLedger),
    db
      .select()
      .from(savingsMonthlyTargets)
      .where(eq(savingsMonthlyTargets.monthKey, monthKey)),
  ]);

  const balanceByGoal = new Map<string, number>();
  const ledgerCountByGoal = new Map<string, number>();
  const monthNetByGoal = new Map<string, number>();
  const monthDepositByGoal = new Map<string, number>();
  const monthWithdrawByGoal = new Map<string, number>();

  let allTimeTotalBalance = 0;
  let allMonthDeposited = 0;
  let allMonthWithdrawn = 0;

  for (const entry of ledgerRows) {
    const amt = Number(entry.amount);
    const isAdd =
      entry.entryType === "DEPOSIT" || entry.entryType === "ROLLOVER_IN";
    const signed = isAdd ? amt : -amt;

    allTimeTotalBalance += signed;

    balanceByGoal.set(
      entry.goalId,
      (balanceByGoal.get(entry.goalId) ?? 0) + signed
    );
    ledgerCountByGoal.set(
      entry.goalId,
      (ledgerCountByGoal.get(entry.goalId) ?? 0) + 1
    );

    if (entry.monthKey === monthKey) {
      monthNetByGoal.set(
        entry.goalId,
        (monthNetByGoal.get(entry.goalId) ?? 0) + signed
      );
      if (isAdd) {
        allMonthDeposited += amt;
        monthDepositByGoal.set(
          entry.goalId,
          (monthDepositByGoal.get(entry.goalId) ?? 0) + amt
        );
      } else {
        allMonthWithdrawn += amt;
        monthWithdrawByGoal.set(
          entry.goalId,
          (monthWithdrawByGoal.get(entry.goalId) ?? 0) + amt
        );
      }
    }
  }

  const overrideTargetByGoal = new Map<string, number>();
  let explicitTotalTarget: number | null = null;
  for (const t of monthlyTargetRows) {
    if (t.goalId === null) explicitTotalTarget = Number(t.targetAmount);
    else overrideTargetByGoal.set(t.goalId, Number(t.targetAmount));
  }

  const enrichedGoals = goals.map((g) => {
    const balance = Number((balanceByGoal.get(g.id) ?? 0).toFixed(2));
    const targetAmt = g.targetAmount ? Number(g.targetAmount) : null;
    const monthlyTarget =
      overrideTargetByGoal.get(g.id) ?? Number(g.defaultMonthlyTarget);
    const monthNet = Number((monthNetByGoal.get(g.id) ?? 0).toFixed(2));
    const progressPct =
      targetAmt && targetAmt > 0
        ? Math.min(100, Math.round((Math.max(0, balance) / targetAmt) * 1000) / 10)
        : 0;

    return {
      ...g,
      balance,
      ledgerCount: ledgerCountByGoal.get(g.id) ?? 0,
      targetAmountNum: targetAmt,
      monthlyTarget,
      monthNet,
      monthDeposited: Number((monthDepositByGoal.get(g.id) ?? 0).toFixed(2)),
      monthWithdrawn: Number((monthWithdrawByGoal.get(g.id) ?? 0).toFixed(2)),
      progressPct,
    };
  });

  // Include archived goals' ledger history in overall Dime balance & monthly totals
  // so archiving a goal preserves real Dime totals across /savings and Dashboard.
  const totalBalance = Number(allTimeTotalBalance.toFixed(2));
  const sumGoalMonthlyTargets = enrichedGoals.reduce(
    (acc, g) => acc + g.monthlyTarget,
    0
  );
  const totalMonthlyTarget = Number(
    (explicitTotalTarget ?? sumGoalMonthlyTargets).toFixed(2)
  );
  const totalMonthDeposited = Number(allMonthDeposited.toFixed(2));
  const totalMonthWithdrawn = Number(allMonthWithdrawn.toFixed(2));
  const totalMonthNet = Number(
    (totalMonthDeposited - totalMonthWithdrawn).toFixed(2)
  );

  return NextResponse.json({
    monthKey,
    summary: {
      totalBalance,
      totalMonthlyTarget,
      totalMonthDeposited,
      totalMonthWithdrawn,
      totalMonthNet,
      monthlyTargetPct:
        totalMonthlyTarget > 0
          ? Math.round((Math.max(0, totalMonthNet) / totalMonthlyTarget) * 1000) / 10
          : 0,
    },
    goals: enrichedGoals,
  });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createGoalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const [created] = await db
      .insert(savingsGoals)
      .values({
        name: d.name,
        icon: d.icon,
        color: d.color,
        targetAmount:
          d.targetAmount && d.targetAmount > 0
            ? d.targetAmount.toFixed(2)
            : null,
        defaultMonthlyTarget: d.defaultMonthlyTarget.toFixed(2),
      })
      .returning();

    return NextResponse.json({ goal: created }, { status: 201 });
  } catch (error: unknown) {
    const pgCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "มีชื่อเป้าหมายการออมนี้อยู่แล้ว" },
        { status: 409 }
      );
    }
    console.error("Create savings goal error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถสร้างเป้าหมายการออมได้" },
      { status: 500 }
    );
  }
}
