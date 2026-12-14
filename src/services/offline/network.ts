import type { NetworkStatusSnapshot } from '../../types/offline';

interface NavigatorWithConnection extends Navigator {
  connection?: {
    effectiveType?: string;
  };
}

export function getNetworkStatusSnapshot(): NetworkStatusSnapshot {
  const isBrowserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithConnection) : null;
  return {
    isBrowserOnline,
    lastChangedAt: new Date().toISOString(),
    effectiveType: nav?.connection?.effectiveType ?? null,
  };
}

export function subscribeToNetworkStatus(
  onChange: (snapshot: NetworkStatusSnapshot) => void,
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  const handler = () => {
    onChange(getNetworkStatusSnapshot());
  };

  window.addEventListener('online', handler);
  window.addEventListener('offline', handler);

  return () => {
    window.removeEventListener('online', handler);
    window.removeEventListener('offline', handler);
  };
}
