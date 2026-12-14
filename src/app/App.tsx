import { useMemo, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { SHELL_NAV_ITEMS } from '../config/app.config';
import { AuthPage } from '../features/auth/AuthPage';
import { OnboardingOrgPage } from '../features/auth/OnboardingOrgPage';
import { AccessOverviewView } from '../features/org/AccessOverviewView';
import { BakeriesBranchesView } from '../features/org/BakeriesBranchesView';
import { DevicesProvisioningView } from '../features/org/DevicesProvisioningView';
import { ProductsPricingView } from '../features/org/ProductsPricingView';
import { UsersRbacView } from '../features/org/UsersRbacView';
import { useDirection } from '../hooks/useDirection';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { useAuth } from '../services/auth/useAuth';
import { getRoleLabelAr } from '../services/auth/rbacService';
import type { ShellNavSectionId } from '../types/common';

export function App() {
  const { locale, direction, toggleLocale } = useDirection();
  const networkStatus = useNetworkStatus();
  const pwaState = usePwaInstall();
  const {
    status,
    access,
    offlineEnvelope,
    hasPermission,
    signOut,
    lockOfflineSession,
  } = useAuth();

  const [selectedSection, setSelectedSection] = useState<ShellNavSectionId>('access-overview');
  const isArabic = locale === 'ar';
  const isOfflineUnlocked = status === 'offline_unlocked';

  const visibleNavItems = useMemo(() => {
    if (isOfflineUnlocked) {
      return SHELL_NAV_ITEMS.filter((item) => item.id === 'access-overview');
    }
    return SHELL_NAV_ITEMS.filter(
      (item) =>
        !item.requiredPermissions ||
        item.requiredPermissions.some((perm) => hasPermission(perm)),
    );
  }, [hasPermission, isOfflineUnlocked]);

  const activeSection = visibleNavItems.some((item) => item.id === selectedSection)
    ? selectedSection
    : (visibleNavItems[0]?.id ?? 'access-overview');

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-amber-50/40 p-6">
        <Card className="w-full max-w-sm text-center">
          <p className="text-sm font-semibold text-stone-700">
            {isArabic ? 'جاري التحقق من الجلسة والصلاحيات...' : 'Verifying session & RBAC...'}
          </p>
        </Card>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <AuthPage
        locale={locale}
        isOnline={networkStatus.isBrowserOnline}
        onToggleLocale={toggleLocale}
      />
    );
  }

  if (status === 'authenticated' && !access?.activeOrganization) {
    return <OnboardingOrgPage locale={locale} />;
  }

  const organizationName = isOfflineUnlocked
    ? (offlineEnvelope?.organization_name ?? 'BakeManager')
    : (access?.activeOrganization?.name ?? 'BakeManager');

  const userName = isOfflineUnlocked
    ? (offlineEnvelope?.full_name ?? '')
    : (access?.profile.full_name ?? '');

  const roleLabelAr = isOfflineUnlocked
    ? getRoleLabelAr(offlineEnvelope?.role_code ?? null)
    : (access?.roleLabelAr ?? '—');

  return (
    <AppShell
      locale={locale}
      direction={direction}
      navItems={visibleNavItems}
      activeSection={activeSection}
      networkStatus={networkStatus}
      pwaState={pwaState}
      organizationName={organizationName}
      userName={userName}
      roleLabelAr={roleLabelAr}
      isOfflineUnlocked={isOfflineUnlocked}
      onSelectSection={setSelectedSection}
      onToggleLocale={toggleLocale}
      onSignOutOrLock={() => {
        if (isOfflineUnlocked) {
          lockOfflineSession();
        } else {
          void signOut();
        }
      }}
    >
      {activeSection === 'access-overview' && <AccessOverviewView locale={locale} />}
      {activeSection === 'bakeries-branches' && !isOfflineUnlocked && (
        <BakeriesBranchesView locale={locale} />
      )}
      {activeSection === 'users-rbac' && !isOfflineUnlocked && <UsersRbacView locale={locale} />}
      {activeSection === 'products-pricing' && !isOfflineUnlocked && (
        <ProductsPricingView locale={locale} />
      )}
      {activeSection === 'devices-provisioning' && !isOfflineUnlocked && (
        <DevicesProvisioningView locale={locale} />
      )}
    </AppShell>
  );
}
