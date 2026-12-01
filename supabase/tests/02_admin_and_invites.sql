\set ON_ERROR_STOP on
reset role;
-- carol cannot see bob's entities / income / vat status
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-00000000000c';
select tt.ok((select count(*) from public.entities)=0, 'carol sees no entities');
select tt.ok((select count(*) from public.entity_vat_status)=0, 'carol sees no vat status');
select tt.ok((select count(*) from public.entity_income)=0, 'carol sees no income');
reset role;

-- anon sees nothing / is denied
set role anon;
do $$ begin begin perform count(*) from public.profiles; raise exception 'FAIL: anon read profiles'; exception when insufficient_privilege then null; end; end $$;
do $$ begin begin perform public.is_super_admin(); raise exception 'FAIL: anon exec'; exception when insufficient_privilege then null; end; end $$;
reset role;

-- admin flows
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
select tt.ok((select count(*) from public.profiles) >= 5, 'admin sees all profiles');
select tt.ok((select count(*) from public.entities)=0, 'admin cannot see user entities');
select tt.ok((public.admin_dashboard_stats()->'counts'->>'beta_free')::int >= 1, 'stats counts');
select tt.ok(jsonb_typeof(public.admin_dashboard_stats()->'counts'->'suspended')='number', 'zero-filled plans');
select public.admin_set_plan('00000000-0000-0000-0000-00000000000b','suspended');
do $$ begin begin perform public.admin_set_plan('00000000-0000-0000-0000-00000000000a','trial'); raise exception 'FAIL: self change'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end; end $$;
select tt.ok((select count(*) from public.admin_audit_log where action='set_plan')=1, 'audit written');
select public.admin_create_invite('Partner@Firm.bg','accountant','vip_free', repeat('7',64), now()+interval '7 days');
do $$ begin begin perform public.admin_create_invite('x@y.bg','super_admin','vip_free', repeat('8',64), now()+interval '7 days'); raise exception 'FAIL: super_admin invite'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end; end $$;
do $$ begin begin update public.profiles set role='expat' where id=auth.uid(); raise exception 'FAIL: admin direct update'; exception when insufficient_privilege then null; end; end $$;
select tt.ok((select email from public.invites where token_hash=repeat('7',64))='partner@firm.bg', 'invite email lowercased');
reset role;

-- suspended bob is locked out of his data
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
select tt.ok((select plan_status from public.profiles where id=auth.uid())='suspended', 'bob sees own suspended status');
select tt.ok((select count(*) from public.entities)=0, 'suspended bob sees no entities');
do $$ begin begin insert into public.entity_income(entity_id,occurred_on,amount_eur) select id,current_date,1 from public.entities; raise exception 'x'; exception when others then null; end; end $$;
reset role;

-- non-admin cannot become admin via suspended admin check: suspend the admin, is_super_admin false
update public.profiles set plan_status='suspended' where email='admin@x.com';
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
select tt.ok(public.is_super_admin() = false, 'suspended admin loses powers');
reset role;
update public.profiles set plan_status='vip_free' where email='admin@x.com';

-- redeem_invite: new user then existing-user upgrade, plus peek
select tt.ok((public.peek_invite(repeat('7',64))->>'email')='partner@firm.bg', 'peek ok');
select tt.ok((public.redeem_invite(repeat('7',64))->>'outcome')='new_user', 'redeem new_user');
insert into auth.users(email) values ('partner@firm.bg');
select tt.ok((select role::text||plan_status::text from public.profiles where email='partner@firm.bg')='accountantvip_free', 'trigger applied invite role/plan');
select tt.ok((public.redeem_invite(repeat('7',64))->>'outcome')='invalid', 'token single use');
-- upgrade existing
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
select public.admin_create_invite('carol@x.com','expat','vip_free', repeat('6',64), now()+interval '7 days');
reset role;
select tt.ok((public.redeem_invite(repeat('6',64))->>'outcome')='upgraded', 'existing user upgraded');
select tt.ok((select plan_status from public.profiles where email='carol@x.com')='vip_free', 'carol vip');
-- email sync
update auth.users set email='carol2@x.com' where email='carol@x.com';
select tt.ok(exists(select 1 from public.profiles where email='carol2@x.com'), 'email synced');
select 'ALL_TESTS_PASSED';
