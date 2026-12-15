import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Building2, FileBarChart2, Filter } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import type { BranchExecutiveMetrics, ExecutiveDashboardSnapshot } from '../../domain/reportingEngine';
import type { AppLocale } from '../../types/common';
import { formatSdgCurrency } from '../../utils/currency';

type SortKey =
  | 'sales'
  | 'loaves'
  | 'flour'
  | 'operatingProfit'
  | 'waste'
  | 'netProfit'
  | 'margin';

interface BranchComparisonTableProps {
  snapshot: ExecutiveDashboardSnapshot;
  locale: AppLocale;
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  onOpenReports: () => void;
}

function getMetricSortValue(m: BranchExecutiveMetrics, key: SortKey): number {
  switch (key) {
    case 'sales':
      return m.totalSalesSdg;
    case 'loaves':
      return m.loavesSold;
    case 'flour':
      return m.flourConsumedKg;
    case 'operatingProfit':
      return m.operatingProfitSdg;
    case 'waste':
      return m.totalWasteAndLossSdg;
    case 'netProfit':
      return m.netProfitSdg;
    case 'margin':
      return m.netProfitMarginPct;
  }
}

export function BranchComparisonTable({
  snapshot,
  locale,
  selectedBranchId,
  onSelectBranch,
  onOpenReports,
}: BranchComparisonTableProps) {
  const isArabic = locale === 'ar';
  const numLocale = isArabic ? 'ar-SD' : 'en-US';
  const [sortKey, setSortKey] = useState<SortKey>('sales');
  const [sortDesc, setSortDesc] = useState(true);

  const connectivityByBranchId = useMemo(
    () => new Map(snapshot.connectivity.map((c) => [c.branchId, c])),
    [snapshot.connectivity],
  );

  const sortedMetrics = useMemo(() => {
    const items = [...snapshot.branchMetrics];
    items.sort((a, b) => {
      const diff = getMetricSortValue(a, sortKey) - getMetricSortValue(b, sortKey);
      return sortDesc ? -diff : diff;
    });
    return items;
  }, [snapshot.branchMetrics, sortKey, sortDesc]);

  const toggleSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) {
      setSortDesc((prev) => !prev);
    } else {
      setSortKey(nextKey);
      setSortDesc(true);
    }
  };

  const renderSortIcon = (colKey: SortKey) => {
    if (sortKey !== colKey) {
      return <ArrowUpDown aria-hidden="true" className="h-3 w-3 opacity-40" />;
    }
    return sortDesc ? (
      <ArrowDown aria-hidden="true" className="h-3 w-3 text-[var(--bm-accent)]" />
    ) : (
      <ArrowUp aria-hidden="true" className="h-3 w-3 text-[var(--bm-accent)]" />
    );
  };

  const totalFlourKg = snapshot.branchMetrics.reduce((s, m) => s + m.flourConsumedKg, 0);

  return (
    <Card
      noPadding
      title={
        isArabic
          ? 'مصفوفة الأداء المالي والتشغيلي للفروع'
          : 'Branch Financial & Operational Matrix'
      }
      subtitle={
        isArabic
          ? 'انقر على أي عمود للفرز، أو اختر فرعاً لتضييق نطاق المؤشرات'
          : 'Click column headers to sort or click any branch to focus dashboard metrics'
      }
      actions={
        <Button variant="secondary" size="sm" onClick={onOpenReports}>
          <FileBarChart2 aria-hidden="true" className="h-3.5 w-3.5" />
          {isArabic ? 'مركز التقارير (15)' : 'Reports Center (15)'}
        </Button>
      }
    >
      {sortedMetrics.length === 0 ? (
        <div className="p-5">
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title={isArabic ? 'لا توجد فروع نشطة ضمن النطاق المحدد' : 'No branches in selected filter'}
          />
        </div>
      ) : (
        <>
          {/* Mobile Flat Hairline List (< md) — Zero Nested Cards */}
          <div className="divide-y divide-[var(--bm-border-subtle)] md:hidden">
            {sortedMetrics.map((m) => {
              const conn = connectivityByBranchId.get(m.branchId);
              const isSelected = selectedBranchId === m.branchId;
              const salesSharePct =
                snapshot.totalSyncedSalesSdg > 0
                  ? Math.round((m.totalSalesSdg / snapshot.totalSyncedSalesSdg) * 100)
                  : 0;
              return (
                <div
                  key={m.branchId}
                  className={`p-4 transition-colors ${
                    isSelected ? 'bg-[var(--bm-accent-soft)]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: conn?.isOffline
                              ? 'var(--bm-danger-dot)'
                              : 'var(--bm-success-dot)',
                          }}
                        />
                        <p className="truncate text-sm font-semibold text-[var(--bm-fg)]">
                          {m.branchName}
                        </p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--bm-fg-muted)]">
                        {m.bakeryName} · <span className="font-mono">{m.branchCode}</span>
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        m.netProfitSdg >= 0
                          ? 'text-[var(--bm-success-fg)]'
                          : 'text-[var(--bm-danger-fg)]'
                      }`}
                    >
                      {m.netProfitMarginPct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-[var(--bm-border-subtle)] pt-3 text-xs">
                    <div>
                      <span className="block text-[11px] text-[var(--bm-fg-subtle)]">
                        {isArabic ? `المبيعات (${salesSharePct}%)` : `Sales (${salesSharePct}%)`}
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--bm-fg)]">
                        {formatSdgCurrency(m.totalSalesSdg, locale)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[var(--bm-fg-subtle)]">
                        {isArabic ? 'صافي الربح' : 'Net Profit'}
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          m.netProfitSdg >= 0
                            ? 'text-[var(--bm-success-fg)]'
                            : 'text-[var(--bm-danger-fg)]'
                        }`}
                      >
                        {formatSdgCurrency(m.netProfitSdg, locale)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[var(--bm-fg-subtle)]">
                        {isArabic ? 'الأرغفة · الدقيق' : 'Loaves · Flour'}
                      </span>
                      <span className="font-medium tabular-nums text-[var(--bm-fg)]">
                        {m.loavesSold.toLocaleString(numLocale)} ·{' '}
                        {m.flourConsumedKg.toLocaleString(numLocale)} kg
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[var(--bm-fg-subtle)]">
                        {isArabic ? 'المصروفات + الهالك' : 'OpEx + Waste'}
                      </span>
                      <span className="font-medium tabular-nums text-[var(--bm-danger-fg)]">
                        {formatSdgCurrency(m.operatingExpensesSdg + m.totalWasteAndLossSdg, locale)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex justify-end">
                    <Button
                      variant={isSelected ? 'primary' : 'ghost'}
                      size="sm"
                      onClick={() => onSelectBranch(isSelected ? 'all' : m.branchId)}
                    >
                      <Filter aria-hidden="true" className="h-3 w-3" />
                      {isSelected
                        ? isArabic
                          ? 'عرض كل الفروع'
                          : 'Show All'
                        : isArabic
                          ? 'تركيز على الفرع'
                          : 'Focus Branch'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop & Tablet High-Density Reconciliation Table (md+) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="bm-table min-w-[880px] text-xs">
              <thead>
                <tr>
                  <th className="text-start">{isArabic ? 'الفرع' : 'Branch'}</th>
                  {(
                    [
                      ['loaves', isArabic ? 'الأرغفة' : 'Loaves'],
                      ['flour', isArabic ? 'الدقيق (كجم)' : 'Flour (kg)'],
                      ['sales', isArabic ? 'المبيعات' : 'Sales'],
                      ['operatingProfit', isArabic ? 'الربح التشغيلي' : 'Op. Profit'],
                      ['waste', isArabic ? 'الهالك/فاقد' : 'Waste/Loss'],
                      ['netProfit', isArabic ? 'صافي الربح' : 'Net Profit'],
                      ['margin', isArabic ? 'الهامش' : 'Margin'],
                    ] as const
                  ).map(([key, label]) => (
                    <th key={key} className="text-end">
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]"
                      >
                        <span>{label}</span>
                        {renderSortIcon(key)}
                      </button>
                    </th>
                  ))}
                  <th className="text-end">{isArabic ? 'COGS · مصروفات' : 'COGS · OpEx'}</th>
                </tr>
              </thead>
              <tbody>
                {sortedMetrics.map((m) => {
                  const conn = connectivityByBranchId.get(m.branchId);
                  const isSelected = selectedBranchId === m.branchId;
                  const salesSharePct =
                    snapshot.totalSyncedSalesSdg > 0
                      ? Math.min(
                          100,
                          Math.round((m.totalSalesSdg / snapshot.totalSyncedSalesSdg) * 100),
                        )
                      : 0;

                  return (
                    <tr
                      key={m.branchId}
                      className={isSelected ? 'bg-[var(--bm-accent-soft)]!' : undefined}
                    >
                      <td>
                        <button
                          type="button"
                          onClick={() => onSelectBranch(isSelected ? 'all' : m.branchId)}
                          className="group flex cursor-pointer items-center gap-2 text-start"
                        >
                          <span
                            aria-hidden="true"
                            title={
                              conn?.isOffline
                                ? isArabic
                                  ? 'منقطع'
                                  : 'Offline'
                                : isArabic
                                  ? 'متصل'
                                  : 'Online'
                            }
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: conn?.isOffline
                                ? 'var(--bm-danger-dot)'
                                : 'var(--bm-success-dot)',
                            }}
                          />
                          <div>
                            <span className="font-semibold text-[var(--bm-fg)] group-hover:text-[var(--bm-accent-text)] group-hover:underline">
                              {m.branchName}
                            </span>{' '}
                            <span className="font-mono text-[11px] text-[var(--bm-fg-subtle)]">
                              ({m.branchCode})
                            </span>
                            <span className="block text-[11px] text-[var(--bm-fg-subtle)]">
                              {m.bakeryName}
                            </span>
                          </div>
                        </button>
                      </td>
                      <td className="text-end font-mono tabular-nums text-[var(--bm-fg)]">
                        {m.loavesSold.toLocaleString(numLocale)}
                      </td>
                      <td className="text-end font-mono tabular-nums text-[var(--bm-fg-muted)]">
                        {m.flourConsumedKg.toLocaleString(numLocale)}
                      </td>
                      <td className="text-end tabular-nums">
                        <span className="font-semibold text-[var(--bm-fg)]">
                          {formatSdgCurrency(m.totalSalesSdg, locale)}
                        </span>
                        <div className="mt-1 flex items-center justify-end gap-1.5">
                          <div
                            aria-hidden="true"
                            className="h-1 w-14 overflow-hidden rounded-full bg-[var(--bm-border)]"
                          >
                            <div
                              className="h-full rounded-full bg-[var(--bm-accent)]"
                              style={{ width: `${salesSharePct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-[var(--bm-fg-subtle)]">
                            {salesSharePct}%
                          </span>
                        </div>
                      </td>
                      <td
                        className={`text-end font-semibold tabular-nums ${
                          m.operatingProfitSdg >= 0
                            ? 'text-[var(--bm-fg)]'
                            : 'text-[var(--bm-danger-fg)]'
                        }`}
                      >
                        {formatSdgCurrency(m.operatingProfitSdg, locale)}
                      </td>
                      <td className="text-end tabular-nums text-[var(--bm-danger-fg)]">
                        {formatSdgCurrency(m.totalWasteAndLossSdg, locale)}
                      </td>
                      <td
                        className={`text-end font-semibold tabular-nums ${
                          m.netProfitSdg >= 0
                            ? 'text-[var(--bm-success-fg)]'
                            : 'text-[var(--bm-danger-fg)]'
                        }`}
                      >
                        {formatSdgCurrency(m.netProfitSdg, locale)}
                      </td>
                      <td
                        className={`text-end font-mono font-semibold tabular-nums ${
                          m.netProfitMarginPct >= 0
                            ? 'text-[var(--bm-success-fg)]'
                            : 'text-[var(--bm-danger-fg)]'
                        }`}
                      >
                        {m.netProfitMarginPct.toFixed(1)}%
                      </td>
                      <td className="text-end tabular-nums text-[var(--bm-fg-muted)]">
                        <span className="block">{formatSdgCurrency(m.cogsSdg, locale)}</span>
                        <span className="block text-[10px] text-[var(--bm-fg-subtle)]">
                          {formatSdgCurrency(m.operatingExpensesSdg, locale)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] font-bold text-[var(--bm-fg)]">
                  <td className="px-3.5 py-3">
                    {isArabic ? 'الإجمالي الموحد (تطابق تام)' : 'Consolidated Total'}
                  </td>
                  <td className="px-3.5 py-3 text-end font-mono tabular-nums">
                    {snapshot.totalLoavesSold.toLocaleString(numLocale)}
                  </td>
                  <td className="px-3.5 py-3 text-end font-mono tabular-nums">
                    {totalFlourKg.toLocaleString(numLocale)}
                  </td>
                  <td className="px-3.5 py-3 text-end tabular-nums">
                    {formatSdgCurrency(snapshot.totalSyncedSalesSdg, locale)}
                  </td>
                  <td className="px-3.5 py-3 text-end tabular-nums">
                    {formatSdgCurrency(snapshot.totalOperatingProfitSdg, locale)}
                  </td>
                  <td className="px-3.5 py-3 text-end tabular-nums text-[var(--bm-danger-fg)]">
                    {formatSdgCurrency(snapshot.totalWasteAndLossSdg, locale)}
                  </td>
                  <td
                    className={`px-3.5 py-3 text-end tabular-nums ${
                      snapshot.totalNetProfitSdg >= 0
                        ? 'text-[var(--bm-success-fg)]'
                        : 'text-[var(--bm-danger-fg)]'
                    }`}
                  >
                    {formatSdgCurrency(snapshot.totalNetProfitSdg, locale)}
                  </td>
                  <td className="px-3.5 py-3 text-end font-mono tabular-nums">
                    {snapshot.netProfitMarginPct.toFixed(1)}%
                  </td>
                  <td className="px-3.5 py-3 text-end tabular-nums text-[var(--bm-fg-muted)]">
                    <span className="block">{formatSdgCurrency(snapshot.totalCogsSdg, locale)}</span>
                    <span className="block text-[10px] font-normal">
                      {formatSdgCurrency(snapshot.totalOperatingExpensesSdg, locale)}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
