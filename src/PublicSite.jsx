import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, CarFront, Clock3, MapPin, MessageCircle, Navigation, Phone, Search } from 'lucide-react';
import BookingForm from './BookingForm.jsx';
import { useBookingSettings } from './BookingFields.jsx';
import { BUSINESS, displayPhone, telLink } from './business.js';
import { FeedbackButton, Reviews } from './Feedback.jsx';
import HealthCheck from './HealthCheck.jsx';
import HelpPage from './HelpPage.jsx';
import ManageBooking from './ManageBooking.jsx';
import PhotoCarousel from './PhotoCarousel.jsx';
import PriceGuide from './PriceGuide.jsx';
import PrivacyPage from './PrivacyPage.jsx';
import { ReminderButton } from './Reminders.jsx';
import supabase from './supabaseClient.js';
import { bookingDates, dateLabel, motState, normalizeRegistration, openingHoursText, openStatus, SERVICE_CHECKS, SERVICE_PACKAGES, SERVICES, slotLabel, slotTimes, validRegistration, whatsappLink, workshopNow, WORKSHOP } from './utils.js';
import { Spinner } from './ui.jsx';

const destination = encodeURIComponent(WORKSHOP.address);
const whatsapp = BUSINESS.whatsapp ? whatsappLink(BUSINESS.whatsapp, 'Hi Andy, ') : '';

// Shows "Open now" or when the workshop next opens. Worked out in the browser, so the pre-rendered page never shows a stale time.
function OpenBadge({ settings }) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    const update = () => setStatus(openStatus(settings));
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [settings]);
  return <p className="open-status">
    {status && <span className={`open-badge ${status.open ? 'is-open' : ''}`}><span className="open-light" aria-hidden="true" />{status.text}</span>}
    <span className="open-hours">{openingHoursText(settings)}. Other days by arrangement.</span>
  </p>;
}

// The number plate is the first thing on the page: check a car's MOT date, then book or get a reminder.
function PlateCheck({ onBook }) {
  const [reg, setReg] = useState('');
  const [result, setResult] = useState({ state: 'idle' });
  const registration = normalizeRegistration(reg);

  async function check(event) {
    event.preventDefault();
    // The button stays enabled while checking, so keyboard focus isn't lost; repeat presses are ignored.
    if (result.state === 'loading') return;
    if (!validRegistration(registration)) { setResult({ state: 'error', message: 'Enter a registration, like AB12 CDE.' }); return; }
    setResult({ state: 'loading' });
    try {
      const response = await fetch(`/api/vehicle?registration=${encodeURIComponent(registration)}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The vehicle check is unavailable right now. You can still book below.');
      setResult({ state: 'found', reg: registration, vehicle: data, mot: motState(data.mot_due_date, workshopNow().date) });
    } catch (err) { setResult({ state: 'error', message: err.message }); }
  }

  const vehicle = result.state === 'found' ? { reg_no: result.reg, make: result.vehicle.make, model: result.vehicle.model || '', year: result.vehicle.year, engine_capacity: result.vehicle.engine_capacity } : null;
  const motFirst = result.mot && result.mot.tone !== 'ok';
  return <div className="plate-check">
    <form className="plate-form" onSubmit={check} noValidate>
      <label htmlFor="plate-input" className="plate-label">Check your MOT date</label>
      <div className="plate-row">
        <span className="plate">
          <span className="plate-band" aria-hidden="true">UK</span>
          <input id="plate-input" value={reg} maxLength={10} placeholder="AB12 CDE" autoCapitalize="characters" autoComplete="off" spellCheck={false} enterKeyHint="search"
            onChange={(e) => { setReg(e.target.value.toUpperCase()); if (result.state !== 'loading') setResult({ state: 'idle' }); }} />
        </span>
        <button className="button button-primary plate-button" aria-busy={result.state === 'loading'}>{result.state === 'loading' ? <Spinner /> : <Search size={18} aria-hidden="true" />} Check my car</button>
      </div>
    </form>
    <div aria-live="polite">
      {result.state === 'error' && <p className="plate-message">{result.message}</p>}
      {result.state === 'found' && <div className={`plate-result tone-${result.mot.tone}`}>
        <CarFront size={26} aria-hidden="true" />
        <div className="plate-result-text">
          <strong>{[result.vehicle.make, result.vehicle.model].filter(Boolean).join(' ')}{result.vehicle.year ? `, ${result.vehicle.year}` : ''}</strong>
          <span className="mot-line">{result.mot.text}</span>
        </div>
        <div className="plate-actions">
          <button type="button" className={`button ${motFirst ? 'button-primary' : 'button-outline'}`} onClick={() => onBook({ service: 'MOT', vehicle })}>Book an MOT</button>
          <button type="button" className={`button ${motFirst ? 'button-outline' : 'button-primary'}`} onClick={() => onBook({ vehicle })}>Book a service or repair</button>
          {result.vehicle.mot_due_date && result.mot.days > 0 && <ReminderButton reg={result.reg} motDue={result.vehicle.mot_due_date} />}
        </div>
      </div>}
    </div>
  </div>;
}

// The next open days and how many times are still free on each.
function FreeTimes({ settings, onPick }) {
  const [days, setDays] = useState(null);
  useEffect(() => {
    if (!supabase) { setDays([]); return undefined; }
    let alive = true;
    const { date: today, time: now } = workshopNow();
    const open = bookingDates(today, 4, settings).slice(0, 4);
    if (!open.length) { setDays([]); return undefined; }
    const slots = settings.slots || slotTimes(settings);
    supabase.rpc('get_slot_availability', { p_from: open[0], p_to: open.at(-1) }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setDays([]); return; }
      setDays(open.map((day) => {
        const taken = new Set((data || []).filter((slot) => slot.slot_date === day).map((slot) => slot.slot_time));
        const free = slots.filter((slot) => !taken.has(slot) && !(day === today && slot <= now));
        return { day, free: free.length, total: slots.length, first: free[0] };
      }));
    });
    return () => { alive = false; };
  }, [settings]);

  return <section className="free-times shell" aria-labelledby="free-times-heading">
    <h2 id="free-times-heading">Next free times</h2>
    {days === null ? <p className="section-lede">Checking the diary…</p>
      : days.length === 0 ? <p className="section-lede">Call <a href={telLink()}>{displayPhone()}</a> to find a time.</p>
      : <ul className="day-list">{days.map(({ day, free, total, first }) => <li key={day}>
        <button type="button" className="day-tile" disabled={!free} onClick={() => onPick({ date: day })}>
          <span className="day-name">{dateLabel(day, { weekday: 'long' })}</span>
          <span className="day-date">{dateLabel(day, { day: 'numeric', month: 'long' })}</span>
          <span className="day-meter" aria-hidden="true"><span style={{ width: `${Math.round(((total - free) / total) * 100)}%` }} /></span>
          <span className="day-free">{free ? `${free} of ${total} times free, first at ${slotLabel(first)}` : 'Fully booked'}</span>
        </button>
      </li>)}</ul>}
  </section>;
}

function Services({ onPick }) {
  return <section className="services shell" id="services" aria-labelledby="services-heading">
    <div className="section-head">
      <h2 id="services-heading">Services</h2>
      <p className="section-lede">Interim, full and major services are confirmed as soon as you book. For anything else, Andy confirms by phone.</p>
    </div>
    <div className="service-columns">{SERVICE_PACKAGES.map(([name, summary]) => <article key={name} className="service-column">
      <h3>{name}</h3>
      <p>{summary}</p>
      <ul>{SERVICE_CHECKS[name].map((item) => <li key={item}>{item}</li>)}</ul>
      <button type="button" className="button button-outline" onClick={() => onPick({ service: name })}>Book {/^[aeiou]/i.test(name) ? 'an' : 'a'} {name.toLowerCase()}</button>
    </article>)}</div>
    <div className="other-jobs">
      <h3>Also booked online</h3>
      <ul>{SERVICES.slice(SERVICE_PACKAGES.length).map((service) => <li key={service}><button type="button" className="text-link" onClick={() => onPick({ service })}>{service}</button></li>)}</ul>
    </div>
    <PriceGuide onPick={onPick} />
  </section>;
}

function FindUs({ settings }) {
  const [directions, setDirections] = useState(`https://www.google.com/maps/dir/?api=1&destination=${destination}`);
  useEffect(() => {
    if (/iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent)) setDirections(`https://maps.apple.com/?daddr=${destination}`);
  }, []);
  return <section className="find-us shell" aria-labelledby="find-us-heading">
    <div className="find-us-text">
      <h2 id="find-us-heading">Find us</h2>
      <address><MapPin size={18} aria-hidden="true" /><span>{BUSINESS.streetAddress}<br />{BUSINESS.locality} {BUSINESS.postalCode}</span></address>
      <p><Clock3 size={18} aria-hidden="true" /><span>{openingHoursText(settings)}. Other days by arrangement.</span></p>
      <p><Phone size={18} aria-hidden="true" /><a href={telLink()}>{displayPhone()}</a></p>
      <a className="button button-primary" href={directions} target="_blank" rel="noreferrer"><Navigation size={17} aria-hidden="true" /> Get directions</a>
    </div>
    <iframe className="find-us-map" title="Map showing Beechwood Car Care at 1A Warwick Road, Newport" src={`https://maps.google.com/maps?q=${destination}&output=embed`} loading="lazy" referrerPolicy="no-referrer" />
  </section>;
}

// Call and WhatsApp, always within thumb's reach on a phone. It steps aside while the booking form is on screen.
function ContactBar() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const target = document.getElementById('booking');
    if (!target || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return <div className={`contact-bar ${hidden ? 'is-hidden' : ''}`}>
    <a className="button button-primary" href={telLink()}><Phone size={18} aria-hidden="true" /> Call Andy</a>
    {whatsapp && <a className="button button-outline" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={18} aria-hidden="true" /> WhatsApp</a>}
  </div>;
}

function Home() {
  const settings = useBookingSettings();
  const [prefill, setPrefill] = useState(null);
  const bookingRef = useRef(null);
  const book = useCallback((patch) => {
    setPrefill({ ...patch, key: Date.now() });
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bookingRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);
  return <>
    <main className="home">
      <div className="home-grid shell">
        <section className="hero" aria-labelledby="hero-heading">
          <h1 id="hero-heading">MOTs, servicing and repairs in Newport</h1>
          <p className="hero-lede">Book online in a couple of minutes. Andy looks after every car himself, with honest advice and no surprises on the bill.</p>
          <OpenBadge settings={settings} />
          <PlateCheck onBook={book} />
          <p className="free-checks"><strong>Free with every visit:</strong> battery check, and suspension and safety check.</p>
          <PhotoCarousel />
        </section>
        <section className="booking-card" id="booking" ref={bookingRef} aria-labelledby="booking-heading">
          <h2 id="booking-heading"><CalendarDays size={22} aria-hidden="true" /> Book a visit</h2>
          <p className="booking-intro">Six short steps. We save your progress, so you can come back to it.</p>
          <BookingForm prefill={prefill} />
        </section>
      </div>
      <Services onPick={book} />
      <FreeTimes settings={settings} onPick={book} />
      <Reviews />
      <FindUs settings={settings} />
    </main>
  </>;
}

function Header({ page }) {
  return <header className="site-header shell">
    <a href="/" className="brand-logo"><img src="/brand/logo-blue.svg" alt="Beechwood Car Care, Newport" width="176" height="103" /></a>
    <nav className="site-nav" aria-label="Main">
      {/* One copy of each label: the extra words are hidden on phones, so screen readers and scrapers read it once. */}
      <a href="/book" aria-current={page === 'home' ? 'page' : undefined}>Book<span className="nav-extra"> a service</span></a>
      <a href="/help" aria-current={page === 'help' ? 'page' : undefined}><span className="nav-extra">Contact and </span>help</a>
      <a className="nav-call" href={telLink()}><Phone size={16} aria-hidden="true" /> {displayPhone()}</a>
    </nav>
  </header>;
}

function Footer({ settings }) {
  return <footer className="site-footer">
    <div className="shell footer-grid">
      <div className="footer-brand">
        <img src="/brand/logo-white.svg" alt="Beechwood Car Care, Newport" width="150" height="88" />
        <p>{BUSINESS.streetAddress}, {BUSINESS.locality} {BUSINESS.postalCode}</p>
        <p>{openingHoursText(settings)}</p>
        <p><a href={telLink()}>{displayPhone()}</a> or <a href={`mailto:${WORKSHOP.email}`}>{WORKSHOP.email}</a></p>
      </div>
      <ul className="footer-links">
        <li><a href="/help">Contact, directions and FAQs</a></li>
        <li><a href="/privacy">Privacy policy</a></li>
        <li><FeedbackButton className="footer-button">Rate us or suggest an improvement</FeedbackButton></li>
        <li><ReminderButton className="footer-button">Get MOT and service reminders</ReminderButton></li>
        <li><a href="/admin" className="staff-login">Staff login</a></li>
      </ul>
    </div>
    <p className="shell footer-small" suppressHydrationWarning>&copy; {new Date().getFullYear()} {WORKSHOP.name}</p>
  </footer>;
}

export default function PublicSite({ path = '/' }) {
  const clean = path.replace(/\/+$/, '') || '/';
  const page = clean === '/privacy' ? 'privacy' : clean === '/manage' ? 'manage' : clean === '/health' ? 'health' : ['/help', '/about'].includes(clean) ? 'help' : 'home';
  const settings = useBookingSettings();
  return <div className="public-page">
    <a className="skip-link" href="#content">Skip to content</a>
    <Header page={page} />
    <div id="content">
      {page === 'privacy' ? <PrivacyPage /> : page === 'manage' ? <ManageBooking /> : page === 'health' ? <HealthCheck /> : page === 'help' ? <HelpPage /> : <Home />}
    </div>
    <Footer settings={settings} />
    <ContactBar />
  </div>;
}
