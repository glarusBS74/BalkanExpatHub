\set ON_ERROR_STOP on
-- helper: assert
create schema tt; grant usage on schema tt to public; create or replace function tt.ok(c boolean, msg text) returns void language plpgsql as $$ begin if not c then raise exception 'FAIL: %', msg; end if; end $$;

-- 1. Beta 30 -------------------------------------------------------------
select tt.ok(public.claim_beta_slot('first@x.com', repeat('a',64), now()+interval '1 day') = 'granted', 'first claim granted');
select tt.ok(public.claim_beta_slot('first@x.com', repeat('b',64), now()+interval '1 day') = 'granted', 'resubmit replaces pending invite');
select tt.ok((select count(*) from public.invites where email='first@x.com')=1, 'only one pending invite after resubmit');
do $$ begin
  for i in 1..28 loop
    perform public.claim_beta_slot('u'||i||'@x.com', lpad(i::text,64,'c'), now()+interval '1 day');
  end loop;
end $$;
select tt.ok((select count(*) from public.invites where granted_plan='beta_free' and used_at is null)=29, '29 pending');
select tt.ok(public.claim_beta_slot('u30@x.com', lpad('30',64,'d'), now()+interval '1 day') = 'granted', '30th granted');
select tt.ok(public.claim_beta_slot('u31@x.com', lpad('31',64,'e'), now()+interval '1 day') = 'waitlisted', '31st waitlisted (pending invites count)');
select tt.ok((select count(*) from public.waitlist)=1, 'waitlist row');
-- users get created -> trigger consumes invite, grants beta_free
insert into auth.users(email) select 'first@x.com';
select tt.ok((select plan_status from public.profiles where email='first@x.com')='beta_free', 'profile beta_free via invite');
select tt.ok((select used_at is not null from public.invites where email='first@x.com'), 'invite consumed');
select tt.ok(public.claim_beta_slot('first@x.com', lpad('f',64,'f'), now()+interval '1 day') = 'already_member', 'already member');
-- still 30 slots used, count unchanged after redemption (no double count)
select tt.ok(public.claim_beta_slot('u32@x.com', lpad('32',64,'1'), now()+interval '1 day') = 'waitlisted', 'still full after one redeems');
-- expired pending invites free their slot
update public.invites set expires_at = now() - interval '1 minute' where email='u1@x.com';
select tt.ok(public.claim_beta_slot('u33@x.com', lpad('33',64,'2'), now()+interval '1 day') = 'granted', 'expired invite frees slot');

-- uninvited user gets least privilege
insert into auth.users(email) values ('rand@x.com');
select tt.ok((select role::text||plan_status::text from public.profiles where email='rand@x.com')='expattrial', 'uninvited -> expat/trial');

-- 2. RLS / privilege tests ------------------------------------------------
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','admin@x.com'),('00000000-0000-0000-0000-00000000000b','bob@x.com'),('00000000-0000-0000-0000-00000000000c','carol@x.com');
update public.profiles set role='super_admin', plan_status='vip_free' where email='admin@x.com';

set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
select tt.ok((select count(*) from public.profiles)=1, 'bob sees only himself');
update public.profiles set full_name='Bob' where id=auth.uid();
select tt.ok((select full_name from public.profiles where id=auth.uid())='Bob', 'bob can set full_name');
do $$ begin begin update public.profiles set role='super_admin' where id=auth.uid(); raise exception 'FAIL: bob escalated role'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin update public.profiles set plan_status='paid_pro' where id=auth.uid(); raise exception 'FAIL: bob changed plan'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin perform public.admin_set_plan('00000000-0000-0000-0000-00000000000c','paid_pro'); raise exception 'FAIL: non-admin set plan'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin perform public.admin_dashboard_stats(); raise exception 'FAIL: non-admin stats'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin perform public.claim_beta_slot('z@x.com', repeat('9',64), now()+interval '1 day'); raise exception 'FAIL: user called claim_beta_slot'; exception when insufficient_privilege then null; end; end $$;
select tt.ok((select count(*) from public.invites)=0, 'non-admin sees no invites');
select tt.ok((select count(*) from public.waitlist)=0, 'non-admin sees no waitlist');
-- entities
insert into public.entities(owner_id,entity_type,name) values (auth.uid(),'freelance_art29','Bob freelance');
insert into public.entities(owner_id,entity_type,name) values (auth.uid(),'eood_non_vat','Bob EOOD');
do $$ begin begin insert into public.entities(owner_id,entity_type,name) values (auth.uid(),'eood_non_vat','dup'); raise exception 'FAIL: dup entity'; exception when unique_violation or check_violation then null; end; end $$;
do $$ begin begin insert into public.entities(owner_id,entity_type,name) values ('00000000-0000-0000-0000-00000000000c','freelance_art29','spoof'); raise exception 'FAIL: inserted for other owner'; exception when insufficient_privilege then null; end; end $$;
-- income + rolling turnover
insert into public.entity_income(entity_id, occurred_on, amount_eur)
 select id, public.sofia_today() - 5, 30000 from public.entities where name='Bob freelance';
insert into public.entity_income(entity_id, occurred_on, amount_eur)
 select id, public.sofia_today() - interval '11 months', 12000 from public.entities where name='Bob freelance';
insert into public.entity_income(entity_id, occurred_on, amount_eur)
 select id, public.sofia_today() - interval '13 months', 99999 from public.entities where name='Bob freelance';
select tt.ok((select rolling_12m_turnover from public.entity_vat_status where name='Bob freelance')=42000, 'rolling 12m excludes >12m old');
select tt.ok((select alert_level from public.entity_vat_status where name='Bob freelance')='warning', '82% of threshold -> warning');
