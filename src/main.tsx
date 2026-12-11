import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ChunkErrorBoundary } from './components/common/ChunkErrorBoundary';
import { loadSettings } from './core/storage';
import './index.css';

/**
 * A chunk of a replaced deployment, or one requested offline, fails to load. The event is
 * deliberately not cancelled: Vite then resolves the dynamic import with `undefined` instead of
 * rejecting it, which hides the failure from `ChunkErrorBoundary` and the Pre-Aim pack loader.
 * The page is not reloaded automatically either, because that could end a live run.
 */
window.addEventListener('vite:preloadError', (event) => {
  window.dispatchEvent(
    new CustomEvent('openaim:chunk-error', { detail: { message: event.payload.message } }),
  );
});

// Runs before the first React paint so that a saved theme never flashes the default one.
try {
  const { display } = loadSettings();
  document.documentElement.setAttribute('data-theme', display.uiTheme);
  document.documentElement.lang = display.language;
} catch {
  // Unreadable storage: the `:root` tokens already provide the default theme.
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ChunkErrorBoundary>
      <App />
    </ChunkErrorBoundary>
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
