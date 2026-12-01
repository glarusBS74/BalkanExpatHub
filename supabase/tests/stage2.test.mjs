import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// ЕТАП 2: лимити за гост (10 ръчни записа, source='manual' от клиента).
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
const G = id(1), M = id(2), N = id(3);

await su();
await db.query(`insert into auth.users (id,is_anonymous) values ($1,true)`, [G]);
await db.query(`insert into auth.users (id,email) values ($1,'m@x.bg'),($2,'n@x.bg')`, [M, N]);
ok('guest_manual_entry_limit defaults to 10',
   (await q(`select guest_manual_entry_limit l from public.profiles where id=$1`, [G]))[0].l === 10);

// --- guest: 10 manual entries, 11th blocked ---
await as(G);
const [org] = await q(`insert into public.organizations (owner_id,name) values ($1,'Guest') returning id`, [G]);
for (let i = 1; i <= 10; i++) {
  await db.query(`insert into public.entries_and_documents (organization_id, amount_eur, tax_event_date, status)
                  values ($1, $2, current_date, 'confirmed')`, [org.id, i * 10]);
}
ok('guest inserted 10 manual entries', (await q(`select count(*)::int n from public.entries_and_documents`))[0].n === 10);
await fails('11th manual entry blocked',
  `insert into public.entries_and_documents (organization_id, amount_eur, tax_event_date) values ($1,1,current_date)`,
  [org.id], 'guest_entry_limit_reached');
await fails('client cannot bypass limit with source=ai',
  `insert into public.entries_and_documents (organization_id, amount_eur, source) values ($1,1,'ai')`,
  [org.id], 'guest_entry_limit_reached');

// --- backend (service_role) may add AI drafts beyond the manual limit ---
await as(null, 'service_role');
const [ai] = await q(`insert into public.entries_and_documents (organization_id, source, status, amount_eur)
                      values ($1,'ai','ai_draft',5) returning source`, [org.id]);
ok('service_role can insert source=ai draft', ai.source === 'ai');

// --- member: no manual limit, source forced to manual ---
await as(M);
const [morg] = await q(`insert into public.organizations (owner_id,name) values ($1,'Member') returning id`, [M]);
for (let i = 0; i < 12; i++) {
  await db.query(`insert into public.entries_and_documents (organization_id, amount_eur) values ($1, 1)`, [morg.id]);
}
ok('registered user is not limited (12 entries)',
   (await q(`select count(*)::int n from public.entries_and_documents where organization_id=$1`, [morg.id]))[0].n === 12);
const [forced] = await q(`insert into public.entries_and_documents (organization_id, amount_eur, source)
                          values ($1,1,'ai') returning source`, [morg.id]);
ok('client source=ai is forced to manual', forced.source === 'manual');

// --- guest still reads data; conversion keeps all 11 entries ---
await as(null, 'service_role');
const [cv] = await q(`select public.convert_guest_to_member($1,$2) r`, [G, N]);
ok('conversion moves guest entries', cv.r.entries === 10, JSON.stringify(cv.r));
await as(N);
ok('new member sees all guest data (10 manual + 1 ai)',
   (await q(`select count(*)::int n from public.entries_and_documents where organization_id=$1`, [org.id]))[0].n === 11);
await db.query(`insert into public.entries_and_documents (organization_id, amount_eur) values ($1, 1)`, [org.id]);
ok('after conversion the manual limit no longer applies', true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
