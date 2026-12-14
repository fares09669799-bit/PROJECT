import {
  computeCashShiftVariance,
  computeExpectedCashFromLedger,
  computePosPaymentBreakdown,
  computeProductionBatchCost,
  computeWeightedAverageCost,
  convertToBaseUnit,
  round2,
  round3,
  round4,
} from '../../domain/erpMath';
import { evaluateOfflineSaleServerRules } from '../../domain/syncEngine';
import type {
  ConflictResolutionStatus,
  OutboxRecord,
  SyncBatchItemResult,
  SyncBatchRpcResponse,
  SyncConflictRow,
} from '../../types/offline';
import type {
  BakeryRow,
  BranchRow,
  BranchSettingsRow,
  DeviceRow,
  OrganizationRow,
  PermissionCode,
  ProductPriceRow,
  ProductRow,
  UserAccessContext,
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
  ProductionBatchRow,
  ProductionBatchWithItems,
  PurchaseItemRow,
  PurchasePaymentMethod,
  PurchaseRow,
  PurchaseWithItems,
  RawMaterialBaseUnit,
  RawMaterialCategory,
  RawMaterialRow,
  RecipeItemRow,
  RecipeMaterialUnit,
  RecipeRow,
  RecipeWithItems,
  SalaryType,
  SaleItemRow,
  SaleRow,
  SaleWithItems,
  SupplierPaymentRow,
  SupplierRow,
} from '../../types/erp';
import { generateUuidV7 } from '../../utils/uuid';

const SANDBOX_STORAGE_KEY = 'bakemanager_phase4_sandbox_v1';

let sandboxRuntimeActive = false;

export function isSandboxRuntimeActive(): boolean {
  return sandboxRuntimeActive;
}

export function setSandboxRuntimeActive(active: boolean): void {
  sandboxRuntimeActive = active;
}

const ORG_ID = '01950000-0000-7000-8000-000000000001';
const USER_ID = '01950000-0000-7000-8000-000000000010';
const BAKERY_ID = '01950000-0000-7000-8000-000000000101';
const BRANCH_RIYADH_ID = '01950000-0000-7000-8000-000000000201';
const BRANCH_BAHRI_ID = '01950000-0000-7000-8000-000000000202';
const DEVICE_D01_ID = '01950000-0000-7000-8000-000000000301';
const PRODUCT_BREAD_ID = '01950000-0000-7000-8000-000000000401';
const PRICE_V1_ID = '01950000-0000-7000-8000-000000000501';

const MAT_FLOUR_ID = '01950000-0000-7000-8000-000000000601';
const MAT_YEAST_ID = '01950000-0000-7000-8000-000000000602';
const MAT_OIL_ID = '01950000-0000-7000-8000-000000000603';
const MAT_SALT_ID = '01950000-0000-7000-8000-000000000604';

const SUP_MILLS_ID = '01950000-0000-7000-8000-000000000701';
const SUP_OILS_ID = '01950000-0000-7000-8000-000000000702';
const RECIPE_BALADI_ID = '01950000-0000-7000-8000-000000000801';

const CAT_WAGES_ID = '01950000-0000-7000-8000-000000000901';
const CAT_ELEC_ID = '01950000-0000-7000-8000-000000000902';
const CAT_FUEL_ID = '01950000-0000-7000-8000-000000000903';
const CAT_MAINT_ID = '01950000-0000-7000-8000-000000000904';
const CAT_WATER_ID = '01950000-0000-7000-8000-000000000905';
const CAT_OTHER_ID = '01950000-0000-7000-8000-000000000906';

const EMP_BAKER_ID = '01950000-0000-7000-8000-000000001001';
const EMP_CASHIER_ID = '01950000-0000-7000-8000-000000001002';

export interface SandboxState {
  organization: OrganizationRow;
  bakeries: BakeryRow[];
  branches: BranchRow[];
  branchSettings: BranchSettingsRow[];
  devices: DeviceRow[];
  products: ProductRow[];
  prices: ProductPriceRow[];
  suppliers: SupplierRow[];
  purchases: PurchaseRow[];
  purchaseItems: PurchaseItemRow[];
  supplierPayments: SupplierPaymentRow[];
  rawMaterials: RawMaterialRow[];
  inventoryBalances: InventoryBalanceRow[];
  inventoryMovements: InventoryMovementRow[];
  productInventoryBalances: ProductInventoryBalanceRow[];
  productInventoryMovements: ProductInventoryMovementRow[];
  recipes: RecipeRow[];
  recipeItems: RecipeItemRow[];
  productionBatches: ProductionBatchRow[];
  productionBatchItems: ProductionBatchItemRow[];
  cashSessions: CashSessionRow[];
  sales: SaleRow[];
  saleItems: SaleItemRow[];
  customerCreditReceipts: CustomerCreditReceiptRow[];
  cashTransactions: CashTransactionRow[];
  cashHandovers: CashHandoverRow[];
  expenseCategories: ExpenseCategoryRow[];
  expenses: ExpenseRow[];
  employees: EmployeeRow[];
  employeePayments: EmployeePaymentRow[];
  approvals: ApprovalRow[];
  syncedOperationUuids: string[];
  syncConflicts: SyncConflictRow[];
  saleSequence: number;
  shiftSequence: number;
  batchSequence: number;
}

const ALL_OWNER_PERMISSIONS: PermissionCode[] = [
  'org:manage',
  'user:manage',
  'pricing:manage',
  'dashboard:consolidated',
  'dashboard:branch',
  'supplier:manage',
  'purchase:create',
  'purchase:approve',
  'inventory:read',
  'inventory:adjust',
  'transfer:manage',
  'transfer:receive',
  'production:manage',
  'pos:sell',
  'shift:approve',
  'expense:manage',
  'sync:resolve',
  'report:consolidated',
  'report:branch',
  'audit:read',
  'device:provision',
];

function createSeedState(): SandboxState {
  const now = '2026-12-14T06:00:00.000Z';
  const openSessionId = '01950000-0000-7000-8000-000000002001';
  const seedSaleCreditId = '01950000-0000-7000-8000-000000003001';

  return {
    organization: {
      id: ORG_ID,
      name: 'مخابز النيل البلدية',
      code: 'NILE-BAKERY',
      currency: 'SDG',
      timezone: 'Africa/Khartoum',
      status: 'active',
      created_by: USER_ID,
      created_at: now,
      updated_at: now,
    },
    bakeries: [
      {
        id: BAKERY_ID,
        organization_id: ORG_ID,
        code: 'B1',
        name: 'مخبز النيل الرئيسي',
        address: 'الخرطوم — الرياض',
        phone: '+249912300100',
        email: 'main@nilebakery.sd',
        status: 'active',
        created_at: now,
        updated_at: now,
      },
    ],
    branches: [
      {
        id: BRANCH_RIYADH_ID,
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        code: 'B1F1',
        name: 'فرع الرياض',
        address: 'شارع المشتل، الرياض',
        manager_name: 'عمر الصادق',
        phone: '+249912300101',
        status: 'active',
        working_hours: { open: '05:00', close: '23:00' },
        created_at: now,
        updated_at: now,
      },
      {
        id: BRANCH_BAHRI_ID,
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        code: 'B1F2',
        name: 'فرع بحري',
        address: 'شارع المعونة، بحري',
        manager_name: 'معتز الطيب',
        phone: '+249912300102',
        status: 'active',
        working_hours: { open: '05:00', close: '22:00' },
        created_at: now,
        updated_at: now,
      },
    ],
    branchSettings: [
      {
        id: '01950000-0000-7000-8000-000000000251',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        allow_bank_transfer_pos: true,
        allow_credit_sales: true,
        auto_print_receipt: false,
        require_open_shift_for_pos: true,
        thermal_paper_width: '80mm',
        updated_at: now,
      },
      {
        id: '01950000-0000-7000-8000-000000000252',
        organization_id: ORG_ID,
        branch_id: BRANCH_BAHRI_ID,
        allow_bank_transfer_pos: true,
        allow_credit_sales: false,
        auto_print_receipt: false,
        require_open_shift_for_pos: true,
        thermal_paper_width: '58mm',
        updated_at: now,
      },
    ],
    devices: [
      {
        id: DEVICE_D01_ID,
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        device_code: 'D01',
        device_fingerprint: 'sandbox-fp-d01',
        device_name: 'كاشير فرع الرياض 1',
        platform: 'desktop',
        registered_by: USER_ID,
        last_seen_at: now,
        last_sync_at: now,
        is_active: true,
        created_at: now,
      },
    ],
    products: [
      {
        id: PRODUCT_BREAD_ID,
        organization_id: ORG_ID,
        code: 'BALADI-BREAD',
        name: 'عيش بلدي',
        unit_name: 'loaf',
        is_active: true,
        created_at: now,
      },
    ],
    prices: [
      {
        id: PRICE_V1_ID,
        organization_id: ORG_ID,
        product_id: PRODUCT_BREAD_ID,
        branch_id: null,
        unit_price: 150,
        version: 1,
        effective_from: '2026-12-01T00:00:00.000Z',
        effective_to: null,
        approval_status: 'approved',
        is_active: true,
        approved_by: USER_ID,
        created_at: now,
      },
    ],
    suppliers: [
      {
        id: SUP_MILLS_ID,
        organization_id: ORG_ID,
        code: 'SUP-01',
        name: 'مطاحن سيقا للغلال',
        phone: '+249912400201',
        address: 'المنطقة الصناعية، الخرطوم بحري',
        outstanding_balance: 180000,
        is_active: true,
        created_at: now,
      },
      {
        id: SUP_OILS_ID,
        organization_id: ORG_ID,
        code: 'SUP-02',
        name: 'شركة النيل للزيوت والخميرة',
        phone: '+249912400202',
        address: 'السوق المركزي، الخرطوم',
        outstanding_balance: 0,
        is_active: true,
        created_at: now,
      },
    ],
    purchases: [
      {
        id: '01950000-0000-7000-8000-000000000751',
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        branch_id: BRANCH_RIYADH_ID,
        supplier_id: SUP_MILLS_ID,
        invoice_number: 'PUR-2026-001',
        purchase_date: now,
        payment_method: 'partial',
        total_amount: 450000,
        initial_paid_amount: 270000,
        settled_later_amount: 0,
        remaining_amount: 180000,
        status: 'approved',
        attachment_paths: [],
        created_by: USER_ID,
        approved_by: USER_ID,
        approved_at: now,
        created_at: now,
      },
    ],
    purchaseItems: [
      {
        id: '01950000-0000-7000-8000-000000000761',
        organization_id: ORG_ID,
        purchase_id: '01950000-0000-7000-8000-000000000751',
        raw_material_id: MAT_FLOUR_ID,
        quantity: 10,
        unit: 'sack',
        actual_weight_kg: 490,
        base_qty_converted: 490,
        unit_price: 45000,
        line_total: 450000,
      },
    ],
    supplierPayments: [],
    rawMaterials: [
      {
        id: MAT_FLOUR_ID,
        organization_id: ORG_ID,
        code: 'RM-FLOUR',
        name: 'دقيق قمح بلدي',
        category: 'flour',
        base_unit: 'kg',
        requires_actual_weight: true,
        reorder_level_default: 200,
        is_active: true,
        created_at: now,
      },
      {
        id: MAT_YEAST_ID,
        organization_id: ORG_ID,
        code: 'RM-YEAST',
        name: 'خميرة فورية',
        category: 'yeast',
        base_unit: 'kg',
        requires_actual_weight: false,
        reorder_level_default: 5,
        is_active: true,
        created_at: now,
      },
      {
        id: MAT_OIL_ID,
        organization_id: ORG_ID,
        code: 'RM-OIL',
        name: 'زيت طعام للخبز',
        category: 'oil',
        base_unit: 'liter',
        requires_actual_weight: false,
        reorder_level_default: 15,
        is_active: true,
        created_at: now,
      },
      {
        id: MAT_SALT_ID,
        organization_id: ORG_ID,
        code: 'RM-SALT',
        name: 'ملح طعام ناعم',
        category: 'salt',
        base_unit: 'kg',
        requires_actual_weight: false,
        reorder_level_default: 10,
        is_active: true,
        created_at: now,
      },
    ],
    inventoryBalances: [
      {
        id: '01950000-0000-7000-8000-000000000651',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        raw_material_id: MAT_FLOUR_ID,
        opening_qty: 100,
        in_qty: 490,
        out_qty: 100,
        current_qty: 490,
        reorder_level: 200,
        avg_unit_cost: 918.3673,
        updated_at: now,
      },
      {
        id: '01950000-0000-7000-8000-000000000652',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        raw_material_id: MAT_YEAST_ID,
        opening_qty: 12,
        in_qty: 0,
        out_qty: 1,
        current_qty: 11,
        reorder_level: 5,
        avg_unit_cost: 6500,
        updated_at: now,
      },
      {
        id: '01950000-0000-7000-8000-000000000653',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        raw_material_id: MAT_OIL_ID,
        opening_qty: 40,
        in_qty: 0,
        out_qty: 4,
        current_qty: 36,
        reorder_level: 15,
        avg_unit_cost: 3200,
        updated_at: now,
      },
      {
        id: '01950000-0000-7000-8000-000000000654',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        raw_material_id: MAT_SALT_ID,
        opening_qty: 25,
        in_qty: 0,
        out_qty: 1.5,
        current_qty: 23.5,
        reorder_level: 10,
        avg_unit_cost: 800,
        updated_at: now,
      },
    ],
    inventoryMovements: [
      {
        id: '01950000-0000-7000-8000-000000000681',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        raw_material_id: MAT_FLOUR_ID,
        movement_type: 'purchase_in',
        quantity: 490,
        input_qty: 10,
        input_unit: 'sack',
        actual_weight_kg: 490,
        unit_cost: 918.3673,
        balance_before: 100,
        balance_after: 590,
        reference_type: 'purchases',
        reference_id: '01950000-0000-7000-8000-000000000751',
        idempotency_key: 'seed-pur-1',
        created_by: USER_ID,
        notes: 'توريد 10 جوالات دقيق بالوزن الفعلي 490 كجم',
        created_at: now,
      },
    ],
    productInventoryBalances: [
      {
        id: '01950000-0000-7000-8000-000000000691',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        product_id: PRODUCT_BREAD_ID,
        opening_qty: 0,
        in_qty: 1200,
        out_qty: 250,
        current_qty: 950,
        is_negative_alert: false,
        avg_unit_cost: 112.5,
        updated_at: now,
      },
    ],
    productInventoryMovements: [
      {
        id: '01950000-0000-7000-8000-000000000695',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        product_id: PRODUCT_BREAD_ID,
        movement_type: 'production_in',
        quantity: 1200,
        unit_cost: 112.5,
        balance_before: 0,
        balance_after: 1200,
        reference_type: 'production_batches',
        reference_id: '01950000-0000-7000-8000-000000000851',
        idempotency_key: 'seed-prod-bread-1',
        created_by: USER_ID,
        notes: 'دفعة الفجر القياسية',
        created_at: now,
      },
    ],
    recipes: [
      {
        id: RECIPE_BALADI_ID,
        organization_id: ORG_ID,
        product_id: PRODUCT_BREAD_ID,
        name: 'وصفة العيش البلدي القياسية (500 رغيفة)',
        standard_output_loaves: 500,
        version: 1,
        is_active: true,
        created_by: USER_ID,
        created_at: now,
      },
    ],
    recipeItems: [
      {
        id: '01950000-0000-7000-8000-000000000811',
        organization_id: ORG_ID,
        recipe_id: RECIPE_BALADI_ID,
        raw_material_id: MAT_FLOUR_ID,
        theoretical_qty: 50,
        unit: 'kg',
      },
      {
        id: '01950000-0000-7000-8000-000000000812',
        organization_id: ORG_ID,
        recipe_id: RECIPE_BALADI_ID,
        raw_material_id: MAT_YEAST_ID,
        theoretical_qty: 500,
        unit: 'g',
      },
      {
        id: '01950000-0000-7000-8000-000000000813',
        organization_id: ORG_ID,
        recipe_id: RECIPE_BALADI_ID,
        raw_material_id: MAT_OIL_ID,
        theoretical_qty: 2,
        unit: 'liter',
      },
      {
        id: '01950000-0000-7000-8000-000000000814',
        organization_id: ORG_ID,
        recipe_id: RECIPE_BALADI_ID,
        raw_material_id: MAT_SALT_ID,
        theoretical_qty: 750,
        unit: 'g',
      },
    ],
    productionBatches: [
      {
        id: '01950000-0000-7000-8000-000000000851',
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        branch_id: BRANCH_RIYADH_ID,
        recipe_id: RECIPE_BALADI_ID,
        batch_number: 'PRD-B1F1-001',
        produced_at: now,
        supervisor_id: USER_ID,
        produced_loaves: 1225,
        damaged_loaves: 25,
        sellable_loaves: 1200,
        total_material_cost: 135000,
        unit_loaf_cost: 112.5,
        status: 'posted',
        posted_at: now,
        posted_by: USER_ID,
        notes: 'دفعة الفجر الأولى',
        created_at: now,
      },
    ],
    productionBatchItems: [
      {
        id: '01950000-0000-7000-8000-000000000861',
        organization_id: ORG_ID,
        production_batch_id: '01950000-0000-7000-8000-000000000851',
        raw_material_id: MAT_FLOUR_ID,
        theoretical_qty: 122.5,
        actual_qty: 124,
        variance_qty: 1.5,
        unit_cost: 918.3673,
        total_cost: 113877.55,
      },
    ],
    cashSessions: [
      {
        id: openSessionId,
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        branch_id: BRANCH_RIYADH_ID,
        cashier_id: USER_ID,
        device_id: DEVICE_D01_ID,
        session_number: 'SH-B1F1-001',
        opened_at: now,
        closed_at: null,
        opening_cash: 15000,
        client_expected_cash: null,
        expected_cash: 45000,
        actual_cash: null,
        variance_amount: null,
        variance_reason: null,
        status: 'open',
        manager_approved_by: null,
        manager_approved_at: null,
        idempotency_key: 'seed-shift-1',
        sync_status: 'synced',
        created_at: now,
      },
    ],
    sales: [
      {
        id: seedSaleCreditId,
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        branch_id: BRANCH_RIYADH_ID,
        cash_session_id: openSessionId,
        cashier_id: USER_ID,
        created_by: USER_ID,
        device_id: DEVICE_D01_ID,
        sale_number: 'B1F1-D01-00001',
        total_quantity: 250,
        total_amount: 37500,
        cash_received_amount: 30000,
        bank_transfer_amount: 0,
        amount_received: 30000,
        change_amount: 0,
        remaining_amount: 7500,
        payment_method: 'mixed',
        local_created_at: now,
        server_received_at: now,
        idempotency_key: 'seed-sale-1',
        sync_status: 'synced',
        is_voided: false,
        void_reason: null,
      },
    ],
    saleItems: [
      {
        id: '01950000-0000-7000-8000-000000003011',
        organization_id: ORG_ID,
        sale_id: seedSaleCreditId,
        product_id: PRODUCT_BREAD_ID,
        product_price_id: PRICE_V1_ID,
        quantity: 250,
        unit_price: 150,
        line_total: 37500,
      },
    ],
    customerCreditReceipts: [],
    cashTransactions: [
      {
        id: '01950000-0000-7000-8000-000000004001',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        cash_session_id: openSessionId,
        transaction_type: 'opening',
        direction: 'in',
        amount: 15000,
        reference_type: 'cash_sessions',
        reference_id: openSessionId,
        idempotency_key: 'seed-cash-open-1',
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: 'رصيد افتتاحي للوردية الصباحية',
      },
      {
        id: '01950000-0000-7000-8000-000000004002',
        organization_id: ORG_ID,
        branch_id: BRANCH_RIYADH_ID,
        cash_session_id: openSessionId,
        transaction_type: 'sale_receipt',
        direction: 'in',
        amount: 30000,
        reference_type: 'sales',
        reference_id: seedSaleCreditId,
        idempotency_key: 'seed-cash-sale-1',
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: 'مبيعات نقدية فاتورة #B1F1-D01-00001',
      },
    ],
    cashHandovers: [],
    expenseCategories: [
      { id: CAT_WAGES_ID, organization_id: ORG_ID, code: 'wages', name_ar: 'الأجور والرواتب', is_system: true },
      { id: CAT_ELEC_ID, organization_id: ORG_ID, code: 'electricity', name_ar: 'الكهرباء', is_system: true },
      { id: CAT_FUEL_ID, organization_id: ORG_ID, code: 'fuel', name_ar: 'الوقود', is_system: true },
      { id: CAT_MAINT_ID, organization_id: ORG_ID, code: 'maintenance', name_ar: 'الصيانة', is_system: true },
      { id: CAT_WATER_ID, organization_id: ORG_ID, code: 'water', name_ar: 'المياه', is_system: true },
      { id: CAT_OTHER_ID, organization_id: ORG_ID, code: 'other', name_ar: 'مصروفات أخرى', is_system: true },
    ],
    expenses: [],
    employees: [
      {
        id: EMP_BAKER_ID,
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        branch_id: BRANCH_RIYADH_ID,
        profile_id: null,
        full_name: 'محمد الأمين الخباز',
        job_title: 'فران رئيسي',
        phone: '+249912500301',
        salary_type: 'daily',
        base_rate: 12000,
        status: 'active',
        hired_at: '2026-01-15',
        created_at: now,
      },
      {
        id: EMP_CASHIER_ID,
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        branch_id: BRANCH_RIYADH_ID,
        profile_id: USER_ID,
        full_name: 'أحمد حسن البنكجي',
        job_title: 'بنكجي الوردية الصباحية',
        phone: '+249912500302',
        salary_type: 'per_shift',
        base_rate: 8000,
        status: 'active',
        hired_at: '2026-03-01',
        created_at: now,
      },
    ],
    employeePayments: [],
    approvals: [],
    syncedOperationUuids: ['seed-shift-1', 'seed-sale-1'],
    syncConflicts: [
      {
        id: '01950000-0000-7000-8000-000000009001',
        organization_id: ORG_ID,
        bakery_id: BAKERY_ID,
        branch_id: BRANCH_RIYADH_ID,
        device_id: DEVICE_D01_ID,
        operation_uuid: '01950000-0000-7000-8000-000000009101',
        conflict_type: 'price_mismatch',
        entity_type: 'sale',
        entity_id: '01950000-0000-7000-8000-000000009201',
        client_payload: {
          operation_type: 'SALE_CREATE',
          local_timestamp: '2026-12-14T05:40:00.000Z',
          payload: {
            quantity_loaves: 25,
            unit_price_sdg: 140,
            total_amount_sdg: 3500,
            payment_method: 'cash',
          },
        },
        server_snapshot: {
          expected_price_sdg: 150,
          effective_from: '2026-12-01T00:00:00.000Z',
          grace_hours: 24,
          reason: 'سعر الرغيفة المعتمد على الخادم 150 SDG بينما أرسل الجهاز 140 SDG بعد انتهاء نافذة السماح',
        },
        status: 'open',
        resolved_by: null,
        resolution_notes: null,
        resolved_at: null,
        created_at: now,
      },
    ],
    saleSequence: 2,
    shiftSequence: 2,
    batchSequence: 2,
  };
}

let cachedState: SandboxState | null = null;

function loadState(): SandboxState {
  if (cachedState) return cachedState;
  try {
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SandboxState>;
      const base = createSeedState();
      cachedState = {
        ...base,
        ...parsed,
        syncedOperationUuids: parsed.syncedOperationUuids ?? base.syncedOperationUuids,
        syncConflicts: parsed.syncConflicts ?? base.syncConflicts,
      };
      return cachedState;
    }
  } catch {
    // ignore corrupted local storage and re-seed
  }
  cachedState = createSeedState();
  saveState(cachedState);
  return cachedState;
}

function saveState(state: SandboxState): void {
  cachedState = state;
  try {
    window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota failures
  }
}

export function resetSandboxState(): void {
  cachedState = createSeedState();
  saveState(cachedState);
}

export function createSandboxAccessContext(): UserAccessContext {
  const st = loadState();
  return {
    userId: USER_ID,
    profile: {
      id: USER_ID,
      full_name: 'فارس المالك (وضع المعاينة)',
      email: 'owner@nilebakery.sd',
      phone: '+249912300001',
      default_organization_id: ORG_ID,
      is_active: true,
      created_at: st.organization.created_at,
      updated_at: st.organization.updated_at,
    },
    organizations: [st.organization],
    activeOrganization: st.organization,
    primaryRoleCode: 'organization_owner',
    roleLabelAr: 'مالك المؤسسة',
    delegatedBakeryIds: st.bakeries.map((b) => b.id),
    assignedBranchIds: st.branches.map((b) => b.id),
    accessibleBakeries: st.bakeries,
    accessibleBranches: st.branches,
    permissions: ALL_OWNER_PERMISSIONS,
    fetchedAt: new Date().toISOString(),
  };
}

export function getSandboxSnapshot(): SandboxState {
  return loadState();
}

export const sandboxOps = {
  getBranchSettings(branchId: string): BranchSettingsRow | null {
    return loadState().branchSettings.find((s) => s.branch_id === branchId) ?? null;
  },

  getProductsAndPrices(): { products: ProductRow[]; prices: ProductPriceRow[] } {
    const st = loadState();
    return { products: [...st.products], prices: [...st.prices] };
  },

  getDevices(branchId?: string): DeviceRow[] {
    const st = loadState();
    return branchId ? st.devices.filter((d) => d.branch_id === branchId) : [...st.devices];
  },

  listSuppliers(): SupplierRow[] {
    return [...loadState().suppliers];
  },

  createSupplier(input: { code: string; name: string; phone?: string; address?: string }): SupplierRow {
    const st = loadState();
    const cleanCode = input.code.trim().toUpperCase();
    if (st.suppliers.some((s) => s.code === cleanCode)) {
      throw new Error('رمز المورد مستخدم مسبقاً.');
    }
    const row: SupplierRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      code: cleanCode,
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      outstanding_balance: 0,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    st.suppliers = [row, ...st.suppliers];
    saveState(st);
    return row;
  },

  listPurchases(branchId: string): PurchaseWithItems[] {
    const st = loadState();
    const supMap = new Map(st.suppliers.map((s) => [s.id, s.name]));
    return st.purchases
      .filter((p) => p.branch_id === branchId)
      .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))
      .map((p) => ({
        ...p,
        supplier_name: supMap.get(p.supplier_id) ?? '—',
        items: st.purchaseItems.filter((i) => i.purchase_id === p.id),
      }));
  },

  createDraftPurchase(input: {
    branchId: string;
    supplierId: string;
    invoiceNumber: string;
    paymentMethod: PurchasePaymentMethod;
    initialPaidAmount: number;
    attachmentPaths?: string[];
    items: Array<{
      rawMaterialId: string;
      quantity: number;
      unit: InputMaterialUnit;
      actualWeightKg: number | null;
      unitPrice: number;
    }>;
  }): PurchaseWithItems {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    if (!branch) throw new Error('الفرع غير موجود.');
    if (input.items.length === 0) throw new Error('يجب إضافة مادة واحدة على الأقل للفاتورة.');

    const purchaseId = generateUuidV7();
    const now = new Date().toISOString();

    let totalAmount = 0;
    const builtItems: PurchaseItemRow[] = input.items.map((item) => {
      const mat = st.rawMaterials.find((m) => m.id === item.rawMaterialId);
      if (!mat) throw new Error('المادة الخام غير موجودة.');
      const baseQty = convertToBaseUnit(
        item.quantity,
        item.unit,
        mat.base_unit as RawMaterialBaseUnit,
        item.actualWeightKg,
      );
      const lineTotal = round2(item.quantity * item.unitPrice);
      totalAmount = round2(totalAmount + lineTotal);
      return {
        id: generateUuidV7(),
        organization_id: ORG_ID,
        purchase_id: purchaseId,
        raw_material_id: item.rawMaterialId,
        quantity: round3(item.quantity),
        unit: item.unit,
        actual_weight_kg: item.actualWeightKg,
        base_qty_converted: baseQty,
        unit_price: round2(item.unitPrice),
        line_total: lineTotal,
      };
    });

    const initialPaid =
      input.paymentMethod === 'cash'
        ? totalAmount
        : input.paymentMethod === 'credit'
          ? 0
          : round2(input.initialPaidAmount);

    if (initialPaid < 0 || initialPaid > totalAmount) {
      throw new Error('المبلغ المدفوع عند الإنشاء لا يمكن أن يتجاوز إجمالي الفاتورة.');
    }

    const row: PurchaseRow = {
      id: purchaseId,
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      supplier_id: input.supplierId,
      invoice_number: input.invoiceNumber.trim().toUpperCase(),
      purchase_date: now,
      payment_method: input.paymentMethod,
      total_amount: totalAmount,
      initial_paid_amount: initialPaid,
      settled_later_amount: 0,
      remaining_amount: round2(totalAmount - initialPaid),
      status: 'draft',
      attachment_paths: input.attachmentPaths ?? [],
      created_by: USER_ID,
      approved_by: null,
      approved_at: null,
      created_at: now,
    };

    st.purchases = [row, ...st.purchases];
    st.purchaseItems = [...builtItems, ...st.purchaseItems];
    saveState(st);

    const supName = st.suppliers.find((s) => s.id === row.supplier_id)?.name ?? '—';
    return { ...row, supplier_name: supName, items: builtItems };
  },

  approvePurchase(purchaseId: string, cashSessionId: string | null): void {
    const st = loadState();
    const pur = st.purchases.find((p) => p.id === purchaseId);
    if (!pur) throw new Error('فاتورة الشراء غير موجودة.');
    if (pur.status !== 'draft') throw new Error('تم اعتماد أو إلغاء الفاتورة مسبقاً.');

    const items = st.purchaseItems.filter((i) => i.purchase_id === purchaseId);
    if (items.length === 0) throw new Error('الفاتورة لا تحتوي على أصناف.');
    const now = new Date().toISOString();

    for (const item of items) {
      const mat = st.rawMaterials.find((m) => m.id === item.raw_material_id);
      if (!mat) throw new Error('المادة الخام غير موجودة.');
      const baseQty = convertToBaseUnit(
        item.quantity,
        item.unit as InputMaterialUnit,
        mat.base_unit as RawMaterialBaseUnit,
        item.actual_weight_kg,
      );
      const unitCostBase = round4(item.line_total / baseQty);

      let bal = st.inventoryBalances.find(
        (b) => b.branch_id === pur.branch_id && b.raw_material_id === item.raw_material_id,
      );
      if (!bal) {
        bal = {
          id: generateUuidV7(),
          organization_id: ORG_ID,
          branch_id: pur.branch_id,
          raw_material_id: item.raw_material_id,
          opening_qty: 0,
          in_qty: 0,
          out_qty: 0,
          current_qty: 0,
          reorder_level: mat.reorder_level_default,
          avg_unit_cost: 0,
          updated_at: now,
        };
        st.inventoryBalances.push(bal);
      }

      const prevQty = bal.current_qty;
      const { newQty, newAvgCost } = computeWeightedAverageCost(
        bal.current_qty,
        bal.avg_unit_cost,
        baseQty,
        item.line_total,
      );
      bal.in_qty = round3(bal.in_qty + baseQty);
      bal.current_qty = newQty;
      bal.avg_unit_cost = newAvgCost;
      bal.updated_at = now;

      st.inventoryMovements.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: pur.branch_id,
        raw_material_id: item.raw_material_id,
        movement_type: 'purchase_in',
        quantity: baseQty,
        input_qty: item.quantity,
        input_unit: item.unit,
        actual_weight_kg: item.actual_weight_kg,
        unit_cost: unitCostBase,
        balance_before: prevQty,
        balance_after: newQty,
        reference_type: 'purchases',
        reference_id: pur.id,
        idempotency_key: `purchase:${pur.id}:item:${item.id}`,
        created_by: USER_ID,
        notes: `اعتماد فاتورة شراء #${pur.invoice_number}`,
        created_at: now,
      });
    }

    if (pur.initial_paid_amount > 0) {
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: pur.branch_id,
        cash_session_id: cashSessionId,
        transaction_type: 'purchase_payment',
        direction: 'out',
        amount: pur.initial_paid_amount,
        reference_type: 'purchases',
        reference_id: pur.id,
        idempotency_key: `purchase_cash:${pur.id}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: `سداد فاتورة شراء ${pur.invoice_number}`,
      });
    }

    const remaining = round2(pur.total_amount - pur.initial_paid_amount);
    if (remaining > 0) {
      const sup = st.suppliers.find((s) => s.id === pur.supplier_id);
      if (sup) {
        sup.outstanding_balance = round2(sup.outstanding_balance + remaining);
      }
    }

    pur.status = 'approved';
    pur.approved_by = USER_ID;
    pur.approved_at = now;
    saveState(st);
  },

  listSupplierPayments(branchId: string): SupplierPaymentRow[] {
    return loadState().supplierPayments.filter((sp) => sp.branch_id === branchId);
  },

  recordSupplierPayment(input: {
    branchId: string;
    supplierId: string;
    purchaseId: string | null;
    cashSessionId: string | null;
    paymentSource: PaymentSource;
    amount: number;
    notes?: string;
  }): SupplierPaymentRow {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    const sup = st.suppliers.find((s) => s.id === input.supplierId);
    if (!branch || !sup) throw new Error('المورد أو الفرع غير موجود.');
    const amt = round2(input.amount);
    if (amt <= 0 || amt > sup.outstanding_balance) {
      throw new Error('مبلغ السداد يتجاوز الرصيد المستحق للمورد.');
    }

    if (input.purchaseId) {
      const pur = st.purchases.find((p) => p.id === input.purchaseId);
      if (!pur || pur.status !== 'approved' || amt > (pur.remaining_amount ?? 0)) {
        throw new Error('مبلغ السداد يتجاوز المتبقي على الفاتورة.');
      }
      pur.settled_later_amount = round2(pur.settled_later_amount + amt);
      pur.remaining_amount = round2(pur.total_amount - pur.initial_paid_amount - pur.settled_later_amount);
    }

    const now = new Date().toISOString();
    const key = generateUuidV7();
    const payment: SupplierPaymentRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      supplier_id: sup.id,
      purchase_id: input.purchaseId,
      cash_session_id: input.cashSessionId,
      payment_source: input.paymentSource,
      amount: amt,
      paid_at: now,
      idempotency_key: key,
      status: 'posted',
      notes: input.notes?.trim() || null,
      created_by: USER_ID,
      created_at: now,
    };

    sup.outstanding_balance = round2(sup.outstanding_balance - amt);
    st.supplierPayments.unshift(payment);

    if (input.paymentSource === 'branch_cash') {
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: branch.id,
        cash_session_id: input.cashSessionId,
        transaction_type: 'supplier_payment',
        direction: 'out',
        amount: amt,
        reference_type: 'supplier_payments',
        reference_id: payment.id,
        idempotency_key: `sup_pay:${key}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: input.notes?.trim() || `سداد مورد: ${sup.name}`,
      });
    }

    saveState(st);
    return payment;
  },

  listRawMaterials(): RawMaterialRow[] {
    return [...loadState().rawMaterials];
  },

  createRawMaterial(input: {
    code: string;
    name: string;
    category: RawMaterialCategory;
    baseUnit: RawMaterialBaseUnit;
    requiresActualWeight: boolean;
    reorderLevelDefault: number;
  }): RawMaterialRow {
    const st = loadState();
    const code = input.code.trim().toUpperCase();
    if (st.rawMaterials.some((m) => m.code === code)) {
      throw new Error('رمز المادة الخام مستخدم مسبقاً.');
    }
    const row: RawMaterialRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      code,
      name: input.name.trim(),
      category: input.category,
      base_unit: input.baseUnit,
      requires_actual_weight: input.requiresActualWeight,
      reorder_level_default: round3(Math.max(0, input.reorderLevelDefault)),
      is_active: true,
      created_at: new Date().toISOString(),
    };
    st.rawMaterials.push(row);
    saveState(st);
    return row;
  },

  listInventorySnapshot(branchId: string): {
    rawBalances: InventoryBalanceRow[];
    rawMovements: InventoryMovementRow[];
    breadBalances: ProductInventoryBalanceRow[];
    breadMovements: ProductInventoryMovementRow[];
  } {
    const st = loadState();
    return {
      rawBalances: st.inventoryBalances.filter((b) => b.branch_id === branchId),
      rawMovements: st.inventoryMovements.filter((m) => m.branch_id === branchId),
      breadBalances: st.productInventoryBalances.filter((b) => b.branch_id === branchId),
      breadMovements: st.productInventoryMovements.filter((m) => m.branch_id === branchId),
    };
  },

  recordInventoryAdjustment(input: {
    branchId: string;
    rawMaterialId: string;
    movementType: 'opening' | 'waste_out' | 'adjustment_in' | 'adjustment_out';
    inputQty: number;
    inputUnit: InputMaterialUnit;
    actualWeightKg: number | null;
    unitCost: number;
    notes?: string;
  }): void {
    const st = loadState();
    const mat = st.rawMaterials.find((m) => m.id === input.rawMaterialId);
    if (!mat) throw new Error('المادة الخام غير موجودة.');
    const baseQty = convertToBaseUnit(
      input.inputQty,
      input.inputUnit,
      mat.base_unit as RawMaterialBaseUnit,
      input.actualWeightKg,
    );
    const now = new Date().toISOString();

    let bal = st.inventoryBalances.find(
      (b) => b.branch_id === input.branchId && b.raw_material_id === mat.id,
    );
    if (!bal) {
      bal = {
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: input.branchId,
        raw_material_id: mat.id,
        opening_qty: 0,
        in_qty: 0,
        out_qty: 0,
        current_qty: 0,
        reorder_level: mat.reorder_level_default,
        avg_unit_cost: 0,
        updated_at: now,
      };
      st.inventoryBalances.push(bal);
    }

    const before = bal.current_qty;
    let effectiveCost = bal.avg_unit_cost;

    if (input.movementType === 'opening' || input.movementType === 'adjustment_in') {
      effectiveCost = input.unitCost > 0 ? input.unitCost : bal.avg_unit_cost;
      const { newQty, newAvgCost } = computeWeightedAverageCost(
        bal.current_qty,
        bal.avg_unit_cost,
        baseQty,
        round2(baseQty * effectiveCost),
      );
      if (input.movementType === 'opening') {
        bal.opening_qty = round3(bal.opening_qty + baseQty);
      } else {
        bal.in_qty = round3(bal.in_qty + baseQty);
      }
      bal.current_qty = newQty;
      bal.avg_unit_cost = newAvgCost;
    } else {
      if (bal.current_qty < baseQty) {
        throw new Error('الرصيد الحالي لا يكفي لتسجيل هذا المنصرف أو الهالك.');
      }
      bal.out_qty = round3(bal.out_qty + baseQty);
      bal.current_qty = round3(bal.current_qty - baseQty);
    }
    bal.updated_at = now;

    st.inventoryMovements.unshift({
      id: generateUuidV7(),
      organization_id: ORG_ID,
      branch_id: input.branchId,
      raw_material_id: mat.id,
      movement_type: input.movementType,
      quantity: baseQty,
      input_qty: input.inputQty,
      input_unit: input.inputUnit,
      actual_weight_kg: input.actualWeightKg,
      unit_cost: effectiveCost,
      balance_before: before,
      balance_after: bal.current_qty,
      reference_type: 'inventory_adjustments',
      reference_id: bal.id,
      idempotency_key: generateUuidV7(),
      created_by: USER_ID,
      notes: input.notes?.trim() || null,
      created_at: now,
    });
    saveState(st);
  },

  recordBreadWaste(input: {
    branchId: string;
    productId: string;
    movementType: 'stale_waste_out' | 'adjustment_in' | 'adjustment_out' | 'opening';
    quantity: number;
    notes?: string;
  }): void {
    const st = loadState();
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error('عدد الأرغفة يجب أن يكون عدداً صحيحاً موجباً.');
    }
    const now = new Date().toISOString();
    let bal = st.productInventoryBalances.find(
      (b) => b.branch_id === input.branchId && b.product_id === input.productId,
    );
    if (!bal) {
      bal = {
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: input.branchId,
        product_id: input.productId,
        opening_qty: 0,
        in_qty: 0,
        out_qty: 0,
        current_qty: 0,
        is_negative_alert: false,
        avg_unit_cost: 0,
        updated_at: now,
      };
      st.productInventoryBalances.push(bal);
    }
    const before = bal.current_qty;
    if (input.movementType === 'opening' || input.movementType === 'adjustment_in') {
      if (input.movementType === 'opening') bal.opening_qty += input.quantity;
      else bal.in_qty += input.quantity;
      bal.current_qty += input.quantity;
    } else {
      bal.out_qty += input.quantity;
      bal.current_qty -= input.quantity;
    }
    bal.is_negative_alert = bal.current_qty < 0;
    bal.updated_at = now;

    st.productInventoryMovements.unshift({
      id: generateUuidV7(),
      organization_id: ORG_ID,
      branch_id: input.branchId,
      product_id: input.productId,
      movement_type: input.movementType,
      quantity: input.quantity,
      unit_cost: bal.avg_unit_cost,
      balance_before: before,
      balance_after: bal.current_qty,
      reference_type: 'product_adjustments',
      reference_id: bal.id,
      idempotency_key: generateUuidV7(),
      created_by: USER_ID,
      notes: input.notes?.trim() || null,
      created_at: now,
    });
    saveState(st);
  },

  listRecipes(): RecipeWithItems[] {
    const st = loadState();
    return st.recipes.map((r) => ({
      ...r,
      items: st.recipeItems.filter((i) => i.recipe_id === r.id),
    }));
  },

  createRecipe(input: {
    productId: string;
    name: string;
    standardOutputLoaves: number;
    items: Array<{ rawMaterialId: string; theoreticalQty: number; unit: RecipeMaterialUnit }>;
  }): RecipeWithItems {
    const st = loadState();
    if (input.items.length === 0) throw new Error('يجب إضافة مكون واحد على الأقل للوصفة.');
    const nextVersion =
      st.recipes
        .filter((r) => r.product_id === input.productId)
        .reduce((max, r) => Math.max(max, r.version), 0) + 1;
    const recipeId = generateUuidV7();
    const now = new Date().toISOString();

    const recipe: RecipeRow = {
      id: recipeId,
      organization_id: ORG_ID,
      product_id: input.productId,
      name: input.name.trim(),
      standard_output_loaves: input.standardOutputLoaves,
      version: nextVersion,
      is_active: true,
      created_by: USER_ID,
      created_at: now,
    };

    const items: RecipeItemRow[] = input.items.map((item) => ({
      id: generateUuidV7(),
      organization_id: ORG_ID,
      recipe_id: recipeId,
      raw_material_id: item.rawMaterialId,
      theoretical_qty: round3(item.theoreticalQty),
      unit: item.unit,
    }));

    st.recipes.unshift(recipe);
    st.recipeItems.push(...items);
    saveState(st);
    return { ...recipe, items };
  },

  listProductionBatches(branchId: string): ProductionBatchWithItems[] {
    const st = loadState();
    const recipeMap = new Map(st.recipes.map((r) => [r.id, r.name]));
    return st.productionBatches
      .filter((b) => b.branch_id === branchId)
      .sort((a, b) => b.produced_at.localeCompare(a.produced_at))
      .map((b) => ({
        ...b,
        recipe_name: recipeMap.get(b.recipe_id) ?? '—',
        items: st.productionBatchItems.filter((i) => i.production_batch_id === b.id),
      }));
  },

  createDraftProductionBatch(input: {
    branchId: string;
    recipeId: string;
    producedLoaves: number;
    damagedLoaves: number;
    notes?: string;
    items: Array<{ rawMaterialId: string; theoreticalQty: number; actualQty: number }>;
  }): ProductionBatchWithItems {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    if (!branch) throw new Error('الفرع غير موجود.');
    if (input.damagedLoaves > input.producedLoaves) {
      throw new Error('عدد الأرغفة التالفة لا يمكن أن يتجاوز الأرغفة المنتجة.');
    }

    const batchId = generateUuidV7();
    const now = new Date().toISOString();
    const seq = String(st.batchSequence++).padStart(3, '0');
    const batch: ProductionBatchRow = {
      id: batchId,
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      recipe_id: input.recipeId,
      batch_number: `PRD-${branch.code}-${seq}`,
      produced_at: now,
      supervisor_id: USER_ID,
      produced_loaves: input.producedLoaves,
      damaged_loaves: input.damagedLoaves,
      sellable_loaves: input.producedLoaves - input.damagedLoaves,
      total_material_cost: 0,
      unit_loaf_cost: 0,
      status: 'draft',
      posted_at: null,
      posted_by: null,
      notes: input.notes?.trim() || null,
      created_at: now,
    };

    const items: ProductionBatchItemRow[] = input.items.map((item) => ({
      id: generateUuidV7(),
      organization_id: ORG_ID,
      production_batch_id: batchId,
      raw_material_id: item.rawMaterialId,
      theoretical_qty: round3(item.theoreticalQty),
      actual_qty: round3(item.actualQty),
      variance_qty: round3(item.actualQty - item.theoreticalQty),
      unit_cost: 0,
      total_cost: 0,
    }));

    st.productionBatches.unshift(batch);
    st.productionBatchItems.push(...items);
    saveState(st);
    const recipeName = st.recipes.find((r) => r.id === batch.recipe_id)?.name ?? '—';
    return { ...batch, recipe_name: recipeName, items };
  },

  postProductionBatch(batchId: string): void {
    const st = loadState();
    const batch = st.productionBatches.find((b) => b.id === batchId);
    if (!batch) throw new Error('دفعة الإنتاج غير موجودة.');
    if (batch.status !== 'draft') throw new Error('تم ترحيل الدفعة مسبقاً.');

    const recipe = st.recipes.find((r) => r.id === batch.recipe_id);
    if (!recipe) throw new Error('الوصفة غير موجودة.');

    const items = st.productionBatchItems.filter((i) => i.production_batch_id === batchId);
    const costInput = items.map((i) => {
      const bal = st.inventoryBalances.find(
        (b) => b.branch_id === batch.branch_id && b.raw_material_id === i.raw_material_id,
      );
      if (i.actual_qty > 0 && (!bal || bal.current_qty < i.actual_qty)) {
        const matName = st.rawMaterials.find((m) => m.id === i.raw_material_id)?.name ?? i.raw_material_id;
        throw new Error(`رصيد المادة الخام غير كافٍ للترحيل: ${matName}`);
      }
      return {
        raw_material_id: i.raw_material_id,
        theoretical_qty: i.theoretical_qty,
        actual_qty: i.actual_qty,
        avg_unit_cost: bal?.avg_unit_cost ?? 0,
      };
    });

    const costRes = computeProductionBatchCost({
      producedLoaves: batch.produced_loaves,
      damagedLoaves: batch.damaged_loaves,
      items: costInput,
    });
    const now = new Date().toISOString();

    // Deduct raw materials
    for (const line of costRes.lineCosts) {
      const itemRow = items.find((i) => i.raw_material_id === line.raw_material_id);
      if (itemRow) {
        itemRow.unit_cost = line.unit_cost;
        itemRow.total_cost = line.total_cost;
      }
      if (line.actual_qty > 0) {
        const bal = st.inventoryBalances.find(
          (b) => b.branch_id === batch.branch_id && b.raw_material_id === line.raw_material_id,
        );
        const mat = st.rawMaterials.find((m) => m.id === line.raw_material_id);
        if (bal && mat) {
          const before = bal.current_qty;
          bal.out_qty = round3(bal.out_qty + line.actual_qty);
          bal.current_qty = round3(bal.current_qty - line.actual_qty);
          bal.updated_at = now;
          st.inventoryMovements.unshift({
            id: generateUuidV7(),
            organization_id: ORG_ID,
            branch_id: batch.branch_id,
            raw_material_id: line.raw_material_id,
            movement_type: 'production_out',
            quantity: line.actual_qty,
            input_qty: line.actual_qty,
            input_unit: mat.base_unit,
            actual_weight_kg: null,
            unit_cost: line.unit_cost,
            balance_before: before,
            balance_after: bal.current_qty,
            reference_type: 'production_batches',
            reference_id: batch.id,
            idempotency_key: `prod:${batch.id}:mat:${line.raw_material_id}`,
            created_by: USER_ID,
            notes: `صرف إنتاج دفعة #${batch.batch_number}`,
            created_at: now,
          });
        }
      }
    }

    // Add sellable loaves to finished bread inventory
    if (costRes.sellableLoaves > 0) {
      let pbal = st.productInventoryBalances.find(
        (p) => p.branch_id === batch.branch_id && p.product_id === recipe.product_id,
      );
      if (!pbal) {
        pbal = {
          id: generateUuidV7(),
          organization_id: ORG_ID,
          branch_id: batch.branch_id,
          product_id: recipe.product_id,
          opening_qty: 0,
          in_qty: 0,
          out_qty: 0,
          current_qty: 0,
          is_negative_alert: false,
          avg_unit_cost: 0,
          updated_at: now,
        };
        st.productInventoryBalances.push(pbal);
      }

      const before = pbal.current_qty;
      const newQty = before + costRes.sellableLoaves;
      const newAvg =
        newQty > 0 && before > 0
          ? round4((before * pbal.avg_unit_cost + costRes.totalMaterialCostSdg) / newQty)
          : costRes.unitLoafCostSdg;

      pbal.in_qty += costRes.sellableLoaves;
      pbal.current_qty = newQty;
      pbal.is_negative_alert = newQty < 0;
      pbal.avg_unit_cost = newAvg;
      pbal.updated_at = now;

      st.productInventoryMovements.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: batch.branch_id,
        product_id: recipe.product_id,
        movement_type: 'production_in',
        quantity: costRes.sellableLoaves,
        unit_cost: costRes.unitLoafCostSdg,
        balance_before: before,
        balance_after: newQty,
        reference_type: 'production_batches',
        reference_id: batch.id,
        idempotency_key: `prod_bread:${batch.id}`,
        created_by: USER_ID,
        notes: `ترحيل إنتاج #${batch.batch_number}`,
        created_at: now,
      });
    }

    batch.total_material_cost = costRes.totalMaterialCostSdg;
    batch.unit_loaf_cost = costRes.unitLoafCostSdg;
    batch.status = 'posted';
    batch.posted_at = now;
    batch.posted_by = USER_ID;
    saveState(st);
  },

  listCashSessions(branchId: string): CashSessionRow[] {
    const st = loadState();
    return st.cashSessions
      .filter((s) => s.branch_id === branchId)
      .map((s) => {
        if (s.status === 'open') {
          const tx = st.cashTransactions.filter((t) => t.cash_session_id === s.id);
          return { ...s, expected_cash: computeExpectedCashFromLedger(tx) };
        }
        return s;
      })
      .sort((a, b) => b.opened_at.localeCompare(a.opened_at));
  },

  openCashSession(input: {
    branchId: string;
    deviceId: string | null;
    openingCash: number;
  }): CashSessionRow {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    if (!branch) throw new Error('الفرع غير موجود.');
    if (st.cashSessions.some((s) => s.branch_id === branch.id && s.cashier_id === USER_ID && s.status === 'open')) {
      throw new Error('توجد وردية مفتوحة حالياً لهذا البنكجي في هذا الفرع.');
    }

    const now = new Date().toISOString();
    const sessionId = generateUuidV7();
    const seq = String(st.shiftSequence++).padStart(3, '0');
    const openingCash = round2(Math.max(0, input.openingCash));

    const session: CashSessionRow = {
      id: sessionId,
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      cashier_id: USER_ID,
      device_id: input.deviceId,
      session_number: `SH-${branch.code}-${seq}`,
      opened_at: now,
      closed_at: null,
      opening_cash: openingCash,
      client_expected_cash: null,
      expected_cash: openingCash,
      actual_cash: null,
      variance_amount: null,
      variance_reason: null,
      status: 'open',
      manager_approved_by: null,
      manager_approved_at: null,
      idempotency_key: generateUuidV7(),
      sync_status: 'synced',
      created_at: now,
    };

    st.cashSessions.unshift(session);
    if (openingCash > 0) {
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: branch.id,
        cash_session_id: sessionId,
        transaction_type: 'opening',
        direction: 'in',
        amount: openingCash,
        reference_type: 'cash_sessions',
        reference_id: sessionId,
        idempotency_key: `session_open:${sessionId}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: 'رصيد افتتاحي للوردية',
      });
    }
    saveState(st);
    return session;
  },

  closeCashSession(input: { sessionId: string; actualCash: number; reason?: string }): string {
    const st = loadState();
    const cs = st.cashSessions.find((s) => s.id === input.sessionId);
    if (!cs) throw new Error('الوردية غير موجودة.');
    if (cs.status === 'closed') throw new Error('الوردية مغلقة مسبقاً.');

    const ledgerTx = st.cashTransactions.filter((t) => t.cash_session_id === cs.id);
    const expected = computeExpectedCashFromLedger(ledgerTx);
    const varianceCheck = computeCashShiftVariance(expected, round2(input.actualCash), 5000);
    const now = new Date().toISOString();

    cs.closed_at = cs.closed_at ?? now;
    cs.expected_cash = expected;
    cs.actual_cash = round2(input.actualCash);
    cs.variance_amount = varianceCheck.varianceSdg;
    cs.variance_reason = input.reason?.trim() || null;
    cs.status = 'closed';
    cs.manager_approved_by = USER_ID;
    cs.manager_approved_at = now;
    saveState(st);
    return cs.status;
  },

  listCashTransactions(branchId: string): CashTransactionRow[] {
    return loadState().cashTransactions.filter((t) => t.branch_id === branchId);
  },

  listCashHandovers(branchId: string): CashHandoverRow[] {
    return loadState().cashHandovers.filter((h) => h.branch_id === branchId);
  },

  recordCashHandover(input: {
    branchId: string;
    cashSessionId: string;
    amount: number;
    handoverType: HandoverType;
    notes?: string;
  }): CashHandoverRow {
    const st = loadState();
    const cs = st.cashSessions.find((s) => s.id === input.cashSessionId && s.status === 'open');
    if (!cs) throw new Error('لا توجد وردية مفتوحة لتسجيل التسليم النقدي.');
    const amt = round2(input.amount);
    if (amt <= 0) throw new Error('مبلغ التسليم يجب أن يكون موجباً.');

    const now = new Date().toISOString();
    const key = generateUuidV7();
    const row: CashHandoverRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      branch_id: input.branchId,
      cash_session_id: input.cashSessionId,
      handed_over_by: USER_ID,
      received_by: null,
      amount: amt,
      handover_type: input.handoverType,
      status: 'recorded',
      idempotency_key: key,
      local_created_at: now,
      created_at: now,
      notes: input.notes?.trim() || null,
    };
    st.cashHandovers.unshift(row);
    st.cashTransactions.unshift({
      id: generateUuidV7(),
      organization_id: ORG_ID,
      branch_id: input.branchId,
      cash_session_id: input.cashSessionId,
      transaction_type: 'handover_out',
      direction: 'out',
      amount: amt,
      reference_type: 'cash_handovers',
      reference_id: row.id,
      idempotency_key: `ho_cash:${key}`,
      created_by: USER_ID,
      local_created_at: now,
      created_at: now,
      notes: input.notes?.trim() || 'تسليم نقدي من الوردية',
    });
    saveState(st);
    return row;
  },

  rejectCashEvent(entityType: 'cash_handovers' | 'expenses', entityId: string, reason: string): void {
    const st = loadState();
    const now = new Date().toISOString();

    if (entityType === 'cash_handovers') {
      const ho = st.cashHandovers.find((h) => h.id === entityId);
      if (!ho || ho.status === 'rejected') throw new Error('التسليم غير موجود أو مرفوض مسبقاً.');
      ho.status = 'rejected';
      ho.notes = `${ho.notes ? `${ho.notes} | ` : ''}${reason}`;
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: ho.branch_id,
        cash_session_id: ho.cash_session_id,
        transaction_type: 'reversal',
        direction: 'in',
        amount: ho.amount,
        reference_type: 'cash_handovers',
        reference_id: ho.id,
        idempotency_key: `rev_ho:${ho.id}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: `عكس تسليم مرفوض: ${reason}`,
      });
    } else {
      const exp = st.expenses.find((e) => e.id === entityId);
      if (!exp || exp.status === 'rejected') throw new Error('المصروف غير موجود أو مرفوض مسبقاً.');
      exp.status = 'rejected';
      if (exp.employee_payment_id) {
        const ep = st.employeePayments.find((p) => p.id === exp.employee_payment_id);
        if (ep) ep.status = 'rejected';
      }
      if (exp.payment_source === 'branch_cash') {
        st.cashTransactions.unshift({
          id: generateUuidV7(),
          organization_id: ORG_ID,
          branch_id: exp.branch_id,
          cash_session_id: exp.cash_session_id,
          transaction_type: 'reversal',
          direction: 'in',
          amount: exp.amount,
          reference_type: 'expenses',
          reference_id: exp.id,
          idempotency_key: `rev_exp:${exp.id}`,
          created_by: USER_ID,
          local_created_at: now,
          created_at: now,
          notes: `عكس مصروف مرفوض: ${reason}`,
        });
      }
    }
    saveState(st);
  },

  listSales(branchId: string): SaleWithItems[] {
    const st = loadState();
    return st.sales
      .filter((s) => s.branch_id === branchId)
      .sort((a, b) => b.local_created_at.localeCompare(a.local_created_at))
      .map((s) => {
        const collected = st.customerCreditReceipts
          .filter((r) => r.sale_id === s.id)
          .reduce((acc, r) => round2(acc + r.amount), 0);
        return {
          ...s,
          items: st.saleItems.filter((i) => i.sale_id === s.id),
          collected_credit_amount: collected,
        };
      });
  },

  createPosSale(input: {
    branchId: string;
    cashSessionId: string;
    productId: string;
    productPriceId: string;
    quantity: number;
    unitPrice: number;
    paymentMethod: PosPaymentMethod;
    cashReceivedAmount: number;
    bankTransferAmount: number;
    deviceId: string | null;
    deviceCode: string;
  }): SaleWithItems {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    const brSettings = st.branchSettings.find((s) => s.branch_id === input.branchId);
    const cs = st.cashSessions.find((s) => s.id === input.cashSessionId && s.status === 'open');
    if (!branch) throw new Error('الفرع غير موجود.');
    if (!cs) throw new Error('يجب فتح وردية قبل تنفيذ البيع.');

    const calc = computePosPaymentBreakdown({
      quantity: input.quantity,
      unitPriceSdg: input.unitPrice,
      paymentMethod: input.paymentMethod,
      cashReceivedSdg: input.cashReceivedAmount,
      bankTransferSdg: input.bankTransferAmount,
      allowBankTransfer: brSettings?.allow_bank_transfer_pos ?? true,
      allowCreditSales: brSettings?.allow_credit_sales ?? false,
    });
    if (!calc.isValid) {
      throw new Error(calc.errorAr ?? 'بيانات الدفع غير صالحة.');
    }

    const now = new Date().toISOString();
    const saleId = generateUuidV7();
    const seq = String(st.saleSequence++).padStart(5, '0');
    const saleNumber = `${branch.code}-${input.deviceCode || 'WEB'}-${seq}`;
    const key = generateUuidV7();

    const sale: SaleRow = {
      id: saleId,
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      cash_session_id: cs.id,
      cashier_id: USER_ID,
      created_by: USER_ID,
      device_id: input.deviceId,
      sale_number: saleNumber,
      total_quantity: input.quantity,
      total_amount: calc.totalAmountSdg,
      cash_received_amount: calc.cashReceivedSdg,
      bank_transfer_amount: calc.bankTransferSdg,
      amount_received: round2(calc.cashReceivedSdg + calc.bankTransferSdg),
      change_amount: calc.changeAmountSdg,
      remaining_amount: calc.remainingAmountSdg,
      payment_method: input.paymentMethod,
      local_created_at: now,
      server_received_at: now,
      idempotency_key: key,
      sync_status: 'synced',
      is_voided: false,
      void_reason: null,
    };

    const saleItem: SaleItemRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      sale_id: saleId,
      product_id: input.productId,
      product_price_id: input.productPriceId,
      quantity: input.quantity,
      unit_price: input.unitPrice,
      line_total: calc.totalAmountSdg,
    };

    st.sales.unshift(sale);
    st.saleItems.unshift(saleItem);

    // Deduct finished bread stock
    let pbal = st.productInventoryBalances.find(
      (b) => b.branch_id === branch.id && b.product_id === input.productId,
    );
    if (!pbal) {
      pbal = {
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: branch.id,
        product_id: input.productId,
        opening_qty: 0,
        in_qty: 0,
        out_qty: 0,
        current_qty: 0,
        is_negative_alert: false,
        avg_unit_cost: 0,
        updated_at: now,
      };
      st.productInventoryBalances.push(pbal);
    }
    const before = pbal.current_qty;
    pbal.out_qty += input.quantity;
    pbal.current_qty -= input.quantity;
    pbal.is_negative_alert = pbal.current_qty < 0;
    pbal.updated_at = now;

    st.productInventoryMovements.unshift({
      id: generateUuidV7(),
      organization_id: ORG_ID,
      branch_id: branch.id,
      product_id: input.productId,
      movement_type: 'sale_out',
      quantity: input.quantity,
      unit_cost: pbal.avg_unit_cost,
      balance_before: before,
      balance_after: pbal.current_qty,
      reference_type: 'sales',
      reference_id: saleId,
      idempotency_key: `sale_bread:${key}`,
      created_by: USER_ID,
      notes: `بيع POS #${saleNumber}`,
      created_at: now,
    });

    // Net cash only into cash drawer (NEVER bank transfer)
    if (calc.netCashIntoDrawerSdg > 0) {
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: branch.id,
        cash_session_id: cs.id,
        transaction_type: 'sale_receipt',
        direction: 'in',
        amount: calc.netCashIntoDrawerSdg,
        reference_type: 'sales',
        reference_id: saleId,
        idempotency_key: `sale_cash:${key}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: `صافي نقد بيع #${saleNumber}`,
      });
    }

    saveState(st);
    return { ...sale, items: [saleItem], collected_credit_amount: 0 };
  },

  listCustomerCreditReceipts(branchId: string): CustomerCreditReceiptRow[] {
    return loadState().customerCreditReceipts.filter((r) => r.branch_id === branchId);
  },

  recordCustomerCreditReceipt(input: {
    branchId: string;
    saleId: string;
    cashSessionId: string | null;
    paymentMethod: 'cash' | 'bank_transfer';
    amount: number;
  }): CustomerCreditReceiptRow {
    const st = loadState();
    const sale = st.sales.find((s) => s.id === input.saleId && s.branch_id === input.branchId);
    if (!sale || sale.is_voided) throw new Error('الفاتورة غير موجودة أو ملغاة.');

    const collected = st.customerCreditReceipts
      .filter((r) => r.sale_id === sale.id)
      .reduce((sum, r) => round2(sum + r.amount), 0);
    const amt = round2(input.amount);
    if (amt <= 0 || round2(collected + amt) > sale.remaining_amount) {
      throw new Error('المبلغ يتجاوز المتبقي الآجل غير المحصل.');
    }

    const now = new Date().toISOString();
    const key = generateUuidV7();
    const row: CustomerCreditReceiptRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      branch_id: input.branchId,
      sale_id: sale.id,
      cash_session_id: input.cashSessionId,
      payment_method: input.paymentMethod,
      amount: amt,
      local_created_at: now,
      idempotency_key: key,
      created_by: USER_ID,
      created_at: now,
    };
    st.customerCreditReceipts.unshift(row);

    if (input.paymentMethod === 'cash') {
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: input.branchId,
        cash_session_id: input.cashSessionId,
        transaction_type: 'credit_sale_receipt',
        direction: 'in',
        amount: amt,
        reference_type: 'customer_credit_receipts',
        reference_id: row.id,
        idempotency_key: `credit_rec:${key}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: `تحصيل آجل لفاتورة #${sale.sale_number}`,
      });
    }
    saveState(st);
    return row;
  },

  listExpenseCategories(): ExpenseCategoryRow[] {
    return [...loadState().expenseCategories];
  },

  listExpenses(branchId: string): ExpenseRow[] {
    return loadState()
      .expenses.filter((e) => e.branch_id === branchId)
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  },

  recordExpense(input: {
    branchId: string;
    categoryId: string;
    cashSessionId: string | null;
    amount: number;
    paymentSource: PaymentSource;
    description: string;
    attachmentPath?: string | null;
  }): ExpenseRow {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    const cat = st.expenseCategories.find((c) => c.id === input.categoryId);
    if (!branch || !cat) throw new Error('الفرع أو فئة المصروف غير موجودة.');
    if (cat.code === 'wages') {
      throw new Error('يجب تسجيل الأجور من تبويب صرف أجور الموظفين لمنع الازدواجية.');
    }

    const amt = round2(input.amount);
    if (amt <= 0) throw new Error('المبلغ يجب أن يكون موجباً.');
    const now = new Date().toISOString();
    const key = generateUuidV7();

    const row: ExpenseRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      category_id: cat.id,
      cash_session_id: input.cashSessionId,
      employee_payment_id: null,
      expense_date: now,
      amount: amt,
      payment_source: input.paymentSource,
      description: input.description.trim(),
      attachment_path: input.attachmentPath ?? null,
      status: 'approved',
      idempotency_key: key,
      created_by: USER_ID,
      approved_by: USER_ID,
      created_at: now,
    };

    st.expenses.unshift(row);
    if (input.paymentSource === 'branch_cash') {
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: branch.id,
        cash_session_id: input.cashSessionId,
        transaction_type: 'expense_payment',
        direction: 'out',
        amount: amt,
        reference_type: 'expenses',
        reference_id: row.id,
        idempotency_key: `exp_cash:${key}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: row.description,
      });
    }
    saveState(st);
    return row;
  },

  listEmployees(branchId: string): EmployeeRow[] {
    return loadState().employees.filter((e) => e.branch_id === branchId);
  },

  createEmployee(input: {
    branchId: string;
    fullName: string;
    jobTitle: string;
    phone?: string;
    salaryType: SalaryType;
    baseRate: number;
    hiredAt: string;
  }): EmployeeRow {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    if (!branch) throw new Error('الفرع غير موجود.');
    const row: EmployeeRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      profile_id: null,
      full_name: input.fullName.trim(),
      job_title: input.jobTitle.trim(),
      phone: input.phone?.trim() || null,
      salary_type: input.salaryType,
      base_rate: round2(Math.max(0, input.baseRate)),
      status: 'active',
      hired_at: input.hiredAt,
      created_at: new Date().toISOString(),
    };
    st.employees.unshift(row);
    saveState(st);
    return row;
  },

  listEmployeePayments(branchId: string): EmployeePaymentRow[] {
    return loadState()
      .employeePayments.filter((p) => p.branch_id === branchId)
      .sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  },

  recordEmployeePayment(input: {
    branchId: string;
    employeeId: string;
    cashSessionId: string | null;
    paymentSource: PaymentSource;
    paymentType: EmployeePaymentType;
    amount: number;
    notes?: string;
  }): EmployeePaymentRow {
    const st = loadState();
    const branch = st.branches.find((b) => b.id === input.branchId);
    const emp = st.employees.find((e) => e.id === input.employeeId && e.branch_id === input.branchId);
    const wagesCat = st.expenseCategories.find((c) => c.code === 'wages');
    if (!branch || !emp || !wagesCat) throw new Error('الموظف أو فئة الأجور غير موجودة.');

    const amt = round2(input.amount);
    if (amt <= 0) throw new Error('المبلغ يجب أن يكون موجباً.');
    const now = new Date().toISOString();
    const key = generateUuidV7();
    const payId = generateUuidV7();

    const payment: EmployeePaymentRow = {
      id: payId,
      organization_id: ORG_ID,
      branch_id: branch.id,
      employee_id: emp.id,
      cash_session_id: input.cashSessionId,
      payment_source: input.paymentSource,
      payment_type: input.paymentType,
      amount: amt,
      paid_at: now,
      status: 'approved',
      idempotency_key: key,
      created_by: USER_ID,
      notes: input.notes?.trim() || null,
      created_at: now,
    };

    // 1:1 linked wage expense row (zero double counting)
    const linkedExpense: ExpenseRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      bakery_id: branch.bakery_id,
      branch_id: branch.id,
      category_id: wagesCat.id,
      cash_session_id: input.cashSessionId,
      employee_payment_id: payId,
      expense_date: now,
      amount: amt,
      payment_source: input.paymentSource,
      description: `صرف (${input.paymentType}) للموظف: ${emp.full_name}`,
      attachment_path: null,
      status: 'approved',
      idempotency_key: `emp_exp:${key}`,
      created_by: USER_ID,
      approved_by: USER_ID,
      created_at: now,
    };

    st.employeePayments.unshift(payment);
    st.expenses.unshift(linkedExpense);

    if (input.paymentSource === 'branch_cash') {
      st.cashTransactions.unshift({
        id: generateUuidV7(),
        organization_id: ORG_ID,
        branch_id: branch.id,
        cash_session_id: input.cashSessionId,
        transaction_type: 'employee_payment',
        direction: 'out',
        amount: amt,
        reference_type: 'employee_payments',
        reference_id: payId,
        idempotency_key: `emp_cash:${key}`,
        created_by: USER_ID,
        local_created_at: now,
        created_at: now,
        notes: input.notes?.trim() || linkedExpense.description,
      });
    }

    saveState(st);
    return payment;
  },

  listApprovals(branchId: string): ApprovalRow[] {
    return loadState().approvals.filter((a) => !a.branch_id || a.branch_id === branchId);
  },

  requestSaleVoid(saleId: string, reason: string): ApprovalRow {
    const st = loadState();
    const sale = st.sales.find((s) => s.id === saleId);
    if (!sale || sale.is_voided) throw new Error('الفاتورة غير موجودة أو ملغاة بالفعل.');
    const row: ApprovalRow = {
      id: generateUuidV7(),
      organization_id: ORG_ID,
      branch_id: sale.branch_id,
      approval_type: 'sale_void',
      entity_type: 'sales',
      entity_id: sale.id,
      requested_by: USER_ID,
      status: 'pending',
      decision_by: null,
      decision_notes: reason,
      decided_at: null,
      created_at: new Date().toISOString(),
    };
    st.approvals.unshift(row);
    saveState(st);
    return row;
  },

  decideApproval(approvalId: string, decision: 'approved' | 'rejected', notes?: string): void {
    const st = loadState();
    const app = st.approvals.find((a) => a.id === approvalId);
    if (!app || app.status !== 'pending') throw new Error('طلب الاعتماد غير موجود أو تم البت فيه.');
    const now = new Date().toISOString();
    app.status = decision;
    app.decision_by = USER_ID;
    app.decision_notes = notes?.trim() || app.decision_notes;
    app.decided_at = now;

    if (decision === 'approved' && app.approval_type === 'sale_void') {
      const sale = st.sales.find((s) => s.id === app.entity_id);
      if (sale && !sale.is_voided) {
        sale.is_voided = true;
        sale.void_reason = notes?.trim() || 'ملغاة باعتماد الإدارة';
        const items = st.saleItems.filter((i) => i.sale_id === sale.id);
        for (const item of items) {
          const pbal = st.productInventoryBalances.find(
            (b) => b.branch_id === sale.branch_id && b.product_id === item.product_id,
          );
          if (pbal) {
            const before = pbal.current_qty;
            pbal.in_qty += item.quantity;
            pbal.current_qty += item.quantity;
            pbal.is_negative_alert = pbal.current_qty < 0;
            st.productInventoryMovements.unshift({
              id: generateUuidV7(),
              organization_id: ORG_ID,
              branch_id: sale.branch_id,
              product_id: item.product_id,
              movement_type: 'sale_void_in',
              quantity: item.quantity,
              unit_cost: pbal.avg_unit_cost,
              balance_before: before,
              balance_after: pbal.current_qty,
              reference_type: 'sales',
              reference_id: sale.id,
              idempotency_key: `void_bread:${sale.id}:${item.id}`,
              created_by: USER_ID,
              notes: `استرجاع خبز لفاتورة ملغاة #${sale.sale_number}`,
              created_at: now,
            });
          }
        }
        const netCash = round2(sale.cash_received_amount - sale.change_amount);
        if (netCash > 0) {
          st.cashTransactions.unshift({
            id: generateUuidV7(),
            organization_id: ORG_ID,
            branch_id: sale.branch_id,
            cash_session_id: sale.cash_session_id,
            transaction_type: 'reversal',
            direction: 'out',
            amount: netCash,
            reference_type: 'sales',
            reference_id: sale.id,
            idempotency_key: `void_cash:${sale.id}`,
            created_by: USER_ID,
            local_created_at: now,
            created_at: now,
            notes: `عكس نقد بيع ملغى #${sale.sale_number}`,
          });
        }
      }
    }
    saveState(st);
  },

  sendDeviceHeartbeat(deviceId: string): { device_id: string; server_time: string } {
    const st = loadState();
    const now = new Date().toISOString();
    const dev = st.devices.find((d) => d.id === deviceId);
    if (dev) {
      dev.last_seen_at = now;
      saveState(st);
    }
    return { device_id: deviceId, server_time: now };
  },

  listSyncConflicts(branchId?: string): SyncConflictRow[] {
    const st = loadState();
    const list = branchId
      ? st.syncConflicts.filter((c) => c.branch_id === branchId)
      : st.syncConflicts;
    return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  resolveSyncConflict(
    conflictId: string,
    status: Exclude<ConflictResolutionStatus, 'open'>,
    resolutionNotes: string,
  ): SyncConflictRow {
    const st = loadState();
    const row = st.syncConflicts.find((c) => c.id === conflictId);
    if (!row) throw new Error('سجل التعارض غير موجود.');
    if (row.status !== 'open') throw new Error('تم البت في هذا التعارض مسبقاً.');
    if (!resolutionNotes.trim()) throw new Error('يجب إدخال ملاحظات سبب القرار الإداري.');
    row.status = status;
    row.resolved_by = USER_ID;
    row.resolution_notes = resolutionNotes.trim();
    row.resolved_at = new Date().toISOString();
    saveState(st);
    return { ...row };
  },

  syncOfflineBatch(deviceId: string, operations: OutboxRecord[]): SyncBatchRpcResponse {
    const st = loadState();
    const nowIso = new Date().toISOString();
    const dev = st.devices.find((d) => d.id === deviceId) ?? st.devices[0];
    if (!dev) {
      throw new Error('الجهاز غير مسجل في النظام.');
    }

    const syncedSet = new Set(st.syncedOperationUuids);
    const ordered = [...operations].sort((a, b) => a.local_seq - b.local_seq);
    const results: SyncBatchItemResult[] = [];
    const serverMs = Date.parse(nowIso);
    const maxSkewMinutes = 15;
    const graceHours = 24;

    for (const op of ordered) {
      if (syncedSet.has(op.operation_uuid)) {
        results.push({ operation_uuid: op.operation_uuid, status: 'already_synced' });
        continue;
      }

      const localMs = Date.parse(op.local_timestamp);
      const skewMinutes = (localMs - serverMs) / 60_000;
      if (skewMinutes > maxSkewMinutes) {
        const conflict: SyncConflictRow = {
          id: generateUuidV7(),
          organization_id: ORG_ID,
          bakery_id: op.bakery_id || BAKERY_ID,
          branch_id: op.branch_id || dev.branch_id,
          device_id: dev.id,
          operation_uuid: op.operation_uuid,
          conflict_type: 'device_clock_skew',
          entity_type: op.entity_type,
          entity_id: op.entity_id,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: {
            server_time: nowIso,
            skew_minutes: round2(skewMinutes),
            max_allowed_minutes: maxSkewMinutes,
          },
          status: 'open',
          resolved_by: null,
          resolution_notes: null,
          resolved_at: null,
          created_at: nowIso,
        };
        st.syncConflicts.unshift(conflict);
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'device_clock_skew',
          conflict_id: conflict.id,
          error_message: 'ساعة الجهاز متقدمة عن وقت الخادم بأكثر من الحد المسموح.',
        });
        continue;
      }

      const payload = op.payload as Record<string, unknown>;
      const branch = st.branches.find((b) => b.id === op.branch_id) ?? st.branches[0];
      if (!branch) {
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'inactive_branch_or_user',
          error_message: 'الفرع غير موجود.',
        });
        continue;
      }

      try {
        if (op.operation_type === 'SHIFT_OPEN') {
          const shiftId = String(op.entity_id || payload.cash_session_id || generateUuidV7());
          const existingSameId = st.cashSessions.find((s) => s.id === shiftId);
          if (!existingSameId) {
            const existingOpen = st.cashSessions.find(
              (s) => s.branch_id === branch.id && s.status === 'open',
            );
            if (existingOpen) {
              throw new Error('توجد وردية مفتوحة بالفعل لهذا الفرع.');
            }
            const openingCash = round2(
              Number(payload.opening_float_sdg ?? payload.opening_cash ?? 0),
            );
            const sessionNumber = String(
              payload.session_number ??
                `SH-${branch.code}-${String(st.shiftSequence++).padStart(3, '0')}`,
            );
            st.cashSessions.unshift({
              id: shiftId,
              organization_id: ORG_ID,
              bakery_id: branch.bakery_id,
              branch_id: branch.id,
              cashier_id: USER_ID,
              device_id: dev.id,
              session_number: sessionNumber,
              opened_at: op.local_timestamp,
              closed_at: null,
              opening_cash: openingCash,
              client_expected_cash: null,
              expected_cash: openingCash,
              actual_cash: null,
              variance_amount: null,
              variance_reason: null,
              status: 'open',
              manager_approved_by: null,
              manager_approved_at: null,
              idempotency_key: op.operation_uuid,
              sync_status: 'synced',
              created_at: nowIso,
            });
            if (openingCash > 0) {
              st.cashTransactions.unshift({
                id: generateUuidV7(),
                organization_id: ORG_ID,
                branch_id: branch.id,
                cash_session_id: shiftId,
                transaction_type: 'opening',
                direction: 'in',
                amount: openingCash,
                reference_type: 'cash_sessions',
                reference_id: shiftId,
                idempotency_key: `shift_open:${op.operation_uuid}`,
                created_by: USER_ID,
                local_created_at: op.local_timestamp,
                created_at: nowIso,
                notes: `رصيد افتتاحي متزامن للوردية ${sessionNumber}`,
              });
            }
          }
        } else if (op.operation_type === 'SALE_CREATE') {
          const shiftId = String(payload.cash_session_id ?? '');
          const cs = st.cashSessions.find((s) => s.id === shiftId);
          if (!cs || cs.status !== 'open') {
            throw new Error('الوردية المرتبطة بعملية البيع ليست مفتوحة.');
          }
          const productId = String(payload.product_id ?? PRODUCT_BREAD_ID);
          const qty = Number(payload.quantity_loaves ?? payload.quantity ?? 0);
          const unitPrice = Number(payload.unit_price_sdg ?? payload.unit_price ?? 0);
          const totalAmount = Number(payload.total_amount_sdg ?? payload.total_amount ?? 0);

          const validation = evaluateOfflineSaleServerRules({
            product_id: productId,
            branch_id: branch.id,
            bakery_id: branch.bakery_id,
            quantity_loaves: qty,
            unit_price_sdg: unitPrice,
            total_amount_sdg: totalAmount,
            local_timestamp: op.local_timestamp,
            server_now_iso: nowIso,
            device_last_sync_at: dev.last_sync_at,
            price_offline_grace_hours: graceHours,
            device_clock_skew_max_minutes: maxSkewMinutes,
            price_history: st.prices.map((p) => ({
              product_id: p.product_id,
              branch_id: p.branch_id,
              bakery_id: branch.bakery_id,
              unit_price_sdg: p.unit_price,
              effective_from: p.effective_from,
              created_at: p.created_at,
            })),
          });

          if (!validation.ok && validation.conflict_type) {
            const conflict: SyncConflictRow = {
              id: generateUuidV7(),
              organization_id: ORG_ID,
              bakery_id: branch.bakery_id,
              branch_id: branch.id,
              device_id: dev.id,
              operation_uuid: op.operation_uuid,
              conflict_type: validation.conflict_type,
              entity_type: 'sale',
              entity_id: op.entity_id,
              client_payload: op as unknown as Record<string, unknown>,
              server_snapshot: validation.server_snapshot ?? {},
              status: 'open',
              resolved_by: null,
              resolution_notes: null,
              resolved_at: null,
              created_at: nowIso,
            };
            st.syncConflicts.unshift(conflict);
            results.push({
              operation_uuid: op.operation_uuid,
              status: 'conflict',
              conflict_type: validation.conflict_type,
              conflict_id: conflict.id,
              error_message: validation.error_message,
            });
            continue;
          }

          const paymentMethod = (payload.payment_method as PosPaymentMethod) ?? 'cash';
          const cashReceived = Number(
            payload.cash_received_amount ?? (paymentMethod === 'cash' ? totalAmount : 0),
          );
          const bankTransfer = Number(
            payload.bank_transfer_amount ?? (paymentMethod === 'bank_transfer' ? totalAmount : 0),
          );
          const brSettings = st.branchSettings.find((s) => s.branch_id === branch.id);
          const calc = computePosPaymentBreakdown({
            quantity: qty,
            unitPriceSdg: unitPrice,
            paymentMethod,
            cashReceivedSdg: cashReceived,
            bankTransferSdg: bankTransfer,
            allowBankTransfer: brSettings?.allow_bank_transfer_pos ?? true,
            allowCreditSales: brSettings?.allow_credit_sales ?? true,
          });
          if (!calc.isValid) {
            throw new Error(calc.errorAr ?? 'تفاصيل دفع الفاتورة غير متزنة.');
          }

          const saleId = op.entity_id || generateUuidV7();
          const saleNumber = String(
            payload.sale_number ??
              `${branch.code}-${dev.device_code}-${String(st.saleSequence++).padStart(5, '0')}`,
          );
          const priceId = String(payload.product_price_id ?? st.prices[0]?.id ?? PRICE_V1_ID);

          st.sales.unshift({
            id: saleId,
            organization_id: ORG_ID,
            bakery_id: branch.bakery_id,
            branch_id: branch.id,
            cash_session_id: cs.id,
            cashier_id: USER_ID,
            created_by: USER_ID,
            device_id: dev.id,
            sale_number: saleNumber,
            total_quantity: qty,
            total_amount: calc.totalAmountSdg,
            cash_received_amount: calc.cashReceivedSdg,
            bank_transfer_amount: calc.bankTransferSdg,
            amount_received: round2(calc.cashReceivedSdg + calc.bankTransferSdg),
            change_amount: calc.changeAmountSdg,
            remaining_amount: calc.remainingAmountSdg,
            payment_method: paymentMethod,
            local_created_at: op.local_timestamp,
            server_received_at: nowIso,
            idempotency_key: op.operation_uuid,
            sync_status: 'synced',
            is_voided: false,
            void_reason: null,
          });

          st.saleItems.unshift({
            id: generateUuidV7(),
            organization_id: ORG_ID,
            sale_id: saleId,
            product_id: productId,
            product_price_id: priceId,
            quantity: qty,
            unit_price: unitPrice,
            line_total: calc.totalAmountSdg,
          });

          let pbal = st.productInventoryBalances.find(
            (b) => b.branch_id === branch.id && b.product_id === productId,
          );
          if (!pbal) {
            pbal = {
              id: generateUuidV7(),
              organization_id: ORG_ID,
              branch_id: branch.id,
              product_id: productId,
              opening_qty: 0,
              in_qty: 0,
              out_qty: 0,
              current_qty: 0,
              is_negative_alert: false,
              avg_unit_cost: 0,
              updated_at: nowIso,
            };
            st.productInventoryBalances.push(pbal);
          }
          const before = pbal.current_qty;
          pbal.out_qty += qty;
          pbal.current_qty -= qty;
          pbal.is_negative_alert = pbal.current_qty < 0;
          pbal.updated_at = nowIso;

          st.productInventoryMovements.unshift({
            id: generateUuidV7(),
            organization_id: ORG_ID,
            branch_id: branch.id,
            product_id: productId,
            movement_type: 'sale_out',
            quantity: qty,
            unit_cost: pbal.avg_unit_cost,
            balance_before: before,
            balance_after: pbal.current_qty,
            reference_type: 'sales',
            reference_id: saleId,
            idempotency_key: `sale_bread:${op.operation_uuid}`,
            created_by: USER_ID,
            notes: `بيع POS متزامن #${saleNumber}`,
            created_at: nowIso,
          });

          if (calc.netCashIntoDrawerSdg > 0) {
            st.cashTransactions.unshift({
              id: generateUuidV7(),
              organization_id: ORG_ID,
              branch_id: branch.id,
              cash_session_id: cs.id,
              transaction_type: 'sale_receipt',
              direction: 'in',
              amount: calc.netCashIntoDrawerSdg,
              reference_type: 'sales',
              reference_id: saleId,
              idempotency_key: `sale_cash:${op.operation_uuid}`,
              created_by: USER_ID,
              local_created_at: op.local_timestamp,
              created_at: nowIso,
              notes: `صافي نقد بيع متزامن #${saleNumber}`,
            });
          }
        } else if (op.operation_type === 'CASH_HANDOVER') {
          const shiftId = String(payload.cash_session_id ?? '');
          const cs = st.cashSessions.find((s) => s.id === shiftId && s.status === 'open');
          const amt = round2(Number(payload.amount_sdg ?? payload.amount ?? 0));
          if (!cs || amt <= 0) {
            throw new Error('الوردية ليست مفتوحة أو مبلغ التسليم غير صالح.');
          }
          const hoId = op.entity_id || generateUuidV7();
          const hoType = (payload.handover_type as HandoverType) ?? 'mid_shift';
          st.cashHandovers.unshift({
            id: hoId,
            organization_id: ORG_ID,
            branch_id: branch.id,
            cash_session_id: cs.id,
            handed_over_by: USER_ID,
            received_by: null,
            amount: amt,
            handover_type: hoType,
            status: 'posted',
            idempotency_key: op.operation_uuid,
            notes: (payload.notes as string | null) ?? null,
            local_created_at: op.local_timestamp,
            created_at: nowIso,
          });
          st.cashTransactions.unshift({
            id: generateUuidV7(),
            organization_id: ORG_ID,
            branch_id: branch.id,
            cash_session_id: cs.id,
            transaction_type: 'handover_out',
            direction: 'out',
            amount: amt,
            reference_type: 'cash_handovers',
            reference_id: hoId,
            idempotency_key: `ho_cash:${op.operation_uuid}`,
            created_by: USER_ID,
            local_created_at: op.local_timestamp,
            created_at: nowIso,
            notes: (payload.notes as string | null) ?? 'تسليم عهدة متزامن',
          });
        } else if (op.operation_type === 'CREDIT_RECEIPT') {
          const saleId = String(payload.sale_id ?? '');
          const shiftId = (payload.cash_session_id as string | null) ?? null;
          const paymentMethod =
            (payload.payment_method as 'cash' | 'bank_transfer') ?? 'cash';
          const amt = round2(Number(payload.amount_sdg ?? payload.amount ?? 0));
          const sale = st.sales.find((s) => s.id === saleId && !s.is_voided);
          if (!sale || amt <= 0) {
            throw new Error('فاتورة التحصيل الآجل غير موجودة أو المبلغ غير صالح.');
          }
          const recId = op.entity_id || generateUuidV7();
          st.customerCreditReceipts.unshift({
            id: recId,
            organization_id: ORG_ID,
            branch_id: branch.id,
            sale_id: sale.id,
            cash_session_id: shiftId,
            payment_method: paymentMethod,
            amount: amt,
            local_created_at: op.local_timestamp,
            idempotency_key: op.operation_uuid,
            created_by: USER_ID,
            created_at: nowIso,
          });
          if (paymentMethod === 'cash') {
            st.cashTransactions.unshift({
              id: generateUuidV7(),
              organization_id: ORG_ID,
              branch_id: branch.id,
              cash_session_id: shiftId,
              transaction_type: 'credit_sale_receipt',
              direction: 'in',
              amount: amt,
              reference_type: 'customer_credit_receipts',
              reference_id: recId,
              idempotency_key: `credit_rec:${op.operation_uuid}`,
              created_by: USER_ID,
              local_created_at: op.local_timestamp,
              created_at: nowIso,
              notes: `تحصيل آجل متزامن لفاتورة #${sale.sale_number}`,
            });
          }
        } else if (op.operation_type === 'SHIFT_CLOSE') {
          const shiftId = String(payload.cash_session_id ?? op.entity_id ?? '');
          const cs = st.cashSessions.find((s) => s.id === shiftId);
          if (!cs || cs.status !== 'open') {
            const conflict: SyncConflictRow = {
              id: generateUuidV7(),
              organization_id: ORG_ID,
              bakery_id: branch.bakery_id,
              branch_id: branch.id,
              device_id: dev.id,
              operation_uuid: op.operation_uuid,
              conflict_type: 'duplicate_shift_close',
              entity_type: 'cash_session',
              entity_id: shiftId,
              client_payload: op as unknown as Record<string, unknown>,
              server_snapshot: { current_status: cs?.status ?? null },
              status: 'open',
              resolved_by: null,
              resolution_notes: null,
              resolved_at: null,
              created_at: nowIso,
            };
            st.syncConflicts.unshift(conflict);
            results.push({
              operation_uuid: op.operation_uuid,
              status: 'conflict',
              conflict_type: 'duplicate_shift_close',
              conflict_id: conflict.id,
              error_message: 'الوردية مغلقة مسبقاً أو غير موجودة.',
            });
            continue;
          }
          const actualCash = round2(
            Number(payload.actual_cash_counted_sdg ?? payload.actual_cash ?? 0),
          );
          const sessionTxns = st.cashTransactions.filter((t) => t.cash_session_id === cs.id);
          const expected = computeExpectedCashFromLedger(sessionTxns);
          const varianceObj = computeCashShiftVariance(expected, actualCash, 0);
          cs.expected_cash = expected;
          cs.actual_cash = actualCash;
          cs.variance_amount = varianceObj.varianceSdg;
          cs.variance_reason = (payload.variance_notes as string | null) ?? null;
          cs.closed_at = op.local_timestamp;
          cs.status = 'pending_approval';
          cs.sync_status = 'synced';
        }

        syncedSet.add(op.operation_uuid);
        st.syncedOperationUuids = Array.from(syncedSet);
        results.push({ operation_uuid: op.operation_uuid, status: 'synced' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'خطأ في تطبيق العملية على الخادم.';
        const conflict: SyncConflictRow = {
          id: generateUuidV7(),
          organization_id: ORG_ID,
          bakery_id: branch.bakery_id,
          branch_id: branch.id,
          device_id: dev.id,
          operation_uuid: op.operation_uuid,
          conflict_type: 'financial_rule_violation',
          entity_type: op.entity_type,
          entity_id: op.entity_id,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: { error: message },
          status: 'open',
          resolved_by: null,
          resolution_notes: null,
          resolved_at: null,
          created_at: nowIso,
        };
        st.syncConflicts.unshift(conflict);
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'financial_rule_violation',
          conflict_id: conflict.id,
          error_message: message,
        });
      }
    }

    dev.last_sync_at = nowIso;
    dev.last_seen_at = nowIso;
    saveState(st);

    return {
      device_id: dev.id,
      processed_count: results.length,
      server_time: nowIso,
      results,
    };
  },
};
