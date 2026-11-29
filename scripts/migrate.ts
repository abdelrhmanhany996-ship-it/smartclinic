import './env';
import fs from 'fs';
import path from 'path';
import { pool } from '../lib/db';

async function main() {
  if (process.argv.includes('--reset')) {
    await pool.query('drop schema public cascade; create schema public;');
    console.log('schema reset');
  }
  await pool.query('create table if not exists _migrations(name text primary key, applied_at timestamptz default now())');
  const dir = path.join(process.cwd(), 'db/migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    const done = await pool.query('select 1 from _migrations where name=$1', [f]);
    if (done.rowCount) continue;
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await c.query('insert into _migrations(name) values($1)', [f]); await c.query('commit');
      console.log('applied', f);
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
  // Every table must have RLS on (deny-all for the Supabase Data API roles) — also covers tables added by later migrations.
  await pool.query(`do $$ declare t record; begin for t in select tablename from pg_tables where schemaname='public' loop execute format('alter table public.%I enable row level security', t.tablename); end loop; end $$;`);
  const bad = await pool.query(`select tablename from pg_tables where schemaname='public' and not rowsecurity`);
  if (bad.rowCount) throw new Error('RLS is off for: ' + bad.rows.map((r) => r.tablename).join(', '));
  const exposed = await pool.query(`select grantee, table_name from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated') limit 5`);
  if (exposed.rowCount) throw new Error('Data API roles still have grants: ' + JSON.stringify(exposed.rows));
  console.log('security check: RLS enabled on all tables, no anon/authenticated grants');
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
