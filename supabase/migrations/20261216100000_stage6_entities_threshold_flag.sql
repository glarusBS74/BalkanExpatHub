-- =============================================================================
-- BalkanExpatHub — ЕТАП 6: бизнес профили и флаг „брои се към прага“
--   * entries_and_documents.counts_toward_vat — само такива приходи формират
--     облагаемия оборот (решава потребителят/счетоводителят)
--   * лимит на бизнес профилите на собственик: гост 1, регистриран 2
--     (+ добавки extra_organization)
--   * get_vat_threshold_status, ai_entry_fields_whitelist и review_ai_draft
--     отчитат новия флаг
-- =============================================================================

-- 1) Флаг за ДДС оборота ------------------------------------------------------
alter table public.entries_and_documents
  add column if not exists counts_toward_vat boolean not null default true;

drop index if exists public.entries_vat_turnover_idx;
create index entries_vat_turnover_idx on public.entries_and_documents (organization_id, tax_event_date)
  include (amount_eur, amount_bgn)
  where entry_type = 'income' and status = 'confirmed' and counts_toward_vat;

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
      and e.counts_toward_vat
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

create or replace function public.ai_entry_fields_whitelist(p_fields jsonb)
returns jsonb
language sql immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
    from jsonb_each(coalesce(p_fields, '{}'::jsonb))
   where key in ('entry_type', 'original_currency', 'amount_original', 'amount_eur', 'amount_bgn',
                 'tax_event_date', 'issue_date', 'document_number', 'counterparty_name',
                 'counterparty_eik', 'description', 'counts_toward_vat');
$$;

create or replace function public.review_ai_draft(
  p_entry_id uuid,
  p_decision text,
  p_fields   jsonb default '{}'::jsonb,
  p_review   jsonb default '{}'::jsonb,
  p_reason   text  default null
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_entry     public.entries_and_documents;
  v_new       public.entries_and_documents;
  v_fields    jsonb := public.ai_entry_fields_whitelist(p_fields);
  v_suggested jsonb;
  v_corrected text[];
  v_review    jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_decision not in ('confirm', 'reject') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  if p_review is null or jsonb_typeof(p_review) <> 'object' or length(p_review::text) > 2000 then
    raise exception 'invalid_review' using errcode = '22023';
  end if;

  select * into v_entry from public.entries_and_documents where id = p_entry_id for update;
  if not found or not public.has_org_role(v_entry.organization_id) then
    raise exception 'draft_not_found' using errcode = 'P0002';
  end if;
  if not public.can_write_org(v_entry.organization_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_entry.status <> 'ai_draft' then
    raise exception 'draft_already_reviewed' using errcode = 'P0001';
  end if;

  v_suggested := coalesce(v_entry.ai_metadata -> 'suggested_fields', '{}'::jsonb);

  if p_decision = 'confirm' then
    v_new := jsonb_populate_record(v_entry, v_fields);

    select coalesce(array_agg(k order by k), '{}')
      into v_corrected
      from jsonb_object_keys(v_fields) k
     where k <> 'counts_toward_vat'
       and (v_fields -> k) is distinct from (v_suggested -> k);

    v_review := p_review || jsonb_build_object(
      'decision', 'confirmed', 'corrected_fields', to_jsonb(v_corrected),
      'reviewed_by', v_uid, 'reviewed_at', now());

    update public.entries_and_documents
       set entry_type        = v_new.entry_type,
           original_currency = v_new.original_currency,
           amount_original   = v_new.amount_original,
           amount_eur        = v_new.amount_eur,
           amount_bgn        = v_new.amount_bgn,
           tax_event_date    = v_new.tax_event_date,
           issue_date        = v_new.issue_date,
           document_number   = v_new.document_number,
           counterparty_name = v_new.counterparty_name,
           counterparty_eik  = v_new.counterparty_eik,
           description       = v_new.description,
           counts_toward_vat = v_new.counts_toward_vat,
           status            = 'confirmed',
           ai_metadata       = ai_metadata || jsonb_build_object('review', v_review)
     where id = p_entry_id;

    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
    values (v_entry.organization_id, v_uid, 'ai_draft.confirmed', 'entries_and_documents', p_entry_id,
            jsonb_build_object('corrected_fields', to_jsonb(v_corrected), 'review', p_review,
                               'counts_toward_vat', v_new.counts_toward_vat,
                               'ai_model', v_entry.ai_model, 'ai_confidence', v_entry.ai_confidence));

    return jsonb_build_object('status', 'confirmed', 'corrected_fields', to_jsonb(v_corrected));
  end if;

  v_review := p_review || jsonb_build_object('decision', 'rejected', 'reviewed_by', v_uid, 'reviewed_at', now());

  update public.entries_and_documents
     set status           = 'rejected',
         rejection_reason = left(nullif(btrim(p_reason), ''), 500),
         ai_metadata      = ai_metadata || jsonb_build_object('review', v_review)
   where id = p_entry_id;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_entry.organization_id, v_uid, 'ai_draft.rejected', 'entries_and_documents', p_entry_id,
          jsonb_build_object('reason', left(nullif(btrim(p_reason), ''), 500),
                             'ai_model', v_entry.ai_model, 'ai_confidence', v_entry.ai_confidence));

  return jsonb_build_object('status', 'rejected');
end;
$$;

-- 2) Лимит на бизнес профилите ------------------------------------------------
create or replace function public.organization_limit(p_user uuid)
returns integer
language sql stable security definer
set search_path = ''
as $$
  select case
    when coalesce((select p.is_guest from public.profiles p where p.id = p_user), true) then 1
    else 2 + coalesce((
      select sum(s.quantity)::integer
        from public.subscriptions_addons s
       where s.user_id = p_user
         and s.kind = 'extra_organization'
         and s.status in ('active', 'trialing')
         and (s.current_period_end is null or s.current_period_end > now())
    ), 0)
  end;
$$;

create or replace function public.enforce_organization_limit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_limit integer;
begin
  -- Бекендът (service_role/postgres) не е ограничен — напр. при поддръжка.
  if (select auth.uid()) is null then
    return new;
  end if;

  perform 1 from public.profiles where id = new.owner_id for update;  -- сериализира паралелни заявки
  select count(*) into v_count from public.organizations where owner_id = new.owner_id;
  v_limit := public.organization_limit(new.owner_id);

  if v_count >= v_limit then
    raise exception 'organization_limit_reached' using errcode = 'P0001',
      hint = 'Лимит: ' || v_limit;
  end if;
  return new;
end;
$$;

drop trigger if exists organizations_enforce_limit on public.organizations;
create trigger organizations_enforce_limit before insert on public.organizations
  for each row execute function public.enforce_organization_limit();

revoke execute on function public.enforce_organization_limit() from public, anon, authenticated;
revoke execute on function public.organization_limit(uuid) from public, anon;
grant  execute on function public.organization_limit(uuid) to authenticated, service_role;
