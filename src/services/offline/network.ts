import type { NetworkStatusSnapshot } from '../../types/offline';

interface NavigatorWithConnection extends Navigator {
  connection?: {
    effectiveType?: string;
  };
}

const SIMULATED_OFFLINE_KEY = 'bakemanager_simulated_offline';
const NETWORK_CHANGE_EVENT = 'bakemanager:network-change';

export function isSimulatedOffline(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.sessionStorage.getItem(SIMULATED_OFFLINE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSimulatedOffline(offline: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (offline) {
      window.sessionStorage.setItem(SIMULATED_OFFLINE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(SIMULATED_OFFLINE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
  window.dispatchEvent(new CustomEvent(NETWORK_CHANGE_EVENT));
}

export function getNetworkStatusSnapshot(): NetworkStatusSnapshot {
  const isBrowserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const simulated = isSimulatedOffline();
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithConnection) : null;
  return {
    isBrowserOnline,
    isSimulatedOffline: simulated,
    isEffectiveOnline: isBrowserOnline && !simulated,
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
  window.addEventListener(NETWORK_CHANGE_EVENT, handler);

  return () => {
    window.removeEventListener('online', handler);
    window.removeEventListener('offline', handler);
    window.removeEventListener(NETWORK_CHANGE_EVENT, handler);
  };
}
