import "server-only";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/**
 * CSRF guard for cookie-less public POST endpoints and the confirm form.
 * Browsers always send Origin on cross-site POSTs, so a mismatching Origin is rejected;
 * a missing Origin (curl, server-to-server) is not a CSRF vector and is allowed.
 */
export function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  return env.allowedOrigins.includes(origin);
}
