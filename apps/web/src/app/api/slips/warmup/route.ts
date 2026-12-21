import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { wakeOcrService } from "@/lib/ocr-client";

export const maxDuration = 60;

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ocrUrl = (
    process.env.OCR_SERVICE_URL ?? "http://localhost:8000"
  ).replace(/\/$/, "");

  const result = await wakeOcrService(ocrUrl, { maxWaitMs: 42_000 });
  return NextResponse.json(result, { status: 200 });
}
