import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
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
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import type { ExecutiveDashboardSnapshot } from '../../domain/reportingEngine';
import type { AppLocale } from '../../types/common';

type LeftChartMode = 'financial' | 'operational';

interface DashboardChartsProps {
  snapshot: ExecutiveDashboardSnapshot;
  locale: AppLocale;
}

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bm-surface-elevated)',
  borderColor: 'var(--bm-border-strong)',
  borderRadius: '0.75rem',
  color: 'var(--bm-fg)',
  fontSize: '12px',
  boxShadow: 'var(--bm-shadow-md)',
};

function formatCompactAxis(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
  return String(value);
}

export function DashboardCharts({ snapshot, locale }: DashboardChartsProps) {
  const isArabic = locale === 'ar';
  const [leftMode, setLeftMode] = useState<LeftChartMode>('financial');

  const financialChartData = useMemo(
    () =>
      snapshot.branchMetrics.map((m) => ({
        name: m.branchName,
        sales: m.totalSalesSdg,
        cogs: m.cogsSdg,
        expenses: m.operatingExpensesSdg,
        netProfit: m.netProfitSdg,
      })),
    [snapshot],
  );

  const operationalChartData = useMemo(
    () =>
      snapshot.branchMetrics.map((m) => ({
        name: m.branchName,
        produced: m.sellableLoaves,
        sold: m.loavesSold,
        flourKg: m.flourConsumedKg,
        damaged: m.damagedBakingLoaves,
      })),
    [snapshot],
  );

  const paymentChannelChartData = useMemo(
    () =>
      snapshot.branchMetrics.map((m) => ({
        name: m.branchName,
        cash: m.netCashReceiptsSdg,
        bank: m.bankTransferReceiptsSdg,
        credit: m.creditSalesSdg,
      })),
    [snapshot],
  );

  const receiptMix = useMemo(() => {
    const totals = snapshot.branchMetrics.reduce(
      (acc, m) => ({
        cash: acc.cash + m.netCashReceiptsSdg,
        bank: acc.bank + m.bankTransferReceiptsSdg,
        credit: acc.credit + m.creditSalesSdg,
      }),
      { cash: 0, bank: 0, credit: 0 },
    );
    const sum = totals.cash + totals.bank + totals.credit;
    if (sum <= 0) {
      return { cashPct: 0, bankPct: 0, creditPct: 0, hasData: false };
    }
    const cashPct = Math.round((totals.cash / sum) * 100);
    const bankPct = Math.round((totals.bank / sum) * 100);
    return {
      cashPct,
      bankPct,
      creditPct: Math.max(0, 100 - cashPct - bankPct),
      hasData: true,
    };
  }, [snapshot]);

  const numLocale = isArabic ? 'ar-SD' : 'en-US';
  const hasBranches = snapshot.branchMetrics.length > 0;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card
        title={
          leftMode === 'financial'
            ? isArabic
              ? 'الأداء المالي للفروع (SDG)'
              : 'Branch Financial Comparison (SDG)'
            : isArabic
              ? 'الإنتاج والمبيعات والدقيق والتالف'
              : 'Production, Loaves Sold, Flour & Waste'
        }
        subtitle={
          isArabic
            ? 'تحليل مستقل لكل فرع دون طمس الفروق التشغيلية'
            : 'Independent branch comparison across financial & operational axes'
        }
        actions={
          <div
            role="tablist"
            aria-label={isArabic ? 'محور المقارنة' : 'Comparison axis'}
            className="inline-flex rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={leftMode === 'financial'}
              onClick={() => setLeftMode('financial')}
              className={`min-h-7 cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                leftMode === 'financial'
                  ? 'bg-[var(--bm-primary)] font-semibold text-[var(--bm-primary-fg)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              {isArabic ? 'مالي' : 'Financial'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftMode === 'operational'}
              onClick={() => setLeftMode('operational')}
              className={`min-h-7 cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                leftMode === 'operational'
                  ? 'bg-[var(--bm-primary)] font-semibold text-[var(--bm-primary-fg)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              {isArabic ? 'تشغيلي' : 'Operations'}
            </button>
          </div>
        }
      >
        {!hasBranches ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title={isArabic ? 'لا توجد فروع مطابقة للتصفية' : 'No branches match current filter'}
            description={
              isArabic
                ? 'غيّر الفلتر لعرض مقارنة الفروع.'
                : 'Adjust bakery or branch filters to view comparisons.'
            }
          />
        ) : (
          <div className="h-[290px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              {leftMode === 'financial' ? (
                <BarChart
                  data={financialChartData}
                  margin={{ top: 12, right: 10, left: 4, bottom: 6 }}
                >
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="3 3"
                    stroke="var(--bm-border-subtle)"
                  />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: 'var(--bm-fg-muted)' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatCompactAxis}
                    tick={{ fontSize: 11, fill: 'var(--bm-fg-subtle)' }}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{ fill: 'var(--bm-surface-subtle)', opacity: 0.7 }}
                    formatter={(val: unknown) =>
                      `${Number(val ?? 0).toLocaleString(numLocale, { minimumFractionDigits: 2 })} SDG`
                    }
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 11, paddingTop: '12px', color: 'var(--bm-fg-muted)' }}
                  />
                  <Bar
                    dataKey="sales"
                    name={isArabic ? 'المبيعات' : 'Sales'}
                    fill="var(--bm-chart-sales)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="cogs"
                    name={isArabic ? 'التكلفة المباشرة' : 'COGS'}
                    fill="var(--bm-chart-cogs)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="expenses"
                    name={isArabic ? 'المصروفات' : 'OpEx'}
                    fill="var(--bm-chart-expenses)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="netProfit"
                    name={isArabic ? 'صافي الربح' : 'Net Profit'}
                    fill="var(--bm-chart-profit)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                </BarChart>
              ) : (
                <BarChart
                  data={operationalChartData}
                  margin={{ top: 12, right: 10, left: 4, bottom: 6 }}
                >
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="3 3"
                    stroke="var(--bm-border-subtle)"
                  />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: 'var(--bm-fg-muted)' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatCompactAxis}
                    tick={{ fontSize: 11, fill: 'var(--bm-fg-subtle)' }}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{ fill: 'var(--bm-surface-subtle)', opacity: 0.7 }}
                    formatter={(val: unknown) => Number(val ?? 0).toLocaleString(numLocale)}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 11, paddingTop: '12px', color: 'var(--bm-fg-muted)' }}
                  />
                  <Bar
                    dataKey="produced"
                    name={isArabic ? 'إنتاج صالح' : 'Sellable'}
                    fill="var(--bm-chart-production)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="sold"
                    name={isArabic ? 'مبيعات (رغيفة)' : 'Sold'}
                    fill="var(--bm-chart-profit)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="flourKg"
                    name={isArabic ? 'الدقيق (كجم)' : 'Flour (kg)'}
                    fill="var(--bm-chart-bank)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="damaged"
                    name={isArabic ? 'التالف' : 'Damaged'}
                    fill="var(--bm-chart-waste)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={false}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card
        title={
          isArabic
            ? 'قنوات التحصيل لكل فرع'
            : 'Payment Channels by Branch'
        }
        subtitle={
          isArabic
            ? 'توزيع المقبوضات المؤكدة بين النقدي وبنكك والآجل'
            : 'Confirmed receipts split across Cash, Bankak, and Credit'
        }
      >
        {receiptMix.hasData && (
          <div className="mb-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--bm-fg-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-xs"
                  style={{ backgroundColor: 'var(--bm-chart-profit)' }}
                />
                {isArabic ? 'نقدي' : 'Cash'}{' '}
                <strong className="font-mono tabular-nums text-[var(--bm-fg)]">
                  {receiptMix.cashPct}%
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-xs"
                  style={{ backgroundColor: 'var(--bm-chart-bank)' }}
                />
                {isArabic ? 'بنكك' : 'Bankak'}{' '}
                <strong className="font-mono tabular-nums text-[var(--bm-fg)]">
                  {receiptMix.bankPct}%
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-xs"
                  style={{ backgroundColor: 'var(--bm-chart-credit)' }}
                />
                {isArabic ? 'آجل' : 'Credit'}{' '}
                <strong className="font-mono tabular-nums text-[var(--bm-fg)]">
                  {receiptMix.creditPct}%
                </strong>
              </span>
            </div>
            <div
              aria-hidden="true"
              className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--bm-surface-subtle)]"
            >
              <div
                className="rounded-full"
                style={{ width: `${receiptMix.cashPct}%`, backgroundColor: 'var(--bm-chart-profit)' }}
              />
              <div
                className="rounded-full"
                style={{ width: `${receiptMix.bankPct}%`, backgroundColor: 'var(--bm-chart-bank)' }}
              />
              <div
                className="rounded-full"
                style={{ width: `${receiptMix.creditPct}%`, backgroundColor: 'var(--bm-chart-credit)' }}
              />
            </div>
          </div>
        )}

        {!hasBranches ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title={isArabic ? 'لا توجد فروع للعرض' : 'No branches to display'}
          />
        ) : (
          <div className={receiptMix.hasData ? 'h-[244px] w-full' : 'h-[290px] w-full'} dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={paymentChannelChartData}
                margin={{ top: 12, right: 10, left: 4, bottom: 6 }}
              >
                <CartesianGrid
                  vertical={false}
                  strokeDasharray="3 3"
                  stroke="var(--bm-border-subtle)"
                />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: 'var(--bm-fg-muted)' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactAxis}
                  tick={{ fontSize: 11, fill: 'var(--bm-fg-subtle)' }}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: 'var(--bm-surface-subtle)', opacity: 0.7 }}
                  formatter={(val: unknown) =>
                    `${Number(val ?? 0).toLocaleString(numLocale, { minimumFractionDigits: 2 })} SDG`
                  }
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, paddingTop: '12px', color: 'var(--bm-fg-muted)' }}
                />
                <Bar
                  dataKey="cash"
                  name={isArabic ? 'نقدي صافي' : 'Net Cash'}
                  fill="var(--bm-chart-profit)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={30}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="bank"
                  name={isArabic ? 'تحويل بنكي (بنكك)' : 'Bank Transfer'}
                  fill="var(--bm-chart-bank)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={30}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="credit"
                  name={isArabic ? 'مبيعات آجل' : 'Credit Sales'}
                  fill="var(--bm-chart-credit)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={30}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
