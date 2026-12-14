import { useEffect, useState } from 'react';
import type { NetworkStatusSnapshot } from '../types/offline';
import {
  getNetworkStatusSnapshot,
  subscribeToNetworkStatus,
} from '../services/offline/network';

export function useNetworkStatus(): NetworkStatusSnapshot {
  const [snapshot, setSnapshot] = useState<NetworkStatusSnapshot>(() =>
    getNetworkStatusSnapshot(),
  );

  useEffect(() => {
    return subscribeToNetworkStatus(setSnapshot);
  }, []);

  return snapshot;
}
