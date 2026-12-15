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
  if (col.format === 'integer')
    return Math.round(val).toLocaleString(locale === 'ar' ? 'ar-SD' : 'en-US');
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
  const [activePreset, setActivePreset] = useState<'today' | '7d' | 'month' | 'all' | 'custom'>('today');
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
  }, [
    scopedDataset,
    report,
    effectiveBranchId,
    selectedReportId,
    branchesForBakery,
    selectedBakeryId,
    range,
  ]);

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
    setActivePreset(preset);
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
    <div className="space-y-8">
      <div className="space-y-5">
        <PageHeader
          eyebrow={isArabic ? 'الرقابة المالية والتدقيق' : 'Financial Governance & Audit'}
          title={isArabic ? 'مركز التقارير والتصدير' : 'Reports & Export Center'}
          description={
            isArabic
              ? '15 تقريراً معتمداً · قطع يومي Africa/Khartoum · تصدير PDF وExcel'
              : 'All 15 SRS Reports · Africa/Khartoum Cutoff · RTL PDF & Excel'
          }
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowPdfPreview(true)}
                disabled={!report}
              >
                <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                {isArabic ? 'معاينة PDF' : 'PDF Preview'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handlePrintPdf}
                disabled={!report}
              >
                <Printer aria-hidden="true" className="h-3.5 w-3.5" />
                {isArabic ? 'طباعة PDF' : 'Print PDF'}
              </Button>
              <Button size="sm" onClick={handleExportExcel} disabled={!report}>
                <FileSpreadsheet aria-hidden="true" className="h-3.5 w-3.5" />
                {isArabic ? 'تصدير Excel' : 'Export Excel'}
              </Button>
            </>
          }
        />

        {/* Unboxed Semantic Filter Toolbar */}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--bm-fg-muted)]">
              {isArabic ? 'المخبز' : 'Bakery'}
            </label>
            <select
              value={selectedBakeryId}
              onChange={(e) => {
                setSelectedBakeryId(e.target.value);
                setSelectedBranchId('all');
              }}
              className="min-h-9 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 text-xs font-medium text-[var(--bm-fg)] transition-colors hover:border-[var(--bm-border-strong)]"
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
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--bm-fg-muted)]">
              {isArabic ? 'نطاق الفرع' : 'Branch Scope'}
            </label>
            <select
              value={effectiveBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="min-h-9 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 text-xs font-medium text-[var(--bm-fg)] transition-colors hover:border-[var(--bm-border-strong)]"
            >
              <option value="all">
                {isArabic ? 'موحد — جميع الفروع' : 'Consolidated — All Branches'}
              </option>
              {branchesForBakery.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--bm-fg-muted)]">
              {isArabic ? 'من تاريخ (الخرطوم)' : 'From (Khartoum)'}
            </label>
            <input
              type="date"
              value={range.fromDate}
              onChange={(e) => {
                setActivePreset('custom');
                setRange((prev) => ({ ...prev, fromDate: e.target.value }));
              }}
              className="min-h-9 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 text-xs tabular-nums text-[var(--bm-fg)]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--bm-fg-muted)]">
              {isArabic ? 'إلى تاريخ (الخرطوم)' : 'To (Khartoum)'}
            </label>
            <input
              type="date"
              value={range.toDate}
              onChange={(e) => {
                setActivePreset('custom');
                setRange((prev) => ({ ...prev, toDate: e.target.value }));
              }}
              className="min-h-9 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface)] px-2.5 text-xs tabular-nums text-[var(--bm-fg)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-1 shadow-[var(--bm-shadow-xs)]">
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
                  className={`min-h-8 cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                    activePreset === k
                      ? 'bg-[var(--bm-primary)] font-semibold text-[var(--bm-primary-fg)]'
                      : 'text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => void refresh()}
              aria-label={isArabic ? 'تحديث التقارير' : 'Refresh reports'}
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
            </Button>
          </div>
        </div>
      </div>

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

      {/* Main Split: 15-Report Sidebar Selector + Active Report Surface */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-4 xl:col-span-4 2xl:col-span-3">
          {/* Compact Select on mobile */}
          <div className="xl:hidden">
            <label className="mb-1.5 block text-xs font-medium text-[var(--bm-fg-muted)]">
              {isArabic ? 'اختر التقرير (1–15)' : 'Select Report (1–15)'}
            </label>
            <select
              value={selectedReportId}
              onChange={(e) => setSelectedReportId(e.target.value as ReportId)}
              className="min-h-10 w-full rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-3 text-sm font-medium text-[var(--bm-fg)]"
            >
              {REPORT_CATALOG.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.number}. {isArabic ? item.titleAr : item.titleEn}
                </option>
              ))}
            </select>
          </div>

          {/* Full Categorized List on Desktop */}
          <Card className="hidden space-y-4 xl:block">
            <div className="flex items-center gap-2 border-b border-[var(--bm-border-subtle)] pb-3">
              <FileBarChart2 aria-hidden="true" className="h-4 w-4 text-[var(--bm-accent)]" />
              <h3 className="font-display text-sm font-semibold text-[var(--bm-fg)]">
                {isArabic ? 'التقارير المعتمدة (15)' : 'Certified Reports (15)'}
              </h3>
            </div>

            <div className="space-y-4">
              {groupedCatalog.map((group) => (
                <div key={group.category} className="space-y-0.5">
                  <p className="px-2 pb-1 text-[11px] font-semibold text-[var(--bm-fg-subtle)]">
                    {isArabic ? group.label.ar : group.label.en}
                  </p>
                  {group.items.map((item) => {
                    const active = item.id === selectedReportId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedReportId(item.id)}
                        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-xs transition-colors ${
                          active
                            ? 'bg-[var(--bm-primary)] font-semibold text-[var(--bm-primary-fg)] shadow-[var(--bm-shadow-xs)]'
                            : 'font-medium text-[var(--bm-fg-muted)] hover:bg-[var(--bm-surface-subtle)] hover:text-[var(--bm-fg)]'
                        }`}
                      >
                        <span
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold tabular-nums ${
                            active
                              ? 'bg-white/15 text-[#fbbf24] dark:bg-black/15 dark:text-[#072622]'
                              : 'bg-[var(--bm-surface-subtle)] text-[var(--bm-fg-subtle)]'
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
              <p className="py-10 text-center text-sm text-[var(--bm-fg-muted)]">
                {isArabic ? 'جاري تجهيز التقرير…' : 'Generating report…'}
              </p>
            </Card>
          ) : (
            <Card className="space-y-5">
              {/* Report Header & Reconciliation Indicator */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--bm-border-subtle)] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--bm-fg-muted)]">
                    <Badge tone="accent">
                      {isArabic ? `تقرير #${report.reportNumber}` : `Report #${report.reportNumber}`}
                    </Badge>
                    <span>{report.scopeLabelAr}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">{report.dateRangeLabel}</span>
                  </div>
                  <h3 className="font-display mt-2 text-lg font-bold text-[var(--bm-fg)]">
                    {isArabic ? report.titleAr : report.titleEn}
                  </h3>
                </div>

                {reconciliationVerified && (
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--bm-success-border)] bg-[var(--bm-success-bg)] px-3 py-2 text-xs font-medium text-[var(--bm-success-fg)]">
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span>
                      {isArabic
                        ? `تطابق محاسبي تام (${reconciliationVerified.branchesCount} فرع · فرق ${reconciliationVerified.delta.toFixed(2)} SDG)`
                        : `Reconciled (${reconciliationVerified.branchesCount} branches · delta ${reconciliationVerified.delta.toFixed(2)} SDG)`}
                    </span>
                  </div>
                )}
              </div>

              {/* Unified Summary Strip */}
              <div className="grid gap-px overflow-hidden rounded-lg border border-[var(--bm-border)] bg-[var(--bm-border)] sm:grid-cols-2 lg:grid-cols-4">
                {report.summaryMetrics.map((m, idx) => (
                  <div key={idx} className="bg-[var(--bm-surface-subtle)] p-3.5">
                    <p className="text-[11px] font-medium text-[var(--bm-fg-muted)]">
                      {isArabic ? m.labelAr : m.labelEn}
                    </p>
                    <p
                      className={`font-display mt-1 text-base font-bold tabular-nums ${
                        m.tone === 'success'
                          ? 'text-[var(--bm-success-fg)]'
                          : m.tone === 'danger'
                            ? 'text-[var(--bm-danger-fg)]'
                            : m.tone === 'warning'
                              ? 'text-[var(--bm-warning-fg)]'
                              : 'text-[var(--bm-fg)]'
                      }`}
                    >
                      {m.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Data Table */}
              <div className="overflow-x-auto rounded-lg border border-[var(--bm-border)]">
                <table className="bm-table min-w-[680px] text-xs">
                  <thead>
                    <tr>
                      {report.columns.map((col) => (
                        <th
                          key={col.key}
                          className={
                            col.align === 'end'
                              ? 'text-end'
                              : col.align === 'center'
                                ? 'text-center'
                                : 'text-start'
                          }
                        >
                          {isArabic ? col.labelAr : col.labelEn}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={report.columns.length}
                          className="px-4 py-8 text-center text-[var(--bm-fg-muted)]"
                        >
                          {isArabic
                            ? 'لا توجد قيود ضمن الفترة والنطاق المحددين.'
                            : 'No records found for this range and scope.'}
                        </td>
                      </tr>
                    ) : (
                      report.rows.map((row, idx) => (
                        <tr key={idx}>
                          {report.columns.map((col) => (
                            <td
                              key={col.key}
                              className={`whitespace-nowrap ${
                                col.align === 'end'
                                  ? 'text-end font-mono tabular-nums'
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
                      <tr className="border-t border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] font-bold text-[var(--bm-fg)]">
                        {report.columns.map((col) => (
                          <td
                            key={col.key}
                            className={`whitespace-nowrap px-3.5 py-2.5 ${
                              col.align === 'end'
                                ? 'text-end font-mono tabular-nums'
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
              <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-fg-muted)]">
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
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] shadow-[var(--bm-shadow-lg)]">
            <div className="flex items-center justify-between border-b border-[var(--bm-border)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Printer aria-hidden="true" className="h-4 w-4 text-[var(--bm-accent)]" />
                <h4 className="font-display text-sm font-semibold text-[var(--bm-fg)]">
                  {isArabic
                    ? `معاينة طباعة PDF عربي (A4 RTL) — ${report.titleAr}`
                    : `Arabic RTL PDF Preview (A4) — ${report.titleEn}`}
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={handlePrintPdf}>
                  <Printer aria-hidden="true" className="h-3.5 w-3.5" />
                  {isArabic ? 'طباعة / حفظ كـ PDF' : 'Print / Save PDF'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowPdfPreview(false)}
                  aria-label={isArabic ? 'إغلاق المعاينة' : 'Close preview'}
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="overflow-y-auto bg-[var(--bm-bg-subtle)] p-6">
              {/* True A4 White Paper Sheet */}
              <div
                dir={isArabic ? 'rtl' : 'ltr'}
                className="mx-auto max-w-4xl rounded-md border border-neutral-300 bg-white p-6 text-neutral-900 shadow-xs"
              >
                <div className="flex items-start justify-between border-b-2 border-neutral-900 pb-4">
                  <div>
                    <p className="font-display text-base font-bold text-neutral-950">
                      {orgName} — BakeManager
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-neutral-800">
                      {isArabic
                        ? `تقرير رقم ${report.reportNumber}: ${report.titleAr}`
                        : `Report #${report.reportNumber}: ${report.titleEn}`}
                    </p>
                  </div>
                  <div className="text-end text-[11px] leading-relaxed text-neutral-600">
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
                    <div key={idx} className="rounded border border-neutral-200 bg-neutral-50 p-2.5">
                      <p className="text-[10px] text-neutral-500">
                        {isArabic ? m.labelAr : m.labelEn}
                      </p>
                      <p className="mt-0.5 text-xs font-bold tabular-nums text-neutral-900">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-neutral-100">
                        {report.columns.map((col) => (
                          <th
                            key={col.key}
                            className={`border border-neutral-300 px-2.5 py-1.5 font-bold text-neutral-800 ${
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
                              className={`border border-neutral-300 px-2.5 py-1.5 text-neutral-800 ${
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
                        <tr className="bg-neutral-100 font-bold">
                          {report.columns.map((col) => (
                            <td
                              key={col.key}
                              className={`border border-neutral-300 px-2.5 py-1.5 text-neutral-950 ${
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

                <p className="mt-4 rounded border border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] text-neutral-700">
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
