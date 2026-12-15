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
        <p className="px-3 pb-1.5 pt-1 text-[11px] font-semibold tracking-wide text-[var(--bm-sidebar-subtle)]">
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
              className={`group flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-start text-[13px] transition-[background-color,color,box-shadow] duration-150 ${
                isActive
                  ? 'bg-[var(--bm-sidebar-active)] font-semibold text-[var(--bm-sidebar-fg)] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]'
                  : 'font-medium text-[var(--bm-sidebar-muted)] hover:bg-[var(--bm-sidebar-hover)] hover:text-[var(--bm-sidebar-fg)]'
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ${
                  isActive
                    ? 'bg-[var(--bm-sidebar-accent)]/18 text-[var(--bm-sidebar-accent)]'
                    : 'text-[var(--bm-sidebar-subtle)] group-hover:text-[var(--bm-sidebar-fg)]'
                }`}
              >
                <Icon aria-hidden="true" className="h-[15px] w-[15px]" />
              </span>
              <span className="truncate">{isArabic ? item.labelAr : item.labelEn}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const navContent = (showCloseButton: boolean) => (
    <div className="bm-sidebar-scroll flex h-full flex-col justify-between overflow-y-auto px-3.5 py-5">
      <div className="space-y-6">
        {/* Signature Organization Brand Lockup */}
        <div className="flex items-center justify-between gap-2.5 border-b border-[var(--bm-sidebar-border)] px-1 pb-5">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-xl shadow-xs ring-1 ring-white/15"
            />
            <div className="min-w-0">
              <p className="font-display truncate text-sm font-bold leading-snug text-[var(--bm-sidebar-fg)]">
                {organizationName}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--bm-sidebar-muted)]">
                {roleLabelAr}
              </p>
            </div>
          </div>
          {showCloseButton && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label={isArabic ? 'إغلاق القائمة' : 'Close menu'}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--bm-sidebar-muted)] hover:bg-[var(--bm-sidebar-hover)] hover:text-[var(--bm-sidebar-fg)]"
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

      {/* Architectural Brand Footer */}
      <div className="mt-7 rounded-xl border border-[var(--bm-sidebar-border)] bg-[var(--bm-sidebar-bg-deep)]/70 px-3.5 py-3 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <p translate="no" className="font-display font-bold tracking-tight text-[var(--bm-sidebar-fg)]">
            BakeManager
          </p>
          <span className="font-mono text-[10px] font-semibold text-[var(--bm-sidebar-accent)]">
            {APP_CONFIG.currency}
          </span>
        </div>
        <p className="mt-1 font-mono text-[10px] text-[var(--bm-sidebar-subtle)] tabular-nums">
          {APP_CONFIG.timezone}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-[264px] shrink-0 border-e border-[var(--bm-sidebar-border)] bg-[var(--bm-sidebar-bg)] text-[var(--bm-sidebar-fg)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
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
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-e border-[var(--bm-sidebar-border)] bg-[var(--bm-sidebar-bg)] text-[var(--bm-sidebar-fg)] shadow-[var(--bm-shadow-lg)] overscroll-contain">
            {navContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
