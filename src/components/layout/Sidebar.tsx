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

interface SidebarProps {
  items: readonly ShellNavItem[];
  activeSection: ShellNavSectionId;
  locale: AppLocale;
  organizationName: string;
  roleLabelAr: string;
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
  onSelectSection,
}: SidebarProps) {
  const isArabic = locale === 'ar';
  const executiveItems = items.filter((i) => i.group === 'executive');
  const operationsItems = items.filter((i) => i.group === 'operations');
  const organizationItems = items.filter((i) => i.group === 'organization');

  const renderGroup = (title: string, groupItems: readonly ShellNavItem[]) => {
    if (groupItems.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-3 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-stone-500">
          {title}
        </p>
        {groupItems.map((item) => {
          const isActive = item.id === activeSection;
          const Icon = SECTION_ICONS[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-amber-800 text-white'
                  : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-amber-100' : 'text-stone-500'}`} />
              <span className="truncate">{isArabic ? item.labelAr : item.labelEn}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <aside className="hidden w-64 shrink-0 border-e border-stone-200 bg-white p-4 md:flex md:flex-col md:justify-between">
      <div className="space-y-5">
        <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
          <img
            src="/icons/icon.svg"
            alt="BakeManager"
            className="h-9 w-9 shrink-0 rounded-lg bg-amber-50 p-1"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-stone-900">{organizationName}</p>
            <p className="truncate text-xs text-stone-500">{roleLabelAr}</p>
          </div>
        </div>

        <nav aria-label={isArabic ? 'القائمة الرئيسية' : 'Main Navigation'} className="space-y-4">
          {renderGroup(isArabic ? 'الإدارة والتقارير' : 'Executive & Reports', executiveItems)}
          {renderGroup(isArabic ? 'العمليات اليومية' : 'Daily Operations', operationsItems)}
          {renderGroup(isArabic ? 'المؤسسة والصلاحيات' : 'Organization & Access', organizationItems)}
        </nav>
      </div>

      <div className="border-t border-stone-100 pt-3 text-xs text-stone-500">
        <p className="font-semibold text-stone-800">BakeManager V2.0</p>
        <p className="mt-0.5">
          {isArabic ? 'العيش البلدي · SDG · Africa/Khartoum' : 'Baladi Bread · SDG · Africa/Khartoum'}
        </p>
      </div>
    </aside>
  );
}
