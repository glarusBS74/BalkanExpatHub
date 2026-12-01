-- =============================================================================
-- BalkanExpatHub — ЕТАП 3: модул за ДДС прага
--   * owner/accountant могат да изтриват и потвърдени записи
--     (одит тригерът пази пълния стар ред в audit_logs.diff)
--   * log_audit_event(): одит за действия без промяна на таблица (напр. експорт)
--   * индекс за филтриране на записите по дата
-- =============================================================================

drop policy if exists entries_delete on public.entries_and_documents;

create policy entries_delete on public.entries_and_documents for delete to authenticated
  using (public.can_write_org(organization_id));

create index if not exists entries_org_tax_date_idx
  on public.entries_and_documents (organization_id, tax_event_date desc);

-- Одит за действия, които не променят таблица. Позволени са само изброените
-- действия, за да не може клиентът да пише произволни записи в одита.
create or replace function public.log_audit_event(
  p_action          text,
  p_organization_id uuid  default null,
  p_metadata        jsonb default '{}'::jsonb
)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id  bigint;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('report.exported') then
    raise exception 'audit_action_not_allowed' using errcode = '22023';
  end if;
  if p_organization_id is not null and not public.has_org_role(p_organization_id) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' or length(p_metadata::text) > 4000 then
    raise exception 'invalid_metadata' using errcode = '22023';
  end if;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, metadata)
  values (p_organization_id, v_uid, p_action, 'event', p_metadata)
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.log_audit_event(text, uuid, jsonb) from public, anon;
grant  execute on function public.log_audit_event(text, uuid, jsonb) to authenticated, service_role;
