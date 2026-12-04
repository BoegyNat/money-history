import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "mh_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface SessionPayload {
  sub: string;
  username: string;
  displayName: string;
  ownerCode: "BOGIE" | "KWANG";
  role: "ADMIN" | "MEMBER";
}

function getJwtSecretKey(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ??
    "dev-local-jwt-secret-key-money-history-2026-change-in-production-9f8e7d6c5b4a";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    username: payload.username,
    displayName: payload.displayName,
    ownerCode: payload.ownerCode,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), {
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.username !== "string" ||
      typeof payload.displayName !== "string" ||
      (payload.ownerCode !== "BOGIE" && payload.ownerCode !== "KWANG") ||
      (payload.role !== "ADMIN" && payload.role !== "MEMBER")
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      username: payload.username,
      displayName: payload.displayName,
      ownerCode: payload.ownerCode,
      role: payload.role,
    };
  } catch {
    return null;
  }
}
