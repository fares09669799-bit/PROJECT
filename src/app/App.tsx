import { useEffect, useMemo, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { SHELL_NAV_ITEMS } from '../config/app.config';
import { AuthPage } from '../features/auth/AuthPage';
import { OnboardingOrgPage } from '../features/auth/OnboardingOrgPage';
import { CashShiftsView } from '../features/erp/CashShiftsView';
import { ExpensesPayrollView } from '../features/erp/ExpensesPayrollView';
import { InventoryLedgersView } from '../features/erp/InventoryLedgersView';
import { PosTerminalView } from '../features/erp/PosTerminalView';
import { RecipesProductionView } from '../features/erp/RecipesProductionView';
import { StockTransfersView } from '../features/erp/StockTransfersView';
import { SuppliersPurchasesView } from '../features/erp/SuppliersPurchasesView';
import { OwnerDashboardView } from '../features/executive/OwnerDashboardView';
import { SyncCenterView } from '../features/offline/SyncCenterView';
import { AccessOverviewView } from '../features/org/AccessOverviewView';
import { BakeriesBranchesView } from '../features/org/BakeriesBranchesView';
import { DevicesProvisioningView } from '../features/org/DevicesProvisioningView';
import { ProductsPricingView } from '../features/org/ProductsPricingView';
import { UsersRbacView } from '../features/org/UsersRbacView';
import { ReportsCenterView } from '../features/reports/ReportsCenterView';
import { useDirection } from '../hooks/useDirection';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { useTheme } from '../hooks/useTheme';
import { getRoleLabelAr } from '../services/auth/rbacService';
import { useAuth } from '../services/auth/useAuth';
import { syncService } from '../services/offline/sync';
import type { ShellNavSectionId } from '../types/common';

const OFFLINE_ALLOWED_SECTIONS: ReadonlySet<ShellNavSectionId> = new Set([
  'pos-terminal',
  'cash-shifts',
  'sync-center',
  'access-overview',
]);

export function App() {
  const { locale, toggleLocale } = useDirection();
  const { resolvedTheme, toggleLightDark } = useTheme();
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

  const [selectedSection, setSelectedSection] = useState<ShellNavSectionId>('owner-dashboard');
  const isArabic = locale === 'ar';
  const isOfflineUnlocked = status === 'offline_unlocked';

  // Start automatic reconnect sync + startup stuck-Syncing recovery when authenticated
  useEffect(() => {
    if (status === 'authenticated') {
      syncService.clearAuthRequiredFlag();
      return syncService.startAutoSyncListener();
    }
    return undefined;
  }, [status]);

  const visibleNavItems = useMemo(() => {
    if (isOfflineUnlocked) {
      return SHELL_NAV_ITEMS.filter((item) => OFFLINE_ALLOWED_SECTIONS.has(item.id));
    }
    return SHELL_NAV_ITEMS.filter(
      (item) =>
        !item.requiredPermissions ||
        item.requiredPermissions.some((perm) => hasPermission(perm)),
    );
  }, [hasPermission, isOfflineUnlocked]);

  const activeSection = visibleNavItems.some((item) => item.id === selectedSection)
    ? selectedSection
    : (visibleNavItems[0]?.id ?? 'pos-terminal');

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bm-bg)] p-6">
        <Card className="w-full max-w-sm text-center">
          <p className="text-sm font-semibold text-[var(--bm-fg-muted)]">
            {isArabic ? 'جاري التحقق من الجلسة والصلاحيات…' : 'Verifying session & RBAC…'}
          </p>
        </Card>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <AuthPage
        locale={locale}
        resolvedTheme={resolvedTheme}
        isOnline={networkStatus.isBrowserOnline}
        onToggleLocale={toggleLocale}
        onToggleTheme={toggleLightDark}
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

  const handleSignOutOrLock = () => {
    if (isOfflineUnlocked) {
      lockOfflineSession();
    } else {
      void signOut();
    }
  };

  return (
    <AppShell
      locale={locale}
      resolvedTheme={resolvedTheme}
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
      onToggleTheme={toggleLightDark}
      onSignOutOrLock={handleSignOutOrLock}
    >
      {activeSection === 'owner-dashboard' && !isOfflineUnlocked && (
        <OwnerDashboardView locale={locale} onNavigateSection={setSelectedSection} />
      )}
      {activeSection === 'reports-center' && !isOfflineUnlocked && (
        <ReportsCenterView locale={locale} />
      )}
      {activeSection === 'pos-terminal' && <PosTerminalView locale={locale} />}
      {activeSection === 'cash-shifts' && <CashShiftsView locale={locale} />}
      {activeSection === 'sync-center' && (
        <SyncCenterView
          locale={locale}
          pwaState={pwaState}
          onReauthenticate={handleSignOutOrLock}
        />
      )}
      {activeSection === 'stock-transfers' && !isOfflineUnlocked && (
        <StockTransfersView locale={locale} />
      )}
      {activeSection === 'suppliers-purchases' && !isOfflineUnlocked && (
        <SuppliersPurchasesView locale={locale} />
      )}
      {activeSection === 'inventory-ledgers' && !isOfflineUnlocked && (
        <InventoryLedgersView locale={locale} />
      )}
      {activeSection === 'recipes-production' && !isOfflineUnlocked && (
        <RecipesProductionView locale={locale} />
      )}
      {activeSection === 'expenses-payroll' && !isOfflineUnlocked && (
        <ExpensesPayrollView locale={locale} />
      )}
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
