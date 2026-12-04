import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { dispatchNotification } from "@/lib/notifications";

export async function POST(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await dispatchNotification({
    userId: authUser.id,
    type: "DIGEST",
    title: "ทดสอบการแจ้งเตือน Money History",
    body: `สวัสดีคุณ${authUser.displayName} ระบบแจ้งเตือน PWA Web Push พร้อมทำงานแล้ว`,
    actionUrl: "/notifications",
    forcePush: true,
  });

  return NextResponse.json({ ok: true, ...result });
}
