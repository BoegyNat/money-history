import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq, or } from "drizzle-orm";
import { db, slipInbox, transactions, type AccountType, type IngestChannel } from "@/db";
import { getRequestUser } from "@/lib/auth";
import { suggestCategorization } from "@/lib/categorize";
import { postOcrParseWithAutoWake } from "@/lib/ocr-client";

export const maxDuration = 60;

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB

interface OcrServiceResponse {
  ok: boolean;
  elapsed_ms: number;
  qr_found: boolean;
  parsed: {
    bank: AccountType;
    bank_label: string;
    amount: number | null;
    tx_date: string | null;
    tx_time: string | null;
    note: string;
    receiver: string;
    ref_id: string | null;
    raw_text: string;
    confidence: number;
    is_transfer_like: boolean;
  };
}

function buildDedupFingerprint(parsed: OcrServiceResponse["parsed"]): string {
  const base = [
    parsed.tx_date ?? "no-date",
    parsed.tx_time ?? "no-time",
    parsed.amount !== null ? parsed.amount.toFixed(2) : "no-amt",
    parsed.bank,
    parsed.receiver.trim().toLowerCase().slice(0, 40),
    parsed.note.trim().toLowerCase().slice(0, 40),
  ].join("|");
  return crypto.createHash("sha256").update(base).digest("hex");
}

function resolveChannel(
  channelParam: string | null,
  authMethod: "COOKIE" | "API_TOKEN"
): IngestChannel {
  if (
    channelParam === "PWA_BATCH" ||
    channelParam === "ANDROID_APP" ||
    channelParam === "IOS_SHORTCUT"
  ) {
    return channelParam;
  }
  return authMethod === "API_TOKEN" ? "ANDROID_APP" : "PWA_BATCH";
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const channelRaw = formData.get("channel");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "กรุณาแนบไฟล์รูปสลิปในฟิลด์ file" },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "ไฟล์รูปว่างเปล่า" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "ขนาดรูปเกิน 8 MB กรุณาย่อขนาดก่อนส่ง" },
        { status: 413 }
      );
    }
    if (file.type && !ALLOWED_MIME.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { error: "รองรับเฉพาะไฟล์ภาพ JPEG, PNG หรือ WebP เท่านั้น" },
        { status: 400 }
      );
    }

    const ocrUrl = (
      process.env.OCR_SERVICE_URL ?? "http://localhost:8000"
    ).replace(/\/$/, "");
    const ocrSecret = process.env.OCR_API_SECRET ?? "dev-ocr-shared-secret";

    // Buffer image bytes strictly in RAM so we can safely retry if Render is waking up
    const imageBytes = new Uint8Array(await file.arrayBuffer());
    const attempt = await postOcrParseWithAutoWake({
      ocrUrl,
      ocrSecret,
      imageBytes,
      fileName: file.name || "slip.jpg",
      mimeType: file.type || "image/jpeg",
      totalBudgetMs: 54_000,
    });

    if (!attempt.ok) {
      if (attempt.kind === "TIMEOUT" || attempt.kind === "UNREACHABLE") {
        console.error("OCR service unreachable:", attempt.kind, attempt.detail ?? "");
        return NextResponse.json(
          {
            code: attempt.kind === "TIMEOUT" ? "OCR_TIMEOUT" : "OCR_UNREACHABLE",
            error:
              attempt.kind === "TIMEOUT"
                ? "เซิร์ฟเวอร์ OCR กำลังปลุกเครื่องใช้เวลานานกว่าปกติ (Timeout) กรุณารอ 15–30 วินาทีแล้วลองใหม่"
                : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ OpenThai OCR ได้ในขณะนี้ (อาจกำลังปลุกเครื่องหรือขัดข้องชั่วคราว)",
          },
          { status: 503 }
        );
      }

      const upstreamStatus = attempt.upstreamStatus ?? 502;
      console.error("OCR service error:", upstreamStatus, attempt.detail ?? "");

      if (upstreamStatus === 401) {
        return NextResponse.json(
          {
            code: "OCR_AUTH_MISMATCH",
            upstreamStatus: 401,
            error:
              "รหัสเชื่อมต่อ OCR (OCR_API_SECRET) ไม่ตรงกัน กรุณาตรวจสอบค่าตั้งค่าบน Vercel และ Render",
          },
          { status: 502 }
        );
      }

      if (
        upstreamStatus === 502 ||
        upstreamStatus === 503 ||
        upstreamStatus === 504
      ) {
        return NextResponse.json(
          {
            code: "OCR_UPSTREAM_UNAVAILABLE",
            upstreamStatus,
            error: `เซิร์ฟเวอร์ OCR (Render) ขัดข้องหรือกำลังปลุกเครื่องชั่วคราว (HTTP ${upstreamStatus}) — สลิปของคุณไม่ได้เสีย กรุณารอสักครู่แล้วลองใหม่`,
          },
          { status: 503 }
        );
      }

      if (upstreamStatus === 400 || upstreamStatus === 413) {
        return NextResponse.json(
          {
            code: "OCR_INVALID_IMAGE",
            upstreamStatus,
            error: "ไฟล์รูปสลิปไม่ถูกต้องหรือมีขนาดใหญ่เกินไป",
          },
          { status: upstreamStatus }
        );
      }

      return NextResponse.json(
        {
          code: "OCR_INTERNAL_ERROR",
          upstreamStatus,
          error: `ระบบ OCR เกิดข้อผิดพลาดระหว่างประมวลผล (HTTP ${upstreamStatus})`,
        },
        { status: 502 }
      );
    }

    const ocrRes = attempt.response;

    const ocrData: OcrServiceResponse = await ocrRes.json();
    const parsed = ocrData.parsed;
    const refId = parsed.ref_id?.trim() || null;
    const fingerprint = buildDedupFingerprint(parsed);

    // Layer 1 & Layer 2 Deduplication check against slip_inbox & transactions
    const existingInbox = await db
      .select({ id: slipInbox.id, status: slipInbox.status })
      .from(slipInbox)
      .where(
        refId
          ? or(eq(slipInbox.refId, refId), eq(slipInbox.dedupFingerprint, fingerprint))
          : eq(slipInbox.dedupFingerprint, fingerprint)
      )
      .limit(1);

    if (existingInbox.length > 0) {
      return NextResponse.json({
        status: "DUPLICATE",
        message: "สลิปนี้เคยถูกนำเข้าแล้ว (ป้องกันการบันทึกซ้ำ)",
        existingId: existingInbox[0].id,
        existingStatus: existingInbox[0].status,
        parsed,
      });
    }

    if (refId) {
      const existingTx = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.refId, refId))
        .limit(1);

      if (existingTx.length > 0) {
        return NextResponse.json({
          status: "DUPLICATE",
          message: "สลิปนี้ถูกบันทึกเป็นรายการจริงแล้ว",
          existingId: existingTx[0].id,
          existingStatus: "CONFIRMED",
          parsed,
        });
      }
    }

    // 3-Tier Auto-Categorization from Note + Receiver
    const suggestion = await suggestCategorization({
      note: parsed.note,
      receiver: parsed.receiver,
      bank: parsed.bank,
      isTransferLike: parsed.is_transfer_like,
      fallbackOwner: authUser.ownerCode,
    });

    const ingestChannel = resolveChannel(
      typeof channelRaw === "string" ? channelRaw : null,
      authUser.authMethod
    );

    const safeBank: AccountType =
      parsed.bank === "SCB" ||
      parsed.bank === "KBANK" ||
      parsed.bank === "DIME" ||
      parsed.bank === "CASH"
        ? parsed.bank
        : "OTHER";

    const [queued] = await db
      .insert(slipInbox)
      .values({
        status: "PENDING_REVIEW",
        refId,
        dedupFingerprint: fingerprint,
        parsedAmount:
          parsed.amount !== null ? parsed.amount.toFixed(2) : null,
        parsedDate: parsed.tx_date,
        parsedTime: parsed.tx_time ? `${parsed.tx_time}:00` : null,
        parsedBank: safeBank,
        parsedNote: parsed.note,
        parsedReceiver: parsed.receiver,
        rawOcrText: parsed.raw_text,
        ocrConfidence: parsed.confidence.toFixed(3),
        suggestedCategoryId: suggestion.categoryId,
        suggestedOwner: suggestion.suggestedOwner,
        suggestedType: suggestion.suggestedType,
        ingestChannel,
        uploadedBy: authUser.id,
      })
      .returning();

    return NextResponse.json(
      {
        status: "QUEUED",
        elapsedMs: ocrData.elapsed_ms,
        qrFound: ocrData.qr_found,
        matchedBy: suggestion.matchedBy,
        slip: queued,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Slip ingest error:", error);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดระหว่างประมวลผลสลิป" },
      { status: 500 }
    );
  }
}
