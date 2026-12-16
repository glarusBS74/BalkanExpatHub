import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Общ тестов harness: Postgres (PGlite) със Supabase-подобни роли, auth.uid()
// и всички миграции от supabase/migrations. Без default privileges — като
// новите Supabase проекти.
export async function createDb(migrationsDir = process.argv[2] ?? fileURLToPath(new URL('../migrations/', import.meta.url))) {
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
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) await db.exec(readFileSync(join(migrationsDir, f), 'utf8'));
  console.log(`✔ ${files.length} migrations applied`);

  let pass = 0;
  let fail = 0;
  const ok = (name, cond, extra = '') => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✔' : '✘'} ${name}${extra ? '  ' + extra : ''}`);
  };
  const as = async (uid, role = 'authenticated') => {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
    if (role) await db.exec(`set role ${role}`);
  };
  const su = () => as(null, null);
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  const fails = async (name, sql, p, expect) => {
    try {
      await db.query(sql, p);
      ok(name, false, '(no error)');
    } catch (e) {
      ok(name, !expect || e.message.includes(expect), `→ ${e.message}`);
    }
  };
  const done = () => {
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  };
  const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

  return { db, ok, as, su, q, fails, done, id };
}
