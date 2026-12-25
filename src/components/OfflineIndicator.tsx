import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';

export const OfflineIndicator: React.FC = () => {
  const { isOnline, checking, recheckConnection } = useOnlineStatus();
  const [showReconnected, setShowReconnected] = useState(false);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setShowReconnected(false);
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setShowReconnected(true);
      const timer = window.setTimeout(() => setShowReconnected(false), 3200);
      return () => window.clearTimeout(timer);
    }
  }, [isOnline]);

  if (isOnline && !showReconnected) return null;

  if (showReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed z-50 left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 sm:max-w-sm pointer-events-none"
      >
        <div className="flex items-center gap-2.5 rounded-xl bg-emerald-700 text-white px-3.5 py-2.5 shadow-lg shadow-emerald-950/25 border border-emerald-500/40 text-xs font-medium">
          <Wifi className="w-4 h-4 shrink-0" />
          <span>Back online · Live campus sync resumed</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed z-50 left-3 right-3 sm:left-auto sm:right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 sm:max-w-sm"
    >
      <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md text-white px-3.5 py-2.5 shadow-xl border border-amber-500/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
          </span>
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold leading-tight truncate">
              Offline Mode
            </div>
            <div className="text-[11px] text-slate-300 leading-tight truncate">
              Viewing cached app data
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void recheckConnection()}
          disabled={checking}
          className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 active:scale-95 disabled:opacity-60 rounded-lg transition-all shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'Checking' : 'Retry'}</span>
        </button>
      </div>
    </div>
  );
};
