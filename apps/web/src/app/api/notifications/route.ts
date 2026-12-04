import { NextResponse } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";
import { db, notifications } from "@/db";
import { getRequestUser } from "@/lib/auth";

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [items, unreadRows] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, authUser.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50),
    db
      .select({ total: count() })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, authUser.id),
          eq(notifications.isRead, false)
        )
      ),
  ]);

  return NextResponse.json({
    notifications: items,
    unreadCount: unreadRows[0]?.total ?? 0,
  });
}
