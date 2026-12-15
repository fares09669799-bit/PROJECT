import {
  ArrowLeftRight,
  Boxes,
  Building2,
  FileBarChart2,
  Flame,
  LayoutDashboard,
  LayoutGrid,
  Receipt,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Tag,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { AppLocale, ShellNavItem, ShellNavSectionId } from '../../types/common';

interface MobileBottomNavProps {
  items: readonly ShellNavItem[];
  activeSection: ShellNavSectionId;
  locale: AppLocale;
  onSelectSection: (section: ShellNavSectionId) => void;
  onOpenMenu: () => void;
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

const SHORT_LABELS: Record<ShellNavSectionId, { ar: string; en: string }> = {
  'owner-dashboard': { ar: 'الرئيسية', en: 'Dashboard' },
  'reports-center': { ar: 'التقارير', en: 'Reports' },
  'pos-terminal': { ar: 'البيع', en: 'POS' },
  'cash-shifts': { ar: 'الصندوق', en: 'Cash' },
  'sync-center': { ar: 'المزامنة', en: 'Sync' },
  'stock-transfers': { ar: 'التحويلات', en: 'Transfers' },
  'suppliers-purchases': { ar: 'المشتريات', en: 'Purchases' },
  'inventory-ledgers': { ar: 'المخزون', en: 'Stock' },
  'recipes-production': { ar: 'الإنتاج', en: 'Produce' },
  'expenses-payroll': { ar: 'المصروفات', en: 'Costs' },
  'access-overview': { ar: 'الهوية', en: 'Access' },
  'bakeries-branches': { ar: 'الفروع', en: 'Branches' },
  'users-rbac': { ar: 'المستخدمون', en: 'Staff' },
  'products-pricing': { ar: 'الأسعار', en: 'Prices' },
  'devices-provisioning': { ar: 'الأجهزة', en: 'Devices' },
};

const PRIORITY_MOBILE_ORDER: readonly ShellNavSectionId[] = [
  'owner-dashboard',
  'pos-terminal',
  'cash-shifts',
  'reports-center',
  'sync-center',
];

export function MobileBottomNav({
  items,
  activeSection,
  locale,
  onSelectSection,
  onOpenMenu,
}: MobileBottomNavProps) {
  const isArabic = locale === 'ar';

  const hasOverflowDrawer = items.length > 5;
  const visibleItems: readonly ShellNavItem[] = hasOverflowDrawer
    ? (() => {
        const picked: ShellNavItem[] = [];
        for (const id of PRIORITY_MOBILE_ORDER) {
          const found = items.find((i) => i.id === id);
          if (found && picked.length < 4) picked.push(found);
        }
        for (const item of items) {
          if (picked.length >= 4) break;
          if (!picked.some((p) => p.id === item.id)) picked.push(item);
        }
        return picked;
      })()
    : items;

  const isDrawerSectionActive =
    hasOverflowDrawer && !visibleItems.some((item) => item.id === activeSection);

  return (
    <nav
      aria-label={isArabic ? 'التنقل السريع' : 'Mobile Navigation'}
      className="fixed inset-x-0 bottom-0 z-20 flex items-stretch border-t border-[var(--bm-border)] bg-[var(--bm-surface)]/95 px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-sm md:hidden"
    >
      {visibleItems.map((item) => {
        const isActive = item.id === activeSection;
        const Icon = SECTION_ICONS[item.id];
        const shortLabel = SHORT_LABELS[item.id];
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectSection(item.id)}
            className={`relative flex min-h-[52px] min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1 text-center text-[11px] transition-colors duration-150 ${
              isActive
                ? 'font-semibold text-[var(--bm-fg)]'
                : 'font-medium text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
            }`}
          >
            {isActive && (
              <span
                aria-hidden="true"
                className="absolute inset-x-4 top-0 h-[2px] rounded-full bg-[var(--bm-accent)]"
              />
            )}
            <Icon
              aria-hidden="true"
              className={`h-[18px] w-[18px] shrink-0 ${
                isActive ? 'text-[var(--bm-accent)]' : 'text-[var(--bm-fg-subtle)]'
              }`}
            />
            <span className="max-w-full truncate">{isArabic ? shortLabel.ar : shortLabel.en}</span>
          </button>
        );
      })}

      {hasOverflowDrawer && (
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={isArabic ? 'عرض كافة الأقسام' : 'Open all sections'}
          className={`relative flex min-h-[52px] min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1 text-center text-[11px] transition-colors duration-150 ${
            isDrawerSectionActive
              ? 'font-semibold text-[var(--bm-fg)]'
              : 'font-medium text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
          }`}
        >
          {isDrawerSectionActive && (
            <span
              aria-hidden="true"
              className="absolute inset-x-4 top-0 h-[2px] rounded-full bg-[var(--bm-accent)]"
            />
          )}
          <LayoutGrid
            aria-hidden="true"
            className={`h-[18px] w-[18px] shrink-0 ${
              isDrawerSectionActive ? 'text-[var(--bm-accent)]' : 'text-[var(--bm-fg-subtle)]'
            }`}
          />
          <span className="max-w-full truncate">{isArabic ? 'المزيد' : 'More'}</span>
        </button>
      )}
    </nav>
  );
}
