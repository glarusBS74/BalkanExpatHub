-- =============================================================================
-- BalkanExpatHub — ЕТАП 2: лимити за гост (Try-Before-Signup)
--   * до 10 ръчни записа за гост (profiles.guest_manual_entry_limit)
--   * entries_and_documents.source: 'manual' | 'ai' | 'import'
--     Клиентът (authenticated) винаги пише 'manual'; 'ai'/'import' може само
--     бекендът (service_role), за да не може лимитът да се заобиколи.
-- Лимитът от 3 AI анализа и 14-те дни вече са в profiles (ЕТАП 1).
-- =============================================================================

alter table public.profiles
  add column guest_manual_entry_limit integer not null default 10
    check (guest_manual_entry_limit >= 0);

create type public.entry_source as enum ('manual', 'ai', 'import');

alter table public.entries_and_documents
  add column source public.entry_source not null default 'manual';

create index entries_created_by_source_idx
  on public.entries_and_documents (created_by, source);

-- SECURITY INVOKER: current_user е реалната роля на заявката
-- ('authenticated' от браузъра, 'service_role'/'postgres' от бекенда).
create or replace function public.entries_enforce_guest_limits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_profile record;
  v_count   integer;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;                                  -- доверен бекенд
  end if;

  new.source := 'manual';

  -- Заключва профила, за да не се надвиши лимитът при паралелни заявки.
  select p.is_guest, p.guest_manual_entry_limit
    into v_profile
    from public.profiles p
   where p.id = v_uid
   for update;

  if found and v_profile.is_guest then
    select count(*) into v_count
      from public.entries_and_documents e
     where e.created_by = v_uid
       and e.source = 'manual';

    if v_count >= v_profile.guest_manual_entry_limit then
      raise exception 'guest_entry_limit_reached' using errcode = 'P0001',
        hint = 'Гост акаунтът може да има до ' || v_profile.guest_manual_entry_limit || ' ръчни записа.';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.entries_enforce_guest_limits() from public, anon, authenticated;

create trigger entries_guest_limits before insert on public.entries_and_documents
  for each row execute function public.entries_enforce_guest_limits();
