import { businessData, SITE_URL } from './business.js';
import { DEFAULT_SETTINGS, openingHoursText } from './utils.js';

// Each page's own title, description and canonical address. Private pages are kept out of search results.
export function pageMeta(rawPath, settings = DEFAULT_SETTINGS) {
  const path = (rawPath || '/').replace(/\/+$/, '') || '/';
  const hours = openingHoursText(settings);
  const pages = {
    '/': {
      title: 'Beechwood Car Care | MOTs, servicing and repairs in Newport',
      description: `MOTs, car servicing and repairs at 1A Warwick Road, Newport NP19 8JJ. Book online in a couple of minutes. Open ${hours}, other days by arrangement.`,
    },
    '/book': {
      title: 'Book an MOT or car service online | Beechwood Car Care, Newport',
      description: 'Choose a service, enter your registration and pick a free time. Interim, full and major services are confirmed straight away.',
    },
    '/help': {
      title: 'Contact, opening hours and directions | Beechwood Car Care, Newport',
      description: `Call, email or visit Beechwood Car Care at 1A Warwick Road, Newport NP19 8JJ. Open ${hours}. Answers to common booking questions.`,
    },
    '/privacy': {
      title: 'Privacy policy | Beechwood Car Care',
      description: 'How Beechwood Car Care collects, uses and protects your details when you book online.',
    },
    '/admin': { title: 'Workshop login | Beechwood Car Care', description: 'Sign-in for the Beechwood Car Care workshop team.', private: true },
    '/manage': { title: 'Your booking | Beechwood Car Care', description: 'Check, move or cancel your Beechwood Car Care booking.', private: true },
    '/health': { title: 'Your vehicle health check | Beechwood Car Care', description: 'Inspection results and recommended work for your car.', private: true },
  };
  const key = path === '/about' ? '/help' : path.startsWith('/admin') ? '/admin' : pages[path] ? path : '/';
  return { ...pages[key], canonical: key };
}

const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The <head> tags written into each pre-rendered page.
export function headTags(path, siteUrl = SITE_URL, settings = DEFAULT_SETTINGS) {
  const meta = pageMeta(path, settings);
  const url = `${siteUrl}${meta.canonical === '/' ? '/' : meta.canonical}`;
  const tags = [
    `<title>${escape(meta.title)}</title>`,
    `<meta name="description" content="${escape(meta.description)}" />`,
    meta.private ? '<meta name="robots" content="noindex, nofollow" />' : `<link rel="canonical" href="${escape(url)}" />`,
    `<meta property="og:title" content="${escape(meta.title)}" />`,
    `<meta property="og:description" content="${escape(meta.description)}" />`,
    `<meta property="og:url" content="${escape(url)}" />`,
    `<meta property="og:image" content="${escape(`${siteUrl}/brand/og-image.png?v=2`)}" />`,
  ];
  if (!meta.private && (meta.canonical === '/' || meta.canonical === '/help')) {
    // "<" is escaped so the JSON can never close the script tag early.
    tags.push(`<script type="application/ld+json">${JSON.stringify(businessData(siteUrl, settings)).replace(/</g, '\\u003c')}</script>`);
  }
  return tags.join('\n    ');
}

// Keeps the title and description right for pages the browser builds itself (the dashboard, booking links, local development).
export function applyPageMeta(path) {
  const meta = pageMeta(path);
  document.title = meta.title;
  const set = (selector, create, attribute, value) => {
    let element = document.head.querySelector(selector);
    if (!element) { element = create(); document.head.appendChild(element); }
    element.setAttribute(attribute, value);
  };
  set('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' }), 'content', meta.description);
  if (meta.private) {
    set('meta[name="robots"]', () => Object.assign(document.createElement('meta'), { name: 'robots' }), 'content', 'noindex, nofollow');
    document.head.querySelector('link[rel="canonical"]')?.remove();
  } else {
    set('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }), 'href', `${window.location.origin}${meta.canonical === '/' ? '/' : meta.canonical}`);
  }
}
