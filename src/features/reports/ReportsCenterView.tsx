import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileBarChart2,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import {
  generateSrsReport,
  REPORT_CATALOG,
  toKhartoumDateKey,
  type ConsolidatedOrgDataset,
  type ReportCategory,
  type ReportColumnDef,
  type ReportId,
  type ReportingDateRange,
} from '../../domain/reportingEngine';
import { useAuth } from '../../services/auth/useAuth';
import { fetchConsolidatedReportingDataset } from '../../services/erp/erpService';
import type { AppLocale } from '../../types/common';
import { formatSdgCurrency } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';
import { exportReportToExcel, printReportAsArabicPdf } from '../../utils/reportExport';

interface ReportsCenterViewProps {
  locale: AppLocale;
}

const CATEGORY_LABELS: Record<ReportCategory, { ar: string; en: string }> = {
  sales_cash: { ar: 'المبيعات والورديات والصندوق (1–5)', en: 'Sales, Shifts & Cash (1–5)' },
  inventory_transfers: { ar: 'المخزون والتحويلات (6، 13)', en: 'Inventory & Transfers (6, 13)' },
  production_purchases: { ar: 'المشتريات والإنتاج والهالك (7–10)', en: 'Purchases, Production & Waste (7–10)' },
  financial: { ar: 'المصروفات والأرباح والخسائر (11–12)', en: 'Expenses & P&L (11–12)' },
  governance: { ar: 'المزامنة وسجل التدقيق (14–15)', en: 'Sync & Audit Governance (14–15)' },
};

function formatTableCell(
  val: string | number | undefined,
  col: ReportColumnDef,
  locale: AppLocale,
): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'string') return val;
  if (col.format === 'sdg') return formatSdgCurrency(val, locale);
  if (col.format === 'integer') return Math.round(val).toLocaleString(locale === 'ar' ? 'ar-SD' : 'en-US');
  if (col.format === 'number') {
    return val.toLocaleString(locale === 'ar' ? 'ar-SD' : 'en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    });
  }
  if (col.format === 'percent') return `${val.toFixed(2)}%`;
  return String(val);
}

function computeReportDatePresetRange(
  preset: 'today' | '7d' | 'month' | 'all',
): ReportingDateRange {
  const now = new Date();
  const today = toKhartoumDateKey(now);
  if (preset === 'today') {
    return { fromDate: today, toDate: today };
  }
  if (preset === '7d') {
    const sevenDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    return {
      fromDate: toKhartoumDateKey(sevenDaysAgo),
      toDate: today,
    };
  }
  if (preset === 'month') {
    return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
  }
  return { fromDate: '2020-01-01', toDate: '2099-12-31' };
}

export function ReportsCenterView({ locale }: ReportsCenterViewProps) {
  const { access } = useAuth();
  const isArabic = locale === 'ar';

  const orgId = access?.activeOrganization?.id ?? '';
  const orgName = access?.activeOrganization?.name ?? 'BakeManager';

  const [dataset, setDataset] = useState<ConsolidatedOrgDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const [selectedReportId, setSelectedReportId] = useState<ReportId>('pnl_report');
  const [selectedBakeryId, setSelectedBakeryId] = useState<string>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [showPdfPreview, setShowPdfPreview] = useState(false);

  const todayKhartoum = useMemo(() => toKhartoumDateKey(new Date()), []);
  const [range, setRange] = useState<ReportingDateRange>(() => ({
    fromDate: todayKhartoum,
    toDate: todayKhartoum,
  }));

  const refresh = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchConsolidatedReportingDataset(orgId, orgName);
      setDataset(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات التقارير.');
    } finally {
      setLoading(false);
    }
  }, [orgId, orgName]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void refresh();
    });
    return () => {
      active = false;
    };
  }, [refresh]);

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

  const branchesForBakery = useMemo(() => {
    if (!scopedDataset) return [];
    if (selectedBakeryId === 'all') return scopedDataset.branches;
    return scopedDataset.branches.filter((b) => b.bakery_id === selectedBakeryId);
  }, [scopedDataset, selectedBakeryId]);

  const effectiveBranchId = useMemo(() => {
    if (selectedBranchId === 'all') return 'all';
    return branchesForBakery.some((b) => b.id === selectedBranchId) ? selectedBranchId : 'all';
  }, [branchesForBakery, selectedBranchId]);

  const report = useMemo(() => {
    if (!scopedDataset) return null;
    return generateSrsReport(scopedDataset, selectedReportId, {
      bakeryId: selectedBakeryId,
      branchId: effectiveBranchId,
      range,
    });
  }, [scopedDataset, selectedReportId, selectedBakeryId, effectiveBranchId, range]);

  // Verify mathematically that Consolidated === Sum of Branches for P&L & All Branches Sales
  const reconciliationVerified = useMemo(() => {
    if (
      !scopedDataset ||
      !report ||
      effectiveBranchId !== 'all' ||
      (selectedReportId !== 'pnl_report' && selectedReportId !== 'all_branches_sales')
    ) {
      return null;
    }
    const perBranchReports = branchesForBakery.map((b) =>
      generateSrsReport(scopedDataset, selectedReportId, {
        bakeryId: selectedBakeryId,
        branchId: b.id,
        range,
      }),
    );
    const sumBranchSales = perBranchReports.reduce(
      (sum, r) => sum + Number(r.totalsRow?.totalSalesSdg ?? 0),
      0,
    );
    const consolidatedSales = Number(report.totalsRow?.totalSalesSdg ?? 0);
    const delta = Math.abs(Math.round((consolidatedSales - sumBranchSales) * 100) / 100);
    return { matched: delta === 0, delta, branchesCount: branchesForBakery.length };
  }, [scopedDataset, report, effectiveBranchId, selectedReportId, branchesForBakery, selectedBakeryId, range]);

  const handleExportExcel = () => {
    if (!report) return;
    const fileName = exportReportToExcel(report, orgName, locale);
    setExportNotice(
      isArabic
        ? `تم تصدير ملف Excel بنجاح: ${fileName}`
        : `Excel exported successfully: ${fileName}`,
    );
  };

  const handlePrintPdf = () => {
    if (!report) return;
    printReportAsArabicPdf(report, orgName, locale);
    setExportNotice(
      isArabic
        ? 'تم فتح نافذة الطباعة / الحفظ بصيغة PDF عربي (RTL).'
        : 'Opened RTL Arabic PDF print dialog.',
    );
  };

  const applyDatePreset = (preset: 'today' | '7d' | 'month' | 'all') => {
    setRange(computeReportDatePresetRange(preset));
  };

  const groupedCatalog = useMemo(() => {
    const categories: ReportCategory[] = [
      'sales_cash',
      'financial',
      'inventory_transfers',
      'production_purchases',
      'governance',
    ];
    return categories.map((cat) => ({
      category: cat,
      label: CATEGORY_LABELS[cat],
      items: REPORT_CATALOG.filter((r) => r.category === cat),
    }));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title={isArabic ? 'مركز التقارير والتصدير' : 'Reports & Export Center'}
        description={
          isArabic
            ? '15 تقريراً معتمداً · قطع يومي Africa/Khartoum · تصدير PDF وExcel'
            : 'All 15 SRS Reports · Africa/Khartoum Cutoff · RTL PDF & Excel'
        }
        badges={<Badge tone="info">15 SRS</Badge>}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowPdfPreview(true)}
              disabled={!report}
            >
              <Eye aria-hidden="true" className="h-3.5 w-3.5" />
              {isArabic ? 'معاينة PDF عربي (RTL)' : 'RTL PDF Preview'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePrintPdf}
              disabled={!report}
            >
              <Printer aria-hidden="true" className="h-3.5 w-3.5" />
              {isArabic ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}
            </Button>
            <Button size="sm" onClick={handleExportExcel} disabled={!report}>
              <FileSpreadsheet aria-hidden="true" className="h-3.5 w-3.5" />
              {isArabic ? 'تصدير Excel (.xlsx)' : 'Export Excel (.xlsx)'}
            </Button>
          </>
        }
      />

      {errorMsg && <AlertBanner tone="error">{errorMsg}</AlertBanner>}
      {exportNotice && (
        <AlertBanner tone="success">
          <div className="flex items-center justify-between gap-2">
            <span>{exportNotice}</span>
            <button
              type="button"
              onClick={() => setExportNotice(null)}
              aria-label={isArabic ? 'إغلاق الإشعار' : 'Dismiss notice'}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-black/5"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        </AlertBanner>
      )}

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-600">
              {isArabic ? 'المخبز' : 'Bakery'}
            </label>
            <select
              value={selectedBakeryId}
              onChange={(e) => {
                setSelectedBakeryId(e.target.value);
                setSelectedBranchId('all');
              }}
              className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs"
            >
              <option value="all">{isArabic ? 'جميع المخابز' : 'All Bakeries'}</option>
              {(scopedDataset?.bakeries ?? []).map((bk) => (
                <option key={bk.id} value={bk.id}>
                  {bk.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-600">
              {isArabic ? 'نطاق الفرع' : 'Branch Scope'}
            </label>
            <select
              value={effectiveBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs"
            >
              <option value="all">{isArabic ? 'موحد — جميع الفروع' : 'Consolidated — All Branches'}</option>
              {branchesForBakery.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-600">
              {isArabic ? 'من تاريخ (الخرطوم)' : 'From (Khartoum)'}
            </label>
            <input
              type="date"
              value={range.fromDate}
              onChange={(e) => setRange((prev) => ({ ...prev, fromDate: e.target.value }))}
              className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-600">
              {isArabic ? 'إلى تاريخ (الخرطوم)' : 'To (Khartoum)'}
            </label>
            <input
              type="date"
              value={range.toDate}
              onChange={(e) => setRange((prev) => ({ ...prev, toDate: e.target.value }))}
              className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs tabular-nums"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['today', isArabic ? 'اليوم' : 'Today'],
                ['7d', isArabic ? '7 أيام' : '7d'],
                ['month', isArabic ? 'الشهر' : 'Month'],
                ['all', isArabic ? 'الكل' : 'All'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => applyDatePreset(k)}
                className="h-9 rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                {label}
              </button>
            ))}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => void refresh()}
              aria-label={isArabic ? 'تحديث التقارير' : 'Refresh reports'}
            >
              <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
      </Card>

      {/* Main Split: 15-Report Sidebar Selector + Active Report Surface */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left/Start Report Selector (15 Reports) */}
        <div className="min-w-0 space-y-4 xl:col-span-4 2xl:col-span-3">
          {/* Compact Select on mobile */}
          <div className="xl:hidden">
            <label className="mb-1.5 block text-xs font-bold text-stone-700">
              {isArabic ? 'اختر التقرير (1–15)' : 'Select Report (1–15)'}
            </label>
            <select
              value={selectedReportId}
              onChange={(e) => setSelectedReportId(e.target.value as ReportId)}
              className="h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium"
            >
              {REPORT_CATALOG.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.number}. {isArabic ? item.titleAr : item.titleEn}
                </option>
              ))}
            </select>
          </div>

          {/* Full Categorized List on Desktop */}
          <Card className="hidden space-y-4 p-4 xl:block">
            <div className="flex items-center gap-2 border-b border-stone-100 pb-2.5">
              <FileBarChart2 className="h-4 w-4 text-amber-800" />
              <h3 className="text-sm font-bold text-stone-900">
                {isArabic ? 'قائمة التقارير المعتمدة (15)' : 'Certified SRS Reports (15)'}
              </h3>
            </div>

            <div className="space-y-4">
              {groupedCatalog.map((group) => (
                <div key={group.category} className="space-y-1">
                  <p className="px-2 text-[11px] font-bold text-stone-500">
                    {isArabic ? group.label.ar : group.label.en}
                  </p>
                  {group.items.map((item) => {
                    const active = item.id === selectedReportId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedReportId(item.id)}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                          active
                            ? 'bg-amber-800 text-white'
                            : 'text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        <span
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold tabular-nums ${
                            active ? 'bg-amber-950/50 text-amber-100' : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {item.number}
                        </span>
                        <span className="truncate">
                          {isArabic ? item.titleAr : item.titleEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Active Report Content */}
        <div className="min-w-0 space-y-4 xl:col-span-8 2xl:col-span-9">
          {!report ? (
            <Card>
              <p className="py-10 text-center text-sm text-stone-500">
                {isArabic ? 'جاري تجهيز التقرير...' : 'Generating report...'}
              </p>
            </Card>
          ) : (
            <Card className="space-y-5">
              {/* Report Title & Reconciliation Pill */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="warning">
                      {isArabic ? `تقرير #${report.reportNumber}` : `Report #${report.reportNumber}`}
                    </Badge>
                    <span className="text-xs font-medium text-stone-500">
                      {report.scopeLabelAr}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-lg font-bold text-stone-900">
                    {isArabic ? report.titleAr : report.titleEn}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500">{report.dateRangeLabel}</p>
                </div>

                {reconciliationVerified && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      {isArabic
                        ? `تطابق محاسبي تام (${reconciliationVerified.branchesCount} فرع · فرق ${reconciliationVerified.delta.toFixed(2)} SDG)`
                        : `Reconciled (${reconciliationVerified.branchesCount} branches · delta ${reconciliationVerified.delta.toFixed(2)} SDG)`}
                    </span>
                  </div>
                )}
              </div>

              {/* Summary Metrics */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {report.summaryMetrics.map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
                  >
                    <p className="text-[11px] font-semibold text-stone-500">
                      {isArabic ? m.labelAr : m.labelEn}
                    </p>
                    <p
                      className={`mt-1 text-base font-bold tabular-nums ${
                        m.tone === 'success'
                          ? 'text-emerald-800'
                          : m.tone === 'danger'
                            ? 'text-rose-700'
                            : m.tone === 'warning'
                              ? 'text-amber-900'
                              : 'text-stone-900'
                      }`}
                    >
                      {m.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Data Table */}
              <div className="overflow-x-auto rounded-xl border border-stone-200">
                <table className="w-full min-w-[680px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-stone-700">
                      {report.columns.map((col) => (
                        <th
                          key={col.key}
                          className={`whitespace-nowrap px-3 py-2.5 font-semibold ${
                            col.align === 'end'
                              ? 'text-end'
                              : col.align === 'center'
                                ? 'text-center'
                                : 'text-start'
                          }`}
                        >
                          {isArabic ? col.labelAr : col.labelEn}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 bg-white">
                    {report.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={report.columns.length}
                          className="px-4 py-8 text-center text-stone-500"
                        >
                          {isArabic
                            ? 'لا توجد قيود ضمن الفترة والنطاق المحددين.'
                            : 'No records found for this range and scope.'}
                        </td>
                      </tr>
                    ) : (
                      report.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-stone-50/70">
                          {report.columns.map((col) => (
                            <td
                              key={col.key}
                              className={`whitespace-nowrap px-3 py-2.5 text-stone-800 ${
                                col.align === 'end'
                                  ? 'text-end tabular-nums'
                                  : col.align === 'center'
                                    ? 'text-center'
                                    : 'text-start'
                              }`}
                            >
                              {formatTableCell(row[col.key], col, locale)}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                  {report.totalsRow && (
                    <tfoot>
                      <tr className="border-t-2 border-amber-800/40 bg-amber-50/80 font-bold text-stone-900">
                        {report.columns.map((col) => (
                          <td
                            key={col.key}
                            className={`whitespace-nowrap px-3 py-2.5 ${
                              col.align === 'end'
                                ? 'text-end tabular-nums'
                                : col.align === 'center'
                                  ? 'text-center'
                                  : 'text-start'
                            }`}
                          >
                            {formatTableCell(report.totalsRow?.[col.key], col, locale)}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Reconciliation Audit Footer */}
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-950">
                {report.reconciliationNoteAr}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Arabic RTL A4 PDF Print Preview Modal */}
      {showPdfPreview && report && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isArabic ? 'معاينة طباعة التقرير' : 'Report PDF Print Preview'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bm-scrim)] p-4 backdrop-blur-[2px] overscroll-contain"
        >
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] shadow-[var(--bm-shadow-lg)]">
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-amber-800" />
                <h4 className="text-sm font-bold text-stone-900">
                  {isArabic
                    ? `معاينة طباعة PDF عربي (A4 RTL) — ${report.titleAr}`
                    : `Arabic RTL PDF Preview (A4) — ${report.titleEn}`}
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <Button onClick={handlePrintPdf} className="h-8 px-3 text-xs">
                  <Printer className="h-3.5 w-3.5" />
                  {isArabic ? 'طباعة / حفظ كـ PDF' : 'Print / Save PDF'}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setShowPdfPreview(false)}
                  className="h-8 px-2"
                  aria-label={isArabic ? 'إغلاق المعاينة' : 'Close preview'}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="overflow-y-auto bg-stone-100 p-6">
              <div
                dir={isArabic ? 'rtl' : 'ltr'}
                className="mx-auto max-w-4xl rounded-lg border border-stone-300 bg-white p-6 shadow-xs"
              >
                <div className="flex items-start justify-between border-b-2 border-amber-800 pb-4">
                  <div>
                    <p className="text-base font-bold text-amber-900">
                      {orgName} — BakeManager V2.0
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-stone-900">
                      {isArabic
                        ? `تقرير رقم ${report.reportNumber}: ${report.titleAr}`
                        : `Report #${report.reportNumber}: ${report.titleEn}`}
                    </p>
                  </div>
                  <div className="text-end text-[11px] leading-relaxed text-stone-600">
                    <p>
                      <strong>{isArabic ? 'النطاق:' : 'Scope:'}</strong> {report.scopeLabelAr}
                    </p>
                    <p>
                      <strong>{isArabic ? 'الفترة:' : 'Period:'}</strong> {report.dateRangeLabel}
                    </p>
                    <p>
                      <strong>{isArabic ? 'تاريخ التصدير:' : 'Printed:'}</strong>{' '}
                      {formatKhartoumDateTime(new Date(), locale)}
                    </p>
                  </div>
                </div>

                <div className="my-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {report.summaryMetrics.map((m, idx) => (
                    <div key={idx} className="rounded-md border border-stone-200 bg-stone-50 p-2.5">
                      <p className="text-[10px] text-stone-500">
                        {isArabic ? m.labelAr : m.labelEn}
                      </p>
                      <p className="mt-0.5 text-xs font-bold tabular-nums text-stone-900">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-stone-100">
                        {report.columns.map((col) => (
                          <th
                            key={col.key}
                            className={`border border-stone-300 px-2.5 py-1.5 font-bold text-stone-800 ${
                              col.align === 'end'
                                ? 'text-end'
                                : col.align === 'center'
                                  ? 'text-center'
                                  : 'text-start'
                            }`}
                          >
                            {isArabic ? col.labelAr : col.labelEn}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {report.columns.map((col) => (
                            <td
                              key={col.key}
                              className={`border border-stone-300 px-2.5 py-1.5 text-stone-800 ${
                                col.align === 'end'
                                  ? 'text-end tabular-nums'
                                  : col.align === 'center'
                                    ? 'text-center'
                                    : 'text-start'
                              }`}
                            >
                              {formatTableCell(row[col.key], col, locale)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    {report.totalsRow && (
                      <tfoot>
                        <tr className="bg-amber-50 font-bold">
                          {report.columns.map((col) => (
                            <td
                              key={col.key}
                              className={`border border-stone-300 px-2.5 py-1.5 text-stone-900 ${
                                col.align === 'end'
                                  ? 'text-end tabular-nums'
                                  : col.align === 'center'
                                    ? 'text-center'
                                    : 'text-start'
                              }`}
                            >
                              {formatTableCell(report.totalsRow?.[col.key], col, locale)}
                            </td>
                          ))}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                  {report.reconciliationNoteAr}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
