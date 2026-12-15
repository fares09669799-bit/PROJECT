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
  type LucideIcon,
} from 'lucide-react';
import type { AppLocale, ShellNavItem, ShellNavSectionId } from '../../types/common';

interface MobileBottomNavProps {
  items: readonly ShellNavItem[];
  activeSection: ShellNavSectionId;
  locale: AppLocale;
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

export function MobileBottomNav({
  items,
  activeSection,
  locale,
  onSelectSection,
}: MobileBottomNavProps) {
  const isArabic = locale === 'ar';

  return (
    <nav
      aria-label={isArabic ? 'التنقل السريع' : 'Mobile Navigation'}
      className="fixed inset-x-0 bottom-0 z-20 flex snap-x gap-1 overflow-x-auto border-t border-[var(--bm-border)] bg-[var(--bm-surface)]/95 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-sm md:hidden"
    >
      {items.map((item) => {
        const isActive = item.id === activeSection;
        const Icon = SECTION_ICONS[item.id];
        const shortLabel = SHORT_LABELS[item.id];
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectSection(item.id)}
            className={`flex min-h-11 min-w-[70px] shrink-0 cursor-pointer snap-start flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-center text-[11px] font-semibold transition-[background-color,color] duration-150 ${
              isActive
                ? 'bg-[var(--bm-accent)] text-[var(--bm-accent-fg)]'
                : 'text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]'
            }`}
          >
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="max-w-full truncate">{isArabic ? shortLabel.ar : shortLabel.en}</span>
          </button>
        );
      })}
    </nav>
  );
}
