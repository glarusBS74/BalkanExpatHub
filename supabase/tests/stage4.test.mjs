import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// ЕТАП 4: AI кредити (гост / план / пакет), AI чернови, преглед + одит.
const migrationsDir = process.argv[2] ?? fileURLToPath(new URL('../migrations/', import.meta.url));
const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
const db = new PGlite({ extensions: { pgcrypto } });

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema extensions;
  create table auth.users (id uuid primary key, email text, is_anonymous boolean default false,
                           raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, extensions, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`);
for (const f of migrationFiles) await db.exec(readFileSync(join(migrationsDir, f), 'utf8'));
console.log(`✔ ${migrationFiles.length} migrations applied`);

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? '✔' : '✘'} ${name}${extra ? '  ' + extra : ''}`); };
const as = async (uid, role = 'authenticated') => {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  if (role) await db.exec(`set role ${role}`);
};
const su = async () => { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); };
const q = async (sql, p) => (await db.query(sql, p)).rows;
const fails = async (name, sql, p, expect) => {
  try { await db.query(sql, p); ok(name, false, '(no error)'); }
  catch (e) { ok(name, !expect || e.message.includes(expect), `→ ${e.message}`); }
};

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const G = id(1), M = id(2), V = id(3), S = id(4);

await su();
await db.query(`insert into auth.users (id,is_anonymous) values ($1,true)`, [G]);
await db.query(`insert into auth.users (id,email) values ($1,'m@x.bg'),($2,'v@x.bg'),($3,'s@x.bg')`, [M, V, S]);

// ---------------------------------------------------------------- credits
await as(G);
const [gorg] = await q(`insert into public.organizations (owner_id,name) values ($1,'Guest') returning id`, [G]);
const gc = [];
for (let i = 0; i < 3; i++) gc.push((await q(`select public.consume_ai_credit($1) r`, [gorg.id]))[0].r);
ok('guest gets 3 AI credits (2,1,0 remaining)', gc.map((c) => c.remaining).join() === '2,1,0' && gc[0].source === 'guest');
await fails('4th guest AI call blocked', `select public.consume_ai_credit($1)`, [gorg.id], 'guest_ai_limit_reached');

await as(M);
const [org] = await q(`insert into public.organizations (owner_id,name) values ($1,'Member EOOD') returning id`, [M]);
await db.query(`insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'viewer')`, [org.id, V]);
await fails('registered without plan/pack → no_ai_credits', `select public.consume_ai_credit($1)`, [org.id], 'no_ai_credits');

await su();
const [plan] = await q(`insert into public.subscriptions_addons (organization_id, kind, code, ai_credits_total)
                        values ($1,'plan','pro',1) returning id`, [org.id]);
const [pack] = await q(`insert into public.subscriptions_addons (user_id, kind, code, ai_credits_total)
                        values ($1,'ai_pack','ai_pack_100',2) returning id`, [M]);
await db.query(`insert into public.subscriptions_addons (user_id, kind, code, ai_credits_total, status)
                values ($1,'ai_pack','old',50,'expired')`, [M]);
await db.query(`insert into public.subscriptions_addons (user_id, kind, code, ai_credits_total, current_period_start, current_period_end)
                values ($1,'ai_pack','past',50, now() - interval '60 days', now() - interval '30 days')`, [M]);

await as(M);
const c1 = (await q(`select public.consume_ai_credit($1) r`, [org.id]))[0].r;
const c2 = (await q(`select public.consume_ai_credit($1) r`, [org.id]))[0].r;
const c3 = (await q(`select public.consume_ai_credit($1) r`, [org.id]))[0].r;
ok('plan credits used first', c1.source === 'plan' && c1.subscription_id === plan.id && c1.remaining === 0);
ok('then AI pack credits', c2.source === 'ai_pack' && c2.subscription_id === pack.id && c3.remaining === 0);
await fails('expired / past-period packs are not used', `select public.consume_ai_credit($1)`, [org.id], 'no_ai_credits');

await as(S);
await fails('non-member cannot spend org credits', `select public.consume_ai_credit($1)`, [org.id], 'not_a_member');
await fails('client cannot refund credits', `select public.refund_ai_credit($1,'ai_pack',$2)`, [M, pack.id], 'permission denied');

await as(null, 'service_role');
await db.query(`select public.refund_ai_credit($1,'ai_pack',$2)`, [M, pack.id]);
await db.query(`select public.refund_ai_credit($1,'guest')`, [G]);
await su();
ok('service_role refunds pack credit', (await q(`select ai_credits_used from public.subscriptions_addons where id=$1`, [pack.id]))[0].ai_credits_used === 1);
ok('service_role refunds guest credit', (await q(`select ai_guest_used_count from public.profiles where id=$1`, [G]))[0].ai_guest_used_count === 2);

// ---------------------------------------------------------------- drafts
const fields = {
  entry_type: 'income', original_currency: 'EUR', amount_original: 2500, amount_eur: 2500,
  tax_event_date: '2026-11-15', issue_date: '2026-11-15', document_number: '0000123',
  counterparty_name: 'Acme Ltd', description: 'Уеб разработка',
  status: 'confirmed', organization_id: gorg.id, // не са в whitelist → игнорират се
};
const meta = { category: 'Приходи от услуги', vat_comment: 'Доставка на услуга към ЕС', model: 'claude-sonnet-5-5' };

await as(V);
await fails('viewer cannot create AI draft', `select public.create_ai_draft($1,$2,$3)`, [org.id, fields, meta], 'not_allowed');

await as(M);
const [d] = await q(`select public.create_ai_draft($1,$2,$3,0.92,'claude-sonnet-5-5') id`, [org.id, fields, meta]);
const [draft] = await q(`select * from public.entries_and_documents where id=$1`, [d.id]);
ok('draft saved as ai_draft / source ai (never confirmed automatically)', draft.status === 'ai_draft' && draft.source === 'ai');
ok('non-whitelisted fields ignored (org/status)', draft.organization_id === org.id);
ok('BGN computed for draft (2500 EUR → 4889.58)', draft.amount_bgn === '4889.58');
ok('AI metadata + suggested fields stored', draft.ai_metadata.category === 'Приходи от услуги' && draft.ai_metadata.suggested_fields.document_number === '0000123');

const [vat0] = await q(`select calendar_year_total_eur t from public.get_vat_threshold_status($1, '2026-12-01')`, [org.id]);
ok('draft does NOT count toward VAT turnover', vat0.t === '0');

// guest: AI drafts don't use the 10 manual-entry slots
await su();
await db.query(`update public.profiles set ai_guest_used_count = 0 where id=$1`, [G]);
await as(G);
const [gd] = await q(`select public.create_ai_draft($1,$2,$3) id`, [gorg.id, { amount_eur: 10, entry_type: 'expense' }, {}]);
ok('guest can create AI draft', !!gd.id);
for (let i = 0; i < 10; i++) await db.query(`insert into public.entries_and_documents (organization_id, amount_eur) values ($1, 1)`, [gorg.id]);
ok('guest still has 10 manual slots next to the AI draft',
   (await q(`select count(*)::int n from public.entries_and_documents where organization_id=$1`, [gorg.id]))[0].n === 11);

// ---------------------------------------------------------------- review
await as(V);
await fails('viewer cannot confirm', `select public.review_ai_draft($1,'confirm')`, [d.id], 'not_allowed');
await as(S);
await fails('stranger cannot see draft', `select public.review_ai_draft($1,'confirm')`, [d.id], 'draft_not_found');

await as(M);
const [rv] = await q(`select public.review_ai_draft($1,'confirm',$2,$3) r`, [
  d.id,
  { ...fields, amount_original: 2600, amount_eur: 2600, amount_bgn: null, counterparty_name: 'Acme Limited' },
  { category: 'Приходи от услуги', account: '703' },
]);
ok('confirm returns corrected fields', JSON.stringify(rv.r.corrected_fields) === JSON.stringify(['amount_bgn', 'amount_eur', 'amount_original', 'counterparty_name']), JSON.stringify(rv.r));
const [conf] = await q(`select * from public.entries_and_documents where id=$1`, [d.id]);
ok('entry confirmed with corrections and BGN recomputed', conf.status === 'confirmed' && conf.amount_eur === '2600.00'
   && conf.amount_bgn === '5085.16' && conf.counterparty_name === 'Acme Limited' && conf.confirmed_by === M);
ok('review stored in ai_metadata', conf.ai_metadata.review.decision === 'confirmed' && conf.ai_metadata.review.account === '703');
const [ev] = await q(`select actor_id, metadata from public.audit_logs where action='ai_draft.confirmed' and entity_id=$1`, [d.id]);
ok('ai_draft.confirmed audited with actor', ev?.actor_id === M && ev.metadata.corrected_fields.includes('counterparty_name'));
const [vat1] = await q(`select calendar_year_total_eur t from public.get_vat_threshold_status($1, '2026-12-01')`, [org.id]);
ok('confirmed draft now counts toward VAT turnover', vat1.t === '2600.00');
await fails('cannot review twice', `select public.review_ai_draft($1,'reject')`, [d.id], 'draft_already_reviewed');
await fails('confirm without tax date for income fails', `select public.review_ai_draft(public.create_ai_draft($1,'{"entry_type":"income","amount_eur":5}','{}'),'confirm')`, [org.id], 'entries_confirmed_chk');

const [d2] = await q(`select public.create_ai_draft($1,$2,'{}') id`, [org.id, fields]);
await db.query(`select public.review_ai_draft($1,'reject','{}','{}','Дублиран документ')`, [d2.id]);
const [rej] = await q(`select status, rejection_reason from public.entries_and_documents where id=$1`, [d2.id]);
ok('reject marks draft rejected with reason', rej.status === 'rejected' && rej.rejection_reason === 'Дублиран документ');
ok('ai_draft.rejected audited', (await q(`select 1 from public.audit_logs where action='ai_draft.rejected' and entity_id=$1`, [d2.id])).length === 1);

// expired guest cannot review
await su();
await db.query(`update public.profiles set trial_started_at = now() - interval '15 days', trial_expires_at = now() - interval '1 minute' where id=$1`, [G]);
await as(G);
await fails('expired guest cannot confirm draft', `select public.review_ai_draft($1,'confirm')`, [gd.id], 'not_allowed');
await fails('expired guest cannot consume AI credit', `select public.consume_ai_credit($1)`, [gorg.id], 'trial_expired');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
