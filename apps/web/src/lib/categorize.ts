import { asc, desc, eq, gte, isNotNull, and } from "drizzle-orm";
import {
  db,
  categories,
  categoryRules,
  transactions,
  type OwnerType,
  type TransactionType,
} from "@/db";

export interface CategorizationResult {
  categoryId: string | null;
  categoryName: string | null;
  suggestedOwner: OwnerType;
  suggestedType: TransactionType;
  matchedBy: "RULE" | "HISTORY" | "DEFAULT";
  matchedRuleKeyword?: string;
}

export async function suggestCategorization(params: {
  note: string;
  receiver?: string;
  bank?: string;
  isTransferLike?: boolean;
  fallbackOwner: OwnerType;
}): Promise<CategorizationResult> {
  const noteLower = params.note.trim().toLowerCase();
  const receiverLower = (params.receiver ?? "").trim().toLowerCase();
  const combined = `${noteLower} ${receiverLower}`.trim();

  // Detect internal transfer to/from Dime savings (not merchant bill payments via Dime!)
  if (
    params.isTransferLike ||
    receiverLower.includes("dime") ||
    noteLower.includes("ออมเงิน") ||
    noteLower.includes("เงินออม") ||
    noteLower.includes("เข้า dime") ||
    noteLower.includes("ถอน dime")
  ) {
    return {
      categoryId: null,
      categoryName: null,
      suggestedOwner: "SHARED",
      suggestedType: "TRANSFER",
      matchedBy: "DEFAULT",
    };
  }

  // Tier 1: Active Keyword Rules ordered by priority ASC
  const rules = await db
    .select({
      keyword: categoryRules.keyword,
      matchField: categoryRules.matchField,
      categoryId: categoryRules.categoryId,
      suggestedOwner: categoryRules.suggestedOwner,
      categoryName: categories.name,
      categoryType: categories.type,
      categoryDefaultOwner: categories.defaultOwner,
    })
    .from(categoryRules)
    .innerJoin(categories, eq(categoryRules.categoryId, categories.id))
    .where(
      and(eq(categoryRules.isActive, true), eq(categories.isArchived, false))
    )
    .orderBy(asc(categoryRules.priority), asc(categoryRules.keyword));

  for (const rule of rules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (!kw) continue;

    let matched = false;
    if (rule.matchField === "NOTE") {
      matched = noteLower.includes(kw);
    } else if (rule.matchField === "RECEIVER") {
      matched = receiverLower.includes(kw);
    } else {
      matched = combined.includes(kw);
    }

    if (matched) {
      return {
        categoryId: rule.categoryId,
        categoryName: rule.categoryName,
        suggestedOwner:
          rule.suggestedOwner ?? rule.categoryDefaultOwner ?? params.fallbackOwner,
        suggestedType: rule.categoryType,
        matchedBy: "RULE",
        matchedRuleKeyword: rule.keyword,
      };
    }
  }

  // Tier 2: Historical Note Memory (last 180 days exact/substring match)
  if (noteLower.length >= 2) {
    const since = new Date();
    since.setDate(since.getDate() - 180);
    const sinceStr = since.toISOString().slice(0, 10);

    const recentTxs = await db
      .select({
        title: transactions.title,
        note: transactions.note,
        categoryId: transactions.categoryId,
        owner: transactions.owner,
        type: transactions.type,
        categoryName: categories.name,
      })
      .from(transactions)
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          gte(transactions.txDate, sinceStr),
          isNotNull(transactions.categoryId),
          eq(categories.isArchived, false)
        )
      )
      .orderBy(desc(transactions.txDate))
      .limit(300);

    const exact = recentTxs.find(
      (t) =>
        t.note.trim().toLowerCase() === noteLower ||
        t.title.trim().toLowerCase() === noteLower
    );
    if (exact && exact.categoryId) {
      return {
        categoryId: exact.categoryId,
        categoryName: exact.categoryName,
        suggestedOwner: exact.owner,
        suggestedType: exact.type,
        matchedBy: "HISTORY",
      };
    }
  }

  // Tier 3: Smart Default ("ค่าใช้จ่ายอื่นๆ")
  const fallbackCat = await db
    .select()
    .from(categories)
    .where(eq(categories.name, "ค่าใช้จ่ายอื่นๆ"))
    .limit(1);

  return {
    categoryId: fallbackCat[0]?.id ?? null,
    categoryName: fallbackCat[0]?.name ?? null,
    suggestedOwner: params.fallbackOwner,
    suggestedType: "EXPENSE",
    matchedBy: "DEFAULT",
  };
}
