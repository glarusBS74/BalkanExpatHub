import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** 256-bit URL-safe token. Only the SHA-256 hash is ever stored in the database. */
export function generateToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url"); // 43 chars
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
