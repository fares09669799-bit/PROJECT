import {
  ArrowLeftRight,
  Boxes,
  Building2,
  FileBarChart2,
  Flame,
  LayoutDashboard,
  Receipt,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Tag,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect } from 'react';
import { APP_CONFIG } from '../../config/app.config';
import type { AppLocale, ShellNavItem, ShellNavSectionId } from '../../types/common';

interface SidebarProps {
  items: readonly ShellNavItem[];
  activeSection: ShellNavSectionId;
  locale: AppLocale;
  organizationName: string;
  roleLabelAr: string;
  isDrawerOpen: boolean;
  onCloseDrawer: () => void;
  onSelectSection: (section: ShellNavSectionId) => void;
}

const SECTION_ICONS: Record<ShellNavSectionId, LucideIcon> = {
  'owner-dashboard': LayoutDashboard,
  'reports-center': FileBarChart2,
  'pos-terminal': ShoppingBag,
  'cash-shifts': Wallet,
  'sync-center': RefreshCw,
  'stock-transfers': ArrowLeftRight,
  'suppliers-purchases': Truck,
  'inventory-ledgers': Boxes,
  'recipes-production': Flame,
  'expenses-payroll': Receipt,
  'access-overview': ShieldCheck,
  'bakeries-branches': Building2,
  'users-rbac': Users,
  'products-pricing': Tag,
  'devices-provisioning': Smartphone,
};

export function Sidebar({
  items,
  activeSection,
  locale,
  organizationName,
  roleLabelAr,
  isDrawerOpen,
  onCloseDrawer,
  onSelectSection,
}: SidebarProps) {
  const isArabic = locale === 'ar';
  const executiveItems = items.filter((i) => i.group === 'executive');
  const operationsItems = items.filter((i) => i.group === 'operations');
  const organizationItems = items.filter((i) => i.group === 'organization');

  useEffect(() => {
    if (!isDrawerOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDrawerOpen, onCloseDrawer]);

  const handlePick = (id: ShellNavSectionId) => {
    onSelectSection(id);
    onCloseDrawer();
  };

  const renderGroup = (title: string, groupItems: readonly ShellNavItem[]) => {
    if (groupItems.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-3 pb-1.5 pt-1 text-[11px] font-semibold tracking-wide text-[var(--bm-fg-subtle)]">
          {title}
        </p>
        {groupItems.map((item) => {
          const isActive = item.id === activeSection;
          const Icon = SECTION_ICONS[item.id];
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => handlePick(item.id)}
              className={`relative flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-start text-[13px] transition-colors duration-150 ${
                isActive
                  ? 'bg-[var(--bm-surface-hover)] font-semibold text-[var(--bm-fg)]'
                  : 'font-medium text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[var(--bm-accent)]"
                />
              )}
              <Icon
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-[var(--bm-accent)]' : 'text-[var(--bm-fg-subtle)]'
                }`}
              />
              <span className="truncate">{isArabic ? item.labelAr : item.labelEn}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const navContent = (showCloseButton: boolean) => (
    <div className="flex h-full flex-col justify-between overflow-y-auto px-4 py-5">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2.5 border-b border-[var(--bm-border-subtle)] pb-5">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={34}
              height={34}
              className="h-8.5 w-8.5 shrink-0 rounded-lg"
            />
            <div className="min-w-0">
              <p className="font-display truncate text-sm font-bold text-[var(--bm-fg)]">
                {organizationName}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-[var(--bm-fg-subtle)]">
                {roleLabelAr}
              </p>
            </div>
          </div>
          {showCloseButton && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label={isArabic ? 'إغلاق القائمة' : 'Close menu'}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav aria-label={isArabic ? 'القائمة الرئيسية' : 'Main Navigation'} className="space-y-5">
          {renderGroup(isArabic ? 'الإدارة والتقارير' : 'Executive & Reports', executiveItems)}
          {renderGroup(isArabic ? 'العمليات اليومية' : 'Daily Operations', operationsItems)}
          {renderGroup(isArabic ? 'المؤسسة والصلاحيات' : 'Organization & Access', organizationItems)}
        </nav>
      </div>

      <div className="mt-8 border-t border-[var(--bm-border-subtle)] px-3 pt-4 text-[11px] text-[var(--bm-fg-subtle)]">
        <p translate="no" className="font-display font-semibold text-[var(--bm-fg)]">
          BakeManager
        </p>
        <p className="mt-0.5 tabular-nums">
          {APP_CONFIG.currency} · {APP_CONFIG.timezone}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 border-e border-[var(--bm-border)] bg-[var(--bm-surface)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        {navContent(false)}
      </aside>

      {isDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isArabic ? 'قائمة التنقل' : 'Navigation Menu'}
          className="fixed inset-0 z-40 flex lg:hidden"
        >
          <div
            aria-hidden="true"
            onClick={onCloseDrawer}
            className="fixed inset-0 bg-[var(--bm-scrim)] backdrop-blur-[2px]"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-e border-[var(--bm-border)] bg-[var(--bm-surface)] shadow-[var(--bm-shadow-lg)] overscroll-contain">
            {navContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
