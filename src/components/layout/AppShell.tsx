import { useState, type ReactNode } from 'react';
import type {
  AppLocale,
  ShellNavItem,
  ShellNavSectionId,
} from '../../types/common';
import type { NetworkStatusSnapshot } from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AppShellProps {
  locale: AppLocale;
  resolvedTheme: 'light' | 'dark';
  navItems: readonly ShellNavItem[];
  activeSection: ShellNavSectionId;
  networkStatus: NetworkStatusSnapshot;
  pwaState: PwaInstallState;
  organizationName: string;
  userName: string;
  roleLabelAr: string;
  isOfflineUnlocked: boolean;
  onSelectSection: (section: ShellNavSectionId) => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onSignOutOrLock: () => void;
  children: ReactNode;
}

export function AppShell({
  locale,
  resolvedTheme,
  navItems,
  activeSection,
  networkStatus,
  pwaState,
  organizationName,
  userName,
  roleLabelAr,
  isOfflineUnlocked,
  onSelectSection,
  onToggleLocale,
  onToggleTheme,
  onSignOutOrLock,
  children,
}: AppShellProps) {
  const isArabic = locale === 'ar';
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeNav = navItems.find((i) => i.id === activeSection);
  const activeTitle = activeNav
    ? isArabic
      ? activeNav.labelAr
      : activeNav.labelEn
    : 'BakeManager';

  const activeGroupLabel = activeNav
    ? activeNav.group === 'executive'
      ? isArabic
        ? 'الإدارة والتقارير'
        : 'Executive'
      : activeNav.group === 'operations'
        ? isArabic
          ? 'العمليات اليومية'
          : 'Operations'
        : isArabic
          ? 'المؤسسة'
          : 'Organization'
    : undefined;

  const canNavigateSync = navItems.some((item) => item.id === 'sync-center');

  return (
    <div className="flex min-h-dvh overflow-x-clip bg-[var(--bm-bg)] text-[var(--bm-fg)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--bm-primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--bm-primary-fg)]"
      >
        {isArabic ? 'التخطي إلى المحتوى الرئيسي' : 'Skip to main content'}
      </a>

      <Sidebar
        items={navItems}
        activeSection={activeSection}
        locale={locale}
        organizationName={organizationName}
        roleLabelAr={roleLabelAr}
        isDrawerOpen={drawerOpen}
        onCloseDrawer={() => setDrawerOpen(false)}
        onSelectSection={onSelectSection}
      />

      <div className="flex min-w-0 flex-1 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <TopBar
          locale={locale}
          resolvedTheme={resolvedTheme}
          activeGroupLabel={activeGroupLabel}
          activeTitle={activeTitle}
          networkStatus={networkStatus}
          pwaState={pwaState}
          userName={userName}
          roleLabelAr={roleLabelAr}
          isOfflineUnlocked={isOfflineUnlocked}
          onOpenMenu={() => setDrawerOpen(true)}
          onOpenSyncCenter={canNavigateSync ? () => onSelectSection('sync-center') : undefined}
          onToggleLocale={onToggleLocale}
          onToggleTheme={onToggleTheme}
          onSignOutOrLock={onSignOutOrLock}
        />

        <main
          id="main-content"
          className="mx-auto w-full min-w-0 max-w-[1380px] flex-1 px-4 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-9"
        >
          <div key={activeSection} className="bm-fade-up">
            {children}
          </div>
        </main>
      </div>

      <MobileBottomNav
        items={navItems}
        activeSection={activeSection}
        locale={locale}
        onSelectSection={onSelectSection}
        onOpenMenu={() => setDrawerOpen(true)}
      />
    </div>
  );
}
