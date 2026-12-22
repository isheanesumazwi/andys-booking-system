import { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle2, LoaderCircle, Mail, MessageCircle, Send, Trash2 } from 'lucide-react';
import supabase from './supabaseClient.js';
import { Field, Turnstile, TURNSTILE_SITE_KEY } from './BookingFields.jsx';
import { Dialog, Notice, Spinner } from './ui.jsx';
import { dateLabel, normalizeRegistration, validEmail, validRegistration, whatsappLink, WORKSHOP } from './utils.js';

function ReminderDialog({ reg = '', motDue = '', onClose }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', reg_no: reg, mot_due: motDue, remind_mot: true, remind_service: false, consent: false });
  const [company, setCompany] = useState('');
  const [token, setToken] = useState('');
  const [tokenKey, setTokenKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const set = (key, value) => { setError(''); setForm((current) => ({ ...current, [key]: value })); };

  async function submit(event) {
    event.preventDefault();
    if (!form.name.trim()) { setError('Please enter your name.'); return; }
    if (!validEmail(form.email)) { setError('Please enter a valid email address.'); return; }
    if (!validRegistration(form.reg_no)) { setError('Please enter a registration with 2-8 letters or numbers.'); return; }
    if (!form.remind_mot && !form.remind_service) { setError('Choose an MOT reminder, a service reminder or both.'); return; }
    if (!form.consent) { setError('Please agree to us contacting you about reminders.'); return; }
    if (TURNSTILE_SITE_KEY && !token) { setError('Please complete the security check.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, reg_no: normalizeRegistration(form.reg_no), company, turnstile_token: token }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Please try again.');
      setDone(true);
    } catch (err) {
      setError(`Your sign-up could not be saved: ${err.message}`);
      if (TURNSTILE_SITE_KEY) { setToken(''); setTokenKey((value) => value + 1); }
    } finally { setBusy(false); }
  }

  return <Dialog title={done ? "You're signed up" : 'MOT and service reminders'} onClose={onClose} className="small-dialog">
    {done ? <div className="dialog-done" role="status">
      <CheckCircle2 size={36} aria-hidden="true" />
      <p>We'll get in touch {form.mot_due && form.remind_mot ? `before your MOT is due on ${dateLabel(form.mot_due)}` : 'when your car is due'}.</p>
      <p className="muted">To stop reminders, reply to any of our emails or call us.</p>
      <button type="button" className="button button-primary" onClick={onClose}>Close</button>
    </div> : <form onSubmit={submit} noValidate className="dialog-form">
      <p className="dialog-intro">We'll email you a few weeks before your MOT or service is due. No marketing, and you can stop at any time.</p>
      <Field label="Your name"><input autoComplete="given-name" maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
      <Field label="Email"><input type="email" inputMode="email" autoComplete="email" maxLength={254} value={form.email} onChange={(e) => set('email', e.target.value)} /></Field>
      <Field label="Phone (optional)" hint="Only if you'd like a WhatsApp or text reminder too."><input type="tel" inputMode="tel" autoComplete="tel" maxLength={25} value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
      <div className="two-columns">
        <Field label="Registration"><input maxLength={10} autoCapitalize="characters" autoComplete="off" value={form.reg_no} onChange={(e) => set('reg_no', e.target.value.toUpperCase())} /></Field>
        <Field label="MOT due (optional)"><input type="date" value={form.mot_due} onChange={(e) => set('mot_due', e.target.value)} /></Field>
      </div>
      <fieldset className="check-group"><legend>Remind me about</legend>
        <label><input type="checkbox" checked={form.remind_mot} onChange={(e) => set('remind_mot', e.target.checked)} /> My MOT</label>
        <label><input type="checkbox" checked={form.remind_service} onChange={(e) => set('remind_service', e.target.checked)} /> My yearly service</label>
      </fieldset>
      <label className="consent"><input type="checkbox" checked={form.consent} onChange={(e) => set('consent', e.target.checked)} /> <span>I agree to Beechwood Car Care contacting me about my MOT and servicing, as set out in the <a href="/privacy" target="_blank" rel="noreferrer">privacy policy</a>.</span></label>
      <div className="trap" aria-hidden="true" inert><input name="company" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} /></div>
      <Turnstile key={tokenKey} onToken={setToken} />
      <Notice>{error}</Notice>
      <button className="button button-primary button-wide" disabled={busy}>{busy ? <Spinner /> : <Send size={17} aria-hidden="true" />}{busy ? 'Signing you up...' : 'Sign me up'}</button>
    </form>}
  </Dialog>;
}

export function ReminderButton({ reg, motDue, className = 'button button-outline', children }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{children || <><BellRing size={17} aria-hidden="true" /> Remind me before it's due</>}</button>
    {open && <ReminderDialog reg={reg} motDue={motDue} onClose={() => setOpen(false)} />}
  </>;
}

// Staff: everyone who asked for a reminder, soonest MOT first, with one-tap WhatsApp and email.
export function ReminderSignups({ canManage }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const { data, error: dbError } = await supabase.rpc('list_reminder_signups');
    if (dbError) { setError(dbError.code === 'PGRST202' ? 'Reminder sign-ups are not set up in the database yet. They switch on once the latest database changes are deployed.' : dbError.message); setItems([]); return; }
    setError('');
    setItems(data || []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function remove(item) {
    if (!window.confirm(`Remove ${item.name} (${item.reg_no}) from reminders?`)) return;
    const { error: dbError } = await supabase.rpc('delete_reminder_signup', { p_id: item.id });
    if (dbError) { setError(dbError.message); return; }
    await load();
  }
  const message = (item) => `Hi ${item.name.split(' ')[0]}, it's Andy at ${WORKSHOP.name}. ${item.mot_due ? `The MOT on ${item.reg_no} is due on ${dateLabel(item.mot_due)}.` : `Just a reminder that ${item.reg_no} is due a visit.`} Book online at ${window.location.origin}/book or reply here.`;
  return <section className="agenda-panel mot-panel reminder-panel" aria-labelledby="signups-heading">
    <div className="agenda-heading"><div><h2 id="signups-heading">Reminder sign-ups</h2><p className="muted">Customers who asked to be reminded from the website. Soonest MOT first.</p></div></div>
    {error && <div className="notice" role="alert">{error}</div>}
    {items === null ? <div className="empty-state"><LoaderCircle className="spin" size={22} aria-hidden="true" /><h3>Loading...</h3></div>
      : items.length === 0 ? <div className="empty-state"><BellRing size={34} aria-hidden="true" /><h3>No sign-ups yet.</h3><p>They appear here when customers ask for a reminder on the website.</p></div>
      : <ul className="mot-list">{items.map((item) => {
        const link = whatsappLink(item.phone, message(item));
        return <li key={item.id}>
          <strong className="registration">{item.reg_no}</strong>
          <div className="mot-person"><strong>{item.name}</strong><span>{[item.remind_mot && 'MOT', item.remind_service && 'service'].filter(Boolean).join(' and ')} reminder</span><small>{item.email}{item.phone ? `, ${item.phone}` : ''}</small></div>
          <div className="mot-due"><span>{item.mot_due ? `MOT due ${dateLabel(item.mot_due, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'No MOT date'}</span></div>
          <div className="mot-actions">
            {link && <a className="button button-primary button-small whatsapp-button" href={link} target="_blank" rel="noreferrer"><MessageCircle size={15} /> WhatsApp</a>}
            <a className="button button-outline button-small" href={`mailto:${item.email}?subject=${encodeURIComponent(`Your ${item.reg_no} reminder from ${WORKSHOP.name}`)}&body=${encodeURIComponent(message(item))}`}><Mail size={15} /> Email</a>
            {canManage && <button type="button" className="icon-button" aria-label={`Remove ${item.name}`} onClick={() => remove(item)}><Trash2 size={15} /></button>}
          </div>
        </li>;
      })}</ul>}
  </section>;
}
