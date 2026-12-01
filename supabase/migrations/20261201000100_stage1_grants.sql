-- =============================================================================
-- BalkanExpatHub — ЕТАП 1: изрични права (GRANT) за ролите на Supabase.
--
-- Новите Supabase проекти не дават автоматично права върху нови таблици
-- ("Automatically expose new tables" е изключено). Без тези GRANT-ове
-- ролята authenticated получава "permission denied" още преди RLS.
-- RLS политиките от предишната миграция продължават да филтрират редовете.
-- Миграцията е идемпотентна — безопасно е да се пусне повторно.
-- =============================================================================

grant usage on schema public to authenticated, service_role;

-- anon (неудостоверен) — без достъп до таблиците
revoke all on public.profiles, public.organizations, public.organization_members,
              public.entries_and_documents, public.invite_links, public.invite_link_redemptions,
              public.subscriptions_addons, public.audit_logs
  from anon;

-- service_role (бекенд) — пълен достъп; RLS се заобикаля от самата роля
grant all on public.profiles, public.organizations, public.organization_members,
             public.entries_and_documents, public.invite_links, public.invite_link_redemptions,
             public.subscriptions_addons, public.audit_logs
  to service_role;
grant usage, select on all sequences in schema public to service_role;

-- authenticated (вкл. гости)
-- profiles: четене + редакция само на безопасни колони
grant select on public.profiles to authenticated;
grant update (full_name, locale) on public.profiles to authenticated;

-- таблици, в които клиентът пише (RLS решава кой и какво)
grant select, insert, update, delete on public.organizations         to authenticated;
grant select, insert, update, delete on public.organization_members  to authenticated;
grant select, insert, update, delete on public.entries_and_documents to authenticated;
grant select, insert, update, delete on public.invite_links          to authenticated;

-- само четене от клиента (пишат RPC функциите / бекендът)
grant select on public.invite_link_redemptions to authenticated;
grant select on public.subscriptions_addons    to authenticated;
grant select on public.audit_logs              to authenticated;
