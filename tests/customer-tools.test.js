import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const sql = (name) => readFile(new URL(`../supabase/${name}`, import.meta.url), 'utf8');
const owner = '11111111-1111-4111-8111-111111111111';
const mechanic = '22222222-2222-4222-8222-222222222222';

test('customer tools: reminders, guide prices, booking progress, health checks and two-step login', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  async function as(user, role, action, claims = '') {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user || '']);
    await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
    await db.exec(`set role ${role}`);
    try { return await action(); }
    finally { await db.exec('reset role'); }
  }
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
  for (const file of ['setup.sql', 'booking-updates.sql', 'job-cards.sql', 'service-requests.sql', 'booking-slots.sql', 'job-photos.sql']) await db.exec(await sql(file));
  await db.query("insert into auth.users values ($1,'andy@example.com'), ($2,'mech@example.com')", [owner, mechanic]);
  await db.query('insert into public.app_admins values ($1)', [owner]);
  await db.exec(await sql('staff-access.sql'));
  await db.query("insert into public.staff (user_id, full_name, email, role, permissions) values ($1, 'Mech', 'mech@example.com', 'Mechanic', '{bookings_view,job_cards}')", [mechanic]);
  await db.exec(await sql('booking-contacts.sql'));
  await db.exec(await sql('owner-tools.sql'));
  await db.exec(await sql('feedback.sql'));
  const migration = await sql('customer-tools.sql');
  await db.exec(migration);
  await db.exec(migration);

  const soon = new Date(Date.now() + 100 * 86400000).toISOString().slice(0, 10);
  const one = async (user, role, query, params = []) => (await as(user, role, () => db.query(query, params))).rows[0];
  const signup = (patch = {}) => as(null, 'service_role', () => db.query('select public.add_reminder_signup($1)', [{ name: 'Sam', email: 'Sam@Example.com', phone: '', reg_no: 'ab12 cde', mot_due: soon, remind_mot: true, remind_service: false, consent: true, ...patch }]));

  await t.test('the public reaches nothing directly', async () => {
    await assert.rejects(as(null, 'anon', () => db.query("select public.add_reminder_signup('{}')")), /permission denied/);
    await assert.rejects(as(null, 'anon', () => db.query('select * from public.reminder_signups')), /permission denied/);
    await assert.rejects(as(null, 'anon', () => db.query("select public.health_check_by_token('00000000-0000-4000-8000-000000000000')")), /permission denied/);
    await assert.rejects(as(null, 'anon', () => db.query("select public.approve_health_check('00000000-0000-4000-8000-000000000000', '')")), /permission denied/);
    await assert.rejects(as(null, 'anon', () => db.query("select public.save_price_guide('[]')")), /permission denied/);
  });

  await t.test('reminder sign-ups are checked, tidied and updated rather than duplicated', async () => {
    await assert.rejects(signup({ consent: false }), /agree to us contacting you/);
    await assert.rejects(signup({ email: 'not-an-email' }), /valid email/);
    await assert.rejects(signup({ reg_no: '!' }), /registration/);
    await assert.rejects(signup({ remind_mot: false }), /MOT reminder, a service reminder or both/);
    await assert.rejects(signup({ mot_due: 'soon' }), /valid MOT due date/);
    await assert.rejects(signup({ mot_due: '2099-03-01' }), /check the MOT due date/);
    await signup();
    await signup({ name: 'Sam Jones', remind_service: true, mot_due: '' });
    const list = (await one(mechanic, 'authenticated', 'select public.list_reminder_signups() as l')).l;
    assert.equal(list.length, 1);
    assert.equal(list[0].reg_no, 'AB12CDE');
    assert.equal(list[0].email, 'sam@example.com');
    assert.equal(list[0].name, 'Sam Jones');
    assert.equal(list[0].mot_due, soon, 'a blank date keeps the one already saved');
    assert.equal(list[0].remind_service, true);
    await assert.rejects(as(mechanic, 'authenticated', () => db.query('select public.delete_reminder_signup($1)', [list[0].id])), /permission to remove/);
    await as(owner, 'authenticated', () => db.query('select public.delete_reminder_signup($1)', [list[0].id]));
    assert.equal((await one(owner, 'authenticated', 'select public.list_reminder_signups() as l')).l.length, 0);
  });

  await t.test('guide prices are set by admins and read by anyone', async () => {
    assert.deepEqual((await one(null, 'anon', 'select public.get_price_guide() as p')).p, []);
    await assert.rejects(as(mechanic, 'authenticated', () => db.query('select public.save_price_guide($1)', [[{ job: 'MOT', price: 45 }]])), /permission to change prices/);
    await assert.rejects(as(owner, 'authenticated', () => db.query('select public.save_price_guide($1)', [[{ job: 'MOT', price: 'cheap' }]])), /price in pounds for MOT/);
    await as(owner, 'authenticated', () => db.query('select public.save_price_guide($1)', [[{ job: ' MOT ', price: 45, note: 'Cars' }, { job: 'Interim service', price: 119.999 }]]));
    const prices = (await one(null, 'anon', 'select public.get_price_guide() as p')).p;
    assert.deepEqual(prices.map((item) => [item.job, Number(item.price), item.note]), [['MOT', 45, 'Cars'], ['Interim service', 120, '']]);
    await as(owner, 'authenticated', () => db.query("select public.save_price_guide('[]')"));
    assert.deepEqual((await one(null, 'anon', 'select public.get_price_guide() as p')).p, []);
  });

  await t.test('booking progress and the health check follow the job card', async () => {
    const booking = (await one(null, 'service_role', 'select public.book_online($1) as b', [{ first_name: 'James', last_name: 'Taylor', phone: '07700 900123', email: 'james@example.com', reg_no: 'XY12ABC', make: 'Ford', model: 'Focus', booking_date: '2099-01-07', booking_time: '10:30', service_type: 'Full service', customer_address: '1 High Street', customer_postcode: 'NP19 8JJ', privacy_accepted: true }])).b;
    const progress = async () => (await one(null, 'service_role', 'select public.booking_progress_by_token($1) as p', [booking.token])).p;
    assert.deepEqual(await progress(), { ready: false, health_check: false, approved_at: null });

    const card = { checks: { 40: 'repair', 9: 'advisory', 13: 'ok' }, photos: [{ path: 'job/1.jpg', stage: 'before' }], parts: [{ description: 'Pads', unit_cost: '50', qty: '1' }], additional_work: 'Front brake pads', qc_passed: true };
    await as(owner, 'authenticated', () => db.query('select public.save_job_card($1,$2)', [booking.job_id, card]));
    assert.equal((await progress()).ready, true);
    assert.equal((await progress()).health_check, true);

    const check = (await one(null, 'service_role', 'select public.health_check_by_token($1) as c', [booking.token])).c;
    assert.equal(check.reg_no, 'XY12ABC');
    assert.equal(check.first_name, 'James');
    assert.deepEqual(check.checks, { 40: 'repair', 9: 'advisory', 13: 'ok' });
    assert.equal(check.additional_work, 'Front brake pads');
    assert.equal(check.parts, undefined, 'prices never reach the customer');
    assert.equal(check.can_approve, true);

    const link = (await one(mechanic, 'authenticated', 'select public.health_check_link($1) as l', [booking.job_id])).l;
    assert.equal(link.token, booking.token);
    const approved = (await one(null, 'service_role', 'select public.approve_health_check($1, $2) as a', [booking.token, '  Please call first  '])).a;
    assert.equal(approved.reg_no, 'XY12ABC');
    const after = (await one(owner, 'authenticated', 'select public.health_check_link($1) as l', [booking.job_id])).l;
    assert.equal(after.approval.note, 'Please call first');
    assert.ok((await progress()).approved_at);

    await db.query("update public.jobs set status = 'Completed' where id = $1", [booking.job_id]);
    await assert.rejects(as(null, 'service_role', () => db.query('select public.approve_health_check($1, $2)', [booking.token, ''])), /can no longer be approved online/);
  });

  await t.test('staff with two-step login on must use it before anything is allowed', async () => {
    const allowed = (claims) => as(owner, 'authenticated', async () => (await db.query("select public.has_permission('admin') as ok")).rows[0].ok, claims);
    assert.equal(await allowed(''), true, 'not enrolled yet');
    await db.exec(`create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);`);
    await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')", [owner]);
    assert.equal(await allowed(''), true, 'a half-finished setup changes nothing');
    await db.query("update auth.mfa_factors set status = 'verified'");
    assert.equal(await allowed(JSON.stringify({ aal: 'aal1' })), false);
    assert.equal(await allowed(JSON.stringify({ aal: 'aal2' })), true);
    assert.equal(await as(mechanic, 'authenticated', async () => (await db.query("select public.has_permission('job_cards') as ok")).rows[0].ok, JSON.stringify({ aal: 'aal1' })), true, 'staff without it are unaffected');
  });
});
