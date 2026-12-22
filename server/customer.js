import { connection, passedSecurityCheck, rpc, UserError } from './bookings.js';
import { workshopInbox } from './mail.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value, limit) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');

function failure(err, label, message) {
  if (err instanceof UserError) return { status: err.status, body: { error: err.message } };
  console.error(`${label} failed: ${err.message}`);
  return { status: 502, body: { error: message } };
}

// MOT and service reminder sign-ups from the website.
export async function signUpForReminders(method, body, env, { fetcher = fetch } = {}) {
  if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed.' } };
  const { url, serviceKey } = connection(env);
  if (!url || !serviceKey) return { status: 503, body: { error: 'Reminders are not set up yet. Please call or email the workshop.' } };
  // People never see the trap field, so anything typed in it came from a bot.
  if (typeof body?.company === 'string' && body.company.trim()) return { status: 200, body: { ok: true } };
  const details = {
    name: text(body?.name, 80), email: text(body?.email, 254), phone: text(body?.phone, 25), reg_no: text(body?.reg_no, 10),
    mot_due: /^\d{4}-\d{2}-\d{2}$/.test(body?.mot_due || '') ? body.mot_due : '',
    remind_mot: body?.remind_mot === true, remind_service: body?.remind_service === true, consent: body?.consent === true,
  };
  try {
    if (!details.consent) throw new UserError('Please agree to us contacting you about reminders.');
    if (!(await passedSecurityCheck(body?.turnstile_token, env, fetcher))) throw new UserError('Please complete the security check and try again.');
    await rpc(url, serviceKey, 'add_reminder_signup', { p_details: details }, fetcher);
    return { status: 200, body: { ok: true } };
  } catch (err) { return failure(err, 'Reminder sign-up', 'Your sign-up could not be saved. Please try again later.'); }
}

// Storage links that let the customer see their inspection photos for an hour, without opening the bucket to the public.
async function signedPhotos(url, serviceKey, photos, fetcher) {
  const usable = (Array.isArray(photos) ? photos : []).filter((photo) => typeof photo?.path === 'string' && /^[\w./-]{1,300}$/.test(photo.path) && !photo.path.includes('..')).slice(0, 24);
  if (!usable.length) return [];
  const response = await fetcher(`${url}/storage/v1/object/sign/job-photos`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 3600, paths: usable.map((photo) => photo.path) }),
  });
  if (!response.ok) return [];
  const data = await response.json().catch(() => []);
  return usable.map((photo, index) => ({ stage: photo.stage === 'after' ? 'after' : 'before', url: data[index]?.signedURL ? `${url}/storage/v1${data[index].signedURL}` : '' })).filter((photo) => photo.url);
}

// The customer's vehicle health check: results, photos and recommended work, with an approve button.
export async function vehicleHealthCheck(method, token, body, env, { fetcher = fetch, send = null, site = '' } = {}) {
  if (method !== 'GET' && method !== 'POST') return { status: 405, body: { error: 'Method not allowed.' } };
  const { url, serviceKey } = connection(env);
  if (!url || !serviceKey) return { status: 503, body: { error: 'Health checks are not set up yet. Please call the workshop.' } };
  const key = method === 'GET' ? token : body?.token;
  if (typeof key !== 'string' || !UUID.test(key)) return { status: 404, body: { error: 'This health check link is not valid.' } };
  try {
    if (method === 'GET') {
      const check = await rpc(url, serviceKey, 'health_check_by_token', { p_token: key }, fetcher);
      if (!check) return { status: 404, body: { error: 'This health check link is not valid.' } };
      const { photos, ...rest } = check;
      return { status: 200, body: { check: { ...rest, photos: await signedPhotos(url, serviceKey, photos, fetcher) } } };
    }
    if (body.action !== 'approve') throw new UserError('Unknown action.');
    const note = text(body.note, 500);
    const booking = await rpc(url, serviceKey, 'approve_health_check', { p_token: key, p_note: note }, fetcher);
    const to = workshopInbox(env);
    if (send && to) {
      try {
        await send({ to, subject: `Work approved: ${booking.reg_no}`, text: [`${booking.first_name || 'The customer'} approved the recommended work on ${booking.reg_no} (${[booking.make, booking.model].filter(Boolean).join(' ')}).`, note ? `Their note: ${note}` : '', '', `Open the job in the dashboard${site ? `: ${site}/admin` : '.'}`].filter((line, index) => line || index > 1).join('\n') });
      } catch (err) { console.error(`Email failed: ${err.message}`); }
    }
    return { status: 200, body: { ok: true, approved_at: new Date().toISOString() } };
  } catch (err) { return failure(err, 'Health check', 'The health check is unavailable right now. Please call the workshop.'); }
}
