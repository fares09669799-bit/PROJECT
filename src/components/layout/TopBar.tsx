import type { AppLocale, TextDirection } from '../../types/common';
import type { NetworkStatusSnapshot } from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
import { APP_CONFIG } from '../../config/app.config';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface TopBarProps {
  locale: AppLocale;
  direction: TextDirection;
  networkStatus: NetworkStatusSnapshot;
  pwaState: PwaInstallState;
  userName: string;
  roleLabelAr: string;
  isOfflineUnlocked: boolean;
  onToggleLocale: () => void;
  onSignOutOrLock: () => void;
}

export function TopBar({
  locale,
  direction,
  networkStatus,
  pwaState,
  userName,
  roleLabelAr,
  isOfflineUnlocked,
  onToggleLocale,
  onSignOutOrLock,
}: TopBarProps) {
  const isArabic = locale === 'ar';

  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/80 bg-white/95 px-4 py-3 backdrop-blur-xs sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-bold text-stone-900 md:hidden">{APP_CONFIG.appName}</span>
        <Badge tone={networkStatus.isBrowserOnline ? 'success' : 'danger'}>
          <span
            className={`h-2 w-2 rounded-full ${
              networkStatus.isBrowserOnline ? 'bg-emerald-600' : 'bg-rose-600'
            }`}
          />
          {networkStatus.isBrowserOnline
            ? isArabic
              ? 'متصل'
              : 'Online'
            : isArabic
              ? 'غير متصل'
              : 'Offline'}
        </Badge>
        <Badge tone="warning">{roleLabelAr}</Badge>
        <span className="hidden text-xs font-medium text-stone-600 sm:inline">{userName}</span>
        <Badge tone="neutral">{APP_CONFIG.currency}</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {pwaState.isInstallable && (
          <Button variant="secondary" onClick={() => void pwaState.promptInstall()}>
            {isArabic ? 'تثبيت PWA' : 'Install PWA'}
          </Button>
        )}
        {pwaState.needsRefresh && (
          <Button variant="primary" onClick={() => void pwaState.updateServiceWorker()}>
            {isArabic ? 'تحديث' : 'Update'}
          </Button>
        )}
        <Button variant="ghost" onClick={onToggleLocale}>
          {isArabic ? 'EN' : 'عربي'} · {direction.toUpperCase()}
        </Button>
        <Button variant="secondary" onClick={onSignOutOrLock}>
          {isOfflineUnlocked
            ? isArabic
              ? 'قفل الجلسة'
              : 'Lock PIN'
            : isArabic
              ? 'تسجيل الخروج'
              : 'Sign Out'}
        </Button>
      </div>
    </header>
  );
}
