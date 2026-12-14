import type { ReactNode } from 'react';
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
  onSignOutOrLock: () => void;
  children: ReactNode;
}

export function AppShell({
  locale,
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
  onSignOutOrLock,
  children,
}: AppShellProps) {
  const isArabic = locale === 'ar';
  const activeNav = navItems.find((i) => i.id === activeSection);
  const activeTitle = activeNav
    ? isArabic
      ? activeNav.labelAr
      : activeNav.labelEn
    : 'BakeManager';

  return (
    <div className="flex min-h-screen bg-[#faf8f5] text-stone-900">
      <Sidebar
        items={navItems}
        activeSection={activeSection}
        locale={locale}
        organizationName={organizationName}
        roleLabelAr={roleLabelAr}
        onSelectSection={onSelectSection}
      />

      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <TopBar
          locale={locale}
          activeTitle={activeTitle}
          networkStatus={networkStatus}
          pwaState={pwaState}
          userName={userName}
          roleLabelAr={roleLabelAr}
          isOfflineUnlocked={isOfflineUnlocked}
          onToggleLocale={onToggleLocale}
          onSignOutOrLock={onSignOutOrLock}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">{children}</main>
      </div>

      <MobileBottomNav
        items={navItems}
        activeSection={activeSection}
        locale={locale}
        onSelectSection={onSelectSection}
      />
    </div>
  );
}
