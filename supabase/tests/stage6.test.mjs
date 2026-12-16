import { createDb } from './harness.mjs';

// ЕТАП 6: лимит на бизнес профилите и флаг „брои се към ДДС прага“.
const { db, ok, as, su, q, fails, done, id } = await createDb();
const G = id(1), M = id(2), A = id(3);

await su();
await db.query(`insert into auth.users (id,is_anonymous) values ($1,true)`, [G]);
await db.query(`insert into auth.users (id,email) values ($1,'m@x.bg'),($2,'a@x.bg')`, [M, A]);

// --- организационни лимити ---
await as(G);
await db.query(`insert into public.organizations (owner_id,name) values ($1,'Guest 1')`, [G]);
await fails('guest limited to 1 business profile', `insert into public.organizations (owner_id,name) values ($1,'Guest 2')`, [G], 'organization_limit_reached');
ok('guest limit = 1', (await q(`select public.organization_limit($1) l`, [G]))[0].l === 1);

await as(M);
const [o1] = await q(`insert into public.organizations (owner_id,name) values ($1,'Freelance') returning id`, [M]);
const [o2] = await q(`insert into public.organizations (owner_id,name,legal_form) values ($1,'Small EOOD','eood') returning id`, [M]);
ok('registered user gets 2 business profiles', !!o1.id && !!o2.id);
await fails('3rd business profile blocked', `insert into public.organizations (owner_id,name) values ($1,'Third')`, [M], 'organization_limit_reached');

await su();
await db.query(`insert into public.subscriptions_addons (user_id, kind, code, quantity) values ($1,'extra_organization','extra_org',1)`, [M]);
await as(M);
ok('extra_organization add-on raises the limit to 3', (await q(`select public.organization_limit($1) l`, [M]))[0].l === 3);
await db.query(`insert into public.organizations (owner_id,name) values ($1,'Third')`, [M]);
ok('3rd profile allowed with add-on', (await q(`select count(*)::int n from public.organizations where owner_id=$1`, [M]))[0].n === 3);

// being an accountant in someone else's org does not use the owner's limit
await db.query(`insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'accountant')`, [o1.id, A]);
await as(A);
ok('accountant sees client org', (await q(`select id from public.organizations where id=$1`, [o1.id])).length === 1);
await db.query(`insert into public.organizations (owner_id,name) values ($1,'Own 1')`, [A]);
await db.query(`insert into public.organizations (owner_id,name) values ($1,'Own 2')`, [A]);
ok('client memberships do not count toward own limit', (await q(`select count(*)::int n from public.organizations where owner_id=$1`, [A]))[0].n === 2);

// --- counts_toward_vat ---
await as(M);
await db.query(`insert into public.entries_and_documents (organization_id, amount_eur, tax_event_date, status) values ($1, 30000, '2026-06-01', 'confirmed')`, [o1.id]);
await db.query(`insert into public.entries_and_documents (organization_id, amount_eur, tax_event_date, status, counts_toward_vat) values ($1, 20000, '2026-06-02', 'confirmed', false)`, [o1.id]);
const [t] = await q(`select calendar_year_total_eur e from public.get_vat_threshold_status($1, '2026-12-01')`, [o1.id]);
ok('excluded income does not count toward threshold (30000, not 50000)', t.e === '30000.00', t.e);
ok('counts_toward_vat defaults to true', (await q(`select count(*)::int n from public.entries_and_documents where organization_id=$1 and counts_toward_vat`, [o1.id]))[0].n === 1);

// AI draft review keeps the flag chosen by the user
const [d] = await q(`select public.create_ai_draft($1,'{"entry_type":"income","amount_eur":1000,"tax_event_date":"2026-07-01"}','{}') id`, [o1.id]);
await db.query(`select public.review_ai_draft($1,'confirm','{"entry_type":"income","amount_eur":1000,"tax_event_date":"2026-07-01","counts_toward_vat":false}','{}')`, [d.id]);
const [rv] = await q(`select status, counts_toward_vat from public.entries_and_documents where id=$1`, [d.id]);
ok('review can mark AI income as not counting', rv.status === 'confirmed' && rv.counts_toward_vat === false);
const [t2] = await q(`select calendar_year_total_eur e from public.get_vat_threshold_status($1, '2026-12-01')`, [o1.id]);
ok('threshold unchanged after excluded AI income', t2.e === '30000.00');

done();
