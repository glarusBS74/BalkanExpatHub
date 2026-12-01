-- =============================================================================
-- BalkanExpatHub — ЕТАП 1: основна схема
--   profiles, organizations, organization_members, entries_and_documents,
--   invite_links (+ invite_link_redemptions), subscriptions_addons, audit_logs,
--   updated_at тригери, RLS, помощни функции и convert_guest_to_member().
--
-- Гостите са Supabase anonymous users (auth.users.is_anonymous = true).
-- Ролята "anon" (неудостоверен) няма достъп до нито една таблица.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- 1. ENUM типове
-- -----------------------------------------------------------------------------
create type public.app_role            as enum ('guest', 'expat_owner', 'accountant', 'admin');
-- Редът има значение: owner < accountant < viewer (least() връща по-силната роля).
create type public.org_member_role     as enum ('owner', 'accountant', 'viewer');
create type public.entry_type          as enum ('income', 'expense', 'document');
create type public.entry_status        as enum ('ai_draft', 'confirmed', 'rejected');
create type public.currency_code       as enum ('BGN', 'EUR');
create type public.addon_kind          as enum ('plan', 'ai_pack', 'extra_organization', 'extra_client');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled', 'expired');

-- -----------------------------------------------------------------------------
-- 2. Общ тригер за updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Таблици
-- -----------------------------------------------------------------------------

-- 3.1 profiles --------------------------------------------------------------
create table public.profiles (
  id                      uuid primary key references auth.users (id) on delete cascade,
  email                   text,
  full_name               text check (full_name is null or length(full_name) <= 200),
  locale                  text not null default 'bg' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  role                    public.app_role not null default 'guest',
  is_guest                boolean not null default true,
  trial_started_at        timestamptz,
  trial_expires_at        timestamptz,
  ai_guest_used_count     integer not null default 0,
  ai_guest_limit          integer not null default 3,
  converted_at            timestamptz,
  converted_from_guest_id uuid references public.profiles (id) on delete set null,
  converted_to_user_id    uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint profiles_guest_role_chk   check ((role = 'guest') = is_guest),
  constraint profiles_ai_guest_chk     check (ai_guest_limit >= 0
                                              and ai_guest_used_count between 0 and ai_guest_limit),
  constraint profiles_trial_chk        check (trial_expires_at is null or trial_started_at is null
                                              or trial_expires_at >= trial_started_at),
  constraint profiles_not_self_convert check (converted_to_user_id is distinct from id
                                              and converted_from_guest_id is distinct from id)
);

comment on column public.profiles.ai_guest_used_count is
  'Брой използвани AI заявки като гост (лимит ai_guest_limit, по подразбиране 3). Увеличава се само чрез consume_guest_ai_credit().';

-- 3.2 organizations ---------------------------------------------------------
create table public.organizations (
  id                   uuid primary key default gen_random_uuid(),
  owner_id             uuid not null references public.profiles (id) on delete restrict,
  name                 text not null check (length(btrim(name)) between 1 and 200),
  legal_form           text,                     -- ЕООД, ООД, ЕТ, свободна професия...
  eik                  text check (eik is null or eik ~ '^[0-9]{9}([0-9]{4})?$'),
  country_code         char(2) not null default 'BG',
  is_vat_registered    boolean not null default false,
  vat_registered_at    date,
  vat_threshold_bgn    numeric(14,2) not null default 100000 check (vat_threshold_bgn > 0),
  vat_threshold_eur    numeric(14,2) not null default 51130  check (vat_threshold_eur > 0),
  base_currency        public.currency_code not null default 'EUR',
  eur_bgn_rate         numeric(10,5) not null default 1.95583 check (eur_bgn_rate > 0),
  track_calendar_year  boolean not null default true,   -- оборот за текущата календарна година
  track_rolling_12m    boolean not null default true,   -- оборот за последните 12 месеца
  threshold_alert_pct  smallint not null default 80 check (threshold_alert_pct between 1 and 100),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint organizations_vat_reg_chk check (is_vat_registered or vat_registered_at is null)
);

-- 3.3 organization_members --------------------------------------------------
create table public.organization_members (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  role            public.org_member_role not null default 'viewer',
  invited_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint organization_members_unique unique (organization_id, user_id)
);

-- 3.4 entries_and_documents -------------------------------------------------
create table public.entries_and_documents (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  created_by           uuid references public.profiles (id) on delete set null,
  entry_type           public.entry_type not null default 'income',
  status               public.entry_status not null default 'ai_draft',
  document_number      text,
  counterparty_name    text,
  counterparty_eik     text,
  counterparty_country char(2),
  description          text,
  original_currency    text not null default 'EUR' check (original_currency ~ '^[A-Z]{3}$'),
  amount_original      numeric(14,2),
  amount_bgn           numeric(14,2),
  amount_eur           numeric(14,2),
  fx_rate_to_eur       numeric(14,6) check (fx_rate_to_eur is null or fx_rate_to_eur > 0),
  tax_event_date       date,                    -- дата на данъчно събитие
  issue_date           date,                    -- дата на издаване
  file_path            text,                    -- път в Supabase Storage
  ai_metadata          jsonb not null default '{}'::jsonb,
  ai_confidence        numeric(4,3) check (ai_confidence is null or ai_confidence between 0 and 1),
  ai_model             text,
  confirmed_by         uuid references public.profiles (id) on delete set null,
  confirmed_at         timestamptz,
  rejected_by          uuid references public.profiles (id) on delete set null,
  rejected_at          timestamptz,
  rejection_reason     text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint entries_ai_metadata_obj_chk check (jsonb_typeof(ai_metadata) = 'object'),
  constraint entries_confirmed_chk check (
    status <> 'confirmed'
    or (amount_bgn is not null and amount_eur is not null and confirmed_at is not null
        and (entry_type <> 'income' or tax_event_date is not null))
  ),
  constraint entries_rejected_chk check (status <> 'rejected' or rejected_at is not null)
);

-- 3.5 invite_links + redemptions --------------------------------------------
create table public.invite_links (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade, -- null = покана към платформата
  created_by      uuid references public.profiles (id) on delete set null,
  token_hash      text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),  -- sha256(hex) на токена
  member_role     public.org_member_role not null default 'viewer' check (member_role <> 'owner'),
  app_role        public.app_role not null default 'expat_owner'
                    check (app_role in ('expat_owner', 'accountant')),
  email           text,                         -- ако е зададен, само този имейл може да ползва линка
  max_uses        integer not null default 1 check (max_uses > 0),
  used_count      integer not null default 0,
  expires_at      timestamptz not null default now() + interval '7 days',
  revoked_at      timestamptz,
  last_used_at    timestamptz,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint invite_links_uses_chk check (used_count between 0 and max_uses)
);

create table public.invite_link_redemptions (
  id             uuid primary key default gen_random_uuid(),
  invite_link_id uuid not null references public.invite_links (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  redeemed_at    timestamptz not null default now(),
  constraint invite_link_redemptions_unique unique (invite_link_id, user_id)
);

-- 3.6 subscriptions_addons --------------------------------------------------
create table public.subscriptions_addons (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid references public.organizations (id) on delete cascade,
  user_id                  uuid references public.profiles (id) on delete cascade,
  kind                     public.addon_kind not null,
  code                     text not null,          -- напр. 'starter', 'pro', 'ai_pack_100', 'extra_org'
  quantity                 integer not null default 1 check (quantity > 0),
  status                   public.subscription_status not null default 'active',
  ai_credits_total         integer check (ai_credits_total is null or ai_credits_total >= 0),
  ai_credits_used          integer not null default 0 check (ai_credits_used >= 0),
  current_period_start     timestamptz not null default now(),
  current_period_end       timestamptz,
  canceled_at              timestamptz,
  provider                 text,                   -- напр. 'stripe'
  provider_customer_id     text,
  provider_subscription_id text,
  metadata                 jsonb not null default '{}'::jsonb,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint subscriptions_owner_chk   check (organization_id is not null or user_id is not null),
  constraint subscriptions_period_chk  check (current_period_end is null or current_period_end > current_period_start),
  constraint subscriptions_credits_chk check (ai_credits_total is null or ai_credits_used <= ai_credits_total)
);

-- 3.7 audit_logs ------------------------------------------------------------
-- Без FK към organizations/profiles: логът трябва да оцелее изтриване на
-- организацията/потребителя и да може да се пише по време на каскадни триения.
create table public.audit_logs (
  id              bigint generated always as identity primary key,
  organization_id uuid,
  actor_id        uuid,
  action          text not null,                 -- напр. 'entries_and_documents.update', 'guest.converted'
  entity_type     text,
  entity_id       uuid,
  diff            jsonb,                         -- {"поле": {"old": ..., "new": ...}} / {"new": {...}} / {"old": {...}}
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 4. Индекси
-- -----------------------------------------------------------------------------
create index profiles_role_idx                 on public.profiles (role);
create index profiles_guest_trial_idx          on public.profiles (trial_expires_at) where is_guest;

create index organizations_owner_idx           on public.organizations (owner_id);
create index organizations_eik_idx             on public.organizations (eik) where eik is not null;

create index organization_members_user_idx     on public.organization_members (user_id);
create index organization_members_invited_idx  on public.organization_members (invited_by);

create index entries_org_created_idx           on public.entries_and_documents (organization_id, created_at desc);
create index entries_org_status_idx            on public.entries_and_documents (organization_id, status);
create index entries_created_by_idx            on public.entries_and_documents (created_by);
create index entries_confirmed_by_idx          on public.entries_and_documents (confirmed_by);
create index entries_rejected_by_idx           on public.entries_and_documents (rejected_by);
-- За изчисляване на ДДС прага (календарна година / последни 12 месеца)
create index entries_vat_turnover_idx          on public.entries_and_documents (organization_id, tax_event_date)
  include (amount_eur, amount_bgn)
  where entry_type = 'income' and status = 'confirmed';

create index invite_links_org_idx              on public.invite_links (organization_id);
create index invite_links_created_by_idx       on public.invite_links (created_by);
create index invite_link_redemptions_user_idx  on public.invite_link_redemptions (user_id);

create index subscriptions_org_idx             on public.subscriptions_addons (organization_id);
create index subscriptions_user_idx            on public.subscriptions_addons (user_id);
create unique index subscriptions_provider_uidx on public.subscriptions_addons (provider, provider_subscription_id)
  where provider_subscription_id is not null;

create index audit_logs_org_created_idx        on public.audit_logs (organization_id, created_at desc);
create index audit_logs_actor_created_idx      on public.audit_logs (actor_id, created_at desc);
create index audit_logs_entity_idx             on public.audit_logs (entity_type, entity_id);

-- -----------------------------------------------------------------------------
-- 5. Помощни функции за RLS (security definer → без рекурсия в политиките)
-- -----------------------------------------------------------------------------
create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

create or replace function public.has_org_role(
  p_org   uuid,
  p_roles public.org_member_role[] default null
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and (p_roles is null or m.role = any (p_roles))
  );
$$;

-- Активен акаунт = не е конвертиран гост и (ако е гост) пробният период не е изтекъл.
create or replace function public.is_active_account()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.converted_to_user_id is null
      and (not p.is_guest or p.trial_expires_at is null or p.trial_expires_at > now())
  );
$$;

create or replace function public.can_write_org(p_org uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_active_account()
     and public.has_org_role(p_org, array['owner', 'accountant']::public.org_member_role[]);
$$;

create or replace function public.can_manage_org(p_org uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_active_account()
     and public.has_org_role(p_org, array['owner']::public.org_member_role[]);
$$;

create or replace function public.shares_org_with(p_user uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members me
    join public.organization_members other on other.organization_id = me.organization_id
    where me.user_id = (select auth.uid()) and other.user_id = p_user
  );
$$;

-- -----------------------------------------------------------------------------
-- 6. Тригери
-- -----------------------------------------------------------------------------

-- 6.1 updated_at
create trigger profiles_set_updated_at              before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger organizations_set_updated_at         before update on public.organizations
  for each row execute function public.set_updated_at();
create trigger organization_members_set_updated_at  before update on public.organization_members
  for each row execute function public.set_updated_at();
create trigger entries_set_updated_at               before update on public.entries_and_documents
  for each row execute function public.set_updated_at();
create trigger invite_links_set_updated_at          before update on public.invite_links
  for each row execute function public.set_updated_at();
create trigger subscriptions_set_updated_at         before update on public.subscriptions_addons
  for each row execute function public.set_updated_at();

-- 6.2 Пробен период за гост: +14 дни по подразбиране
create or replace function public.profiles_set_trial_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_guest then
    new.trial_started_at := coalesce(new.trial_started_at, now());
    new.trial_expires_at := coalesce(new.trial_expires_at, new.trial_started_at + interval '14 days');
  end if;
  return new;
end;
$$;

create trigger profiles_trial_defaults before insert on public.profiles
  for each row execute function public.profiles_set_trial_defaults();

-- 6.3 Профил при регистрация (вкл. anonymous sign-in = гост)
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_guest boolean := coalesce(new.is_anonymous, false);
  v_role  public.app_role;
begin
  if v_guest then
    v_role := 'guest';
  elsif new.raw_user_meta_data ->> 'signup_role' = 'accountant' then
    v_role := 'accountant';            -- никога admin от клиентски metadata
  else
    v_role := 'expat_owner';
  end if;

  insert into public.profiles (id, email, full_name, role, is_guest)
  values (new.id, new.email, nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), v_role, v_guest)
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 6.4 Anonymous → постоянен акаунт със СЪЩОТО id (supabase.auth.updateUser / linkIdentity)
create or replace function public.handle_auth_user_updated()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if coalesce(old.is_anonymous, false) and not coalesce(new.is_anonymous, false) then
    update public.profiles
       set is_guest     = false,
           role         = case when role = 'guest' then 'expat_owner'::public.app_role else role end,
           email        = new.email,
           converted_at = coalesce(converted_at, now())
     where id = new.id;
  elsif new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_updated after update of email, is_anonymous on auth.users
  for each row execute function public.handle_auth_user_updated();

-- 6.5 Собственикът винаги е член с роля owner
create or replace function public.organizations_ensure_owner_member()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.organization_members (organization_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (organization_id, user_id) do update set role = 'owner';
  return new;
end;
$$;

create trigger organizations_owner_member after insert or update of owner_id on public.organizations
  for each row execute function public.organizations_ensure_owner_member();

-- 6.6 Собственикът не може да бъде премахнат/понижен през organization_members
create or replace function public.protect_org_owner_membership()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.organizations o
             where o.id = old.organization_id and o.owner_id = old.user_id)
     and (tg_op = 'DELETE'
          or new.role <> 'owner'
          or new.user_id <> old.user_id
          or new.organization_id <> old.organization_id) then
    raise exception 'The organization owner cannot be removed or demoted'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger organization_members_protect_owner before update or delete on public.organization_members
  for each row execute function public.protect_org_owner_membership();

-- 6.7 Записи: автор, суми BGN/EUR, потвърждение/отхвърляне
create or replace function public.entries_before_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rate numeric;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
  elsif new.organization_id <> old.organization_id then
    raise exception 'organization_id cannot be changed' using errcode = '42501';
  end if;

  -- Попълване на липсващата сума по курса на организацията (по подразбиране 1.95583)
  if new.amount_eur is null or new.amount_bgn is null then
    select o.eur_bgn_rate into v_rate from public.organizations o where o.id = new.organization_id;
    if new.amount_eur is null and new.amount_bgn is not null then
      new.amount_eur := round(new.amount_bgn / v_rate, 2);
    elsif new.amount_bgn is null and new.amount_eur is not null then
      new.amount_bgn := round(new.amount_eur * v_rate, 2);
    end if;
  end if;

  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'confirmed' then
      new.confirmed_at := now();
      new.confirmed_by := coalesce((select auth.uid()), new.confirmed_by);
      new.rejected_at := null; new.rejected_by := null; new.rejection_reason := null;
    elsif new.status = 'rejected' then
      new.rejected_at := now();
      new.rejected_by := coalesce((select auth.uid()), new.rejected_by);
      new.confirmed_at := null; new.confirmed_by := null;
    else
      new.confirmed_at := null; new.confirmed_by := null;
      new.rejected_at := null; new.rejected_by := null;
    end if;
  end if;

  return new;
end;
$$;

create trigger entries_before_write before insert or update on public.entries_and_documents
  for each row execute function public.entries_before_write();

-- 6.8 Audit log (append-only)
create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old  jsonb;
  v_new  jsonb;
  v_row  jsonb;
  v_diff jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old) - 'token_hash'; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new) - 'token_hash'; end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('old', v_old -> n.key, 'new', n.value))
      into v_diff
      from jsonb_each(v_new) n
     where n.key <> 'updated_at'
       and (v_old -> n.key) is distinct from n.value;
    if v_diff is null then
      return null;                       -- няма реална промяна
    end if;
  elsif tg_op = 'INSERT' then
    v_diff := jsonb_build_object('new', v_new);
  else
    v_diff := jsonb_build_object('old', v_old);
  end if;

  v_row := coalesce(v_new, v_old);

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, diff)
  values (
    (case when tg_table_name = 'organizations' then v_row ->> 'id'
          else v_row ->> 'organization_id' end)::uuid,
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    (v_row ->> 'id')::uuid,
    v_diff
  );
  return null;
end;
$$;

create trigger organizations_audit        after insert or update or delete on public.organizations
  for each row execute function public.audit_row_change();
create trigger organization_members_audit after insert or update or delete on public.organization_members
  for each row execute function public.audit_row_change();
create trigger entries_audit              after insert or update or delete on public.entries_and_documents
  for each row execute function public.audit_row_change();
create trigger invite_links_audit         after insert or update or delete on public.invite_links
  for each row execute function public.audit_row_change();
create trigger subscriptions_audit        after insert or update or delete on public.subscriptions_addons
  for each row execute function public.audit_row_change();

create or replace function public.audit_logs_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

create trigger audit_logs_no_update before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();

-- -----------------------------------------------------------------------------
-- 7. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles                enable row level security;
alter table public.organizations           enable row level security;
alter table public.organization_members    enable row level security;
alter table public.entries_and_documents   enable row level security;
alter table public.invite_links            enable row level security;
alter table public.invite_link_redemptions enable row level security;
alter table public.subscriptions_addons    enable row level security;
alter table public.audit_logs              enable row level security;

-- Неудостоверени (anon) нямат достъп до нищо. Гостите са "authenticated".
revoke all on public.profiles, public.organizations, public.organization_members,
              public.entries_and_documents, public.invite_links, public.invite_link_redemptions,
              public.subscriptions_addons, public.audit_logs
  from anon;

-- profiles: потребителят редактира само безопасни колони
revoke insert, update, delete on public.profiles from authenticated;
grant  update (full_name, locale) on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_org_with(id) or public.is_platform_admin());

create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- organizations
create policy organizations_select on public.organizations for select to authenticated
  using (owner_id = (select auth.uid()) or public.has_org_role(id) or public.is_platform_admin());

create policy organizations_insert on public.organizations for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_active_account());

-- Собственикът редактира настройките, но не може да прехвърли собствеността с UPDATE.
create policy organizations_update_owner on public.organizations for update to authenticated
  using (public.can_manage_org(id))
  with check (owner_id = (select auth.uid()));

create policy organizations_update_admin on public.organizations for update to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy organizations_delete on public.organizations for delete to authenticated
  using (owner_id = (select auth.uid()) and public.is_active_account());

-- organization_members
create policy members_select on public.organization_members for select to authenticated
  using (public.has_org_role(organization_id) or public.is_platform_admin());

create policy members_insert on public.organization_members for insert to authenticated
  with check (public.can_manage_org(organization_id) and role <> 'owner');

create policy members_update on public.organization_members for update to authenticated
  using (public.can_manage_org(organization_id))
  with check (public.can_manage_org(organization_id) and role <> 'owner');

create policy members_delete on public.organization_members for delete to authenticated
  using (public.can_manage_org(organization_id) or user_id = (select auth.uid()));

-- entries_and_documents: owner/accountant пишат, viewer само чете
create policy entries_select on public.entries_and_documents for select to authenticated
  using (public.has_org_role(organization_id) or public.is_platform_admin());

create policy entries_insert on public.entries_and_documents for insert to authenticated
  with check (public.can_write_org(organization_id));

create policy entries_update on public.entries_and_documents for update to authenticated
  using (public.can_write_org(organization_id))
  with check (public.can_write_org(organization_id));

create policy entries_delete on public.entries_and_documents for delete to authenticated
  using (public.can_write_org(organization_id) and status <> 'confirmed');

-- invite_links: само собственикът на организацията; платформени покани — само admin
create policy invites_select on public.invite_links for select to authenticated
  using ((organization_id is not null and public.can_manage_org(organization_id))
         or public.is_platform_admin());

create policy invites_insert on public.invite_links for insert to authenticated
  with check (created_by = (select auth.uid())
              and used_count = 0
              and ((organization_id is not null and public.can_manage_org(organization_id))
                   or public.is_platform_admin()));

create policy invites_update on public.invite_links for update to authenticated
  using ((organization_id is not null and public.can_manage_org(organization_id))
         or public.is_platform_admin())
  with check ((organization_id is not null and public.can_manage_org(organization_id))
              or public.is_platform_admin());

create policy invites_delete on public.invite_links for delete to authenticated
  using ((organization_id is not null and public.can_manage_org(organization_id))
         or public.is_platform_admin());

-- invite_link_redemptions: само четене (пише redeem_invite_link)
revoke insert, update, delete on public.invite_link_redemptions from authenticated;

create policy redemptions_select on public.invite_link_redemptions for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_platform_admin()
    or exists (select 1 from public.invite_links il
               where il.id = invite_link_id
                 and il.organization_id is not null
                 and public.can_manage_org(il.organization_id))
  );

-- subscriptions_addons: само четене; пише бекендът (service_role, напр. billing webhook)
revoke insert, update, delete on public.subscriptions_addons from authenticated;

create policy subscriptions_select on public.subscriptions_addons for select to authenticated
  using (
    user_id = (select auth.uid())
    or (organization_id is not null and public.has_org_role(organization_id, array['owner']::public.org_member_role[]))
    or public.is_platform_admin()
  );

-- audit_logs: само четене; пишат само тригерите/функциите
revoke insert, update, delete on public.audit_logs from authenticated;

create policy audit_select on public.audit_logs for select to authenticated
  using (
    actor_id = (select auth.uid())
    or (organization_id is not null
        and public.has_org_role(organization_id, array['owner', 'accountant']::public.org_member_role[]))
    or public.is_platform_admin()
  );

-- -----------------------------------------------------------------------------
-- 8. RPC функции
-- -----------------------------------------------------------------------------

-- 8.1 AI заявка за гост (лимит 3). Връща оставащите заявки.
create or replace function public.consume_guest_ai_credit()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_remaining integer;
begin
  update public.profiles p
     set ai_guest_used_count = p.ai_guest_used_count + 1
   where p.id = (select auth.uid())
     and p.is_guest
     and p.converted_to_user_id is null
     and p.ai_guest_used_count < p.ai_guest_limit
     and (p.trial_expires_at is null or p.trial_expires_at > now())
  returning p.ai_guest_limit - p.ai_guest_used_count into v_remaining;

  if not found then
    raise exception 'guest_ai_limit_reached' using errcode = 'P0001',
      hint = 'Лимитът за AI заявки като гост е изчерпан, пробният период е изтекъл или акаунтът не е гост.';
  end if;
  return v_remaining;
end;
$$;

-- 8.2 Статус спрямо ДДС прага (календарна година + последни 12 месеца).
--     security invoker → важат RLS правилата на извикващия.
create or replace function public.get_vat_threshold_status(
  p_org   uuid,
  p_as_of date default current_date
)
returns table (
  organization_id         uuid,
  as_of                   date,
  is_vat_registered       boolean,
  threshold_eur           numeric,
  threshold_bgn           numeric,
  calendar_year_total_eur numeric,
  calendar_year_total_bgn numeric,
  calendar_year_pct       numeric,
  rolling_12m_total_eur   numeric,
  rolling_12m_total_bgn   numeric,
  rolling_12m_pct         numeric,
  alert_pct               smallint,
  is_alert                boolean,
  is_exceeded             boolean
)
language sql stable security invoker
set search_path = ''
as $$
  with b as (
    select date_trunc('year', p_as_of)::date            as year_start,
           (p_as_of - interval '12 months')::date + 1   as rolling_start
  ),
  t as (
    select
      coalesce(sum(e.amount_eur) filter (where e.tax_event_date >= b.year_start), 0)    as cy_eur,
      coalesce(sum(e.amount_bgn) filter (where e.tax_event_date >= b.year_start), 0)    as cy_bgn,
      coalesce(sum(e.amount_eur) filter (where e.tax_event_date >= b.rolling_start), 0) as r_eur,
      coalesce(sum(e.amount_bgn) filter (where e.tax_event_date >= b.rolling_start), 0) as r_bgn
    from b
    left join public.entries_and_documents e
      on  e.organization_id = p_org
      and e.entry_type = 'income'
      and e.status = 'confirmed'
      and e.tax_event_date <= p_as_of
      and e.tax_event_date >= least(b.year_start, b.rolling_start)
  ),
  m as (
    select o.*, t.*,
           greatest(case when o.track_calendar_year then t.cy_eur else 0 end,
                    case when o.track_rolling_12m  then t.r_eur  else 0 end) as tracked_eur
    from public.organizations o cross join t
    where o.id = p_org
  )
  select m.id, p_as_of, m.is_vat_registered, m.vat_threshold_eur, m.vat_threshold_bgn,
         m.cy_eur, m.cy_bgn, round(100 * m.cy_eur / m.vat_threshold_eur, 2),
         m.r_eur,  m.r_bgn,  round(100 * m.r_eur  / m.vat_threshold_eur, 2),
         m.threshold_alert_pct,
         m.tracked_eur >= m.vat_threshold_eur * m.threshold_alert_pct / 100.0,
         m.tracked_eur >= m.vat_threshold_eur
  from m;
$$;

-- 8.3 Използване на линк за покана (токенът идва в суров вид, сравнява се sha256).
create or replace function public.redeem_invite_link(p_token text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_invite  public.invite_links%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_token is null or length(p_token) < 16 then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.is_guest or v_profile.converted_to_user_id is not null then
    raise exception 'registered_account_required' using errcode = '42501';
  end if;

  select * into v_invite
    from public.invite_links
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;

  if not found or v_invite.revoked_at is not null or v_invite.expires_at <= now() then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.invite_link_redemptions r
             where r.invite_link_id = v_invite.id and r.user_id = v_uid) then
    return jsonb_build_object('status', 'already_redeemed', 'organization_id', v_invite.organization_id);
  end if;

  if v_invite.used_count >= v_invite.max_uses then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  if v_invite.email is not null and lower(v_invite.email) <> lower(coalesce(v_profile.email, '')) then
    raise exception 'invite_email_mismatch' using errcode = '42501';
  end if;

  if v_invite.organization_id is not null then
    insert into public.organization_members (organization_id, user_id, role, invited_by)
    values (v_invite.organization_id, v_uid, v_invite.member_role, v_invite.created_by)
    on conflict (organization_id, user_id) do nothing;   -- не променя съществуваща роля
  end if;

  if v_invite.app_role = 'accountant' and v_profile.role = 'expat_owner' then
    update public.profiles set role = 'accountant' where id = v_uid;
  end if;

  insert into public.invite_link_redemptions (invite_link_id, user_id) values (v_invite.id, v_uid);
  update public.invite_links
     set used_count = used_count + 1, last_used_at = now()
   where id = v_invite.id;

  return jsonb_build_object('status', 'redeemed',
                            'organization_id', v_invite.organization_id,
                            'member_role', v_invite.member_role);
end;
$$;

-- 8.4 Прехвърляне на гост данни към регистриран потребител (различно user id).
--     Вика се САМО от бекенда със service_role, след като сървърът е проверил,
--     че заявката идва от същия гост (валидна гост сесия) и от новия потребител.
create or replace function public.convert_guest_to_member(
  p_guest_user_id uuid,
  p_new_user_id   uuid
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_guest      public.profiles%rowtype;
  v_new        public.profiles%rowtype;
  v_orgs       integer := 0;
  v_members    integer := 0;
  v_entries    integer := 0;
  v_invites    integer := 0;
  v_subs       integer := 0;
  v_m          record;
begin
  if p_guest_user_id is null or p_new_user_id is null or p_guest_user_id = p_new_user_id then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;

  -- Заключване на двата профила в детерминиран ред (без deadlock при паралелни заявки)
  perform 1 from public.profiles
   where id in (p_guest_user_id, p_new_user_id)
   order by id
   for update;

  select * into v_guest from public.profiles where id = p_guest_user_id;
  if not found or not v_guest.is_guest then
    raise exception 'guest_not_found' using errcode = 'P0002';
  end if;

  if v_guest.converted_to_user_id is not null then
    if v_guest.converted_to_user_id = p_new_user_id then
      return jsonb_build_object('status', 'already_converted',
                                'guest_user_id', p_guest_user_id, 'new_user_id', p_new_user_id);
    end if;
    raise exception 'guest_already_converted' using errcode = 'P0001';
  end if;

  select * into v_new from public.profiles where id = p_new_user_id;
  if not found or v_new.is_guest
     or exists (select 1 from auth.users u where u.id = p_new_user_id and coalesce(u.is_anonymous, false)) then
    raise exception 'target_must_be_registered' using errcode = 'P0001';
  end if;
  if v_new.converted_to_user_id is not null then
    raise exception 'target_is_converted_account' using errcode = 'P0001';
  end if;

  -- 1) Собственост на организации (тригерът добавя новия потребител като owner член)
  update public.organizations set owner_id = p_new_user_id where owner_id = p_guest_user_id;
  get diagnostics v_orgs = row_count;

  -- 2) Членства: прехвърляне или сливане (запазва се по-силната роля)
  for v_m in
    select m.id, m.organization_id, m.role
      from public.organization_members m
     where m.user_id = p_guest_user_id
     for update
  loop
    if exists (select 1 from public.organization_members x
               where x.organization_id = v_m.organization_id and x.user_id = p_new_user_id) then
      update public.organization_members x
         set role = least(x.role, v_m.role)
       where x.organization_id = v_m.organization_id and x.user_id = p_new_user_id;
      delete from public.organization_members where id = v_m.id;
    else
      update public.organization_members set user_id = p_new_user_id where id = v_m.id;
    end if;
    v_members := v_members + 1;
  end loop;

  update public.organization_members set invited_by = p_new_user_id where invited_by = p_guest_user_id;

  -- 3) Записи и документи (авторство, потвърждения)
  update public.entries_and_documents set created_by = p_new_user_id where created_by = p_guest_user_id;
  get diagnostics v_entries = row_count;
  update public.entries_and_documents set confirmed_by = p_new_user_id where confirmed_by = p_guest_user_id;
  update public.entries_and_documents set rejected_by  = p_new_user_id where rejected_by  = p_guest_user_id;

  -- 4) Покани, използвания, абонаменти/добавки
  update public.invite_links set created_by = p_new_user_id where created_by = p_guest_user_id;
  get diagnostics v_invites = row_count;

  update public.invite_link_redemptions red
     set user_id = p_new_user_id
   where red.user_id = p_guest_user_id
     and not exists (select 1 from public.invite_link_redemptions x
                     where x.invite_link_id = red.invite_link_id and x.user_id = p_new_user_id);
  delete from public.invite_link_redemptions where user_id = p_guest_user_id;

  update public.subscriptions_addons set user_id = p_new_user_id where user_id = p_guest_user_id;
  get diagnostics v_subs = row_count;

  -- 5) Профили
  update public.profiles
     set converted_to_user_id = p_new_user_id,
         converted_at         = now()
   where id = p_guest_user_id;

  update public.profiles
     set converted_from_guest_id = p_guest_user_id,
         converted_at            = coalesce(converted_at, now()),
         full_name               = coalesce(full_name, v_guest.full_name)
   where id = p_new_user_id;

  -- 6) Одит
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  values (null, coalesce((select auth.uid()), p_new_user_id), 'guest.converted', 'profiles', p_new_user_id,
          jsonb_build_object('guest_user_id', p_guest_user_id,
                             'organizations', v_orgs,
                             'memberships', v_members,
                             'entries', v_entries,
                             'invite_links', v_invites,
                             'subscriptions', v_subs));

  return jsonb_build_object('status', 'converted',
                            'guest_user_id', p_guest_user_id,
                            'new_user_id', p_new_user_id,
                            'organizations', v_orgs,
                            'memberships', v_members,
                            'entries', v_entries,
                            'invite_links', v_invites,
                            'subscriptions', v_subs);
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Права за изпълнение на функциите
-- -----------------------------------------------------------------------------
-- Тригерни функции не трябва да се викат като RPC.
revoke execute on function
  public.set_updated_at(),
  public.profiles_set_trial_defaults(),
  public.handle_new_user(),
  public.handle_auth_user_updated(),
  public.organizations_ensure_owner_member(),
  public.protect_org_owner_membership(),
  public.entries_before_write(),
  public.audit_row_change(),
  public.audit_logs_immutable()
from public, anon, authenticated;

-- Помощни функции за RLS
revoke execute on function
  public.is_platform_admin(),
  public.has_org_role(uuid, public.org_member_role[]),
  public.is_active_account(),
  public.can_write_org(uuid),
  public.can_manage_org(uuid),
  public.shares_org_with(uuid)
from public, anon;
grant execute on function
  public.is_platform_admin(),
  public.has_org_role(uuid, public.org_member_role[]),
  public.is_active_account(),
  public.can_write_org(uuid),
  public.can_manage_org(uuid),
  public.shares_org_with(uuid)
to authenticated, service_role;

-- RPC за удостоверени потребители
revoke execute on function
  public.consume_guest_ai_credit(),
  public.get_vat_threshold_status(uuid, date),
  public.redeem_invite_link(text)
from public, anon;
grant execute on function
  public.consume_guest_ai_credit(),
  public.get_vat_threshold_status(uuid, date),
  public.redeem_invite_link(text)
to authenticated, service_role;

-- Конвертирането на гост — само от бекенда
revoke execute on function public.convert_guest_to_member(uuid, uuid) from public, anon, authenticated;
grant  execute on function public.convert_guest_to_member(uuid, uuid) to service_role;
