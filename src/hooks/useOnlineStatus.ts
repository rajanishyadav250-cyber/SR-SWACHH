import { useCallback, useEffect, useState } from 'react';

async function pingServerHealth(): Promise<boolean> {
  if (typeof fetch !== 'function') {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [checking, setChecking] = useState(false);

  const recheckConnection = useCallback(async () => {
    setChecking(true);
    try {
      const reachable = await pingServerHealth();
      setIsOnline(reachable);
      return reachable;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void recheckConnection();
    }

    const handleOnline = () => {
      void recheckConnection();
    };
    const handleOffline = () => {
      void recheckConnection();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [recheckConnection]);

  return { isOnline, checking, recheckConnection };
}
