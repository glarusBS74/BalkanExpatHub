import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PLAN_LABELS, isPlanStatus, type PlanStatus } from "@/lib/plans";

export const dynamic = "force-dynamic";

type VatRow = {
  entity_id: string;
  entity_type: "freelance_art29" | "eood_non_vat";
  name: string;
  threshold_eur: number;
  rolling_12m_turnover: number;
  calendar_year_turnover: number;
  rolling_12m_pct: number;
  alert_level: "ok" | "warning" | "critical" | "exceeded";
};

const TYPE_LABEL = { freelance_art29: "Freelance (art. 29)", eood_non_vat: "Non-VAT EOOD" } as const;
const ALERT_TEXT = {
  ok: null,
  warning: "You've passed 80% of the VAT registration threshold.",
  critical: "You're above 90% of the VAT registration threshold — plan your registration now.",
  exceeded: "Threshold exceeded: VAT registration is likely mandatory. Talk to your accountant.",
} as const;

const eur = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

export default async function Dashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: rows }] = await Promise.all([
    supabase.from("profiles").select("email, full_name, role, plan_status").eq("id", user.id).single(),
    supabase.from("entity_vat_status").select("*").order("entity_type"),
  ]);
  const entities = (rows ?? []) as VatRow[];

  return (
    <main className="container stack">
      <div className="topbar">
        <h1>Your dashboard</h1>
        <div className="row">
          {profile?.role === "super_admin" && <a href="/admin">Admin</a>}
          <form method="post" action="/auth/signout">
            <button className="ghost" type="submit">Sign out</button>
          </form>
        </div>
      </div>

      <div className="card">
        <strong>{profile?.full_name ?? profile?.email}</strong>{" "}
        <span className="badge">{profile && isPlanStatus(profile.plan_status) ? PLAN_LABELS[profile.plan_status as PlanStatus] : ""}</span>
      </div>

      <h2>VAT threshold monitor</h2>
      {entities.length === 0 ? (
        <p className="muted">Add your Freelance (art. 29) or Non-VAT EOOD profile to start tracking turnover.</p>
      ) : (
        <div className="stack">
          {entities.map((e) => (
            <div key={e.entity_id} className="card stack">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong>{e.name}</strong>
                <span className="badge">{TYPE_LABEL[e.entity_type]}</span>
              </div>
              <div className={`meter ${e.alert_level}`} aria-label="Rolling 12-month turnover vs threshold">
                <span style={{ width: `${Math.min(100, Number(e.rolling_12m_pct))}%` }} />
              </div>
              <div className="muted">
                Rolling 12 months: <strong>{eur(Number(e.rolling_12m_turnover))}</strong> of {eur(Number(e.threshold_eur))} (
                {Number(e.rolling_12m_pct)}%) · Calendar year to date: {eur(Number(e.calendar_year_turnover))}
              </div>
              {ALERT_TEXT[e.alert_level] && <div className={`msg ${e.alert_level === "warning" ? "info" : "err"}`}>{ALERT_TEXT[e.alert_level]}</div>}
            </div>
          ))}
          <p className="muted">
            Since 1 Jan 2026 the legal test is turnover per calendar year; the rolling 12-month figure is an early warning
            and is never lower than it.
          </p>
        </div>
      )}
    </main>
  );
}
