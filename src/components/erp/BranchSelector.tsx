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
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
          <Building2 className="h-4 w-4" />
        </span>
        <div>
          <p className="text-[11px] font-medium text-stone-500">
            {isArabic ? 'الفرع النشط' : 'Active Branch'}
          </p>
          {branches.length <= 1 ? (
            <p className="text-sm font-bold text-stone-900">
              {current ? `${current.name} (${current.code})` : isArabic ? 'لا يوجد فرع' : 'No branch'}
            </p>
          ) : (
            <select
              aria-label={isArabic ? 'اختيار الفرع' : 'Select Branch'}
              value={selectedBranchId}
              onChange={(e) => onSelectBranch(e.target.value)}
              className="mt-0.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-sm font-bold text-stone-900 outline-none focus:border-amber-700"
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

      {rightSlot && <div className="flex flex-wrap items-center gap-2">{rightSlot}</div>}
    </div>
  );
}
