import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Service-role client: BYPASSES RLS. Server-only (the `server-only` import makes the
 * build fail if this ever gets pulled into a client bundle). Use for the Beta-30 flow,
 * invite redemption and generating auth links — never to answer a user-supplied query.
 */
export function createAdminClient() {
  return createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
