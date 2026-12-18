import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";

export const maxDuration = 60;

export type OcrHealthStatus = "READY" | "WAKING" | "DOWN" | "UNREACHABLE";

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ocrUrl = (
    process.env.OCR_SERVICE_URL ?? "http://localhost:8000"
  ).replace(/\/$/, "");

  const startedAt = Date.now();
  try {
    const res = await fetch(`${ocrUrl}/health`, {
      signal: AbortSignal.timeout(50_000),
      cache: "no-store",
    });
    const latencyMs = Date.now() - startedAt;

    if (res.status === 502 || res.status === 503 || res.status === 504) {
      return NextResponse.json(
        {
          status: "DOWN" satisfies OcrHealthStatus,
          ready: false,
          httpStatus: res.status,
          latencyMs,
          message: `เซิร์ฟเวอร์ OCR (Render) ขัดข้องหรือปลุกไม่ขึ้นชั่วคราว (HTTP ${res.status})`,
        },
        { status: 200 }
      );
    }

    if (!res.ok) {
      return NextResponse.json(
        {
          status: "DOWN" satisfies OcrHealthStatus,
          ready: false,
          httpStatus: res.status,
          latencyMs,
          message: `เซิร์ฟเวอร์ OCR ตอบกลับผิดปกติ (HTTP ${res.status})`,
        },
        { status: 200 }
      );
    }

    const data = await res.json().catch(() => null);
    const ready = Boolean(data?.ready);

    if (!ready) {
      return NextResponse.json(
        {
          status: "WAKING" satisfies OcrHealthStatus,
          ready: false,
          model: data?.model,
          httpStatus: res.status,
          latencyMs,
          message: "เซิร์ฟเวอร์ OCR กำลังโหลดโมเดล OpenThai 2.2 กรุณารอสักครู่",
        },
        { status: 200 }
      );
    }

    return NextResponse.json({
      status: "READY" satisfies OcrHealthStatus,
      ready: true,
      model: data?.model ?? "OpenThai2.2-OCR-Text",
      httpStatus: res.status,
      latencyMs,
      message: "ระบบ OpenThai 2.2 OCR พร้อมใช้งาน",
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");

    return NextResponse.json(
      {
        status: (isTimeout ? "WAKING" : "UNREACHABLE") satisfies OcrHealthStatus,
        ready: false,
        latencyMs,
        message: isTimeout
          ? "เซิร์ฟเวอร์ OCR ใช้เวลาปลุกเครื่องนานกว่าปกติ (Timeout) กรุณาลองเช็กอีกครั้ง"
          : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ OCR ได้ในขณะนี้",
      },
      { status: 200 }
    );
  }
}
