import { createClient } from "@/lib/supabase/server";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Polled by the dashboard. Guarded twice: middleware (role check) and the RPC itself,
 * which raises 42501 unless the caller's JWT belongs to an active super_admin.
 */
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_dashboard_stats");
  if (error) return json({ error: "forbidden" }, error.code === "42501" ? 403 : 500);
  return json(data);
}
