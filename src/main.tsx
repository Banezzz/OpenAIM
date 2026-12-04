import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Register offline PWA service worker in production HTTP(S) builds (skipped inside Tauri desktop shell)
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
if (import.meta.env.PROD && !isTauri && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration failures in restricted browser environments
    });
  });
}
