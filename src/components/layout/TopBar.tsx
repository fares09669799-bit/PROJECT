import { useEffect, useState } from 'react';
import { Download, Globe, Lock, LogOut, RefreshCw, Share, X } from 'lucide-react';
import { APP_CONFIG } from '../../config/app.config';
import { outboxService, subscribeOutboxChanges } from '../../services/offline/outbox';
import type { AppLocale } from '../../types/common';
import type { NetworkStatusSnapshot } from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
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
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    let active = true;
    const loadCount = async () => {
      const count = await outboxService.getPendingCount();
      if (active) setPendingOutboxCount(count);
    };
    void Promise.resolve().then(() => {
      if (active) void loadCount();
    });
    const unsubscribe = subscribeOutboxChanges(() => {
      void loadCount();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const isEffectiveOnline = networkStatus.isEffectiveOnline && !isOfflineUnlocked;

  return (
    <>
      <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-4 py-2.5 backdrop-blur-xs sm:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold text-stone-900">{activeTitle}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-stone-700">
              <span
                className={`h-2 w-2 rounded-full ${
                  isEffectiveOnline ? 'bg-emerald-600' : 'bg-amber-600'
                }`}
              />
              {isEffectiveOnline
                ? isArabic
                  ? 'متصل'
                  : 'Online'
                : networkStatus.isSimulatedOffline
                  ? isArabic
                    ? 'محلي (محاكاة انقطاع)'
                    : 'Offline (Simulated)'
                  : isArabic
                    ? 'عمل محلي دون إنترنت'
                    : 'Offline Mode'}
            </span>
            {pendingOutboxCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-800 tabular-nums">
                  {isArabic
                    ? `${pendingOutboxCount} بانتظار المزامنة`
                    : `${pendingOutboxCount} pending sync`}
                </span>
              </>
            )}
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
            <span className="hidden font-medium text-stone-600 md:inline">
              {APP_CONFIG.currency}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!pwaState.isStandalone && pwaState.isInstallable && (
            <Button variant="secondary" onClick={() => void pwaState.promptInstall()}>
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isArabic ? 'تثبيت' : 'Install'}</span>
            </Button>
          )}
          {!pwaState.isStandalone && !pwaState.isInstallable && pwaState.isIOS && (
            <Button variant="secondary" onClick={() => setShowIosGuide(true)}>
              <Share className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isArabic ? 'تثبيت iOS' : 'Install iOS'}
              </span>
            </Button>
          )}
          {pwaState.needsRefresh && (
            <Button variant="primary" onClick={() => void pwaState.updateServiceWorker()}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isArabic ? 'تحديث' : 'Update'}</span>
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={onToggleLocale}
            aria-label={isArabic ? 'Switch language' : 'تبديل اللغة'}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isArabic ? 'EN' : 'عربي'}</span>
          </Button>
          <Button variant="secondary" onClick={onSignOutOrLock}>
            {isOfflineUnlocked ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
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

      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-5 shadow-lg">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-sm font-bold text-stone-900">
                {isArabic ? 'تثبيت BakeManager على iPhone / iPad' : 'Install on iPhone / iPad'}
              </h2>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
                aria-label={isArabic ? 'إغلاق' : 'Close'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 list-decimal space-y-2.5 ps-5 text-xs leading-relaxed text-stone-700">
              <li>
                {isArabic
                  ? 'اضغط على أيقونة المشاركة (Share) أسفل متصفح Safari.'
                  : 'Tap the Share icon in the Safari toolbar.'}
              </li>
              <li>
                {isArabic
                  ? 'اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).'
                  : 'Select "Add to Home Screen".'}
              </li>
              <li>
                {isArabic
                  ? 'اضغط «إضافة» (Add) لتشغيل التطبيق بوضع كامل الشاشة مع العمل دون إنترنت.'
                  : 'Tap "Add" to launch BakeManager in standalone offline-ready mode.'}
              </li>
            </ol>
            <div className="mt-5 flex justify-end">
              <Button variant="primary" onClick={() => setShowIosGuide(false)}>
                {isArabic ? 'حسناً' : 'Got it'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
