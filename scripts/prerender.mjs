// Writes real HTML for the public pages after `vite build`, so link previews, search engines and
// AI tools see the content without running JavaScript. The browser then takes over the same HTML.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const server = new URL('../dist-ssr/entry-server.js', import.meta.url);
const { render, headTags, DEFAULT_SETTINGS } = await import(server.href);

// Netlify sets URL to the site's main address (the custom domain once it's added).
const siteUrl = (process.env.SITE_URL || process.env.URL || 'https://andys-beechwood-car-care.netlify.app').replace(/\/$/, '');

// The owner's current opening hours, if the database can be reached during the build.
async function openingHours() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return DEFAULT_SETTINGS;
  try {
    const response = await fetch(`${url}/rest/v1/rpc/get_booking_settings`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return DEFAULT_SETTINGS;
    const data = await response.json();
    return data && Array.isArray(data.open_days) ? { ...DEFAULT_SETTINGS, ...data } : DEFAULT_SETTINGS;
  } catch { return DEFAULT_SETTINGS; }
}

const template = await readFile(new URL('index.html', dist), 'utf8');
if (!template.includes('<!--head-->') || !template.includes('<div id="root"></div>')) throw new Error('index.html is missing the pre-render markers.');
const settings = await openingHours();
const settingsScript = `<script>globalThis.__BW_SETTINGS__=${JSON.stringify(settings).replace(/</g, '\\u003c')}</script>`;

const page = (path, body) => template
  .replace(/<!--head-->[\s\S]*?<!--\/head-->/, `${headTags(path, siteUrl, settings)}\n    ${settingsScript}`)
  .replace('<div id="root"></div>', `<div id="root">${body}</div>`);

async function write(file, html) {
  const target = new URL(file, dist);
  await mkdir(new URL('.', target), { recursive: true });
  await writeFile(target, html);
  console.log(`  ${file}`);
}

console.log('Pre-rendering public pages:');
for (const [path, file] of [['/', 'index.html'], ['/book', 'book/index.html'], ['/help', 'help/index.html'], ['/privacy', 'privacy/index.html']]) {
  await write(file, page(path, render(path, settings)));
}
// Pages the browser builds (private links and the dashboard) still get their own title and stay out of search results.
for (const [path, file] of [['/admin', 'admin/index.html'], ['/manage', 'manage/index.html'], ['/health', 'health/index.html']]) {
  await write(file, page(path, ''));
}
// Anything else falls back to the app, which shows the home page.
await write('app.html', page('/', ''));
await rm(new URL('../dist-ssr/', import.meta.url), { recursive: true, force: true });
