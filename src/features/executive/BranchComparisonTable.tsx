import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Building2, FileBarChart2, Filter } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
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
      return <ArrowUpDown aria-hidden="true" className="h-3 w-3 opacity-45" />;
    }
    return sortDesc ? (
      <ArrowDown aria-hidden="true" className="h-3 w-3 text-[var(--bm-accent-text)]" />
    ) : (
      <ArrowUp aria-hidden="true" className="h-3 w-3 text-[var(--bm-accent-text)]" />
    );
  };

  const totalFlourKg = snapshot.branchMetrics.reduce((s, m) => s + m.flourConsumedKg, 0);

  return (
    <Card
      title={
        isArabic
          ? 'جدول الأداء المالي والتشغيلي لكل فرع (مطابق للإجمالي الموحد)'
          : 'Branch-by-Branch Financial & Operational Comparison'
      }
      subtitle={
        isArabic
          ? 'انقر على عمود للفرز، أو على اسم الفرع لتضييق نطاق اللوحة على ذلك الفرع'
          : 'Click column headers to sort or click any branch to focus dashboard metrics'
      }
      actions={
        <Button variant="secondary" size="sm" onClick={onOpenReports}>
          <FileBarChart2 aria-hidden="true" className="h-3.5 w-3.5" />
          {isArabic ? 'مركز التقارير (15 تقريراً)' : '15 Reports Center'}
        </Button>
      }
    >
      {sortedMetrics.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title={isArabic ? 'لا توجد فروع نشطة ضمن النطاق المحدد' : 'No branches in selected filter'}
        />
      ) : (
        <>
          {/* Mobile Cards View (< md) */}
          <div className="space-y-3 md:hidden">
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
                  className={`rounded-xl border p-3.5 transition-colors ${
                    isSelected
                      ? 'border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)]'
                      : 'border-[var(--bm-border)] bg-[var(--bm-surface-subtle)]'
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
                        <p className="truncate text-sm font-bold text-[var(--bm-fg)]">
                          {m.branchName}
                        </p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--bm-fg-muted)]">
                        {m.bakeryName} · {m.branchCode}
                      </p>
                    </div>
                    <Badge tone={m.netProfitSdg >= 0 ? 'success' : 'danger'}>
                      {m.netProfitMarginPct.toFixed(1)}%
                    </Badge>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-[var(--bm-border-subtle)] bg-[var(--bm-surface)] px-2.5 py-2">
                      <span className="block text-[10px] text-[var(--bm-fg-muted)]">
                        {isArabic ? `المبيعات (${salesSharePct}%)` : `Sales (${salesSharePct}%)`}
                      </span>
                      <span className="font-bold tabular-nums text-[var(--bm-fg)]">
                        {formatSdgCurrency(m.totalSalesSdg, locale)}
                      </span>
                    </div>
                    <div className="rounded-lg border border-[var(--bm-border-subtle)] bg-[var(--bm-surface)] px-2.5 py-2">
                      <span className="block text-[10px] text-[var(--bm-fg-muted)]">
                        {isArabic ? 'صافي الربح' : 'Net Profit'}
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          m.netProfitSdg >= 0
                            ? 'text-[var(--bm-success-fg)]'
                            : 'text-[var(--bm-danger-fg)]'
                        }`}
                      >
                        {formatSdgCurrency(m.netProfitSdg, locale)}
                      </span>
                    </div>
                    <div className="rounded-lg border border-[var(--bm-border-subtle)] bg-[var(--bm-surface)] px-2.5 py-2">
                      <span className="block text-[10px] text-[var(--bm-fg-muted)]">
                        {isArabic ? 'الأرغفة · الدقيق' : 'Loaves · Flour'}
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--bm-fg)]">
                        {m.loavesSold.toLocaleString(numLocale)} ·{' '}
                        {m.flourConsumedKg.toLocaleString(numLocale)} kg
                      </span>
                    </div>
                    <div className="rounded-lg border border-[var(--bm-border-subtle)] bg-[var(--bm-surface)] px-2.5 py-2">
                      <span className="block text-[10px] text-[var(--bm-fg-muted)]">
                        {isArabic ? 'المصروفات + الهالك' : 'OpEx + Waste'}
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--bm-danger-fg)]">
                        {formatSdgCurrency(m.operatingExpensesSdg + m.totalWasteAndLossSdg, locale)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex justify-end">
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

          {/* Desktop & Tablet Reconciliation Table (md+) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[900px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] text-[var(--bm-fg-muted)]">
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {isArabic ? 'الفرع' : 'Branch'}
                  </th>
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
                    <th key={key} className="px-3 py-2.5 text-end font-semibold">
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
                  <th className="px-3 py-2.5 text-end font-semibold">
                    {isArabic ? 'COGS · مصروفات' : 'COGS · OpEx'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bm-border-subtle)]">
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
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-[var(--bm-accent-soft)]'
                          : 'hover:bg-[var(--bm-surface-subtle)]'
                      }`}
                    >
                      <td className="px-3 py-2.5">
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
                            className="h-2 w-2 shrink-0 rounded-full"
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
                            <span className="font-normal text-[var(--bm-fg-subtle)]">
                              ({m.branchCode})
                            </span>
                            <span className="block text-[10px] text-[var(--bm-fg-subtle)]">
                              {m.bakeryName}
                            </span>
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-[var(--bm-fg)]">
                        {m.loavesSold.toLocaleString(numLocale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-[var(--bm-fg-muted)]">
                        {m.flourConsumedKg.toLocaleString(numLocale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums">
                        <span className="font-semibold text-[var(--bm-fg)]">
                          {formatSdgCurrency(m.totalSalesSdg, locale)}
                        </span>
                        <div className="mt-1 flex items-center justify-end gap-1.5">
                          <div
                            aria-hidden="true"
                            className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--bm-border-subtle)]"
                          >
                            <div
                              className="h-full rounded-full bg-[var(--bm-accent)]"
                              style={{ width: `${salesSharePct}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-[var(--bm-fg-subtle)]">
                            {salesSharePct}%
                          </span>
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2.5 text-end font-semibold tabular-nums ${
                          m.operatingProfitSdg >= 0
                            ? 'text-[var(--bm-fg)]'
                            : 'text-[var(--bm-danger-fg)]'
                        }`}
                      >
                        {formatSdgCurrency(m.operatingProfitSdg, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-[var(--bm-danger-fg)]">
                        {formatSdgCurrency(m.totalWasteAndLossSdg, locale)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-end font-bold tabular-nums ${
                          m.netProfitSdg >= 0
                            ? 'text-[var(--bm-success-fg)]'
                            : 'text-[var(--bm-danger-fg)]'
                        }`}
                      >
                        {formatSdgCurrency(m.netProfitSdg, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums">
                        <Badge tone={m.netProfitMarginPct >= 0 ? 'success' : 'danger'}>
                          {m.netProfitMarginPct.toFixed(1)}%
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-[var(--bm-fg-muted)]">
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
                <tr className="border-t-2 border-[var(--bm-accent-border)] bg-[var(--bm-accent-soft)] font-bold text-[var(--bm-fg)]">
                  <td className="px-3 py-3">
                    {isArabic ? 'الإجمالي الموحد (تطابق تام)' : 'Consolidated Total'}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {snapshot.totalLoavesSold.toLocaleString(numLocale)}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {totalFlourKg.toLocaleString(numLocale)}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {formatSdgCurrency(snapshot.totalSyncedSalesSdg, locale)}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {formatSdgCurrency(snapshot.totalOperatingProfitSdg, locale)}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums text-[var(--bm-danger-fg)]">
                    {formatSdgCurrency(snapshot.totalWasteAndLossSdg, locale)}
                  </td>
                  <td
                    className={`px-3 py-3 text-end tabular-nums ${
                      snapshot.totalNetProfitSdg >= 0
                        ? 'text-[var(--bm-success-fg)]'
                        : 'text-[var(--bm-danger-fg)]'
                    }`}
                  >
                    {formatSdgCurrency(snapshot.totalNetProfitSdg, locale)}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {snapshot.netProfitMarginPct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums text-[var(--bm-fg-muted)]">
                    <span className="block">{formatSdgCurrency(snapshot.totalCogsSdg, locale)}</span>
                    <span className="block text-[10px]">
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
