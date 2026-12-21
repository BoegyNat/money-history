export type OcrHealthStatus = "READY" | "WAKING" | "DOWN" | "UNREACHABLE";

export interface OcrWakeResult {
  status: OcrHealthStatus;
  ready: boolean;
  model?: string;
  httpStatus?: number;
  latencyMs: number;
  attempts: number;
  message: string;
}

const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTimeoutError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === "TimeoutError" || err.name === "AbortError")
  );
}

/**
 * Probes GET /health on the Render OCR worker and automatically retries across
 * Render Free Tier's 15-45s cold-start window when Render returns transient
 * 502/503/504 responses while spinning up the container.
 */
export async function wakeOcrService(
  ocrUrl: string,
  options?: { maxWaitMs?: number }
): Promise<OcrWakeResult> {
  const baseUrl = ocrUrl.replace(/\/$/, "");
  const maxWaitMs = options?.maxWaitMs ?? 42_000;
  const startedAt = Date.now();
  const deadline = startedAt + maxWaitMs;

  let attempts = 0;
  let lastHttpStatus: number | undefined;
  let lastWasTimeout = false;
  let lastReadyFalse = false;
  let lastModel: string | undefined;

  while (true) {
    const remainingMs = deadline - Date.now();
    if (attempts > 0 && remainingMs <= 2_500) {
      break;
    }

    attempts += 1;
    const perAttemptTimeout = Math.max(
      3_000,
      Math.min(20_000, Math.max(remainingMs, 3_000))
    );

    try {
      const res = await fetch(`${baseUrl}/health`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "MoneyHistory-Warmup/1.0",
        },
        signal: AbortSignal.timeout(perAttemptTimeout),
        cache: "no-store",
      });

      lastHttpStatus = res.status;
      lastWasTimeout = false;

      if (res.ok) {
        const data = await res.json().catch(() => null);
        lastModel = typeof data?.model === "string" ? data.model : undefined;
        if (data?.ready === true) {
          return {
            status: "READY",
            ready: true,
            model: lastModel ?? "OpenThai2.2-OCR-Text",
            httpStatus: res.status,
            latencyMs: Date.now() - startedAt,
            attempts,
            message: "ระบบ OpenThai 2.2 OCR พร้อมใช้งาน",
          };
        }
        // Container is up but still loading ONNX model in lifespan
        lastReadyFalse = true;
      } else if (!TRANSIENT_HTTP_STATUSES.has(res.status)) {
        // Non-transient HTTP status (e.g. 404, 500) — no point retrying
        return {
          status: "DOWN",
          ready: false,
          httpStatus: res.status,
          latencyMs: Date.now() - startedAt,
          attempts,
          message: `เซิร์ฟเวอร์ OCR ตอบกลับผิดปกติ (HTTP ${res.status})`,
        };
      }
    } catch (err) {
      lastWasTimeout = isTimeoutError(err);
      lastHttpStatus = undefined;
    }

    // Progressive backoff: 2.5s -> 3.5s -> 4.5s -> 5s
    const delayMs = Math.min(5_000, 1_500 + attempts * 1_000);
    const timeLeft = deadline - Date.now();
    if (timeLeft <= delayMs + 2_500) {
      break;
    }
    await sleep(delayMs);
  }

  const latencyMs = Date.now() - startedAt;

  if (lastReadyFalse) {
    return {
      status: "WAKING",
      ready: false,
      model: lastModel,
      httpStatus: lastHttpStatus,
      latencyMs,
      attempts,
      message: "เซิร์ฟเวอร์ OCR กำลังโหลดโมเดล OpenThai 2.2 กรุณารอสักครู่แล้วกดเช็กอีกครั้ง",
    };
  }

  if (lastHttpStatus && TRANSIENT_HTTP_STATUSES.has(lastHttpStatus)) {
    return {
      status: "DOWN",
      ready: false,
      httpStatus: lastHttpStatus,
      latencyMs,
      attempts,
      message: `เซิร์ฟเวอร์ OCR (Render) ขัดข้องหรือปลุกไม่ขึ้นชั่วคราว (HTTP ${lastHttpStatus})`,
    };
  }

  return {
    status: lastWasTimeout ? "WAKING" : "UNREACHABLE",
    ready: false,
    latencyMs,
    attempts,
    message: lastWasTimeout
      ? "เซิร์ฟเวอร์ OCR ใช้เวลาปลุกเครื่องนานกว่าปกติ (Timeout) กรุณาลองเช็กอีกครั้ง"
      : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ OCR ได้ในขณะนี้",
  };
}

export type OcrParseAttemptResult =
  | {
      ok: true;
      response: Response;
      wokeFromSleep: boolean;
    }
  | {
      ok: false;
      kind: "TIMEOUT" | "UNREACHABLE" | "HTTP_ERROR";
      upstreamStatus?: number;
      detail?: string;
      wokeFromSleep: boolean;
    };

/**
 * Calls POST /ocr/parse with automatic Render Free Tier cold-start recovery:
 * Render's edge frequently rejects multipart POST requests with an instant 502
 * when the free instance is spun down without waking the container.
 * When a transient 502/503/504 or connection error occurs, this helper wakes
 * the container via GET /health (polling until ready) and retries POST /ocr/parse
 * cleanly using the buffered image bytes.
 */
export async function postOcrParseWithAutoWake(params: {
  ocrUrl: string;
  ocrSecret: string;
  imageBytes: Uint8Array;
  fileName: string;
  mimeType: string;
  totalBudgetMs?: number;
}): Promise<OcrParseAttemptResult> {
  const baseUrl = params.ocrUrl.replace(/\/$/, "");
  const totalBudgetMs = params.totalBudgetMs ?? 54_000;
  const startedAt = Date.now();
  const deadline = startedAt + totalBudgetMs;

  const sendParse = async (timeoutMs: number): Promise<Response> => {
    const form = new FormData();
    const copy = new Uint8Array(params.imageBytes.byteLength);
    copy.set(params.imageBytes);
    const blob = new Blob([copy.buffer], {
      type: params.mimeType || "image/jpeg",
    });
    form.append("file", blob, params.fileName || "slip.jpg");

    return fetch(`${baseUrl}/ocr/parse`, {
      method: "POST",
      headers: {
        "X-OCR-Secret": params.ocrSecret,
        "User-Agent": "MoneyHistory-Ingest/1.0",
      },
      body: form,
      signal: AbortSignal.timeout(Math.max(4_000, timeoutMs)),
    });
  };

  let wokeFromSleep = false;

  // Attempt 1: Fast path (no extra /health hop if container is already warm)
  let firstTransientStatus: number | undefined;
  let firstError: unknown;
  try {
    const res = await sendParse(Math.min(25_000, deadline - Date.now()));
    if (res.ok) {
      return { ok: true, response: res, wokeFromSleep: false };
    }
    if (!TRANSIENT_HTTP_STATUSES.has(res.status)) {
      const detail = (await res.text().catch(() => ""))
        .replace(/\s+/g, " ")
        .slice(0, 240);
      return {
        ok: false,
        kind: "HTTP_ERROR",
        upstreamStatus: res.status,
        detail,
        wokeFromSleep: false,
      };
    }
    firstTransientStatus = res.status;
    console.warn(
      `OCR /ocr/parse got transient HTTP ${res.status}; waking Render worker via GET /health...`
    );
  } catch (err) {
    firstError = err;
    console.warn(
      "OCR /ocr/parse initial attempt failed; waking Render worker via GET /health...",
      err instanceof Error ? err.message : err
    );
  }

  // Attempt 2: Wake sleeping Render container via GET /health, then retry POST
  const remainingForWake = deadline - Date.now() - 12_000; // reserve >=12s for OCR inference
  if (remainingForWake >= 5_000) {
    const wake = await wakeOcrService(baseUrl, { maxWaitMs: remainingForWake });
    if (wake.ready) {
      wokeFromSleep = true;
      // Retry POST /ocr/parse up to 2 times once container reports ready
      for (let retry = 1; retry <= 2; retry++) {
        const leftMs = deadline - Date.now();
        if (leftMs < 4_000) break;
        try {
          const res = await sendParse(leftMs);
          if (res.ok) {
            return { ok: true, response: res, wokeFromSleep };
          }
          if (!TRANSIENT_HTTP_STATUSES.has(res.status) || retry === 2) {
            const detail = (await res.text().catch(() => ""))
              .replace(/\s+/g, " ")
              .slice(0, 240);
            return {
              ok: false,
              kind: "HTTP_ERROR",
              upstreamStatus: res.status,
              detail,
              wokeFromSleep,
            };
          }
          await sleep(2_000);
        } catch (err) {
          if (retry === 2) {
            return {
              ok: false,
              kind: isTimeoutError(err) ? "TIMEOUT" : "UNREACHABLE",
              wokeFromSleep,
            };
          }
          await sleep(2_000);
        }
      }
    } else if (wake.httpStatus) {
      return {
        ok: false,
        kind: "HTTP_ERROR",
        upstreamStatus: wake.httpStatus,
        detail: wake.message,
        wokeFromSleep,
      };
    } else {
      return {
        ok: false,
        kind: wake.status === "WAKING" ? "TIMEOUT" : "UNREACHABLE",
        detail: wake.message,
        wokeFromSleep,
      };
    }
  }

  if (firstTransientStatus) {
    return {
      ok: false,
      kind: "HTTP_ERROR",
      upstreamStatus: firstTransientStatus,
      wokeFromSleep,
    };
  }

  return {
    ok: false,
    kind: isTimeoutError(firstError) ? "TIMEOUT" : "UNREACHABLE",
    wokeFromSleep,
  };
}
