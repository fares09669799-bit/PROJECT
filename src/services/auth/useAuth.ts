import { createContext, useContext } from 'react';
import type {
  AuthState,
  OfflineAuthEnvelope,
  PermissionCode,
  UserAccessContext,
} from '../../types/auth';

export interface AuthContextValue extends AuthState {
  hasProvisionedOfflineDevice: boolean;
  isSandboxMode: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpOwnerAccount: (input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }) => Promise<{ requiresEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  refreshAccessContext: (preferredOrgId?: string | null) => Promise<UserAccessContext | null>;
  unlockOfflineSession: (pin: string) => Promise<OfflineAuthEnvelope>;
  lockOfflineSession: () => void;
  enterSandboxMode: () => void;
  hasPermission: (permission: PermissionCode) => boolean;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
