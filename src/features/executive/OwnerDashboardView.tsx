import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  Building2,
  Calendar,
  CloudUpload,
  FileBarChart2,
  Flame,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Truck,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { KpiCard } from '../../components/ui/KpiCard';
import { PageHeader } from '../../components/ui/PageHeader';
import {
  buildExecutiveDashboardSnapshot,
  computeInTransitStockSummary,
  toKhartoumDateKey,
  type ConsolidatedOrgDataset,
  type ReportingDateRange,
} from '../../domain/reportingEngine';
import { useAuth } from '../../services/auth/useAuth';
import { fetchConsolidatedReportingDataset } from '../../services/erp/erpService';
import { outboxService, subscribeOutboxChanges } from '../../services/offline/outbox';
import type { AppLocale, ShellNavSectionId } from '../../types/common';
import type { OutboxSummaryCounts } from '../../types/offline';
import { formatSdgCurrency } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';
import { BranchComparisonTable } from './BranchComparisonTable';
import { DashboardCharts } from './DashboardCharts';

type DatePreset = 'today' | '7d' | 'month' | 'custom' | 'all';

interface OwnerDashboardViewProps {
  locale: AppLocale;
  onNavigateSection: (section: ShellNavSectionId) => void;
}

const EMPTY_OUTBOX_COUNTS: OutboxSummaryCounts = {
  total: 0,
  pending: 0,
  syncing: 0,
  synced: 0,
  failed: 0,
  conflict: 0,
};

function getDateRangeForPreset(
  preset: DatePreset,
  customFrom: string,
  customTo: string,
): ReportingDateRange {
  const todayKey = toKhartoumDateKey(new Date());
  if (preset === 'today') {
    return { fromDate: todayKey, toDate: todayKey };
  }
  if (preset === '7d') {
    const d = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    return { fromDate: toKhartoumDateKey(d), toDate: todayKey };
  }
  if (preset === 'month') {
    return { fromDate: `${todayKey.slice(0, 7)}-01`, toDate: todayKey };
  }
  if (preset === 'custom') {
    const from = customFrom || todayKey;
    const to = customTo || from;
    return from <= to ? { fromDate: from, toDate: to } : { fromDate: to, toDate: from };
  }
  return { fromDate: '2020-01-01', toDate: '2099-12-31' };
}

export function OwnerDashboardView({ locale, onNavigateSection }: OwnerDashboardViewProps) {
  const { access } = useAuth();
  const isArabic = locale === 'ar';
  const numLocale = isArabic ? 'ar-SD' : 'en-US';
  const todayKey = useMemo(() => toKhartoumDateKey(new Date()), []);

  const [dataset, setDataset] = useState<ConsolidatedOrgDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [outboxCounts, setOutboxCounts] = useState<OutboxSummaryCounts>(EMPTY_OUTBOX_COUNTS);

  const [selectedBakeryId, setSelectedBakeryId] = useState<string>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [customFromDate, setCustomFromDate] = useState<string>(todayKey);
  const [customToDate, setCustomToDate] = useState<string>(todayKey);

  const orgId = access?.activeOrganization?.id ?? '';
  const orgName = access?.activeOrganization?.name ?? 'BakeManager';

  const refresh = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [data, summary] = await Promise.all([
        fetchConsolidatedReportingDataset(orgId, orgName),
        outboxService.getSummaryCounts(),
      ]);
      setDataset(data);
      setOutboxCounts(summary);
      setLastRefreshedAt(new Date().toISOString());
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر تحميل بيانات لوحة المالك.');
    } finally {
      setLoading(false);
    }
  }, [orgId, orgName]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void refresh();
      }
    });
    const unsubscribe = subscribeOutboxChanges(() => {
      void outboxService.getSummaryCounts().then((counts) => {
        if (active) setOutboxCounts(counts);
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [refresh]);

  const dateRange = useMemo(
    () => getDateRangeForPreset(datePreset, customFromDate, customToDate),
    [datePreset, customFromDate, customToDate],
  );

  // Scope dataset strictly to the user's RBAC accessible branches
  const scopedDataset = useMemo<ConsolidatedOrgDataset | null>(() => {
    if (!dataset) return null;
    const accessibleBranchIds = new Set(access?.accessibleBranches.map((b) => b.id) ?? []);
    const accessibleBakeryIds = new Set(access?.accessibleBakeries.map((b) => b.id) ?? []);
    if (accessibleBranchIds.size === 0) return dataset;
    return {
      ...dataset,
      bakeries: dataset.bakeries.filter(
        (b) => accessibleBakeryIds.size === 0 || accessibleBakeryIds.has(b.id),
      ),
      branches: dataset.branches.filter((b) => accessibleBranchIds.has(b.id)),
    };
  }, [dataset, access]);

  const availableBranchesForBakery = useMemo(() => {
    if (!scopedDataset) return [];
    if (selectedBakeryId === 'all') return scopedDataset.branches;
    return scopedDataset.branches.filter((b) => b.bakery_id === selectedBakeryId);
  }, [scopedDataset, selectedBakeryId]);

  const effectiveBranchId = useMemo(() => {
    if (selectedBranchId === 'all') return 'all';
    return availableBranchesForBakery.some((b) => b.id === selectedBranchId)
      ? selectedBranchId
      : 'all';
  }, [availableBranchesForBakery, selectedBranchId]);

  const snapshot = useMemo(() => {
    if (!scopedDataset) return null;
    return buildExecutiveDashboardSnapshot(scopedDataset, {
      bakeryId: selectedBakeryId,
      branchId: effectiveBranchId,
      range: dateRange,
    });
  }, [scopedDataset, selectedBakeryId, effectiveBranchId, dateRange]);

  const inTransitDetails = useMemo(() => {
    if (!scopedDataset) return null;
    const allowedIds = new Set(
      scopedDataset.branches
        .filter((b) => {
          if (selectedBakeryId !== 'all' && b.bakery_id !== selectedBakeryId) return false;
          if (effectiveBranchId !== 'all' && b.id !== effectiveBranchId) return false;
          return true;
        })
        .map((b) => b.id),
    );
    return computeInTransitStockSummary(
      scopedDataset.stockTransfers,
      scopedDataset.stockTransferItems,
      allowedIds,
    );
  }, [scopedDataset, selectedBakeryId, effectiveBranchId]);

  const materialNameMap = useMemo(
    () => new Map((scopedDataset?.rawMaterials ?? []).map((m) => [m.id, m])),
    [scopedDataset],
  );
  const branchNameMap = useMemo(
    () => new Map((scopedDataset?.branches ?? []).map((b) => [b.id, b.name])),
    [scopedDataset],
  );
  const bakeryNameMap = useMemo(
    () => new Map((scopedDataset?.bakeries ?? []).map((b) => [b.id, b.name])),
    [scopedDataset],
  );

  const pendingSyncTotal = outboxCounts.pending + outboxCounts.syncing + outboxCounts.failed;
  const totalFlourKg = useMemo(
    () => (snapshot?.branchMetrics ?? []).reduce((s, m) => s + m.flourConsumedKg, 0),
    [snapshot],
  );
  const hasActiveScopeFilter =
    selectedBakeryId !== 'all' || effectiveBranchId !== 'all' || datePreset !== 'today';

  const resetAllFilters = () => {
    setSelectedBakeryId('all');
    setSelectedBranchId('all');
    setDatePreset('today');
  };

  if (loading && !snapshot) {
    return (
      <div className="space-y-5">
        <div className="h-16 animate-pulse rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)]" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)]"
            />
          ))}
        </div>
        <div className="h-24 animate-pulse rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)]" />
        <p className="text-center text-xs font-medium text-[var(--bm-fg-muted)]">
          {isArabic
            ? 'جاري تجميع مؤشرات الأداء المركزية بتوقيت الخرطوم…'
            : 'Aggregating central KPIs (Africa/Khartoum)…'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isArabic ? 'لوحة المالك ومقارنة الفروع' : 'Owner Central & Branch Comparison'}
        description={
          lastRefreshedAt
            ? isArabic
              ? `بيانات متزامنة مؤكدة · آخر تحديث ${formatKhartoumDateTime(lastRefreshedAt, locale)} · ${
                  selectedBakeryId === 'all'
                    ? 'كل المخابز'
                    : (bakeryNameMap.get(selectedBakeryId) ?? '—')
                } / ${
                  effectiveBranchId === 'all'
                    ? 'كل الفروع'
                    : (branchNameMap.get(effectiveBranchId) ?? '—')
                }`
              : `Confirmed synced data · Updated ${formatKhartoumDateTime(lastRefreshedAt, locale)} · ${
                  selectedBakeryId === 'all'
                    ? 'All Bakeries'
                    : (bakeryNameMap.get(selectedBakeryId) ?? '—')
                } / ${
                  effectiveBranchId === 'all'
                    ? 'All Branches'
                    : (branchNameMap.get(effectiveBranchId) ?? '—')
                }`
            : isArabic
              ? 'اللوحة التنفيذية المركزية · بيانات مؤكدة بتوقيت الخرطوم'
              : 'Central Executive Dashboard · Confirmed Synced Data'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => onNavigateSection('pos-terminal')}>
              <ShoppingBag aria-hidden="true" className="h-3.5 w-3.5" />
              {isArabic ? 'نقطة البيع' : 'POS'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigateSection('reports-center')}>
              <FileBarChart2 aria-hidden="true" className="h-3.5 w-3.5" />
              {isArabic ? 'التقارير' : 'Reports'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void refresh()}
              aria-label={isArabic ? 'تحديث' : 'Refresh'}
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">{isArabic ? 'تحديث' : 'Refresh'}</span>
            </Button>
          </div>
        }
      />

      {/* Unified Compact Scope & Period Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 shadow-[var(--bm-shadow-xs)]">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={isArabic ? 'تصفية حسب المخبز' : 'Filter by bakery'}
            value={selectedBakeryId}
            onChange={(e) => {
              setSelectedBakeryId(e.target.value);
              setSelectedBranchId('all');
            }}
            className="min-h-9 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-3 text-xs font-medium text-[var(--bm-fg)]"
          >
            <option value="all">{isArabic ? 'جميع المخابز' : 'All Bakeries'}</option>
            {(scopedDataset?.bakeries ?? []).map((bk) => (
              <option key={bk.id} value={bk.id}>
                {bk.name} ({bk.code})
              </option>
            ))}
          </select>

          <select
            aria-label={isArabic ? 'تصفية حسب الفرع' : 'Filter by branch'}
            value={effectiveBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="min-h-9 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-3 text-xs font-medium text-[var(--bm-fg)]"
          >
            <option value="all">{isArabic ? 'جميع الفروع' : 'All Branches'}</option>
            {availableBranchesForBakery.map((br) => (
              <option key={br.id} value={br.id}>
                {br.name} ({br.code})
              </option>
            ))}
          </select>

          {hasActiveScopeFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
              {isArabic ? 'إعادة ضبط' : 'Reset'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="grid grid-cols-5 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-0.5 sm:inline-flex">
            {(
              [
                ['today', isArabic ? 'اليوم' : 'Today'],
                ['7d', isArabic ? '7 أيام' : '7 Days'],
                ['month', isArabic ? 'الشهر' : 'Month'],
                ['custom', isArabic ? 'مخصص' : 'Custom'],
                ['all', isArabic ? 'الكل' : 'All'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDatePreset(key)}
                className={`min-h-8 cursor-pointer truncate rounded-md px-2 py-1 text-center text-xs font-medium transition-colors duration-150 sm:px-2.5 ${
                  datePreset === key
                    ? 'bg-[var(--bm-surface)] font-semibold text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                    : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Calendar aria-hidden="true" className="h-3.5 w-3.5 text-[var(--bm-fg-subtle)]" />
              <input
                type="date"
                aria-label={isArabic ? 'من تاريخ' : 'From date'}
                value={customFromDate}
                onChange={(e) => setCustomFromDate(e.target.value)}
                className="min-h-8 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-2 text-xs tabular-nums text-[var(--bm-fg)]"
              />
              <span className="text-[var(--bm-fg-subtle)]">—</span>
              <input
                type="date"
                aria-label={isArabic ? 'إلى تاريخ' : 'To date'}
                value={customToDate}
                onChange={(e) => setCustomToDate(e.target.value)}
                className="min-h-8 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-2 text-xs tabular-nums text-[var(--bm-fg)]"
              />
            </div>
          )}
        </div>
      </div>

      {errorMessage && <AlertBanner tone="error">{errorMessage}</AlertBanner>}

      {snapshot && (
        <>
          {/* Actionable Operational Alerts */}
          {(snapshot.offlineBranchesCount > 0 ||
            pendingSyncTotal > 0 ||
            snapshot.openConflictsCount > 0 ||
            snapshot.lowStockAlertsCount > 0 ||
            snapshot.inTransitTransfersCount > 0) && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {snapshot.offlineBranchesCount > 0 && (
                <div className="flex items-start gap-3 rounded-xl border border-[var(--bm-danger-border)] bg-[var(--bm-danger-bg)] p-3.5 text-[var(--bm-danger-fg)]">
                  <WifiOff aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold">
                      {isArabic
                        ? `${snapshot.offlineBranchesCount} فرع منقطع عن الخادم`
                        : `${snapshot.offlineBranchesCount} Offline Branch(es)`}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-85">
                      {isArabic
                        ? 'اللوحة تعرض المبيعات المتزامنة فقط.'
                        : 'Dashboard shows confirmed synced sales only.'}
                    </p>
                  </div>
                </div>
              )}

              {pendingSyncTotal > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bm-info-border)] bg-[var(--bm-info-bg)] p-3.5 text-[var(--bm-info-fg)]">
                  <div className="flex items-start gap-2.5">
                    <CloudUpload aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold">
                        {isArabic
                          ? `${pendingSyncTotal} عملية بانتظار المزامنة`
                          : `${pendingSyncTotal} Ops Awaiting Sync`}
                      </p>
                      <p className="mt-0.5 text-[11px] opacity-85">
                        {isArabic
                          ? `معلقة ${outboxCounts.pending} · فاشلة ${outboxCounts.failed}`
                          : `Pending ${outboxCounts.pending} · Failed ${outboxCounts.failed}`}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateSection('sync-center')}
                  >
                    {isArabic ? 'مزامنة' : 'Sync'}
                  </Button>
                </div>
              )}

              {snapshot.openConflictsCount > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bm-warning-border)] bg-[var(--bm-warning-bg)] p-3.5 text-[var(--bm-warning-fg)]">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold">
                        {isArabic
                          ? `${snapshot.openConflictsCount} تعارض مزامنة مفتوح`
                          : `${snapshot.openConflictsCount} Open Sync Conflict(s)`}
                      </p>
                      <p className="mt-0.5 text-[11px] opacity-85">
                        {isArabic ? 'يتطلب مراجعة إدارية واعتماد.' : 'Requires manager review.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateSection('sync-center')}
                  >
                    {isArabic ? 'معالجة' : 'Review'}
                  </Button>
                </div>
              )}

              {snapshot.inTransitTransfersCount > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Truck
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-accent)]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--bm-fg)]">
                        {isArabic
                          ? `${snapshot.inTransitTransfersCount} شحنة قيد النقل`
                          : `${snapshot.inTransitTransfersCount} In-Transit Shipment(s)`}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-[var(--bm-fg-muted)]">
                        {formatSdgCurrency(snapshot.totalInTransitValueSdg, locale)}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateSection('stock-transfers')}
                  >
                    {isArabic ? 'متابعة' : 'Track'}
                  </Button>
                </div>
              )}

              {snapshot.lowStockAlertsCount > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bm-warning-border)] bg-[var(--bm-surface)] p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Boxes
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-warning-fg)]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--bm-fg)]">
                        {isArabic
                          ? `${snapshot.lowStockAlertsCount} مادة دون حد التنبيه`
                          : `${snapshot.lowStockAlertsCount} Low-Stock Alert(s)`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--bm-fg-muted)]">
                        {isArabic ? 'يوصى بالتوريد أو التحويل.' : 'Restock or transfer recommended.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateSection('stock-transfers')}
                  >
                    {isArabic ? 'تحويل' : 'Transfer'}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Tier 1: Primary Executive Performance Pulse */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              highlight
              label={isArabic ? 'المبيعات المؤكدة (Synced)' : 'Confirmed Synced Sales'}
              value={formatSdgCurrency(snapshot.totalSyncedSalesSdg, locale)}
              hint={
                isArabic
                  ? `${snapshot.totalLoavesSold.toLocaleString(numLocale)} رغيفة · إجمالي الربح ${formatSdgCurrency(snapshot.totalGrossProfitSdg, locale)}`
                  : `${snapshot.totalLoavesSold.toLocaleString(numLocale)} loaves · Gross ${formatSdgCurrency(snapshot.totalGrossProfitSdg, locale)}`
              }
              icon={<TrendingUp className="h-4 w-4" />}
              tone="neutral"
            />
            <KpiCard
              highlight
              label={isArabic ? 'صافي الربح' : 'Net Profit'}
              value={formatSdgCurrency(snapshot.totalNetProfitSdg, locale)}
              badge={
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    snapshot.totalNetProfitSdg >= 0
                      ? 'text-[var(--bm-success-fg)]'
                      : 'text-[var(--bm-danger-fg)]'
                  }`}
                >
                  {snapshot.netProfitMarginPct.toFixed(1)}%
                </span>
              }
              hint={
                isArabic
                  ? `تشغيلي: ${snapshot.totalOperatingProfitSdg.toLocaleString(numLocale)} · COGS ${snapshot.totalCogsSdg.toLocaleString(numLocale)}`
                  : `Op. Profit: ${snapshot.totalOperatingProfitSdg.toLocaleString(numLocale)} · COGS ${snapshot.totalCogsSdg.toLocaleString(numLocale)}`
              }
              icon={<BarChart3 className="h-4 w-4" />}
              tone={snapshot.totalNetProfitSdg >= 0 ? 'success' : 'danger'}
            />
            <KpiCard
              label={isArabic ? 'المصروفات التشغيلية والهالك' : 'OpEx & Waste'}
              value={formatSdgCurrency(
                snapshot.totalOperatingExpensesSdg + snapshot.totalWasteAndLossSdg,
                locale,
              )}
              hint={
                isArabic
                  ? `مصروفات ${snapshot.totalOperatingExpensesSdg.toLocaleString(numLocale)} · هالك ${snapshot.totalWasteAndLossSdg.toLocaleString(numLocale)}`
                  : `OpEx ${snapshot.totalOperatingExpensesSdg.toLocaleString(numLocale)} · Waste ${snapshot.totalWasteAndLossSdg.toLocaleString(numLocale)}`
              }
              icon={<AlertTriangle className="h-4 w-4" />}
              tone="warning"
            />
            <KpiCard
              label={isArabic ? 'الإنتاج الصالح والدقيق' : 'Sellable Production & Flour'}
              value={`${snapshot.totalSellableLoaves.toLocaleString(numLocale)} ${
                isArabic ? 'رغيفة' : 'loaves'
              }`}
              hint={
                isArabic
                  ? `${totalFlourKg.toLocaleString(numLocale)} كجم دقيق · تالف خبز ${snapshot.totalDamagedBakingLoaves.toLocaleString(numLocale)}`
                  : `${totalFlourKg.toLocaleString(numLocale)} kg flour · ${snapshot.totalDamagedBakingLoaves.toLocaleString(numLocale)} damaged`
              }
              icon={<Flame className="h-4 w-4" />}
              tone="accent"
            />
          </div>

          {/* Tier 2: Unified Architectural Liquidity & Network Strip (Zero Card Fatigue) */}
          <div className="grid gap-px overflow-hidden rounded-xl border border-[var(--bm-border)] bg-[var(--bm-border)] sm:grid-cols-2 xl:grid-cols-4">
            <div className="bg-[var(--bm-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--bm-fg-muted)]">
                <span>{isArabic ? 'قيمة المخزون الإجمالية' : 'Total Inventory Value'}</span>
                <Boxes aria-hidden="true" className="h-3.5 w-3.5 text-[var(--bm-fg-subtle)]" />
              </div>
              <p className="font-display mt-1.5 text-lg font-bold tabular-nums text-[var(--bm-fg)]">
                {formatSdgCurrency(snapshot.totalInventoryValueSdg, locale)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--bm-fg-subtle)]">
                {isArabic
                  ? `خام ${snapshot.totalRawInventoryValueSdg.toLocaleString(numLocale)} · جاهز ${snapshot.totalBreadInventoryValueSdg.toLocaleString(numLocale)}`
                  : `Raw ${snapshot.totalRawInventoryValueSdg.toLocaleString(numLocale)} · Bread ${snapshot.totalBreadInventoryValueSdg.toLocaleString(numLocale)}`}
              </p>
            </div>

            <div className="bg-[var(--bm-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--bm-fg-muted)]">
                <span>{isArabic ? 'النقدية في الصناديق المفتوحة' : 'Cash in Open Boxes'}</span>
                <Wallet aria-hidden="true" className="h-3.5 w-3.5 text-[var(--bm-success-dot)]" />
              </div>
              <p className="font-display mt-1.5 text-lg font-bold tabular-nums text-[var(--bm-success-fg)]">
                {formatSdgCurrency(snapshot.totalCashInBoxesSdg, locale)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--bm-fg-subtle)]">
                {isArabic ? 'صناديق معزولة محاسبياً لكل فرع' : 'Isolated cash box per branch'}
              </p>
            </div>

            <div className="bg-[var(--bm-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--bm-fg-muted)]">
                <span>{isArabic ? 'المستحقات للموردين (AP)' : 'Supplier Payables (AP)'}</span>
                <Truck aria-hidden="true" className="h-3.5 w-3.5 text-[var(--bm-fg-subtle)]" />
              </div>
              <p
                className={`font-display mt-1.5 text-lg font-bold tabular-nums ${
                  snapshot.totalSupplierPayablesSdg > 0
                    ? 'text-[var(--bm-warning-fg)]'
                    : 'text-[var(--bm-fg)]'
                }`}
              >
                {formatSdgCurrency(snapshot.totalSupplierPayablesSdg, locale)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--bm-fg-subtle)]">
                {isArabic ? 'رصيد المشتريات الآجلة والجزئية' : 'Credit & partial balances'}
              </p>
            </div>

            <div className="bg-[var(--bm-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--bm-fg-muted)]">
                <span>{isArabic ? 'شبكة الفروع والمزامنة' : 'Network & Sync Status'}</span>
                <Building2 aria-hidden="true" className="h-3.5 w-3.5 text-[var(--bm-fg-subtle)]" />
              </div>
              <p className="font-display mt-1.5 text-lg font-bold tabular-nums text-[var(--bm-fg)]">
                {snapshot.totalBakeries} {isArabic ? 'مخبز' : 'bakery'} ·{' '}
                {snapshot.activeBranchesCount} {isArabic ? 'فرع' : 'branches'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--bm-fg-subtle)]">
                {isArabic
                  ? `${snapshot.activeBranchesCount - snapshot.offlineBranchesCount} متصل · ${snapshot.offlineBranchesCount} منقطع · ${pendingSyncTotal} للمزامنة`
                  : `${snapshot.activeBranchesCount - snapshot.offlineBranchesCount} online · ${snapshot.offlineBranchesCount} offline · ${pendingSyncTotal} pending`}
              </p>
            </div>
          </div>

          {/* Multi-Axis Independent Branch Comparison Charts */}
          <DashboardCharts snapshot={snapshot} locale={locale} />

          {/* Interactive Sortable Branch Performance Matrix + Mobile Cards */}
          <BranchComparisonTable
            snapshot={snapshot}
            locale={locale}
            selectedBranchId={effectiveBranchId}
            onSelectBranch={setSelectedBranchId}
            onOpenReports={() => onNavigateSection('reports-center')}
          />

          {/* Bottom Split: Branch Connectivity Heartbeat + In-Transit Shipments */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card
              title={
                isArabic
                  ? 'حالة اتصال الفروع ونبض الأجهزة'
                  : 'Branch Connectivity & Device Heartbeat'
              }
              subtitle={
                isArabic
                  ? `عتبة الانقطاع المعتمدة: ${scopedDataset?.offlineThresholdMinutes ?? 15} دقيقة`
                  : `Configured offline threshold: ${scopedDataset?.offlineThresholdMinutes ?? 15} min`
              }
            >
              {snapshot.connectivity.length === 0 ? (
                <EmptyState
                  icon={<Wifi className="h-5 w-5" />}
                  title={isArabic ? 'لا توجد فروع مسجلة بعد' : 'No branches configured'}
                />
              ) : (
                <div className="divide-y divide-[var(--bm-border-subtle)]">
                  {snapshot.connectivity.map((c) => (
                    <div
                      key={c.branchId}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center gap-2.5">
                        {c.isOffline ? (
                          <WifiOff
                            aria-hidden="true"
                            className="h-4 w-4 text-[var(--bm-danger-fg)]"
                          />
                        ) : (
                          <Wifi
                            aria-hidden="true"
                            className="h-4 w-4 text-[var(--bm-success-fg)]"
                          />
                        )}
                        <div>
                          <p className="text-sm font-semibold text-[var(--bm-fg)]">
                            {c.branchName}{' '}
                            <span className="font-mono text-xs font-normal text-[var(--bm-fg-subtle)]">
                              ({c.branchCode})
                            </span>
                          </p>
                          <p className="text-xs text-[var(--bm-fg-muted)]">
                            {c.lastSeenAt
                              ? `${isArabic ? 'آخر نبضة:' : 'Last seen:'} ${formatKhartoumDateTime(c.lastSeenAt, locale)}`
                              : isArabic
                                ? 'لا توجد نبضة مسجلة'
                                : 'No heartbeat recorded'}
                          </p>
                        </div>
                      </div>
                      <Badge tone={c.isOffline ? 'danger' : 'success'} dot>
                        {c.isOffline
                          ? isArabic
                            ? `منقطع (${c.minutesSinceLastSeen ?? '—'} د)`
                            : `Offline (${c.minutesSinceLastSeen ?? '—'}m)`
                          : isArabic
                            ? `متصل (${c.minutesSinceLastSeen ?? 0} د)`
                            : `Online (${c.minutesSinceLastSeen ?? 0}m)`}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card
              title={
                isArabic
                  ? 'المخزون قيد النقل بين الفروع'
                  : 'In-Transit Inter-Branch Stock'
              }
              actions={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigateSection('stock-transfers')}
                >
                  <ArrowLeftRight aria-hidden="true" className="h-3.5 w-3.5" />
                  {isArabic ? 'إدارة التحويلات' : 'Manage Transfers'}
                </Button>
              }
            >
              {!inTransitDetails || inTransitDetails.inTransitItems.length === 0 ? (
                <EmptyState
                  icon={<Truck className="h-5 w-5" />}
                  title={
                    isArabic
                      ? 'لا توجد شحنات قيد النقل حالياً'
                      : 'No In-Transit Shipments'
                  }
                  description={
                    isArabic
                      ? 'جميع التحويلات بين الفروع مستلمة أو مسودة.'
                      : 'All inter-branch transfers are received or in draft.'
                  }
                />
              ) : (
                <div className="divide-y divide-[var(--bm-border-subtle)]">
                  {inTransitDetails.inTransitItems.map(({ transfer, item, valueSdg }) => {
                    const mat = materialNameMap.get(item.raw_material_id);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="text-xs font-semibold text-[var(--bm-fg)]">
                            <span className="font-mono">{transfer.transfer_number}</span> ·{' '}
                            {mat?.name ?? item.raw_material_id}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--bm-fg-muted)]">
                            {branchNameMap.get(transfer.source_branch_id) ?? '—'} ←{' '}
                            {branchNameMap.get(transfer.destination_branch_id) ?? '—'} ·{' '}
                            <span className="tabular-nums">
                              {item.base_dispatched_qty} {mat?.base_unit ?? 'kg'}
                            </span>
                          </p>
                        </div>
                        <div className="text-end">
                          <Badge tone="warning">
                            {isArabic ? 'قيد النقل' : 'In-Transit'}
                          </Badge>
                          <p className="mt-1 text-xs font-semibold tabular-nums text-[var(--bm-fg)]">
                            {formatSdgCurrency(valueSdg, locale)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
