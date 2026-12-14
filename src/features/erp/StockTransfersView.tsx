import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  PackageCheck,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper } from '../../components/ui/Field';
import { computeTransferDiscrepancy } from '../../domain/reportingEngine';
import { useAuth } from '../../services/auth/useAuth';
import {
  createStockTransfer,
  dispatchStockTransfer,
  listInventorySnapshot,
  listRawMaterials,
  listStockTransfers,
  receiveStockTransfer,
  resolveTransferDiscrepancy,
} from '../../services/erp/erpService';
import type { AppLocale } from '../../types/common';
import type {
  InputMaterialUnit,
  InventoryBalanceRow,
  RawMaterialRow,
  StockTransferWithItems,
} from '../../types/erp';
import { formatSdgCurrency } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface StockTransfersViewProps {
  locale: AppLocale;
}

interface DraftLine {
  rawMaterialId: string;
  unit: InputMaterialUnit;
  requestedQty: string;
  actualWeightKg: string;
}

type StatusFilter = 'all' | 'in_transit' | 'draft' | 'partially_received' | 'received';

const STATUS_BADGE_MAP: Record<
  string,
  { ar: string; en: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }
> = {
  draft: { ar: 'مسودة', en: 'Draft', tone: 'neutral' },
  approved: { ar: 'معتمد', en: 'Approved', tone: 'neutral' },
  in_transit: { ar: 'قيد النقل (In-Transit)', en: 'In Transit', tone: 'warning' },
  received: { ar: 'مستلم بالكامل', en: 'Received', tone: 'success' },
  partially_received: { ar: 'استلام جزئي (فروق)', en: 'Partially Received', tone: 'danger' },
  cancelled: { ar: 'ملغى', en: 'Cancelled', tone: 'neutral' },
};

const DISCREPANCY_BADGE_MAP: Record<
  string,
  { ar: string; en: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }
> = {
  none: { ar: 'مطابق', en: 'Exact', tone: 'success' },
  pending_approval: { ar: 'فرق بانتظار الاعتماد', en: 'Pending Approval', tone: 'danger' },
  resolved_loss: { ar: 'معتمد كفاقد نقل (transfer_loss)', en: 'Resolved Loss', tone: 'warning' },
  resolved_returned: { ar: 'مُرجع للفرع المصدر', en: 'Returned to Source', tone: 'neutral' },
};

export function StockTransfersView({ locale }: StockTransfersViewProps) {
  const { access } = useAuth();
  const isArabic = locale === 'ar';

  const orgId = access?.activeOrganization?.id ?? '';
  const userId = access?.userId ?? '';
  const branches = useMemo(() => access?.accessibleBranches ?? [], [access]);

  const [transfers, setTransfers] = useState<StockTransferWithItems[]>([]);
  const [rawMaterials, setRawMaterials] = useState<RawMaterialRow[]>([]);
  const [sourceBalances, setSourceBalances] = useState<InventoryBalanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Create form state
  const [sourceBranchId, setSourceBranchId] = useState<string>(() => branches[0]?.id ?? '');
  const [destBranchId, setDestBranchId] = useState<string>(
    () => branches[1]?.id ?? branches[0]?.id ?? '',
  );
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);

  // Active Receive Panel state
  const [receivingTransferId, setReceivingTransferId] = useState<string | null>(null);
  const [receiveInputs, setReceiveInputs] = useState<
    Record<string, { receivedQty: string; actualWeightKg: string; reason: string }>
  >({});

  // Resolution notes
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const effectiveSourceId = useMemo(
    () => (branches.some((b) => b.id === sourceBranchId) ? sourceBranchId : (branches[0]?.id ?? '')),
    [branches, sourceBranchId],
  );
  const effectiveDestId = useMemo(() => {
    if (destBranchId && destBranchId !== effectiveSourceId && branches.some((b) => b.id === destBranchId)) {
      return destBranchId;
    }
    return branches.find((b) => b.id !== effectiveSourceId)?.id ?? '';
  }, [branches, destBranchId, effectiveSourceId]);

  const refresh = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [trfList, mats] = await Promise.all([
        listStockTransfers(orgId),
        listRawMaterials(orgId),
      ]);
      setTransfers(trfList);
      setRawMaterials(mats);
      if (effectiveSourceId) {
        const snap = await listInventorySnapshot(orgId, effectiveSourceId);
        setSourceBalances(snap.rawBalances);
      }
      setLines((prev) => {
        if (prev.length > 0 || mats.length === 0) return prev;
        const first = mats[0]!;
        return [
          {
            rawMaterialId: first.id,
            unit: first.requires_actual_weight ? 'sack' : (first.base_unit as InputMaterialUnit),
            requestedQty: '1',
            actualWeightKg: first.requires_actual_weight ? '49' : '',
          },
        ];
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل التحويلات.');
    } finally {
      setLoading(false);
    }
  }, [orgId, effectiveSourceId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void refresh();
    });
    return () => {
      active = false;
    };
  }, [refresh]);

  const materialMap = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m])), [rawMaterials]);
  const sourceBalMap = useMemo(
    () => new Map(sourceBalances.map((b) => [b.raw_material_id, b])),
    [sourceBalances],
  );

  const handleAddLine = () => {
    const first = rawMaterials[0];
    if (!first) return;
    setLines((prev) => [
      ...prev,
      {
        rawMaterialId: first.id,
        unit: first.requires_actual_weight ? 'sack' : (first.base_unit as InputMaterialUnit),
        requestedQty: '1',
        actualWeightKg: first.requires_actual_weight ? '49' : '',
      },
    ]);
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!effectiveSourceId || !effectiveDestId || effectiveSourceId === effectiveDestId) {
      setErrorMsg(
        isArabic
          ? 'يجب اختيار فرع مصدر وفرع مستلم مختلفين.'
          : 'Source and destination branches must be different.',
      );
      return;
    }

    try {
      const preparedItems = lines.map((line) => {
        const qty = Number(line.requestedQty);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error('يجب إدخال كمية صالحة أكبر من الصفر.');
        }
        const weight = line.unit === 'sack' ? Number(line.actualWeightKg) : null;
        if (line.unit === 'sack' && (!Number.isFinite(weight) || (weight ?? 0) <= 0)) {
          throw new Error('وحدة الجوال (sack) تتطلب إدخال الوزن الفعلي بالكيلوغرام.');
        }
        return {
          rawMaterialId: line.rawMaterialId,
          requestedQty: qty,
          unit: line.unit,
          actualWeightKg: weight,
        };
      });

      setSubmitting(true);
      const created = await createStockTransfer({
        organizationId: orgId,
        userId,
        sourceBranchId: effectiveSourceId,
        destinationBranchId: effectiveDestId,
        notes,
        items: preparedItems,
      });
      setNotes('');
      setSuccessMsg(
        isArabic
          ? `تم إنشاء مسودة التحويل ${created.transfer_number}. يمكنك الآن شحنها (In-Transit).`
          : `Draft transfer ${created.transfer_number} created.`,
      );
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء طلب التحويل.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDispatch = async (trf: StockTransferWithItems) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await dispatchStockTransfer(
        trf.id,
        trf.items.map((item) => ({
          rawMaterialId: item.raw_material_id,
          dispatchedQty: item.requested_qty,
          actualWeightKg: item.actual_weight_kg,
        })),
      );
      setSuccessMsg(
        isArabic
          ? `تم صرف الشحنة ${trf.transfer_number} من مخزون المصدر وتحويلها إلى قيد النقل (In-Transit).`
          : `Transfer ${trf.transfer_number} dispatched (In-Transit).`,
      );
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر صرف الشحنة.');
    } finally {
      setSubmitting(false);
    }
  };

  const openReceivePanel = (trf: StockTransferWithItems) => {
    const initial: Record<string, { receivedQty: string; actualWeightKg: string; reason: string }> =
      {};
    for (const item of trf.items) {
      initial[item.raw_material_id] = {
        receivedQty: String(item.dispatched_qty),
        actualWeightKg: item.actual_weight_kg ? String(item.actual_weight_kg) : '',
        reason: '',
      };
    }
    setReceiveInputs(initial);
    setReceivingTransferId(trf.id);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleConfirmReceive = async (trf: StockTransferWithItems) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const payload = trf.items.map((item) => {
        const entry = receiveInputs[item.raw_material_id];
        const recQty = Number(entry?.receivedQty ?? 0);
        if (!Number.isFinite(recQty) || recQty < 0 || recQty > item.dispatched_qty + 0.0001) {
          throw new Error('الكمية المستلمة يجب أن تكون بين 0 والكمية المرسلة.');
        }
        const weightKg =
          item.unit === 'sack'
            ? recQty === 0
              ? 0
              : Number(entry?.actualWeightKg ?? item.actual_weight_kg ?? 0)
            : null;
        if (item.unit === 'sack' && recQty > 0 && (!Number.isFinite(weightKg) || (weightKg ?? 0) <= 0)) {
          throw new Error('يجب إدخال الوزن الفعلي المستلم بالكيلوغرام للجوالات.');
        }
        const isShort =
          recQty < item.dispatched_qty ||
          (item.unit === 'sack' &&
            weightKg !== null &&
            item.actual_weight_kg !== null &&
            weightKg < item.actual_weight_kg);
        if (isShort && !(entry?.reason ?? '').trim()) {
          throw new Error('يجب كتابة سبب العجز/الفرق عند الاستلام الجزئي.');
        }
        return {
          rawMaterialId: item.raw_material_id,
          receivedQty: recQty,
          actualWeightKg: weightKg,
          discrepancyReason: entry?.reason?.trim(),
        };
      });

      setSubmitting(true);
      await receiveStockTransfer(trf.id, payload);
      setReceivingTransferId(null);
      setSuccessMsg(
        isArabic
          ? `تم تسجيل استلام التحويل ${trf.transfer_number} وتحديث مخزون الفرع المستلم.`
          : `Transfer ${trf.transfer_number} receipt recorded.`,
      );
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل استلام الشحنة.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveDiscrepancy = async (
    transferItemId: string,
    resolution: 'resolved_loss' | 'resolved_returned',
  ) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await resolveTransferDiscrepancy(
        transferItemId,
        resolution,
        resolutionNotes[transferItemId] || undefined,
      );
      setSuccessMsg(
        resolution === 'resolved_loss'
          ? isArabic
            ? 'تم اعتماد العجز كفاقد نقل (transfer_loss) وإدراجه في تقرير الهالك والأرباح.'
            : 'Discrepancy resolved as transfer_loss.'
          : isArabic
            ? 'تم إرجاع الكمية غير المستلمة إلى مخزون الفرع المصدر.'
            : 'Discrepancy returned to source branch inventory.',
      );
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر معالجة فرق التحويل.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredTransfers = useMemo(() => {
    if (statusFilter === 'all') return transfers;
    return transfers.filter((t) => t.status === statusFilter);
  }, [transfers, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            {isArabic
              ? 'المرحلة 6 · استقلالية الفروع والمخزون قيد النقل (In-Transit)'
              : 'Phase 6 · Isolated Branches & In-Transit Stock'}
          </p>
          <h2 className="mt-1 text-2xl font-bold text-stone-900">
            {isArabic ? 'التحويلات المخزنية بين الفروع' : 'Inter-Branch Stock Transfers'}
          </h2>
        </div>

        <Button variant="secondary" onClick={() => void refresh()} className="h-9 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isArabic ? 'تحديث القائمة' : 'Refresh'}
        </Button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {successMsg}
        </div>
      )}

      {/* Create Transfer Form */}
      <Card
        title={isArabic ? 'إنشاء طلب تحويل جديد بين فرعين' : 'Create New Inter-Branch Transfer'}
        subtitle={
          isArabic
            ? 'يُخصم المخزون من الفرع المصدر عند الشحن (In-Transit) ولا يُضاف للمستلم قبل تأكيد الاستلام الفعلي.'
            : 'Deducts from source on dispatch (In-Transit) and credits destination only upon physical receipt.'
        }
      >
        {branches.length < 2 ? (
          <p className="text-sm text-stone-600">
            {isArabic
              ? 'يلزم وجود فرعين على الأقل داخل المؤسسة لتنفيذ التحويلات المخزنية.'
              : 'At least two branches are required to execute inter-branch transfers.'}
          </p>
        ) : (
          <form onSubmit={(e) => void handleCreateTransfer(e)} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <FieldWrapper label={isArabic ? 'الفرع المصدر (المُرسِل)' : 'Source Branch'}>
                <select
                  value={effectiveSourceId}
                  onChange={(e) => setSourceBranchId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </FieldWrapper>

              <FieldWrapper label={isArabic ? 'الفرع المستلم (الوجهة)' : 'Destination Branch'}>
                <select
                  value={effectiveDestId}
                  onChange={(e) => setDestBranchId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  {branches
                    .filter((b) => b.id !== effectiveSourceId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                </select>
              </FieldWrapper>

              <FieldWrapper label={isArabic ? 'ملاحظات التحويل' : 'Transfer Notes'}>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isArabic ? 'مثال: إمداد دقيق للوردية المسائية' : 'e.g. Evening shift flour supply'}
                  className="h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                />
              </FieldWrapper>
            </div>

            {/* Material Lines */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">
                  {isArabic ? 'الأصناف المطلوب تحويلها' : 'Materials to Transfer'}
                </span>
                <Button variant="ghost" onClick={handleAddLine} className="h-7 px-2.5 text-xs">
                  <Plus className="h-3.5 w-3.5" />
                  {isArabic ? 'إضافة صنف' : 'Add Item'}
                </Button>
              </div>

              {lines.map((line, idx) => {
                const mat = materialMap.get(line.rawMaterialId);
                const availBal = sourceBalMap.get(line.rawMaterialId);
                return (
                  <div
                    key={idx}
                    className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3 md:grid-cols-12 md:items-end"
                  >
                    <div className="md:col-span-4">
                      <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                        {isArabic ? 'المادة الخام' : 'Raw Material'}{' '}
                        {availBal && (
                          <span className="font-normal text-amber-800">
                            ({isArabic ? 'متاح:' : 'Avail:'} {availBal.current_qty}{' '}
                            {mat?.base_unit ?? ''})
                          </span>
                        )}
                      </label>
                      <select
                        value={line.rawMaterialId}
                        onChange={(e) => {
                          const nextMat = materialMap.get(e.target.value);
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    rawMaterialId: e.target.value,
                                    unit: nextMat?.requires_actual_weight
                                      ? 'sack'
                                      : ((nextMat?.base_unit as InputMaterialUnit) ?? 'kg'),
                                    actualWeightKg: nextMat?.requires_actual_weight ? '49' : '',
                                  }
                                : l,
                            ),
                          );
                        }}
                        className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs"
                      >
                        {rawMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.base_unit})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                        {isArabic ? 'الوحدة' : 'Unit'}
                      </label>
                      <select
                        value={line.unit}
                        onChange={(e) => {
                          const nextUnit = e.target.value as InputMaterialUnit;
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    unit: nextUnit,
                                    actualWeightKg:
                                      nextUnit === 'sack' ? l.actualWeightKg || '49' : '',
                                  }
                                : l,
                            ),
                          );
                        }}
                        className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs"
                      >
                        <option value="sack">{isArabic ? 'جوال (sack)' : 'Sack'}</option>
                        <option value="kg">{isArabic ? 'كجم (kg)' : 'kg'}</option>
                        <option value="g">{isArabic ? 'جم (g)' : 'g'}</option>
                        <option value="liter">{isArabic ? 'لتر (liter)' : 'liter'}</option>
                        <option value="ml">{isArabic ? 'مل (ml)' : 'ml'}</option>
                        <option value="piece">{isArabic ? 'قطعة (piece)' : 'piece'}</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                        {isArabic ? 'الكمية' : 'Qty'}
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={line.requestedQty}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx ? { ...l, requestedQty: e.target.value } : l,
                            ),
                          )
                        }
                        className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs tabular-nums"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                        {line.unit === 'sack'
                          ? isArabic
                            ? 'الوزن الفعلي الإجمالي (كجم) *'
                            : 'Actual Total Weight (kg) *'
                          : isArabic
                            ? 'الوزن (للوحدة جوال فقط)'
                            : 'Weight (sacks only)'}
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        disabled={line.unit !== 'sack'}
                        value={line.actualWeightKg}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx ? { ...l, actualWeightKg: e.target.value } : l,
                            ),
                          )
                        }
                        placeholder={line.unit === 'sack' ? '49' : '—'}
                        className="h-9 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-xs tabular-nums disabled:bg-stone-100"
                      />
                    </div>

                    <div className="flex justify-end md:col-span-1">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-700"
                          aria-label={isArabic ? 'حذف السطر' : 'Remove line'}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={submitting}>
                <ArrowLeftRight className="h-4 w-4" />
                {isArabic ? 'إنشاء مسودة التحويل' : 'Create Transfer Draft'}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Filter Bar & Transfers Ledger */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', isArabic ? `الكل (${transfers.length})` : `All (${transfers.length})`],
            [
              'in_transit',
              isArabic
                ? `قيد النقل (${transfers.filter((t) => t.status === 'in_transit').length})`
                : `In Transit (${transfers.filter((t) => t.status === 'in_transit').length})`,
            ],
            [
              'draft',
              isArabic
                ? `مسودة (${transfers.filter((t) => t.status === 'draft').length})`
                : `Draft (${transfers.filter((t) => t.status === 'draft').length})`,
            ],
            [
              'partially_received',
              isArabic
                ? `فروق استلام (${transfers.filter((t) => t.status === 'partially_received').length})`
                : `Discrepancies (${transfers.filter((t) => t.status === 'partially_received').length})`,
            ],
            [
              'received',
              isArabic
                ? `مستلمة (${transfers.filter((t) => t.status === 'received').length})`
                : `Received (${transfers.filter((t) => t.status === 'received').length})`,
            ],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatusFilter(key)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === key
                ? 'border-amber-800 bg-amber-800 text-white'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Transfer Cards */}
      <div className="space-y-4">
        {filteredTransfers.length === 0 ? (
          <Card>
            <p className="py-8 text-center text-sm text-stone-500">
              {isArabic ? 'لا توجد تحويلات ضمن هذا التصنيف.' : 'No transfers in this filter.'}
            </p>
          </Card>
        ) : (
          filteredTransfers.map((trf) => {
            const badge = STATUS_BADGE_MAP[trf.status] ?? {
              ar: trf.status,
              en: trf.status,
              tone: 'neutral' as const,
            };
            const isReceivingThis = receivingTransferId === trf.id;

            return (
              <Card key={trf.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-stone-900">
                        {trf.transfer_number}
                      </span>
                      <Badge tone={badge.tone}>{isArabic ? badge.ar : badge.en}</Badge>
                    </div>
                    <p className="mt-1 text-xs font-medium text-stone-700">
                      {trf.source_branch_name} ← {trf.destination_branch_name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {isArabic ? 'تاريخ الإنشاء:' : 'Created:'}{' '}
                      {formatKhartoumDateTime(trf.created_at, locale)}
                      {trf.dispatched_at && (
                        <>
                          {' · '}
                          {isArabic ? 'تاريخ الشحن:' : 'Dispatched:'}{' '}
                          {formatKhartoumDateTime(trf.dispatched_at, locale)}
                        </>
                      )}
                      {trf.received_at && (
                        <>
                          {' · '}
                          {isArabic ? 'تاريخ الاستلام:' : 'Received:'}{' '}
                          {formatKhartoumDateTime(trf.received_at, locale)}
                        </>
                      )}
                    </p>
                    {trf.notes && <p className="mt-1 text-xs text-stone-600">{trf.notes}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(trf.status === 'draft' || trf.status === 'approved') && (
                      <Button
                        disabled={submitting}
                        onClick={() => void handleDispatch(trf)}
                        className="h-9 px-3 text-xs"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {isArabic ? 'صرف وشحن (In-Transit)' : 'Dispatch (In-Transit)'}
                      </Button>
                    )}

                    {trf.status === 'in_transit' && !isReceivingThis && (
                      <Button
                        disabled={submitting}
                        onClick={() => openReceivePanel(trf)}
                        className="h-9 px-3 text-xs"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        {isArabic ? 'تسجيل الاستلام الفعلي' : 'Receive Shipment'}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Transfer Items Table */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-stone-600">
                        <th className="px-3 py-2 text-start font-semibold">
                          {isArabic ? 'المادة' : 'Material'}
                        </th>
                        <th className="px-3 py-2 text-end font-semibold">
                          {isArabic ? 'المطلوب' : 'Requested'}
                        </th>
                        <th className="px-3 py-2 text-end font-semibold">
                          {isArabic ? 'المرسل (بالأساس)' : 'Dispatched (Base)'}
                        </th>
                        <th className="px-3 py-2 text-end font-semibold">
                          {isArabic ? 'المستلم (بالأساس)' : 'Received (Base)'}
                        </th>
                        <th className="px-3 py-2 text-end font-semibold">
                          {isArabic ? 'قيمة الشحنة' : 'Value (SDG)'}
                        </th>
                        <th className="px-3 py-2 text-start font-semibold">
                          {isArabic ? 'حالة الفروقات' : 'Discrepancy'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {trf.items.map((item) => {
                        const mat = materialMap.get(item.raw_material_id);
                        const dBadge = DISCREPANCY_BADGE_MAP[item.discrepancy_status] ?? {
                          ar: item.discrepancy_status,
                          en: item.discrepancy_status,
                          tone: 'neutral' as const,
                        };
                        const missingBase = Math.max(
                          0,
                          item.base_dispatched_qty - item.base_received_qty,
                        );
                        const lossVal = missingBase * item.unit_cost;

                        return (
                          <tr key={item.id}>
                            <td className="px-3 py-2 font-semibold text-stone-900">
                              {mat?.name ?? item.raw_material_id}
                              {item.unit === 'sack' && item.actual_weight_kg && (
                                <span className="ms-1 text-[11px] font-normal text-stone-500">
                                  ({item.actual_weight_kg} kg)
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums">
                              {item.requested_qty} {item.unit}
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums">
                              {item.dispatched_qty > 0
                                ? `${item.dispatched_qty} ${item.unit} (${item.base_dispatched_qty} ${mat?.base_unit ?? ''})`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums">
                              {trf.status === 'received' || trf.status === 'partially_received'
                                ? `${item.received_qty} ${item.unit} (${item.base_received_qty} ${mat?.base_unit ?? ''})`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums font-medium">
                              {item.base_dispatched_qty > 0
                                ? formatSdgCurrency(item.base_dispatched_qty * item.unit_cost, locale)
                                : '—'}
                            </td>
                            <td className="px-3 py-2">
                              <div className="space-y-1">
                                <Badge tone={dBadge.tone}>{isArabic ? dBadge.ar : dBadge.en}</Badge>
                                {item.discrepancy_reason && (
                                  <p className="text-[11px] text-rose-700">
                                    {item.discrepancy_reason}
                                  </p>
                                )}
                                {item.discrepancy_status === 'pending_approval' && (
                                  <div className="mt-2 space-y-2 rounded-lg border border-rose-200 bg-rose-50/70 p-2">
                                    <p className="text-[11px] font-bold text-rose-900">
                                      <AlertTriangle className="me-1 inline h-3.5 w-3.5" />
                                      {isArabic
                                        ? `عجز ${missingBase} ${mat?.base_unit ?? ''} بقيمة ${formatSdgCurrency(lossVal, locale)}`
                                        : `Shortage ${missingBase} ${mat?.base_unit ?? ''} (${formatSdgCurrency(lossVal, locale)})`}
                                    </p>
                                    <input
                                      type="text"
                                      value={resolutionNotes[item.id] ?? ''}
                                      onChange={(e) =>
                                        setResolutionNotes((prev) => ({
                                          ...prev,
                                          [item.id]: e.target.value,
                                        }))
                                      }
                                      placeholder={
                                        isArabic ? 'ملاحظة قرار التسوية...' : 'Resolution notes...'
                                      }
                                      className="h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-[11px]"
                                    />
                                    <div className="flex flex-wrap gap-1.5">
                                      <Button
                                        disabled={submitting}
                                        onClick={() =>
                                          void handleResolveDiscrepancy(item.id, 'resolved_loss')
                                        }
                                        className="h-7 px-2.5 text-[11px]"
                                      >
                                        {isArabic
                                          ? 'اعتماد كفاقد نقل (transfer_loss)'
                                          : 'Post transfer_loss'}
                                      </Button>
                                      <Button
                                        variant="secondary"
                                        disabled={submitting}
                                        onClick={() =>
                                          void handleResolveDiscrepancy(item.id, 'resolved_returned')
                                        }
                                        className="h-7 px-2.5 text-[11px]"
                                      >
                                        {isArabic ? 'إرجاع للمصدر' : 'Return to Source'}
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Inline Receive Panel for In-Transit Transfers */}
                {isReceivingThis && (
                  <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/60 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-amber-950">
                        {isArabic
                          ? `تأكيد الاستلام الفعلي في ${trf.destination_branch_name}`
                          : `Confirm Physical Receipt at ${trf.destination_branch_name}`}
                      </p>
                      <Button
                        variant="ghost"
                        onClick={() => setReceivingTransferId(null)}
                        className="h-7 px-2 text-xs"
                      >
                        {isArabic ? 'إلغاء' : 'Cancel'}
                      </Button>
                    </div>

                    {trf.items.map((item) => {
                      const mat = materialMap.get(item.raw_material_id);
                      const entry = receiveInputs[item.raw_material_id] ?? {
                        receivedQty: String(item.dispatched_qty),
                        actualWeightKg: item.actual_weight_kg ? String(item.actual_weight_kg) : '',
                        reason: '',
                      };
                      const recQtyNum = Number(entry.receivedQty || 0);
                      const recBaseNum =
                        item.unit === 'sack'
                          ? recQtyNum === 0
                            ? 0
                            : Number(entry.actualWeightKg || 0)
                          : recQtyNum;
                      let discPreview: ReturnType<typeof computeTransferDiscrepancy> | null = null;
                      try {
                        if (recBaseNum >= 0 && recBaseNum <= item.base_dispatched_qty) {
                          discPreview = computeTransferDiscrepancy(
                            item.base_dispatched_qty,
                            recBaseNum,
                            item.unit_cost,
                          );
                        }
                      } catch {
                        discPreview = null;
                      }

                      return (
                        <div
                          key={item.id}
                          className="grid gap-3 rounded-lg border border-amber-200 bg-white p-3 md:grid-cols-12"
                        >
                          <div className="md:col-span-3">
                            <p className="text-xs font-bold text-stone-900">
                              {mat?.name ?? item.raw_material_id}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {isArabic ? 'المرسل:' : 'Dispatched:'} {item.dispatched_qty}{' '}
                              {item.unit} ({item.base_dispatched_qty} {mat?.base_unit ?? ''})
                            </p>
                          </div>

                          <div className="md:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                              {isArabic ? `المستلم (${item.unit})` : `Received (${item.unit})`}
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              max={item.dispatched_qty}
                              value={entry.receivedQty}
                              onChange={(e) =>
                                setReceiveInputs((prev) => ({
                                  ...prev,
                                  [item.raw_material_id]: {
                                    ...entry,
                                    receivedQty: e.target.value,
                                  },
                                }))
                              }
                              className="h-9 w-full rounded-lg border border-stone-300 px-2.5 text-xs tabular-nums"
                            />
                          </div>

                          {item.unit === 'sack' && (
                            <div className="md:col-span-3">
                              <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                                {isArabic ? 'الوزن الفعلي المستلم (كجم)' : 'Actual Weight Received (kg)'}
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max={item.actual_weight_kg ?? undefined}
                                value={entry.actualWeightKg}
                                onChange={(e) =>
                                  setReceiveInputs((prev) => ({
                                    ...prev,
                                    [item.raw_material_id]: {
                                      ...entry,
                                      actualWeightKg: e.target.value,
                                    },
                                  }))
                                }
                                className="h-9 w-full rounded-lg border border-stone-300 px-2.5 text-xs tabular-nums"
                              />
                            </div>
                          )}

                          <div className={item.unit === 'sack' ? 'md:col-span-4' : 'md:col-span-7'}>
                            <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                              {isArabic ? 'سبب الفرق (إلزامي عند العجز)' : 'Discrepancy Reason (if short)'}
                            </label>
                            <input
                              type="text"
                              value={entry.reason}
                              onChange={(e) =>
                                setReceiveInputs((prev) => ({
                                  ...prev,
                                  [item.raw_material_id]: {
                                    ...entry,
                                    reason: e.target.value,
                                  },
                                }))
                              }
                              placeholder={
                                isArabic ? 'مثال: تمزق جوال أثناء الشحن' : 'e.g. Torn sack in transit'
                              }
                              className="h-9 w-full rounded-lg border border-stone-300 px-2.5 text-xs"
                            />
                            {discPreview?.hasDiscrepancy && (
                              <p className="mt-1 text-[11px] font-semibold text-rose-700">
                                {isArabic
                                  ? `عجز متوقع: ${discPreview.discrepancyBaseQty} ${mat?.base_unit ?? ''} (${formatSdgCurrency(discPreview.lossValueSdg, locale)}) — سيُرفع لاعتماد الفروقات`
                                  : `Shortage: ${discPreview.discrepancyBaseQty} (${formatSdgCurrency(discPreview.lossValueSdg, locale)})`}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex justify-end gap-2">
                      <Button
                        disabled={submitting}
                        onClick={() => void handleConfirmReceive(trf)}
                        className="h-9 px-4 text-xs"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isArabic ? 'اعتماد الاستلام وتحديث المخزون' : 'Confirm Receipt & Update Stock'}
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
