import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";

export const maxDuration = 60;

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ocrUrl = (
    process.env.OCR_SERVICE_URL ?? "http://localhost:8000"
  ).replace(/\/$/, "");

  try {
    const res = await fetch(`${ocrUrl}/health`, {
      signal: AbortSignal.timeout(50_000),
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ ready: false }, { status: 200 });
    }
    const data = await res.json();
    return NextResponse.json({ ready: Boolean(data.ready), model: data.model });
  } catch {
    return NextResponse.json({ ready: false }, { status: 200 });
  }
}
