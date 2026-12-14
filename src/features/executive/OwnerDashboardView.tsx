import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  Building2,
  FileBarChart2,
  Flame,
  RefreshCw,
  TrendingUp,
  Truck,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import {
  buildExecutiveDashboardSnapshot,
  computeInTransitStockSummary,
  toKhartoumDateKey,
  type ConsolidatedOrgDataset,
  type ReportingDateRange,
} from '../../domain/reportingEngine';
import { useAuth } from '../../services/auth/useAuth';
import { fetchConsolidatedReportingDataset } from '../../services/erp/erpService';
import type { AppLocale, ShellNavSectionId } from '../../types/common';
import { formatSdgCurrency } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

type DatePreset = 'today' | '7d' | 'month' | 'all';

interface OwnerDashboardViewProps {
  locale: AppLocale;
  onNavigateSection: (section: ShellNavSectionId) => void;
}

function getDateRangeForPreset(preset: DatePreset): ReportingDateRange {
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
  return { fromDate: '2020-01-01', toDate: '2099-12-31' };
}

export function OwnerDashboardView({ locale, onNavigateSection }: OwnerDashboardViewProps) {
  const { access } = useAuth();
  const isArabic = locale === 'ar';

  const [dataset, setDataset] = useState<ConsolidatedOrgDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedBakeryId, setSelectedBakeryId] = useState<string>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('today');

  const orgId = access?.activeOrganization?.id ?? '';
  const orgName = access?.activeOrganization?.name ?? 'BakeManager';

  const refresh = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchConsolidatedReportingDataset(orgId, orgName);
      setDataset(data);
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
    return () => {
      active = false;
    };
  }, [refresh]);

  const dateRange = useMemo(() => getDateRangeForPreset(datePreset), [datePreset]);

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

  const financialChartData = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.branchMetrics.map((m) => ({
      name: m.branchName,
      sales: m.totalSalesSdg,
      cogs: m.cogsSdg,
      expenses: m.operatingExpensesSdg,
      netProfit: m.netProfitSdg,
    }));
  }, [snapshot]);

  const paymentChannelChartData = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.branchMetrics.map((m) => ({
      name: m.branchName,
      cash: m.netCashReceiptsSdg,
      bank: m.bankTransferReceiptsSdg,
      credit: m.creditSalesSdg,
    }));
  }, [snapshot]);

  const materialNameMap = useMemo(
    () => new Map((scopedDataset?.rawMaterials ?? []).map((m) => [m.id, m])),
    [scopedDataset],
  );
  const branchNameMap = useMemo(
    () => new Map((scopedDataset?.branches ?? []).map((b) => [b.id, b.name])),
    [scopedDataset],
  );

  if (loading && !snapshot) {
    return (
      <Card>
        <p className="py-10 text-center text-sm text-stone-600">
          {isArabic
            ? 'جاري تجميع مؤشرات الأداء المركزية بتوقيت الخرطوم...'
            : 'Aggregating central KPIs (Africa/Khartoum)...'}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Dynamic Filters */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            {isArabic
              ? 'اللوحة التنفيذية المركزية · بيانات مؤكدة (Synced) · Africa/Khartoum'
              : 'Central Executive Dashboard · Confirmed Synced Data · Africa/Khartoum'}
          </p>
          <h2 className="mt-1 text-2xl font-bold text-stone-900">
            {isArabic ? 'لوحة المالك ومقارنة الفروع' : 'Owner Central & Branch Comparison'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={isArabic ? 'تصفية حسب المخبز' : 'Filter by bakery'}
            value={selectedBakeryId}
            onChange={(e) => {
              setSelectedBakeryId(e.target.value);
              setSelectedBranchId('all');
            }}
            className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800"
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
            className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800"
          >
            <option value="all">{isArabic ? 'جميع الفروع' : 'All Branches'}</option>
            {availableBranchesForBakery.map((br) => (
              <option key={br.id} value={br.id}>
                {br.name} ({br.code})
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
            {(
              [
                ['today', isArabic ? 'اليوم' : 'Today'],
                ['7d', isArabic ? '7 أيام' : '7 Days'],
                ['month', isArabic ? 'الشهر' : 'Month'],
                ['all', isArabic ? 'الكل' : 'All'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDatePreset(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  datePreset === key
                    ? 'bg-amber-800 text-white'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <Button variant="secondary" onClick={() => void refresh()} className="h-9 px-3 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isArabic ? 'تحديث' : 'Refresh'}
          </Button>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      )}

      {snapshot && (
        <>
          {/* Actionable Alerts Bar */}
          {(snapshot.offlineBranchesCount > 0 ||
            snapshot.openConflictsCount > 0 ||
            snapshot.lowStockAlertsCount > 0 ||
            snapshot.inTransitTransfersCount > 0) && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {snapshot.offlineBranchesCount > 0 && (
                <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                  <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-rose-900">
                      {isArabic
                        ? `${snapshot.offlineBranchesCount} فرع منقطع عن الخادم`
                        : `${snapshot.offlineBranchesCount} Offline Branch(es)`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-rose-800">
                      {isArabic
                        ? 'قد توجد مبيعات محلية لم تُرفع بعد؛ الأرقام المركزية تمثل المتزامن فقط.'
                        : 'Unsynced local POS sales may exist; central totals show synced data only.'}
                    </p>
                  </div>
                </div>
              )}

              {snapshot.openConflictsCount > 0 && (
                <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    <div>
                      <p className="text-xs font-bold text-amber-950">
                        {isArabic
                          ? `${snapshot.openConflictsCount} تعارض مزامنة مفتوح`
                          : `${snapshot.openConflictsCount} Open Sync Conflict(s)`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-900">
                        {isArabic ? 'يتطلب مراجعة إدارية واعتماد.' : 'Requires manager review.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => onNavigateSection('sync-center')}
                    className="h-7 shrink-0 px-2.5 text-[11px]"
                  >
                    {isArabic ? 'معالجة' : 'Review'}
                  </Button>
                </div>
              )}

              {snapshot.inTransitTransfersCount > 0 && (
                <div className="flex items-start justify-between gap-2 rounded-xl border border-stone-200 bg-white p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    <div>
                      <p className="text-xs font-bold text-stone-900">
                        {isArabic
                          ? `${snapshot.inTransitTransfersCount} شحنة قيد النقل`
                          : `${snapshot.inTransitTransfersCount} In-Transit Shipment(s)`}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-stone-600">
                        {formatSdgCurrency(snapshot.totalInTransitValueSdg, locale)}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => onNavigateSection('stock-transfers')}
                    className="h-7 shrink-0 px-2.5 text-[11px]"
                  >
                    {isArabic ? 'متابعة' : 'Track'}
                  </Button>
                </div>
              )}

              {snapshot.lowStockAlertsCount > 0 && (
                <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Boxes className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div>
                      <p className="text-xs font-bold text-stone-900">
                        {isArabic
                          ? `${snapshot.lowStockAlertsCount} مادة دون حد التنبيه`
                          : `${snapshot.lowStockAlertsCount} Low-Stock Alert(s)`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-stone-600">
                        {isArabic ? 'يوصى بالتوريد أو التحويل بين الفروع.' : 'Restock or transfer recommended.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => onNavigateSection('stock-transfers')}
                    className="h-7 shrink-0 px-2.5 text-[11px]"
                  >
                    {isArabic ? 'تحويل' : 'Transfer'}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Primary KPI Strip (2 x 4 Grid) */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'المبيعات المؤكدة (Synced)' : 'Confirmed Synced Sales'}
                </span>
                <TrendingUp className="h-4 w-4 text-amber-800" />
              </div>
              <p className="mt-2 text-xl font-bold tabular-nums text-stone-900">
                {formatSdgCurrency(snapshot.totalSyncedSalesSdg, locale)}
              </p>
              <p className="mt-1 text-xs tabular-nums text-stone-600">
                {isArabic
                  ? `${snapshot.totalLoavesSold.toLocaleString('ar-SD')} رغيفة مباعة`
                  : `${snapshot.totalLoavesSold.toLocaleString('en-US')} loaves sold`}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'صافي الربح (Net Profit)' : 'Net Profit (After COGS & OpEx)'}
                </span>
                <BarChart3 className="h-4 w-4 text-emerald-700" />
              </div>
              <p
                className={`mt-2 text-xl font-bold tabular-nums ${
                  snapshot.totalNetProfitSdg >= 0 ? 'text-emerald-800' : 'text-rose-700'
                }`}
              >
                {formatSdgCurrency(snapshot.totalNetProfitSdg, locale)}
              </p>
              <p className="mt-1 text-xs tabular-nums text-stone-600">
                {isArabic
                  ? `الهامش ${snapshot.netProfitMarginPct.toFixed(1)}% · COGS ${snapshot.totalCogsSdg.toLocaleString('en-US')}`
                  : `Margin ${snapshot.netProfitMarginPct.toFixed(1)}% · COGS ${snapshot.totalCogsSdg.toLocaleString('en-US')}`}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'المصروفات والهالك (دون ازدواجية)' : 'OpEx & Waste (No Double Count)'}
                </span>
                <AlertTriangle className="h-4 w-4 text-amber-700" />
              </div>
              <p className="mt-2 text-xl font-bold tabular-nums text-stone-900">
                {formatSdgCurrency(
                  snapshot.totalOperatingExpensesSdg + snapshot.totalWasteAndLossSdg,
                  locale,
                )}
              </p>
              <p className="mt-1 text-xs tabular-nums text-stone-600">
                {isArabic
                  ? `مصروفات ${snapshot.totalOperatingExpensesSdg.toLocaleString('en-US')} · هالك/فاقد ${snapshot.totalWasteAndLossSdg.toLocaleString('en-US')}`
                  : `OpEx ${snapshot.totalOperatingExpensesSdg.toLocaleString('en-US')} · Waste ${snapshot.totalWasteAndLossSdg.toLocaleString('en-US')}`}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'الإنتاج الصالح للبيع' : 'Sellable Production'}
                </span>
                <Flame className="h-4 w-4 text-amber-800" />
              </div>
              <p className="mt-2 text-xl font-bold tabular-nums text-stone-900">
                {snapshot.totalSellableLoaves.toLocaleString(isArabic ? 'ar-SD' : 'en-US')}{' '}
                <span className="text-xs font-medium text-stone-500">
                  {isArabic ? 'رغيفة' : 'loaves'}
                </span>
              </p>
              <p className="mt-1 text-xs tabular-nums text-stone-600">
                {isArabic
                  ? `تالف أثناء الخبز: ${snapshot.totalDamagedBakingLoaves} رغيفة`
                  : `Baking damaged: ${snapshot.totalDamagedBakingLoaves} loaves`}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'قيمة المخزون (خام + خبز + نقل)' : 'Total Inventory Value'}
                </span>
                <Boxes className="h-4 w-4 text-amber-800" />
              </div>
              <p className="mt-2 text-xl font-bold tabular-nums text-stone-900">
                {formatSdgCurrency(snapshot.totalInventoryValueSdg, locale)}
              </p>
              <p className="mt-1 text-xs tabular-nums text-stone-600">
                {isArabic
                  ? `قيد النقل: ${snapshot.totalInTransitValueSdg.toLocaleString('en-US')} SDG`
                  : `In-Transit: ${snapshot.totalInTransitValueSdg.toLocaleString('en-US')} SDG`}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'النقدية في الصناديق المفتوحة' : 'Cash in Open Boxes'}
                </span>
                <Wallet className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-2 text-xl font-bold tabular-nums text-stone-900">
                {formatSdgCurrency(snapshot.totalCashInBoxesSdg, locale)}
              </p>
              <p className="mt-1 text-xs text-stone-600">
                {isArabic ? 'صناديق معزولة لكل فرع' : 'Isolated cash box per branch'}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'المستحقات للموردين (AP)' : 'Supplier Payables (AP)'}
                </span>
                <Truck className="h-4 w-4 text-stone-600" />
              </div>
              <p className="mt-2 text-xl font-bold tabular-nums text-stone-900">
                {formatSdgCurrency(snapshot.totalSupplierPayablesSdg, locale)}
              </p>
              <p className="mt-1 text-xs text-stone-600">
                {isArabic ? 'رصيد المشتريات الآجلة والجزئية' : 'Credit & partial purchase balances'}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-stone-500">
                <span className="text-xs font-semibold">
                  {isArabic ? 'المخابز والفروع النشطة' : 'Bakeries & Active Branches'}
                </span>
                <Building2 className="h-4 w-4 text-amber-800" />
              </div>
              <p className="mt-2 text-xl font-bold tabular-nums text-stone-900">
                {snapshot.totalBakeries}{' '}
                <span className="text-xs font-normal text-stone-500">
                  {isArabic ? 'مخبز' : 'bakery'}
                </span>{' '}
                · {snapshot.activeBranchesCount}{' '}
                <span className="text-xs font-normal text-stone-500">
                  {isArabic ? 'فرع' : 'branches'}
                </span>
              </p>
              <p className="mt-1 text-xs text-stone-600">
                {isArabic
                  ? `${snapshot.activeBranchesCount - snapshot.offlineBranchesCount} متصل · ${snapshot.offlineBranchesCount} منقطع`
                  : `${snapshot.activeBranchesCount - snapshot.offlineBranchesCount} online · ${snapshot.offlineBranchesCount} offline`}
              </p>
            </Card>
          </div>

          {/* Recharts Side-by-Side Independent Branch Comparison */}
          <div className="grid gap-6 xl:grid-cols-2">
            <Card
              title={
                isArabic
                  ? 'مقارنة الفروع المستقلة: المبيعات والتكاليف وصافي الربح (SDG)'
                  : 'Independent Branch Comparison: Sales, COGS, OpEx & Net Profit (SDG)'
              }
              subtitle={
                isArabic
                  ? 'لا يتم طمس أداء أي فرع — مقارنة جنباً إلى جنب للأداء المالي المتزامن'
                  : 'Side-by-side branch financial performance without flattening'
              }
            >
              <div className="h-[300px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={financialChartData}
                    margin={{ top: 12, right: 16, left: 12, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#44403c' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#57534e' }} />
                    <Tooltip
                      formatter={(val: unknown) =>
                        `${Number(val ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} SDG`
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="sales"
                      name={isArabic ? 'المبيعات' : 'Sales'}
                      fill="#92400e"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="cogs"
                      name={isArabic ? 'تكلفة المباع COGS' : 'COGS'}
                      fill="#d97706"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="expenses"
                      name={isArabic ? 'المصروفات' : 'OpEx'}
                      fill="#78716c"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="netProfit"
                      name={isArabic ? 'صافي الربح' : 'Net Profit'}
                      fill="#047857"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card
              title={
                isArabic
                  ? 'قنوات التحصيل لكل فرع (نقدي · بنكك · آجل)'
                  : 'Payment Channels by Branch (Cash · Bank · Credit)'
              }
              subtitle={
                isArabic
                  ? 'توزيع المقبوضات المؤكدة حسب وسيلة الدفع في كل فرع'
                  : 'Confirmed receipts split by payment channel per branch'
              }
            >
              <div className="h-[300px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={paymentChannelChartData}
                    margin={{ top: 12, right: 16, left: 12, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#44403c' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#57534e' }} />
                    <Tooltip
                      formatter={(val: unknown) =>
                        `${Number(val ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} SDG`
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="cash"
                      name={isArabic ? 'نقدي صافي' : 'Net Cash'}
                      fill="#047857"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="bank"
                      name={isArabic ? 'تحويل بنكي (بنكك)' : 'Bank Transfer'}
                      fill="#0369a1"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="credit"
                      name={isArabic ? 'مبيعات آجل' : 'Credit Sales'}
                      fill="#b45309"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Side-by-Side Branch Performance Reconciliation Table */}
          <Card
            title={
              isArabic
                ? 'جدول الأداء المالي والتشغيلي لكل فرع (مطابق للإجمالي الموحد)'
                : 'Branch-by-Branch Financial & Operational Table'
            }
            actions={
              <Button
                variant="secondary"
                onClick={() => onNavigateSection('reports-center')}
                className="h-8 px-3 text-xs"
              >
                <FileBarChart2 className="h-3.5 w-3.5" />
                {isArabic ? 'مركز التقارير (15 تقريراً)' : '15 Reports Center'}
              </Button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-stone-600">
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {isArabic ? 'الفرع' : 'Branch'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'الأرغفة' : 'Loaves'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'الدقيق (كجم)' : 'Flour (kg)'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'المبيعات' : 'Sales'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'COGS' : 'COGS'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'المصروفات' : 'OpEx'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'الهالك/فاقد' : 'Waste/Loss'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'صافي الربح' : 'Net Profit'}
                    </th>
                    <th className="px-3 py-2.5 text-end font-semibold">
                      {isArabic ? 'الهامش' : 'Margin'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {snapshot.branchMetrics.map((m) => (
                    <tr key={m.branchId} className="hover:bg-stone-50/70">
                      <td className="px-3 py-2.5 font-semibold text-stone-900">
                        {m.branchName}{' '}
                        <span className="font-normal text-stone-500">({m.branchCode})</span>
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-stone-700">
                        {m.loavesSold.toLocaleString('en-US')}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-stone-700">
                        {m.flourConsumedKg.toLocaleString('en-US')}
                      </td>
                      <td className="px-3 py-2.5 text-end font-medium tabular-nums text-stone-900">
                        {formatSdgCurrency(m.totalSalesSdg, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-stone-700">
                        {formatSdgCurrency(m.cogsSdg, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-stone-700">
                        {formatSdgCurrency(m.operatingExpensesSdg, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-rose-700">
                        {formatSdgCurrency(m.totalWasteAndLossSdg, locale)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-end font-bold tabular-nums ${
                          m.netProfitSdg >= 0 ? 'text-emerald-800' : 'text-rose-700'
                        }`}
                      >
                        {formatSdgCurrency(m.netProfitSdg, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-end tabular-nums text-stone-700">
                        {m.netProfitMarginPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-amber-800/40 bg-amber-50/70 font-bold text-stone-900">
                    <td className="px-3 py-2.5">
                      {isArabic ? 'الإجمالي الموحد (تطابق تام)' : 'Consolidated Total'}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums">
                      {snapshot.totalLoavesSold.toLocaleString('en-US')}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums">
                      {snapshot.branchMetrics
                        .reduce((s, m) => s + m.flourConsumedKg, 0)
                        .toLocaleString('en-US')}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums">
                      {formatSdgCurrency(snapshot.totalSyncedSalesSdg, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums">
                      {formatSdgCurrency(snapshot.totalCogsSdg, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums">
                      {formatSdgCurrency(snapshot.totalOperatingExpensesSdg, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums text-rose-800">
                      {formatSdgCurrency(snapshot.totalWasteAndLossSdg, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums text-emerald-900">
                      {formatSdgCurrency(snapshot.totalNetProfitSdg, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums">
                      {snapshot.netProfitMarginPct.toFixed(1)}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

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
              <div className="divide-y divide-stone-100">
                {snapshot.connectivity.map((c) => (
                  <div
                    key={c.branchId}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-2.5">
                      {c.isOffline ? (
                        <WifiOff className="h-4 w-4 text-rose-600" />
                      ) : (
                        <Wifi className="h-4 w-4 text-emerald-600" />
                      )}
                      <div>
                        <p className="text-sm font-semibold text-stone-900">
                          {c.branchName}{' '}
                          <span className="text-xs font-normal text-stone-500">
                            ({c.branchCode})
                          </span>
                        </p>
                        <p className="text-xs text-stone-500">
                          {c.lastSeenAt
                            ? `${isArabic ? 'آخر نبضة:' : 'Last seen:'} ${formatKhartoumDateTime(c.lastSeenAt, locale)}`
                            : isArabic
                              ? 'لا توجد نبضة مسجلة'
                              : 'No heartbeat recorded'}
                        </p>
                      </div>
                    </div>
                    <Badge tone={c.isOffline ? 'danger' : 'success'}>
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
                  onClick={() => onNavigateSection('stock-transfers')}
                  className="h-8 px-3 text-xs"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  {isArabic ? 'إدارة التحويلات' : 'Manage Transfers'}
                </Button>
              }
            >
              {!inTransitDetails || inTransitDetails.inTransitItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-stone-500">
                  {isArabic
                    ? 'لا توجد شحنات قيد النقل حالياً بين الفروع.'
                    : 'No inter-branch shipments currently in transit.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {inTransitDetails.inTransitItems.map(({ transfer, item, valueSdg }) => {
                    const mat = materialNameMap.get(item.raw_material_id);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-stone-900">
                            {transfer.transfer_number} · {mat?.name ?? item.raw_material_id}
                          </p>
                          <p className="mt-0.5 text-[11px] text-stone-600">
                            {branchNameMap.get(transfer.source_branch_id) ?? '—'} ←{' '}
                            {branchNameMap.get(transfer.destination_branch_id) ?? '—'} ·{' '}
                            {item.base_dispatched_qty} {mat?.base_unit ?? 'kg'}
                          </p>
                        </div>
                        <div className="text-end">
                          <Badge tone="warning">In-Transit</Badge>
                          <p className="mt-1 text-xs font-bold tabular-nums text-stone-900">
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
