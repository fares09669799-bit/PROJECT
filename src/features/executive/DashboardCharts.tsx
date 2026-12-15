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
    return {
      cashPct: Math.round((totals.cash / sum) * 100),
      bankPct: Math.round((totals.bank / sum) * 100),
      creditPct: Math.max(0, 100 - Math.round((totals.cash / sum) * 100) - Math.round((totals.bank / sum) * 100)),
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
              ? 'مقارنة الأداء المالي المستقل للفروع (SDG)'
              : 'Branch Financial Comparison (SDG)'
            : isArabic
              ? 'مقارنة الإنتاج والمبيعات والدقيق والتالف'
              : 'Production, Loaves Sold, Flour & Waste Comparison'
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
            className="inline-flex rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={leftMode === 'financial'}
              onClick={() => setLeftMode('financial')}
              className={`min-h-8 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-[background-color,color] duration-150 ${
                leftMode === 'financial'
                  ? 'bg-[var(--bm-surface)] text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              {isArabic ? 'مالي (SDG)' : 'Financial'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftMode === 'operational'}
              onClick={() => setLeftMode('operational')}
              className={`min-h-8 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-[background-color,color] duration-150 ${
                leftMode === 'operational'
                  ? 'bg-[var(--bm-surface)] text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              {isArabic ? 'تشغيلي (إنتاج/دقيق)' : 'Operations'}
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
          <div className="h-[300px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              {leftMode === 'financial' ? (
                <BarChart
                  data={financialChartData}
                  margin={{ top: 12, right: 12, left: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--bm-border)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--bm-fg-muted)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--bm-fg-muted)' }} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(val: unknown) =>
                      `${Number(val ?? 0).toLocaleString(numLocale, { minimumFractionDigits: 2 })} SDG`
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: 'var(--bm-fg-muted)' }} />
                  <Bar
                    dataKey="sales"
                    name={isArabic ? 'المبيعات' : 'Sales'}
                    fill="var(--bm-chart-sales)"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="cogs"
                    name={isArabic ? 'COGS' : 'COGS'}
                    fill="var(--bm-chart-cogs)"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="expenses"
                    name={isArabic ? 'المصروفات' : 'OpEx'}
                    fill="var(--bm-chart-expenses)"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="netProfit"
                    name={isArabic ? 'صافي الربح' : 'Net Profit'}
                    fill="var(--bm-chart-profit)"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              ) : (
                <BarChart
                  data={operationalChartData}
                  margin={{ top: 12, right: 12, left: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--bm-border)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--bm-fg-muted)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--bm-fg-muted)' }} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(val: unknown) => Number(val ?? 0).toLocaleString(numLocale)}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: 'var(--bm-fg-muted)' }} />
                  <Bar
                    dataKey="produced"
                    name={isArabic ? 'إنتاج صالح (رغيفة)' : 'Sellable (loaves)'}
                    fill="var(--bm-chart-production)"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="sold"
                    name={isArabic ? 'مبيعات (رغيفة)' : 'Sold (loaves)'}
                    fill="var(--bm-chart-profit)"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="flourKg"
                    name={isArabic ? 'الدقيق (كجم)' : 'Flour (kg)'}
                    fill="var(--bm-chart-bank)"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="damaged"
                    name={isArabic ? 'التالف (رغيفة)' : 'Damaged (loaves)'}
                    fill="var(--bm-chart-waste)"
                    radius={[5, 5, 0, 0]}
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
            ? 'قنوات التحصيل لكل فرع (نقدي · بنكك · آجل)'
            : 'Payment Channels by Branch (Cash · Bank · Credit)'
        }
        subtitle={
          isArabic
            ? 'توزيع المقبوضات المؤكدة حسب وسيلة الدفع وفصل الصندوق النقدي عن بنكك'
            : 'Confirmed receipts split by payment channel with Cash/Bankak isolation'
        }
      >
        {receiptMix.hasData && (
          <div className="mb-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--bm-fg-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--bm-chart-profit)' }}
                />
                {isArabic ? 'نقدي صافي:' : 'Net Cash:'}{' '}
                <strong className="tabular-nums text-[var(--bm-fg)]">{receiptMix.cashPct}%</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--bm-chart-bank)' }}
                />
                {isArabic ? 'بنكك:' : 'Bankak:'}{' '}
                <strong className="tabular-nums text-[var(--bm-fg)]">{receiptMix.bankPct}%</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--bm-chart-credit)' }}
                />
                {isArabic ? 'آجل:' : 'Credit:'}{' '}
                <strong className="tabular-nums text-[var(--bm-fg)]">{receiptMix.creditPct}%</strong>
              </span>
            </div>
            <div
              aria-hidden="true"
              className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bm-surface-subtle)]"
            >
              <div
                style={{ width: `${receiptMix.cashPct}%`, backgroundColor: 'var(--bm-chart-profit)' }}
              />
              <div
                style={{ width: `${receiptMix.bankPct}%`, backgroundColor: 'var(--bm-chart-bank)' }}
              />
              <div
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
          <div className={receiptMix.hasData ? 'h-[256px] w-full' : 'h-[300px] w-full'} dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={paymentChannelChartData}
                margin={{ top: 12, right: 12, left: 8, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bm-border)" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--bm-fg-muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--bm-fg-muted)' }} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(val: unknown) =>
                    `${Number(val ?? 0).toLocaleString(numLocale, { minimumFractionDigits: 2 })} SDG`
                  }
                />
                <Legend wrapperStyle={{ fontSize: 12, color: 'var(--bm-fg-muted)' }} />
                <Bar
                  dataKey="cash"
                  name={isArabic ? 'نقدي صافي' : 'Net Cash'}
                  fill="var(--bm-chart-profit)"
                  radius={[5, 5, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="bank"
                  name={isArabic ? 'تحويل بنكي (بنكك)' : 'Bank Transfer'}
                  fill="var(--bm-chart-bank)"
                  radius={[5, 5, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="credit"
                  name={isArabic ? 'مبيعات آجل' : 'Credit Sales'}
                  fill="var(--bm-chart-credit)"
                  radius={[5, 5, 0, 0]}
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
