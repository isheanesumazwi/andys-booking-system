import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import App from './App.jsx';
import { applyPageMeta } from './seo.js';
import './styles.css';
import './site.css';

const root = document.getElementById('root');
const app = <React.StrictMode><App /></React.StrictMode>;
// Public pages arrive pre-rendered from the build, so React takes over the existing HTML. Everything else is built here.
if (root.hasChildNodes()) hydrateRoot(root, app);
else {
  applyPageMeta(window.location.pathname);
  createRoot(root).render(app);
}
