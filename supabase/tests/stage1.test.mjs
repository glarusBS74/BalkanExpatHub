import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Тества миграцията за ЕТАП 1 в PGlite (Postgres в Node, без Docker).
// Пускане:  cd supabase/tests && npm install && npm test
// Прилагат се ВСИЧКИ миграции от supabase/migrations по ред на името.
const migrationsDir = process.argv[2] ?? fileURLToPath(new URL('../migrations/', import.meta.url));
const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
const db = new PGlite({ extensions: { pgcrypto } });

// --- Supabase-like stub ---
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema extensions;
  create table auth.users (id uuid primary key, email text, is_anonymous boolean default false,
                           raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, extensions, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- Без default privileges: новите Supabase проекти не дават автоматични права
  -- върху нови таблици, затова миграциите трябва да ги дават изрично.
`);

for (const f of migrationFiles) {
  await db.exec(readFileSync(join(migrationsDir, f), 'utf8'));
  console.log(`✔ migration applied: ${f}`);
}

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? '✔' : '✘'} ${name}${extra ? '  ' + extra : ''}`); };
const as = async (uid, role = 'authenticated') => {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  if (role) await db.exec(`set role ${role}`);
};
const su = async () => { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); };
const q = async (sql, p) => (await db.query(sql, p)).rows;
const fails = async (name, sql, p) => {
  try { await db.query(sql, p); ok(name, false, '(no error)'); }
  catch (e) { ok(name, true, `→ ${e.message}`); }
};

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const G = id(1), O = id(2), A = id(3), V = id(4), S = id(5), X = id(6), N = id(7), G2 = id(8);

await su();
await db.query(`insert into auth.users (id,email,is_anonymous) values ($1,null,true),($2,null,true)`, [G, G2]);
await db.query(`insert into auth.users (id,email,raw_user_meta_data) values
  ($1,'o@x.bg','{"full_name":"Owner"}'),($2,'a@x.bg','{"signup_role":"accountant"}'),($3,'v@x.bg','{}'),
  ($4,'s@x.bg','{"signup_role":"admin"}'),($5,'x@x.bg','{}'),($6,'n@x.bg','{}')`, [O, A, V, S, X, N]);
await db.query(`update public.profiles set role='admin' where id=$1`, [X]);

// --- profiles ---
let [g] = await q(`select * from public.profiles where id=$1`, [G]);
ok('guest profile created as guest', g.role === 'guest' && g.is_guest);
ok('guest trial = +14 days', Math.round((g.trial_expires_at - g.trial_started_at) / 864e5) === 14);
ok('signup_role accountant honored', (await q(`select role from public.profiles where id=$1`, [A]))[0].role === 'accountant');
ok('signup_role admin ignored', (await q(`select role from public.profiles where id=$1`, [S]))[0].role === 'expat_owner');

await as(O);
await fails('user cannot change own role', `update public.profiles set role='admin' where id=$1`, [O]);
await db.query(`update public.profiles set full_name='Owner 2' where id=$1`, [O]);
ok('user can update own full_name', (await q(`select full_name from public.profiles where id=$1`, [O]))[0].full_name === 'Owner 2');
ok('user sees only own profile (no shared org)', (await q(`select id from public.profiles`)).length === 1);

// --- guest AI credits ---
await as(G);
const c = [];
for (let i = 0; i < 3; i++) c.push((await q(`select public.consume_guest_ai_credit() r`))[0].r);
ok('guest AI credits 2,1,0', c.join() === '2,1,0');
await fails('4th guest AI call blocked', `select public.consume_guest_ai_credit()`);
await as(O);
await fails('non-guest cannot consume guest credits', `select public.consume_guest_ai_credit()`);

// --- guest org + entry ---
await as(G);
const [gorg] = await q(`insert into public.organizations (owner_id,name) values ($1,'Guest Co') returning *`, [G]);
ok('guest can create org (insert ... returning)', !!gorg && gorg.is_vat_registered === false
   && +gorg.vat_threshold_bgn === 100000 && +gorg.vat_threshold_eur === 51130 && gorg.base_currency === 'EUR');
ok('owner auto-added as member', (await q(`select role from public.organization_members where organization_id=$1`, [gorg.id]))[0]?.role === 'owner');
const [ge] = await q(`insert into public.entries_and_documents (organization_id, amount_bgn, tax_event_date)
                      values ($1, 1955.83, '2026-06-01') returning *`, [gorg.id]);
ok('amount_eur derived from BGN (1955.83 → 1000.00)', +ge.amount_eur === 1000 && ge.created_by === G && ge.status === 'ai_draft');

// --- owner org, members ---
await as(O);
const [org] = await q(`insert into public.organizations (owner_id,name,eik) values ($1,'Expat EOOD','123456789') returning id`, [O]);
await db.query(`insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'accountant'),($1,$3,'viewer')`, [org.id, A, V]);
await fails('owner cannot add a second owner', `insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'owner')`, [org.id, S]);
await fails('owner cannot transfer ownership via UPDATE', `update public.organizations set owner_id=$2 where id=$1`, [org.id, A]);
await fails('owner membership cannot be deleted', `delete from public.organization_members where organization_id=$1 and user_id=$2`, [org.id, O]);
await fails('owner cannot be demoted', `update public.organization_members set role='viewer' where organization_id=$1 and user_id=$2`, [org.id, O]);
ok('owner now sees member profiles', (await q(`select id from public.profiles`)).length === 3);

await as(A);
await fails('accountant cannot add members', `insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'viewer')`, [org.id, S]);
const [e1] = await q(`insert into public.entries_and_documents (organization_id, entry_type, amount_eur, tax_event_date, status)
                      values ($1,'income',30000,'2026-03-10','confirmed') returning *`, [org.id]);
ok('accountant confirms entry → confirmed_by/at set, BGN derived', e1.confirmed_by === A && !!e1.confirmed_at && +e1.amount_bgn === 58674.9);
await db.query(`insert into public.entries_and_documents (organization_id, amount_eur, tax_event_date, status) values
  ($1,15000,'2025-12-15','confirmed'),($1,99999,'2026-05-01','ai_draft'),($1,5000,'2025-01-10','confirmed')`, [org.id]);
await fails('confirmed income needs tax_event_date', `insert into public.entries_and_documents (organization_id, amount_eur, status) values ($1,1,'confirmed')`, [org.id]);
// От ЕТАП 3 owner/accountant могат да изтриват и потвърдени записи; одитът пази стария ред.
const [tmp] = await q(`insert into public.entries_and_documents (organization_id, amount_eur, tax_event_date, status)
                       values ($1, 10, '2026-02-01', 'confirmed') returning id`, [org.id]);
ok('accountant deletes confirmed entry, audit keeps old row',
   (await db.query(`delete from public.entries_and_documents where id=$1`, [tmp.id])).affectedRows === 1
   && (await q(`select 1 from public.audit_logs where entity_id=$1 and action='entries_and_documents.delete'
                and diff->'old'->>'amount_eur' = '10.00'`, [tmp.id])).length === 1);

await as(V);
ok('viewer reads entries', (await q(`select id from public.entries_and_documents`)).length === 4);
await fails('viewer cannot insert entry', `insert into public.entries_and_documents (organization_id, amount_eur) values ($1,1)`, [org.id]);
const upd = await db.query(`update public.entries_and_documents set description='x' where organization_id=$1`, [org.id]);
ok('viewer update affects 0 rows', upd.affectedRows === 0);

await as(S);
ok('stranger sees no orgs', (await q(`select id from public.organizations`)).length === 0);
ok('stranger sees no entries', (await q(`select id from public.entries_and_documents`)).length === 0);
ok('stranger gets no threshold row', (await q(`select * from public.get_vat_threshold_status($1,'2026-11-30')`, [org.id])).length === 0);

// --- VAT threshold ---
await as(A);
const [t] = await q(`select * from public.get_vat_threshold_status($1,'2026-11-30')`, [org.id]);
ok('calendar year 2026 = 30000 EUR', +t.calendar_year_total_eur === 30000, JSON.stringify({ cy: t.calendar_year_total_eur, r: t.rolling_12m_total_eur }));
ok('rolling 12m = 45000 EUR (incl. 2025-12-15, excl. 2025-01-10 and draft)', +t.rolling_12m_total_eur === 45000);
ok('alert at 80% (45000 ≥ 40904)', t.is_alert === true && t.is_exceeded === false);

// --- audit ---
ok('accountant sees org audit log', (await q(`select id from public.audit_logs where organization_id=$1`, [org.id])).length > 0);
await fails('audit log cannot be inserted by client', `insert into public.audit_logs (action) values ('x')`);
await as(V);
ok('viewer sees no org audit log', (await q(`select id from public.audit_logs where organization_id=$1`, [org.id])).length === 0);
await su();
await fails('audit log immutable even for superuser', `update public.audit_logs set action='x'`);
await as(A);
await db.query(`update public.entries_and_documents set description='edited' where id=$1`, [e1.id]);
const [al] = await q(`select diff from public.audit_logs where entity_id=$1 and action='entries_and_documents.update' order by id desc limit 1`, [e1.id]);
ok('audit diff contains only changed field', al && Object.keys(al.diff).join() === 'description', JSON.stringify(al?.diff));

// --- invites ---
const token = 'tok_' + 'a'.repeat(40);
const hash = createHash('sha256').update(token).digest('hex');
await as(O);
await db.query(`insert into public.invite_links (organization_id, created_by, token_hash, member_role) values ($1,$2,$3,'viewer')`, [org.id, O, hash]);
await as(A);
ok('accountant cannot see invites', (await q(`select id from public.invite_links`)).length === 0);
await as(G2);
await fails('guest cannot redeem invite', `select public.redeem_invite_link($1)`, [token]);
await as(S);
ok('stranger redeems invite', (await q(`select public.redeem_invite_link($1) r`, [token]))[0].r.status === 'redeemed');
ok('stranger is now viewer', (await q(`select role from public.organization_members where organization_id=$1 and user_id=$2`, [org.id, S]))[0]?.role === 'viewer');
ok('second redeem by same user is idempotent', (await q(`select public.redeem_invite_link($1) r`, [token]))[0].r.status === 'already_redeemed');
await as(N);
await fails('max_uses=1 exhausted for another user', `select public.redeem_invite_link($1)`, [token]);
await fails('wrong token rejected', `select public.redeem_invite_link('nope-nope-nope-nope')`);

// --- subscriptions ---
await su();
await db.query(`insert into public.subscriptions_addons (organization_id, kind, code) values ($1,'ai_pack','ai_pack_100')`, [org.id]);
await as(O);
ok('owner sees org add-on', (await q(`select id from public.subscriptions_addons`)).length === 1);
await fails('owner cannot create add-on directly', `insert into public.subscriptions_addons (organization_id, kind, code) values ($1,'plan','pro')`, [org.id]);
await as(A);
ok('accountant does not see billing', (await q(`select id from public.subscriptions_addons`)).length === 0);

// --- convert guest ---
await as(N);
await fails('authenticated cannot call convert_guest_to_member', `select public.convert_guest_to_member($1,$2)`, [G, N]);
await as(null, 'service_role');
const [cv] = await q(`select public.convert_guest_to_member($1,$2) r`, [G, N]);
ok('service_role converts guest', cv.r.status === 'converted' && cv.r.organizations === 1 && cv.r.entries === 1, JSON.stringify(cv.r));
ok('convert is idempotent', (await q(`select public.convert_guest_to_member($1,$2) r`, [G, N]))[0].r.status === 'already_converted');
await fails('cannot convert into another guest', `select public.convert_guest_to_member($1,$2)`, [G2, G]);
await su();
const [go] = await q(`select owner_id from public.organizations where id=$1`, [gorg.id]);
const gm = await q(`select user_id, role from public.organization_members where organization_id=$1`, [gorg.id]);
ok('guest org now owned by new user, single owner membership', go.owner_id === N && gm.length === 1 && gm[0].user_id === N && gm[0].role === 'owner');
ok('guest entry kept (no data loss)', (await q(`select created_by from public.entries_and_documents where id=$1`, [ge.id]))[0].created_by === N);
const [pg, pn] = [(await q(`select * from public.profiles where id=$1`, [G]))[0], (await q(`select * from public.profiles where id=$1`, [N]))[0]];
ok('profiles linked both ways', pg.converted_to_user_id === N && pn.converted_from_guest_id === G && !!pn.converted_at);
await as(G);
ok('converted guest loses access', (await q(`select id from public.organizations`)).length === 0);

// --- expired guest is read-only ---
await su();
await db.query(`update public.profiles set trial_started_at = now() - interval '15 days', trial_expires_at = now() - interval '1 day' where id=$1`, [G2]);
await as(G2);
await fails('expired guest cannot create org', `insert into public.organizations (owner_id,name) values ($1,'Late')`, [G2]);

// --- anonymous -> permanent (same id) ---
await su();
await db.query(`update auth.users set is_anonymous=false, email='g2@x.bg' where id=$1`, [G2]);
const [p2] = await q(`select role,is_guest,email,converted_at from public.profiles where id=$1`, [G2]);
ok('same-id upgrade flips guest → expat_owner', p2.role === 'expat_owner' && !p2.is_guest && p2.email === 'g2@x.bg' && !!p2.converted_at);

// --- anon role ---
await as(null, 'anon');
await fails('anon role cannot read profiles', `select * from public.profiles`);

// --- org delete cascade ---
await as(O);
await db.query(`delete from public.entries_and_documents where organization_id=$1 and status<>'confirmed'`, [org.id]);
await su();
await db.query(`delete from public.organizations where id=$1`, [org.id]);
ok('org delete cascades (members/entries gone, audit kept)',
   (await q(`select count(*)::int n from public.organization_members where organization_id=$1`, [org.id]))[0].n === 0
   && (await q(`select count(*)::int n from public.audit_logs where organization_id=$1`, [org.id]))[0].n > 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
