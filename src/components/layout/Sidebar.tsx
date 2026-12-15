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
        <p className="px-3 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-[var(--bm-fg-subtle)]">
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
              className={`flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-start text-sm font-medium transition-[background-color,color] duration-150 ${
                isActive
                  ? 'bg-[var(--bm-accent)] text-[var(--bm-accent-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]'
              }`}
            >
              <Icon
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-[var(--bm-accent-fg)]' : 'text-[var(--bm-fg-subtle)]'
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
    <div className="flex h-full flex-col justify-between overflow-y-auto p-4">
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--bm-border-subtle)] pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/icons/icon.svg"
              alt="BakeManager"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-xl border border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)] p-1"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--bm-fg)]">{organizationName}</p>
              <p className="truncate text-xs text-[var(--bm-fg-muted)]">{roleLabelAr}</p>
            </div>
          </div>
          {showCloseButton && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label={isArabic ? 'إغلاق القائمة' : 'Close menu'}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav aria-label={isArabic ? 'القائمة الرئيسية' : 'Main Navigation'} className="space-y-4">
          {renderGroup(isArabic ? 'الإدارة والتقارير' : 'Executive & Reports', executiveItems)}
          {renderGroup(isArabic ? 'العمليات اليومية' : 'Daily Operations', operationsItems)}
          {renderGroup(isArabic ? 'المؤسسة والصلاحيات' : 'Organization & Access', organizationItems)}
        </nav>
      </div>

      <div className="mt-6 border-t border-[var(--bm-border-subtle)] pt-3 text-xs text-[var(--bm-fg-muted)]">
        <p translate="no" className="font-bold text-[var(--bm-fg)]">
          BakeManager V2.0
        </p>
        <p className="mt-0.5 text-[11px] text-[var(--bm-fg-subtle)]">
          {isArabic ? 'العيش البلدي · SDG · Africa/Khartoum' : 'Baladi Bread · SDG · Africa/Khartoum'}
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Persistent Desktop Sidebar (>= 1024px) */}
      <aside className="hidden w-64 shrink-0 border-e border-[var(--bm-border)] bg-[var(--bm-surface)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        {navContent(false)}
      </aside>

      {/* Tablet / Mobile Slide-Over Drawer (< 1024px) */}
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
