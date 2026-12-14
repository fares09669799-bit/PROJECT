import { Download, Globe, Lock, LogOut, RefreshCw } from 'lucide-react';
import type { AppLocale } from '../../types/common';
import type { NetworkStatusSnapshot } from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
import { APP_CONFIG } from '../../config/app.config';
import { Button } from '../ui/Button';

interface TopBarProps {
  locale: AppLocale;
  activeTitle: string;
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
  activeTitle,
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
    <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-4 py-2.5 backdrop-blur-xs sm:px-6">
      <div className="min-w-0">
        <h1 className="truncate text-base font-bold text-stone-900">{activeTitle}</h1>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-stone-700">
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
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{roleLabelAr}</span>
          {userName && (
            <>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden truncate sm:inline">{userName}</span>
            </>
          )}
          <span aria-hidden="true" className="hidden md:inline">
            ·
          </span>
          <span className="hidden font-medium text-stone-600 md:inline">{APP_CONFIG.currency}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {pwaState.isInstallable && (
          <Button variant="secondary" onClick={() => void pwaState.promptInstall()}>
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isArabic ? 'تثبيت' : 'Install'}</span>
          </Button>
        )}
        {pwaState.needsRefresh && (
          <Button variant="primary" onClick={() => void pwaState.updateServiceWorker()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{isArabic ? 'تحديث' : 'Update'}</span>
          </Button>
        )}
        <Button variant="ghost" onClick={onToggleLocale} aria-label={isArabic ? 'Switch language' : 'تبديل اللغة'}>
          <Globe className="h-3.5 w-3.5" />
          <span>{isArabic ? 'EN' : 'عربي'}</span>
        </Button>
        <Button variant="secondary" onClick={onSignOutOrLock}>
          {isOfflineUnlocked ? <Lock className="h-3.5 w-3.5" /> : <LogOut className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">
            {isOfflineUnlocked
              ? isArabic
                ? 'قفل'
                : 'Lock'
              : isArabic
                ? 'خروج'
                : 'Sign Out'}
          </span>
        </Button>
      </div>
    </header>
  );
}
