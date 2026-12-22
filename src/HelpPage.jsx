import { useEffect, useState } from 'react';
import { MapPin, MessageCircle, Navigation, Phone, Mail } from 'lucide-react';
import { useBookingSettings } from './BookingFields.jsx';
import { BUSINESS, displayPhone, telLink } from './business.js';
import { openDaysText, openingHoursText, SERVICE_CHECKS, SERVICE_PACKAGES, SERVICES, whatsappLink, WORKSHOP } from './utils.js';

const address = WORKSHOP.address;
const questions = (settings) => [
  ['What are your opening times?', `We're open ${openingHoursText(settings)}. Other days, such as Sundays, are by arrangement with Andy for certain jobs.`],
  ['How do I book?', `Choose the work you need, enter your vehicle, contact and address details, then pick a free time on ${openDaysText(settings)}.`],
  ['Is my booking confirmed straight away?', `Interim, full and major services are confirmed straight away. Other work is a request until the workshop confirms it, so please wait for confirmation before bringing your car in.`],
  ['What do the coloured times mean?', 'Red times are booked. Amber times are waiting to be confirmed, so check again in 30 minutes as they may open up, or choose another time.'],
  ['What is included in each service?', SERVICE_PACKAGES.map(([name]) => `${name}: ${SERVICE_CHECKS[name].join(', ').toLowerCase()}.`).join(' ')],
  ['Do you offer any free checks?', 'Yes. We offer a free battery check and a free suspension and safety check.'],
  ['Can I change or cancel my booking?', 'Yes. Use the private link on your confirmation screen or in your confirmation email to move or cancel it. You can also call or email the workshop with your registration and booking date.'],
  ['I have not received my confirmation email. Where is it?', `Please check your spam or junk folder for an email from ${WORKSHOP.name}. If you find it there, mark it as "not spam" so future emails reach your inbox.`],
  ['Why did your email go to my spam folder?', `Our website is still being set up, so for now our emails are sent from a standard Gmail address rather than our own business address. Some email providers treat that with caution. The email is genuine and safe to open. We are moving to our own email address soon, which will stop this happening.`],
  ['What if my registration is not found?', 'You can enter the make and model manually and continue booking. Some vehicles may not be available through the MOT history lookup.'],
  ['How much will the work cost?', 'Contact the workshop to discuss your vehicle and the work needed. Submitting a booking request does not provide a price quote.'],
  ['Where is the workshop?', `You can find us at ${address}. Use Get directions above to open your maps app.`],
];

export default function HelpPage() {
  const [search, setSearch] = useState('');
  const [service, setService] = useState('');
  const settings = useBookingSettings();
  const destination = encodeURIComponent(address);
  const [directions, setDirections] = useState(`https://www.google.com/maps/dir/?api=1&destination=${destination}`);
  // Apple devices open Apple Maps. Decided in the browser, as the page is pre-rendered.
  useEffect(() => { if (/iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent)) setDirections(`https://maps.apple.com/?daddr=${destination}`); }, [destination]);
  const whatsapp = BUSINESS.whatsapp ? whatsappLink(BUSINESS.whatsapp, 'Hi Andy, ') : '';
  const filtered = questions(settings).filter((entry) => entry.join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <main className="help-main shell">
    <div className="help-heading"><h1>Contact and help</h1><p>Call, message or visit the workshop in Newport. Answers to common questions are further down.</p></div>
    <section className="help-card" aria-labelledby="contact-heading">
      <h2 id="contact-heading">Get in touch</h2>
      <div className="contact-grid">
        <div><Phone size={22} aria-hidden="true" /><h3>Call or message</h3><a href={telLink()}>{displayPhone()}</a>{whatsapp && <p><a className="inline-icon-link" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a></p>}<p>{openingHoursText(settings)}. Other days by arrangement.</p></div>
        <div><Mail size={22} aria-hidden="true" /><h3>Email</h3><a href={`mailto:${WORKSHOP.email}`}>{WORKSHOP.email}</a></div>
        <div><MapPin size={22} aria-hidden="true" /><h3>Visit the workshop</h3><p>{address}</p><a className="button button-primary button-small" href={directions} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden="true" /> Get directions</a><a className="map-reference" href="https://maps.app.goo.gl/LV7HDzL1RBqbHQYx6?g_st=ic" target="_blank" rel="noreferrer">View on Google Maps</a></div>
      </div>
      <iframe className="workshop-map" title="Map of Beechwood Car Care, 1A Warwick Road, Newport" src={`https://maps.google.com/maps?q=${destination}&output=embed`} loading="lazy" referrerPolicy="no-referrer" />
    </section>
    <section className="help-card service-start" aria-labelledby="service-heading"><div><h2 id="service-heading">Tell us what you need</h2><p className="muted">Choose a service to start your booking.</p></div><label className="field"><span>Tell us what you need</span><select value={service} onChange={(event) => setService(event.target.value)}><option value="">Choose a service</option>{SERVICES.map((option) => <option key={option}>{option}</option>)}</select></label><a className="button button-primary" href={service ? `/book?service=${encodeURIComponent(service)}#booking-heading` : '/book#booking-heading'}>Start booking</a></section>
    <section className="help-card faqs" aria-labelledby="faq-heading"><h2 id="faq-heading">Frequently asked questions</h2><label className="field"><span>Search FAQs</span><input type="search" placeholder="Enter a keyword" value={search} onChange={(event) => setSearch(event.target.value)} /></label>{filtered.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}{filtered.length === 0 && <p role="status" className="muted">No matching questions. Please call or email us for help.</p>}</section>
  </main>;
}
