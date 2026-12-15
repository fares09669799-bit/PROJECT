import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Clock,
  CloudOff,
  CreditCard,
  Delete,
  Landmark,
  Printer,
  ShoppingBag,
  Split,
  Unlock,
  Wallet,
} from 'lucide-react';
import { BranchSelector } from '../../components/erp/BranchSelector';
import { ThermalReceiptModal } from '../../components/erp/ThermalReceiptModal';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import {
  computeExpectedCashFromLedger,
  computePosPaymentBreakdown,
  round2,
} from '../../domain/erpMath';
import { getPaymentMethodLabelAr, getPaymentMethodLabelEn } from '../../domain/posReceipt';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { useAuth } from '../../services/auth/useAuth';
import {
  createPosSale,
  fetchPosContext,
  listCashSessions,
  listCashTransactions,
  listInventorySnapshot,
  listSales,
  openCashSession,
  requestSaleVoid,
  shouldUseSandbox,
} from '../../services/erp/erpService';
import {
  createSaleOffline,
  mergeSalesWithLocal,
  mergeSessionsWithLocal,
  openShiftOffline,
} from '../../services/offline/offlineOperations';
import { loadProvisionedOfflineContext } from '../../services/offline/offlinePin';
import { outboxService, subscribeOutboxChanges } from '../../services/offline/outbox';
import type { BranchRow, BranchSettingsRow, DeviceRow, ProductPriceRow, ProductRow } from '../../types/auth';
import type { AppLocale } from '../../types/common';
import type {
  CashSessionRow,
  CashTransactionRow,
  PosPaymentMethod,
  PosReceiptPayload,
  ProductInventoryBalanceRow,
  SaleWithItems,
  ThermalPaperWidth,
} from '../../types/erp';
import { formatSdg } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface PosTerminalViewProps {
  locale: AppLocale;
}

const QUICK_QUANTITIES = [5, 10, 20, 30, 50, 100] as const;

export function PosTerminalView({ locale }: PosTerminalViewProps) {
  const isArabic = locale === 'ar';
  const networkStatus = useNetworkStatus();
  const { status, access, offlineEnvelope } = useAuth();
  const isOfflineUnlocked = status === 'offline_unlocked';
  const isOfflineMode = isOfflineUnlocked || !networkStatus.isEffectiveOnline;

  const organizationId = isOfflineUnlocked
    ? (offlineEnvelope?.organization_id ?? '')
    : (access?.activeOrganization?.id ?? '');
  const organizationName = isOfflineUnlocked
    ? (offlineEnvelope?.organization_name ?? 'BakeManager')
    : (access?.activeOrganization?.name ?? 'BakeManager');
  const cashierName = isOfflineUnlocked
    ? (offlineEnvelope?.full_name ?? '')
    : (access?.profile.full_name ?? '');
  const userId = isOfflineUnlocked
    ? (offlineEnvelope?.user_id ?? '')
    : (access?.userId ?? '');

  const branches = useMemo<BranchRow[]>(() => {
    if (access?.accessibleBranches && access.accessibleBranches.length > 0) {
      return access.accessibleBranches;
    }
    if (offlineEnvelope?.branch_id) {
      return [
        {
          id: offlineEnvelope.branch_id,
          organization_id: offlineEnvelope.organization_id,
          bakery_id: '',
          code: 'BR',
          name: offlineEnvelope.branch_name ?? 'الفرع المحلي',
          address: null,
          manager_name: null,
          phone: null,
          status: 'active',
          working_hours: {},
          created_at: offlineEnvelope.provisioned_at,
          updated_at: offlineEnvelope.provisioned_at,
        },
      ];
    }
    return [];
  }, [access?.accessibleBranches, offlineEnvelope]);

  const bakeries = useMemo(() => access?.accessibleBakeries ?? [], [access?.accessibleBakeries]);

  const [selectedBranchId, setSelectedBranchId] = useState(branches[0]?.id ?? '');
  const activeBranchId = branches.some((b) => b.id === selectedBranchId)
    ? selectedBranchId
    : (branches[0]?.id ?? '');
  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? null;
  const activeBakery = bakeries.find((b) => b.id === activeBranch?.bakery_id) ?? null;

  const [branchSettings, setBranchSettings] = useState<BranchSettingsRow | null>(null);
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [activePrice, setActivePrice] = useState<ProductPriceRow | null>(null);
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [sessions, setSessions] = useState<CashSessionRow[]>([]);
  const [transactions, setTransactions] = useState<CashTransactionRow[]>([]);
  const [sales, setSales] = useState<SaleWithItems[]>([]);
  const [breadBalance, setBreadBalance] = useState<ProductInventoryBalanceRow | null>(null);
  const [receiptFooterText, setReceiptFooterText] = useState<string | null>(null);

  const [quantityStr, setQuantityStr] = useState('10');
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>('cash');
  const [cashReceivedStr, setCashReceivedStr] = useState('');
  const [bankTransferStr, setBankTransferStr] = useState('');
  const [quickOpenFloat, setQuickOpenFloat] = useState('10000');

  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [receiptModal, setReceiptModal] = useState<PosReceiptPayload | null>(null);

  const refreshData = useCallback(async () => {
    if (!organizationId || !activeBranchId) return;
    setLoading(true);
    try {
      const [localSessions, localSales] = await Promise.all([
        outboxService.listLocalSessions(activeBranchId),
        outboxService.listLocalSales(activeBranchId),
      ]);
      if (!isOfflineMode) {
        const [ctx, sess, txs, sls, inv] = await Promise.all([
          fetchPosContext(organizationId, activeBranchId),
          listCashSessions(organizationId, activeBranchId),
          listCashTransactions(organizationId, activeBranchId),
          listSales(organizationId, activeBranchId),
          listInventorySnapshot(organizationId, activeBranchId),
        ]);
        setBranchSettings(ctx.branchSettings);
        const primaryProduct = ctx.products[0] ?? null;
        setProduct(primaryProduct);
        const branchSpecific = ctx.prices.find(
          (p) => p.product_id === primaryProduct?.id && p.branch_id === activeBranchId,
        );
        const orgDefault = ctx.prices.find(
          (p) => p.product_id === primaryProduct?.id && !p.branch_id,
        );
        const resolvedPrice = branchSpecific ?? orgDefault ?? ctx.prices[0] ?? null;
        setActivePrice(resolvedPrice);
        setDevices(ctx.devices);
        setSessions(mergeSessionsWithLocal(sess, localSessions));
        setTransactions(txs);
        setSales(mergeSalesWithLocal(sls, localSales));
        setBreadBalance(inv.breadBalances[0] ?? null);
        setReceiptFooterText(ctx.receiptFooterText);

        // Cache active shifts & recent sales so sudden offline transitions preserve the open shift
        void outboxService.cacheServerSessionsSnapshot(sess);
        void outboxService.cacheServerSalesSnapshot(sls);

        // Cache active POS context to IndexedDB reference_cache for instant offline continuity
        const cacheDeviceId =
          ctx.devices[0]?.id ??
          offlineEnvelope?.device_id ??
          (shouldUseSandbox() ? '01950000-0000-7000-8000-000000000301' : '');
        if (primaryProduct && resolvedPrice && activeBranch && cacheDeviceId) {
          void outboxService.savePosCacheSnapshot({
            organization_id: organizationId,
            bakery_id: activeBranch.bakery_id,
            branch_id: activeBranch.id,
            branch_name: activeBranch.name,
            branch_code: activeBranch.code,
            bakery_name: activeBakery?.name ?? organizationName,
            device_id: cacheDeviceId,
            device_code: ctx.devices[0]?.device_code ?? offlineEnvelope?.device_code ?? 'POS-01',
            product_id: primaryProduct.id,
            product_name: primaryProduct.name,
            product_price_id: resolvedPrice.id,
            unit_price_sdg: Number(resolvedPrice.unit_price),
            price_effective_from: resolvedPrice.effective_from,
            price_offline_grace_hours: 24,
            device_clock_skew_max_minutes: 15,
            cash_variance_alert_threshold_sdg: 500,
            cached_at: new Date().toISOString(),
          });
        }
      } else {
        // Offline-first fallback: load cached snapshot + provisioned bootstrap + local shadow stores
        const [cachedPos, provisioned] = await Promise.all([
          outboxService.loadPosCacheSnapshot(activeBranchId),
          loadProvisionedOfflineContext(),
        ]);

        const matchedBootstrapPrice =
          provisioned.bootstrap?.active_prices.find(
            (p) =>
              p.product_id === (cachedPos?.product_id ?? p.product_id) &&
              (p.branch_id === activeBranchId || p.branch_id === null),
          ) ?? provisioned.bootstrap?.active_prices[0];

        if (cachedPos) {
          setProduct({
            id: cachedPos.product_id,
            organization_id: cachedPos.organization_id,
            code: 'BALADI-BREAD',
            name: cachedPos.product_name,
            unit_name: 'loaf',
            is_active: true,
            created_at: cachedPos.cached_at,
          });
          setActivePrice({
            id: cachedPos.product_price_id ?? matchedBootstrapPrice?.id ?? '',
            organization_id: cachedPos.organization_id,
            product_id: cachedPos.product_id,
            branch_id: cachedPos.branch_id,
            unit_price: cachedPos.unit_price_sdg,
            version: matchedBootstrapPrice?.version ?? 1,
            effective_from: cachedPos.price_effective_from,
            effective_to: null,
            approval_status: 'approved',
            is_active: true,
            approved_by: null,
            created_at: cachedPos.cached_at,
          });
          setDevices([
            {
              id: cachedPos.device_id,
              organization_id: cachedPos.organization_id,
              branch_id: cachedPos.branch_id,
              device_code: cachedPos.device_code,
              device_fingerprint: 'cached-offline-device',
              device_name: cachedPos.device_code,
              platform: 'desktop',
              registered_by: userId || 'offline-user',
              last_seen_at: cachedPos.cached_at,
              last_sync_at: cachedPos.cached_at,
              is_active: true,
              created_at: cachedPos.cached_at,
            },
          ]);
        } else if (provisioned.bootstrap && matchedBootstrapPrice) {
          const bp = provisioned.bootstrap;
          const p0 = matchedBootstrapPrice;
          setProduct({
            id: p0.product_id,
            organization_id: organizationId,
            code: 'BALADI-BREAD',
            name: 'عيش بلدي',
            unit_name: 'loaf',
            is_active: true,
            created_at: bp.cached_at,
          });
          setActivePrice({
            id: p0.id,
            organization_id: organizationId,
            product_id: p0.product_id,
            branch_id: p0.branch_id,
            unit_price: p0.unit_price,
            version: p0.version,
            effective_from: p0.effective_from,
            effective_to: null,
            approval_status: 'approved',
            is_active: true,
            approved_by: null,
            created_at: bp.cached_at,
          });
        }

        // Preserve any already-fetched server sessions/sales while merging local updates
        setSessions((prev) => mergeSessionsWithLocal(prev, localSessions));
        setSales((prev) => mergeSalesWithLocal(prev, localSales));
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تحميل بيانات نقطة البيع.' : 'Failed to load POS.',
      });
    } finally {
      setLoading(false);
    }
  }, [
    organizationId,
    activeBranchId,
    isOfflineMode,
    activeBranch,
    activeBakery,
    organizationName,
    offlineEnvelope,
    userId,
    isArabic,
  ]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void refreshData();
    });
    const unsub = subscribeOutboxChanges(() => {
      if (active) void refreshData();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [refreshData]);

  const openSession = useMemo(
    () => sessions.find((s) => s.status === 'open') ?? null,
    [sessions],
  );

  const expectedDrawerCash = useMemo(() => {
    if (!openSession) return 0;
    const sessionTxs = transactions.filter((t) => t.cash_session_id === openSession.id);
    if (sessionTxs.length === 0) {
      return Number(openSession.expected_cash ?? openSession.opening_cash ?? 0);
    }
    return computeExpectedCashFromLedger(
      sessionTxs.map((t) => ({ direction: t.direction, amount: Number(t.amount) })),
    );
  }, [openSession, transactions]);

  const unitPrice = Number(activePrice?.unit_price ?? 0);
  const quantity = Math.max(0, Math.floor(Number(quantityStr) || 0));
  const totalAmount = round2(quantity * unitPrice);

  const allowBankTransfer = branchSettings?.allow_bank_transfer_pos ?? true;
  const allowCreditSales = branchSettings?.allow_credit_sales ?? false;

  const effectiveCashInput =
    paymentMethod === 'cash'
      ? cashReceivedStr === ''
        ? totalAmount
        : Number(cashReceivedStr) || 0
      : paymentMethod === 'mixed'
        ? Number(cashReceivedStr) || 0
        : 0;

  const effectiveBankInput =
    paymentMethod === 'bank_transfer'
      ? totalAmount
      : paymentMethod === 'mixed'
        ? Number(bankTransferStr) || 0
        : 0;

  const paymentCalc = useMemo(
    () =>
      computePosPaymentBreakdown({
        quantity: quantity > 0 ? quantity : 1,
        unitPriceSdg: unitPrice > 0 ? unitPrice : 0,
        paymentMethod,
        cashReceivedSdg: effectiveCashInput,
        bankTransferSdg: effectiveBankInput,
        allowBankTransfer,
        allowCreditSales,
      }),
    [
      quantity,
      unitPrice,
      paymentMethod,
      effectiveCashInput,
      effectiveBankInput,
      allowBankTransfer,
      allowCreditSales,
    ],
  );

  const buildReceiptForSale = (sale: SaleWithItems): PosReceiptPayload => {
    const sessionObj = sessions.find((s) => s.id === sale.cash_session_id);
    const deviceObj = devices.find((d) => d.id === sale.device_id) ?? devices[0];
    const firstItem = sale.items[0];
    return {
      organizationName,
      bakeryName: activeBakery?.name ?? organizationName,
      branchName: activeBranch?.name ?? '—',
      branchCode: activeBranch?.code ?? 'BR',
      deviceCode: deviceObj?.device_code ?? 'POS-WEB',
      saleNumber: sale.sale_number,
      sessionNumber: sessionObj?.session_number ?? '—',
      cashierName: cashierName || '—',
      localCreatedAt: sale.local_created_at,
      productNameAr: product?.name ?? 'العيش البلدي',
      quantity: firstItem?.quantity ?? 0,
      unitPriceSdg: Number(firstItem?.unit_price ?? unitPrice),
      totalAmountSdg: Number(sale.total_amount),
      paymentMethod: sale.payment_method as PosPaymentMethod,
      cashReceivedSdg: Number(sale.cash_received_amount),
      bankTransferSdg: Number(sale.bank_transfer_amount),
      changeAmountSdg: Number(sale.change_amount),
      remainingAmountSdg: Number(sale.remaining_amount),
      syncStatus: sale.sync_status,
      paperWidth: (branchSettings?.thermal_paper_width === '58mm'
        ? '58mm'
        : '80mm') as ThermalPaperWidth,
      footerText: receiptFooterText || 'شكراً لتعاملكم معنا',
    };
  };

  const handleQuickOpenShift = async () => {
    if (!activeBranch) return;
    setFeedback(null);
    setBusy(true);
    try {
      const deviceId =
        devices[0]?.id ??
        offlineEnvelope?.device_id ??
        (shouldUseSandbox() ? '01950000-0000-7000-8000-000000000301' : null);

      if (isOfflineMode) {
        if (!deviceId) {
          throw new Error(
            isArabic
              ? 'يلزم تسجيل/تهيئة جهاز POS أولاً من شاشة تهيئة الأجهزة قبل فتح وردية دون إنترنت.'
              : 'Device provisioning is required before opening an offline shift.',
          );
        }
        const localShift = await openShiftOffline({
          organizationId,
          bakeryId: activeBranch.bakery_id,
          branchId: activeBranch.id,
          branchCode: activeBranch.code,
          userId,
          deviceId,
          openingCash: Number(quickOpenFloat) || 0,
        });
        setFeedback({
          tone: 'success',
          text: isArabic
            ? `تم فتح الوردية ${localShift.session_number} محلياً (بانتظار المزامنة).`
            : `Shift ${localShift.session_number} opened locally (pending sync).`,
        });
      } else {
        await openCashSession({
          organizationId,
          branchId: activeBranch.id,
          branchCode: activeBranch.code,
          deviceId: devices[0]?.id ?? null,
          openingCash: Number(quickOpenFloat) || 0,
        });
        setFeedback({
          tone: 'success',
          text: isArabic ? 'تم فتح الوردية بنجاح. نقطة البيع جاهزة الآن.' : 'Shift opened. POS is ready.',
        });
      }
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر فتح الوردية.' : 'Failed to open shift.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteSale = async (openPrintAfter: boolean) => {
    setFeedback(null);
    if (!activeBranch || !openSession || !product || !activePrice) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'يلزم وجود وردية مفتوحة وسعر معتمد للعيش البلدي لإتمام البيع.'
          : 'An open shift and approved price are required to complete a sale.',
      });
      return;
    }
    if (quantity <= 0) {
      setFeedback({
        tone: 'error',
        text: isArabic ? 'أدخل عدد أرغفة صحيح أكبر من صفر.' : 'Enter a valid loaf quantity.',
      });
      return;
    }
    if (!paymentCalc.isValid) {
      setFeedback({
        tone: 'error',
        text: paymentCalc.errorAr ?? (isArabic ? 'بيانات الدفع غير متزنة.' : 'Invalid payment split.'),
      });
      return;
    }

    setBusy(true);
    try {
      const deviceId =
        devices[0]?.id ??
        offlineEnvelope?.device_id ??
        (shouldUseSandbox() ? '01950000-0000-7000-8000-000000000301' : null);
      const deviceCode = devices[0]?.device_code ?? offlineEnvelope?.device_code ?? 'POS-01';

      if (isOfflineMode) {
        if (!deviceId) {
          throw new Error(
            isArabic
              ? 'يلزم تهيئة الجهاز وحفظ نسخة الأسعار من الإنترنت أولاً قبل البيع دون إنترنت.'
              : 'Provision this device online first before selling offline.',
          );
        }
        if (!activePrice.id) {
          throw new Error(
            isArabic
              ? 'معرّف قائمة السعر المعتمدة غير مخزن محلياً — يرجى تحديث البيانات مرة واحدة أثناء الاتصال.'
              : 'Approved product price ID is missing from offline cache; sync online once first.',
          );
        }
      }

      const created = isOfflineMode
        ? await createSaleOffline({
            organizationId,
            bakeryId: activeBranch.bakery_id,
            branchId: activeBranch.id,
            branchCode: activeBranch.code,
            userId,
            deviceId: deviceId!,
            deviceCode,
            cashSessionId: openSession.id,
            productId: product.id,
            productPriceId: activePrice.id,
            quantity,
            unitPrice,
            paymentMethod,
            cashReceivedAmount: effectiveCashInput,
            bankTransferAmount: effectiveBankInput,
            allowBankTransfer,
            allowCreditSales,
          })
        : await createPosSale({
            organizationId,
            branchId: activeBranch.id,
            branchCode: activeBranch.code,
            cashSessionId: openSession.id,
            productId: product.id,
            productPriceId: activePrice.id,
            quantity,
            unitPrice,
            paymentMethod,
            cashReceivedAmount: effectiveCashInput,
            bankTransferAmount: effectiveBankInput,
            allowBankTransfer,
            allowCreditSales,
            deviceId: devices[0]?.id ?? null,
            deviceCode,
          });

      setQuantityStr('10');
      setPaymentMethod('cash');
      setCashReceivedStr('');
      setBankTransferStr('');
      setFeedback({
        tone: 'success',
        text: isOfflineMode
          ? isArabic
            ? `تم حفظ الفاتورة ${created.sale_number} محلياً في طابور المزامنة (${quantity} رغيفة · ${formatSdg(created.total_amount)}).`
            : `Sale ${created.sale_number} saved locally to sync queue (${quantity} loaves · ${formatSdg(created.total_amount)}).`
          : isArabic
            ? `تم تسجيل الفاتورة ${created.sale_number} بنجاح (${quantity} رغيفة · ${formatSdg(created.total_amount)}).`
            : `Sale ${created.sale_number} recorded (${quantity} loaves · ${formatSdg(created.total_amount)}).`,
      });
      await refreshData();
      if (openPrintAfter) {
        setReceiptModal(buildReceiptForSale(created));
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر إتمام عملية البيع.' : 'Sale failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestVoid = async (sale: SaleWithItems) => {
    setFeedback(null);
    setBusy(true);
    try {
      await requestSaleVoid(
        sale.id,
        isArabic ? 'طلب إلغاء فاتورة من شاشة نقطة البيع' : 'POS void request',
      );
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تم إرسال طلب إلغاء الفاتورة ${sale.sale_number} للموافقة الإدارية في تبويب الصندوق.`
          : `Void request for ${sale.sale_number} submitted for manager approval.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر إرسال طلب الإلغاء.' : 'Void request failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const pressDigit = (digit: string) => {
    setQuantityStr((prev) => {
      const next = prev === '0' ? digit : `${prev}${digit}`;
      return next.length > 5 ? prev : next;
    });
  };

  const backspaceDigit = () => {
    setQuantityStr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
  };

  const paymentOptions: Array<{
    value: PosPaymentMethod;
    ar: string;
    en: string;
    icon: typeof Wallet;
    disabled?: boolean;
  }> = [
    { value: 'cash', ar: 'نقدي', en: 'Cash', icon: Wallet },
    {
      value: 'bank_transfer',
      ar: 'بنكك',
      en: 'Bank',
      icon: Landmark,
      disabled: !allowBankTransfer,
    },
    {
      value: 'mixed',
      ar: 'مختلط',
      en: 'Mixed',
      icon: Split,
      disabled: !allowBankTransfer,
    },
    {
      value: 'credit',
      ar: 'آجل',
      en: 'Credit',
      icon: CreditCard,
      disabled: !allowCreditSales,
    },
  ];

  return (
    <div className="space-y-6">
      <BranchSelector
        locale={locale}
        branches={branches}
        selectedBranchId={activeBranchId}
        onSelectBranch={setSelectedBranchId}
        rightSlot={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
            <span className="text-stone-600">
              {isArabic ? 'سعر الرغيفة:' : 'Loaf Price:'}{' '}
              <strong className="text-stone-900">{formatSdg(unitPrice)}</strong>
            </span>
            <span className="text-stone-300" aria-hidden="true">
              |
            </span>
            <span className="text-stone-600">
              {isArabic ? 'المتاح:' : 'Bread Stock:'}{' '}
              <strong
                className={
                  Number(breadBalance?.current_qty ?? 0) < 0 ? 'text-rose-700' : 'text-stone-900'
                }
              >
                {breadBalance?.current_qty ?? 0} {isArabic ? 'رغيفة' : 'loaves'}
              </strong>
            </span>
            <span className="text-stone-300" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1 text-stone-600">
              <Clock className="h-3.5 w-3.5 text-amber-800" />
              {openSession ? (
                <>
                  {isArabic ? 'صندوق الوردية:' : 'Drawer:'}{' '}
                  <strong className="text-amber-900">{formatSdg(expectedDrawerCash)}</strong>
                </>
              ) : (
                <strong className="text-rose-700">
                  {isArabic ? 'الوردية مغلقة' : 'Shift Closed'}
                </strong>
              )}
            </span>
          </div>
        }
      />

      {isOfflineMode && (
        <AlertBanner tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-semibold">
              <CloudOff aria-hidden="true" className="h-4 w-4 shrink-0" />
              {isArabic
                ? 'البيع يعمل محلياً دون إنترنت — تُحفظ الفواتير في IndexedDB وتُرفع تلقائياً فور عودة الاتصال.'
                : 'Offline POS active — sales are saved locally in IndexedDB and sync automatically when online.'}
            </span>
          </div>
        </AlertBanner>
      )}

      {!loading && !openSession && (
        <Card className="border-amber-300 bg-amber-50/70">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-stone-900">
                {isArabic ? 'افتح وردية صندوق للبدء في البيع' : 'Open a Cash Shift to Start Selling'}
              </p>
              <p className="mt-1 text-xs text-stone-600">
                {isArabic
                  ? 'كل فاتورة بيع تُربط ذرياً بوردية الصندوق المفتوحة للفرع.'
                  : 'Every POS sale is atomically linked to the active branch cash shift.'}
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <FieldWrapper label={isArabic ? 'عهدة الافتتاح (SDG)' : 'Opening Float (SDG)'}>
                <TextInput
                  type="number"
                  step="0.01"
                  min="0"
                  value={quickOpenFloat}
                  onChange={(e) => setQuickOpenFloat(e.target.value)}
                  className="w-36"
                />
              </FieldWrapper>
              <Button type="button" disabled={busy} onClick={() => void handleQuickOpenShift()}>
                <Unlock className="h-4 w-4" />
                {isArabic ? 'فتح الوردية الآن' : 'Open Shift'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left/Start: Product & Rapid Quantity Keypad */}
        <Card className="flex flex-col justify-between lg:col-span-7">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                  <ShoppingBag className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    {product?.name ?? (isArabic ? 'العيش البلدي' : 'Baladi Bread')}
                  </h2>
                  <p className="text-xs text-stone-500">
                    {isArabic
                      ? 'وحدة البيع المعتمدة: بالرغيفة الواحدة (loaf)'
                      : 'Authorized sale unit: single loaf'}
                  </p>
                </div>
              </div>
              <div className="text-end tabular-nums">
                <p className="text-xs text-stone-500">{isArabic ? 'السعر المعتمد' : 'Unit Price'}</p>
                <p className="text-lg font-bold text-amber-900">{formatSdg(unitPrice)}</p>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="pos-qty-input"
                  className="text-xs font-semibold text-stone-600"
                >
                  {isArabic ? 'عدد الأرغفة' : 'Loaf Quantity'}
                </label>
                <span className="text-xs text-stone-500">
                  {isArabic ? 'اختر كمية سريعة أو استخدم لوحة الأرقام' : 'Tap quick preset or keypad'}
                </span>
              </div>
              <input
                id="pos-qty-input"
                type="number"
                min="1"
                step="1"
                value={quantityStr}
                onChange={(e) => setQuantityStr(e.target.value.replace(/[^\d]/g, ''))}
                className="w-full rounded-xl border border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-4 py-3 text-center text-3xl font-bold text-[var(--bm-fg)] tabular-nums focus-visible:border-[var(--bm-accent)] focus-visible:bg-[var(--bm-surface)] focus-visible:outline-2 focus-visible:outline-[var(--bm-ring)]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {QUICK_QUANTITIES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQuantityStr(String(preset))}
                  className={`min-h-11 rounded-xl border text-sm font-bold tabular-nums transition-colors ${
                    quantity === preset
                      ? 'border-amber-800 bg-amber-800 text-white'
                      : 'border-stone-200 bg-white text-stone-800 hover:bg-stone-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => pressDigit(digit)}
                  className="min-h-12 rounded-xl border border-stone-200 bg-stone-50 text-lg font-bold text-stone-900 tabular-nums transition-colors hover:bg-stone-100 active:bg-stone-200"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setQuantityStr('0')}
                className="min-h-12 rounded-xl border border-stone-200 bg-stone-100 text-xs font-bold text-stone-700 hover:bg-stone-200"
              >
                {isArabic ? 'مسح' : 'Clear'}
              </button>
              <button
                type="button"
                onClick={() => pressDigit('0')}
                className="min-h-12 rounded-xl border border-stone-200 bg-stone-50 text-lg font-bold text-stone-900 tabular-nums hover:bg-stone-100"
              >
                0
              </button>
              <button
                type="button"
                onClick={backspaceDigit}
                aria-label={isArabic ? 'حذف رقم' : 'Backspace'}
                className="flex min-h-12 items-center justify-center rounded-xl border border-stone-200 bg-stone-100 text-stone-700 hover:bg-stone-200"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>
          </div>
        </Card>

        {/* Right/End: Checkout & Payment Split */}
        <Card className="flex flex-col justify-between lg:col-span-5">
          <div className="space-y-5">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 tabular-nums">
              <div className="flex items-center justify-between text-xs text-stone-600">
                <span>
                  {quantity} {isArabic ? 'رغيفة' : 'loaves'} × {formatSdg(unitPrice)}
                </span>
                <span>SDG</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-sm font-semibold text-stone-700">
                  {isArabic ? 'الإجمالي المستحق' : 'Total Due'}
                </span>
                <span className="text-2xl font-bold text-stone-950">{formatSdg(totalAmount)}</span>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-stone-600">
                {isArabic ? 'طريقة الدفع' : 'Payment Method'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {paymentOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => {
                        setPaymentMethod(opt.value);
                        if (opt.value === 'mixed') {
                          const half = round2(totalAmount / 2);
                          setCashReceivedStr(String(half));
                          setBankTransferStr(String(round2(totalAmount - half)));
                        } else {
                          setCashReceivedStr('');
                          setBankTransferStr('');
                        }
                      }}
                      className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        active
                          ? 'border-amber-800 bg-amber-800 text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{isArabic ? opt.ar : opt.en}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {paymentMethod === 'cash' && (
              <div className="space-y-2">
                <FieldWrapper label={isArabic ? 'المبلغ المستلم نقداً (SDG)' : 'Cash Received (SDG)'}>
                  <TextInput
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashReceivedStr}
                    onChange={(e) => setCashReceivedStr(e.target.value)}
                    placeholder={String(totalAmount)}
                  />
                </FieldWrapper>
                <div className="flex flex-wrap gap-1.5">
                  {[totalAmount, Math.ceil(totalAmount / 1000) * 1000, Math.ceil(totalAmount / 5000) * 5000]
                    .filter((v, idx, arr) => v > 0 && arr.indexOf(v) === idx)
                    .map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashReceivedStr(String(amt))}
                        className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 tabular-nums hover:bg-stone-100"
                      >
                        {formatSdg(amt)}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {paymentMethod === 'mixed' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldWrapper label={isArabic ? 'الجزء النقدي (SDG)' : 'Cash Portion (SDG)'}>
                  <TextInput
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashReceivedStr}
                    onChange={(e) => setCashReceivedStr(e.target.value)}
                    placeholder="0"
                  />
                </FieldWrapper>
                <FieldWrapper label={isArabic ? 'تحويل بنكك (SDG)' : 'Bank Transfer (SDG)'}>
                  <TextInput
                    type="number"
                    step="0.01"
                    min="0"
                    value={bankTransferStr}
                    onChange={(e) => setBankTransferStr(e.target.value)}
                    placeholder="0"
                  />
                </FieldWrapper>
              </div>
            )}

            <div className="space-y-1.5 rounded-xl border border-stone-200 bg-white p-3.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-stone-500">
                  {isArabic ? 'صافي النقد الداخل للصندوق:' : 'Net Cash to Drawer:'}
                </span>
                <strong className="text-emerald-700">{formatSdg(paymentCalc.netCashIntoDrawerSdg)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">
                  {isArabic ? 'تحويل بنكي (بنكك - خارج الصندوق):' : 'Bank Transfer (Non-Cash):'}
                </span>
                <strong className="text-stone-900">{formatSdg(paymentCalc.bankTransferSdg)}</strong>
              </div>
              {paymentCalc.changeAmountSdg > 0 && (
                <div className="flex justify-between">
                  <span className="text-stone-500">{isArabic ? 'الباقي المرجع للعميل:' : 'Change Due:'}</span>
                  <strong className="text-amber-900">{formatSdg(paymentCalc.changeAmountSdg)}</strong>
                </div>
              )}
              {paymentCalc.remainingAmountSdg > 0 && (
                <div className="flex justify-between">
                  <span className="text-stone-500">{isArabic ? 'المتبقي آجل:' : 'Credit Remaining:'}</span>
                  <strong className="text-rose-700">{formatSdg(paymentCalc.remainingAmountSdg)}</strong>
                </div>
              )}
              {!paymentCalc.isValid && paymentCalc.errorAr && (
                <p className="pt-1 font-semibold text-rose-700">{paymentCalc.errorAr}</p>
              )}
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            <Button
              type="button"
              variant="primary"
              disabled={busy || !openSession || quantity <= 0 || !paymentCalc.isValid}
              onClick={() => void handleCompleteSale(true)}
              className="min-h-12 w-full text-sm"
            >
              <Printer className="h-4 w-4" />
              {busy
                ? isArabic
                  ? 'جاري تسجيل البيع...'
                  : 'Recording Sale...'
                : isArabic
                  ? 'تأكيد البيع وطباعة الإيصال'
                  : 'Complete Sale & Print Receipt'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || !openSession || quantity <= 0 || !paymentCalc.isValid}
              onClick={() => void handleCompleteSale(false)}
              className="min-h-10 w-full"
            >
              {isArabic ? 'تأكيد البيع بدون طباعة' : 'Complete Sale Only'}
            </Button>
          </div>
        </Card>
      </div>

      <Card title={isArabic ? 'آخر المبيعات المسجلة بالفرع' : 'Recent Branch Sales'}>
        {sales.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title={isArabic ? 'لا توجد فواتير بيع مسجلة بعد' : 'No Sales Recorded Yet'}
            description={
              isArabic
                ? 'استخدم لوحة الأرقام أعلاه لتسجيل أول فاتورة بيع للعيش البلدي.'
                : 'Use the keypad above to record your first Baladi bread sale.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-xs text-stone-500">
                  <th className="py-2.5 pe-3 text-start font-semibold">{isArabic ? 'رقم الفاتورة' : 'Sale #'}</th>
                  <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'الأرغفة' : 'Loaves'}</th>
                  <th className="py-2.5 pe-3 text-start font-semibold">{isArabic ? 'الدفع' : 'Payment'}</th>
                  <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'الإجمالي' : 'Total'}</th>
                  <th className="py-2.5 text-end font-semibold">{isArabic ? 'الإجراء' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 tabular-nums">
                {sales.slice(0, 15).map((sale) => (
                  <tr key={sale.id} className={sale.is_voided ? 'opacity-50' : ''}>
                    <td className="py-2.5 pe-3">
                      <p className="font-bold text-stone-900">
                        {sale.sale_number}{' '}
                        {sale.is_voided && (
                          <span className="text-xs font-semibold text-rose-700">
                            ({isArabic ? 'ملغاة' : 'Voided'})
                          </span>
                        )}
                        {sale.sync_status !== 'synced' && (
                          <Badge tone="warning" dot className="ms-1.5">
                            {isArabic ? 'محلي — بانتظار المزامنة' : 'Local — Pending Sync'}
                          </Badge>
                        )}
                      </p>
                      <p className="text-xs text-stone-500">
                        {formatKhartoumDateTime(sale.local_created_at, locale)}
                      </p>
                    </td>
                    <td className="py-2.5 pe-3 text-end font-semibold text-stone-900">
                      {sale.items[0]?.quantity ?? 0}
                    </td>
                    <td className="py-2.5 pe-3 text-xs text-stone-700">
                      {isArabic
                        ? getPaymentMethodLabelAr(sale.payment_method as PosPaymentMethod)
                        : getPaymentMethodLabelEn(sale.payment_method as PosPaymentMethod)}
                    </td>
                    <td className="py-2.5 pe-3 text-end font-bold text-stone-900">
                      {formatSdg(sale.total_amount)}
                    </td>
                    <td className="py-2.5 text-end">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          onClick={() => setReceiptModal(buildReceiptForSale(sale))}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {isArabic ? 'إيصال' : 'Receipt'}
                        </Button>
                        {!sale.is_voided && sale.sync_status === 'synced' && !isOfflineMode && (
                          <Button
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void handleRequestVoid(sale)}
                          >
                            <Ban className="h-3.5 w-3.5 text-rose-700" />
                            {isArabic ? 'إلغاء' : 'Void'}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {receiptModal && (
        <ThermalReceiptModal
          locale={locale}
          receipt={receiptModal}
          onClose={() => setReceiptModal(null)}
        />
      )}
    </div>
  );
}
