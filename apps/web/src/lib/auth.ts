import crypto from "crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db, users, apiTokens } from "@/db";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "./session";

export { SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS, signSessionToken, verifySessionToken };
export type { SessionPayload };

export interface AuthenticatedUser {
  id: string;
  username: string;
  displayName: string;
  ownerCode: "BOGIE" | "KWANG";
  role: "ADMIN" | "MEMBER";
  authMethod: "COOKIE" | "API_TOKEN";
}

export function hashApiToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateRawApiToken(): {
  rawToken: string;
  tokenPrefix: string;
  tokenHash: string;
} {
  const randomPart = crypto.randomBytes(24).toString("hex");
  const rawToken = `mh_${randomPart}`;
  const tokenPrefix = `${rawToken.slice(0, 10)}...`;
  const tokenHash = hashApiToken(rawToken);
  return { rawToken, tokenPrefix, tokenHash };
}

export async function getSessionUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) return null;

  return {
    id: payload.sub,
    username: payload.username,
    displayName: payload.displayName,
    ownerCode: payload.ownerCode,
    role: payload.role,
    authMethod: "COOKIE",
  };
}

export async function getRequestUser(
  request?: Request
): Promise<AuthenticatedUser | null> {
  // 1. Check Bearer Personal API Token (Android Companion / iOS Shortcut)
  const authHeader = request?.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const rawToken = authHeader.slice(7).trim();
    if (rawToken.startsWith("mh_")) {
      const tokenHash = hashApiToken(rawToken);
      const rows = await db
        .select({
          tokenId: apiTokens.id,
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          ownerCode: users.ownerCode,
          role: users.role,
        })
        .from(apiTokens)
        .innerJoin(users, eq(apiTokens.userId, users.id))
        .where(eq(apiTokens.tokenHash, tokenHash))
        .limit(1);

      if (rows.length > 0) {
        const match = rows[0];
        // Update lastUsedAt without blocking the request
        void db
          .update(apiTokens)
          .set({ lastUsedAt: new Date() })
          .where(eq(apiTokens.id, match.tokenId))
          .catch(() => {});

        return {
          id: match.id,
          username: match.username,
          displayName: match.displayName,
          ownerCode: match.ownerCode,
          role: match.role,
          authMethod: "API_TOKEN",
        };
      }
      return null;
    }
  }

  // 2. Fallback to HTTP-only Session Cookie
  return getSessionUser();
}
