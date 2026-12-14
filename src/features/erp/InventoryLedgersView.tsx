import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Boxes, ClipboardList, Plus, Wheat } from 'lucide-react';
import { BranchSelector } from '../../components/erp/BranchSelector';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import { round2 } from '../../domain/erpMath';
import { useAuth } from '../../services/auth/useAuth';
import {
  createRawMaterial,
  fetchPosContext,
  listInventorySnapshot,
  listRawMaterials,
  recordBreadWaste,
  recordInventoryAdjustment,
} from '../../services/erp/erpService';
import type { AppLocale } from '../../types/common';
import type {
  InputMaterialUnit,
  InventoryBalanceRow,
  InventoryMovementRow,
  ProductInventoryBalanceRow,
  ProductInventoryMovementRow,
  RawMaterialBaseUnit,
  RawMaterialCategory,
  RawMaterialRow,
} from '../../types/erp';
import { formatSdg } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface InventoryLedgersViewProps {
  locale: AppLocale;
}

const RAW_CATEGORIES: Array<{ value: RawMaterialCategory; ar: string; en: string }> = [
  { value: 'flour', ar: 'دقيق', en: 'Flour' },
  { value: 'yeast', ar: 'خميرة', en: 'Yeast' },
  { value: 'salt', ar: 'ملح', en: 'Salt' },
  { value: 'oil', ar: 'زيت', en: 'Oil' },
  { value: 'sugar', ar: 'سكر', en: 'Sugar' },
  { value: 'fuel', ar: 'وقود / غاز / كهرباء', en: 'Fuel' },
  { value: 'packaging', ar: 'تغليف', en: 'Packaging' },
  { value: 'other', ar: 'أخرى', en: 'Other' },
];

const BASE_UNITS: Array<{ value: RawMaterialBaseUnit; ar: string; en: string }> = [
  { value: 'kg', ar: 'كيلوجرام (kg)', en: 'Kilogram (kg)' },
  { value: 'g', ar: 'جرام (g)', en: 'Gram (g)' },
  { value: 'liter', ar: 'لتر (liter)', en: 'Liter (liter)' },
  { value: 'piece', ar: 'قطعة (piece)', en: 'Piece (piece)' },
];

export function InventoryLedgersView({ locale }: InventoryLedgersViewProps) {
  const isArabic = locale === 'ar';
  const { access, hasPermission } = useAuth();
  const organizationId = access?.activeOrganization?.id ?? '';
  const branches = useMemo(() => access?.accessibleBranches ?? [], [access?.accessibleBranches]);

  const [selectedBranchId, setSelectedBranchId] = useState(branches[0]?.id ?? '');
  const activeBranchId = branches.some((b) => b.id === selectedBranchId)
    ? selectedBranchId
    : (branches[0]?.id ?? '');

  const [tab, setTab] = useState<'raw' | 'bread' | 'ledgers'>('raw');
  const [rawMaterials, setRawMaterials] = useState<RawMaterialRow[]>([]);
  const [rawBalances, setRawBalances] = useState<InventoryBalanceRow[]>([]);
  const [rawMovements, setRawMovements] = useState<InventoryMovementRow[]>([]);
  const [breadBalances, setBreadBalances] = useState<ProductInventoryBalanceRow[]>([]);
  const [breadMovements, setBreadMovements] = useState<ProductInventoryMovementRow[]>([]);
  const [breadProductId, setBreadProductId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // New raw material form
  const [matCode, setMatCode] = useState('');
  const [matName, setMatName] = useState('');
  const [matCategory, setMatCategory] = useState<RawMaterialCategory>('flour');
  const [matBaseUnit, setMatBaseUnit] = useState<RawMaterialBaseUnit>('kg');
  const [matRequiresWeight, setMatRequiresWeight] = useState(false);
  const [matReorder, setMatReorder] = useState('50');

  // Raw adjustment form
  const [adjMaterialId, setAdjMaterialId] = useState('');
  const [adjType, setAdjType] = useState<'opening' | 'waste_out' | 'adjustment_in' | 'adjustment_out'>('waste_out');
  const [adjQty, setAdjQty] = useState('');
  const [adjUnit, setAdjUnit] = useState<InputMaterialUnit>('kg');
  const [adjActualKg, setAdjActualKg] = useState('');
  const [adjUnitCost, setAdjUnitCost] = useState('0');
  const [adjNotes, setAdjNotes] = useState('');

  // Bread waste / adjustment form
  const [breadType, setBreadType] = useState<'stale_waste_out' | 'adjustment_in' | 'adjustment_out' | 'opening'>('stale_waste_out');
  const [breadQty, setBreadQty] = useState('');
  const [breadNotes, setBreadNotes] = useState('');

  const canAdjust = hasPermission('inventory:adjust');
  const canManageCatalog = hasPermission('org:manage') || hasPermission('inventory:adjust');

  const refreshData = useCallback(async () => {
    if (!organizationId || !activeBranchId) return;
    setLoading(true);
    try {
      const [mats, snap, posCtx] = await Promise.all([
        listRawMaterials(organizationId),
        listInventorySnapshot(organizationId, activeBranchId),
        fetchPosContext(organizationId, activeBranchId),
      ]);
      setRawMaterials(mats);
      setRawBalances(snap.rawBalances);
      setRawMovements(snap.rawMovements);
      setBreadBalances(snap.breadBalances);
      setBreadMovements(snap.breadMovements);
      setBreadProductId(posCtx.products[0]?.id ?? '');
      setAdjMaterialId((prev) => {
        if (prev) return prev;
        const first = mats[0];
        if (first) {
          setAdjUnit(first.base_unit as InputMaterialUnit);
          return first.id;
        }
        return '';
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تحميل بيانات المخزون.' : 'Failed to load inventory.',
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

  const rawMap = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m])), [rawMaterials]);
  const balanceByMat = useMemo(
    () => new Map(rawBalances.map((b) => [b.raw_material_id, b])),
    [rawBalances],
  );

  const totalRawStockValue = useMemo(
    () =>
      round2(
        rawBalances.reduce(
          (sum, b) => sum + Number(b.current_qty) * Number(b.avg_unit_cost),
          0,
        ),
      ),
    [rawBalances],
  );

  const primaryBreadBalance = breadBalances[0] ?? null;
  const lowStockCount = useMemo(
    () =>
      rawMaterials.filter((m) => {
        const bal = balanceByMat.get(m.id);
        const qty = Number(bal?.current_qty ?? 0);
        const reorder = Number(bal?.reorder_level ?? m.reorder_level_default);
        return qty <= reorder;
      }).length,
    [rawMaterials, balanceByMat],
  );

  const handleCreateMaterial = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      await createRawMaterial({
        organizationId,
        code: matCode,
        name: matName,
        category: matCategory,
        baseUnit: matBaseUnit,
        requiresActualWeight: matRequiresWeight,
        reorderLevelDefault: Number(matReorder) || 0,
      });
      setMatCode('');
      setMatName('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تمت إضافة المادة الخام للكتالوج بنجاح.' : 'Raw material added.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر إضافة المادة الخام.' : 'Failed to create material.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRawAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranchId || !adjMaterialId) return;
    setFeedback(null);
    setBusy(true);
    try {
      await recordInventoryAdjustment({
        organizationId,
        branchId: activeBranchId,
        rawMaterialId: adjMaterialId,
        movementType: adjType,
        inputQty: Number(adjQty) || 0,
        inputUnit: adjUnit,
        actualWeightKg: adjUnit === 'sack' ? Number(adjActualKg) || null : null,
        unitCost: Number(adjUnitCost) || 0,
        notes: adjNotes,
      });
      setAdjQty('');
      setAdjNotes('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم قيد حركة مخزون المواد الخام وتحديث الرصيد.' : 'Raw inventory movement recorded.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر قيد الحركة.' : 'Adjustment failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBreadMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranchId || !breadProductId) return;
    setFeedback(null);
    setBusy(true);
    try {
      await recordBreadWaste({
        organizationId,
        branchId: activeBranchId,
        productId: breadProductId,
        movementType: breadType,
        quantity: Number(breadQty) || 0,
        notes: breadNotes,
      });
      setBreadQty('');
      setBreadNotes('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم تحديث مخزون العيش البلدي وتسجيل القيد في الدفتر.' : 'Finished bread stock movement recorded.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تسجيل حركة الخبز.' : 'Bread movement failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <BranchSelector
        locale={locale}
        branches={branches}
        selectedBranchId={activeBranchId}
        onSelectBranch={setSelectedBranchId}
        rightSlot={
          <div className="flex items-center gap-1 rounded-lg bg-stone-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('raw')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'raw' ? 'bg-amber-800 text-white' : 'text-stone-700 hover:bg-white'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" />
              {isArabic ? 'المواد الخام' : 'Raw Materials'}
            </button>
            <button
              type="button"
              onClick={() => setTab('bread')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'bread' ? 'bg-amber-800 text-white' : 'text-stone-700 hover:bg-white'
              }`}
            >
              <Wheat className="h-3.5 w-3.5" />
              {isArabic ? 'العيش الجاهز' : 'Finished Bread'}
            </button>
            <button
              type="button"
              onClick={() => setTab('ledgers')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'ledgers' ? 'bg-amber-800 text-white' : 'text-stone-700 hover:bg-white'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              {isArabic ? 'دفاتر الحركات' : 'Ledgers'}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'قيمة مخزون المواد الخام' : 'Raw Stock Value'}
          </p>
          <p className="mt-1.5 text-xl font-bold text-stone-900 tabular-nums">
            {formatSdg(totalRawStockValue)}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'رصيد العيش البلدي الجاهز للبيع' : 'Sellable Baladi Bread'}
          </p>
          <p
            className={`mt-1.5 text-xl font-bold tabular-nums ${
              Number(primaryBreadBalance?.current_qty ?? 0) < 0 ? 'text-rose-700' : 'text-stone-900'
            }`}
          >
            {Number(primaryBreadBalance?.current_qty ?? 0).toLocaleString(
              isArabic ? 'ar-SD' : 'en-US',
            )}{' '}
            <span className="text-sm font-medium text-stone-500">
              {isArabic ? 'رغيفة' : 'loaves'}
            </span>
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'مواد تحت حد إعادة الطلب' : 'Low Stock Alerts'}
          </p>
          <p
            className={`mt-1.5 text-xl font-bold tabular-nums ${
              lowStockCount > 0 ? 'text-amber-800' : 'text-emerald-700'
            }`}
          >
            {lowStockCount}
          </p>
        </Card>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'raw' && (
        <div className="space-y-6">
          <Card
            title={isArabic ? 'أرصدة المواد الخام بالفرع (متوسط التكلفة المرجح)' : 'Raw Material Balances'}
            subtitle={
              isArabic
                ? 'لا يُسمح باستخدام "جوال" كوحدة أساس؛ كافة الأرصدة محفوظة بوحدات قياس دقيقة (kg / g / liter / piece).'
                : '"Sack" is forbidden as a base unit; all balances are normalized to kg / g / liter / piece.'
            }
          >
            {loading ? (
              <p className="text-xs text-stone-500">{isArabic ? 'جاري التحميل...' : 'Loading...'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs text-stone-500">
                      <th className="py-2.5 pe-3 text-start font-semibold">{isArabic ? 'المادة' : 'Material'}</th>
                      <th className="py-2.5 pe-3 text-start font-semibold">{isArabic ? 'الوحدة الأساسية' : 'Base Unit'}</th>
                      <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'الرصيد الحالي' : 'On Hand'}</th>
                      <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'حد الطلب' : 'Reorder'}</th>
                      <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'متوسط التكلفة' : 'Avg Cost'}</th>
                      <th className="py-2.5 text-end font-semibold">{isArabic ? 'إجمالي القيمة' : 'Total Value'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {rawMaterials.map((m) => {
                      const bal = balanceByMat.get(m.id);
                      const qty = Number(bal?.current_qty ?? 0);
                      const avg = Number(bal?.avg_unit_cost ?? 0);
                      const reorder = Number(bal?.reorder_level ?? m.reorder_level_default);
                      const isLow = qty <= reorder;
                      return (
                        <tr key={m.id}>
                          <td className="py-3 pe-3">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-stone-900">{m.name}</span>
                              {isLow && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  {isArabic ? 'منخفض' : 'Low'}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-stone-500">
                              {m.code} · {m.category}
                            </p>
                          </td>
                          <td className="py-3 pe-3 text-xs font-medium text-stone-700">{m.base_unit}</td>
                          <td className="py-3 pe-3 text-end font-bold text-stone-900">{qty}</td>
                          <td className="py-3 pe-3 text-end text-stone-500">{reorder}</td>
                          <td className="py-3 pe-3 text-end text-stone-700">
                            {formatSdg(avg)} / {m.base_unit}
                          </td>
                          <td className="py-3 text-end font-bold text-stone-900">
                            {formatSdg(round2(qty * avg))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {canAdjust && (
              <Card
                title={isArabic ? 'تسوية أو هالك مواد خام' : 'Raw Material Adjustment / Waste'}
                subtitle={
                  isArabic
                    ? 'تُقيد كل تسوية كحركة غير قابلة للتعديل في دفتر المخزون.'
                    : 'Every adjustment appends an immutable ledger row.'
                }
              >
                <form onSubmit={(e) => void handleRawAdjustment(e)} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FieldWrapper label={isArabic ? 'المادة الخام' : 'Material'}>
                      <select
                        required
                        value={adjMaterialId}
                        onChange={(e) => {
                          setAdjMaterialId(e.target.value);
                          const mat = rawMap.get(e.target.value);
                          if (mat) setAdjUnit(mat.base_unit as InputMaterialUnit);
                        }}
                        className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900"
                      >
                        {rawMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.base_unit})
                          </option>
                        ))}
                      </select>
                    </FieldWrapper>

                    <FieldWrapper label={isArabic ? 'نوع الحركة' : 'Movement Type'}>
                      <select
                        value={adjType}
                        onChange={(e) =>
                          setAdjType(
                            e.target.value as 'opening' | 'waste_out' | 'adjustment_in' | 'adjustment_out',
                          )
                        }
                        className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900"
                      >
                        <option value="waste_out">{isArabic ? 'تالف / هالك مواد خام (-)' : 'Raw Waste Out (-)'}</option>
                        <option value="adjustment_out">{isArabic ? 'تسوية جرد بالنقص (-)' : 'Adjustment Out (-)'}</option>
                        <option value="adjustment_in">{isArabic ? 'تسوية جرد بالزيادة (+)' : 'Adjustment In (+)'}</option>
                        <option value="opening">{isArabic ? 'رصيد افتتاحي (+)' : 'Opening Balance (+)'}</option>
                      </select>
                    </FieldWrapper>

                    <FieldWrapper label={isArabic ? 'الكمية' : 'Quantity'}>
                      <TextInput
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        value={adjQty}
                        onChange={(e) => setAdjQty(e.target.value)}
                      />
                    </FieldWrapper>

                    <FieldWrapper label={isArabic ? 'الوحدة' : 'Unit'}>
                      <select
                        value={adjUnit}
                        onChange={(e) => setAdjUnit(e.target.value as InputMaterialUnit)}
                        className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900"
                      >
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                        <option value="liter">liter</option>
                        <option value="ml">ml</option>
                        <option value="piece">piece</option>
                        <option value="sack">{isArabic ? 'sack (جوال)' : 'sack'}</option>
                      </select>
                    </FieldWrapper>

                    {adjUnit === 'sack' && (
                      <FieldWrapper label={isArabic ? 'الوزن الفعلي (كجم)' : 'Actual Weight (kg)'}>
                        <TextInput
                          type="number"
                          step="0.001"
                          min="0.001"
                          required
                          value={adjActualKg}
                          onChange={(e) => setAdjActualKg(e.target.value)}
                        />
                      </FieldWrapper>
                    )}

                    {(adjType === 'opening' || adjType === 'adjustment_in') && (
                      <FieldWrapper label={isArabic ? 'تكلفة الوحدة الأساسية (SDG)' : 'Base Unit Cost (SDG)'}>
                        <TextInput
                          type="number"
                          step="0.01"
                          min="0"
                          value={adjUnitCost}
                          onChange={(e) => setAdjUnitCost(e.target.value)}
                        />
                      </FieldWrapper>
                    )}
                  </div>

                  <FieldWrapper label={isArabic ? 'سبب التسوية / الهالك' : 'Reason / Notes'}>
                    <TextInput
                      required
                      value={adjNotes}
                      onChange={(e) => setAdjNotes(e.target.value)}
                      placeholder={isArabic ? 'مثال: تلف بسبب الرطوبة أو جرد نهاية اليوم' : 'Reason'}
                    />
                  </FieldWrapper>

                  <Button type="submit" disabled={busy}>
                    {isArabic ? 'تسجيل الحركة في الدفتر' : 'Record Stock Movement'}
                  </Button>
                </form>
              </Card>
            )}

            {canManageCatalog && (
              <Card
                title={isArabic ? 'إضافة مادة خام للكتالوج' : 'Add Raw Material'}
                subtitle={
                  isArabic
                    ? 'الوحدة الأساسية محصورة في kg / g / liter / piece (يُمنع sack كوحدة أساس).'
                    : 'Base unit strictly limited to kg / g / liter / piece.'
                }
              >
                <form onSubmit={(e) => void handleCreateMaterial(e)} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FieldWrapper label={isArabic ? 'الرمز' : 'Code'}>
                      <TextInput
                        required
                        value={matCode}
                        onChange={(e) => setMatCode(e.target.value)}
                        placeholder="MAT-OIL"
                      />
                    </FieldWrapper>
                    <FieldWrapper label={isArabic ? 'اسم المادة' : 'Material Name'}>
                      <TextInput
                        required
                        value={matName}
                        onChange={(e) => setMatName(e.target.value)}
                        placeholder={isArabic ? 'مثال: زيت طعام' : 'Cooking Oil'}
                      />
                    </FieldWrapper>
                    <FieldWrapper label={isArabic ? 'التصنيف' : 'Category'}>
                      <select
                        value={matCategory}
                        onChange={(e) => setMatCategory(e.target.value as RawMaterialCategory)}
                        className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900"
                      >
                        {RAW_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {isArabic ? c.ar : c.en}
                          </option>
                        ))}
                      </select>
                    </FieldWrapper>
                    <FieldWrapper label={isArabic ? 'الوحدة الأساسية' : 'Base Unit'}>
                      <select
                        value={matBaseUnit}
                        onChange={(e) => setMatBaseUnit(e.target.value as RawMaterialBaseUnit)}
                        className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900"
                      >
                        {BASE_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>
                            {isArabic ? u.ar : u.en}
                          </option>
                        ))}
                      </select>
                    </FieldWrapper>
                    <FieldWrapper label={isArabic ? 'حد إعادة الطلب الافتراضي' : 'Default Reorder Level'}>
                      <TextInput
                        type="number"
                        step="0.001"
                        min="0"
                        value={matReorder}
                        onChange={(e) => setMatReorder(e.target.value)}
                      />
                    </FieldWrapper>
                    <div className="flex items-end pb-2">
                      <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
                        <input
                          type="checkbox"
                          checked={matRequiresWeight}
                          onChange={(e) => setMatRequiresWeight(e.target.checked)}
                          className="h-4 w-4 rounded border-stone-300 accent-amber-800"
                        />
                        {isArabic ? 'تُشترى بالجوال (تتطلب وزناً فعلياً)' : 'Purchased in sacks (weight required)'}
                      </label>
                    </div>
                  </div>
                  <Button type="submit" disabled={busy}>
                    <Plus className="h-3.5 w-3.5" />
                    {isArabic ? 'حفظ المادة الخام' : 'Add Material'}
                  </Button>
                </form>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === 'bread' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card
            title={isArabic ? 'رصيد العيش البلدي (المنتج النهائي)' : 'Finished Baladi Bread Stock'}
            subtitle={
              isArabic
                ? 'يزداد عند ترحيل دفعات الإنتاج وينقص فورياً مع كل عملية بيع في نقطة البيع أو تسجيل عيش بايت.'
                : 'Increases on production posting and decrements on POS sales or stale bread waste.'
            }
          >
            {primaryBreadBalance ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                    <p className="text-xs text-stone-500">{isArabic ? 'الرصيد المتاح' : 'Available Loaves'}</p>
                    <p className="mt-1 text-2xl font-bold text-stone-900 tabular-nums">
                      {primaryBreadBalance.current_qty}
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                    <p className="text-xs text-stone-500">{isArabic ? 'متوسط تكلفة الرغيفة' : 'Avg Loaf Cost'}</p>
                    <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
                      {formatSdg(primaryBreadBalance.avg_unit_cost)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-stone-100 pt-3 text-xs text-stone-600 tabular-nums">
                  <span>
                    {isArabic ? 'الرصيد الافتتاحي:' : 'Opening:'}{' '}
                    <strong className="text-stone-900">{primaryBreadBalance.opening_qty}</strong>
                  </span>
                  <span>
                    {isArabic ? 'إجمالي الوارد (إنتاج/تسوية):' : 'Total In:'}{' '}
                    <strong className="text-emerald-700">{primaryBreadBalance.in_qty}</strong>
                  </span>
                  <span>
                    {isArabic ? 'إجمالي المنصرف (بيع/بايت):' : 'Total Out:'}{' '}
                    <strong className="text-stone-900">{primaryBreadBalance.out_qty}</strong>
                  </span>
                </div>
                {Number(primaryBreadBalance.current_qty) < 0 && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                    {isArabic
                      ? 'تنبيه: مخزون العيش سالب بسبب مبيعات سابقة قبل ترحيل الإنتاج. يرجى ترحيل دفعة الإنتاج أو التسوية.'
                      : 'Alert: Finished bread stock is negative. Post pending production batches or adjust stock.'}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-stone-500">
                {isArabic ? 'لا يوجد رصيد مسجل للعيش البلدي بعد.' : 'No finished bread stock recorded yet.'}
              </p>
            )}
          </Card>

          {canAdjust && (
            <Card
              title={isArabic ? 'تسجيل عيش بايت / تالف أو تسوية' : 'Record Stale Bread Waste / Adjustment'}
              subtitle={
                isArabic
                  ? 'تكلفة العيش البايت تُحسب بسعر متوسط تكلفة الرغيفة وتظهر منفصلة في قائمة الأرباح والخسائر.'
                  : 'Stale waste is valued at average loaf cost and reported separately on Branch P&L.'
              }
            >
              <form onSubmit={(e) => void handleBreadMovement(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrapper label={isArabic ? 'نوع الحركة' : 'Movement Type'}>
                    <select
                      value={breadType}
                      onChange={(e) =>
                        setBreadType(
                          e.target.value as 'stale_waste_out' | 'adjustment_in' | 'adjustment_out' | 'opening',
                        )
                      }
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900"
                    >
                      <option value="stale_waste_out">{isArabic ? 'عيش بايت / تالف (-)' : 'Stale Waste Out (-)'}</option>
                      <option value="adjustment_out">{isArabic ? 'تسوية جرد بالنقص (-)' : 'Adjustment Out (-)'}</option>
                      <option value="adjustment_in">{isArabic ? 'تسوية جرد بالزيادة (+)' : 'Adjustment In (+)'}</option>
                      <option value="opening">{isArabic ? 'رصيد افتتاحي (+)' : 'Opening (+)'}</option>
                    </select>
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'عدد الأرغفة' : 'Loaves Count'}>
                    <TextInput
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={breadQty}
                      onChange={(e) => setBreadQty(e.target.value)}
                      placeholder="15"
                    />
                  </FieldWrapper>
                </div>
                <FieldWrapper label={isArabic ? 'ملاحظات' : 'Notes'}>
                  <TextInput
                    required
                    value={breadNotes}
                    onChange={(e) => setBreadNotes(e.target.value)}
                    placeholder={isArabic ? 'مثال: متبقي نهاية الوردية المسائية' : 'End-of-shift stale loaves'}
                  />
                </FieldWrapper>
                <Button type="submit" disabled={busy || !breadProductId}>
                  {isArabic ? 'قيد حركة العيش' : 'Record Bread Movement'}
                </Button>
              </form>
            </Card>
          )}
        </div>
      )}

      {tab === 'ledgers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title={isArabic ? 'دفتر حركات المواد الخام (Append-Only)' : 'Raw Inventory Ledger'}>
            {rawMovements.length === 0 ? (
              <p className="text-xs text-stone-500">{isArabic ? 'لا توجد حركات بعد.' : 'No movements yet.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pe-2 text-start">{isArabic ? 'المادة والنوع' : 'Material & Type'}</th>
                      <th className="py-2 pe-2 text-end">{isArabic ? 'الكمية الأساسية' : 'Base Qty'}</th>
                      <th className="py-2 text-end">{isArabic ? 'التكلفة' : 'Cost'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {rawMovements.slice(0, 30).map((m) => {
                      const delta = round2(Number(m.balance_after) - Number(m.balance_before));
                      const totalCost = round2(Number(m.quantity) * Number(m.unit_cost));
                      return (
                        <tr key={m.id}>
                          <td className="py-2 pe-2">
                            <p className="font-semibold text-stone-900">
                              {rawMap.get(m.raw_material_id)?.name ?? m.raw_material_id}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {m.movement_type} · {formatKhartoumDateTime(m.created_at, locale)}
                            </p>
                          </td>
                          <td
                            className={`py-2 pe-2 text-end font-bold ${
                              delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {delta > 0 ? '+' : ''}
                            {delta} {rawMap.get(m.raw_material_id)?.base_unit ?? ''}
                          </td>
                          <td className="py-2 text-end text-stone-700">{formatSdg(totalCost)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title={isArabic ? 'دفتر حركات العيش الجاهز (Append-Only)' : 'Finished Bread Ledger'}>
            {breadMovements.length === 0 ? (
              <p className="text-xs text-stone-500">{isArabic ? 'لا توجد حركات بعد.' : 'No movements yet.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pe-2 text-start">{isArabic ? 'النوع والتوقيت' : 'Type & Time'}</th>
                      <th className="py-2 pe-2 text-end">{isArabic ? 'الأرغفة' : 'Loaves'}</th>
                      <th className="py-2 text-end">{isArabic ? 'القيمة' : 'Cost Value'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {breadMovements.slice(0, 30).map((m) => {
                      const delta = Number(m.balance_after) - Number(m.balance_before);
                      const totalCost = round2(Number(m.quantity) * Number(m.unit_cost));
                      return (
                        <tr key={m.id}>
                          <td className="py-2 pe-2">
                            <p className="font-semibold text-stone-900">{m.movement_type}</p>
                            <p className="text-[11px] text-stone-500">
                              {formatKhartoumDateTime(m.created_at, locale)}
                              {m.notes ? ` · ${m.notes}` : ''}
                            </p>
                          </td>
                          <td
                            className={`py-2 pe-2 text-end font-bold ${
                              delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {delta > 0 ? '+' : ''}
                            {delta}
                          </td>
                          <td className="py-2 text-end text-stone-700">{formatSdg(totalCost)}</td>
                        </tr>
                      );
                    })}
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
