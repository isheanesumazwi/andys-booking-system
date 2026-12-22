import { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import supabase from './supabaseClient.js';
import { Notice, Spinner } from './ui.jsx';
import { money } from './utils.js';

// Guide prices the owner sets in the admin centre. Until there are some, the website shows nothing.
export default function PriceGuide({ onPick }) {
  const [items, setItems] = useState([]);
  const [chosen, setChosen] = useState([]);
  useEffect(() => {
    if (!supabase) return undefined;
    let alive = true;
    supabase.rpc('get_price_guide').then(({ data, error }) => { if (alive && !error && Array.isArray(data)) setItems(data); });
    return () => { alive = false; };
  }, []);
  if (!items.length) return null;
  const toggle = (job) => setChosen((current) => (current.includes(job) ? current.filter((item) => item !== job) : [...current, job]));
  const total = items.filter((item) => chosen.includes(item.job)).reduce((sum, item) => sum + Number(item.price), 0);
  return <div className="price-guide" aria-labelledby="price-guide-heading">
    <h3 id="price-guide-heading">Price guide</h3>
    <p className="section-lede">Tick the jobs you need for a rough total. Andy confirms the price before starting any work.</p>
    <ul className="price-list">{items.map((item) => <li key={item.job}>
      <label><input type="checkbox" checked={chosen.includes(item.job)} onChange={() => toggle(item.job)} /><span className="price-job">{item.job}{item.note && <small>{item.note}</small>}</span><span className="price-amount">from {money(item.price)}</span></label>
    </li>)}</ul>
    <div className="price-total" aria-live="polite">
      <span>{chosen.length ? <>Estimate: <strong>from {money(total)}</strong></> : 'Choose one or more jobs.'}</span>
      <button type="button" className="button button-primary" disabled={!chosen.length} onClick={() => onPick({ service: chosen.join(', ').slice(0, 200) })}>Book {chosen.length === 1 ? 'this job' : 'these jobs'}</button>
    </div>
  </div>;
}

const blank = () => ({ job: '', price: '', note: '' });

// Admin centre: the list behind the website's price guide.
export function PriceGuideEditor() {
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  useEffect(() => {
    let alive = true;
    supabase.rpc('get_price_guide').then(({ data, error: dbError }) => {
      if (!alive) return;
      if (dbError) { setError(dbError.code === 'PGRST202' ? 'Guide prices are not set up in the database yet. They switch on once the latest database changes are deployed.' : dbError.message); setItems([]); return; }
      setItems((data || []).map((item) => ({ job: item.job, price: String(item.price), note: item.note || '' })));
    });
    return () => { alive = false; };
  }, []);
  const change = (index, key, value) => { setInfo(''); setItems((current) => current.map((item, i) => (i === index ? { ...item, [key]: value } : item))); };
  async function save() {
    const list = items.filter((item) => item.job.trim() || item.price.trim());
    if (list.some((item) => !item.job.trim() || !(Number(item.price) >= 0) || item.price.trim() === '')) { setError('Each line needs a job and a price in pounds.'); return; }
    setBusy(true);
    setError('');
    const { error: dbError } = await supabase.rpc('save_price_guide', { p_items: list.map((item) => ({ job: item.job.trim(), price: Number(item.price), note: item.note.trim() })) });
    setBusy(false);
    if (dbError) { setError(dbError.message); return; }
    setItems(list);
    setInfo(list.length ? 'Saved. The price guide is on the website now.' : 'Saved. The price guide is hidden until you add a price.');
  }
  return <section className="agenda-panel price-editor" aria-labelledby="price-editor-heading">
    <div className="agenda-heading"><div><h2 id="price-editor-heading">Guide prices</h2><p className="muted">Shown on the home page as "from" prices with a rough total. Leave the list empty to hide it.</p></div></div>
    <div className="price-editor-body">
      {items === null ? <p className="muted"><Spinner /> Loading…</p> : <>
        {items.length > 0 && <div className="price-editor-row price-editor-head" aria-hidden="true"><span>Job</span><span>From (£)</span><span>Note (optional)</span><span /></div>}
        {items.map((item, index) => <div className="price-editor-row" key={index}>
          <input aria-label="Job" maxLength={80} placeholder="e.g. MOT" value={item.job} onChange={(e) => change(index, 'job', e.target.value)} />
          <input aria-label="Price from, in pounds" inputMode="decimal" placeholder="e.g. 45" value={item.price} onChange={(e) => change(index, 'price', e.target.value.replace(/[^\d.]/g, ''))} />
          <input aria-label="Note" maxLength={120} placeholder="e.g. Most cars" value={item.note} onChange={(e) => change(index, 'note', e.target.value)} />
          <button type="button" className="icon-button" aria-label={`Remove ${item.job || 'this line'}`} onClick={() => setItems((current) => current.filter((_, i) => i !== index))}><Trash2 size={16} /></button>
        </div>)}
        <div className="price-editor-actions">
          <button type="button" className="button button-outline button-small" disabled={items.length >= 30} onClick={() => setItems((current) => [...current, blank()])}><Plus size={15} /> Add a job</button>
          <button type="button" className="button button-primary button-small" disabled={busy} onClick={save}>{busy ? <Spinner /> : <Save size={15} />} Save prices</button>
        </div>
      </>}
      <Notice>{error}</Notice><Notice success>{info}</Notice>
    </div>
  </section>;
}
