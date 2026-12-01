// Shared (server + client) constants. Keep in sync with the enums in the SQL migration.

export const PLAN_STATUSES = [
  "beta_free",
  "vip_free",
  "trial",
  "paid_standard",
  "paid_pro",
  "suspended",
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const PLAN_LABELS: Record<PlanStatus, string> = {
  beta_free: "Beta (free)",
  vip_free: "VIP (free)",
  trial: "Trial",
  paid_standard: "Standard",
  paid_pro: "Pro",
  suspended: "Suspended",
};

export const ROLES = ["expat", "accountant", "firm_admin", "super_admin"] as const;
export type Role = (typeof ROLES)[number];

/** Roles/plans that an invite may grant (super_admin and suspended are excluded in SQL too). */
export const INVITE_ROLES = ["expat", "accountant", "firm_admin"] as const;
export const INVITE_PLANS = ["beta_free", "vip_free", "trial", "paid_standard", "paid_pro"] as const;

export function isPlanStatus(v: unknown): v is PlanStatus {
  return typeof v === "string" && (PLAN_STATUSES as readonly string[]).includes(v);
}
