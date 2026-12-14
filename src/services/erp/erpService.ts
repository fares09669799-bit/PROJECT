import { envConfig } from '../../config/env';
import {
  computePosPaymentBreakdown,
  convertToBaseUnit,
  round2,
  round3,
} from '../../domain/erpMath';
import type {
  BranchSettingsRow,
  DeviceRow,
  ProductPriceRow,
  ProductRow,
} from '../../types/auth';
import type {
  ApprovalRow,
  CashHandoverRow,
  CashSessionRow,
  CashTransactionRow,
  CustomerCreditReceiptRow,
  EmployeePaymentRow,
  EmployeePaymentType,
  EmployeeRow,
  ExpenseCategoryRow,
  ExpenseRow,
  HandoverType,
  InputMaterialUnit,
  InventoryBalanceRow,
  InventoryMovementRow,
  PaymentSource,
  PosPaymentMethod,
  ProductInventoryBalanceRow,
  ProductInventoryMovementRow,
  ProductionBatchItemRow,
  ProductionBatchWithItems,
  PurchaseItemRow,
  PurchasePaymentMethod,
  PurchaseWithItems,
  RawMaterialBaseUnit,
  RawMaterialCategory,
  RawMaterialRow,
  RecipeItemRow,
  RecipeMaterialUnit,
  RecipeWithItems,
  SalaryType,
  SaleItemRow,
  SaleWithItems,
  StockTransferItemRow,
  StockTransferWithItems,
  SupplierPaymentRow,
  SupplierRow,
} from '../../types/erp';
import type { ConsolidatedOrgDataset } from '../../domain/reportingEngine';
import type { Json } from '../../types/database.types';
import type {
  ConflictResolutionStatus,
  OutboxRecord,
  SyncBatchItemResult,
  SyncBatchRpcResponse,
  SyncConflictRow,
} from '../../types/offline';
import { generateUuidV7 } from '../../utils/uuid';
import { getSupabaseClient } from '../supabase/client';
import { isSandboxRuntimeActive, sandboxOps } from './sandboxStore';

export function shouldUseSandbox(): boolean {
  return import.meta.env.DEV && !envConfig.isSupabaseConfigured && isSandboxRuntimeActive();
}

function requireSupabase() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('عميل Supabase غير مهيأ. يرجى التحقق من إعدادات الاتصال.');
  }
  return client;
}

function generateDocumentNumber(prefix: string, branchCode: string): string {
  const iso = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14);
  const rand = generateUuidV7().replace(/-/g, '').slice(-4).toUpperCase();
  return `${prefix}-${branchCode}-${iso}-${rand}`;
}

// ============================================================================
// 1. Suppliers & Purchases (with Sack Actual Weight + Storage Attachments + AP)
// ============================================================================

export async function listSuppliers(organizationId: string): Promise<SupplierRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listSuppliers();
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('suppliers')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createSupplier(input: {
  organizationId: string;
  code: string;
  name: string;
  phone?: string;
  address?: string;
}): Promise<SupplierRow> {
  if (shouldUseSandbox()) return sandboxOps.createSupplier(input);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('suppliers')
    .insert({
      organization_id: input.organizationId,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      is_active: true,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message ?? 'تعذر إضافة المورد.');
  return data;
}

export async function listPurchases(
  organizationId: string,
  branchId: string,
): Promise<PurchaseWithItems[]> {
  if (shouldUseSandbox()) return sandboxOps.listPurchases(branchId);
  const supabase = requireSupabase();
  const [purRes, supRes] = await Promise.all([
    supabase
      .from('purchases')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .order('purchase_date', { ascending: false }),
    supabase.from('suppliers').select('id, name').eq('organization_id', organizationId),
  ]);
  if (purRes.error) throw new Error(purRes.error.message);
  const purchases = purRes.data ?? [];
  const purchaseIds = purchases.map((p) => p.id);
  const itemsRes =
    purchaseIds.length > 0
      ? await supabase.from('purchase_items').select('*').in('purchase_id', purchaseIds)
      : { data: [] as PurchaseItemRow[], error: null };
  if (itemsRes.error) throw new Error(itemsRes.error.message);

  const supMap = new Map((supRes.data ?? []).map((s) => [s.id, s.name]));
  const itemsByPur = new Map<string, NonNullable<typeof itemsRes.data>>();
  for (const item of itemsRes.data ?? []) {
    const arr = itemsByPur.get(item.purchase_id) ?? [];
    arr.push(item);
    itemsByPur.set(item.purchase_id, arr);
  }
  return purchases.map((p) => ({
    ...p,
    supplier_name: supMap.get(p.supplier_id) ?? '—',
    items: itemsByPur.get(p.id) ?? [],
  }));
}

export async function uploadPurchaseAttachment(input: {
  organizationId: string;
  branchId: string;
  file: File;
}): Promise<string> {
  const safeName = input.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${input.organizationId}/${input.branchId}/purchases/${generateUuidV7()}/${safeName}`;
  if (shouldUseSandbox()) {
    return path;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.storage.from('attachments').upload(path, input.file, {
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return path;
}

export async function createDraftPurchase(input: {
  organizationId: string;
  bakeryId: string;
  branchId: string;
  userId: string;
  supplierId: string;
  invoiceNumber: string;
  paymentMethod: PurchasePaymentMethod;
  initialPaidAmount: number;
  attachmentPaths?: string[];
  rawMaterials: RawMaterialRow[];
  items: Array<{
    rawMaterialId: string;
    quantity: number;
    unit: InputMaterialUnit;
    actualWeightKg: number | null;
    unitPrice: number;
  }>;
}): Promise<PurchaseWithItems> {
  if (shouldUseSandbox()) return sandboxOps.createDraftPurchase(input);
  const supabase = requireSupabase();
  if (input.items.length === 0) throw new Error('يجب إضافة مادة خام واحدة على الأقل.');

  let totalAmount = 0;
  const computedLines = input.items.map((item) => {
    const mat = input.rawMaterials.find((m) => m.id === item.rawMaterialId);
    if (!mat) throw new Error('المادة الخام غير موجودة.');
    const baseQty = convertToBaseUnit(
      item.quantity,
      item.unit,
      mat.base_unit as RawMaterialBaseUnit,
      item.actualWeightKg,
    );
    const lineTotal = round2(item.quantity * item.unitPrice);
    totalAmount = round2(totalAmount + lineTotal);
    return { ...item, baseQty, lineTotal };
  });

  const initialPaid =
    input.paymentMethod === 'cash'
      ? totalAmount
      : input.paymentMethod === 'credit'
        ? 0
        : round2(input.initialPaidAmount);

  const { data: pur, error: purErr } = await supabase
    .from('purchases')
    .insert({
      organization_id: input.organizationId,
      bakery_id: input.bakeryId,
      branch_id: input.branchId,
      supplier_id: input.supplierId,
      invoice_number: input.invoiceNumber.trim().toUpperCase(),
      purchase_date: new Date().toISOString(),
      payment_method: input.paymentMethod,
      total_amount: totalAmount,
      initial_paid_amount: initialPaid,
      status: 'draft',
      attachment_paths: input.attachmentPaths ?? [],
      created_by: input.userId,
    })
    .select('*')
    .single();

  if (purErr || !pur) throw new Error(purErr?.message ?? 'تعذر إنشاء مسودة فاتورة الشراء.');

  const { data: insertedItems, error: itemErr } = await supabase
    .from('purchase_items')
    .insert(
      computedLines.map((l) => ({
        organization_id: input.organizationId,
        purchase_id: pur.id,
        raw_material_id: l.rawMaterialId,
        quantity: round3(l.quantity),
        unit: l.unit,
        actual_weight_kg: l.actualWeightKg,
        base_qty_converted: l.baseQty,
        unit_price: round2(l.unitPrice),
        line_total: l.lineTotal,
      })),
    )
    .select('*');

  if (itemErr) throw new Error(itemErr.message);
  return { ...pur, items: insertedItems ?? [] };
}

export async function approvePurchase(
  purchaseId: string,
  cashSessionId: string | null,
): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.approvePurchase(purchaseId, cashSessionId);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_approve_purchase', {
    p_purchase_id: purchaseId,
    p_cash_session_id: (cashSessionId ?? null) as unknown as string,
  });
  if (error) throw new Error(error.message);
}

export async function listSupplierPayments(
  organizationId: string,
  branchId: string,
): Promise<SupplierPaymentRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listSupplierPayments(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('supplier_payments')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('paid_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function recordSupplierPayment(input: {
  organizationId: string;
  branchId: string;
  supplierId: string;
  purchaseId: string | null;
  cashSessionId: string | null;
  paymentSource: PaymentSource;
  amount: number;
  notes?: string;
}): Promise<string> {
  if (shouldUseSandbox()) {
    return sandboxOps.recordSupplierPayment(input).id;
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_record_supplier_payment', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_supplier_id: input.supplierId,
    p_purchase_id: (input.purchaseId ?? null) as unknown as string,
    p_cash_session_id: (input.cashSessionId ?? null) as unknown as string,
    p_payment_source: input.paymentSource,
    p_amount: round2(input.amount),
    p_idempotency_key: generateUuidV7(),
    p_notes: input.notes?.trim() || undefined,
  });
  if (error || !data) throw new Error(error?.message ?? 'تعذر تسجيل دفعة المورد.');
  return data;
}

// ============================================================================
// 2. Raw Materials & Dual Inventory (Raw + Finished Bread)
// ============================================================================

export async function listRawMaterials(organizationId: string): Promise<RawMaterialRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listRawMaterials();
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('raw_materials')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createRawMaterial(input: {
  organizationId: string;
  code: string;
  name: string;
  category: RawMaterialCategory;
  baseUnit: RawMaterialBaseUnit;
  requiresActualWeight: boolean;
  reorderLevelDefault: number;
}): Promise<RawMaterialRow> {
  if (shouldUseSandbox()) return sandboxOps.createRawMaterial(input);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('raw_materials')
    .insert({
      organization_id: input.organizationId,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      category: input.category,
      base_unit: input.baseUnit,
      requires_actual_weight: input.requiresActualWeight,
      reorder_level_default: round3(Math.max(0, input.reorderLevelDefault)),
      is_active: true,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message ?? 'تعذر إضافة المادة الخام.');
  return data;
}

export async function listInventorySnapshot(
  organizationId: string,
  branchId: string,
): Promise<{
  rawBalances: InventoryBalanceRow[];
  rawMovements: InventoryMovementRow[];
  breadBalances: ProductInventoryBalanceRow[];
  breadMovements: ProductInventoryMovementRow[];
}> {
  if (shouldUseSandbox()) return sandboxOps.listInventorySnapshot(branchId);
  const supabase = requireSupabase();
  const [rbRes, rmRes, pbRes, pmRes] = await Promise.all([
    supabase
      .from('inventory_balances')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId),
    supabase
      .from('inventory_movements')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('product_inventory_balances')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId),
    supabase
      .from('product_inventory_movements')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);
  if (rbRes.error || rmRes.error || pbRes.error || pmRes.error) {
    throw new Error(
      rbRes.error?.message ??
        rmRes.error?.message ??
        pbRes.error?.message ??
        pmRes.error?.message ??
        'تعذر تحميل أرصدة المخزون.',
    );
  }
  return {
    rawBalances: rbRes.data ?? [],
    rawMovements: rmRes.data ?? [],
    breadBalances: pbRes.data ?? [],
    breadMovements: pmRes.data ?? [],
  };
}

export async function recordInventoryAdjustment(input: {
  organizationId: string;
  branchId: string;
  rawMaterialId: string;
  movementType: 'opening' | 'waste_out' | 'adjustment_in' | 'adjustment_out';
  inputQty: number;
  inputUnit: InputMaterialUnit;
  actualWeightKg: number | null;
  unitCost: number;
  notes?: string;
}): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.recordInventoryAdjustment(input);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_record_inventory_adjustment', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_raw_material_id: input.rawMaterialId,
    p_movement_type: input.movementType,
    p_input_qty: input.inputQty,
    p_input_unit: input.inputUnit,
    p_actual_weight_kg: (input.actualWeightKg ?? null) as unknown as number,
    p_unit_cost: input.unitCost,
    p_idempotency_key: generateUuidV7(),
    p_notes: input.notes?.trim() || undefined,
  });
  if (error) throw new Error(error.message);
}

export async function recordBreadWaste(input: {
  organizationId: string;
  branchId: string;
  productId: string;
  movementType: 'stale_waste_out' | 'adjustment_in' | 'adjustment_out' | 'opening';
  quantity: number;
  notes?: string;
}): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.recordBreadWaste(input);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_record_bread_waste', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_product_id: input.productId,
    p_movement_type: input.movementType,
    p_quantity: input.quantity,
    p_idempotency_key: generateUuidV7(),
    p_notes: input.notes?.trim() || undefined,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// 3. Recipes (BOM) & Production Batches
// ============================================================================

export async function listRecipes(organizationId: string): Promise<RecipeWithItems[]> {
  if (shouldUseSandbox()) return sandboxOps.listRecipes();
  const supabase = requireSupabase();
  const recRes = await supabase
    .from('recipes')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (recRes.error) throw new Error(recRes.error.message);
  const recipes = recRes.data ?? [];
  const recipeIds = recipes.map((r) => r.id);
  const itemRes =
    recipeIds.length > 0
      ? await supabase.from('recipe_items').select('*').in('recipe_id', recipeIds)
      : { data: [] as RecipeItemRow[], error: null };
  if (itemRes.error) throw new Error(itemRes.error.message);
  const byRec = new Map<string, NonNullable<typeof itemRes.data>>();
  for (const item of itemRes.data ?? []) {
    const arr = byRec.get(item.recipe_id) ?? [];
    arr.push(item);
    byRec.set(item.recipe_id, arr);
  }
  return recipes.map((r) => ({ ...r, items: byRec.get(r.id) ?? [] }));
}

export async function createRecipe(input: {
  organizationId: string;
  userId: string;
  productId: string;
  name: string;
  standardOutputLoaves: number;
  items: Array<{ rawMaterialId: string; theoreticalQty: number; unit: RecipeMaterialUnit }>;
}): Promise<RecipeWithItems> {
  if (shouldUseSandbox()) return sandboxOps.createRecipe(input);
  const supabase = requireSupabase();
  const existing = await listRecipes(input.organizationId);
  const nextVersion =
    existing
      .filter((r) => r.product_id === input.productId)
      .reduce((m, r) => Math.max(m, r.version), 0) + 1;

  const { data: rec, error: recErr } = await supabase
    .from('recipes')
    .insert({
      organization_id: input.organizationId,
      product_id: input.productId,
      name: input.name.trim(),
      standard_output_loaves: input.standardOutputLoaves,
      version: nextVersion,
      is_active: true,
      created_by: input.userId,
    })
    .select('*')
    .single();
  if (recErr || !rec) throw new Error(recErr?.message ?? 'تعذر إنشاء الوصفة.');

  const { data: items, error: itemsErr } = await supabase
    .from('recipe_items')
    .insert(
      input.items.map((i) => ({
        organization_id: input.organizationId,
        recipe_id: rec.id,
        raw_material_id: i.rawMaterialId,
        theoretical_qty: round3(i.theoreticalQty),
        unit: i.unit,
      })),
    )
    .select('*');
  if (itemsErr) throw new Error(itemsErr.message);
  return { ...rec, items: items ?? [] };
}

export async function listProductionBatches(
  organizationId: string,
  branchId: string,
): Promise<ProductionBatchWithItems[]> {
  if (shouldUseSandbox()) return sandboxOps.listProductionBatches(branchId);
  const supabase = requireSupabase();
  const [batchRes, recRes] = await Promise.all([
    supabase
      .from('production_batches')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .order('produced_at', { ascending: false }),
    supabase.from('recipes').select('id, name').eq('organization_id', organizationId),
  ]);
  if (batchRes.error) throw new Error(batchRes.error.message);
  const batches = batchRes.data ?? [];
  const batchIds = batches.map((b) => b.id);
  const itemsRes =
    batchIds.length > 0
      ? await supabase
          .from('production_batch_items')
          .select('*')
          .in('production_batch_id', batchIds)
      : { data: [] as ProductionBatchItemRow[], error: null };
  if (itemsRes.error) throw new Error(itemsRes.error.message);

  const recMap = new Map((recRes.data ?? []).map((r) => [r.id, r.name]));
  const itemsByBatch = new Map<string, NonNullable<typeof itemsRes.data>>();
  for (const item of itemsRes.data ?? []) {
    const arr = itemsByBatch.get(item.production_batch_id) ?? [];
    arr.push(item);
    itemsByBatch.set(item.production_batch_id, arr);
  }
  return batches.map((b) => ({
    ...b,
    recipe_name: recMap.get(b.recipe_id) ?? '—',
    items: itemsByBatch.get(b.id) ?? [],
  }));
}

export async function createDraftProductionBatch(input: {
  organizationId: string;
  bakeryId: string;
  branchId: string;
  branchCode: string;
  userId: string;
  recipeId: string;
  producedLoaves: number;
  damagedLoaves: number;
  notes?: string;
  items: Array<{ rawMaterialId: string; theoreticalQty: number; actualQty: number }>;
}): Promise<ProductionBatchWithItems> {
  if (shouldUseSandbox()) return sandboxOps.createDraftProductionBatch(input);
  const supabase = requireSupabase();
  const batchNumber = generateDocumentNumber('PRD', input.branchCode);
  const { data: batch, error: bErr } = await supabase
    .from('production_batches')
    .insert({
      organization_id: input.organizationId,
      bakery_id: input.bakeryId,
      branch_id: input.branchId,
      recipe_id: input.recipeId,
      batch_number: batchNumber,
      produced_at: new Date().toISOString(),
      supervisor_id: input.userId,
      produced_loaves: input.producedLoaves,
      damaged_loaves: input.damagedLoaves,
      status: 'draft',
      notes: input.notes?.trim() || null,
    })
    .select('*')
    .single();
  if (bErr || !batch) throw new Error(bErr?.message ?? 'تعذر إنشاء مسودة دفعة الإنتاج.');

  const { data: items, error: iErr } = await supabase
    .from('production_batch_items')
    .insert(
      input.items.map((i) => ({
        organization_id: input.organizationId,
        production_batch_id: batch.id,
        raw_material_id: i.rawMaterialId,
        theoretical_qty: round3(i.theoreticalQty),
        actual_qty: round3(i.actualQty),
      })),
    )
    .select('*');
  if (iErr) throw new Error(iErr.message);
  return { ...batch, items: items ?? [] };
}

export async function postProductionBatch(batchId: string): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.postProductionBatch(batchId);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_post_production_batch', {
    p_batch_id: batchId,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// 4. Cash Sessions, Handovers, Credit Receipts & POS Online
// ============================================================================

export async function fetchPosContext(
  organizationId: string,
  branchId: string,
): Promise<{
  branchSettings: BranchSettingsRow | null;
  products: ProductRow[];
  prices: ProductPriceRow[];
  devices: DeviceRow[];
  receiptFooterText: string | null;
  cashVarianceApprovalThreshold: number;
}> {
  if (shouldUseSandbox()) {
    const { products, prices } = sandboxOps.getProductsAndPrices();
    return {
      branchSettings: sandboxOps.getBranchSettings(branchId),
      products,
      prices,
      devices: sandboxOps.getDevices(branchId),
      receiptFooterText: null,
      cashVarianceApprovalThreshold: 5000,
    };
  }
  const supabase = requireSupabase();
  const [bsRes, prodRes, priceRes, devRes, orgSetRes] = await Promise.all([
    supabase
      .from('branch_settings')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .maybeSingle(),
    supabase
      .from('products')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('is_active', true),
    supabase
      .from('product_prices')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('is_active', true)
      .eq('approval_status', 'approved')
      .order('effective_from', { ascending: false }),
    supabase
      .from('devices')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .eq('is_active', true),
    supabase
      .from('organization_settings')
      .select('receipt_footer_text, cash_variance_approval_threshold')
      .eq('organization_id', organizationId)
      .maybeSingle(),
  ]);
  return {
    branchSettings: bsRes.data ?? null,
    products: prodRes.data ?? [],
    prices: priceRes.data ?? [],
    devices: devRes.data ?? [],
    receiptFooterText: orgSetRes.data?.receipt_footer_text ?? null,
    cashVarianceApprovalThreshold: Number(
      orgSetRes.data?.cash_variance_approval_threshold ?? 5000,
    ),
  };
}

export async function listCashSessions(
  organizationId: string,
  branchId: string,
): Promise<CashSessionRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listCashSessions(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('cash_sessions')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('opened_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function openCashSession(input: {
  organizationId: string;
  branchId: string;
  branchCode: string;
  deviceId: string | null;
  openingCash: number;
}): Promise<string> {
  if (shouldUseSandbox()) {
    return sandboxOps.openCashSession(input).id;
  }
  const supabase = requireSupabase();
  const sessionNumber = generateDocumentNumber('SH', input.branchCode);
  const { data, error } = await supabase.rpc('rpc_open_cash_session', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_device_id: (input.deviceId ?? null) as unknown as string,
    p_session_number: sessionNumber,
    p_opening_cash: round2(input.openingCash),
    p_idempotency_key: generateUuidV7(),
  });
  if (error || !data) throw new Error(error?.message ?? 'تعذر فتح الوردية.');
  return data;
}

export async function closeCashSession(input: {
  sessionId: string;
  actualCash: number;
  reason?: string;
}): Promise<string> {
  if (shouldUseSandbox()) {
    return sandboxOps.closeCashSession(input);
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_close_cash_session', {
    p_session_id: input.sessionId,
    p_actual_cash: round2(input.actualCash),
    p_reason: input.reason?.trim() || undefined,
  });
  if (error || !data) throw new Error(error?.message ?? 'تعذر إغلاق الوردية.');
  return data;
}

export async function listCashTransactions(
  organizationId: string,
  branchId: string,
): Promise<CashTransactionRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listCashTransactions(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('cash_transactions')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('created_at', { ascending: false })
    .limit(150);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listCashHandovers(
  organizationId: string,
  branchId: string,
): Promise<CashHandoverRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listCashHandovers(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('cash_handovers')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function recordCashHandover(input: {
  organizationId: string;
  branchId: string;
  cashSessionId: string;
  amount: number;
  handoverType: HandoverType;
  notes?: string;
}): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.recordCashHandover(input);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_record_cash_handover', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_cash_session_id: input.cashSessionId,
    p_amount: round2(input.amount),
    p_handover_type: input.handoverType,
    p_idempotency_key: generateUuidV7(),
    p_notes: input.notes?.trim() || undefined,
  });
  if (error) throw new Error(error.message);
}

export async function rejectCashEvent(
  entityType: 'cash_handovers' | 'expenses',
  entityId: string,
  reason: string,
): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.rejectCashEvent(entityType, entityId, reason);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_reject_cash_event', {
    p_entity_type: entityType,
    p_entity_id: entityId,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function listSales(
  organizationId: string,
  branchId: string,
): Promise<SaleWithItems[]> {
  if (shouldUseSandbox()) return sandboxOps.listSales(branchId);
  const supabase = requireSupabase();
  const salesRes = await supabase
    .from('sales')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('local_created_at', { ascending: false })
    .limit(100);
  if (salesRes.error) throw new Error(salesRes.error.message);
  const salesRows = salesRes.data ?? [];
  const saleIds = salesRows.map((s) => s.id);
  const [itemsRes, recRes] =
    saleIds.length > 0
      ? await Promise.all([
          supabase.from('sale_items').select('*').in('sale_id', saleIds),
          supabase
            .from('customer_credit_receipts')
            .select('sale_id, amount')
            .in('sale_id', saleIds),
        ])
      : [
          { data: [] as SaleItemRow[], error: null },
          { data: [] as Array<{ sale_id: string; amount: number }>, error: null },
        ];
  if (itemsRes.error) throw new Error(itemsRes.error.message);
  if (recRes.error) throw new Error(recRes.error.message);

  const itemsBySale = new Map<string, NonNullable<typeof itemsRes.data>>();
  for (const item of itemsRes.data ?? []) {
    const arr = itemsBySale.get(item.sale_id) ?? [];
    arr.push(item);
    itemsBySale.set(item.sale_id, arr);
  }
  const collectedBySale = new Map<string, number>();
  for (const r of recRes.data ?? []) {
    collectedBySale.set(r.sale_id, round2((collectedBySale.get(r.sale_id) ?? 0) + r.amount));
  }
  return salesRows.map((s) => ({
    ...s,
    items: itemsBySale.get(s.id) ?? [],
    collected_credit_amount: collectedBySale.get(s.id) ?? 0,
  }));
}

export async function createPosSale(input: {
  organizationId: string;
  branchId: string;
  branchCode: string;
  cashSessionId: string;
  productId: string;
  productPriceId: string;
  quantity: number;
  unitPrice: number;
  paymentMethod: PosPaymentMethod;
  cashReceivedAmount: number;
  bankTransferAmount: number;
  allowBankTransfer: boolean;
  allowCreditSales: boolean;
  deviceId: string | null;
  deviceCode: string;
}): Promise<SaleWithItems> {
  if (shouldUseSandbox()) return sandboxOps.createPosSale(input);
  const supabase = requireSupabase();
  const calc = computePosPaymentBreakdown({
    quantity: input.quantity,
    unitPriceSdg: input.unitPrice,
    paymentMethod: input.paymentMethod,
    cashReceivedSdg: input.cashReceivedAmount,
    bankTransferSdg: input.bankTransferAmount,
    allowBankTransfer: input.allowBankTransfer,
    allowCreditSales: input.allowCreditSales,
  });
  if (!calc.isValid) {
    throw new Error(calc.errorAr ?? 'تفاصيل الدفع غير متزنة.');
  }

  const saleNumber = generateDocumentNumber(input.branchCode, input.deviceCode || 'WEB');
  const now = new Date().toISOString();
  const { data: saleId, error } = await supabase.rpc('rpc_create_pos_sale', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_cash_session_id: input.cashSessionId,
    p_product_id: input.productId,
    p_product_price_id: input.productPriceId,
    p_quantity: input.quantity,
    p_unit_price: input.unitPrice,
    p_payment_method: input.paymentMethod,
    p_cash_received_amount: calc.cashReceivedSdg,
    p_bank_transfer_amount: calc.bankTransferSdg,
    p_change_amount: calc.changeAmountSdg,
    p_remaining_amount: calc.remainingAmountSdg,
    p_sale_number: saleNumber,
    p_idempotency_key: generateUuidV7(),
    p_device_id: input.deviceId ?? undefined,
    p_local_created_at: now,
  });
  if (error || !saleId) throw new Error(error?.message ?? 'تعذر تسجيل عملية البيع.');

  const [saleRes, saleItemsRes] = await Promise.all([
    supabase.from('sales').select('*').eq('id', saleId).single(),
    supabase.from('sale_items').select('*').eq('sale_id', saleId),
  ]);
  if (saleRes.error || !saleRes.data) {
    throw new Error(saleRes.error?.message ?? 'تم تسجيل البيع ولكن تعذر استرجاع الفاتورة.');
  }
  return {
    ...saleRes.data,
    items: saleItemsRes.data ?? [],
    collected_credit_amount: 0,
  };
}

export async function listCustomerCreditReceipts(
  organizationId: string,
  branchId: string,
): Promise<CustomerCreditReceiptRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listCustomerCreditReceipts(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('customer_credit_receipts')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function recordCustomerCreditReceipt(input: {
  organizationId: string;
  branchId: string;
  saleId: string;
  cashSessionId: string | null;
  paymentMethod: 'cash' | 'bank_transfer';
  amount: number;
}): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.recordCustomerCreditReceipt(input);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_record_customer_credit_receipt', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_sale_id: input.saleId,
    p_cash_session_id: (input.cashSessionId ?? null) as unknown as string,
    p_payment_method: input.paymentMethod,
    p_amount: round2(input.amount),
    p_idempotency_key: generateUuidV7(),
  });
  if (error) throw new Error(error.message);
}

export async function listApprovals(
  organizationId: string,
  branchId: string,
): Promise<ApprovalRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listApprovals(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('approvals')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function requestSaleVoid(saleId: string, reason: string): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.requestSaleVoid(saleId, reason);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_request_sale_void', {
    p_sale_id: saleId,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function decideApproval(
  approvalId: string,
  decision: 'approved' | 'rejected',
  notes?: string,
): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.decideApproval(approvalId, decision, notes);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_decide_approval', {
    p_approval_id: approvalId,
    p_decision: decision,
    p_notes: notes?.trim() || undefined,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// 5. Expenses & Employee Payroll (Zero Double-Counting)
// ============================================================================

export async function listExpenseCategories(
  organizationId: string,
): Promise<ExpenseCategoryRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listExpenseCategories();
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('expense_categories')
    .select('*')
    .eq('organization_id', organizationId)
    .order('name_ar', { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listExpenses(
  organizationId: string,
  branchId: string,
): Promise<ExpenseRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listExpenses(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('expense_date', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function recordExpense(input: {
  organizationId: string;
  branchId: string;
  categoryId: string;
  cashSessionId: string | null;
  amount: number;
  paymentSource: PaymentSource;
  description: string;
  attachmentPath?: string | null;
}): Promise<string> {
  if (shouldUseSandbox()) {
    return sandboxOps.recordExpense(input).id;
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_record_expense', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_category_id: input.categoryId,
    p_cash_session_id: (input.cashSessionId ?? null) as unknown as string,
    p_expense_date: new Date().toISOString(),
    p_amount: round2(input.amount),
    p_payment_source: input.paymentSource,
    p_description: input.description.trim(),
    p_idempotency_key: generateUuidV7(),
    p_attachment_path: input.attachmentPath ?? undefined,
  });
  if (error || !data) throw new Error(error?.message ?? 'تعذر تسجيل المصروف.');
  return data;
}

export async function listEmployees(
  organizationId: string,
  branchId: string,
): Promise<EmployeeRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listEmployees(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('employees')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createEmployee(input: {
  organizationId: string;
  bakeryId: string;
  branchId: string;
  fullName: string;
  jobTitle: string;
  phone?: string;
  salaryType: SalaryType;
  baseRate: number;
  hiredAt: string;
}): Promise<EmployeeRow> {
  if (shouldUseSandbox()) return sandboxOps.createEmployee(input);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('employees')
    .insert({
      organization_id: input.organizationId,
      bakery_id: input.bakeryId,
      branch_id: input.branchId,
      full_name: input.fullName.trim(),
      job_title: input.jobTitle.trim(),
      phone: input.phone?.trim() || null,
      salary_type: input.salaryType,
      base_rate: round2(Math.max(0, input.baseRate)),
      status: 'active',
      hired_at: input.hiredAt,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message ?? 'تعذر إضافة الموظف.');
  return data;
}

export async function listEmployeePayments(
  organizationId: string,
  branchId: string,
): Promise<EmployeePaymentRow[]> {
  if (shouldUseSandbox()) return sandboxOps.listEmployeePayments(branchId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('employee_payments')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('branch_id', branchId)
    .order('paid_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function recordEmployeePayment(input: {
  organizationId: string;
  branchId: string;
  employeeId: string;
  cashSessionId: string | null;
  paymentSource: PaymentSource;
  paymentType: EmployeePaymentType;
  amount: number;
  notes?: string;
}): Promise<string> {
  if (shouldUseSandbox()) {
    return sandboxOps.recordEmployeePayment(input).id;
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_record_employee_payment', {
    p_organization_id: input.organizationId,
    p_branch_id: input.branchId,
    p_employee_id: input.employeeId,
    p_cash_session_id: (input.cashSessionId ?? null) as unknown as string,
    p_payment_source: input.paymentSource,
    p_payment_type: input.paymentType,
    p_amount: round2(input.amount),
    p_paid_at: new Date().toISOString(),
    p_idempotency_key: generateUuidV7(),
    p_notes: input.notes?.trim() || undefined,
  });
  if (error || !data) throw new Error(error?.message ?? 'تعذر تسجيل صرف الموظف.');
  return data;
}

// ============================================================================
// 6. Phase 5 — Offline Sync Batch, Device Heartbeat & Conflict Resolution
// ============================================================================

export async function sendDeviceHeartbeat(
  deviceId: string,
): Promise<{ device_id: string; server_time: string }> {
  if (shouldUseSandbox()) {
    return sandboxOps.sendDeviceHeartbeat(deviceId);
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_device_heartbeat', { p_device_id: deviceId });

  if (error || !data) {
    throw new Error(error?.message ?? 'تعذر إرسال نبض الجهاز.');
  }
  if (typeof data === 'string') {
    return { device_id: deviceId, server_time: data };
  }
  return data as unknown as { device_id: string; server_time: string };
}

export async function syncOfflineBatchRpc(
  deviceId: string,
  operations: OutboxRecord[],
): Promise<SyncBatchRpcResponse> {
  if (shouldUseSandbox()) {
    return sandboxOps.syncOfflineBatch(deviceId, operations);
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('rpc_sync_offline_batch', {
    p_device_id: deviceId,
    p_operations: operations as unknown as Json,
  });

  if (error || !data) {
    const err = new Error(error?.message ?? 'تعذر تنفيذ مزامنة الدفعة.') as Error & {
      status?: number;
    };
    err.status = (error as { status?: number } | null)?.status;
    throw err;
  }

  // Backward-compatible normalization if DB returns an array directly
  if (Array.isArray(data)) {
    const results = data as unknown as SyncBatchItemResult[];
    return {
      device_id: deviceId,
      processed_count: results.length,
      server_time: new Date().toISOString(),
      results,
    };
  }
  return data as unknown as SyncBatchRpcResponse;
}

function mapDbSyncConflictRow(row: {
  id: string;
  organization_id: string;
  branch_id: string;
  sync_operation_id: string;
  conflict_type: string;
  server_snapshot: Json;
  client_payload: Json;
  resolution_status: string;
  resolved_by: string | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
  sync_operation?: {
    operation_uuid: string;
    device_id: string;
    entity_type: string;
    entity_id: string;
  } | null;
  branch?: { bakery_id: string } | null;
}): SyncConflictRow {
  return {
    id: row.id,
    organization_id: row.organization_id,
    bakery_id: row.branch?.bakery_id,
    branch_id: row.branch_id,
    sync_operation_id: row.sync_operation_id,
    device_id: row.sync_operation?.device_id ?? null,
    operation_uuid: row.sync_operation?.operation_uuid ?? row.sync_operation_id,
    conflict_type: row.conflict_type as SyncConflictRow['conflict_type'],
    entity_type: row.sync_operation?.entity_type,
    entity_id: row.sync_operation?.entity_id ?? null,
    client_payload:
      row.client_payload && typeof row.client_payload === 'object' && !Array.isArray(row.client_payload)
        ? (row.client_payload as Record<string, unknown>)
        : {},
    server_snapshot:
      row.server_snapshot && typeof row.server_snapshot === 'object' && !Array.isArray(row.server_snapshot)
        ? (row.server_snapshot as Record<string, unknown>)
        : null,
    status: row.resolution_status as ConflictResolutionStatus,
    resolution_status: row.resolution_status as ConflictResolutionStatus,
    resolved_by: row.resolved_by,
    resolution_notes: row.resolution_notes,
    resolved_at: row.resolved_at,
    created_at: row.created_at,
  };
}

export async function listSyncConflicts(
  organizationId: string,
  branchId?: string,
): Promise<SyncConflictRow[]> {
  if (shouldUseSandbox()) {
    return sandboxOps.listSyncConflicts(branchId);
  }
  const supabase = requireSupabase();
  let query = supabase
    .from('sync_conflicts')
    .select(
      '*, sync_operation:sync_operations(operation_uuid, device_id, entity_type, entity_id), branch:branches(bakery_id)',
    )
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (branchId) {
    query = query.eq('branch_id', branchId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    mapDbSyncConflictRow(
      row as unknown as Parameters<typeof mapDbSyncConflictRow>[0],
    ),
  );
}

export async function resolveSyncConflict(input: {
  conflictId: string;
  resolutionStatus: Exclude<ConflictResolutionStatus, 'open'>;
  resolutionNotes: string;
}): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.resolveSyncConflict(input.conflictId, input.resolutionStatus, input.resolutionNotes);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_resolve_sync_conflict', {
    p_conflict_id: input.conflictId,
    p_resolution_status: input.resolutionStatus,
    p_notes: input.resolutionNotes.trim(),
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// 7. Phase 6 — Inter-Branch Stock Transfers & Consolidated Reporting Dataset
// ============================================================================

export async function listStockTransfers(
  organizationId: string,
): Promise<StockTransferWithItems[]> {
  if (shouldUseSandbox()) {
    return sandboxOps.listStockTransfers();
  }
  const supabase = requireSupabase();
  const [trfRes, branchRes] = await Promise.all([
    supabase
      .from('stock_transfers')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false }),
    supabase.from('branches').select('id, name, code').eq('organization_id', organizationId),
  ]);
  if (trfRes.error) throw new Error(trfRes.error.message);
  if (branchRes.error) throw new Error(branchRes.error.message);

  const transferIds = (trfRes.data ?? []).map((t) => t.id);
  const itemRes = transferIds.length
    ? await supabase.from('stock_transfer_items').select('*').in('transfer_id', transferIds)
    : { data: [] as StockTransferItemRow[], error: null };
  if (itemRes.error) throw new Error(itemRes.error.message);

  const branchMap = new Map((branchRes.data ?? []).map((b) => [b.id, `${b.name} (${b.code})`]));
  const itemsByTransfer = new Map<string, StockTransferItemRow[]>();
  for (const item of itemRes.data ?? []) {
    const arr = itemsByTransfer.get(item.transfer_id) ?? [];
    arr.push(item);
    itemsByTransfer.set(item.transfer_id, arr);
  }

  return (trfRes.data ?? []).map((t) => ({
    ...t,
    source_branch_name: branchMap.get(t.source_branch_id) ?? t.source_branch_id,
    destination_branch_name: branchMap.get(t.destination_branch_id) ?? t.destination_branch_id,
    items: itemsByTransfer.get(t.id) ?? [],
  }));
}

export async function createStockTransfer(input: {
  organizationId: string;
  userId: string;
  sourceBranchId: string;
  destinationBranchId: string;
  notes?: string;
  items: Array<{
    rawMaterialId: string;
    requestedQty: number;
    unit: InputMaterialUnit;
    actualWeightKg: number | null;
  }>;
}): Promise<StockTransferWithItems> {
  if (shouldUseSandbox()) {
    return sandboxOps.createStockTransfer(input);
  }
  const supabase = requireSupabase();
  const transferNumber = generateDocumentNumber('TRF', 'BR');
  const { data: trf, error: tErr } = await supabase
    .from('stock_transfers')
    .insert({
      organization_id: input.organizationId,
      transfer_number: transferNumber,
      source_branch_id: input.sourceBranchId,
      destination_branch_id: input.destinationBranchId,
      status: 'draft',
      requested_by: input.userId,
      notes: input.notes?.trim() || null,
    })
    .select('*')
    .single();
  if (tErr || !trf) throw new Error(tErr?.message ?? 'تعذر إنشاء طلب التحويل.');

  const { data: items, error: iErr } = await supabase
    .from('stock_transfer_items')
    .insert(
      input.items.map((item) => ({
        organization_id: input.organizationId,
        transfer_id: trf.id,
        raw_material_id: item.rawMaterialId,
        unit: item.unit,
        requested_qty: round3(item.requestedQty),
        actual_weight_kg: item.actualWeightKg,
      })),
    )
    .select('*');
  if (iErr) throw new Error(iErr.message);

  return { ...trf, items: items ?? [] };
}

export async function dispatchStockTransfer(
  transferId: string,
  items: Array<{ rawMaterialId: string; dispatchedQty: number; actualWeightKg: number | null }>,
): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.dispatchStockTransfer(transferId, items);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_dispatch_transfer', {
    p_transfer_id: transferId,
    p_items: items.map((i) => ({
      raw_material_id: i.rawMaterialId,
      dispatched_qty: i.dispatchedQty,
      actual_weight_kg: i.actualWeightKg,
    })),
  });
  if (error) throw new Error(error.message);
}

export async function receiveStockTransfer(
  transferId: string,
  items: Array<{
    rawMaterialId: string;
    receivedQty: number;
    actualWeightKg: number | null;
    discrepancyReason?: string;
  }>,
): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.receiveStockTransfer(transferId, items);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('rpc_receive_transfer', {
    p_transfer_id: transferId,
    p_items: items.map((i) => ({
      raw_material_id: i.rawMaterialId,
      received_qty: i.receivedQty,
      actual_weight_kg: i.actualWeightKg,
      discrepancy_reason: i.discrepancyReason?.trim() || null,
    })),
  });
  if (error) throw new Error(error.message);
}

export async function resolveTransferDiscrepancy(
  transferItemId: string,
  resolution: 'resolved_loss' | 'resolved_returned',
  notes?: string,
): Promise<void> {
  if (shouldUseSandbox()) {
    sandboxOps.resolveTransferDiscrepancy(transferItemId, resolution, notes);
    return;
  }
  const supabase = requireSupabase();
  const { error } = await (
    supabase.rpc as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ error: { message: string } | null }>
  )('rpc_resolve_transfer_discrepancy', {
    p_transfer_item_id: transferItemId,
    p_resolution: resolution,
    p_notes: notes?.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function fetchConsolidatedReportingDataset(
  organizationId: string,
  organizationName: string,
): Promise<ConsolidatedOrgDataset> {
  if (shouldUseSandbox()) {
    return sandboxOps.getConsolidatedReportingDataset();
  }
  const supabase = requireSupabase();
  const [
    settingsRes,
    bakeriesRes,
    branchesRes,
    devicesRes,
    suppliersRes,
    purchasesRes,
    purchaseItemsRes,
    supplierPaymentsRes,
    rawMaterialsRes,
    invBalRes,
    invMovRes,
    prodBalRes,
    prodMovRes,
    batchesRes,
    batchItemsRes,
    sessionsRes,
    salesRes,
    saleItemsRes,
    creditRecRes,
    cashTxRes,
    handoversRes,
    expCatsRes,
    expensesRes,
    employeesRes,
    empPaysRes,
    transfersRes,
    transferItemsRes,
    conflictsRes,
    auditRes,
  ] = await Promise.all([
    supabase
      .from('organization_settings')
      .select('branch_offline_threshold_minutes')
      .eq('organization_id', organizationId)
      .maybeSingle(),
    supabase.from('bakeries').select('*').eq('organization_id', organizationId),
    supabase.from('branches').select('*').eq('organization_id', organizationId),
    supabase.from('devices').select('*').eq('organization_id', organizationId),
    supabase.from('suppliers').select('*').eq('organization_id', organizationId),
    supabase.from('purchases').select('*').eq('organization_id', organizationId),
    supabase.from('purchase_items').select('*').eq('organization_id', organizationId),
    supabase.from('supplier_payments').select('*').eq('organization_id', organizationId),
    supabase.from('raw_materials').select('*').eq('organization_id', organizationId),
    supabase.from('inventory_balances').select('*').eq('organization_id', organizationId),
    supabase
      .from('inventory_movements')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase.from('product_inventory_balances').select('*').eq('organization_id', organizationId),
    supabase
      .from('product_inventory_movements')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase.from('production_batches').select('*').eq('organization_id', organizationId),
    supabase.from('production_batch_items').select('*').eq('organization_id', organizationId),
    supabase.from('cash_sessions').select('*').eq('organization_id', organizationId),
    supabase.from('sales').select('*').eq('organization_id', organizationId),
    supabase.from('sale_items').select('*').eq('organization_id', organizationId),
    supabase.from('customer_credit_receipts').select('*').eq('organization_id', organizationId),
    supabase
      .from('cash_transactions')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase.from('cash_handovers').select('*').eq('organization_id', organizationId),
    supabase.from('expense_categories').select('*').eq('organization_id', organizationId),
    supabase.from('expenses').select('*').eq('organization_id', organizationId),
    supabase.from('employees').select('*').eq('organization_id', organizationId),
    supabase.from('employee_payments').select('*').eq('organization_id', organizationId),
    supabase.from('stock_transfers').select('*').eq('organization_id', organizationId),
    supabase.from('stock_transfer_items').select('*').eq('organization_id', organizationId),
    supabase
      .from('sync_conflicts')
      .select(
        '*, sync_operation:sync_operations(operation_uuid, device_id, entity_type, entity_id), branch:branches(bakery_id)',
      )
      .eq('organization_id', organizationId),
    supabase
      .from('audit_logs')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .limit(500),
  ]);

  const queryErrors = [
    settingsRes.error,
    bakeriesRes.error,
    branchesRes.error,
    devicesRes.error,
    purchasesRes.error,
    salesRes.error,
    batchesRes.error,
    expensesRes.error,
    transfersRes.error,
    conflictsRes.error,
  ].filter(Boolean);
  if (queryErrors.length > 0) {
    throw new Error(queryErrors[0]!.message);
  }

  return {
    organizationName,
    offlineThresholdMinutes: settingsRes.data?.branch_offline_threshold_minutes ?? 15,
    bakeries: bakeriesRes.data ?? [],
    branches: branchesRes.data ?? [],
    devices: devicesRes.data ?? [],
    suppliers: suppliersRes.data ?? [],
    purchases: purchasesRes.data ?? [],
    purchaseItems: purchaseItemsRes.data ?? [],
    supplierPayments: supplierPaymentsRes.data ?? [],
    rawMaterials: rawMaterialsRes.data ?? [],
    inventoryBalances: invBalRes.data ?? [],
    inventoryMovements: invMovRes.data ?? [],
    productInventoryBalances: prodBalRes.data ?? [],
    productInventoryMovements: prodMovRes.data ?? [],
    productionBatches: batchesRes.data ?? [],
    productionBatchItems: batchItemsRes.data ?? [],
    cashSessions: sessionsRes.data ?? [],
    sales: salesRes.data ?? [],
    saleItems: saleItemsRes.data ?? [],
    customerCreditReceipts: creditRecRes.data ?? [],
    cashTransactions: cashTxRes.data ?? [],
    cashHandovers: handoversRes.data ?? [],
    expenseCategories: expCatsRes.data ?? [],
    expenses: expensesRes.data ?? [],
    employees: employeesRes.data ?? [],
    employeePayments: empPaysRes.data ?? [],
    stockTransfers: transfersRes.data ?? [],
    stockTransferItems: transferItemsRes.data ?? [],
    syncConflicts: (conflictsRes.data ?? []).map((row) =>
      mapDbSyncConflictRow(
        row as unknown as Parameters<typeof mapDbSyncConflictRow>[0],
      ),
    ),
    auditLogs: auditRes.data ?? [],
  };
}

