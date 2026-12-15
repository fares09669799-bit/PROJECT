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
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)]" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)]"
            />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)]"
            />
          ))}
        </div>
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
              ? `اللوحة التنفيذية المركزية · بيانات متزامنة مؤكدة · آخر تحديث ${formatKhartoumDateTime(lastRefreshedAt, locale)}`
              : `Central Executive Dashboard · Synced Data · Updated ${formatKhartoumDateTime(lastRefreshedAt, locale)}`
            : isArabic
              ? 'اللوحة التنفيذية المركزية · بيانات مؤكدة (Synced) · Africa/Khartoum'
              : 'Central Executive Dashboard · Confirmed Synced Data · Africa/Khartoum'
        }
        badges={
          <>
            <Badge tone="info" dot>
              SDG
            </Badge>
            <Badge tone={pendingSyncTotal > 0 ? 'warning' : 'success'} dot>
              {pendingSyncTotal > 0
                ? isArabic
                  ? `${pendingSyncTotal} بانتظار المزامنة`
                  : `${pendingSyncTotal} Pending Sync`
                : isArabic
                  ? 'المزامنة محدّثة'
                  : 'Sync Up-to-date'}
            </Badge>
          </>
        }
        actions={
          <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <select
                aria-label={isArabic ? 'تصفية حسب المخبز' : 'Filter by bakery'}
                value={selectedBakeryId}
                onChange={(e) => {
                  setSelectedBakeryId(e.target.value);
                  setSelectedBranchId('all');
                }}
                className="min-h-9 w-full min-w-0 rounded-xl border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 text-xs font-semibold text-[var(--bm-fg)] sm:w-auto"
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
                className="min-h-9 w-full min-w-0 rounded-xl border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 text-xs font-semibold text-[var(--bm-fg)] sm:w-auto"
              >
                <option value="all">{isArabic ? 'جميع الفروع' : 'All Branches'}</option>
                {availableBranchesForBakery.map((br) => (
                  <option key={br.id} value={br.id}>
                    {br.name} ({br.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-5 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-0.5 sm:inline-flex sm:flex-none">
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
                    className={`min-h-8 cursor-pointer truncate rounded-lg px-1.5 py-1 text-center text-[11px] font-semibold transition-[background-color,color] duration-150 sm:px-2.5 sm:text-xs ${
                      datePreset === key
                        ? 'bg-[var(--bm-accent)] text-[var(--bm-accent-fg)]'
                        : 'text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => void refresh()}
                className="shrink-0"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">
                  {isArabic ? 'تحديث' : 'Refresh'}
                </span>
              </Button>
            </div>
          </div>
        }
      />

      {/* Custom Date Range + Quick Operational Shortcuts Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-4 py-2.5 shadow-[var(--bm-shadow-xs)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {datePreset === 'custom' ? (
            <div className="flex flex-wrap items-center gap-2">
              <Calendar aria-hidden="true" className="h-3.5 w-3.5 text-[var(--bm-accent-text)]" />
              <label className="inline-flex items-center gap-1.5 text-[var(--bm-fg-muted)]">
                <span>{isArabic ? 'من:' : 'From:'}</span>
                <input
                  type="date"
                  value={customFromDate}
                  onChange={(e) => setCustomFromDate(e.target.value)}
                  className="min-h-8 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-2 text-xs font-medium text-[var(--bm-fg)]"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[var(--bm-fg-muted)]">
                <span>{isArabic ? 'إلى:' : 'To:'}</span>
                <input
                  type="date"
                  value={customToDate}
                  onChange={(e) => setCustomToDate(e.target.value)}
                  className="min-h-8 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-2 text-xs font-medium text-[var(--bm-fg)]"
                />
              </label>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[var(--bm-fg-muted)]">
              <Calendar aria-hidden="true" className="h-3.5 w-3.5 text-[var(--bm-fg-subtle)]" />
              <span>
                {isArabic ? 'النطاق النشط:' : 'Active scope:'}{' '}
                <strong className="text-[var(--bm-fg)]">
                  {selectedBakeryId === 'all'
                    ? isArabic
                      ? 'كل المخابز'
                      : 'All Bakeries'
                    : (bakeryNameMap.get(selectedBakeryId) ?? '—')}
                </strong>
                {' · '}
                <strong className="text-[var(--bm-fg)]">
                  {effectiveBranchId === 'all'
                    ? isArabic
                      ? 'كل الفروع'
                      : 'All Branches'
                    : (branchNameMap.get(effectiveBranchId) ?? '—')}
                </strong>
              </span>
            </span>
          )}

          {hasActiveScopeFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-hover)] hover:text-[var(--bm-fg)]"
            >
              <X aria-hidden="true" className="h-3 w-3" />
              {isArabic ? 'إعادة ضبط' : 'Reset'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => onNavigateSection('pos-terminal')}>
            <ShoppingBag aria-hidden="true" className="h-3.5 w-3.5" />
            {isArabic ? 'نقطة البيع' : 'POS'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onNavigateSection('sync-center')}>
            <CloudUpload aria-hidden="true" className="h-3.5 w-3.5" />
            {isArabic ? 'مركز المزامنة' : 'Sync'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onNavigateSection('reports-center')}>
            <FileBarChart2 aria-hidden="true" className="h-3.5 w-3.5" />
            {isArabic ? 'التقارير' : 'Reports'}
          </Button>
        </div>
      </div>

      {errorMessage && <AlertBanner tone="error">{errorMessage}</AlertBanner>}

      {snapshot && (
        <>
          {/* Semantic Actionable Alerts Bar */}
          {(snapshot.offlineBranchesCount > 0 ||
            pendingSyncTotal > 0 ||
            snapshot.openConflictsCount > 0 ||
            snapshot.lowStockAlertsCount > 0 ||
            snapshot.inTransitTransfersCount > 0) && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {snapshot.offlineBranchesCount > 0 && (
                <div className="flex items-start gap-3 rounded-2xl border border-[var(--bm-danger-border)] bg-[var(--bm-danger-bg)] p-3.5 text-[var(--bm-danger-fg)]">
                  <WifiOff aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold">
                      {isArabic
                        ? `${snapshot.offlineBranchesCount} فرع منقطع عن الخادم`
                        : `${snapshot.offlineBranchesCount} Offline Branch(es)`}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-90">
                      {isArabic
                        ? 'قد توجد مبيعات محلية لم تُرفع بعد؛ اللوحة تعرض المتزامن فقط.'
                        : 'Unsynced local POS sales may exist; dashboard shows synced data only.'}
                    </p>
                  </div>
                </div>
              )}

              {pendingSyncTotal > 0 && (
                <div className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--bm-info-border)] bg-[var(--bm-info-bg)] p-3.5 text-[var(--bm-info-fg)]">
                  <div className="flex items-start gap-2.5">
                    <CloudUpload aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="text-xs font-bold">
                        {isArabic
                          ? `${pendingSyncTotal} عملية بانتظار المزامنة`
                          : `${pendingSyncTotal} Ops Awaiting Sync`}
                      </p>
                      <p className="mt-0.5 text-[11px] opacity-90">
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
                <div className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--bm-warning-border)] bg-[var(--bm-warning-bg)] p-3.5 text-[var(--bm-warning-fg)]">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="text-xs font-bold">
                        {isArabic
                          ? `${snapshot.openConflictsCount} تعارض مزامنة مفتوح`
                          : `${snapshot.openConflictsCount} Open Sync Conflict(s)`}
                      </p>
                      <p className="mt-0.5 text-[11px] opacity-90">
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
                <div className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Truck
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-accent-text)]"
                    />
                    <div>
                      <p className="text-xs font-bold text-[var(--bm-fg)]">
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
                <div className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--bm-warning-border)] bg-[var(--bm-surface)] p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Boxes
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bm-warning-fg)]"
                    />
                    <div>
                      <p className="text-xs font-bold text-[var(--bm-fg)]">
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

          {/* Tier 1: Primary Executive Performance Pulse (4 Hero Cards) */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              highlight
              label={isArabic ? 'المبيعات المؤكدة (Synced)' : 'Confirmed Synced Sales'}
              value={formatSdgCurrency(snapshot.totalSyncedSalesSdg, locale)}
              badge={
                <Badge tone="accent">
                  {snapshot.totalLoavesSold.toLocaleString(numLocale)}{' '}
                  {isArabic ? 'رغيفة' : 'loaves'}
                </Badge>
              }
              hint={
                isArabic
                  ? `إجمالي الربح: ${formatSdgCurrency(snapshot.totalGrossProfitSdg, locale)}`
                  : `Gross Profit: ${formatSdgCurrency(snapshot.totalGrossProfitSdg, locale)}`
              }
              icon={<TrendingUp className="h-4 w-4" />}
              tone="accent"
            />
            <KpiCard
              highlight
              label={isArabic ? 'صافي الربح (والربح التشغيلي)' : 'Net & Operating Profit'}
              value={formatSdgCurrency(snapshot.totalNetProfitSdg, locale)}
              badge={
                <Badge tone={snapshot.totalNetProfitSdg >= 0 ? 'success' : 'danger'}>
                  {snapshot.netProfitMarginPct.toFixed(1)}%
                </Badge>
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
              highlight
              label={isArabic ? 'المصروفات التشغيلية والهالك' : 'OpEx & Waste (No Double Count)'}
              value={formatSdgCurrency(
                snapshot.totalOperatingExpensesSdg + snapshot.totalWasteAndLossSdg,
                locale,
              )}
              hint={
                isArabic
                  ? `مصروفات ${snapshot.totalOperatingExpensesSdg.toLocaleString(numLocale)} · هالك/فاقد ${snapshot.totalWasteAndLossSdg.toLocaleString(numLocale)}`
                  : `OpEx ${snapshot.totalOperatingExpensesSdg.toLocaleString(numLocale)} · Waste ${snapshot.totalWasteAndLossSdg.toLocaleString(numLocale)}`
              }
              icon={<AlertTriangle className="h-4 w-4" />}
              tone="warning"
            />
            <KpiCard
              highlight
              label={isArabic ? 'الإنتاج الصالح والدقيق المستهلك' : 'Sellable Production & Flour'}
              value={`${snapshot.totalSellableLoaves.toLocaleString(numLocale)} ${
                isArabic ? 'رغيفة' : 'loaves'
              }`}
              badge={
                <Badge tone="neutral">
                  {totalFlourKg.toLocaleString(numLocale)} {isArabic ? 'كجم دقيق' : 'kg flour'}
                </Badge>
              }
              hint={
                isArabic
                  ? `تالف أثناء الخبز: ${snapshot.totalDamagedBakingLoaves.toLocaleString(numLocale)} رغيفة`
                  : `Baking damaged: ${snapshot.totalDamagedBakingLoaves.toLocaleString(numLocale)} loaves`
              }
              icon={<Flame className="h-4 w-4" />}
              tone="accent"
            />
          </div>

          {/* Tier 2: Balance Sheet, Liquidity & Network Status (4 Compact Cards) */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label={isArabic ? 'قيمة المخزون الإجمالية' : 'Total Inventory Value'}
              value={formatSdgCurrency(snapshot.totalInventoryValueSdg, locale)}
              hint={
                isArabic
                  ? `خام ${snapshot.totalRawInventoryValueSdg.toLocaleString(numLocale)} · جاهز ${snapshot.totalBreadInventoryValueSdg.toLocaleString(numLocale)} · نقل ${snapshot.totalInTransitValueSdg.toLocaleString(numLocale)}`
                  : `Raw ${snapshot.totalRawInventoryValueSdg.toLocaleString(numLocale)} · Bread ${snapshot.totalBreadInventoryValueSdg.toLocaleString(numLocale)} · Transit ${snapshot.totalInTransitValueSdg.toLocaleString(numLocale)}`
              }
              icon={<Boxes className="h-4 w-4" />}
              tone="neutral"
            />
            <KpiCard
              label={isArabic ? 'النقدية في الصناديق المفتوحة' : 'Cash in Open Boxes'}
              value={formatSdgCurrency(snapshot.totalCashInBoxesSdg, locale)}
              hint={isArabic ? 'صناديق معزولة محاسبياً لكل فرع' : 'Isolated cash box per branch'}
              icon={<Wallet className="h-4 w-4" />}
              tone="success"
            />
            <KpiCard
              label={isArabic ? 'المستحقات للموردين (AP)' : 'Supplier Payables (AP)'}
              value={formatSdgCurrency(snapshot.totalSupplierPayablesSdg, locale)}
              hint={
                isArabic
                  ? 'رصيد المشتريات الآجلة والجزئية'
                  : 'Credit & partial purchase balances'
              }
              icon={<Truck className="h-4 w-4" />}
              tone={snapshot.totalSupplierPayablesSdg > 0 ? 'warning' : 'neutral'}
            />
            <KpiCard
              label={isArabic ? 'شبكة الفروع وحالة المزامنة' : 'Network & Pending Sync'}
              value={`${snapshot.totalBakeries} ${isArabic ? 'مخبز' : 'bakery'} · ${
                snapshot.activeBranchesCount
              } ${isArabic ? 'فرع' : 'branches'}`}
              hint={
                isArabic
                  ? `${snapshot.activeBranchesCount - snapshot.offlineBranchesCount} متصل · ${snapshot.offlineBranchesCount} منقطع · ${pendingSyncTotal} عملية بانتظار الرفع`
                  : `${snapshot.activeBranchesCount - snapshot.offlineBranchesCount} online · ${snapshot.offlineBranchesCount} offline · ${pendingSyncTotal} pending sync`
              }
              icon={<Building2 className="h-4 w-4" />}
              tone={
                snapshot.offlineBranchesCount > 0
                  ? 'danger'
                  : pendingSyncTotal > 0
                    ? 'warning'
                    : 'success'
              }
            />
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
                  ? 'حالة اتصال الفروع ونبض الأجهزة (Heartbeat)'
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
                            <span className="text-xs font-normal text-[var(--bm-fg-subtle)]">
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
                  ? 'المخزون قيد النقل بين الفروع (In-Transit)'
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
                <div className="space-y-3">
                  {inTransitDetails.inTransitItems.map(({ transfer, item, valueSdg }) => {
                    const mat = materialNameMap.get(item.raw_material_id);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--bm-warning-border)] bg-[var(--bm-warning-bg)] p-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-[var(--bm-fg)]">
                            {transfer.transfer_number} · {mat?.name ?? item.raw_material_id}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--bm-fg-muted)]">
                            {branchNameMap.get(transfer.source_branch_id) ?? '—'} ←{' '}
                            {branchNameMap.get(transfer.destination_branch_id) ?? '—'} ·{' '}
                            {item.base_dispatched_qty} {mat?.base_unit ?? 'kg'}
                          </p>
                        </div>
                        <div className="text-end">
                          <Badge tone="warning">In-Transit</Badge>
                          <p className="mt-1 text-xs font-bold tabular-nums text-[var(--bm-fg)]">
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
