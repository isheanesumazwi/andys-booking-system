import test from 'node:test';
import assert from 'node:assert/strict';
import { manageBooking } from '../server/bookings.js';
import { signUpForReminders, vehicleHealthCheck } from '../server/customer.js';
import { businessData } from '../src/business.js';
import { headTags, pageMeta } from '../src/seo.js';
import { DEFAULT_SETTINGS, motState, openStatus, workshopNow } from '../src/utils.js';

const env = { VITE_SUPABASE_URL: 'https://db.example', VITE_SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', GMAIL_USER: 'andy@example.com' };
const token = '6f1c2a54-7b7e-4c3a-9d0e-1a2b3c4d5e6f';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function fakeDatabase(routes) {
  const calls = [];
  const fetcher = async (url, options) => {
    const name = String(url).includes('/rpc/') ? String(url).split('/rpc/')[1] : String(url);
    calls.push({ name, key: options?.headers?.apikey, body: options?.body ? JSON.parse(options.body) : null });
    return routes[name] ? routes[name](options) : json({ code: 'PGRST202', message: 'missing' }, 404);
  };
  return { fetcher, calls };
}

test('reminder sign-ups need consent, pass the spam checks and use the service key', async () => {
  const { fetcher, calls } = fakeDatabase({ add_reminder_signup: () => json(null) });
  const body = { name: ' Sam ', email: 'sam@example.com', reg_no: 'AB12CDE', mot_due: '2027-03-01', remind_mot: true, consent: true, extra: 'x' };
  assert.equal((await signUpForReminders('POST', { ...body, consent: false }, env, { fetcher })).status, 400);
  assert.equal((await signUpForReminders('POST', { ...body, company: 'Spam Ltd' }, env, { fetcher })).status, 200);
  assert.equal(calls.length, 0, 'nothing is saved for bots or without consent');
  const result = await signUpForReminders('POST', body, env, { fetcher });
  assert.equal(result.status, 200);
  assert.equal(calls[0].key, 'service');
  assert.equal(calls[0].body.p_details.name, 'Sam');
  assert.equal(calls[0].body.p_details.extra, undefined);
  assert.equal((await signUpForReminders('GET', null, env, { fetcher })).status, 405);
  assert.equal((await signUpForReminders('POST', body, { ...env, SUPABASE_SERVICE_ROLE_KEY: '' }, { fetcher })).status, 503);
});

test('the health check signs photo links and never passes storage paths through', async () => {
  const { fetcher, calls } = fakeDatabase({
    health_check_by_token: () => json({ reg_no: 'AB12CDE', checks: { 40: 'repair' }, photos: [{ path: 'job/1.jpg', stage: 'before' }, { path: '../secret', stage: 'after' }] }),
    'https://db.example/storage/v1/object/sign/job-photos': () => json([{ path: 'job/1.jpg', signedURL: '/object/sign/job-photos/job/1.jpg?token=abc' }]),
  });
  const result = await vehicleHealthCheck('GET', token, null, env, { fetcher });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.check.photos, [{ stage: 'before', url: 'https://db.example/storage/v1/object/sign/job-photos/job/1.jpg?token=abc' }]);
  assert.deepEqual(calls.find((call) => call.name.includes('storage')).body.paths, ['job/1.jpg'], 'unsafe paths are dropped before signing');
  assert.equal((await vehicleHealthCheck('GET', 'not-a-token', null, env, { fetcher })).status, 404);
});

test('approving the health check records it and tells the workshop', async () => {
  const { fetcher, calls } = fakeDatabase({ approve_health_check: () => json({ reg_no: 'AB12CDE', make: 'Ford', model: 'Focus', first_name: 'James' }) });
  const sent = [];
  const result = await vehicleHealthCheck('POST', null, { token, action: 'approve', note: ' Call me first ' }, env, { fetcher, send: async (m) => sent.push(m), site: 'https://garage.example' });
  assert.equal(result.status, 200);
  assert.deepEqual(calls[0].body, { p_token: token, p_note: 'Call me first' });
  assert.equal(sent[0].to, 'andy@example.com');
  assert.match(sent[0].subject, /Work approved: AB12CDE/);
  assert.match(sent[0].text, /Call me first/);
  assert.equal((await vehicleHealthCheck('POST', null, { token, action: 'delete' }, env, { fetcher })).status, 400);
});

test('the booking page adds progress when customer-tools.sql is installed, and works without it', async () => {
  const booking = { job_id: 7, status: 'In Progress', reg_no: 'AB12CDE' };
  const withProgress = fakeDatabase({ booking_by_token: () => json(booking), booking_progress_by_token: () => json({ ready: true, health_check: true, approved_at: null }) });
  assert.deepEqual((await manageBooking('GET', token, null, env, { fetcher: withProgress.fetcher })).body.booking, { ...booking, ready: true, health_check: true, approved_at: null });
  const without = fakeDatabase({ booking_by_token: () => json(booking) });
  assert.deepEqual((await manageBooking('GET', token, null, env, { fetcher: without.fetcher })).body.booking, booking);
});

test('the opening badge reads the workshop clock', () => {
  const at = (iso) => openStatus(DEFAULT_SETTINGS, new Date(iso));
  // 23 Dec 2026 is a Wednesday. December is GMT, so UTC is London time.
  assert.deepEqual(at('2026-12-23T11:00:00Z'), { open: true, text: 'Open now until 5:30pm' });
  assert.equal(at('2026-12-23T09:00:00Z').text, 'Opens today at 10:30am');
  assert.equal(at('2026-12-23T18:00:00Z').text, 'Opens tomorrow at 10:30am');
  assert.equal(at('2026-12-24T18:00:00Z').text, 'Opens Wednesday at 10:30am');
  assert.equal(at('2026-12-21T12:00:00Z').text, 'Opens Wednesday at 10:30am');
  // Summer time: 10:00 UTC is 11:00 in London.
  assert.equal(workshopNow(new Date('2026-07-01T10:00:00Z')).time, '11:00');
  assert.equal(openStatus({ ...DEFAULT_SETTINGS, closed_dates: ['2026-12-23'] }, new Date('2026-12-23T11:00:00Z')).text, 'Opens tomorrow at 10:30am');
});

test('MOT wording after a number-plate check', () => {
  assert.equal(motState('2027-03-01', '2026-12-22').tone, 'ok');
  assert.match(motState('2027-03-01', '2026-12-22').text, /MOT valid until 1 March 2027/);
  assert.equal(motState('2027-01-09', '2026-12-22').text, 'MOT due in 18 days, on 9 January 2027');
  assert.equal(motState('2026-12-23', '2026-12-22').text, 'MOT due in 1 day, on 23 December 2026');
  assert.equal(motState('2026-12-22', '2026-12-22').text, 'MOT due today');
  assert.equal(motState('2026-11-01', '2026-12-22').tone, 'expired');
  assert.equal(motState(null).tone, 'unknown');
});

test('each page has its own title, description and canonical address', () => {
  const titles = ['/', '/book', '/help', '/privacy', '/admin', '/manage'].map((path) => pageMeta(path).title);
  assert.equal(new Set(titles).size, titles.length);
  const descriptions = ['/', '/book', '/help', '/privacy'].map((path) => pageMeta(path).description);
  assert.equal(new Set(descriptions).size, descriptions.length);
  assert.equal(pageMeta('/about').canonical, '/help');
  assert.equal(pageMeta('/help/').canonical, '/help');
  const home = headTags('/', 'https://garage.example');
  assert.match(home, /<link rel="canonical" href="https:\/\/garage\.example\/" \/>/);
  assert.match(home, /"@type":"AutoRepair"/);
  assert.doesNotMatch(headTags('/privacy', 'https://garage.example'), /ld\+json/);
  const admin = headTags('/admin', 'https://garage.example');
  assert.match(admin, /noindex/);
  assert.doesNotMatch(admin, /canonical/);
});

test('the AutoRepair listing has the address, phone and opening hours, and leaves out unset placeholders', () => {
  const data = businessData('https://garage.example', { ...DEFAULT_SETTINGS, open_days: [4, 3] });
  assert.equal(data['@type'], 'AutoRepair');
  assert.equal(data.address.postalCode, 'NP19 8JJ');
  assert.equal(data.telephone, '+447915392353');
  assert.deepEqual(data.openingHoursSpecification[0], { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Wednesday', 'Thursday'], opens: '10:30', closes: '17:30' });
  assert.equal(data.geo, undefined);
});
