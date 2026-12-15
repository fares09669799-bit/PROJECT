import { useEffect, useState } from 'react';
import {
  Download,
  Globe,
  Lock,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Share,
  Sun,
  X,
} from 'lucide-react';
import { outboxService, subscribeOutboxChanges } from '../../services/offline/outbox';
import type { AppLocale } from '../../types/common';
import type { NetworkStatusSnapshot } from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
import { Button } from '../ui/Button';

interface TopBarProps {
  locale: AppLocale;
  resolvedTheme: 'light' | 'dark';
  activeGroupLabel?: string;
  activeTitle: string;
  networkStatus: NetworkStatusSnapshot;
  pwaState: PwaInstallState;
  userName: string;
  roleLabelAr: string;
  isOfflineUnlocked: boolean;
  onOpenMenu: () => void;
  onOpenSyncCenter?: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onSignOutOrLock: () => void;
}

export function TopBar({
  locale,
  resolvedTheme,
  activeGroupLabel,
  activeTitle,
  networkStatus,
  pwaState,
  userName,
  roleLabelAr,
  isOfflineUnlocked,
  onOpenMenu,
  onOpenSyncCenter,
  onToggleLocale,
  onToggleTheme,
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

  useEffect(() => {
    if (!showIosGuide) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIosGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showIosGuide]);

  const isEffectiveOnline = networkStatus.isEffectiveOnline && !isOfflineUnlocked;
  const userInitial = (userName.trim().charAt(0) || 'B').toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-20 flex h-[54px] items-center justify-between gap-4 border-b border-[var(--bm-border)] bg-[var(--bm-surface)]/92 px-4 backdrop-blur-md sm:h-[60px] sm:px-8 lg:px-10">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={isArabic ? 'فتح قائمة التنقل' : 'Open navigation menu'}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] text-[var(--bm-fg)] hover:bg-[var(--bm-surface-subtle)] lg:hidden"
          >
            <Menu aria-hidden="true" className="h-4 w-4" />
          </button>

          {/* Contextual Enterprise Breadcrumb + Real Connection Status */}
          <div className="flex min-w-0 items-center gap-2.5">
            {activeGroupLabel && (
              <>
                <span className="hidden shrink-0 text-xs font-medium text-[var(--bm-fg-subtle)] md:inline">
                  {activeGroupLabel}
                </span>
                <span
                  aria-hidden="true"
                  className="hidden text-xs text-[var(--bm-border-strong)] md:inline"
                >
                  /
                </span>
              </>
            )}
            <h1 className="font-display truncate text-sm font-bold text-[var(--bm-fg)] sm:text-[15px]">
              {activeTitle}
            </h1>
            <span
              aria-hidden="true"
              className="hidden h-4 w-px bg-[var(--bm-border)] sm:inline-block"
            />
            <div className="flex items-center gap-2 text-xs text-[var(--bm-fg-muted)]">
              <span className="inline-flex shrink-0 items-center gap-1.5 font-medium whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isEffectiveOnline ? 'bg-[var(--bm-success-dot)]' : 'bg-[var(--bm-warning-dot)]'
                  }`}
                />
                <span className="hidden sm:inline">
                  {isEffectiveOnline
                    ? isArabic
                      ? 'متصل'
                      : 'Online'
                    : networkStatus.isSimulatedOffline
                      ? isArabic
                        ? 'محلي'
                        : 'Offline'
                      : isArabic
                        ? 'دون إنترنت'
                        : 'Offline'}
                </span>
              </span>
              {pendingOutboxCount > 0 &&
                (onOpenSyncCenter ? (
                  <button
                    type="button"
                    onClick={onOpenSyncCenter}
                    className="cursor-pointer font-mono text-[11px] font-semibold text-[var(--bm-accent-text)] underline decoration-[var(--bm-accent-border)] underline-offset-4 tabular-nums hover:opacity-80 whitespace-nowrap"
                  >
                    {isArabic ? `${pendingOutboxCount} للمزامنة` : `${pendingOutboxCount} pending`}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] font-semibold text-[var(--bm-accent-text)] tabular-nums whitespace-nowrap">
                    {isArabic ? `(${pendingOutboxCount} للمزامنة)` : `(${pendingOutboxCount} pending)`}
                  </span>
                ))}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {!pwaState.isStandalone && pwaState.isInstallable && (
            <Button variant="secondary" size="sm" onClick={() => void pwaState.promptInstall()}>
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isArabic ? 'تثبيت' : 'Install'}</span>
            </Button>
          )}
          {!pwaState.isStandalone && !pwaState.isInstallable && pwaState.isIOS && (
            <Button variant="secondary" size="sm" onClick={() => setShowIosGuide(true)}>
              <Share aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isArabic ? 'تثبيت iOS' : 'Install iOS'}</span>
            </Button>
          )}
          {pwaState.needsRefresh && (
            <Button variant="primary" size="sm" onClick={() => void pwaState.updateServiceWorker()}>
              <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{isArabic ? 'تحديث' : 'Update'}</span>
            </Button>
          )}

          {userName && (
            <div className="hidden items-center gap-2.5 pe-1 md:flex">
              <div className="text-end leading-tight">
                <p className="max-w-[160px] truncate text-xs font-semibold text-[var(--bm-fg)]">
                  {userName}
                </p>
                <p className="max-w-[160px] truncate text-[11px] text-[var(--bm-fg-subtle)]">
                  {roleLabelAr}
                </p>
              </div>
              <span
                aria-hidden="true"
                className="font-display inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bm-primary)] text-xs font-bold text-[var(--bm-primary-fg)]"
              >
                {userInitial}
              </span>
              <span aria-hidden="true" className="h-5 w-px bg-[var(--bm-border-subtle)]" />
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="px-2"
            onClick={onToggleTheme}
            aria-label={
              resolvedTheme === 'dark'
                ? isArabic
                  ? 'التبديل إلى الوضع الفاتح'
                  : 'Switch to light mode'
                : isArabic
                  ? 'التبديل إلى الوضع الداكن'
                  : 'Switch to dark mode'
            }
            title={
              resolvedTheme === 'dark'
                ? isArabic
                  ? 'الوضع الفاتح'
                  : 'Light Mode'
                : isArabic
                  ? 'الوضع الداكن'
                  : 'Dark Mode'
            }
          >
            {resolvedTheme === 'dark' ? (
              <Sun aria-hidden="true" className="h-4 w-4 text-[var(--bm-accent-text)]" />
            ) : (
              <Moon aria-hidden="true" className="h-4 w-4" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="px-2.5"
            onClick={onToggleLocale}
            aria-label={isArabic ? 'Switch language to English' : 'تبديل اللغة إلى العربية'}
          >
            <Globe aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="hidden text-xs font-semibold sm:inline">{isArabic ? 'EN' : 'عربي'}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onSignOutOrLock}
            aria-label={
              isOfflineUnlocked
                ? isArabic
                  ? 'قفل الجلسة المحلية'
                  : 'Lock Offline Session'
                : isArabic
                  ? 'تسجيل الخروج'
                  : 'Sign Out'
            }
          >
            {isOfflineUnlocked ? (
              <Lock aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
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
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isArabic ? 'تثبيت BakeManager على iPhone و iPad' : 'Install on iPhone / iPad'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bm-scrim)] p-4 backdrop-blur-[2px] overscroll-contain"
        >
          <div className="w-full max-w-sm rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-5 shadow-[var(--bm-shadow-lg)]">
            <div className="flex items-center justify-between border-b border-[var(--bm-border-subtle)] pb-3">
              <h2 className="font-display text-sm font-semibold text-[var(--bm-fg)]">
                {isArabic ? 'تثبيت BakeManager على iPhone / iPad' : 'Install on iPhone / iPad'}
              </h2>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]"
                aria-label={isArabic ? 'إغلاق' : 'Close'}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 list-decimal space-y-2.5 ps-5 text-xs leading-relaxed text-[var(--bm-fg-muted)]">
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
