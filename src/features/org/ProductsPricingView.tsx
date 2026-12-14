import { useCallback, useEffect, useState, type FormEvent } from 'react';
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
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50/50 p-4">
            <div>
              <p className="text-base font-bold text-stone-900">{primaryProduct.name}</p>
              <p className="text-xs text-stone-600">
                <span className="font-mono">{primaryProduct.code}</span> · {isArabic ? 'وحدة البيع:' : 'Unit:'}{' '}
                <span className="font-mono">{primaryProduct.unit_name}</span>
              </p>
            </div>
            <Badge tone={primaryProduct.is_active ? 'success' : 'warning'}>
              {primaryProduct.is_active ? (isArabic ? 'نشط' : 'Active') : 'Inactive'}
            </Badge>
          </div>
        ) : (
          <p className="text-sm text-stone-500">...</p>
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
          <form onSubmit={(e) => void handlePublishPrice(e)} className="grid gap-3 sm:grid-cols-3">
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

      <Card title={isArabic ? 'سجل إصدارات الأسعار التاريخية' : 'Versioned Pricing History'}>
        {prices.length === 0 ? (
          <p className="text-sm text-stone-500">
            {isArabic
              ? 'لم يتم تحديد سعر للرغيفة بعد — يجب تحديد سعر قبل بدء البيع.'
              : 'No prices configured yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-amber-200 text-xs text-stone-500">
                <tr>
                  <th className="py-2 pe-4 text-start">{isArabic ? 'الإصدار' : 'Version'}</th>
                  <th className="py-2 pe-4 text-start">{isArabic ? 'النطاق' : 'Scope'}</th>
                  <th className="py-2 pe-4 text-start">{isArabic ? 'سعر الرغيفة' : 'Unit Price'}</th>
                  <th className="py-2 pe-4 text-start">{isArabic ? 'يسري من' : 'Effective From'}</th>
                  <th className="py-2 pe-4 text-start">{isArabic ? 'حتى' : 'Effective To'}</th>
                  <th className="py-2 text-start">{isArabic ? 'الحالة' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {prices.map((price) => (
                  <tr key={price.id}>
                    <td className="py-2.5 pe-4 font-mono">v{price.version}</td>
                    <td className="py-2.5 pe-4">{resolveScopeLabel(price.branch_id)}</td>
                    <td className="py-2.5 pe-4 font-bold text-stone-900">
                      {formatSdgCurrency(price.unit_price, locale)}
                    </td>
                    <td className="py-2.5 pe-4 text-xs text-stone-600">
                      {formatKhartoumDateTime(price.effective_from, locale)}
                    </td>
                    <td className="py-2.5 pe-4 text-xs text-stone-600">
                      {price.effective_to
                        ? formatKhartoumDateTime(price.effective_to, locale)
                        : isArabic
                          ? 'سارٍ حالياً'
                          : 'Current'}
                    </td>
                    <td className="py-2.5">
                      <Badge tone={price.effective_to === null ? 'success' : 'neutral'}>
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
