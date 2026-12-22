import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, CarFront, Check, CheckCircle2, ChevronLeft, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import supabase, { configurationError } from './supabaseClient.js';
import { dateLabel, isAutoConfirmed, localDate, normalizePostcode, normalizeRegistration, SERVICE_PACKAGES, SERVICES, slotLabel, validEmail, validPostcode, validRegistration, validateBooking, WORKSHOP } from './utils.js';
import { AddressFields, AddToCalendar, Field, SlotPicker, Turnstile, TURNSTILE_SITE_KEY } from './BookingFields.jsx';
import { Notice, Spinner } from './ui.jsx';

const emptyBooking = { first_name: '', last_name: '', phone: '', reg_no: '', make: '', model: '', year: '', engine_capacity: '', booking_date: '', booking_time: '', service_type: '', customer_postcode: '', address_line1: '', address_line2: '', address_town: '', email: '' };

const validService = (value) => value.trim().length > 0 && value.trim().length <= 200;

// The three service packages come first. Customers can also describe any job in their own words.
export function ServicePicker({ value, onChange, required = false }) {
  const pick = (service) => onChange(!value.trim() || SERVICES.includes(value) ? service : `${service} – ${value}`.slice(0, 200));
  return <div className="service-picker">
    <p className="service-chips-label">Popular services, confirmed straight away:</p>
    <div className="service-packages" role="group" aria-label="Popular services">{SERVICE_PACKAGES.map(([name, description]) => <button type="button" key={name} aria-pressed={value === name} onClick={() => pick(name)}><strong>{name}</strong><span>{description}</span></button>)}</div>
    <Field label="Tell us what you need"><textarea required={required} rows={3} maxLength={200} placeholder="Describe the problem or the work you'd like done, e.g. knocking noise from the front when braking" value={value} onChange={(e) => onChange(e.target.value)} /></Field>
    <p className="service-chips-label">Or tap a common job:</p>
    <div className="service-chips" role="group" aria-label="Common jobs">{SERVICES.slice(SERVICE_PACKAGES.length).map((service) => <button type="button" key={service} aria-pressed={value === service} onClick={() => pick(service)}>{service}</button>)}</div>
  </div>;
}

// Short label (progress bar), heading and hint for each step.
const BOOKING_STEPS = [
  ['Service', 'What can we help with?', 'Pick a service, or tell us in your own words.'],
  ['Car', 'Which car is it?', "Enter your registration and we'll find the rest."],
  ['Details', 'Your details', 'So Andy can confirm your booking.'],
  ['Address', 'Your address', 'Start with your postcode.'],
  ['Date', 'Pick a day and time', 'Choose whatever suits you best.'],
  ['Check', 'Check and book', 'Make sure everything looks right.'],
];
const LAST_STEP = BOOKING_STEPS.length - 1;

// Customers can leave and come back: what they've typed is kept in this browser only, for a week.
const DRAFT_KEY = 'beechwood-booking-draft';
const DRAFT_DAYS = 7;
function readDraft() {
  try {
    const draft = JSON.parse(window.localStorage.getItem(DRAFT_KEY) || 'null');
    if (!draft || Date.now() - draft.savedAt > DRAFT_DAYS * 86400000) { window.localStorage.removeItem(DRAFT_KEY); return null; }
    return { form: { ...emptyBooking, ...Object.fromEntries(Object.entries(draft.form || {}).filter(([key, value]) => key in emptyBooking && typeof value === 'string')) }, step: Math.min(Math.max(Number(draft.step) || 0, 0), LAST_STEP) };
  } catch { return null; }
}
const clearDraft = () => { try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } };
const hasContent = (form) => Object.entries(form).some(([key, value]) => key !== 'service_type' && value.trim()) || Boolean(form.service_type.trim());

export default function BookingForm({ admin = false, onCreated, prefill = null }) {
  const [form, setForm] = useState({ ...emptyBooking });
  const [lookup, setLookup] = useState({ state: 'idle', message: '' });
  const [retry, setRetry] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [editVehicle, setEditVehicle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [slotRefresh, setSlotRefresh] = useState(0);
  const [alreadyBooked, setAlreadyBooked] = useState(false);
  const [changing, setChanging] = useState(false);
  const [step, setStep] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [restored, setRestored] = useState(false);
  const [back, setBack] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [company, setCompany] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [manageToken, setManageToken] = useState('');
  const [emailed, setEmailed] = useState(false);
  const formRef = useRef(null);
  const headingRef = useRef(null);
  const moved = useRef(false);
  const skipLookup = useRef('');
  const loaded = useRef(admin);
  const registration = normalizeRegistration(form.reg_no);

  useEffect(() => {
    // Details restored or passed in from the number-plate check are already looked up.
    if (registration && skipLookup.current === registration) {
      skipLookup.current = '';
      setLookup({ state: 'found', message: '' });
      return undefined;
    }
    setConfirmed(false);
    if (!validRegistration(registration)) {
      setLookup({ state: 'idle', message: '' });
      return;
    }
    const controller = new AbortController();
    setLookup({ state: 'waiting', message: '' });
    const timer = setTimeout(async () => {
      setLookup({ state: 'loading', message: '' });
      try {
        const response = await fetch(`/api/vehicle?registration=${encodeURIComponent(registration)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Vehicle lookup is unavailable. Please enter your vehicle details manually.');
        if (controller.signal.aborted) return;
        setForm((current) => ({ ...current, make: data.make, model: data.model, year: data.year || '', engine_capacity: data.engine_capacity || '' }));
        setLookup({ state: 'found', message: '' });
      } catch (err) {
        if (controller.signal.aborted) return;
        setLookup({ state: 'failed', message: err.message });
      }
    }, 700);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [registration, retry]);

  // A service chosen elsewhere (?service=MOT), then anything saved from a visit in the last week.
  useEffect(() => {
    if (admin) return;
    const service = new URLSearchParams(window.location.search).get('service');
    const draft = readDraft();
    if (draft && hasContent(draft.form)) {
      if (validRegistration(normalizeRegistration(draft.form.reg_no)) && draft.form.make && draft.form.model) {
        skipLookup.current = normalizeRegistration(draft.form.reg_no);
        setConfirmed(draft.step > 1);
      }
      // Saved times aren't held for anyone, so the customer picks the time again. Past days are dropped.
      setForm({ ...draft.form, booking_time: '', booking_date: draft.form.booking_date >= localDate() ? draft.form.booking_date : '', ...(SERVICES.includes(service) ? { service_type: service } : {}) });
      setStep(Math.min(draft.step, 4));
      setFurthest(Math.min(draft.step, 4));
      setRestored(true);
    } else if (SERVICES.includes(service)) setForm((current) => ({ ...current, service_type: service }));
    loaded.current = true;
  }, [admin]);

  useEffect(() => {
    if (admin || sent || !loaded.current) return;
    try {
      if (hasContent(form)) window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, step, savedAt: Date.now() }));
    } catch { /* private browsing can block storage */ }
  }, [admin, sent, form, step]);

  // The number-plate check and the free-times list hand over a car, a service or a day.
  useEffect(() => {
    if (!prefill) return;
    setError('');
    setAlreadyBooked(false);
    setForm((current) => {
      const next = { ...current };
      if (prefill.service) next.service_type = prefill.service;
      if (prefill.vehicle) {
        const reg = normalizeRegistration(prefill.vehicle.reg_no);
        skipLookup.current = reg;
        Object.assign(next, { reg_no: reg, make: prefill.vehicle.make || '', model: prefill.vehicle.model || '', year: prefill.vehicle.year ? String(prefill.vehicle.year) : '', engine_capacity: prefill.vehicle.engine_capacity ? String(prefill.vehicle.engine_capacity) : '' });
      }
      if (prefill.date) Object.assign(next, { booking_date: prefill.date, booking_time: '' });
      return next;
    });
    if (prefill.vehicle) { setConfirmed(false); setEditVehicle(false); }
    // With a service and a car in hand, the next thing to do is confirm the car.
    if (prefill.vehicle && (prefill.service || form.service_type.trim())) { moved.current = true; setBack(false); setStep(1); setFurthest((value) => Math.max(value, 1)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.key]);

  // Each new step takes focus. The form scrolls back to the top if it is out of view, and always on phones.
  useEffect(() => {
    if (!moved.current) return;
    headingRef.current?.focus({ preventScroll: true });
    const top = formRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || (window.innerWidth <= 850 && top > 80)) {
      formRef.current.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }
  }, [step]);

  function change(key, value) {
    setError('');
    setAlreadyBooked(false);
    setForm((current) => ({ ...current, [key]: value, ...(key === 'reg_no' ? { make: '', model: '', year: '', engine_capacity: '' } : {}) }));
    if (key === 'reg_no') setEditVehicle(false);
    if (key === 'make' || key === 'model') {
      setLookup((current) => current.state === 'found' ? { state: 'manual', message: 'Using your corrected vehicle details.' } : current);
      setConfirmed(false);
    }
  }

  const chooseDate = (day) => { setError(''); setAlreadyBooked(false); setForm((current) => ({ ...current, booking_date: day, booking_time: '' })); };
  const chooseTime = useCallback((slot) => { setError(''); setAlreadyBooked(false); setForm((current) => ({ ...current, booking_time: slot })); }, []);

  function stepError(index) {
    if (index === 0 && !validService(form.service_type)) return 'Please tell us what work you need.';
    if (index === 1) {
      if (!validRegistration(registration)) return 'Please enter a registration with 2-8 letters or numbers.';
      if (lookup.state === 'waiting' || lookup.state === 'loading') return "Just a moment, we're still looking up your car.";
      if (!form.make.trim() || !form.model.trim()) return 'Please enter the make and model of your car.';
      if (lookup.state === 'found' && !confirmed) return 'Please confirm this is your car.';
    }
    if (index === 2) {
      if (!form.first_name.trim() || !form.last_name.trim()) return 'Please enter your first and last name.';
      if (!/^\+?[\d ()-]{7,25}$/.test(form.phone) || form.phone.replace(/\D/g, '').length < 7) return 'Please enter a valid phone number.';
      if ((form.email.trim() || !admin) && !validEmail(form.email)) return 'Please enter a valid email address.';
    }
    if (index === 3 && (!form.address_line1.trim() || !form.address_town.trim() || !validPostcode(form.customer_postcode))) return 'Please enter your full address and postcode.';
    if (index === 4 && !form.booking_date) return 'Please choose a day.';
    if (index === 4 && !form.booking_time) return 'Please choose a time.';
    return '';
  }

  function go(next) {
    moved.current = true;
    setError('');
    setBack(next < step);
    setStep(next);
    setFurthest((value) => Math.max(value, next));
    if (next === LAST_STEP) setReviewed(true);
  }

  function advance() {
    const problem = stepError(step);
    if (problem) { setError(problem); return; }
    go(reviewed ? LAST_STEP : step + 1);
  }

  async function submit(changeRequest = false) {
    const incomplete = BOOKING_STEPS.findIndex((_, index) => stepError(index));
    if (incomplete !== -1) { go(incomplete); setError(stepError(incomplete)); return; }
    const validation = validateBooking(form);
    if (validation) { setError(validation); return; }
    if (!admin && !agreed) { setError('Please agree to the privacy policy to book.'); return; }
    if (!admin && TURNSTILE_SITE_KEY && !turnstileToken) { setError('Please complete the security check.'); return; }
    if (admin && configurationError) { setError(configurationError); return; }
    setBusy(true);
    setError('');
    try {
      const details = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        reg_no: registration,
        make: form.make.trim(),
        model: form.model.trim(),
        year: form.year ? Number(form.year) : null,
        engine_capacity: form.engine_capacity.trim() || null,
        booking_date: form.booking_date,
        booking_time: form.booking_time,
        service_type: form.service_type.trim(),
        customer_address: [form.address_line1, form.address_line2, form.address_town].map((line) => line.trim()).filter(Boolean).join('\n'),
        customer_postcode: normalizePostcode(form.customer_postcode),
        change_request: changeRequest,
      };
      let result;
      if (admin) {
        const { data, error: dbError } = await supabase.rpc('create_booking', { p_details: details });
        if (dbError) throw dbError;
        result = { status: data };
      } else {
        // Online bookings go through the site's server, which runs the spam checks and sends the emails.
        const response = await fetch('/api/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ details: { ...details, privacy_accepted: true }, turnstile_token: turnstileToken, company }) });
        result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Please try again.');
      }
      if (result.status === 'Already Booked') { setAlreadyBooked(true); return; }
      setAlreadyBooked(false);
      setChanging(changeRequest);
      setManageToken(result.token || '');
      setEmailed(Boolean(result.emailed));
      setSent(result.status);
      if (!admin) clearDraft();
      onCreated?.();
    } catch (err) {
      setError(`Booking could not be saved: ${err.message}`);
      setSlotRefresh((value) => value + 1);
    } finally {
      setBusy(false);
      // Each security check answer works once, so a fresh one is needed for another try.
      if (!admin && TURNSTILE_SITE_KEY) { setTurnstileToken(''); setTurnstileKey((value) => value + 1); }
    }
  }

  function startAgain() {
    moved.current = false;
    clearDraft();
    setSent('');
    setError('');
    setForm({ ...emptyBooking });
    setStep(0);
    setFurthest(0);
    setReviewed(false);
    setRestored(false);
    setAgreed(false);
    setConfirmed(false);
    setManageToken('');
  }

  if (sent) return <div className="booking-success wizard-step">
    <span className="success-icon"><CheckCircle2 size={38} /></span>
    <h2>{admin ? 'Booking added.' : sent === 'Booked' ? "You're booked in." : 'Request received.'}</h2>
    <p>{admin ? 'The vehicle is now on your workshop agenda.' : sent === 'Booked' ? `Your ${form.service_type.trim()} is confirmed. See you then!` : changing ? 'Your change request has been sent. Andy will review it, and your existing booking stays in place until then.' : 'Booking request sent! Andy will review your request shortly.'}</p>
    <div className="confirmation-details"><strong className="registration">{registration}</strong><span>{dateLabel(form.booking_date)} at {slotLabel(form.booking_time)}</span></div>
    {!admin && sent !== 'Booked' && <p className="muted">This is a request, not a confirmed appointment. Andy will contact you on the phone number you provided.</p>}
    {!admin && emailed && <p className="muted">We've emailed the details to {form.email.trim()}. Can't see it? Please check your spam or junk folder for an email from {WORKSHOP.name}. Our website is still being set up, so some providers may flag our emails for now.</p>}
    {!admin && <AddToCalendar booking={{ booking_date: form.booking_date, booking_time: form.booking_time, service_type: form.service_type.trim(), reg_no: registration, status: sent }} uid={manageToken || `${registration}-${form.booking_date}`} />}
    {manageToken && <p className="manage-link"><a href={`/manage?t=${manageToken}`}>Change or cancel this booking</a><small>Keep this link. It's also in your email.</small></p>}
    <button className="button button-outline" onClick={startAgain}>Make another booking</button>
  </div>;

  const [, title, subtitle] = BOOKING_STEPS[step];
  const showVehicleFields = admin || editVehicle || lookup.state === 'failed' || lookup.state === 'manual';
  const address = [form.address_line1, form.address_line2, form.address_town, normalizePostcode(form.customer_postcode)].map((line) => line.trim()).filter(Boolean).join(', ');
  const summary = [
    ['Service', [form.service_type.trim()]],
    ['Car', [`${registration} · ${form.make.trim()} ${form.model.trim()}`, [form.year, form.engine_capacity].filter(Boolean).join(' · ')]],
    ['Your details', [`${form.first_name.trim()} ${form.last_name.trim()}`, form.phone.trim(), form.email.trim()]],
    ['Address', [address]],
    ['Date and time', [form.booking_date && form.booking_time ? `${dateLabel(form.booking_date, { weekday: 'long', day: 'numeric', month: 'long' })} at ${slotLabel(form.booking_time)}` : '']],
  ];

  return <form ref={formRef} noValidate onSubmit={(event) => { event.preventDefault(); if (step < LAST_STEP) advance(); else void submit(); }} className="booking-form wizard">
    <div className="wizard-progress">
      <p className="sr-only" aria-live="polite">Step {step + 1} of {BOOKING_STEPS.length}: {BOOKING_STEPS[step][0]}</p>
      <ol>{BOOKING_STEPS.map(([name], index) => {
        const state = index < step ? 'step-done' : index === step ? 'step-current' : '';
        // Steps already reached can be revisited straight from the bar.
        return <li key={name} className={state}>{index <= furthest && index !== step
          ? <button type="button" disabled={busy} onClick={() => go(index)} aria-label={`Go back to ${name.toLowerCase()}`}>{name}</button>
          : <span aria-current={index === step ? 'step' : undefined}>{name}</span>}</li>;
      })}</ol>
    </div>
    {restored && step < LAST_STEP && <p className="draft-note" role="status">We've kept what you entered last time. <button type="button" className="text-button" onClick={startAgain}><RotateCcw size={14} aria-hidden="true" /> Start again</button></p>}
    <fieldset disabled={busy} key={step} className={`wizard-step ${back ? 'wizard-back' : ''}`}>
      <legend className="wizard-heading"><h3 ref={headingRef} tabIndex={-1}>{title}</h3><p>{admin && step === 4 ? 'Any day can be used for workshop bookings.' : subtitle}</p></legend>
      {step === 0 && <ServicePicker required value={form.service_type} onChange={(value) => change('service_type', value)} />}
      {step === 1 && <>
        <Field label="Vehicle registration">
          <div className="registration-input"><span>UK</span><input required maxLength={10} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="AB12 CDE" value={form.reg_no} onChange={(e) => change('reg_no', e.target.value.toUpperCase())} /><button type="button" aria-label="Look up vehicle registration" title="Look up vehicle" disabled={!validRegistration(registration) || lookup.state === 'loading'} onClick={() => setRetry((value) => value + 1)}>{lookup.state === 'loading' ? <Spinner /> : <Search size={19} />}</button></div>
        </Field>
        {(lookup.state === 'loading' || lookup.state === 'waiting') && <p className="lookup-status" role="status"><Spinner /> Looking up your car...</p>}
        {lookup.message && <p className="lookup-status" role="status">{lookup.message}</p>}
        {lookup.state === 'found' && !editVehicle && <div className="vehicle-found">
          <span className="small-icon"><CarFront size={22} /></span>
          <div><small>We found your car</small><strong>{form.make} {form.model}</strong>{(form.year || form.engine_capacity) && <span>{[form.year, form.engine_capacity].filter(Boolean).join(' · ')}</span>}</div>
          <label className="confirm-toggle"><input type="checkbox" checked={confirmed} onChange={(e) => { setError(''); setConfirmed(e.target.checked); }} /> Yes, this is my car</label>
          <button type="button" className="text-button" onClick={() => setEditVehicle(true)}>Not right? Edit the details</button>
        </div>}
        {showVehicleFields && <div className="two-columns">
          <Field label="Make"><input required maxLength={100} placeholder="e.g. Ford" value={form.make} onChange={(e) => change('make', e.target.value)} /></Field>
          <Field label="Model"><input required maxLength={100} placeholder="e.g. Focus" value={form.model} onChange={(e) => change('model', e.target.value)} /></Field>
        </div>}
        {admin && <div className="two-columns">
          <Field label="Year (optional)"><input type="number" inputMode="numeric" min={1886} max={new Date().getFullYear() + 1} value={form.year} onChange={(e) => change('year', e.target.value)} /></Field>
          <Field label="Engine capacity (optional)"><input maxLength={50} placeholder="e.g. 1598 cc" value={form.engine_capacity} onChange={(e) => change('engine_capacity', e.target.value)} /></Field>
        </div>}
      </>}
      {step === 2 && <>
        <div className="two-columns">
          <Field label="First name"><input autoComplete="given-name" required maxLength={80} placeholder="e.g. James" value={form.first_name} onChange={(e) => change('first_name', e.target.value)} /></Field>
          <Field label="Last name"><input autoComplete="family-name" required maxLength={80} placeholder="e.g. Taylor" value={form.last_name} onChange={(e) => change('last_name', e.target.value)} /></Field>
        </div>
        <Field label="Phone number" hint="We'll use this to confirm your booking."><input type="tel" inputMode="tel" autoComplete="tel" required maxLength={25} placeholder="e.g. 07700 900123" value={form.phone} onChange={(e) => change('phone', e.target.value)} /></Field>
        <Field label={admin ? 'Email (optional)' : 'Email'} hint={admin ? undefined : `We'll email your confirmation. If it isn't in your inbox, check your spam or junk folder for ${WORKSHOP.name}.`}><input type="email" inputMode="email" autoComplete="email" autoCapitalize="off" spellCheck={false} required={!admin} maxLength={254} placeholder="e.g. james@example.com" value={form.email} onChange={(e) => change('email', e.target.value)} /></Field>
      </>}
      {step === 3 && <AddressFields form={form} onChange={(patch) => { setError(''); setForm((current) => ({ ...current, ...patch })); }} />}
      {step === 4 && <SlotPicker admin={admin} date={form.booking_date} time={form.booking_time} refresh={slotRefresh} onDate={chooseDate} onTime={chooseTime} />}
      {step === LAST_STEP && <>
        <dl className="review-list">{summary.map(([label, lines], index) => <div key={label}>
          <dt>{label}</dt>
          <dd>{lines.filter(Boolean).map((line) => <span key={line}>{line}</span>)}</dd>
          <button type="button" className="text-button" aria-label={`Change ${label.toLowerCase()}`} onClick={() => go(index)}>Change</button>
        </div>)}</dl>
        {!admin && <label className="consent"><input type="checkbox" checked={agreed} onChange={(e) => { setError(''); setAgreed(e.target.checked); }} /> <span>I agree to the <a href="/privacy" target="_blank" rel="noreferrer">privacy policy</a>, and to Beechwood Car Care using my details to manage this booking.</span></label>}
        {!admin && <Turnstile key={turnstileKey} onToken={setTurnstileToken} />}
        {!admin && <p className="review-note">{isAutoConfirmed(form.service_type) ? `Your ${form.service_type.trim().toLowerCase()} will be confirmed straight away.` : "This is a request until Andy confirms it. He'll contact you on the number you gave."}</p>}
      </>}
    </fieldset>
    {/* Hidden from people, screen readers and the keyboard. Only bots fill it in. */}
    {!admin && <div className="trap" aria-hidden="true" inert><input name="company" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} /></div>}
    <Notice>{error}</Notice>
    {alreadyBooked && <div className="already-booked" role="alert"><strong>This car is already booked in with us.</strong><p>Do you want to change that booking to the day and time you've chosen?</p><div><button type="button" className="button button-primary" disabled={busy} onClick={() => { void submit(true); }}>{busy ? <Spinner /> : <Check size={16} />} Yes, change my booking</button><button type="button" className="button button-outline" disabled={busy} onClick={() => setAlreadyBooked(false)}>No, keep it</button></div></div>}
    <div className="wizard-footer">
      {step > 0 && <button type="button" className="button button-outline wizard-back-button" disabled={busy} onClick={() => go(step - 1)}><ChevronLeft size={18} /> Back</button>}
      {!alreadyBooked && <button className="button button-primary wizard-next" disabled={busy}>{busy ? <><Spinner /> Saving booking...</> : step < LAST_STEP ? <>{reviewed ? 'Back to summary' : 'Continue'}</> : <><CalendarDays size={18} /> {admin ? 'Add booking' : isAutoConfirmed(form.service_type) ? 'Book now' : 'Request a booking'}</>}</button>}
    </div>
    {!admin && <p className="form-footer"><ShieldCheck size={14} /> Your details are only used to manage your booking.</p>}
  </form>;
}
