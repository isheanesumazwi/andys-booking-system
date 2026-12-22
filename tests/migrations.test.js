import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { allMigrations } from './sql.js';

test('migrations are named and written the way the Supabase GitHub integration needs', async () => {
  const migrations = await allMigrations();
  const versions = migrations.map(([file]) => file.split('_')[0]);
  for (const [file, text] of migrations) {
    assert.match(file, /^\d{14}_[a-z0-9_]+\.sql$/, `${file} needs a 14-digit timestamp and a snake_case name`);
    // The integration runs each file in its own transaction, so a file must not start or end one itself.
    assert.doesNotMatch(text, /^\s*(begin|commit)\s*;\s*$/im, `${file} must not contain BEGIN or COMMIT`);
  }
  assert.equal(new Set(versions).size, versions.length, 'every timestamp is unique');
  // These four are already recorded in the live project's migration history, so their timestamps must never change.
  for (const version of ['20261026160223', '20261026204513', '20261102141652', '20261222221545']) assert.ok(versions.includes(version), `${version} is missing`);
});

test('a fresh database builds by running every migration once, in filename order', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema storage;
    create table auth.users(id uuid primary key, email text);
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `);
  for (const [file, text] of await allMigrations()) {
    await assert.doesNotReject(db.exec(text), `${file} failed on a fresh database`);
  }
  const functions = (await db.query("select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'")).rows.map((row) => row.proname);
  for (const name of ['book_online', 'get_booking_settings', 'published_reviews', 'get_price_guide', 'health_check_by_token', 'mfa_satisfied']) assert.ok(functions.includes(name), `${name} was not created`);
  const settings = (await db.query('select public.get_booking_settings() as s')).rows[0].s;
  assert.deepEqual(settings.open_days, [3, 4]);
});
