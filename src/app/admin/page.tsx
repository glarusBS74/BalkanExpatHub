import { createClient } from "@/lib/supabase/server";
import StatsPanel, { type Stats } from "@/components/admin/StatsPanel";
import UserTable, { type UserRow } from "@/components/admin/UserTable";
import InviteForm from "@/components/admin/InviteForm";
import InviteList, { type InviteRow } from "@/components/admin/InviteList";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Escape LIKE wildcards so the search term is always matched literally.
  const term = (q ?? "").trim().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`);

  let usersQuery = supabase
    .from("profiles")
    .select("id, email, full_name, role, plan_status, created_at")
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE);
  if (term) usersQuery = usersQuery.ilike("email", `%${term}%`);

  const [statsRes, usersRes, invitesRes, waitlistRes, auditRes] = await Promise.all([
    supabase.rpc("admin_dashboard_stats"),
    usersQuery,
    supabase
      .from("invites")
      .select("id, email, role, granted_plan, source, created_at, expires_at, used_at")
      .order("created_at", { ascending: false })
      .limit(25),
    supabase.from("waitlist").select("email, created_at").is("invited_at", null).order("created_at").limit(25),
    supabase
      .from("admin_audit_log")
      .select("id, action, details, created_at")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const stats = statsRes.data as Stats;
  const users = (usersRes.data ?? []) as UserRow[];
  const invites = (invitesRes.data ?? []) as InviteRow[];
  const waitlist = (waitlistRes.data ?? []) as { email: string; created_at: string }[];
  const audit = (auditRes.data ?? []) as { id: number; action: string; details: unknown; created_at: string }[];

  return (
    <main className="container stack">
      <div className="topbar">
        <h1 style={{ margin: 0 }}>Super Admin</h1>
        <div className="row">
          <a href="/dashboard">My dashboard</a>
          <form method="post" action="/auth/signout">
            <button className="ghost" type="submit">Sign out</button>
          </form>
        </div>
      </div>

      <StatsPanel initial={stats} />

      <section className="stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Users</h2>
          <form method="get" className="row">
            <input type="text" name="q" defaultValue={q ?? ""} placeholder="Search email…" style={{ width: 240 }} aria-label="Search users by email" />
            <button type="submit" className="ghost">Search</button>
          </form>
        </div>
        <div className="card" style={{ padding: 0 }}>
          <UserTable users={users} currentUserId={user?.id ?? ""} />
        </div>
        {users.length === PAGE_SIZE && <p className="muted">Showing the newest {PAGE_SIZE}. Use search to find others.</p>}
      </section>

      <InviteForm />
      <InviteList invites={invites} />

      <section className="stack">
        <h2 style={{ margin: 0 }}>Waitlist ({stats?.waitlist ?? waitlist.length})</h2>
        <div className="card">
          {waitlist.length === 0 ? (
            <span className="muted">Nobody waiting.</span>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {waitlist.map((w) => (
                <li key={w.email}>
                  {w.email} <span className="muted">· {formatDateTime(w.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="muted">
          To let someone in from the waitlist, generate a Beta invite for them above (plan: Beta (free)).
        </p>
      </section>

      <section className="stack">
        <h2 style={{ margin: 0 }}>Audit log</h2>
        <div className="card">
          {audit.length === 0 ? (
            <span className="muted">No admin actions yet.</span>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {audit.map((a) => (
                <li key={a.id}>
                  <code>{a.action}</code> <span className="muted">{JSON.stringify(a.details)} · {formatDateTime(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
