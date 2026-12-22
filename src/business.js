import { DEFAULT_SETTINGS, WORKSHOP } from './utils.js';

// Details for Google's business listing (structured data). Anything marked TODO is a placeholder to confirm.
export const BUSINESS = {
  streetAddress: '1A Warwick Rd',
  locality: 'Newport',
  region: 'Wales',
  postalCode: 'NP19 8JJ',
  country: 'GB',
  // TODO: the workshop's exact map position, e.g. { latitude: 51.5, longitude: -2.9 }. Left out of the listing until set.
  geo: null,
  // TODO placeholder: confirm the price band shown in Google results.
  priceRange: '££',
  mapUrl: 'https://maps.app.goo.gl/LV7HDzL1RBqbHQYx6?g_st=ic',
  // TODO: add the Google Business Profile and any social pages here.
  sameAs: [],
  // Click-to-chat number. Set to '' to hide the WhatsApp buttons if Andy doesn't use WhatsApp on this number.
  whatsapp: WORKSHOP.phone,
};

export const SITE_URL = 'https://andys-beechwood-car-care.netlify.app';
export const telLink = (phone = WORKSHOP.phone) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const displayPhone = (phone = WORKSHOP.phone) => phone.replace(/^\+44\s?/, '0');

const DAY_CODES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// schema.org AutoRepair listing: what puts a garage into Google's local results and Maps.
export function businessData(siteUrl = SITE_URL, settings = DEFAULT_SETTINGS) {
  return {
    '@context': 'https://schema.org',
    '@type': 'AutoRepair',
    '@id': `${siteUrl}/#business`,
    name: WORKSHOP.name,
    url: `${siteUrl}/`,
    telephone: WORKSHOP.phone.replace(/\s/g, ''),
    email: WORKSHOP.email,
    image: `${siteUrl}/brand/og-image.png`,
    logo: `${siteUrl}/brand/icon-512.png`,
    priceRange: BUSINESS.priceRange,
    address: { '@type': 'PostalAddress', streetAddress: BUSINESS.streetAddress, addressLocality: BUSINESS.locality, addressRegion: BUSINESS.region, postalCode: BUSINESS.postalCode, addressCountry: BUSINESS.country },
    ...(BUSINESS.geo ? { geo: { '@type': 'GeoCoordinates', ...BUSINESS.geo } } : {}),
    hasMap: BUSINESS.mapUrl,
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: [...settings.open_days].sort().map((day) => DAY_CODES[day - 1]), opens: settings.open_time, closes: settings.close_time }],
    areaServed: { '@type': 'City', name: 'Newport' },
    ...(BUSINESS.sameAs.length ? { sameAs: BUSINESS.sameAs } : {}),
  };
}
