import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { originAllowed } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (originAllowed(req)) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  return NextResponse.redirect(new URL("/login", env.siteUrl), 303);
}
