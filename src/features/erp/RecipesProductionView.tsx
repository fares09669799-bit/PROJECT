import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, Flame, Plus, Trash2 } from 'lucide-react';
import { BranchSelector } from '../../components/erp/BranchSelector';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { KpiCard } from '../../components/ui/KpiCard';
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

  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [producedLoaves, setProducedLoaves] = useState('500');
  const [damagedLoaves, setDamagedLoaves] = useState('10');
  const [batchNotes, setBatchNotes] = useState('');
  const [actualOverrides, setActualOverrides] = useState<Record<string, string>>({});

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
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر تحميل بيانات الإنتاج.'
              : 'Failed to load production.',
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
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر حفظ دفعة الإنتاج.'
              : 'Production batch failed.',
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
        text:
          err instanceof Error ? err.message : isArabic ? 'تعذر ترحيل الدفعة.' : 'Posting failed.',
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
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر إنشاء الوصفة.'
              : 'Failed to create recipe.',
      });
    } finally {
      setBusy(false);
    }
  };

  const postedBatches = useMemo(() => batches.filter((b) => b.status === 'posted'), [batches]);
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
          <div className="flex items-center gap-1 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-0.5 text-xs font-medium">
            {(
              [
                ['production', Flame, isArabic ? 'دفعات الإنتاج' : 'Production Batches'],
                ['recipes', BookOpen, isArabic ? 'الوصفات القياسية (BOM)' : 'Recipes (BOM)'],
              ] as const
            ).map(([key, Icon, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 transition-colors ${
                  tab === key
                    ? 'bg-[var(--bm-surface)] font-semibold text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                    : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
                }`}
              >
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          highlight
          label={isArabic ? 'الأرغفة الصالحة المنتجة (المرحّلة)' : 'Sellable Loaves Produced'}
          value={totalSellableProduced.toLocaleString(isArabic ? 'ar-SD' : 'en-US')}
          tone="neutral"
        />
        <KpiCard
          label={isArabic ? 'متوسط تكلفة الرغيفة' : 'Average Loaf Cost'}
          value={formatSdg(avgLoafCostAcrossBatches)}
          tone="accent"
        />
        <KpiCard
          label={isArabic ? 'الوصفات النشطة' : 'Active Recipes'}
          value={recipes.filter((r) => r.is_active).length}
          tone="neutral"
        />
      </div>

      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      {tab === 'production' && (
        <div className="space-y-6">
          {canManageProduction && (
            <Card
              title={
                isArabic ? 'تسجيل دفعة إنتاج جديدة (مقارنة النظري بالفعلي)' : 'Record Production Batch'
              }
              subtitle={
                isArabic
                  ? 'يحسب الاستهلاك النظري تلقائياً من الوصفة ويتيح تعديل الكميات الفعلية لكشف الهدر وحساب تكلفة الرغيفة.'
                  : 'Automatically scales theoretical BOM usage and tracks actual consumption variance and loaf unit cost.'
              }
            >
              <form onSubmit={(e) => void handleCreateBatch(e, true)} className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <FieldWrapper label={isArabic ? 'الوصفة القياسية' : 'Recipe BOM'}>
                    <SelectInput
                      required
                      value={selectedRecipeId}
                      onChange={(e) => {
                        setSelectedRecipeId(e.target.value);
                        setActualOverrides({});
                      }}
                    >
                      {recipes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} (v{r.version} · {r.standard_output_loaves}{' '}
                          {isArabic ? 'رغيفة' : 'loaves'})
                        </option>
                      ))}
                    </SelectInput>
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
                  <div className="overflow-x-auto rounded-lg border border-[var(--bm-border)]">
                    <table className="bm-table text-xs">
                      <thead>
                        <tr>
                          <th className="text-start">{isArabic ? 'المادة الخام' : 'Material'}</th>
                          <th className="text-end">{isArabic ? 'المتاح بالمخزن' : 'In Stock'}</th>
                          <th className="text-end">{isArabic ? 'النظري (BOM)' : 'Theoretical'}</th>
                          <th className="text-end">{isArabic ? 'الاستهلاك الفعلي' : 'Actual Used'}</th>
                          <th className="text-end">{isArabic ? 'الفارق (الهدر)' : 'Variance'}</th>
                        </tr>
                      </thead>
                      <tbody className="tabular-nums">
                        {scaledPreview.lines.map((line) => (
                          <tr key={line.rawMaterialId}>
                            <td className="font-medium text-[var(--bm-fg)]">
                              {line.materialName}{' '}
                              <span className="font-mono text-[11px] text-[var(--bm-fg-subtle)]">
                                ({line.baseUnit})
                              </span>
                            </td>
                            <td className="text-end font-mono text-[var(--bm-fg-muted)]">
                              {line.availableQty} {line.baseUnit}
                            </td>
                            <td className="text-end font-mono font-semibold text-[var(--bm-fg-muted)]">
                              {line.theoreticalQty}
                            </td>
                            <td className="text-end">
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                aria-label={`${line.materialName} actual`}
                                value={
                                  actualOverrides[line.rawMaterialId] ?? String(line.theoreticalQty)
                                }
                                onChange={(e) =>
                                  setActualOverrides((prev) => ({
                                    ...prev,
                                    [line.rawMaterialId]: e.target.value,
                                  }))
                                }
                                className="w-28 rounded-lg border border-[var(--bm-border-strong)] bg-[var(--bm-surface)] px-2.5 py-1 text-end font-mono text-xs font-semibold text-[var(--bm-fg)]"
                              />
                            </td>
                            <td
                              className={`text-end font-mono font-semibold ${
                                line.varianceQty > 0
                                  ? 'text-[var(--bm-danger-fg)]'
                                  : line.varianceQty < 0
                                    ? 'text-[var(--bm-success-fg)]'
                                    : 'text-[var(--bm-fg-subtle)]'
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
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-4 py-3 text-xs tabular-nums">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-[var(--bm-fg-muted)]">
                      <span>
                        {isArabic ? 'الصالح للبيع:' : 'Sellable:'}{' '}
                        <strong className="font-mono text-[var(--bm-fg)]">
                          {scaledPreview.cost.sellableLoaves}
                        </strong>
                      </span>
                      <span>
                        {isArabic ? 'إجمالي تكلفة المواد:' : 'Material Cost:'}{' '}
                        <strong className="font-mono text-[var(--bm-fg)]">
                          {formatSdg(scaledPreview.cost.totalMaterialCostSdg)}
                        </strong>
                      </span>
                      <span>
                        {isArabic ? 'تكلفة الرغيفة:' : 'Loaf Unit Cost:'}{' '}
                        <strong className="font-mono text-[var(--bm-accent-text)]">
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
                        <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                        {isArabic ? 'ترحيل الإنتاج للمخزون' : 'Post Production Batch'}
                      </Button>
                    </div>
                  </div>
                )}
              </form>
            </Card>
          )}

          <Card noPadding title={isArabic ? 'سجل دفعات الإنتاج' : 'Production Batches History'}>
            {loading ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'جاري التحميل…' : 'Loading…'}
              </p>
            ) : batches.length === 0 ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'لا توجد دفعات إنتاج مسجلة بعد.' : 'No production batches yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="bm-table text-xs">
                  <thead>
                    <tr>
                      <th className="text-start">{isArabic ? 'الدفعة' : 'Batch'}</th>
                      <th className="text-end">
                        {isArabic ? 'المنتج / التالف / الصالح' : 'Prod / Dmg / Sell'}
                      </th>
                      <th className="text-end">{isArabic ? 'تكلفة المواد' : 'Material Cost'}</th>
                      <th className="text-end">{isArabic ? 'تكلفة الرغيفة' : 'Unit Cost'}</th>
                      <th className="text-start">{isArabic ? 'الحالة' : 'Status'}</th>
                      <th className="text-end">{isArabic ? 'الإجراء' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {batches.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <p className="font-mono font-semibold text-[var(--bm-fg)]">
                            {b.batch_number}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--bm-fg-subtle)]">
                            {b.recipe_name ?? '—'} · {formatKhartoumDateTime(b.produced_at, locale)}
                          </p>
                        </td>
                        <td className="text-end font-mono">
                          <span className="font-semibold text-[var(--bm-fg)]">
                            {b.produced_loaves}
                          </span>{' '}
                          / <span className="text-[var(--bm-danger-fg)]">{b.damaged_loaves}</span> /{' '}
                          <span className="font-semibold text-[var(--bm-success-fg)]">
                            {b.sellable_loaves}
                          </span>
                        </td>
                        <td className="text-end font-mono text-[var(--bm-fg)]">
                          {formatSdg(b.total_material_cost)}
                        </td>
                        <td className="text-end font-mono font-semibold text-[var(--bm-accent-text)]">
                          {formatSdg(b.unit_loaf_cost)}
                        </td>
                        <td>
                          <Badge tone={b.status === 'posted' ? 'success' : 'warning'}>
                            {b.status === 'posted'
                              ? isArabic
                                ? 'مرحّلة'
                                : 'Posted'
                              : isArabic
                                ? 'مسودة'
                                : 'Draft'}
                          </Badge>
                        </td>
                        <td className="text-end">
                          {b.status === 'draft' && canManageProduction ? (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handlePostExistingBatch(b)}
                            >
                              {isArabic ? 'ترحيل' : 'Post'}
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

      {tab === 'recipes' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title={isArabic ? 'قائمة الوصفات القياسية (BOM)' : 'Standard Recipes (BOM)'}>
            <div className="divide-y divide-[var(--bm-border-subtle)]">
              {recipes.map((r) => (
                <div key={r.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-sm font-semibold text-[var(--bm-fg)]">
                      {r.name}
                    </p>
                    <span className="font-mono text-xs font-medium text-[var(--bm-accent-text)] tabular-nums">
                      v{r.version} · {r.standard_output_loaves}{' '}
                      {isArabic ? 'رغيفة قياسية' : 'loaves'}
                    </span>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--bm-fg-muted)] tabular-nums">
                    {r.items.map((item) => (
                      <li key={item.id} className="flex justify-between">
                        <span>{rawMap.get(item.raw_material_id)?.name ?? item.raw_material_id}</span>
                        <strong className="font-mono text-[var(--bm-fg)]">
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
                      placeholder={
                        isArabic ? 'عجنة 50 كجم — نسخة الشتاء' : '50kg Dough — Winter v2'
                      }
                    />
                  </FieldWrapper>
                  <FieldWrapper
                    label={isArabic ? 'الإنتاج القياسي (عدد الأرغفة)' : 'Standard Output (Loaves)'}
                  >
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
                    <span className="text-xs font-semibold text-[var(--bm-fg-muted)]">
                      {isArabic ? 'المكونات القياسية' : 'Ingredients'}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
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
                      <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                      {isArabic ? 'إضافة مكون' : 'Add'}
                    </Button>
                  </div>

                  {recipeLines.map((line) => (
                    <div key={line.id} className="grid grid-cols-12 items-center gap-2">
                      <SelectInput
                        value={line.rawMaterialId}
                        onChange={(e) =>
                          setRecipeLines((prev) =>
                            prev.map((row) =>
                              row.id === line.id ? { ...row, rawMaterialId: e.target.value } : row,
                            ),
                          )
                        }
                        className="col-span-5 text-xs"
                      >
                        {rawMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </SelectInput>
                      <TextInput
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
                        className="col-span-3 text-xs"
                      />
                      <SelectInput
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
                        className="col-span-3 text-xs"
                      >
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                        <option value="liter">liter</option>
                        <option value="ml">ml</option>
                        <option value="piece">piece</option>
                      </SelectInput>
                      <button
                        type="button"
                        onClick={() =>
                          setRecipeLines((prev) =>
                            prev.length > 1 ? prev.filter((r) => r.id !== line.id) : prev,
                          )
                        }
                        className="col-span-1 flex h-9 cursor-pointer items-center justify-center rounded-lg text-[var(--bm-danger-fg)] hover:bg-[var(--bm-danger-bg)]"
                        aria-label={isArabic ? 'حذف مكون' : 'Remove ingredient'}
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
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
