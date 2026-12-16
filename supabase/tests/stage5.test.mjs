import { createDb } from './harness.mjs';

// ЕТАП 5: rate limiting (само бекенд) и create_ai_draft с път до файл.
const { db, ok, as, su, q, fails, done, id } = await createDb();
const M = id(1), S = id(2);

await su();
await db.query(`insert into auth.users (id,email) values ($1,'m@x.bg'),($2,'s@x.bg')`, [M, S]);

// --- rate limiting ---
await as(null, 'service_role');
const hits = [];
for (let i = 0; i < 4; i++) hits.push((await q(`select public.rate_limit_hit('ip:abc', 3, 3600) r`))[0].r);
ok('limit 3 per window: 3 allowed, 4th blocked', hits.join() === 'true,true,true,false');
ok('different key has its own counter', (await q(`select public.rate_limit_hit('ip:def', 3, 3600) r`))[0].r === true);
await fails('invalid args rejected', `select public.rate_limit_hit('x', 0, 60)`, [], 'invalid_rate_limit_args');

await as(M);
await fails('client cannot call rate_limit_hit', `select public.rate_limit_hit('ip:abc', 1000, 60)`, [], 'permission denied');
await fails('client cannot read rate_limits', `select * from public.rate_limits`, [], 'permission denied');

// --- create_ai_draft with file path ---
const [org] = await q(`insert into public.organizations (owner_id,name) values ($1,'Docs EOOD') returning id`, [M]);
const path = `${org.id}/11111111-2222-3333-4444-555555555555.pdf`;
const [d] = await q(`select public.create_ai_draft($1,'{"amount_eur":10}','{}',0.9,'m',$2) id`, [org.id, path]);
ok('draft stores file_path', (await q(`select file_path from public.entries_and_documents where id=$1`, [d.id]))[0].file_path === path);
ok('old 5-argument call still works', !!(await q(`select public.create_ai_draft($1,'{}','{}',0.5,'m') id`, [org.id]))[0].id);
await fails('file outside the org folder rejected', `select public.create_ai_draft($1,'{}','{}',null,null,'other-org/x.pdf')`, [org.id], 'invalid_file_path');
await fails('path traversal rejected', `select public.create_ai_draft($1,'{}','{}',null,null,$2)`, [org.id, `${org.id}/../x.pdf`], 'invalid_file_path');

await as(S);
await fails('non-member still cannot create draft', `select public.create_ai_draft($1,'{}','{}')`, [org.id], 'not_allowed');

done();
