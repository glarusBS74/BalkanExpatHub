import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · BalkanExpatHub", robots: { index: false, follow: false } };

// Second line of defence behind the middleware: never render admin UI for a non-super-admin.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: profile } = await supabase.from("profiles").select("role, plan_status").eq("id", user.id).maybeSingle();
  if (profile?.role !== "super_admin" || profile.plan_status === "suspended") notFound();

  return <>{children}</>;
}
