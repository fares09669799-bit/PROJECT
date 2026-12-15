import { Building2 } from 'lucide-react';
import type { BranchRow } from '../../types/auth';
import type { AppLocale } from '../../types/common';

interface BranchSelectorProps {
  locale: AppLocale;
  branches: readonly BranchRow[];
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  rightSlot?: React.ReactNode;
}

export function BranchSelector({
  locale,
  branches,
  selectedBranchId,
  onSelectBranch,
  rightSlot,
}: BranchSelectorProps) {
  const isArabic = locale === 'ar';
  const current = branches.find((b) => b.id === selectedBranchId) ?? branches[0];

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-5 py-3.5 shadow-[var(--bm-shadow-xs)]">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bm-primary)] text-[var(--bm-primary-fg)]"
        >
          <Building2 className="h-4 w-4" />
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="text-xs font-medium text-[var(--bm-fg-muted)]">
            {isArabic ? 'الفرع النشط' : 'Active Branch'}
          </span>
          {branches.length <= 1 ? (
            <span className="font-display truncate text-sm font-bold text-[var(--bm-fg)]">
              {current ? `${current.name} (${current.code})` : isArabic ? 'لا يوجد فرع' : 'No branch'}
            </span>
          ) : (
            <select
              aria-label={isArabic ? 'اختيار الفرع' : 'Select Branch'}
              value={selectedBranchId}
              onChange={(e) => onSelectBranch(e.target.value)}
              className="min-h-9 cursor-pointer rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-3 py-1 text-sm font-semibold text-[var(--bm-fg)] transition-colors hover:border-[var(--bm-fg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--bm-ring)]"
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {rightSlot && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--bm-border-subtle)] pt-2.5 sm:border-t-0 sm:pt-0">
          {rightSlot}
        </div>
      )}
    </div>
  );
}
