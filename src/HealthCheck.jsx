import { useEffect, useState } from 'react';
import { CheckCircle2, Phone } from 'lucide-react';
import { displayPhone, telLink } from './business.js';
import { CHECK_LABELS } from './jobCard.js';
import { Field } from './BookingFields.jsx';
import { Notice, Spinner } from './ui.jsx';
import { dateLabel } from './utils.js';

const WHEELS = [['osf', 'Front right'], ['nsf', 'Front left'], ['osr', 'Rear right'], ['nsr', 'Rear left'], ['spare', 'Spare']];
const lines = (text) => String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);

function RagList({ items, tone }) {
  return <ul className="rag-list">{items.map((item) => <li key={item}><span className={`rag-dot rag-${tone}`} aria-hidden="true" /><span>{item}</span></li>)}</ul>;
}

// What the customer sees from the link Andy sends: red, amber and green results, photos, and an approve button.
export default function HealthCheck() {
  const [token, setToken] = useState(null);
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState('');
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('t') || ''); }, []);
  useEffect(() => {
    if (token === null) return undefined;
    let alive = true;
    fetch(`/api/health?t=${encodeURIComponent(token)}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'This health check link is not valid.');
        if (alive) setCheck(data.check);
      })
      .catch((err) => { if (alive) setError(err.message); });
    return () => { alive = false; };
  }, [token]);

  async function approve() {
    if (!window.confirm('Approve the recommended work? Andy will go ahead and confirm the price with you.')) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/health', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action: 'approve', note }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Please try again or call the workshop.');
      setApproved(data.approved_at || new Date().toISOString());
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (!check) return <main className="health-main shell">
    <h1>Vehicle health check</h1>
    {error ? <Notice>{error}</Notice> : <p className="health-intro"><Spinner /> Loading your results…</p>}
  </main>;

  const results = Object.entries(check.checks || {});
  const byResult = (value) => results.filter(([, result]) => result === value).map(([id]) => CHECK_LABELS[id]).filter(Boolean);
  const red = [...byResult('repair'), ...lines(check.additional_work)];
  const amber = byResult('advisory');
  const green = byResult('ok');
  const tyres = WHEELS.map(([key, label]) => [label, check.tyres?.[key]?.tread]).filter(([, tread]) => tread);
  const approval = approved ? { approved_at: approved } : check.approval;
  const car = [check.make, check.model].filter(Boolean).join(' ');
  return <main className="health-main shell">
    <div>
      <h1>Vehicle health check</h1>
      <p className="health-intro">{check.first_name ? `Hi ${check.first_name}, here` : 'Here'}'s what Andy found when checking your {car} ({check.reg_no}){check.booking_date ? ` on ${dateLabel(check.booking_date)}` : ''}.</p>
    </div>
    <div className="rag-summary" aria-label="Summary">
      <span className="rag-red">{red.length} need attention now</span>
      <span className="rag-amber">{amber.length} to keep an eye on</span>
      <span className="rag-green">{green.length} checked and OK</span>
    </div>
    {red.length > 0 && <section className="health-panel" aria-labelledby="red-heading"><h2 id="red-heading">Needs attention now</h2><RagList items={red} tone="red" /></section>}
    {amber.length > 0 && <section className="health-panel" aria-labelledby="amber-heading"><h2 id="amber-heading">Keep an eye on</h2><RagList items={amber} tone="amber" /></section>}
    {(check.advisory_report || check.inspection_notes) && <section className="health-panel" aria-labelledby="notes-heading"><h2 id="notes-heading">Andy's notes</h2>
      {check.advisory_report && <p className="health-notes">{check.advisory_report}</p>}
      {check.inspection_notes && <p className="health-notes">{check.inspection_notes}</p>}
    </section>}
    {tyres.length > 0 && <section className="health-panel" aria-labelledby="tyres-heading"><h2 id="tyres-heading">Tyre tread</h2><ul className="rag-list">{tyres.map(([label, tread]) => <li key={label}><span className="rag-dot rag-green" aria-hidden="true" /><span>{label}: {tread}{/^\d+(\.\d+)?$/.test(tread) ? ' mm' : ''}</span></li>)}</ul></section>}
    {check.photos?.length > 0 && <section className="health-panel" aria-labelledby="photos-heading"><h2 id="photos-heading">Photos</h2><div className="health-photos">{check.photos.map((photo, index) => <figure key={photo.url}><img src={photo.url} alt={`${photo.stage === 'after' ? 'After' : 'Before'} work, photo ${index + 1}`} loading="lazy" /><figcaption>{photo.stage === 'after' ? 'After' : 'Before'}</figcaption></figure>)}</div></section>}
    {green.length > 0 && <section className="health-panel" aria-labelledby="green-heading"><details><summary><h2 id="green-heading" style={{ display: 'inline' }}>Checked and OK ({green.length})</h2></summary><RagList items={green} tone="green" /></details></section>}
    <section className="health-panel" aria-labelledby="approve-heading">
      <h2 id="approve-heading">Your decision</h2>
      {approval ? <p className="health-approved"><CheckCircle2 size={22} aria-hidden="true" /> You approved the recommended work on {dateLabel(approval.approved_at.slice(0, 10))}. Andy will be in touch about timing and price.</p>
        : red.length > 0 && check.can_approve ? <div className="health-approve">
          <p>Happy for Andy to go ahead with the work that needs attention? He'll confirm the price before starting.</p>
          <Field label="Anything to add? (optional)"><textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example, please call me first about the tyres" /></Field>
          <Notice>{error}</Notice>
          <button type="button" className="button button-primary" disabled={busy} onClick={approve}>{busy ? <Spinner /> : <CheckCircle2 size={18} aria-hidden="true" />} Approve the recommended work</button>
        </div>
        : <p>Nothing needs approving online.</p>}
      <p className="muted health-call"><Phone size={15} aria-hidden="true" /> Questions? Call <a href={telLink()}>{displayPhone()}</a>.</p>
    </section>
  </main>;
}
