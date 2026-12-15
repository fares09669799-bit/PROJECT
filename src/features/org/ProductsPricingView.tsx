import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { useAuth } from '../../services/auth/useAuth';
import {
  fetchOrganizationBundle,
  listProductsAndPrices,
  upsertProductPrice,
} from '../../services/org/orgService';
import type { AppLocale } from '../../types/common';
import type { BranchRow, ProductPriceRow, ProductRow } from '../../types/org';
import { formatSdgCurrency } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface ProductsPricingViewProps {
  locale: AppLocale;
}

export function ProductsPricingView({ locale }: ProductsPricingViewProps) {
  const { access, hasPermission } = useAuth();
  const isArabic = locale === 'ar';
  const orgId = access?.activeOrganization?.id ?? '';
  const canManagePricing = hasPermission('pricing:manage');

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [prices, setPrices] = useState<ProductPriceRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [unitPrice, setUnitPrice] = useState('');
  const [scopeBranchId, setScopeBranchId] = useState<string>('org-default');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!orgId) return;
    try {
      const [prodData, orgData] = await Promise.all([
        listProductsAndPrices(orgId),
        fetchOrganizationBundle(orgId),
      ]);
      setProducts(prodData.products);
      setPrices(prodData.prices);
      setBranches(orgData.branches);
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل أسعار المنتج.',
      });
    }
  }, [orgId]);

  useEffect(() => {
    let active = true;
    if (!orgId) return () => { active = false; };
    void Promise.all([listProductsAndPrices(orgId), fetchOrganizationBundle(orgId)])
      .then(([prodData, orgData]) => {
        if (!active) return;
        setProducts(prodData.products);
        setPrices(prodData.prices);
        setBranches(orgData.branches);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback({
          tone: 'error',
          text: err instanceof Error ? err.message : 'تعذر تحميل أسعار المنتج.',
        });
      });
    return () => {
      active = false;
    };
  }, [orgId]);

  const primaryProduct = products[0];

  const handlePublishPrice = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !primaryProduct) return;
    const numericPrice = Number(unitPrice);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setFeedback({ tone: 'error', text: isArabic ? 'أدخل سعراً موجباً بالـ SDG.' : 'Enter valid price.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await upsertProductPrice({
        organization_id: orgId,
        product_id: primaryProduct.id,
        branch_id: scopeBranchId === 'org-default' ? null : scopeBranchId,
        unit_price: numericPrice,
      });
      setUnitPrice('');
      await loadData();
      setFeedback({
        tone: 'success',
        text: isArabic
          ? 'تم اعتماد إصدار السعر الجديد وإغلاق النطاق الزمني للإصدار السابق تلقائياً.'
          : 'New versioned price published.',
      });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const resolveScopeLabel = (branchId: string | null) => {
    if (!branchId) return isArabic ? 'سعر افتراضي لكل الفروع' : 'Organization Default';
    return branches.find((b) => b.id === branchId)?.name ?? branchId;
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      <Card
        title={isArabic ? 'المنتج الأساسي المعتمد' : 'Core Approved Product'}
        subtitle={
          isArabic
            ? 'وحدة البيع الوحيدة المعتمدة هي الرغيفة الواحدة (loaf) بعملة SDG دون ربطات.'
            : 'Sole approved sale unit is 1 loaf in SDG.'
        }
      >
        {primaryProduct ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-4">
            <div>
              <p className="font-display text-base font-semibold text-[var(--bm-fg)]">
                {primaryProduct.name}
              </p>
              <p className="mt-0.5 text-xs text-[var(--bm-fg-muted)]">
                <span className="font-mono">{primaryProduct.code}</span> ·{' '}
                {isArabic ? 'وحدة البيع:' : 'Unit:'}{' '}
                <span className="font-mono">{primaryProduct.unit_name}</span>
              </p>
            </div>
            <Badge tone={primaryProduct.is_active ? 'success' : 'warning'} dot>
              {primaryProduct.is_active ? (isArabic ? 'نشط' : 'Active') : 'Inactive'}
            </Badge>
          </div>
        ) : (
          <p className="text-xs text-[var(--bm-fg-muted)]">...</p>
        )}
      </Card>

      {canManagePricing && primaryProduct && (
        <Card
          title={isArabic ? 'اعتماد سعر جديد للرغيفة (Versioned Price)' : 'Publish New Unit Price'}
          subtitle={
            isArabic
              ? 'تحفظ الفواتير السابقة بالسعر التاريخي وقت البيع؛ ويخضع السعر لقيد منع تداخل الفترات الزمنية.'
              : 'Historical sales retain their price; EXCLUDE gist prevents overlapping effective ranges.'
          }
        >
          <form onSubmit={(e) => void handlePublishPrice(e)} className="grid gap-3.5 sm:grid-cols-3">
            <FieldWrapper label={isArabic ? 'نطاق السعر' : 'Price Scope'}>
              <SelectInput value={scopeBranchId} onChange={(e) => setScopeBranchId(e.target.value)}>
                <option value="org-default">
                  {isArabic ? 'السعر الافتراضي للمؤسسة' : 'Org Default'}
                </option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </SelectInput>
            </FieldWrapper>
            <FieldWrapper label={isArabic ? 'سعر الرغيفة الواحدة (SDG)' : 'Unit Price (SDG)'}>
              <TextInput
                type="number"
                required
                min={1}
                step="0.5"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="150.00"
                className="font-mono tabular-nums"
              />
            </FieldWrapper>
            <div className="flex items-end">
              <Button type="submit" disabled={busy} className="w-full">
                {busy
                  ? isArabic
                    ? 'جاري الاعتماد...'
                    : 'Publishing...'
                  : isArabic
                    ? 'اعتماد السعر الجديد'
                    : 'Publish Price'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card title={isArabic ? 'سجل إصدارات الأسعار التاريخية' : 'Versioned Pricing History'} noPadding>
        {prices.length === 0 ? (
          <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
            {isArabic
              ? 'لم يتم تحديد سعر للرغيفة بعد — يجب تحديد سعر قبل بدء البيع.'
              : 'No prices configured yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="bm-table text-xs">
              <thead>
                <tr>
                  <th className="text-start">{isArabic ? 'الإصدار' : 'Version'}</th>
                  <th className="text-start">{isArabic ? 'النطاق' : 'Scope'}</th>
                  <th className="text-end">{isArabic ? 'سعر الرغيفة' : 'Unit Price'}</th>
                  <th className="text-start">{isArabic ? 'يسري من' : 'Effective From'}</th>
                  <th className="text-start">{isArabic ? 'حتى' : 'Effective To'}</th>
                  <th className="text-start">{isArabic ? 'الحالة' : 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {prices.map((price) => (
                  <tr key={price.id}>
                    <td className="font-mono font-semibold text-[var(--bm-fg)]">v{price.version}</td>
                    <td className="font-medium text-[var(--bm-fg)]">
                      {resolveScopeLabel(price.branch_id)}
                    </td>
                    <td className="text-end font-mono font-bold text-[var(--bm-fg)] tabular-nums">
                      {formatSdgCurrency(price.unit_price, locale)}
                    </td>
                    <td className="text-[var(--bm-fg-muted)]">
                      {formatKhartoumDateTime(price.effective_from, locale)}
                    </td>
                    <td className="text-[var(--bm-fg-muted)]">
                      {price.effective_to
                        ? formatKhartoumDateTime(price.effective_to, locale)
                        : isArabic
                          ? 'سارٍ حالياً'
                          : 'Current'}
                    </td>
                    <td>
                      <Badge tone={price.effective_to === null ? 'success' : 'neutral'} dot>
                        {price.effective_to === null
                          ? isArabic
                            ? 'نشط الآن'
                            : 'Active'
                          : isArabic
                            ? 'تاريخي'
                            : 'Historical'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
