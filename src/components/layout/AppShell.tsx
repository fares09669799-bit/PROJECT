import type { ReactNode } from 'react';
import type {
  AppLocale,
  ShellNavItem,
  ShellNavSectionId,
  TextDirection,
} from '../../types/common';
import type { NetworkStatusSnapshot } from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AppShellProps {
  locale: AppLocale;
  direction: TextDirection;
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
  direction,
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
  return (
    <div className="flex min-h-screen bg-amber-50/40 text-stone-900">
      <Sidebar
        items={navItems}
        activeSection={activeSection}
        locale={locale}
        organizationName={organizationName}
        roleLabelAr={roleLabelAr}
        onSelectSection={onSelectSection}
      />

      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <TopBar
          locale={locale}
          direction={direction}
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
