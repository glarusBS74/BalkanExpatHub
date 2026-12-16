-- =============================================================================
-- BalkanExpatHub — ЕТАП 4: AI разчитане на документи
--   consume_ai_credit()  — гост: до 3 анализа; регистриран: кредити от активен
--                          план, после от AI пакет (subscriptions_addons)
--   refund_ai_credit()   — връщане на кредит при неуспешно AI извикване (само бекенд)
--   create_ai_draft()    — записва резултата САМО като чернова (status ai_draft, source ai)
--   review_ai_draft()    — „Потвърди и добави“ / „Отхвърли“ + събитие в audit_logs
-- =============================================================================

-- 1) Изразходване на AI кредит ------------------------------------------------
create or replace function public.consume_ai_credit(p_org uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_sub     public.subscriptions_addons%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Гост: лимит ai_guest_limit (3) в рамките на 14-дневния пробен период
  if v_profile.is_guest then
    if v_profile.converted_to_user_id is not null
       or (v_profile.trial_expires_at is not null and v_profile.trial_expires_at <= now()) then
      raise exception 'trial_expired' using errcode = 'P0001';
    end if;
    if v_profile.ai_guest_used_count >= v_profile.ai_guest_limit then
      raise exception 'guest_ai_limit_reached' using errcode = 'P0001';
    end if;
    update public.profiles set ai_guest_used_count = ai_guest_used_count + 1 where id = v_uid;
    return jsonb_build_object(
      'source', 'guest',
      'subscription_id', null,
      'remaining', v_profile.ai_guest_limit - v_profile.ai_guest_used_count - 1);
  end if;

  if p_org is not null and not public.has_org_role(p_org) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  -- Регистриран: първо включените в плана кредити, после AI пакетите.
  -- ai_credits_total NULL = планът не включва AI кредити.
  select s.* into v_sub
    from public.subscriptions_addons s
   where s.kind in ('plan', 'ai_pack')
     and s.status in ('active', 'trialing')
     and (s.user_id = v_uid or (p_org is not null and s.organization_id = p_org))
     and s.current_period_start <= now()
     and (s.current_period_end is null or s.current_period_end > now())
     and s.ai_credits_total is not null
     and s.ai_credits_used < s.ai_credits_total
   order by case s.kind when 'plan' then 0 else 1 end,
            s.current_period_end nulls last,
            s.created_at
   limit 1
   for update;

  if not found then
    raise exception 'no_ai_credits' using errcode = 'P0001',
      hint = 'Няма активен план с AI кредити или наличен AI пакет.';
  end if;

  update public.subscriptions_addons
     set ai_credits_used = ai_credits_used + 1
   where id = v_sub.id;

  return jsonb_build_object(
    'source', v_sub.kind,
    'subscription_id', v_sub.id,
    'remaining', v_sub.ai_credits_total - v_sub.ai_credits_used - 1);
end;
$$;

-- 2) Връщане на кредит (само бекенд — иначе клиентът би си „връщал“ кредити) ---
create or replace function public.refund_ai_credit(
  p_user_id         uuid,
  p_source          text,
  p_subscription_id uuid default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_source = 'guest' then
    update public.profiles
       set ai_guest_used_count = greatest(ai_guest_used_count - 1, 0)
     where id = p_user_id and is_guest;
  elsif p_source in ('plan', 'ai_pack') and p_subscription_id is not null then
    update public.subscriptions_addons
       set ai_credits_used = greatest(ai_credits_used - 1, 0)
     where id = p_subscription_id;
  end if;
end;
$$;

-- 3) AI чернова (никога не се осчетоводява автоматично) -----------------------
-- Позволени полета от AI резултата:
create or replace function public.ai_entry_fields_whitelist(p_fields jsonb)
returns jsonb
language sql immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
    from jsonb_each(coalesce(p_fields, '{}'::jsonb))
   where key in ('entry_type', 'original_currency', 'amount_original', 'amount_eur', 'amount_bgn',
                 'tax_event_date', 'issue_date', 'document_number', 'counterparty_name',
                 'counterparty_eik', 'description');
$$;

create or replace function public.create_ai_draft(
  p_org         uuid,
  p_fields      jsonb,
  p_ai_metadata jsonb,
  p_confidence  numeric default null,
  p_model       text    default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_fields jsonb := public.ai_entry_fields_whitelist(p_fields);
  v_row    public.entries_and_documents;
  v_id     uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public.can_write_org(p_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_ai_metadata is null or jsonb_typeof(p_ai_metadata) <> 'object' then
    raise exception 'invalid_metadata' using errcode = '22023';
  end if;

  v_row := jsonb_populate_record(null::public.entries_and_documents, v_fields);

  insert into public.entries_and_documents (
    organization_id, created_by, entry_type, status, source,
    original_currency, amount_original, amount_eur, amount_bgn,
    tax_event_date, issue_date, document_number, counterparty_name, counterparty_eik, description,
    ai_metadata, ai_confidence, ai_model)
  values (
    p_org, v_uid, coalesce(v_row.entry_type, 'document'), 'ai_draft', 'ai',
    coalesce(v_row.original_currency, 'EUR'), v_row.amount_original, v_row.amount_eur, v_row.amount_bgn,
    v_row.tax_event_date, v_row.issue_date, v_row.document_number, v_row.counterparty_name,
    v_row.counterparty_eik, v_row.description,
    p_ai_metadata || jsonb_build_object('suggested_fields', v_fields),
    case when p_confidence between 0 and 1 then p_confidence end,
    left(p_model, 100))
  returning id into v_id;

  return v_id;
end;
$$;

-- 4) Преглед на черновата: потвърждение (с корекции) или отхвърляне -----------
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

    -- Кои полета потребителят е коригирал спрямо предложението на AI
    select coalesce(array_agg(k order by k), '{}')
      into v_corrected
      from jsonb_object_keys(v_fields) k
     where (v_fields -> k) is distinct from (v_suggested -> k);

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
           status            = 'confirmed',
           ai_metadata       = ai_metadata || jsonb_build_object('review', v_review)
     where id = p_entry_id;

    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
    values (v_entry.organization_id, v_uid, 'ai_draft.confirmed', 'entries_and_documents', p_entry_id,
            jsonb_build_object('corrected_fields', to_jsonb(v_corrected), 'review', p_review,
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

-- 5) Права --------------------------------------------------------------------
revoke execute on function public.consume_ai_credit(uuid) from public, anon;
grant  execute on function public.consume_ai_credit(uuid) to authenticated, service_role;

revoke execute on function public.refund_ai_credit(uuid, text, uuid) from public, anon, authenticated;
grant  execute on function public.refund_ai_credit(uuid, text, uuid) to service_role;

revoke execute on function public.ai_entry_fields_whitelist(jsonb) from public, anon;
grant  execute on function public.ai_entry_fields_whitelist(jsonb) to authenticated, service_role;

revoke execute on function public.create_ai_draft(uuid, jsonb, jsonb, numeric, text) from public, anon;
grant  execute on function public.create_ai_draft(uuid, jsonb, jsonb, numeric, text) to authenticated, service_role;

revoke execute on function public.review_ai_draft(uuid, text, jsonb, jsonb, text) from public, anon;
grant  execute on function public.review_ai_draft(uuid, text, jsonb, jsonb, text) to authenticated, service_role;
