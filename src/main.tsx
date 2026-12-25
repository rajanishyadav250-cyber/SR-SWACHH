import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  registerSW({
    immediate: true,
    onNeedRefresh() {
      window.dispatchEvent(new CustomEvent('sw-update-ready'));
    },
    onOfflineReady() {
      window.dispatchEvent(new CustomEvent('sw-offline-ready'));
    },
  });
  if ('storage' in navigator && typeof navigator.storage?.persist === 'function') {
    navigator.storage.persist().catch(() => {
      // Ignore unsupported persistent storage prompts
    });
  }
  // Prevent opaque cross-origin third-party script errors inside preview iframes
  // (message === "Script error." with empty filename, line 0, col 0, and null error)
  // from crashing the host frame while keeping all same-origin errors visible.
  window.addEventListener(
    'error',
    (event) => {
      if (
        event instanceof ErrorEvent &&
        event.message === 'Script error.' &&
        !event.filename &&
        event.lineno === 0 &&
        event.colno === 0 &&
        event.error == null
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );
}

// Tier 1 Google Maps Platform quota & auth listener
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
