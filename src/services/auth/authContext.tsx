import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type {
  AuthState,
  OfflineAuthEnvelope,
  PermissionCode,
} from '../../types/auth';
import {
  loadProvisionedOfflineContext,
  unlockWithOfflinePin,
} from '../offline/offlinePin';
import { createSandboxAccessContext, setSandboxRuntimeActive } from '../erp/sandboxStore';
import { getSupabaseClient } from '../supabase/client';
import { fetchUserAccessContext } from './rbacService';
import { AuthContext, type AuthContextValue } from './useAuth';

function isAutostartUrl(): boolean {
  return (
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1'
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isSandboxMode, setIsSandboxMode] = useState<boolean>(() => {
    if (isAutostartUrl()) {
      setSandboxRuntimeActive(true);
      return true;
    }
    return false;
  });

  const [state, setState] = useState<AuthState>(() => {
    if (isAutostartUrl()) {
      setSandboxRuntimeActive(true);
      return {
        status: 'authenticated',
        session: null,
        user: null,
        access: createSandboxAccessContext(),
        offlineEnvelope: null,
        error: null,
      };
    }
    return {
      status: 'loading',
      session: null,
      user: null,
      access: null,
      offlineEnvelope: null,
      error: null,
    };
  });
  const [hasProvisionedOfflineDevice, setHasProvisionedOfflineDevice] = useState(false);

  const enterSandboxMode = useCallback(() => {
    setSandboxRuntimeActive(true);
    const access = createSandboxAccessContext();
    setIsSandboxMode(true);
    setState({
      status: 'authenticated',
      session: null,
      user: null,
      access,
      offlineEnvelope: null,
      error: null,
    });
  }, []);

  const loadSessionAndAccess = useCallback(
    async (session: Session | null, preferredOrgId?: string | null) => {
      if (!session?.user) {
        const { envelope, isExpired } = await loadProvisionedOfflineContext();
        setHasProvisionedOfflineDevice(Boolean(envelope) && !isExpired);
        setState((prev) => ({
          status: 'unauthenticated',
          session: null,
          user: null,
          access: null,
          offlineEnvelope: prev.status === 'offline_unlocked' ? prev.offlineEnvelope : null,
          error: null,
        }));
        return null;
      }

      try {
        const access = await fetchUserAccessContext(session.user.id, preferredOrgId);
        const { envelope, isExpired } = await loadProvisionedOfflineContext();
        setHasProvisionedOfflineDevice(Boolean(envelope) && !isExpired);
        setSandboxRuntimeActive(false);
        setIsSandboxMode(false);
        setState({
          status: 'authenticated',
          session,
          user: session.user,
          access,
          offlineEnvelope: envelope,
          error: null,
        });
        return access;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'فشل تحميل صلاحيات الحساب.';
        setState({
          status: 'authenticated',
          session,
          user: session.user,
          access: null,
          offlineEnvelope: null,
          error: message,
        });
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    if (isAutostartUrl()) {
      return;
    }
    const supabase = getSupabaseClient();
    let mounted = true;

    if (!supabase) {
      void loadProvisionedOfflineContext().then(({ envelope, isExpired }) => {
        if (!mounted) return;
        setHasProvisionedOfflineDevice(Boolean(envelope) && !isExpired);
        setState({
          status: 'unauthenticated',
          session: null,
          user: null,
          access: null,
          offlineEnvelope: null,
          error: null,
        });
      });
      return () => {
        mounted = false;
      };
    }

    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      void loadSessionAndAccess(data.session ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      void loadSessionAndAccess(nextSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadSessionAndAccess]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('إعدادات Supabase غير مضبوطة بعد. يمكنك تشغيل وضع التشغيل المحلي للمعاينة.');
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const signUpOwnerAccount = useCallback(
    async (input: {
      email: string;
      password: string;
      fullName: string;
      phone?: string;
    }) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        throw new Error('عميل Supabase غير مهيأ.');
      }
      const cleanName = input.fullName.trim();
      const { data, error } = await supabase.auth.signUp({
        email: input.email.trim().toLowerCase(),
        password: input.password,
        options: {
          data: {
            full_name: cleanName,
            phone: input.phone?.trim() || null,
          },
        },
      });
      if (error) {
        throw new Error(error.message);
      }
      if (data.session && data.user) {
        await supabase
          .from('profiles')
          .update({
            full_name: cleanName,
            phone: input.phone?.trim() || null,
          })
          .eq('id', data.user.id);
      }
      return {
        requiresEmailConfirmation: !data.session,
      };
    },
    [],
  );

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSandboxRuntimeActive(false);
    setIsSandboxMode(false);
    setState((prev) => ({
      ...prev,
      status: 'unauthenticated',
      session: null,
      user: null,
      access: null,
      offlineEnvelope: null,
      error: null,
    }));
  }, []);

  const refreshAccessContext = useCallback(
    async (preferredOrgId?: string | null) => {
      if (isSandboxMode) {
        const access = createSandboxAccessContext();
        setState((prev) => ({ ...prev, access }));
        return access;
      }
      if (!state.session) return null;
      return loadSessionAndAccess(
        state.session,
        preferredOrgId ?? state.access?.activeOrganization?.id ?? null,
      );
    },
    [isSandboxMode, loadSessionAndAccess, state.access?.activeOrganization?.id, state.session],
  );

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      if (!state.session) return;
      await loadSessionAndAccess(state.session, organizationId);
    },
    [loadSessionAndAccess, state.session],
  );

  const unlockOfflineSession = useCallback(async (pin: string): Promise<OfflineAuthEnvelope> => {
    const result = await unlockWithOfflinePin(pin);
    if (!result.ok || !result.envelope) {
      throw new Error(result.error ?? 'تعذر فتح الجلسة المحلية.');
    }
    setState((prev) => ({
      ...prev,
      status: 'offline_unlocked',
      offlineEnvelope: result.envelope,
      error: null,
    }));
    return result.envelope;
  }, []);

  const lockOfflineSession = useCallback(() => {
    setState((prev) => ({
      ...prev,
      status: prev.session ? 'authenticated' : 'unauthenticated',
      offlineEnvelope: prev.session ? prev.offlineEnvelope : null,
    }));
  }, []);

  const hasPermission = useCallback(
    (permission: PermissionCode) => {
      if (state.status === 'offline_unlocked' && state.offlineEnvelope) {
        return state.offlineEnvelope.permissions.includes(permission);
      }
      return state.access?.permissions.includes(permission) ?? false;
    },
    [state.access?.permissions, state.offlineEnvelope, state.status],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      hasProvisionedOfflineDevice,
      isSandboxMode,
      signInWithEmail,
      signUpOwnerAccount,
      signOut,
      switchOrganization,
      refreshAccessContext,
      unlockOfflineSession,
      lockOfflineSession,
      enterSandboxMode,
      hasPermission,
    }),
    [
      state,
      hasProvisionedOfflineDevice,
      isSandboxMode,
      signInWithEmail,
      signUpOwnerAccount,
      signOut,
      switchOrganization,
      refreshAccessContext,
      unlockOfflineSession,
      lockOfflineSession,
      enterSandboxMode,
      hasPermission,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
