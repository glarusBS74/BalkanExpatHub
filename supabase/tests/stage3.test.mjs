import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// ЕТАП 3: изтриване на записи (роли/гост), одит на CRUD и log_audit_event.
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
const O = id(1), V = id(2), S = id(3), G = id(4);

await su();
await db.query(`insert into auth.users (id,email) values ($1,'o@x.bg'),($2,'v@x.bg'),($3,'s@x.bg')`, [O, V, S]);
await db.query(`insert into auth.users (id,is_anonymous) values ($1,true)`, [G]);

await as(O);
const [org] = await q(`insert into public.organizations (owner_id,name) values ($1,'VAT Co') returning id`, [O]);
await db.query(`insert into public.organization_members (organization_id,user_id,role) values ($1,$2,'viewer')`, [org.id, V]);
const [e] = await q(`insert into public.entries_and_documents (organization_id, amount_eur, tax_event_date, status, counterparty_name)
                     values ($1, 1000, '2026-06-01', 'confirmed', 'Acme') returning id`, [org.id]);

// --- edit is audited with field diff ---
await db.query(`update public.entries_and_documents set amount_eur = 1500, amount_bgn = null where id=$1`, [e.id]);
const [upd] = await q(`select diff from public.audit_logs where entity_id=$1 and action='entries_and_documents.update'`, [e.id]);
ok('edit audited with old/new amounts', upd?.diff?.amount_eur?.old === 1000 && upd?.diff?.amount_eur?.new === 1500,
   JSON.stringify(upd?.diff?.amount_eur));
ok('BGN recalculated on edit (1500 EUR → 2933.75 BGN)',
   (await q(`select amount_bgn from public.entries_and_documents where id=$1`, [e.id]))[0].amount_bgn === '2933.75');

// --- delete rules ---
await as(V);
ok('viewer cannot delete (0 rows)', (await db.query(`delete from public.entries_and_documents where id=$1`, [e.id])).affectedRows === 0);
await as(S);
ok('stranger cannot delete (0 rows)', (await db.query(`delete from public.entries_and_documents where id=$1`, [e.id])).affectedRows === 0);
await as(O);
ok('owner deletes confirmed entry', (await db.query(`delete from public.entries_and_documents where id=$1`, [e.id])).affectedRows === 1);
const [del] = await q(`select actor_id, diff from public.audit_logs where entity_id=$1 and action='entries_and_documents.delete'`, [e.id]);
ok('delete audited with actor and full old row', del?.actor_id === O && del?.diff?.old?.counterparty_name === 'Acme');

// --- log_audit_event ---
await as(O);
const [ev] = await q(`select public.log_audit_event('report.exported', $1, '{"format":"csv","rows":3}') id`, [org.id]);
ok('log_audit_event writes report.exported', Number(ev.id) > 0);
await fails('unknown audit action rejected', `select public.log_audit_event('entries.wipe_all', $1)`, [org.id], 'audit_action_not_allowed');
await as(S);
await fails('non-member cannot log for org', `select public.log_audit_event('report.exported', $1)`, [org.id], 'not_a_member');
await as(null, 'anon');
await fails('anon cannot call log_audit_event', `select public.log_audit_event('report.exported')`, [], 'permission denied');

// --- guest: delete frees a slot within the 10-entry limit; expired guest cannot delete ---
await as(G);
const [gorg] = await q(`insert into public.organizations (owner_id,name) values ($1,'G') returning id`, [G]);
const ids = [];
for (let i = 0; i < 10; i++) {
  ids.push((await q(`insert into public.entries_and_documents (organization_id, amount_eur) values ($1, 1) returning id`, [gorg.id]))[0].id);
}
await fails('guest 11th entry blocked', `insert into public.entries_and_documents (organization_id, amount_eur) values ($1, 1)`, [gorg.id], 'guest_entry_limit_reached');
ok('guest can delete own entry', (await db.query(`delete from public.entries_and_documents where id=$1`, [ids[0]])).affectedRows === 1);
await db.query(`insert into public.entries_and_documents (organization_id, amount_eur) values ($1, 1)`, [gorg.id]);
ok('after delete guest is back at 10/10', (await q(`select count(*)::int n from public.entries_and_documents where organization_id=$1`, [gorg.id]))[0].n === 10);
await su();
await db.query(`update public.profiles set trial_started_at = now() - interval '15 days', trial_expires_at = now() - interval '1 minute' where id=$1`, [G]);
await as(G);
ok('expired guest cannot delete (0 rows)', (await db.query(`delete from public.entries_and_documents where id=$1`, [ids[1]])).affectedRows === 0);
ok('expired guest cannot edit (0 rows)', (await db.query(`update public.entries_and_documents set description='x' where id=$1`, [ids[1]])).affectedRows === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
