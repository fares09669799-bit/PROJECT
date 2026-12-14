import type { ReactNode } from 'react';

interface AppProvidersProps {
  children: ReactNode;
}

/**
 * Root composition boundary for Phase 2.
 * Auth, Query, and Offline Sync providers will mount here in Phases 3–5.
 */
export function AppProviders({ children }: AppProvidersProps) {
  return <>{children}</>;
}
