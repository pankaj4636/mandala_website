#!/usr/bin/env node
/**
 * Applies every migration in supabase/migrations, runs behavioural checks, then seed.sql, to an in-memory
 * Postgres (PGlite) with minimal Supabase stubs: anon/authenticated/service_role roles,
 * auth.users, auth.uid() and auth.jwt(). Catches SQL errors without Docker.
 * Usage: node scripts/test-migrations.mjs [--no-seed]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';

const dir = 'supabase/migrations';
const db = new PGlite({ extensions: { citext } });

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_app_meta_data jsonb default '{}');
  create or replace function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create or replace function auth.uid() returns uuid language sql stable as
    $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text,
    name text, owner uuid);
  alter table storage.objects enable row level security;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

await db.exec(SUPABASE_STUBS);

const files = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort();
for (const f of files) {
  try {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
    console.log(`✓ ${f}`);
  } catch (err) {
    console.error(`✗ ${f}\n  ${err.message}`);
    process.exit(1);
  }
}

// Behavioural checks (RLS etc.) run on the empty schema, before the seed.
if (existsSync('scripts/test-migrations.checks.mjs')) {
  const { default: checks } = await import('./test-migrations.checks.mjs');
  await checks(db);
}

if (!process.argv.includes('--no-seed') && existsSync('supabase/seed.sql')) {
  try {
    await db.exec(readFileSync('supabase/seed.sql', 'utf8'));
    console.log('✓ seed.sql');
  } catch (err) {
    console.error(`✗ seed.sql\n  ${err.message}`);
    process.exit(1);
  }
}

const { rows } = await db.query(
  `select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
);
console.log(`public tables: ${rows[0].n}`);

await db.close();
