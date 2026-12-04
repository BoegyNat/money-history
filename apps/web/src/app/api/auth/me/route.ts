import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db, users } from "@/db";
import { getRequestUser } from "@/lib/auth";

export async function GET(request: Request) {
  const authUser = await getRequestUser(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [currentUserRows, household] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        ownerCode: users.ownerCode,
        role: users.role,
        notificationPrefs: users.notificationPrefs,
      })
      .from(users)
      .where(eq(users.id, authUser.id))
      .limit(1),
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        ownerCode: users.ownerCode,
      })
      .from(users)
      .orderBy(asc(users.username)),
  ]);

  if (currentUserRows.length === 0) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({
    user: currentUserRows[0],
    household,
  });
}
