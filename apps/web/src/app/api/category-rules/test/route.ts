import { NextResponse } from "next/server";
import { z } from "zod";
import { getRequestUser } from "@/lib/auth";
import { suggestCategorization } from "@/lib/categorize";

const testSchema = z.object({
  note: z.string().default(""),
  receiver: z.string().optional().default(""),
  bank: z.string().optional().default("SCB"),
});

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = testSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  }

  const result = await suggestCategorization({
    note: parsed.data.note,
    receiver: parsed.data.receiver,
    bank: parsed.data.bank,
    fallbackOwner: authUser.ownerCode,
  });

  return NextResponse.json({ result });
}
