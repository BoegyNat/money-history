import crypto from "crypto";
import type { AccountType, OwnerType } from "@/db/schema";

export interface CsvColumnMapping {
  dateCol: string;
  timeCol: string;
  titleCol: string;
  categoryCol: string;
  amountCol: string;
  ownerCol: string;
  accountCol: string;
  noteCol: string;
}

/** RFC-4180 compliant CSV parser handling UTF-8 BOM, quoted commas, and CRLF/LF. */
export function parseCsvText(rawText: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const text = rawText.replace(/^\uFEFF/, "");
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell.trim());
        matrix.push(row);
        row = [];
        cell = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell.trim());
        matrix.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    matrix.push(row);
  }

  const nonEmpty = matrix.filter((r) => r.some((v) => v.length > 0));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };

  const headers = nonEmpty[0].map((h, idx) => h || `Column_${idx + 1}`);
  const rows = nonEmpty.slice(1).map((vals) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    return obj;
  });

  return { headers, rows };
}

export function autoSuggestMapping(headers: string[]): CsvColumnMapping {
  const find = (patterns: string[]) =>
    headers.find((h) => {
      const low = h.toLowerCase();
      return patterns.some((p) => low.includes(p));
    }) ?? "";

  return {
    dateCol: find(["วันที่", "date", "วัน", "timestamp"]),
    timeCol: find(["เวลา", "time"]),
    titleCol: find(["ชื่อรายการ", "รายการ", "title", "item", "รายละเอียด", "name"]),
    categoryCol: find(["ประเภท", "หมวด", "category", "type"]),
    amountCol: find(["จำนวน", "ยอด", "ราคา", "amount", "price", "บาท"]),
    ownerCol: find(["ของใคร", "เจ้าของ", "ผู้จ่าย", "owner", "person", "ใคร"]),
    accountCol: find(["บัญชี", "ธนาคาร", "account", "bank"]),
    noteCol: find(["หมายเหตุ", "note", "remark", "บันทึก"]),
  };
}

export function normalizeCsvDate(raw: string): {
  date: string | null;
  extractedTime: string | null;
} {
  const s = raw.trim();
  if (!s) return { date: null, extractedTime: null };

  // Extract optional trailing HH:MM
  let extractedTime: string | null = null;
  const tm = s.match(/(\d{1,2}):(\d{2})/);
  if (tm) {
    const hh = Number(tm[1]);
    const mm = Number(tm[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      extractedTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    let y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (y >= 2400) y -= 543;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return {
        date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        extractedTime,
      };
    }
  }

  // DD/MM/YYYY or D/M/2569 (Thai standard)
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    let p1 = Number(dmy[1]);
    let p2 = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y = y >= 50 ? 2500 + y - 543 : 2000 + y;
    else if (y >= 2400) y -= 543;

    // Handle US MM/DD/YYYY if second number > 12
    if (p2 > 12 && p1 <= 12) {
      [p1, p2] = [p2, p1];
    }
    if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31) {
      return {
        date: `${y}-${String(p2).padStart(2, "0")}-${String(p1).padStart(2, "0")}`,
        extractedTime,
      };
    }
  }

  return { date: null, extractedTime };
}

export function normalizeCsvTime(raw: string, fallback: string | null): string {
  const m = raw.trim().match(/(\d{1,2}):(\d{2})/);
  if (m) {
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`;
    }
  }
  return fallback ? `${fallback}:00` : "00:00:00";
}

export function normalizeCsvAmount(raw: string): number | null {
  const cleaned = raw.replace(/[฿,\sบาทTHB]/gi, "");
  const num = parseFloat(cleaned);
  if (Number.isNaN(num) || num === 0) return null;
  return Math.round(Math.abs(num) * 100) / 100;
}

export function normalizeCsvOwner(
  raw: string,
  fallback: OwnerType
): OwnerType {
  const low = raw.trim().toLowerCase();
  if (!low) return fallback;
  if (low.includes("โบกี้") || low.includes("bogie") || low.includes("ผัว")) {
    return "BOGIE";
  }
  if (low.includes("กวาง") || low.includes("kwang") || low.includes("เมีย")) {
    return "KWANG";
  }
  if (low.includes("กลาง") || low.includes("ร่วม") || low.includes("shared")) {
    return "SHARED";
  }
  return fallback;
}

export function normalizeCsvAccount(raw: string): AccountType {
  const low = raw.trim().toLowerCase();
  if (low.includes("scb") || low.includes("ไทยพาณิชย์")) return "SCB";
  if (low.includes("กสิกร") || low.includes("kbank") || low.includes("kplus")) {
    return "KBANK";
  }
  if (low.includes("dime")) return "DIME";
  if (low.includes("สด") || low.includes("cash")) return "CASH";
  return "SCB";
}

export function buildCsvRowRefId(parts: {
  txDate: string;
  txTime: string;
  amount: number;
  title: string;
  owner: string;
  categoryName: string;
  rowIndex: number;
}): string {
  const hash = crypto
    .createHash("sha256")
    .update(
      [
        parts.txDate,
        parts.txTime,
        parts.amount.toFixed(2),
        parts.title.toLowerCase(),
        parts.owner,
        parts.categoryName.toLowerCase(),
      ].join("|")
    )
    .digest("hex")
    .slice(0, 20);
  return `csv_${hash}`;
}

export function escapeCsvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
