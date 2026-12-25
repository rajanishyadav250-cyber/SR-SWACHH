import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, X } from 'lucide-react';

export const PWAUpdateBanner: React.FC = () => {
  const [updateReady, setUpdateReady] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);

  useEffect(() => {
    const onUpdateReady = () => {
      setOfflineReady(false);
      setUpdateReady(true);
    };
    let offlineTimer: number | undefined;
    const onOfflineReady = () => {
      setOfflineReady(true);
      if (offlineTimer) window.clearTimeout(offlineTimer);
      offlineTimer = window.setTimeout(() => setOfflineReady(false), 3600);
    };

    window.addEventListener('sw-update-ready', onUpdateReady);
    window.addEventListener('sw-offline-ready', onOfflineReady);
    return () => {
      window.removeEventListener('sw-update-ready', onUpdateReady);
      window.removeEventListener('sw-offline-ready', onOfflineReady);
      if (offlineTimer) window.clearTimeout(offlineTimer);
    };
  }, []);

  if (!updateReady && !offlineReady) return null;

  if (offlineReady && !updateReady) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-3 left-1/2 -translate-x-1/2 z-[65] max-w-[calc(100vw-1.5rem)] pointer-events-none"
      >
        <div className="inline-flex items-center gap-2 rounded-xl bg-slate-900/95 dark:bg-slate-950/95 text-white border border-emerald-500/40 px-3.5 py-2 shadow-xl text-xs font-medium whitespace-nowrap">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>SR Swachh is ready to open offline</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[65] w-[calc(100vw-1.5rem)] max-w-sm"
    >
      <div className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md text-white border border-emerald-500/40 px-3.5 py-2.5 shadow-2xl">
        <div className="min-w-0">
          <div className="text-xs font-semibold leading-tight">
            New version available
          </div>
          <div className="text-[11px] text-slate-300 leading-tight truncate">
            Reload to apply the latest update
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 active:scale-95 rounded-lg transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload</span>
          </button>
          <button
            type="button"
            onClick={() => setUpdateReady(false)}
            aria-label="Dismiss update notice"
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-400 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
