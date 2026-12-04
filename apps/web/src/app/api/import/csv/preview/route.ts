import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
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
    if (!csvText.trim()) {
      return NextResponse.json({ error: "ไฟล์ CSV ว่างเปล่า" }, { status: 400 });
    }

    const { headers, rows } = parseCsvText(csvText);
    if (headers.length === 0 || rows.length === 0) {
      return NextResponse.json(
        { error: "ไม่พบข้อมูลในไฟล์ CSV" },
        { status: 400 }
      );
    }

    const mapping: CsvColumnMapping = body.mapping
      ? { ...autoSuggestMapping(headers), ...body.mapping }
      : autoSuggestMapping(headers);

    const allCats = await db.select().from(categories);
    const catByLowerName = new Map(
      allCats.map((c) => [c.name.trim().toLowerCase(), c])
    );
    const fallbackCat = catByLowerName.get("ค่าใช้จ่ายอื่นๆ") ?? allCats[0];

    const parsedRows = rows.map((r, idx) => {
      const rawDate = mapping.dateCol ? r[mapping.dateCol] ?? "" : "";
      const rawTime = mapping.timeCol ? r[mapping.timeCol] ?? "" : "";
      const rawTitle = mapping.titleCol ? r[mapping.titleCol] ?? "" : "";
      const rawCat = mapping.categoryCol ? r[mapping.categoryCol] ?? "" : "";
      const rawAmt = mapping.amountCol ? r[mapping.amountCol] ?? "" : "";
      const rawOwner = mapping.ownerCol ? r[mapping.ownerCol] ?? "" : "";
      const rawAcc = mapping.accountCol ? r[mapping.accountCol] ?? "" : "";
      const rawNote = mapping.noteCol ? r[mapping.noteCol] ?? "" : "";

      const { date, extractedTime } = normalizeCsvDate(rawDate);
      const txTime = normalizeCsvTime(rawTime, extractedTime);
      const amount = normalizeCsvAmount(rawAmt);
      const matchedCat =
        catByLowerName.get(rawCat.trim().toLowerCase()) ?? null;
      const resolvedCat = matchedCat ?? fallbackCat;
      const owner = normalizeCsvOwner(
        rawOwner,
        resolvedCat?.defaultOwner ?? authUser.ownerCode
      );
      const account = normalizeCsvAccount(rawAcc);
      const title = rawTitle || rawNote || resolvedCat?.name || "รายการนำเข้า";

      const errors: string[] = [];
      if (!date) errors.push(`วันที่ไม่ถูกต้อง (${rawDate || "ว่าง"})`);
      if (!amount) errors.push(`จำนวนเงินไม่ถูกต้อง (${rawAmt || "ว่าง"})`);

      const refId =
        date && amount
          ? buildCsvRowRefId({
              txDate: date,
              txTime,
              amount,
              title,
              owner,
              categoryName: resolvedCat?.name ?? "",
              rowIndex: idx,
            })
          : null;

      return {
        rowNumber: idx + 2,
        valid: errors.length === 0,
        errors,
        txDate: date,
        txTime: txTime.slice(0, 5),
        amount,
        title,
        note: rawNote,
        rawCategory: rawCat,
        categoryMatched: matchedCat !== null,
        categoryId: resolvedCat?.id ?? null,
        categoryName: resolvedCat?.name ?? "",
        type: resolvedCat?.type ?? "EXPENSE",
        owner,
        account,
        refId,
      };
    });

    // Check existing refIds in DB for duplicate detection
    const candidateRefs = parsedRows
      .map((r) => r.refId)
      .filter((x): x is string => Boolean(x));

    const existingSet = new Set<string>();
    if (candidateRefs.length > 0) {
      const existing = await db
        .select({ refId: transactions.refId })
        .from(transactions)
        .where(inArray(transactions.refId, candidateRefs));
      for (const e of existing) {
        if (e.refId) existingSet.add(e.refId);
      }
    }

    const seenInFile = new Set<string>();
    const finalPreview = parsedRows.map((r) => {
      const isDuplicate =
        r.refId !== null &&
        (existingSet.has(r.refId) || seenInFile.has(r.refId));
      if (r.refId) seenInFile.add(r.refId);
      return { ...r, isDuplicate };
    });

    const validCount = finalPreview.filter((r) => r.valid && !r.isDuplicate).length;
    const duplicateCount = finalPreview.filter((r) => r.isDuplicate).length;
    const errorCount = finalPreview.filter((r) => !r.valid).length;
    const unmatchedCategories = Array.from(
      new Set(
        finalPreview
          .filter((r) => !r.categoryMatched && r.rawCategory.trim())
          .map((r) => r.rawCategory.trim())
      )
    );

    return NextResponse.json({
      headers,
      mapping,
      totalRows: finalPreview.length,
      validCount,
      duplicateCount,
      errorCount,
      unmatchedCategories,
      sampleRows: finalPreview.slice(0, 25),
    });
  } catch (error) {
    console.error("CSV preview error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถอ่านไฟล์ CSV ได้" },
      { status: 500 }
    );
  }
}
