import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  FileUp,
  Plus,
  ReceiptText,
  Scale,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react';
import { BranchSelector } from '../../components/erp/BranchSelector';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { KpiCard } from '../../components/ui/KpiCard';
import { convertToBaseUnit, round2 } from '../../domain/erpMath';
import { useAuth } from '../../services/auth/useAuth';
import {
  approvePurchase,
  createDraftPurchase,
  createSupplier,
  listCashSessions,
  listPurchases,
  listRawMaterials,
  listSupplierPayments,
  listSuppliers,
  recordSupplierPayment,
  uploadPurchaseAttachment,
} from '../../services/erp/erpService';
import type { AppLocale } from '../../types/common';
import type {
  CashSessionRow,
  InputMaterialUnit,
  PaymentSource,
  PurchasePaymentMethod,
  PurchaseWithItems,
  RawMaterialBaseUnit,
  RawMaterialRow,
  SupplierPaymentRow,
  SupplierRow,
} from '../../types/erp';
import { formatSdg } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface SuppliersPurchasesViewProps {
  locale: AppLocale;
}

interface DraftLine {
  id: string;
  rawMaterialId: string;
  quantity: string;
  unit: InputMaterialUnit;
  actualWeightKg: string;
  unitPrice: string;
}

const INPUT_UNIT_OPTIONS: Array<{ value: InputMaterialUnit; ar: string; en: string }> = [
  { value: 'sack', ar: 'جوال (وزن فعلي)', en: 'Sack (actual kg)' },
  { value: 'kg', ar: 'كيلوجرام (kg)', en: 'Kilogram (kg)' },
  { value: 'g', ar: 'جرام (g)', en: 'Gram (g)' },
  { value: 'liter', ar: 'لتر (liter)', en: 'Liter (liter)' },
  { value: 'ml', ar: 'ملليلتر (ml)', en: 'Milliliter (ml)' },
  { value: 'piece', ar: 'قطعة (piece)', en: 'Piece (piece)' },
];

export function SuppliersPurchasesView({ locale }: SuppliersPurchasesViewProps) {
  const isArabic = locale === 'ar';
  const { access, hasPermission } = useAuth();
  const organizationId = access?.activeOrganization?.id ?? '';
  const userId = access?.profile.id ?? '';
  const branches = useMemo(() => access?.accessibleBranches ?? [], [access?.accessibleBranches]);

  const [selectedBranchId, setSelectedBranchId] = useState(branches[0]?.id ?? '');
  const activeBranchId = branches.some((b) => b.id === selectedBranchId)
    ? selectedBranchId
    : (branches[0]?.id ?? '');
  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? null;

  const [activeTab, setActiveTab] = useState<'purchases' | 'suppliers'>('purchases');
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [rawMaterials, setRawMaterials] = useState<RawMaterialRow[]>([]);
  const [purchases, setPurchases] = useState<PurchaseWithItems[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPaymentRow[]>([]);
  const [openSession, setOpenSession] = useState<CashSessionRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // New purchase draft state
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PurchasePaymentMethod>('credit');
  const [initialPaidAmount, setInitialPaidAmount] = useState('0');
  const [attachmentPaths, setAttachmentPaths] = useState<string[]>([]);
  const [lines, setLines] = useState<DraftLine[]>([]);

  // New supplier state
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');

  // Supplier payment state
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payPurchaseId, setPayPurchaseId] = useState('');
  const [paySource, setPaySource] = useState<PaymentSource>('branch_cash');
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const canCreatePurchase = hasPermission('purchase:create');
  const canApprovePurchase = hasPermission('purchase:approve');
  const canManageSuppliers = hasPermission('supplier:manage');

  const refreshData = useCallback(async () => {
    if (!organizationId || !activeBranchId) return;
    setLoading(true);
    try {
      const [sups, mats, purs, pays, sessions] = await Promise.all([
        listSuppliers(organizationId),
        listRawMaterials(organizationId),
        listPurchases(organizationId, activeBranchId),
        listSupplierPayments(organizationId, activeBranchId),
        listCashSessions(organizationId, activeBranchId),
      ]);
      setSuppliers(sups);
      setRawMaterials(mats);
      setPurchases(purs);
      setSupplierPayments(pays);
      setOpenSession(sessions.find((s) => s.status === 'open') ?? null);

      setSupplierId((prev) => prev || sups[0]?.id || '');
      setPaySupplierId((prev) => prev || sups[0]?.id || '');
      setLines((prev) => {
        const firstMat = mats[0];
        if (prev.length > 0 || !firstMat) return prev;
        return [
          {
            id: 'line-1',
            rawMaterialId: firstMat.id,
            quantity: '2',
            unit: firstMat.requires_actual_weight ? 'sack' : (firstMat.base_unit as InputMaterialUnit),
            actualWeightKg: firstMat.requires_actual_weight ? '98' : '',
            unitPrice: '52000',
          },
        ];
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تحميل بيانات المشتريات.' : 'Failed to load purchases.',
      });
    } finally {
      setLoading(false);
    }
  }, [organizationId, activeBranchId, isArabic]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void refreshData();
    });
    return () => {
      active = false;
    };
  }, [refreshData]);

  const rawMaterialMap = useMemo(
    () => new Map(rawMaterials.map((m) => [m.id, m])),
    [rawMaterials],
  );

  const supplierMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);

  const draftPreview = useMemo(() => {
    const rows = lines.map((line) => {
      const mat = rawMaterialMap.get(line.rawMaterialId);
      const qty = Number(line.quantity) || 0;
      const price = Number(line.unitPrice) || 0;
      const actualKg = line.unit === 'sack' ? Number(line.actualWeightKg) || 0 : null;
      const lineTotal = round2(qty * price);
      let baseQty: number | null = null;
      let errorMsg: string | null = null;
      if (mat && qty > 0) {
        try {
          baseQty = convertToBaseUnit(
            qty,
            line.unit,
            mat.base_unit as RawMaterialBaseUnit,
            actualKg,
          );
        } catch (err) {
          errorMsg = err instanceof Error ? err.message : 'خطأ في التحويل';
        }
      }
      const unitBaseCost = baseQty && baseQty > 0 ? round2(lineTotal / baseQty) : null;
      return { line, mat, lineTotal, baseQty, unitBaseCost, errorMsg };
    });
    const total = round2(rows.reduce((sum, row) => sum + row.lineTotal, 0));
    return { total, rows };
  }, [lines, rawMaterialMap]);

  const addDraftLine = () => {
    const firstMat = rawMaterials[0];
    if (!firstMat) return;
    setLines((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}-${prev.length}`,
        rawMaterialId: firstMat.id,
        quantity: '1',
        unit: firstMat.requires_actual_weight ? 'sack' : (firstMat.base_unit as InputMaterialUnit),
        actualWeightKg: firstMat.requires_actual_weight ? '50' : '',
        unitPrice: '1000',
      },
    ]);
  };

  const updateLine = (id: string, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        if (patch.rawMaterialId) {
          const mat = rawMaterialMap.get(patch.rawMaterialId);
          if (mat) {
            next.unit = mat.requires_actual_weight
              ? 'sack'
              : (mat.base_unit as InputMaterialUnit);
            next.actualWeightKg = mat.requires_actual_weight ? '50' : '';
          }
        }
        return next;
      }),
    );
  };

  const removeLine = (id: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleUploadAttachment = async (file: File | null) => {
    if (!file || !organizationId || !activeBranchId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const path = await uploadPurchaseAttachment({
        organizationId,
        branchId: activeBranchId,
        file,
      });
      setAttachmentPaths((prev) => [...prev, path]);
      setFeedback({
        tone: 'success',
        text: isArabic ? `تم رفع مرفق الفاتورة: ${file.name}` : `Uploaded attachment: ${file.name}`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'فشل رفع المرفق.' : 'Upload failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !supplierId) return;
    setFeedback(null);

    const invalidRow = draftPreview.rows.find((r) => r.errorMsg);
    if (invalidRow) {
      setFeedback({ tone: 'error', text: invalidRow.errorMsg! });
      return;
    }

    setBusy(true);
    try {
      const invoiceNo =
        invoiceNumber.trim() || `INV-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;
      await createDraftPurchase({
        organizationId,
        bakeryId: activeBranch.bakery_id,
        branchId: activeBranch.id,
        userId,
        supplierId,
        invoiceNumber: invoiceNo,
        paymentMethod,
        initialPaidAmount:
          paymentMethod === 'partial' ? Number(initialPaidAmount) || 0 : 0,
        attachmentPaths,
        rawMaterials,
        items: lines.map((l) => ({
          rawMaterialId: l.rawMaterialId,
          quantity: Number(l.quantity) || 0,
          unit: l.unit,
          actualWeightKg: l.unit === 'sack' ? Number(l.actualWeightKg) || null : null,
          unitPrice: Number(l.unitPrice) || 0,
        })),
      });
      setInvoiceNumber('');
      setInitialPaidAmount('0');
      setAttachmentPaths([]);
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تم إنشاء مسودة فاتورة الشراء (${invoiceNo}). يمكنك اعتمادها الآن لتحديث المخزون والمورد.`
          : `Created purchase draft (${invoiceNo}). Approve it to update inventory and supplier balance.`,
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر إنشاء الفاتورة.' : 'Failed to create purchase.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApprovePurchase = async (purchase: PurchaseWithItems) => {
    setFeedback(null);
    const needsCashSession = Number(purchase.initial_paid_amount) > 0;
    if (needsCashSession && !openSession) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'يلزم وجود وردية صندوق مفتوحة في الفرع لاعتماد فاتورة تحتوي على دفعة نقدية.'
          : 'An open cash shift is required to approve a purchase with cash payment.',
      });
      return;
    }
    setBusy(true);
    try {
      await approvePurchase(purchase.id, needsCashSession ? (openSession?.id ?? null) : null);
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تم اعتماد الفاتورة ${purchase.invoice_number} وتحديث المخزون بمتوسط التكلفة المرجح.`
          : `Approved invoice ${purchase.invoice_number} and updated weighted-average stock.`,
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر اعتماد الفاتورة.' : 'Approval failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSupplier = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      await createSupplier({
        organizationId,
        code: supCode,
        name: supName,
        phone: supPhone,
        address: supAddress,
      });
      setSupCode('');
      setSupName('');
      setSupPhone('');
      setSupAddress('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم تسجيل المورد بنجاح.' : 'Supplier added successfully.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تسجيل المورد.' : 'Failed to create supplier.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordSupplierPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !paySupplierId) return;
    setFeedback(null);
    if (paySource === 'branch_cash' && !openSession) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'يلزم فتح وردية صندوق لتسجيل دفعة مورد من خزينة الفرع.'
          : 'Open a cash shift to pay a supplier from branch cash.',
      });
      return;
    }
    setBusy(true);
    try {
      await recordSupplierPayment({
        organizationId,
        branchId: activeBranch.id,
        supplierId: paySupplierId,
        purchaseId: payPurchaseId || null,
        cashSessionId: paySource === 'branch_cash' ? (openSession?.id ?? null) : null,
        paymentSource: paySource,
        amount: Number(payAmount) || 0,
        notes: payNotes,
      });
      setPayAmount('');
      setPayPurchaseId('');
      setPayNotes('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم تسجيل دفعة المورد وتحديث رصيد الذمة بنجاح.' : 'Supplier payment recorded.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تسجيل الدفعة.' : 'Payment failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const totalPayables = useMemo(
    () => round2(suppliers.reduce((sum, s) => sum + Number(s.outstanding_balance), 0)),
    [suppliers],
  );
  const approvedPurchasesTotal = useMemo(
    () =>
      round2(
        purchases
          .filter((p) => p.status === 'approved')
          .reduce((sum, p) => sum + Number(p.total_amount), 0),
      ),
    [purchases],
  );
  const draftCount = useMemo(
    () => purchases.filter((p) => p.status === 'draft').length,
    [purchases],
  );

  const supplierUnpaidPurchases = useMemo(
    () =>
      purchases.filter(
        (p) =>
          p.supplier_id === paySupplierId &&
          p.status === 'approved' &&
          p.payment_method !== 'cash',
      ),
    [purchases, paySupplierId],
  );

  return (
    <div className="space-y-6">
      <BranchSelector
        locale={locale}
        branches={branches}
        selectedBranchId={activeBranchId}
        onSelectBranch={setSelectedBranchId}
        rightSlot={
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('purchases')}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                activeTab === 'purchases'
                  ? 'bg-[var(--bm-surface)] font-semibold text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              <ReceiptText className="h-3.5 w-3.5" />
              {isArabic ? 'فواتير الشراء' : 'Purchase Invoices'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('suppliers')}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                activeTab === 'suppliers'
                  ? 'bg-[var(--bm-surface)] font-semibold text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              {isArabic ? 'الموردون وسداد الآجل' : 'Suppliers & Payables'}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label={isArabic ? 'إجمالي المشتريات المعتمدة' : 'Approved Purchases'}
          value={formatSdg(approvedPurchasesTotal)}
          icon={<ReceiptText className="h-4 w-4" />}
          tone="neutral"
        />
        <KpiCard
          label={isArabic ? 'ذمم الموردين المستحقة (الآجل)' : 'Supplier Payables'}
          value={formatSdg(totalPayables)}
          icon={<Wallet className="h-4 w-4" />}
          tone={totalPayables > 0 ? 'accent' : 'neutral'}
          highlight={totalPayables > 0}
        />
        <KpiCard
          label={isArabic ? 'مسودات بانتظار الاعتماد' : 'Pending Drafts'}
          value={draftCount}
          icon={<ClipboardList className="h-4 w-4" />}
          tone={draftCount > 0 ? 'warning' : 'neutral'}
        />
      </div>

      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      {activeTab === 'purchases' && (
        <div className="space-y-6">
          {canCreatePurchase && (
            <Card
              title={isArabic ? 'إنشاء فاتورة شراء مواد خام' : 'Create Raw Material Purchase'}
              subtitle={
                isArabic
                  ? 'عند اختيار وحدة "جوال" يلزم إدخال الوزن الفعلي بالكيلوجرام لتسعير المخزون بدقة.'
                  : 'Selecting "sack" requires entering the actual weight in kg for accurate stock costing.'
              }
            >
              <form onSubmit={(e) => void handleCreateDraft(e)} className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <FieldWrapper label={isArabic ? 'المورد' : 'Supplier'}>
                    <SelectInput
                      required
                      value={supplierId}
                      onChange={(e) => setSupplierId(e.target.value)}
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'رقم الفاتورة' : 'Invoice Number'}>
                    <TextInput
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                      placeholder={isArabic ? 'تلقائي إذا تُرك فارغاً' : 'Auto-generated if empty'}
                    />
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'طريقة السداد' : 'Payment Method'}>
                    <SelectInput
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PurchasePaymentMethod)}
                    >
                      <option value="credit">{isArabic ? 'آجل (على حساب المورد)' : 'Credit (Payable)'}</option>
                      <option value="cash">{isArabic ? 'نقدي من الصندوق' : 'Cash from Drawer'}</option>
                      <option value="partial">{isArabic ? 'سداد جزئي (نقدي + آجل)' : 'Partial (Cash + Credit)'}</option>
                    </SelectInput>
                  </FieldWrapper>

                  {paymentMethod === 'partial' && (
                    <FieldWrapper label={isArabic ? 'المبلغ المدفوع مقدماً (SDG)' : 'Initial Paid (SDG)'}>
                      <TextInput
                        type="number"
                        step="0.01"
                        min="0"
                        value={initialPaidAmount}
                        onChange={(e) => setInitialPaidAmount(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                    </FieldWrapper>
                  )}

                  <FieldWrapper label={isArabic ? 'مرفق الفاتورة (صورة / PDF)' : 'Invoice Attachment'}>
                    <label className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--bm-border-strong)] bg-[var(--bm-surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--bm-fg-muted)] transition-colors hover:border-[var(--bm-accent)] hover:text-[var(--bm-fg)]">
                      <FileUp className="h-4 w-4 text-[var(--bm-accent)]" />
                      <span>
                        {attachmentPaths.length > 0
                          ? isArabic
                            ? `${attachmentPaths.length} مرفق جاهز`
                            : `${attachmentPaths.length} file(s) attached`
                          : isArabic
                            ? 'رفع صورة الفاتورة'
                            : 'Upload Attachment'}
                      </span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="sr-only"
                        onChange={(e) => void handleUploadAttachment(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </FieldWrapper>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[var(--bm-fg-muted)]">
                      {isArabic ? 'بنود الفاتورة وتحويل الأوزان' : 'Invoice Lines & Weight Conversion'}
                    </h3>
                    <Button type="button" variant="secondary" size="sm" onClick={addDraftLine}>
                      <Plus className="h-3.5 w-3.5" />
                      {isArabic ? 'إضافة بند' : 'Add Line'}
                    </Button>
                  </div>

                  <div className="space-y-2.5">
                    {draftPreview.rows.map(({ line, mat, lineTotal, baseQty, unitBaseCost, errorMsg }) => (
                      <div
                        key={line.id}
                        className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-3.5"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                          <FieldWrapper label={isArabic ? 'المادة الخام' : 'Material'}>
                            <SelectInput
                              value={line.rawMaterialId}
                              onChange={(e) => updateLine(line.id, { rawMaterialId: e.target.value })}
                            >
                              {rawMaterials.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.base_unit})
                                </option>
                              ))}
                            </SelectInput>
                          </FieldWrapper>

                          <FieldWrapper label={isArabic ? 'الكمية' : 'Qty'}>
                            <TextInput
                              type="number"
                              step="0.001"
                              min="0.001"
                              required
                              value={line.quantity}
                              onChange={(e) => updateLine(line.id, { quantity: e.target.value })}
                              className="font-mono tabular-nums"
                            />
                          </FieldWrapper>

                          <FieldWrapper label={isArabic ? 'وحدة الشراء' : 'Purchase Unit'}>
                            <SelectInput
                              value={line.unit}
                              onChange={(e) =>
                                updateLine(line.id, { unit: e.target.value as InputMaterialUnit })
                              }
                            >
                              {INPUT_UNIT_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {isArabic ? opt.ar : opt.en}
                                </option>
                              ))}
                            </SelectInput>
                          </FieldWrapper>

                          <FieldWrapper
                            label={
                              line.unit === 'sack'
                                ? isArabic
                                  ? 'الوزن الفعلي الإجمالي (كجم) *'
                                  : 'Actual Weight (kg) *'
                                : isArabic
                                  ? 'الوزن الفعلي (للجوال فقط)'
                                  : 'Actual Weight (sacks only)'
                            }
                          >
                            <TextInput
                              type="number"
                              step="0.001"
                              min="0.001"
                              disabled={line.unit !== 'sack'}
                              required={line.unit === 'sack'}
                              value={line.unit === 'sack' ? line.actualWeightKg : ''}
                              onChange={(e) => updateLine(line.id, { actualWeightKg: e.target.value })}
                              placeholder={line.unit === 'sack' ? '98.5' : '—'}
                              className="font-mono tabular-nums"
                            />
                          </FieldWrapper>

                          <FieldWrapper label={isArabic ? 'سعر الوحدة (SDG)' : 'Unit Price (SDG)'}>
                            <TextInput
                              type="number"
                              step="0.01"
                              min="0"
                              required
                              value={line.unitPrice}
                              onChange={(e) => updateLine(line.id, { unitPrice: e.target.value })}
                              className="font-mono tabular-nums"
                            />
                          </FieldWrapper>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--bm-border-subtle)] pt-2.5 text-xs">
                          {errorMsg ? (
                            <span className="font-medium text-[var(--bm-danger-fg)]">{errorMsg}</span>
                          ) : (
                            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--bm-fg-muted)] tabular-nums">
                              <Scale className="h-3.5 w-3.5 text-[var(--bm-accent)]" />
                              <span>
                                {isArabic ? 'الكمية المخزنية المحولة:' : 'Stock Base Qty:'}{' '}
                                <strong className="font-mono text-[var(--bm-fg)]">
                                  {baseQty ?? '—'} {mat?.base_unit ?? ''}
                                </strong>
                              </span>
                              {unitBaseCost !== null && (
                                <>
                                  <span>·</span>
                                  <span>
                                    {isArabic ? 'تكلفة الوحدة الأساسية:' : 'Base Unit Cost:'}{' '}
                                    <strong className="font-mono text-[var(--bm-fg)]">
                                      {formatSdg(unitBaseCost)} / {mat?.base_unit}
                                    </strong>
                                  </span>
                                </>
                              )}
                            </span>
                          )}

                          <div className="flex items-center gap-3 tabular-nums">
                            <span className="text-[var(--bm-fg-muted)]">
                              {isArabic ? 'إجمالي البند:' : 'Line Total:'}{' '}
                              <strong className="font-mono text-sm text-[var(--bm-fg)]">
                                {formatSdg(lineTotal)}
                              </strong>
                            </span>
                            {lines.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removeLine(line.id)}
                                aria-label={isArabic ? 'حذف البند' : 'Remove line'}
                              >
                                <Trash2 className="h-4 w-4 text-[var(--bm-danger-fg)]" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--bm-border-subtle)] pt-4">
                  <div className="text-sm">
                    <span className="text-[var(--bm-fg-muted)]">
                      {isArabic ? 'إجمالي الفاتورة:' : 'Invoice Total:'}
                    </span>{' '}
                    <strong className="font-display font-mono text-lg font-bold text-[var(--bm-fg)] tabular-nums">
                      {formatSdg(draftPreview.total)}
                    </strong>
                  </div>
                  <Button type="submit" disabled={busy || lines.length === 0}>
                    {busy
                      ? isArabic
                        ? 'جاري الحفظ...'
                        : 'Saving...'
                      : isArabic
                        ? 'حفظ مسودة الفاتورة'
                        : 'Save Draft Invoice'}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card
            title={isArabic ? 'سجل فواتير الشراء' : 'Purchase Invoices Log'}
            subtitle={
              isArabic
                ? 'اعتماد المسودة يُدخل الأوزان الفعلية للمخزون ويُحدث متوسط التكلفة ورصيد المورد ذرياً.'
                : 'Approving a draft updates inventory, weighted-average cost, and supplier balances atomically.'
            }
            noPadding
          >
            {loading ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'جاري التحميل...' : 'Loading...'}
              </p>
            ) : purchases.length === 0 ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'لا توجد فواتير شراء مسجلة لهذا الفرع بعد.' : 'No purchases recorded yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="bm-table text-xs">
                  <thead>
                    <tr>
                      <th className="text-start">{isArabic ? 'الفاتورة' : 'Invoice'}</th>
                      <th className="text-start">{isArabic ? 'المورد' : 'Supplier'}</th>
                      <th className="text-start">{isArabic ? 'البنود والوزن المحول' : 'Items & Base Qty'}</th>
                      <th className="text-start">{isArabic ? 'السداد' : 'Payment'}</th>
                      <th className="text-end">{isArabic ? 'الإجمالي' : 'Total'}</th>
                      <th className="text-start">{isArabic ? 'الحالة' : 'Status'}</th>
                      <th className="text-end">{isArabic ? 'الإجراء' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.map((p) => (
                      <tr key={p.id} className="align-top">
                        <td>
                          <p className="font-mono font-bold text-[var(--bm-fg)] tabular-nums">
                            {p.invoice_number}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--bm-fg-subtle)]">
                            {formatKhartoumDateTime(p.purchase_date, locale)}
                            {Array.isArray(p.attachment_paths) &&
                              p.attachment_paths.length > 0 &&
                              ` · ${p.attachment_paths.length} ${isArabic ? 'مرفق' : 'file(s)'}`}
                          </p>
                        </td>
                        <td className="font-medium text-[var(--bm-fg)]">
                          {p.supplier_name ?? '—'}
                        </td>
                        <td className="text-[var(--bm-fg-muted)] tabular-nums">
                          {p.items.map((item) => {
                            const mat = rawMaterialMap.get(item.raw_material_id);
                            return (
                              <div key={item.id}>
                                {mat?.name ?? item.raw_material_id}: {item.quantity} {item.unit}
                                {item.actual_weight_kg ? ` (${item.actual_weight_kg} kg فعلي)` : ''} →{' '}
                                <strong className="font-mono text-[var(--bm-fg)]">
                                  {item.base_qty_converted} {mat?.base_unit ?? ''}
                                </strong>
                              </div>
                            );
                          })}
                        </td>
                        <td className="text-[var(--bm-fg-muted)] tabular-nums">
                          <div>
                            {p.payment_method === 'cash'
                              ? isArabic
                                ? 'نقدي'
                                : 'Cash'
                              : p.payment_method === 'credit'
                                ? isArabic
                                  ? 'آجل'
                                  : 'Credit'
                                : isArabic
                                  ? 'جزئي'
                                  : 'Partial'}
                          </div>
                          {Number(p.initial_paid_amount) > 0 && (
                            <div className="text-[11px] text-[var(--bm-fg-subtle)]">
                              {isArabic ? 'مدفوع:' : 'Paid:'} {formatSdg(p.initial_paid_amount)}
                            </div>
                          )}
                        </td>
                        <td className="text-end font-mono font-bold text-[var(--bm-fg)] tabular-nums">
                          {formatSdg(p.total_amount)}
                        </td>
                        <td>
                          <Badge
                            tone={
                              p.status === 'approved'
                                ? 'success'
                                : p.status === 'draft'
                                  ? 'warning'
                                  : 'neutral'
                            }
                            dot
                          >
                            {p.status === 'approved'
                              ? isArabic
                                ? 'معتمدة'
                                : 'Approved'
                              : p.status === 'draft'
                                ? isArabic
                                  ? 'مسودة'
                                  : 'Draft'
                                : isArabic
                                  ? 'ملغاة'
                                  : 'Cancelled'}
                          </Badge>
                        </td>
                        <td className="text-end">
                          {p.status === 'draft' && canApprovePurchase ? (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleApprovePurchase(p)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {isArabic ? 'اعتماد' : 'Approve'}
                            </Button>
                          ) : (
                            <span className="text-[var(--bm-fg-subtle)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'suppliers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {canManageSuppliers && (
            <Card title={isArabic ? 'إضافة مورد جديد' : 'Add Supplier'}>
              <form onSubmit={(e) => void handleCreateSupplier(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrapper label={isArabic ? 'رمز المورد' : 'Supplier Code'}>
                    <TextInput
                      required
                      value={supCode}
                      onChange={(e) => setSupCode(e.target.value)}
                      placeholder="SUP-003"
                      className="font-mono"
                    />
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'اسم المورد' : 'Supplier Name'}>
                    <TextInput
                      required
                      value={supName}
                      onChange={(e) => setSupName(e.target.value)}
                      placeholder={isArabic ? 'مثال: مطاحن النيل' : 'Nile Mills'}
                    />
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'الهاتف' : 'Phone'}>
                    <TextInput
                      value={supPhone}
                      onChange={(e) => setSupPhone(e.target.value)}
                      placeholder="+249..."
                      dir="ltr"
                    />
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'العنوان' : 'Address'}>
                    <TextInput
                      value={supAddress}
                      onChange={(e) => setSupAddress(e.target.value)}
                      placeholder={isArabic ? 'بحري / أم درمان' : 'Address'}
                    />
                  </FieldWrapper>
                </div>
                <Button type="submit" disabled={busy}>
                  <Plus className="h-3.5 w-3.5" />
                  {isArabic ? 'تسجيل المورد' : 'Save Supplier'}
                </Button>
              </form>
            </Card>
          )}

          {canApprovePurchase && (
            <Card
              title={isArabic ? 'سداد ذمم الموردين (آجل)' : 'Record Supplier Payment'}
              subtitle={
                isArabic
                  ? 'السداد من صندوق الفرع يُقيّد تلقائياً كحركة صرف في الوردية المفتوحة.'
                  : 'Branch cash payments automatically append a cash drawer outflow in the open shift.'
              }
            >
              <form onSubmit={(e) => void handleRecordSupplierPayment(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrapper label={isArabic ? 'المورد' : 'Supplier'}>
                    <SelectInput
                      required
                      value={paySupplierId}
                      onChange={(e) => {
                        setPaySupplierId(e.target.value);
                        setPayPurchaseId('');
                      }}
                    >
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} — {formatSdg(s.outstanding_balance)}
                        </option>
                      ))}
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'مصدر السداد' : 'Payment Source'}>
                    <SelectInput
                      value={paySource}
                      onChange={(e) => setPaySource(e.target.value as PaymentSource)}
                    >
                      <option value="branch_cash">
                        {isArabic ? 'صندوق الفرع (الوردية)' : 'Branch Cash Drawer'}
                      </option>
                      <option value="bank">
                        {isArabic ? 'تحويل بنكي (بنكك)' : 'Bank Transfer'}
                      </option>
                      <option value="owner_direct">
                        {isArabic ? 'سداد مباشر من المالك' : 'Owner Direct'}
                      </option>
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'ربط بفاتورة (اختياري)' : 'Link Invoice (Optional)'}>
                    <SelectInput
                      value={payPurchaseId}
                      onChange={(e) => setPayPurchaseId(e.target.value)}
                    >
                      <option value="">
                        {isArabic ? 'سداد عام على رصيد المورد' : 'General Balance Payment'}
                      </option>
                      {supplierUnpaidPurchases.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.invoice_number} ({formatSdg(p.total_amount)})
                        </option>
                      ))}
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'المبلغ المدفوع (SDG)' : 'Payment Amount (SDG)'}>
                    <TextInput
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="15000"
                      className="font-mono tabular-nums"
                    />
                  </FieldWrapper>
                </div>

                <FieldWrapper label={isArabic ? 'ملاحظات السداد' : 'Notes'}>
                  <TextInput
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder={isArabic ? 'مرجع الإيصال أو رقم التحويل' : 'Receipt or transfer ref'}
                  />
                </FieldWrapper>

                <Button type="submit" disabled={busy}>
                  <Wallet className="h-3.5 w-3.5" />
                  {isArabic ? 'تأكيد سداد المورد' : 'Record Payment'}
                </Button>
              </form>
            </Card>
          )}

          <Card title={isArabic ? 'دليل الموردين والأرصدة' : 'Suppliers & Balances'} noPadding>
            <div className="overflow-x-auto">
              <table className="bm-table text-xs">
                <thead>
                  <tr>
                    <th className="text-start">{isArabic ? 'المورد' : 'Supplier'}</th>
                    <th className="text-start">{isArabic ? 'الهاتف' : 'Phone'}</th>
                    <th className="text-end">{isArabic ? 'الرصيد المستحق' : 'Outstanding'}</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <p className="font-semibold text-[var(--bm-fg)]">{s.name}</p>
                        <p className="text-[11px] text-[var(--bm-fg-subtle)]">
                          <span className="font-mono">{s.code}</span>
                          {s.address ? ` · ${s.address}` : ''}
                        </p>
                      </td>
                      <td className="font-mono text-[var(--bm-fg-muted)] tabular-nums">
                        {s.phone ?? '—'}
                      </td>
                      <td className="text-end font-mono font-bold text-[var(--bm-accent-text)] tabular-nums">
                        {formatSdg(s.outstanding_balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title={isArabic ? 'سجل مدفوعات الموردين' : 'Supplier Payments Ledger'} noPadding>
            {supplierPayments.length === 0 ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'لا توجد دفعات مسجلة بعد.' : 'No payments recorded yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="bm-table text-xs">
                  <thead>
                    <tr>
                      <th className="text-start">{isArabic ? 'المورد' : 'Supplier'}</th>
                      <th className="text-start">{isArabic ? 'المصدر' : 'Source'}</th>
                      <th className="text-start">{isArabic ? 'التاريخ' : 'Date'}</th>
                      <th className="text-end">{isArabic ? 'المبلغ' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplierPayments.map((sp) => (
                      <tr key={sp.id}>
                        <td className="font-medium text-[var(--bm-fg)]">
                          {supplierMap.get(sp.supplier_id)?.name ?? sp.supplier_id}
                        </td>
                        <td className="text-[var(--bm-fg-muted)]">
                          {sp.payment_source === 'branch_cash'
                            ? isArabic
                              ? 'صندوق الفرع'
                              : 'Branch Cash'
                            : sp.payment_source === 'bank'
                              ? isArabic
                                ? 'بنك'
                                : 'Bank'
                              : isArabic
                                ? 'المالك'
                                : 'Owner'}
                        </td>
                        <td className="text-[var(--bm-fg-subtle)]">
                          {formatKhartoumDateTime(sp.paid_at, locale)}
                        </td>
                        <td className="text-end font-mono font-bold text-[var(--bm-fg)] tabular-nums">
                          {formatSdg(sp.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
