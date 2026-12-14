import type { AppLocale, ShellNavItem, ShellNavSectionId } from '../../types/common';

interface MobileBottomNavProps {
  items: readonly ShellNavItem[];
  activeSection: ShellNavSectionId;
  locale: AppLocale;
  onSelectSection: (section: ShellNavSectionId) => void;
}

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
      className="fixed inset-x-0 bottom-0 z-20 flex gap-1 overflow-x-auto border-t border-amber-200 bg-white/95 px-2 py-1.5 backdrop-blur-xs md:hidden"
    >
      {items.map((item) => {
        const isActive = item.id === activeSection;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectSection(item.id)}
            className={`flex min-w-20 flex-1 flex-col items-center justify-center rounded-xl px-2 py-2 text-center text-[11px] font-semibold transition-colors ${
              isActive ? 'bg-amber-100 text-amber-950' : 'text-stone-600 hover:bg-amber-50'
            }`}
          >
            <span className="line-clamp-2">{isArabic ? item.labelAr : item.labelEn}</span>
          </button>
        );
      })}
    </nav>
  );
}
