import { NextResponse } from "next/server";
import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { db, categories, savingsGoals, savingsLedger, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { escapeCsvCell } from "@/lib/csv";
import { getAccountLabel, getOwnerLabel } from "@/lib/constants";

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const kind = searchParams.get("kind") === "savings" ? "savings" : "transactions";
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  if (kind === "savings") {
    const rows = await db
      .select({
        entryDate: savingsLedger.entryDate,
        entryType: savingsLedger.entryType,
        amount: savingsLedger.amount,
        reason: savingsLedger.reason,
        goalName: savingsGoals.name,
      })
      .from(savingsLedger)
      .innerJoin(savingsGoals, eq(savingsLedger.goalId, savingsGoals.id))
      .orderBy(desc(savingsLedger.entryDate));

    const header = ["วันที่", "เป้าหมาย Dime", "ประเภท", "จำนวนเงิน", "หมายเหตุ/เหตุผล"];
    const lines = [
      header.map(escapeCsvCell).join(","),
      ...rows.map((r) =>
        [r.entryDate, r.goalName, r.entryType, r.amount, r.reason]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    const bomCsv = "\uFEFF" + lines.join("\r\n");
    return new NextResponse(bomCsv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="money-history-savings-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const conditions: SQL[] = [];
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    conditions.push(gte(transactions.txDate, from));
  }
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    conditions.push(lte(transactions.txDate, to));
  }

  const rows = await db
    .select({
      txDate: transactions.txDate,
      txTime: transactions.txTime,
      type: transactions.type,
      title: transactions.title,
      categoryName: categories.name,
      amount: transactions.amount,
      owner: transactions.owner,
      account: transactions.account,
      note: transactions.note,
      reimbursementStatus: transactions.reimbursementStatus,
      source: transactions.source,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(transactions.txDate), desc(transactions.txTime));

  const header = [
    "วันที่",
    "เวลา",
    "ประเภท",
    "ชื่อรายการ",
    "หมวดหมู่",
    "จำนวนเงิน",
    "ของใคร",
    "บัญชี",
    "หมายเหตุ",
    "สถานะเบิกบริษัท",
    "ช่องทางบันทึก",
  ];
  const lines = [
    header.map(escapeCsvCell).join(","),
    ...rows.map((r) =>
      [
        r.txDate,
        r.txTime.slice(0, 5),
        r.type,
        r.title,
        r.categoryName ?? "",
        r.amount,
        getOwnerLabel(r.owner),
        getAccountLabel(r.account),
        r.note,
        r.reimbursementStatus ?? "",
        r.source,
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];

  const bomCsv = "\uFEFF" + lines.join("\r\n");
  return new NextResponse(bomCsv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="money-history-transactions-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
