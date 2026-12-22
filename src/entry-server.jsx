import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import PublicSite from './PublicSite.jsx';

export { headTags } from './seo.js';
export { DEFAULT_SETTINGS } from './utils.js';

// Build time only: the HTML for one public page, matching what the browser renders first.
export function render(path, settings) {
  globalThis.__BW_SETTINGS__ = settings;
  try {
    return renderToString(<StrictMode><PublicSite path={path} /></StrictMode>);
  } finally {
    delete globalThis.__BW_SETTINGS__;
  }
}
