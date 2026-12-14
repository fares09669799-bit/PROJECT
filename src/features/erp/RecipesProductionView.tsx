import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, Flame, Plus, Trash2 } from 'lucide-react';
import { BranchSelector } from '../../components/erp/BranchSelector';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import {
  computeProductionBatchCost,
  round3,
  scaleRecipeBomToLoaves,
} from '../../domain/erpMath';
import { useAuth } from '../../services/auth/useAuth';
import {
  createDraftProductionBatch,
  createRecipe,
  fetchPosContext,
  listInventorySnapshot,
  listProductionBatches,
  listRawMaterials,
  listRecipes,
  postProductionBatch,
} from '../../services/erp/erpService';
import type { AppLocale } from '../../types/common';
import type {
  InventoryBalanceRow,
  ProductionBatchWithItems,
  RawMaterialBaseUnit,
  RawMaterialRow,
  RecipeMaterialUnit,
  RecipeWithItems,
} from '../../types/erp';
import { formatSdg } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface RecipesProductionViewProps {
  locale: AppLocale;
}

interface RecipeDraftLine {
  id: string;
  rawMaterialId: string;
  theoreticalQty: string;
  unit: RecipeMaterialUnit;
}

export function RecipesProductionView({ locale }: RecipesProductionViewProps) {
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

  const [tab, setTab] = useState<'production' | 'recipes'>('production');
  const [recipes, setRecipes] = useState<RecipeWithItems[]>([]);
  const [batches, setBatches] = useState<ProductionBatchWithItems[]>([]);
  const [rawMaterials, setRawMaterials] = useState<RawMaterialRow[]>([]);
  const [rawBalances, setRawBalances] = useState<InventoryBalanceRow[]>([]);
  const [breadProductId, setBreadProductId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // Production batch form
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [producedLoaves, setProducedLoaves] = useState('500');
  const [damagedLoaves, setDamagedLoaves] = useState('10');
  const [batchNotes, setBatchNotes] = useState('');
  const [actualOverrides, setActualOverrides] = useState<Record<string, string>>({});

  // New recipe form
  const [recipeName, setRecipeName] = useState('');
  const [standardOutput, setStandardOutput] = useState('500');
  const [recipeLines, setRecipeLines] = useState<RecipeDraftLine[]>([]);

  const canManageProduction = hasPermission('production:manage');
  const canManageRecipes = hasPermission('pricing:manage') || hasPermission('org:manage');

  const refreshData = useCallback(async () => {
    if (!organizationId || !activeBranchId) return;
    setLoading(true);
    try {
      const [recs, bts, mats, inv, posCtx] = await Promise.all([
        listRecipes(organizationId),
        listProductionBatches(organizationId, activeBranchId),
        listRawMaterials(organizationId),
        listInventorySnapshot(organizationId, activeBranchId),
        fetchPosContext(organizationId, activeBranchId),
      ]);
      setRecipes(recs);
      setBatches(bts);
      setRawMaterials(mats);
      setRawBalances(inv.rawBalances);
      setBreadProductId(posCtx.products[0]?.id ?? '');
      setSelectedRecipeId((prev) => prev || recs.find((r) => r.is_active)?.id || recs[0]?.id || '');
      setRecipeLines((prev) => {
        const first = mats[0];
        if (prev.length > 0 || !first) return prev;
        return [
          {
            id: 'rec-line-1',
            rawMaterialId: first.id,
            theoreticalQty: '50',
            unit: first.base_unit as RecipeMaterialUnit,
          },
        ];
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تحميل بيانات الإنتاج.' : 'Failed to load production.',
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
  const balanceMap = useMemo(
    () => new Map(rawBalances.map((b) => [b.raw_material_id, b])),
    [rawBalances],
  );

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) ?? null,
    [recipes, selectedRecipeId],
  );

  const scaledPreview = useMemo(() => {
    const produced = Math.max(1, Math.floor(Number(producedLoaves) || 0));
    const damaged = Math.max(0, Math.floor(Number(damagedLoaves) || 0));
    if (!selectedRecipe) {
      return { lines: [], cost: null };
    }
    const baseItems = selectedRecipe.items
      .map((item) => {
        const mat = rawMap.get(item.raw_material_id);
        if (!mat) return null;
        return {
          raw_material_id: item.raw_material_id,
          theoretical_qty: Number(item.theoretical_qty),
          unit: item.unit as RecipeMaterialUnit,
          base_unit: mat.base_unit as RawMaterialBaseUnit,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (baseItems.length === 0) {
      return { lines: [], cost: null };
    }

    const scaled = scaleRecipeBomToLoaves(
      selectedRecipe.standard_output_loaves,
      produced,
      baseItems,
    );

    const lines = scaled.map((row) => {
      const mat = rawMap.get(row.raw_material_id);
      const bal = balanceMap.get(row.raw_material_id);
      const avgUnitCost = Number(bal?.avg_unit_cost ?? 0);
      const actualStr = actualOverrides[row.raw_material_id];
      const actualQty =
        actualStr !== undefined && actualStr !== ''
          ? Math.max(0, Number(actualStr) || 0)
          : row.theoretical_qty;
      const varianceQty = round3(actualQty - row.theoretical_qty);
      return {
        rawMaterialId: row.raw_material_id,
        materialName: mat?.name ?? row.raw_material_id,
        baseUnit: mat?.base_unit ?? 'kg',
        availableQty: Number(bal?.current_qty ?? 0),
        avgUnitCost,
        theoreticalQty: row.theoretical_qty,
        actualQty,
        varianceQty,
      };
    });

    const cost =
      produced > damaged
        ? computeProductionBatchCost({
            producedLoaves: produced,
            damagedLoaves: damaged,
            items: lines.map((l) => ({
              raw_material_id: l.rawMaterialId,
              theoretical_qty: l.theoreticalQty,
              actual_qty: l.actualQty,
              avg_unit_cost: l.avgUnitCost,
            })),
          })
        : null;

    return { lines, cost };
  }, [selectedRecipe, producedLoaves, damagedLoaves, rawMap, balanceMap, actualOverrides]);

  const handleCreateBatch = async (e: FormEvent, postImmediately: boolean) => {
    e.preventDefault();
    if (!activeBranch || !selectedRecipe) return;
    setFeedback(null);
    const produced = Math.floor(Number(producedLoaves) || 0);
    const damaged = Math.floor(Number(damagedLoaves) || 0);
    if (produced <= 0 || damaged < 0 || damaged >= produced) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'تأكد أن عدد الأرغفة المنتجة موجب وأن التالف أقل من المنتج.'
          : 'Produced loaves must be positive and damaged loaves must be less than produced.',
      });
      return;
    }

    setBusy(true);
    try {
      const batch = await createDraftProductionBatch({
        organizationId,
        bakeryId: activeBranch.bakery_id,
        branchId: activeBranch.id,
        branchCode: activeBranch.code,
        userId,
        recipeId: selectedRecipe.id,
        producedLoaves: produced,
        damagedLoaves: damaged,
        notes: batchNotes,
        items: scaledPreview.lines.map((l) => ({
          rawMaterialId: l.rawMaterialId,
          theoreticalQty: l.theoreticalQty,
          actualQty: l.actualQty,
        })),
      });

      if (postImmediately) {
        await postProductionBatch(batch.id);
        setFeedback({
          tone: 'success',
          text: isArabic
            ? `تم ترحيل دفعة الإنتاج ${batch.batch_number} وخصم المواد الخام وإضافة ${produced - damaged} رغيفة لمخزون العيش الجاهز.`
            : `Posted batch ${batch.batch_number}: deducted raw stock and added ${produced - damaged} sellable loaves.`,
        });
      } else {
        setFeedback({
          tone: 'success',
          text: isArabic
            ? `تم حفظ مسودة دفعة الإنتاج ${batch.batch_number}.`
            : `Saved draft batch ${batch.batch_number}.`,
        });
      }
      setBatchNotes('');
      setActualOverrides({});
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر حفظ دفعة الإنتاج.' : 'Production batch failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePostExistingBatch = async (batch: ProductionBatchWithItems) => {
    setFeedback(null);
    setBusy(true);
    try {
      await postProductionBatch(batch.id);
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تم ترحيل الدفعة ${batch.batch_number} وتحديث المخزون المزدوج.`
          : `Posted batch ${batch.batch_number} and updated dual inventory.`,
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر ترحيل الدفعة.' : 'Posting failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRecipe = async (e: FormEvent) => {
    e.preventDefault();
    if (!breadProductId || recipeLines.length === 0) return;
    setFeedback(null);
    setBusy(true);
    try {
      await createRecipe({
        organizationId,
        userId,
        productId: breadProductId,
        name: recipeName,
        standardOutputLoaves: Math.max(1, Math.floor(Number(standardOutput) || 500)),
        items: recipeLines.map((l) => ({
          rawMaterialId: l.rawMaterialId,
          theoreticalQty: Number(l.theoreticalQty) || 0,
          unit: l.unit,
        })),
      });
      setRecipeName('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم إنشاء الوصفة القياسية بنجاح.' : 'Recipe BOM created.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر إنشاء الوصفة.' : 'Failed to create recipe.',
      });
    } finally {
      setBusy(false);
    }
  };

  const postedBatches = useMemo(
    () => batches.filter((b) => b.status === 'posted'),
    [batches],
  );
  const totalSellableProduced = useMemo(
    () => postedBatches.reduce((sum, b) => sum + Number(b.sellable_loaves), 0),
    [postedBatches],
  );
  const avgLoafCostAcrossBatches = useMemo(() => {
    const totalCost = postedBatches.reduce((sum, b) => sum + Number(b.total_material_cost), 0);
    return totalSellableProduced > 0 ? totalCost / totalSellableProduced : 0;
  }, [postedBatches, totalSellableProduced]);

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
              onClick={() => setTab('production')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'production' ? 'bg-amber-800 text-white' : 'text-stone-700 hover:bg-white'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              {isArabic ? 'دفعات الإنتاج' : 'Production Batches'}
            </button>
            <button
              type="button"
              onClick={() => setTab('recipes')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'recipes' ? 'bg-amber-800 text-white' : 'text-stone-700 hover:bg-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              {isArabic ? 'الوصفات القياسية (BOM)' : 'Recipes (BOM)'}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'الأرغفة الصالحة المنتجة (المرحّلة)' : 'Sellable Loaves Produced'}
          </p>
          <p className="mt-1.5 text-xl font-bold text-stone-900 tabular-nums">
            {totalSellableProduced.toLocaleString(isArabic ? 'ar-SD' : 'en-US')}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'متوسط تكلفة الرغيفة' : 'Average Loaf Cost'}
          </p>
          <p className="mt-1.5 text-xl font-bold text-amber-900 tabular-nums">
            {formatSdg(avgLoafCostAcrossBatches)}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'الوصفات النشطة' : 'Active Recipes'}
          </p>
          <p className="mt-1.5 text-xl font-bold text-stone-900 tabular-nums">
            {recipes.filter((r) => r.is_active).length}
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

      {tab === 'production' && (
        <div className="space-y-6">
          {canManageProduction && (
            <Card
              title={isArabic ? 'تسجيل دفعة إنتاج جديدة (مقارنة النظري بالفعلي)' : 'Record Production Batch'}
              subtitle={
                isArabic
                  ? 'يحسب الاستهلاك النظري تلقائياً من الوصفة ويتيح تعديل الكميات الفعلية لكشف الهدر وحساب تكلفة الرغيفة.'
                  : 'Automatically scales theoretical BOM usage and tracks actual consumption variance and loaf unit cost.'
              }
            >
              <form onSubmit={(e) => void handleCreateBatch(e, true)} className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <FieldWrapper label={isArabic ? 'الوصفة القياسية' : 'Recipe BOM'}>
                    <select
                      required
                      value={selectedRecipeId}
                      onChange={(e) => {
                        setSelectedRecipeId(e.target.value);
                        setActualOverrides({});
                      }}
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900"
                    >
                      {recipes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} (v{r.version} · {r.standard_output_loaves}{' '}
                          {isArabic ? 'رغيفة' : 'loaves'})
                        </option>
                      ))}
                    </select>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'عدد الأرغفة المنتجة' : 'Produced Loaves'}>
                    <TextInput
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={producedLoaves}
                      onChange={(e) => setProducedLoaves(e.target.value)}
                    />
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'الأرغفة التالفة / المحروقة' : 'Damaged Loaves'}>
                    <TextInput
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={damagedLoaves}
                      onChange={(e) => setDamagedLoaves(e.target.value)}
                    />
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'ملاحظات الدفعة' : 'Batch Notes'}>
                    <TextInput
                      value={batchNotes}
                      onChange={(e) => setBatchNotes(e.target.value)}
                      placeholder={isArabic ? 'الوردية الصباحية - فرن 1' : 'Morning shift - Oven 1'}
                    />
                  </FieldWrapper>
                </div>

                {scaledPreview.lines.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-stone-200">
                    <table className="w-full text-start text-sm">
                      <thead className="bg-stone-50 text-xs text-stone-500">
                        <tr>
                          <th className="px-3 py-2.5 text-start font-semibold">{isArabic ? 'المادة الخام' : 'Material'}</th>
                          <th className="px-3 py-2.5 text-end font-semibold">{isArabic ? 'المتاح بالمخزن' : 'In Stock'}</th>
                          <th className="px-3 py-2.5 text-end font-semibold">{isArabic ? 'النظري (BOM)' : 'Theoretical'}</th>
                          <th className="px-3 py-2.5 text-end font-semibold">{isArabic ? 'الاستهلاك الفعلي' : 'Actual Used'}</th>
                          <th className="px-3 py-2.5 text-end font-semibold">{isArabic ? 'الفارق (الهدر)' : 'Variance'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 tabular-nums">
                        {scaledPreview.lines.map((line) => (
                          <tr key={line.rawMaterialId}>
                            <td className="px-3 py-2.5 font-medium text-stone-900">
                              {line.materialName}{' '}
                              <span className="text-xs text-stone-500">({line.baseUnit})</span>
                            </td>
                            <td className="px-3 py-2.5 text-end text-xs text-stone-600">
                              {line.availableQty} {line.baseUnit}
                            </td>
                            <td className="px-3 py-2.5 text-end font-semibold text-stone-700">
                              {line.theoreticalQty}
                            </td>
                            <td className="px-3 py-2.5 text-end">
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                aria-label={`${line.materialName} actual`}
                                value={actualOverrides[line.rawMaterialId] ?? String(line.theoreticalQty)}
                                onChange={(e) =>
                                  setActualOverrides((prev) => ({
                                    ...prev,
                                    [line.rawMaterialId]: e.target.value,
                                  }))
                                }
                                className="w-28 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-end text-sm font-semibold text-stone-900"
                              />
                            </td>
                            <td
                              className={`px-3 py-2.5 text-end font-bold ${
                                line.varianceQty > 0
                                  ? 'text-rose-700'
                                  : line.varianceQty < 0
                                    ? 'text-emerald-700'
                                    : 'text-stone-500'
                              }`}
                            >
                              {line.varianceQty > 0 ? '+' : ''}
                              {line.varianceQty} {line.baseUnit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {scaledPreview.cost && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm tabular-nums">
                    <div className="flex flex-wrap gap-x-6 gap-y-1">
                      <span>
                        {isArabic ? 'الصالح للبيع:' : 'Sellable:'}{' '}
                        <strong className="text-stone-900">{scaledPreview.cost.sellableLoaves}</strong>
                      </span>
                      <span>
                        {isArabic ? 'إجمالي تكلفة المواد:' : 'Material Cost:'}{' '}
                        <strong className="text-stone-900">
                          {formatSdg(scaledPreview.cost.totalMaterialCostSdg)}
                        </strong>
                      </span>
                      <span>
                        {isArabic ? 'تكلفة الرغيفة:' : 'Loaf Unit Cost:'}{' '}
                        <strong className="text-amber-900">
                          {formatSdg(scaledPreview.cost.unitLoafCostSdg)}
                        </strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={(e) => void handleCreateBatch(e, false)}
                      >
                        {isArabic ? 'حفظ كمسودة' : 'Save Draft'}
                      </Button>
                      <Button type="submit" disabled={busy}>
                        <CheckCircle2 className="h-4 w-4" />
                        {isArabic ? 'ترحيل الإنتاج للمخزون' : 'Post Production Batch'}
                      </Button>
                    </div>
                  </div>
                )}
              </form>
            </Card>
          )}

          <Card title={isArabic ? 'سجل دفعات الإنتاج' : 'Production Batches History'}>
            {loading ? (
              <p className="text-xs text-stone-500">{isArabic ? 'جاري التحميل...' : 'Loading...'}</p>
            ) : batches.length === 0 ? (
              <p className="text-xs text-stone-500">
                {isArabic ? 'لا توجد دفعات إنتاج مسجلة بعد.' : 'No production batches yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs text-stone-500">
                      <th className="py-2.5 pe-3 text-start font-semibold">{isArabic ? 'الدفعة' : 'Batch'}</th>
                      <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'المنتج / التالف / الصالح' : 'Prod / Dmg / Sell'}</th>
                      <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'تكلفة المواد' : 'Material Cost'}</th>
                      <th className="py-2.5 pe-3 text-end font-semibold">{isArabic ? 'تكلفة الرغيفة' : 'Unit Cost'}</th>
                      <th className="py-2.5 pe-3 text-start font-semibold">{isArabic ? 'الحالة' : 'Status'}</th>
                      <th className="py-2.5 text-end font-semibold">{isArabic ? 'الإجراء' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {batches.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 pe-3">
                          <p className="font-bold text-stone-900">{b.batch_number}</p>
                          <p className="text-xs text-stone-500">
                            {b.recipe_name ?? '—'} · {formatKhartoumDateTime(b.produced_at, locale)}
                          </p>
                        </td>
                        <td className="py-3 pe-3 text-end text-xs">
                          <span className="font-semibold text-stone-900">{b.produced_loaves}</span> /{' '}
                          <span className="text-rose-700">{b.damaged_loaves}</span> /{' '}
                          <span className="font-bold text-emerald-700">{b.sellable_loaves}</span>
                        </td>
                        <td className="py-3 pe-3 text-end text-stone-800">
                          {formatSdg(b.total_material_cost)}
                        </td>
                        <td className="py-3 pe-3 text-end font-bold text-amber-900">
                          {formatSdg(b.unit_loaf_cost)}
                        </td>
                        <td className="py-3 pe-3 text-xs font-semibold">
                          <span className={b.status === 'posted' ? 'text-emerald-700' : 'text-amber-800'}>
                            {b.status === 'posted'
                              ? isArabic
                                ? 'مرحّلة'
                                : 'Posted'
                              : isArabic
                                ? 'مسودة'
                                : 'Draft'}
                          </span>
                        </td>
                        <td className="py-3 text-end">
                          {b.status === 'draft' && canManageProduction ? (
                            <Button
                              variant="primary"
                              disabled={busy}
                              onClick={() => void handlePostExistingBatch(b)}
                            >
                              {isArabic ? 'ترحيل' : 'Post'}
                            </Button>
                          ) : (
                            <span className="text-xs text-stone-400">—</span>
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

      {tab === 'recipes' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title={isArabic ? 'قائمة الوصفات القياسية (BOM)' : 'Standard Recipes (BOM)'}>
            <div className="space-y-4">
              {recipes.map((r) => (
                <div key={r.id} className="rounded-xl border border-stone-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-stone-900">{r.name}</p>
                    <span className="text-xs font-semibold text-amber-900 tabular-nums">
                      v{r.version} · {r.standard_output_loaves} {isArabic ? 'رغيفة قياسية' : 'loaves'}
                    </span>
                  </div>
                  <ul className="mt-3 space-y-1.5 border-t border-stone-100 pt-2.5 text-xs text-stone-700 tabular-nums">
                    {r.items.map((item) => (
                      <li key={item.id} className="flex justify-between">
                        <span>{rawMap.get(item.raw_material_id)?.name ?? item.raw_material_id}</span>
                        <strong className="text-stone-900">
                          {item.theoretical_qty} {item.unit}
                        </strong>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Card>

          {canManageRecipes && (
            <Card title={isArabic ? 'إضافة نسخة وصفة جديدة' : 'Create Recipe Version'}>
              <form onSubmit={(e) => void handleCreateRecipe(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrapper label={isArabic ? 'اسم الوصفة' : 'Recipe Name'}>
                    <TextInput
                      required
                      value={recipeName}
                      onChange={(e) => setRecipeName(e.target.value)}
                      placeholder={isArabic ? 'عجنة 50 كجم — نسخة الشتاء' : '50kg Dough — Winter v2'}
                    />
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'الإنتاج القياسي (عدد الأرغفة)' : 'Standard Output (Loaves)'}>
                    <TextInput
                      type="number"
                      min="1"
                      required
                      value={standardOutput}
                      onChange={(e) => setStandardOutput(e.target.value)}
                    />
                  </FieldWrapper>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-700">
                      {isArabic ? 'المكونات القياسية' : 'Ingredients'}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        const first = rawMaterials[0];
                        if (!first) return;
                        setRecipeLines((prev) => [
                          ...prev,
                          {
                            id: `rec-${Date.now()}-${prev.length}`,
                            rawMaterialId: first.id,
                            theoreticalQty: '1',
                            unit: first.base_unit as RecipeMaterialUnit,
                          },
                        ]);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {isArabic ? 'إضافة مكون' : 'Add'}
                    </Button>
                  </div>

                  {recipeLines.map((line) => (
                    <div key={line.id} className="grid grid-cols-12 gap-2">
                      <select
                        value={line.rawMaterialId}
                        onChange={(e) =>
                          setRecipeLines((prev) =>
                            prev.map((row) =>
                              row.id === line.id ? { ...row, rawMaterialId: e.target.value } : row,
                            ),
                          )
                        }
                        className="col-span-5 rounded-xl border border-amber-200 bg-white px-2.5 py-2 text-xs text-stone-900"
                      >
                        {rawMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={line.theoreticalQty}
                        onChange={(e) =>
                          setRecipeLines((prev) =>
                            prev.map((row) =>
                              row.id === line.id ? { ...row, theoreticalQty: e.target.value } : row,
                            ),
                          )
                        }
                        className="col-span-3 rounded-xl border border-amber-200 bg-white px-2.5 py-2 text-xs text-stone-900"
                      />
                      <select
                        value={line.unit}
                        onChange={(e) =>
                          setRecipeLines((prev) =>
                            prev.map((row) =>
                              row.id === line.id
                                ? { ...row, unit: e.target.value as RecipeMaterialUnit }
                                : row,
                            ),
                          )
                        }
                        className="col-span-3 rounded-xl border border-amber-200 bg-white px-2 py-2 text-xs text-stone-900"
                      >
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                        <option value="liter">liter</option>
                        <option value="ml">ml</option>
                        <option value="piece">piece</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setRecipeLines((prev) =>
                            prev.length > 1 ? prev.filter((r) => r.id !== line.id) : prev,
                          )
                        }
                        className="col-span-1 flex items-center justify-center text-rose-700"
                        aria-label="remove"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <Button type="submit" disabled={busy || !breadProductId}>
                  {isArabic ? 'حفظ الوصفة القياسية' : 'Save Recipe BOM'}
                </Button>
              </form>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
