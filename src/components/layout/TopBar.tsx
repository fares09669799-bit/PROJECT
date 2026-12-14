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
  onToggleLocale: () => void;
}

export function TopBar({
  locale,
  direction,
  networkStatus,
  pwaState,
  onToggleLocale,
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
              ? 'متصل بالشبكة'
              : 'Online'
            : isArabic
              ? 'غير متصل'
              : 'Offline'}
        </Badge>
        <Badge tone="neutral">{APP_CONFIG.timezone}</Badge>
        <Badge tone="warning">{APP_CONFIG.currency}</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {pwaState.isInstallable && (
          <Button variant="secondary" onClick={() => void pwaState.promptInstall()}>
            {isArabic ? 'تثبيت التطبيق PWA' : 'Install PWA'}
          </Button>
        )}
        {pwaState.needsRefresh && (
          <Button variant="primary" onClick={() => void pwaState.updateServiceWorker()}>
            {isArabic ? 'تحديث الإصدار' : 'Update App'}
          </Button>
        )}
        <Button variant="ghost" onClick={onToggleLocale}>
          {isArabic ? `English (LTR)` : `العربية (RTL)`} · {direction.toUpperCase()}
        </Button>
      </div>
    </header>
  );
}
