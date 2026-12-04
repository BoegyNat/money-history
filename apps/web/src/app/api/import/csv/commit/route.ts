import { NextResponse } from "next/server";
import { db, categories, transactions } from "@/db";
import { getRequestUser } from "@/lib/auth";
import {
  autoSuggestMapping,
  buildCsvRowRefId,
  normalizeCsvAccount,
  normalizeCsvAmount,
  normalizeCsvDate,
  normalizeCsvOwner,
  normalizeCsvTime,
  parseCsvText,
  type CsvColumnMapping,
} from "@/lib/csv";

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const csvText = typeof body.csvText === "string" ? body.csvText : "";
    const categoryOverrides: Record<string, string> =
      body.categoryOverrides ?? {};

    const { headers, rows } = parseCsvText(csvText);
    if (rows.length === 0) {
      return NextResponse.json({ error: "ไม่พบข้อมูลในไฟล์ CSV" }, { status: 400 });
    }

    const mapping: CsvColumnMapping = body.mapping
      ? { ...autoSuggestMapping(headers), ...body.mapping }
      : autoSuggestMapping(headers);

    const allCats = await db.select().from(categories);
    const catByLowerName = new Map(
      allCats.map((c) => [c.name.trim().toLowerCase(), c])
    );
    const catById = new Map(allCats.map((c) => [c.id, c]));
    const fallbackCat = catByLowerName.get("ค่าใช้จ่ายอื่นๆ") ?? allCats[0];

    let importedCount = 0;
    let skippedCount = 0;

    const toInsert: Array<typeof transactions.$inferInsert> = [];
    const seenRefs = new Set<string>();

    for (let idx = 0; idx < rows.length; idx++) {
      const r = rows[idx];
      const rawDate = mapping.dateCol ? r[mapping.dateCol] ?? "" : "";
      const rawTime = mapping.timeCol ? r[mapping.timeCol] ?? "" : "";
      const rawTitle = mapping.titleCol ? r[mapping.titleCol] ?? "" : "";
      const rawCat = mapping.categoryCol ? r[mapping.categoryCol] ?? "" : "";
      const rawAmt = mapping.amountCol ? r[mapping.amountCol] ?? "" : "";
      const rawOwner = mapping.ownerCol ? r[mapping.ownerCol] ?? "" : "";
      const rawAcc = mapping.accountCol ? r[mapping.accountCol] ?? "" : "";
      const rawNote = mapping.noteCol ? r[mapping.noteCol] ?? "" : "";

      const { date, extractedTime } = normalizeCsvDate(rawDate);
      const amount = normalizeCsvAmount(rawAmt);
      if (!date || !amount) {
        skippedCount++;
        continue;
      }

      const txTime = normalizeCsvTime(rawTime, extractedTime);
      const overrideId = categoryOverrides[rawCat.trim()];
      const resolvedCat =
        (overrideId ? catById.get(overrideId) : undefined) ??
        catByLowerName.get(rawCat.trim().toLowerCase()) ??
        fallbackCat;

      const owner = normalizeCsvOwner(
        rawOwner,
        resolvedCat?.defaultOwner ?? authUser.ownerCode
      );
      const account = normalizeCsvAccount(rawAcc);
      const title = rawTitle || rawNote || resolvedCat?.name || "รายการนำเข้า";
      const txType = resolvedCat?.type ?? "EXPENSE";

      const refId = buildCsvRowRefId({
        txDate: date,
        txTime,
        amount,
        title,
        owner,
        categoryName: resolvedCat?.name ?? "",
        rowIndex: idx,
      });

      if (seenRefs.has(refId)) {
        skippedCount++;
        continue;
      }
      seenRefs.add(refId);

      toInsert.push({
        type: txType,
        amount: amount.toFixed(2),
        txDate: date,
        txTime,
        title,
        note: rawNote,
        categoryId: resolvedCat?.id ?? null,
        owner,
        account,
        refId,
        reimbursementStatus: txType === "REIMBURSABLE" ? "PENDING" : null,
        createdBy: authUser.id,
        source: "CSV_IMPORT",
      });
    }

    if (toInsert.length > 0) {
      // Insert in chunks of 200 with onConflictDoNothing on unique refId
      const chunkSize = 200;
      for (let i = 0; i < toInsert.length; i += chunkSize) {
        const chunk = toInsert.slice(i, i + chunkSize);
        const inserted = await db
          .insert(transactions)
          .values(chunk)
          .onConflictDoNothing({ target: transactions.refId })
          .returning({ id: transactions.id });
        importedCount += inserted.length;
        skippedCount += chunk.length - inserted.length;
      }
    }

    return NextResponse.json({
      ok: true,
      importedCount,
      skippedCount,
    });
  } catch (error) {
    console.error("CSV commit error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถนำเข้าข้อมูล CSV ได้" },
      { status: 500 }
    );
  }
}
