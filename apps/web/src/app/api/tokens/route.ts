import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { z } from "zod";
import { db, apiTokens } from "@/db";
import { generateRawApiToken, getRequestUser } from "@/lib/auth";

const createTokenSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "กรุณาตั้งชื่อ Token เช่น Android โบกี้ หรือ iOS Shortcut กวาง")
    .max(60),
});

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tokens = await db
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      tokenPrefix: apiTokens.tokenPrefix,
      lastUsedAt: apiTokens.lastUsedAt,
      createdAt: apiTokens.createdAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, authUser.id))
    .orderBy(desc(apiTokens.createdAt));

  return NextResponse.json({ tokens });
}

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createTokenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const { rawToken, tokenPrefix, tokenHash } = generateRawApiToken();

    const [created] = await db
      .insert(apiTokens)
      .values({
        userId: authUser.id,
        name: parsed.data.name,
        tokenPrefix,
        tokenHash,
      })
      .returning({
        id: apiTokens.id,
        name: apiTokens.name,
        tokenPrefix: apiTokens.tokenPrefix,
        createdAt: apiTokens.createdAt,
      });

    const origin =
      request.headers.get("origin") ??
      `${request.headers.get("x-forwarded-proto") ?? "http"}://${request.headers.get("host") ?? "localhost:3000"}`;

    const pairingPayload = JSON.stringify({
      app: "money-history",
      apiUrl: origin,
      token: rawToken,
      owner: authUser.ownerCode,
      displayName: authUser.displayName,
    });

    const qrDataUrl = await QRCode.toDataURL(pairingPayload, {
      width: 240,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    });

    return NextResponse.json(
      {
        token: created,
        rawToken,
        qrDataUrl,
        apiUrl: origin,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create token error:", error);
    return NextResponse.json(
      { error: "ไม่สามารถสร้าง API Token ได้" },
      { status: 500 }
    );
  }
}
