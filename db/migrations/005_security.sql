-- Security hardening
-- 1) Session revocation: bump to invalidate every issued session of a user (password change/reset, disable)
alter table users add column token_version int not null default 0;

-- 2) Shared rate-limit counters (works across serverless instances)
create table rate_limits (
  key text primary key,
  count int not null,
  reset_at timestamptz not null
);
create index on rate_limits(reset_at);

-- 3) Supabase exposes every table in "public" through its Data API (PostgREST) to the anon/authenticated roles.
--    This app talks to Postgres directly with the owner role, so lock the Data API out completely:
--    RLS on (no policies = deny all) and no grants for the API roles.
do $$
declare t record; r text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke all on sequences from %I', r);
      execute format('alter default privileges in schema public revoke all on functions from %I', r);
    end if;
  end loop;
end $$;
