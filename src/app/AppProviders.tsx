import type { ReactNode } from 'react';
import { AuthProvider } from '../services/auth/authContext';

interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  return <AuthProvider>{children}</AuthProvider>;
}
