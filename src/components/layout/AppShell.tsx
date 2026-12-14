import type { ReactNode } from 'react';
import type { AppLocale, ShellNavSectionId, TextDirection } from '../../types/common';
import type { NetworkStatusSnapshot } from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
import { SHELL_NAV_ITEMS } from '../../config/app.config';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AppShellProps {
  locale: AppLocale;
  direction: TextDirection;
  activeSection: ShellNavSectionId;
  networkStatus: NetworkStatusSnapshot;
  pwaState: PwaInstallState;
  onSelectSection: (section: ShellNavSectionId) => void;
  onToggleLocale: () => void;
  children: ReactNode;
}

export function AppShell({
  locale,
  direction,
  activeSection,
  networkStatus,
  pwaState,
  onSelectSection,
  onToggleLocale,
  children,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen bg-amber-50/40 text-stone-900">
      <Sidebar
        items={SHELL_NAV_ITEMS}
        activeSection={activeSection}
        locale={locale}
        onSelectSection={onSelectSection}
      />

      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <TopBar
          locale={locale}
          direction={direction}
          networkStatus={networkStatus}
          pwaState={pwaState}
          onToggleLocale={onToggleLocale}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">{children}</main>
      </div>

      <MobileBottomNav
        items={SHELL_NAV_ITEMS}
        activeSection={activeSection}
        locale={locale}
        onSelectSection={onSelectSection}
      />
    </div>
  );
}
