-- =============================================================================
-- BalkanExpatHub — ЕТАП 5: сигурност и съхранение на документи
--   * rate_limit_hit(): лимити по IP / потребител / глобален дневен AI бюджет
--     (fixed window, само бекенд — service_role)
--   * private bucket "documents" за оригиналите на AI документите
--     (достъп само през сървъра със signed URL след проверка на правата)
--   * create_ai_draft() приема пътя до файла (p_file_path)
-- =============================================================================

-- 1) Rate limiting ------------------------------------------------------------
create table if not exists public.rate_limits (
  key          text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (key, window_start)
);

alter table public.rate_limits enable row level security;  -- без политики: клиентите нямат достъп
revoke all on public.rate_limits from anon, authenticated;
grant all on public.rate_limits to service_role;

-- true = позволено; false = лимитът за прозореца е изчерпан.
create or replace function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_hits   integer;
begin
  if p_key is null or length(p_key) > 200 or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid_rate_limit_args' using errcode = '22023';
  end if;

  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;

  -- Почистване на стари прозорци (рядко, за да е евтино)
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;

  return v_hits <= p_limit;
end;
$$;

revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant  execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- 2) Bucket за документи (само ако има Supabase Storage) ---------------------
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('documents', 'documents', false, 5242880,
            array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;

-- 3) create_ai_draft с път до файла -------------------------------------------
drop function if exists public.create_ai_draft(uuid, jsonb, jsonb, numeric, text);

create or replace function public.create_ai_draft(
  p_org         uuid,
  p_fields      jsonb,
  p_ai_metadata jsonb,
  p_confidence  numeric default null,
  p_model       text    default null,
  p_file_path   text    default null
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
  -- Файлът трябва да е в папката на организацията
  if p_file_path is not null
     and (p_file_path not like p_org::text || '/%' or p_file_path like '%..%' or length(p_file_path) > 300) then
    raise exception 'invalid_file_path' using errcode = '22023';
  end if;

  v_row := jsonb_populate_record(null::public.entries_and_documents, v_fields);

  insert into public.entries_and_documents (
    organization_id, created_by, entry_type, status, source,
    original_currency, amount_original, amount_eur, amount_bgn,
    tax_event_date, issue_date, document_number, counterparty_name, counterparty_eik, description,
    file_path, ai_metadata, ai_confidence, ai_model)
  values (
    p_org, v_uid, coalesce(v_row.entry_type, 'document'), 'ai_draft', 'ai',
    coalesce(v_row.original_currency, 'EUR'), v_row.amount_original, v_row.amount_eur, v_row.amount_bgn,
    v_row.tax_event_date, v_row.issue_date, v_row.document_number, v_row.counterparty_name,
    v_row.counterparty_eik, v_row.description,
    p_file_path,
    p_ai_metadata || jsonb_build_object('suggested_fields', v_fields),
    case when p_confidence between 0 and 1 then p_confidence end,
    left(p_model, 100))
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.create_ai_draft(uuid, jsonb, jsonb, numeric, text, text) from public, anon;
grant  execute on function public.create_ai_draft(uuid, jsonb, jsonb, numeric, text, text) to authenticated, service_role;
