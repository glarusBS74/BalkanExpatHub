-- =============================================================================
-- BalkanExpatHub — initial schema
-- Security model:
--   * RLS is ENABLED on every table in `public`; nothing is readable by `anon`.
--   * Column-level GRANTs are the first wall (users can only ever UPDATE
--     profiles.full_name); RLS policies are the second; a trigger is the third.
--   * Privileged mutations (plan changes, invites, Beta-30 claims) only happen
--     through SECURITY DEFINER functions that re-check the caller's role.
--   * Invite tokens are stored as SHA-256 hashes; the raw token only ever lives
--     in the link that is emailed / shown once to the admin.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.user_role   as enum ('expat', 'accountant', 'firm_admin', 'super_admin');
create type public.plan_status as enum ('beta_free', 'vip_free', 'trial', 'paid_standard', 'paid_pro', 'suspended');
create type public.entity_type as enum ('freelance_art29', 'eood_non_vat');

-- ---------------------------------------------------------------------------
-- app_config: single-row, change via SQL editor / migration only
-- ---------------------------------------------------------------------------
create table public.app_config (
  id                boolean primary key default true check (id),   -- enforces a single row
  beta_cap          integer       not null default 30 check (beta_cap >= 0),
  -- Mandatory VAT registration threshold (Bulgaria, EUR, since 1 Jan 2026).
  vat_threshold_eur numeric(14,2) not null default 51130.00 check (vat_threshold_eur > 0)
);
insert into public.app_config default values;

alter table public.app_config enable row level security;
create policy app_config_read on public.app_config
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null check (email = lower(email)),
  full_name   text check (char_length(full_name) <= 200),
  role        public.user_role   not null default 'expat',
  plan_status public.plan_status not null default 'trial',
  created_at  timestamptz        not null default now()
);
create unique index profiles_email_key on public.profiles (email);
create index profiles_plan_status_idx on public.profiles (plan_status);
create index profiles_created_at_idx  on public.profiles (created_at desc);

alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------------
-- invites
-- ---------------------------------------------------------------------------
create table public.invites (
  id           uuid primary key default gen_random_uuid(),
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  email        text not null check (email = lower(email)),
  role         public.user_role   not null default 'expat'
                 check (role <> 'super_admin'),                 -- super_admin only via SQL
  granted_plan public.plan_status not null default 'beta_free'
                 check (granted_plan <> 'suspended'),
  source       text not null default 'admin' check (source in ('beta30', 'admin')),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  used_at      timestamptz,
  used_by      uuid references auth.users (id) on delete set null
);
create index invites_email_idx   on public.invites (email);
create index invites_pending_idx on public.invites (granted_plan) where used_at is null;

alter table public.invites enable row level security;

-- ---------------------------------------------------------------------------
-- waitlist (Beta 30 overflow)
-- ---------------------------------------------------------------------------
create table public.waitlist (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique check (email = lower(email)),
  created_at timestamptz not null default now(),
  invited_at timestamptz
);
alter table public.waitlist enable row level security;

-- ---------------------------------------------------------------------------
-- admin audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.admin_audit_log (
  id             bigint generated always as identity primary key,
  actor_id       uuid references auth.users (id) on delete set null,
  action         text not null,
  target_user_id uuid,
  details        jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);
alter table public.admin_audit_log enable row level security;

-- ---------------------------------------------------------------------------
-- entities (max 2 per user: Freelance art. 29 + Non-VAT EOOD)
-- ---------------------------------------------------------------------------
create table public.entities (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  entity_type public.entity_type not null,
  name        text not null check (char_length(name) between 1 and 200),
  created_at  timestamptz not null default now(),
  constraint entities_one_per_type unique (owner_id, entity_type)
);
create index entities_owner_idx on public.entities (owner_id);
alter table public.entities enable row level security;

create table public.entity_income (
  id          uuid primary key default gen_random_uuid(),
  entity_id   uuid not null references public.entities (id) on delete cascade,
  occurred_on date not null,
  amount_eur  numeric(14,2) not null check (amount_eur > 0),
  description text check (char_length(description) <= 500),
  created_at  timestamptz not null default now()
);
create index entity_income_entity_date_idx on public.entity_income (entity_id, occurred_on desc);
alter table public.entity_income enable row level security;

-- ===========================================================================
-- Helper functions
-- ===========================================================================
create or replace function public.sofia_today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Sofia')::date $$;

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'super_admin'
      and p.plan_status <> 'suspended'
  );
$$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.plan_status <> 'suspended'
  );
$$;

-- ===========================================================================
-- Triggers
-- ===========================================================================

-- New auth user -> profile. Role/plan come from a matching, unused, unexpired
-- invite; otherwise least privilege (expat / trial).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_email  text := lower(new.email);
  v_invite public.invites%rowtype;
begin
  select * into v_invite
  from public.invites i
  where i.email = v_email and i.used_at is null and i.expires_at > now()
  order by i.created_at desc
  limit 1
  for update;

  if found then
    update public.invites set used_at = now(), used_by = new.id where id = v_invite.id;
    insert into public.profiles (id, email, full_name, role, plan_status)
    values (new.id, v_email, new.raw_user_meta_data ->> 'full_name', v_invite.role, v_invite.granted_plan);
  else
    insert into public.profiles (id, email, full_name, role, plan_status)
    values (new.id, v_email, new.raw_user_meta_data ->> 'full_name', 'expat', 'trial');
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- Defence in depth: even if a future GRANT/policy is too generous, privileged
-- profile columns can only change from service_role or a definer function.
create or replace function public.guard_profile_privileged_columns() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.id, new.email, new.role, new.plan_status, new.created_at)
       is distinct from (old.id, old.email, old.role, old.plan_status, old.created_at)
     and current_user not in ('postgres', 'supabase_admin', 'service_role')
  then
    raise exception 'privileged profile columns are read-only' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.guard_profile_privileged_columns();

-- Max 2 entities per user, race-safe.
create or replace function public.enforce_entity_limit() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('entities:' || new.owner_id::text, 0));
  if (select count(*) from public.entities where owner_id = new.owner_id) >= 2 then
    raise exception 'entity limit reached (max 2 per user)' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger entities_limit
  before insert on public.entities
  for each row execute function public.enforce_entity_limit();

-- ===========================================================================
-- Turnover / VAT-threshold view
--   rolling_12m_turnover   : the rolling 12-month figure (early-warning signal)
--   calendar_year_turnover : the legal test since 1 Jan 2026 (always <= rolling)
--   alert_level is driven by the rolling figure, so it never fires later than
--   the legal threshold would.
-- security_invoker => the caller's RLS applies, users only see their own rows.
-- ===========================================================================
create view public.entity_vat_status with (security_invoker = true) as
with today as (select public.sofia_today() as d),
agg as (
  select
    i.entity_id,
    sum(i.amount_eur) filter (
      where i.occurred_on >  (select d from today) - interval '12 months'
        and i.occurred_on <= (select d from today)
    ) as rolling_12m,
    sum(i.amount_eur) filter (
      where i.occurred_on >= date_trunc('year', (select d from today))::date
        and i.occurred_on <= (select d from today)
    ) as calendar_year,
    sum(i.amount_eur) filter (
      where i.occurred_on >= (date_trunc('year', (select d from today)) - interval '1 year')::date
        and i.occurred_on <  date_trunc('year', (select d from today))::date
    ) as previous_year
  from public.entity_income i
  group by i.entity_id
)
select
  e.id          as entity_id,
  e.owner_id,
  e.entity_type,
  e.name,
  c.vat_threshold_eur                                   as threshold_eur,
  coalesce(a.rolling_12m, 0)::numeric(14,2)             as rolling_12m_turnover,
  coalesce(a.calendar_year, 0)::numeric(14,2)           as calendar_year_turnover,
  coalesce(a.previous_year, 0)::numeric(14,2)           as previous_year_turnover,
  round(coalesce(a.rolling_12m, 0) / c.vat_threshold_eur * 100, 1) as rolling_12m_pct,
  case
    when coalesce(a.rolling_12m, 0) >= c.vat_threshold_eur        then 'exceeded'
    when coalesce(a.rolling_12m, 0) >= c.vat_threshold_eur * 0.90 then 'critical'
    when coalesce(a.rolling_12m, 0) >= c.vat_threshold_eur * 0.80 then 'warning'
    else 'ok'
  end as alert_level
from public.entities e
cross join public.app_config c
left join agg a on a.entity_id = e.id;

-- ===========================================================================
-- RLS policies
-- ===========================================================================

-- profiles --------------------------------------------------------------
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_select_admin on public.profiles
  for select to authenticated using ((select public.is_super_admin()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- no INSERT / DELETE policies: rows are created by the auth trigger only.

-- invites (admin read-only; writes via definer functions) ----------------
create policy invites_select_admin on public.invites
  for select to authenticated using ((select public.is_super_admin()));

-- waitlist ---------------------------------------------------------------
create policy waitlist_select_admin on public.waitlist
  for select to authenticated using ((select public.is_super_admin()));

-- audit log --------------------------------------------------------------
create policy audit_select_admin on public.admin_audit_log
  for select to authenticated using ((select public.is_super_admin()));

-- entities: owner-only, and not while suspended. Super admins deliberately
-- have NO access to users' financial data.
create policy entities_select_own on public.entities
  for select to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()));
create policy entities_insert_own on public.entities
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.is_active_user()));
create policy entities_update_own on public.entities
  for update to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()))
  with check (owner_id = (select auth.uid()));
create policy entities_delete_own on public.entities
  for delete to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()));

create policy income_select_own on public.entity_income
  for select to authenticated
  using ((select public.is_active_user()) and exists (
    select 1 from public.entities e where e.id = entity_id and e.owner_id = (select auth.uid())));
create policy income_insert_own on public.entity_income
  for insert to authenticated
  with check ((select public.is_active_user()) and exists (
    select 1 from public.entities e where e.id = entity_id and e.owner_id = (select auth.uid())));
create policy income_update_own on public.entity_income
  for update to authenticated
  using ((select public.is_active_user()) and exists (
    select 1 from public.entities e where e.id = entity_id and e.owner_id = (select auth.uid())))
  with check (exists (
    select 1 from public.entities e where e.id = entity_id and e.owner_id = (select auth.uid())));
create policy income_delete_own on public.entity_income
  for delete to authenticated
  using ((select public.is_active_user()) and exists (
    select 1 from public.entities e where e.id = entity_id and e.owner_id = (select auth.uid())));

-- ===========================================================================
-- Table privileges (explicit; do not rely on Supabase default grants)
-- ===========================================================================
revoke all on public.app_config, public.profiles, public.invites, public.waitlist,
              public.admin_audit_log, public.entities, public.entity_income,
              public.entity_vat_status
  from anon, authenticated;

grant select on public.app_config     to authenticated;
grant select on public.profiles       to authenticated;
grant update (full_name) on public.profiles to authenticated;   -- the ONLY writable column
grant select on public.invites        to authenticated;          -- policy limits to super_admin
grant select on public.waitlist       to authenticated;
grant select on public.admin_audit_log to authenticated;

grant select, delete on public.entities to authenticated;
grant insert (owner_id, entity_type, name) on public.entities to authenticated;
grant update (name) on public.entities to authenticated;

grant select, delete on public.entity_income to authenticated;
grant insert (entity_id, occurred_on, amount_eur, description) on public.entity_income to authenticated;
grant update (occurred_on, amount_eur, description) on public.entity_income to authenticated;

grant select on public.entity_vat_status to authenticated;

-- ===========================================================================
-- Beta 30 + invite redemption (service_role only — called from server code)
-- ===========================================================================

-- Atomically decide: member already / slot granted / waitlisted.
-- Slots in use = beta_free profiles + unexpired, unredeemed beta_free invites,
-- so a burst of signups can never over-issue past the cap.
create or replace function public.claim_beta_slot(
  p_email text, p_token_hash text, p_expires_at timestamptz
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_cap   integer;
  v_used  integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('beta30', 0));

  if exists (select 1 from public.profiles where email = v_email) then
    return 'already_member';
  end if;

  -- a re-submission replaces any earlier pending Beta invite for this email
  delete from public.invites
  where email = v_email and source = 'beta30' and used_at is null;

  select beta_cap into v_cap from public.app_config;

  select
    (select count(*) from public.profiles where plan_status = 'beta_free')
  + (select count(*) from public.invites
      where granted_plan = 'beta_free' and used_at is null and expires_at > now())
  into v_used;

  if v_used >= v_cap then
    insert into public.waitlist (email) values (v_email) on conflict (email) do nothing;
    return 'waitlisted';
  end if;

  insert into public.invites (token_hash, email, role, granted_plan, source, expires_at)
  values (p_token_hash, v_email, 'expat', 'beta_free', 'beta30', p_expires_at);

  update public.waitlist set invited_at = now() where email = v_email;
  return 'granted';
end;
$$;

-- Redeem an admin-issued invite token.
--   new email      -> {"outcome":"new_user","email":...}  (the auth trigger consumes it)
--   existing user  -> role/plan applied immediately, {"outcome":"upgraded",...}
create or replace function public.redeem_invite(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.invites%rowtype;
  v_profile public.profiles%rowtype;
begin
  select * into v_inv from public.invites
  where token_hash = p_token_hash and used_at is null and expires_at > now()
  for update;
  if not found then
    return jsonb_build_object('outcome', 'invalid');
  end if;

  select * into v_profile from public.profiles where email = v_inv.email for update;
  if not found then
    return jsonb_build_object('outcome', 'new_user', 'email', v_inv.email);
  end if;

  if v_profile.plan_status = 'suspended' or v_profile.role = 'super_admin' then
    return jsonb_build_object('outcome', 'blocked');
  end if;

  update public.profiles set role = v_inv.role, plan_status = v_inv.granted_plan where id = v_profile.id;
  update public.invites  set used_at = now(), used_by = v_profile.id where id = v_inv.id;
  return jsonb_build_object('outcome', 'upgraded', 'email', v_inv.email);
end;
$$;

-- Read-only peek for the /join page (does not consume the token).
create or replace function public.peek_invite(p_token_hash text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('email', i.email, 'role', i.role, 'plan', i.granted_plan)
       from public.invites i
      where i.token_hash = p_token_hash and i.used_at is null and i.expires_at > now()),
    jsonb_build_object('invalid', true));
$$;

-- ===========================================================================
-- Super-admin RPCs (callable by `authenticated`, every one re-checks the role)
-- ===========================================================================
create or replace function public.admin_dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'counts', (
      select jsonb_object_agg(pl::text, coalesce(c.n, 0))
      from unnest(enum_range(null::public.plan_status)) as pl
      left join (select plan_status, count(*) as n from public.profiles group by 1) c
        on c.plan_status = pl),
    'total_users', (select count(*) from public.profiles),
    'beta_cap', (select beta_cap from public.app_config),
    'beta_pending_invites', (select count(*) from public.invites
        where granted_plan = 'beta_free' and used_at is null and expires_at > now()),
    'waitlist', (select count(*) from public.waitlist where invited_at is null)
  );
end;
$$;

create or replace function public.admin_set_plan(p_user_id uuid, p_plan public.plan_status)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old  public.plan_status;
  v_role public.user_role;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'you cannot change your own plan';
  end if;

  select plan_status, role into v_old, v_role from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'user not found';
  end if;
  if v_role = 'super_admin' then
    raise exception 'super_admin accounts can only be changed via SQL';
  end if;

  update public.profiles set plan_status = p_plan where id = p_user_id;
  insert into public.admin_audit_log (actor_id, action, target_user_id, details)
  values ((select auth.uid()), 'set_plan', p_user_id, jsonb_build_object('from', v_old, 'to', p_plan));
end;
$$;

create or replace function public.admin_create_invite(
  p_email text, p_role public.user_role, p_plan public.plan_status,
  p_token_hash text, p_expires_at timestamptz
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id    uuid;
  v_email text := lower(trim(p_email));
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'invalid email';
  end if;
  if p_role = 'super_admin' or p_plan = 'suspended' then
    raise exception 'role/plan not allowed for invites';
  end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '90 days' then
    raise exception 'expiry must be within the next 90 days';
  end if;

  insert into public.invites (token_hash, email, role, granted_plan, source, created_by, expires_at)
  values (p_token_hash, v_email, p_role, p_plan, 'admin', (select auth.uid()), p_expires_at)
  returning id into v_id;

  insert into public.admin_audit_log (actor_id, action, details)
  values ((select auth.uid()), 'create_invite',
          jsonb_build_object('invite_id', v_id, 'email', v_email, 'role', p_role, 'plan', p_plan));
  return v_id;
end;
$$;

create or replace function public.admin_revoke_invite(p_invite_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.invites where id = p_invite_id and used_at is null;
  insert into public.admin_audit_log (actor_id, action, details)
  values ((select auth.uid()), 'revoke_invite', jsonb_build_object('invite_id', p_invite_id));
end;
$$;

-- ===========================================================================
-- Function privileges: Postgres grants EXECUTE to PUBLIC by default — close it.
-- ===========================================================================
revoke all on function
  public.claim_beta_slot(text, text, timestamptz),
  public.redeem_invite(text),
  public.peek_invite(text)
  from public, anon, authenticated;
grant execute on function
  public.claim_beta_slot(text, text, timestamptz),
  public.redeem_invite(text),
  public.peek_invite(text)
  to service_role;

revoke all on function
  public.admin_dashboard_stats(),
  public.admin_set_plan(uuid, public.plan_status),
  public.admin_create_invite(text, public.user_role, public.plan_status, text, timestamptz),
  public.admin_revoke_invite(uuid),
  public.is_super_admin(),
  public.is_active_user()
  from public, anon;
grant execute on function
  public.admin_dashboard_stats(),
  public.admin_set_plan(uuid, public.plan_status),
  public.admin_create_invite(text, public.user_role, public.plan_status, text, timestamptz),
  public.admin_revoke_invite(uuid),
  public.is_super_admin(),
  public.is_active_user()
  to authenticated;

-- Trigger functions must never be callable as RPC.
revoke all on function
  public.handle_new_user(),
  public.handle_user_email_change(),
  public.guard_profile_privileged_columns(),
  public.enforce_entity_limit()
  from public, anon, authenticated;

-- ===========================================================================
-- Bootstrapping the first super admin (run once in the SQL editor, as postgres):
--   update public.profiles set role = 'super_admin', plan_status = 'vip_free'
--   where email = 'you@example.com';
-- ===========================================================================
