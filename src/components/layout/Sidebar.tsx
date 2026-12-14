import type { AppLocale, ShellNavItem, ShellNavSectionId } from '../../types/common';

interface SidebarProps {
  items: readonly ShellNavItem[];
  activeSection: ShellNavSectionId;
  locale: AppLocale;
  organizationName: string;
  roleLabelAr: string;
  onSelectSection: (section: ShellNavSectionId) => void;
}

export function Sidebar({
  items,
  activeSection,
  locale,
  organizationName,
  roleLabelAr,
  onSelectSection,
}: SidebarProps) {
  const isArabic = locale === 'ar';

  return (
    <aside className="hidden w-72 shrink-0 border-e border-amber-200/80 bg-white/95 p-4 md:flex md:flex-col md:justify-between">
      <div>
        <div className="mb-6 flex items-center gap-3 rounded-2xl bg-amber-900 px-4 py-3 text-amber-50">
          <img
            src="/icons/icon.svg"
            alt="BakeManager"
            className="h-9 w-9 shrink-0 rounded-lg bg-amber-100 p-0.5"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{organizationName}</p>
            <p className="truncate text-xs text-amber-200">{roleLabelAr}</p>
          </div>
        </div>

        <nav aria-label={isArabic ? 'القائمة الرئيسية' : 'Main Navigation'} className="space-y-1.5">
          {items.map((item) => {
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-start text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-amber-100 text-amber-950'
                    : 'text-stone-700 hover:bg-amber-50 hover:text-stone-950'
                }`}
              >
                <span className="truncate">{isArabic ? item.labelAr : item.labelEn}</span>
                <span className="rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                  {item.phaseBadge}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-stone-600">
        <p className="font-semibold text-amber-950">
          {isArabic ? 'المرحلة 3: الهوية والصلاحيات' : 'Phase 3: Auth & Org RBAC'}
        </p>
        <p className="mt-1">
          {isArabic
            ? 'تسجيل الدخول، Edge Function للمستخدمين، عزل الفروع عبر RLS، وتسعير العيش البلدي.'
            : 'Auth, Edge Function staff provisioning, RLS branch isolation, & pricing.'}
        </p>
      </div>
    </aside>
  );
}
