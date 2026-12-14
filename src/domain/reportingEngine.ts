import { round2, round3 } from './erpMath.ts';
import type { BakeryRow, BranchRow, DeviceRow } from '../types/auth';
import type {
  AuditLogRow,
  BranchConnectivityStatus,
  CashHandoverRow,
  CashSessionRow,
  CashTransactionRow,
  CustomerCreditReceiptRow,
  EmployeePaymentRow,
  EmployeeRow,
  ExpenseCategoryRow,
  ExpenseRow,
  InventoryBalanceRow,
  InventoryMovementRow,
  ProductInventoryBalanceRow,
  ProductInventoryMovementRow,
  ProductionBatchItemRow,
  ProductionBatchRow,
  PurchaseItemRow,
  PurchaseRow,
  RawMaterialRow,
  SaleItemRow,
  SaleRow,
  StockTransferItemRow,
  StockTransferRow,
  SupplierPaymentRow,
  SupplierRow,
} from '../types/erp';
import type { SyncConflictRow } from '../types/offline';

export const KHARTOUM_TIMEZONE = 'Africa/Khartoum' as const;

export interface ReportingDateRange {
  fromDate: string; // YYYY-MM-DD in Africa/Khartoum (inclusive)
  toDate: string; // YYYY-MM-DD in Africa/Khartoum (inclusive)
}

export interface ConsolidatedOrgDataset {
  organizationName: string;
  offlineThresholdMinutes: number;
  bakeries: BakeryRow[];
  branches: BranchRow[];
  devices: DeviceRow[];
  suppliers: SupplierRow[];
  purchases: PurchaseRow[];
  purchaseItems: PurchaseItemRow[];
  supplierPayments: SupplierPaymentRow[];
  rawMaterials: RawMaterialRow[];
  inventoryBalances: InventoryBalanceRow[];
  inventoryMovements: InventoryMovementRow[];
  productInventoryBalances: ProductInventoryBalanceRow[];
  productInventoryMovements: ProductInventoryMovementRow[];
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
  stockTransfers: StockTransferRow[];
  stockTransferItems: StockTransferItemRow[];
  syncConflicts: SyncConflictRow[];
  auditLogs: AuditLogRow[];
  userDisplayNames?: Record<string, string>;
}

export interface BranchExecutiveMetrics {
  bakeryId: string;
  bakeryName: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  transactionsCount: number;
  loavesSold: number;
  producedLoaves: number;
  damagedBakingLoaves: number;
  sellableLoaves: number;
  flourConsumedKg: number;
  totalSalesSdg: number;
  netCashReceiptsSdg: number;
  bankTransferReceiptsSdg: number;
  creditSalesSdg: number;
  creditCollectedSdg: number;
  cogsSdg: number;
  grossProfitSdg: number;
  operatingExpensesSdg: number;
  wagesExpensesSdg: number;
  operatingProfitSdg: number;
  staleBreadWasteSdg: number;
  rawWasteSdg: number;
  transferLossSdg: number;
  totalWasteAndLossSdg: number;
  netProfitSdg: number;
  netProfitMarginPct: number;
  rawInventoryValueSdg: number;
  breadInventoryValueSdg: number;
  breadStockLoaves: number;
  cashInBoxSdg: number;
  lowStockCount: number;
  openConflictsCount: number;
}

export interface ExecutiveDashboardSnapshot {
  totalBakeries: number;
  activeBranchesCount: number;
  offlineBranchesCount: number;
  totalSyncedSalesSdg: number;
  totalLoavesSold: number;
  totalProducedLoaves: number;
  totalSellableLoaves: number;
  totalDamagedBakingLoaves: number;
  totalCogsSdg: number;
  totalGrossProfitSdg: number;
  totalOperatingExpensesSdg: number;
  totalWagesExpensesSdg: number;
  totalOperatingProfitSdg: number;
  totalWasteAndLossSdg: number;
  totalNetProfitSdg: number;
  netProfitMarginPct: number;
  totalRawInventoryValueSdg: number;
  totalBreadInventoryValueSdg: number;
  totalInTransitValueSdg: number;
  inTransitTransfersCount: number;
  totalInventoryValueSdg: number;
  totalCashInBoxesSdg: number;
  totalSupplierPayablesSdg: number;
  openConflictsCount: number;
  lowStockAlertsCount: number;
  branchMetrics: BranchExecutiveMetrics[];
  connectivity: BranchConnectivityStatus[];
}

export type ReportId =
  | 'daily_branch_sales'
  | 'all_branches_sales'
  | 'cashier_report'
  | 'shifts_report'
  | 'cash_ledger_report'
  | 'inventory_report'
  | 'purchases_report'
  | 'suppliers_report'
  | 'production_report'
  | 'waste_report'
  | 'expenses_report'
  | 'pnl_report'
  | 'transfers_report'
  | 'sync_connectivity_report'
  | 'audit_log_report';

export type ReportCategory =
  | 'sales_cash'
  | 'financial'
  | 'inventory_transfers'
  | 'production_purchases'
  | 'governance';

export interface ReportCatalogItem {
  id: ReportId;
  number: number;
  category: ReportCategory;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
}

export interface ReportColumnDef {
  key: string;
  labelAr: string;
  labelEn: string;
  align?: 'start' | 'end' | 'center';
  format?: 'text' | 'sdg' | 'number' | 'integer' | 'percent';
}

export interface ReportSummaryMetric {
  labelAr: string;
  labelEn: string;
  value: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}

export interface GeneratedReport {
  reportId: ReportId;
  reportNumber: number;
  titleAr: string;
  titleEn: string;
  scopeLabelAr: string;
  dateRangeLabel: string;
  summaryMetrics: ReportSummaryMetric[];
  columns: ReportColumnDef[];
  rows: Array<Record<string, string | number>>;
  totalsRow: Record<string, string | number> | null;
  reconciliationNoteAr: string;
}

export const REPORT_CATALOG: readonly ReportCatalogItem[] = [
  {
    id: 'daily_branch_sales',
    number: 1,
    category: 'sales_cash',
    titleAr: 'المبيعات اليومي لكل فرع',
    titleEn: 'Daily Sales by Branch',
    descriptionAr: 'تجميع المبيعات المؤكدة (Synced) يومياً بتوقيت الخرطوم لكل فرع على حدة.',
  },
  {
    id: 'all_branches_sales',
    number: 2,
    category: 'sales_cash',
    titleAr: 'المبيعات لجميع الفروع',
    titleEn: 'All Branches Consolidated Sales',
    descriptionAr: 'مقارنة المبيعات والأرغفة وطرق الدفع عبر جميع الفروع مع الإجمالي الموحد.',
  },
  {
    id: 'cashier_report',
    number: 3,
    category: 'sales_cash',
    titleAr: 'تقرير البنكجي',
    titleEn: 'Cashier Performance Report',
    descriptionAr: 'مبيعات كل بنكجي وعدد الأرغفة والمقبوضات النقدية والبنكية وفروق الورديات.',
  },
  {
    id: 'shifts_report',
    number: 4,
    category: 'sales_cash',
    titleAr: 'تقرير الورديات',
    titleEn: 'Cash Shifts Report',
    descriptionAr: 'تفاصيل الورديات المفتوحة والمغلقة والمعتمدة والرصيد المتوقع مقابل الفعلي.',
  },
  {
    id: 'cash_ledger_report',
    number: 5,
    category: 'sales_cash',
    titleAr: 'تقرير الصندوق',
    titleEn: 'Cash Box Ledger Report',
    descriptionAr: 'دفتر قيود الصندوق النقدي (الوارد والمنصرف والتسليمات) لكل فرع.',
  },
  {
    id: 'inventory_report',
    number: 6,
    category: 'inventory_transfers',
    titleAr: 'تقرير المخزون (خام + خبز + قيد النقل)',
    titleEn: 'Unified Inventory Valuation',
    descriptionAr: 'أرصدة وتقييم المواد الخام والخبز الجاهز والمخزون قيد النقل بين الفروع.',
  },
  {
    id: 'purchases_report',
    number: 7,
    category: 'production_purchases',
    titleAr: 'تقرير مشتريات المواد',
    titleEn: 'Raw Material Purchases',
    descriptionAr: 'فواتير الشراء المعتمدة والمدفوع والمتبقي لكل فرع ومورد.',
  },
  {
    id: 'suppliers_report',
    number: 8,
    category: 'production_purchases',
    titleAr: 'تقرير الموردين (الذمم والدفعات)',
    titleEn: 'Suppliers & Payables (AP)',
    descriptionAr: 'ملخص المشتريات والسداد والرصيد المستحق لكل مورد.',
  },
  {
    id: 'production_report',
    number: 9,
    category: 'production_purchases',
    titleAr: 'تقرير الإنتاج',
    titleEn: 'Production Batches Report',
    descriptionAr: 'دفعات الإنتاج المرحلة وعدد الأرغفة الصالحة والتالفة وتكلفة الرغيفة.',
  },
  {
    id: 'waste_report',
    number: 10,
    category: 'production_purchases',
    titleAr: 'تقرير الهالك وفاقد النقل',
    titleEn: 'Waste & Transfer Loss Report',
    descriptionAr: 'حصر تالف الخبز والخبز البائت وهالك المواد الخام وفاقد التحويلات.',
  },
  {
    id: 'expenses_report',
    number: 11,
    category: 'financial',
    titleAr: 'تقرير المصروفات (شاملاً الأجور)',
    titleEn: 'Operating Expenses & Payroll',
    descriptionAr: 'جميع المصروفات التشغيلية شاملة الأجور المرحلة آلياً دون أي ازدواجية.',
  },
  {
    id: 'pnl_report',
    number: 12,
    category: 'financial',
    titleAr: 'تقرير الأرباح والخسائر (P&L)',
    titleEn: 'Profit & Loss Statement',
    descriptionAr: 'الفصل الدقيق بين المبيعات وتكلفة البضاعة والربح الإجمالي والتشغيلي والصافي.',
  },
  {
    id: 'transfers_report',
    number: 13,
    category: 'inventory_transfers',
    titleAr: 'تقرير التحويلات بين الفروع',
    titleEn: 'Inter-Branch Stock Transfers',
    descriptionAr: 'حركة التحويلات قيد النقل والمستلمة والجزئية وفروق النقل.',
  },
  {
    id: 'sync_connectivity_report',
    number: 14,
    category: 'governance',
    titleAr: 'تقرير المزامنة ونبضة الفروع',
    titleEn: 'Sync & Branch Connectivity',
    descriptionAr: 'حالة اتصال الأجهزة وآخر مزامنة وتعارضات المزامنة المفتوحة والمعالجة.',
  },
  {
    id: 'audit_log_report',
    number: 15,
    category: 'governance',
    titleAr: 'تقرير سجل التدقيق',
    titleEn: 'Immutable Audit Trail',
    descriptionAr: 'سجل التدقيق غير القابل للتعديل للعمليات الحساسة بتوقيت الخرطوم.',
  },
] as const;

/**
 * Converts an ISO timestamp into a canonical YYYY-MM-DD date key in Africa/Khartoum (UTC+2).
 * Uses Intl.DateTimeFormat('en-CA') which always emits YYYY-MM-DD deterministically.
 */
export function toKhartoumDateKey(isoInput: string | Date): string {
  const date = isoInput instanceof Date ? isoInput : new Date(isoInput);
  if (Number.isNaN(date.getTime())) {
    return '1970-01-01';
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KHARTOUM_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function isWithinKhartoumRange(
  isoTimestamp: string | null | undefined,
  range: ReportingDateRange,
): boolean {
  if (!isoTimestamp) return false;
  const key = toKhartoumDateKey(isoTimestamp);
  return key >= range.fromDate && key <= range.toDate;
}

export function computeTransferDiscrepancy(
  dispatchedBaseQty: number,
  receivedBaseQty: number,
  unitCostSdg: number,
): {
  discrepancyBaseQty: number;
  lossValueSdg: number;
  nextTransferStatus: 'received' | 'partially_received';
  hasDiscrepancy: boolean;
} {
  if (!Number.isFinite(dispatchedBaseQty) || dispatchedBaseQty <= 0) {
    throw new RangeError('Dispatched quantity must be positive.');
  }
  if (!Number.isFinite(receivedBaseQty) || receivedBaseQty < 0) {
    throw new RangeError('Received quantity cannot be negative.');
  }
  if (receivedBaseQty > dispatchedBaseQty + 0.0001) {
    throw new RangeError('Received quantity cannot exceed dispatched quantity.');
  }
  const diff = round3(Math.max(0, dispatchedBaseQty - receivedBaseQty));
  const hasDiscrepancy = diff > 0;
  return {
    discrepancyBaseQty: diff,
    lossValueSdg: round2(diff * Math.max(0, unitCostSdg)),
    nextTransferStatus: hasDiscrepancy ? 'partially_received' : 'received',
    hasDiscrepancy,
  };
}

export function evaluateBranchConnectivity(
  branches: readonly BranchRow[],
  bakeries: readonly BakeryRow[],
  devices: readonly DeviceRow[],
  offlineThresholdMinutes: number,
  nowIso: string = new Date().toISOString(),
): BranchConnectivityStatus[] {
  const nowMs = new Date(nowIso).getTime();
  const bakeryMap = new Map(bakeries.map((b) => [b.id, b.name]));

  return branches.map((branch) => {
    const activeDevices = devices.filter((d) => d.branch_id === branch.id && d.is_active);
    let lastSeenAt: string | null = null;
    let lastSyncAt: string | null = null;

    for (const d of activeDevices) {
      if (d.last_seen_at && (!lastSeenAt || d.last_seen_at > lastSeenAt)) {
        lastSeenAt = d.last_seen_at;
      }
      if (d.last_sync_at && (!lastSyncAt || d.last_sync_at > lastSyncAt)) {
        lastSyncAt = d.last_sync_at;
      }
    }

    let minutesSinceLastSeen: number | null = null;
    let isOffline = true;

    if (lastSeenAt) {
      const seenMs = new Date(lastSeenAt).getTime();
      if (!Number.isNaN(seenMs) && !Number.isNaN(nowMs)) {
        minutesSinceLastSeen = Math.max(0, Math.round((nowMs - seenMs) / 60000));
        isOffline = minutesSinceLastSeen > offlineThresholdMinutes;
      }
    }

    return {
      organizationId: branch.organization_id,
      bakeryId: branch.bakery_id,
      bakeryName: bakeryMap.get(branch.bakery_id) ?? '—',
      branchId: branch.id,
      branchCode: branch.code,
      branchName: branch.name,
      branchStatus: branch.status,
      activeDevicesCount: activeDevices.length,
      lastSeenAt,
      lastSyncAt,
      minutesSinceLastSeen,
      offlineThresholdMinutes,
      isOffline,
    };
  });
}

export function computeInTransitStockSummary(
  transfers: readonly StockTransferRow[],
  transferItems: readonly StockTransferItemRow[],
  allowedBranchIds?: ReadonlySet<string>,
): {
  inTransitTransfersCount: number;
  totalInTransitValueSdg: number;
  inTransitItems: Array<{
    transfer: StockTransferRow;
    item: StockTransferItemRow;
    valueSdg: number;
  }>;
} {
  const inTransitTransfers = transfers.filter(
    (t) =>
      t.status === 'in_transit' &&
      (!allowedBranchIds ||
        allowedBranchIds.has(t.source_branch_id) ||
        allowedBranchIds.has(t.destination_branch_id)),
  );
  const transferMap = new Map(inTransitTransfers.map((t) => [t.id, t]));
  const items: Array<{ transfer: StockTransferRow; item: StockTransferItemRow; valueSdg: number }> =
    [];
  let totalValue = 0;

  for (const item of transferItems) {
    const trf = transferMap.get(item.transfer_id);
    if (!trf) continue;
    const valueSdg = round2(item.base_dispatched_qty * item.unit_cost);
    totalValue = round2(totalValue + valueSdg);
    items.push({ transfer: trf, item, valueSdg });
  }

  return {
    inTransitTransfersCount: inTransitTransfers.length,
    totalInTransitValueSdg: totalValue,
    inTransitItems: items,
  };
}

export function computeBranchMetrics(
  dataset: ConsolidatedOrgDataset,
  branch: BranchRow,
  range: ReportingDateRange,
): BranchExecutiveMetrics {
  const bakeryName = dataset.bakeries.find((b) => b.id === branch.bakery_id)?.name ?? '—';
  const wagesCategoryIds = new Set(
    dataset.expenseCategories.filter((c) => c.code === 'wages').map((c) => c.id),
  );
  const flourMaterialIds = new Set(
    dataset.rawMaterials.filter((m) => m.category === 'flour').map((m) => m.id),
  );

  // 1. Confirmed (synced) & non-voided sales within Khartoum date range
  const branchSales = dataset.sales.filter(
    (s) =>
      s.branch_id === branch.id &&
      !s.is_voided &&
      s.sync_status === 'synced' &&
      isWithinKhartoumRange(s.local_created_at, range),
  );

  let loavesSold = 0;
  let totalSalesSdg = 0;
  let netCashReceiptsSdg = 0;
  let bankTransferReceiptsSdg = 0;
  let creditSalesSdg = 0;

  for (const s of branchSales) {
    loavesSold += s.total_quantity;
    totalSalesSdg = round2(totalSalesSdg + s.total_amount);
    netCashReceiptsSdg = round2(netCashReceiptsSdg + (s.cash_received_amount - s.change_amount));
    bankTransferReceiptsSdg = round2(bankTransferReceiptsSdg + s.bank_transfer_amount);
    creditSalesSdg = round2(creditSalesSdg + s.remaining_amount);
  }

  const creditCollectedSdg = round2(
    dataset.customerCreditReceipts
      .filter(
        (r) =>
          r.branch_id === branch.id &&
          isWithinKhartoumRange(r.local_created_at ?? r.created_at, range),
      )
      .reduce((acc, r) => acc + r.amount, 0),
  );

  // 2. Production batches posted within range
  const postedBatches = dataset.productionBatches.filter(
    (b) =>
      b.branch_id === branch.id &&
      b.status === 'posted' &&
      isWithinKhartoumRange(b.produced_at, range),
  );
  const postedBatchIds = new Set(postedBatches.map((b) => b.id));
  const producedLoaves = postedBatches.reduce((sum, b) => sum + b.produced_loaves, 0);
  const damagedBakingLoaves = postedBatches.reduce((sum, b) => sum + b.damaged_loaves, 0);
  const sellableLoaves = postedBatches.reduce(
    (sum, b) => sum + (b.sellable_loaves ?? b.produced_loaves - b.damaged_loaves),
    0,
  );
  const flourConsumedKg = round3(
    dataset.productionBatchItems
      .filter(
        (item) =>
          postedBatchIds.has(item.production_batch_id) && flourMaterialIds.has(item.raw_material_id),
      )
      .reduce((sum, item) => sum + item.actual_qty, 0),
  );

  // 3. COGS from product_inventory_movements (sale_out) for synced non-voided sales in range
  const validSaleIds = new Set(branchSales.map((s) => s.id));
  const saleOutMovements = dataset.productInventoryMovements.filter(
    (m) =>
      m.branch_id === branch.id &&
      m.movement_type === 'sale_out' &&
      (m.reference_type === 'sales' && m.reference_id
        ? validSaleIds.has(m.reference_id)
        : isWithinKhartoumRange(m.created_at, range)),
  );
  const cogsSdg = round2(
    saleOutMovements.reduce((sum, m) => sum + m.quantity * m.unit_cost, 0),
  );

  // 4. Approved operating expenses (wages already auto-posted into expenses -> ZERO double counting!)
  const approvedExpenses = dataset.expenses.filter(
    (e) =>
      e.branch_id === branch.id &&
      e.status === 'approved' &&
      isWithinKhartoumRange(e.expense_date, range),
  );
  const operatingExpensesSdg = round2(approvedExpenses.reduce((sum, e) => sum + e.amount, 0));
  const wagesExpensesSdg = round2(
    approvedExpenses
      .filter((e) => wagesCategoryIds.has(e.category_id))
      .reduce((sum, e) => sum + e.amount, 0),
  );

  // 5. Post-production waste (stale bread) + raw material waste + transfer losses
  const staleBreadWasteSdg = round2(
    dataset.productInventoryMovements
      .filter(
        (m) =>
          m.branch_id === branch.id &&
          m.movement_type === 'stale_waste_out' &&
          isWithinKhartoumRange(m.created_at, range),
      )
      .reduce((sum, m) => sum + m.quantity * m.unit_cost, 0),
  );
  const rawWasteSdg = round2(
    dataset.inventoryMovements
      .filter(
        (m) =>
          m.branch_id === branch.id &&
          m.movement_type === 'waste_out' &&
          isWithinKhartoumRange(m.created_at, range),
      )
      .reduce((sum, m) => sum + m.quantity * m.unit_cost, 0),
  );
  const transferLossSdg = round2(
    dataset.inventoryMovements
      .filter(
        (m) =>
          m.branch_id === branch.id &&
          m.movement_type === 'transfer_loss' &&
          isWithinKhartoumRange(m.created_at, range),
      )
      .reduce((sum, m) => sum + m.quantity * m.unit_cost, 0),
  );

  const totalWasteAndLossSdg = round2(staleBreadWasteSdg + rawWasteSdg + transferLossSdg);
  const grossProfitSdg = round2(totalSalesSdg - cogsSdg);
  const operatingProfitSdg = round2(grossProfitSdg - operatingExpensesSdg);
  const netProfitSdg = round2(operatingProfitSdg - totalWasteAndLossSdg);
  const netProfitMarginPct =
    totalSalesSdg > 0 ? round2((netProfitSdg / totalSalesSdg) * 100) : 0;

  // 6. Current Inventory Balances & Cash Box
  const rawBalances = dataset.inventoryBalances.filter((b) => b.branch_id === branch.id);
  const rawInventoryValueSdg = round2(
    rawBalances.reduce((sum, b) => sum + Math.max(0, b.current_qty) * b.avg_unit_cost, 0),
  );
  const lowStockCount = rawBalances.filter((b) => b.current_qty <= b.reorder_level).length;

  const breadBalances = dataset.productInventoryBalances.filter((b) => b.branch_id === branch.id);
  const breadStockLoaves = breadBalances.reduce((sum, b) => sum + b.current_qty, 0);
  const breadInventoryValueSdg = round2(
    breadBalances.reduce((sum, b) => sum + Math.max(0, b.current_qty) * b.avg_unit_cost, 0),
  );

  // Cash currently in open sessions (or net branch cash transactions for open sessions)
  const openSessionIds = new Set(
    dataset.cashSessions
      .filter((cs) => cs.branch_id === branch.id && cs.status === 'open')
      .map((cs) => cs.id),
  );
  const cashInBoxSdg = round2(
    dataset.cashTransactions
      .filter(
        (ct) =>
          ct.branch_id === branch.id &&
          ct.cash_session_id !== null &&
          openSessionIds.has(ct.cash_session_id),
      )
      .reduce((sum, ct) => (ct.direction === 'in' ? sum + ct.amount : sum - ct.amount), 0),
  );

  const openConflictsCount = dataset.syncConflicts.filter(
    (c) => c.branch_id === branch.id && c.status === 'open',
  ).length;

  return {
    bakeryId: branch.bakery_id,
    bakeryName,
    branchId: branch.id,
    branchCode: branch.code,
    branchName: branch.name,
    transactionsCount: branchSales.length,
    loavesSold,
    producedLoaves,
    damagedBakingLoaves,
    sellableLoaves,
    flourConsumedKg,
    totalSalesSdg,
    netCashReceiptsSdg,
    bankTransferReceiptsSdg,
    creditSalesSdg,
    creditCollectedSdg,
    cogsSdg,
    grossProfitSdg,
    operatingExpensesSdg,
    wagesExpensesSdg,
    operatingProfitSdg,
    staleBreadWasteSdg,
    rawWasteSdg,
    transferLossSdg,
    totalWasteAndLossSdg,
    netProfitSdg,
    netProfitMarginPct,
    rawInventoryValueSdg,
    breadInventoryValueSdg,
    breadStockLoaves,
    cashInBoxSdg,
    lowStockCount,
    openConflictsCount,
  };
}

export function buildExecutiveDashboardSnapshot(
  dataset: ConsolidatedOrgDataset,
  options: {
    bakeryId?: string | 'all';
    branchId?: string | 'all';
    range: ReportingDateRange;
    nowIso?: string;
  },
): ExecutiveDashboardSnapshot {
  const scopedBranches = dataset.branches.filter((b) => {
    if (options.bakeryId && options.bakeryId !== 'all' && b.bakery_id !== options.bakeryId) {
      return false;
    }
    if (options.branchId && options.branchId !== 'all' && b.id !== options.branchId) {
      return false;
    }
    return true;
  });

  const scopedBranchIds = new Set(scopedBranches.map((b) => b.id));
  const scopedBakeryIds = new Set(scopedBranches.map((b) => b.bakery_id));

  const branchMetrics = scopedBranches.map((branch) =>
    computeBranchMetrics(dataset, branch, options.range),
  );

  const connectivity = evaluateBranchConnectivity(
    scopedBranches,
    dataset.bakeries,
    dataset.devices,
    dataset.offlineThresholdMinutes,
    options.nowIso,
  );

  const inTransit = computeInTransitStockSummary(
    dataset.stockTransfers,
    dataset.stockTransferItems,
    scopedBranchIds,
  );

  // Exact sum of independent branch metrics (reconciliation invariant)
  const totalSyncedSalesSdg = round2(
    branchMetrics.reduce((sum, m) => sum + m.totalSalesSdg, 0),
  );
  const totalLoavesSold = branchMetrics.reduce((sum, m) => sum + m.loavesSold, 0);
  const totalProducedLoaves = branchMetrics.reduce((sum, m) => sum + m.producedLoaves, 0);
  const totalSellableLoaves = branchMetrics.reduce((sum, m) => sum + m.sellableLoaves, 0);
  const totalDamagedBakingLoaves = branchMetrics.reduce(
    (sum, m) => sum + m.damagedBakingLoaves,
    0,
  );
  const totalCogsSdg = round2(branchMetrics.reduce((sum, m) => sum + m.cogsSdg, 0));
  const totalGrossProfitSdg = round2(branchMetrics.reduce((sum, m) => sum + m.grossProfitSdg, 0));
  const totalOperatingExpensesSdg = round2(
    branchMetrics.reduce((sum, m) => sum + m.operatingExpensesSdg, 0),
  );
  const totalWagesExpensesSdg = round2(
    branchMetrics.reduce((sum, m) => sum + m.wagesExpensesSdg, 0),
  );
  const totalOperatingProfitSdg = round2(
    branchMetrics.reduce((sum, m) => sum + m.operatingProfitSdg, 0),
  );
  const totalWasteAndLossSdg = round2(
    branchMetrics.reduce((sum, m) => sum + m.totalWasteAndLossSdg, 0),
  );
  const totalNetProfitSdg = round2(branchMetrics.reduce((sum, m) => sum + m.netProfitSdg, 0));
  const netProfitMarginPct =
    totalSyncedSalesSdg > 0 ? round2((totalNetProfitSdg / totalSyncedSalesSdg) * 100) : 0;

  const totalRawInventoryValueSdg = round2(
    branchMetrics.reduce((sum, m) => sum + m.rawInventoryValueSdg, 0),
  );
  const totalBreadInventoryValueSdg = round2(
    branchMetrics.reduce((sum, m) => sum + m.breadInventoryValueSdg, 0),
  );
  const totalInventoryValueSdg = round2(
    totalRawInventoryValueSdg + totalBreadInventoryValueSdg + inTransit.totalInTransitValueSdg,
  );
  const totalCashInBoxesSdg = round2(branchMetrics.reduce((sum, m) => sum + m.cashInBoxSdg, 0));

  // Supplier AP: organization-wide when viewing all, or remaining balance on scoped branches' approved purchases
  const isFullOrgScope =
    (!options.bakeryId || options.bakeryId === 'all') &&
    (!options.branchId || options.branchId === 'all');
  const totalSupplierPayablesSdg = isFullOrgScope
    ? round2(dataset.suppliers.reduce((sum, s) => sum + s.outstanding_balance, 0))
    : round2(
        dataset.purchases
          .filter((p) => scopedBranchIds.has(p.branch_id) && p.status === 'approved')
          .reduce((sum, p) => sum + (p.remaining_amount ?? 0), 0),
      );

  const openConflictsCount = branchMetrics.reduce((sum, m) => sum + m.openConflictsCount, 0);
  const lowStockAlertsCount = branchMetrics.reduce((sum, m) => sum + m.lowStockCount, 0);
  const offlineBranchesCount = connectivity.filter((c) => c.isOffline).length;

  return {
    totalBakeries: scopedBakeryIds.size,
    activeBranchesCount: scopedBranches.filter((b) => b.status === 'active').length,
    offlineBranchesCount,
    totalSyncedSalesSdg,
    totalLoavesSold,
    totalProducedLoaves,
    totalSellableLoaves,
    totalDamagedBakingLoaves,
    totalCogsSdg,
    totalGrossProfitSdg,
    totalOperatingExpensesSdg,
    totalWagesExpensesSdg,
    totalOperatingProfitSdg,
    totalWasteAndLossSdg,
    totalNetProfitSdg,
    netProfitMarginPct,
    totalRawInventoryValueSdg,
    totalBreadInventoryValueSdg,
    totalInTransitValueSdg: inTransit.totalInTransitValueSdg,
    inTransitTransfersCount: inTransit.inTransitTransfersCount,
    totalInventoryValueSdg,
    totalCashInBoxesSdg,
    totalSupplierPayablesSdg,
    openConflictsCount,
    lowStockAlertsCount,
    branchMetrics,
    connectivity,
  };
}

function fmtSdgShort(n: number): string {
  return `${round2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} SDG`;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/**
 * Generates any of the 15 SRS-mandated reports using Africa/Khartoum cutoffs,
 * synced/confirmed records only, and exact branch-to-consolidated reconciliation.
 */
export function generateSrsReport(
  dataset: ConsolidatedOrgDataset,
  reportId: ReportId,
  options: {
    bakeryId?: string | 'all';
    branchId?: string | 'all';
    range: ReportingDateRange;
    nowIso?: string;
  },
): GeneratedReport {
  const catalogItem = REPORT_CATALOG.find((r) => r.id === reportId) ?? REPORT_CATALOG[0]!;
  const scopedBranches = dataset.branches.filter((b) => {
    if (options.bakeryId && options.bakeryId !== 'all' && b.bakery_id !== options.bakeryId) {
      return false;
    }
    if (options.branchId && options.branchId !== 'all' && b.id !== options.branchId) {
      return false;
    }
    return true;
  });
  const scopedBranchIds = new Set(scopedBranches.map((b) => b.id));
  const branchNameMap = new Map(dataset.branches.map((b) => [b.id, `${b.name} (${b.code})`]));
  const materialMap = new Map(dataset.rawMaterials.map((m) => [m.id, m]));
  const supplierMap = new Map(dataset.suppliers.map((s) => [s.id, s.name]));
  const categoryMap = new Map(dataset.expenseCategories.map((c) => [c.id, c]));
  const userNameMap = dataset.userDisplayNames ?? {};

  const scopeLabelAr =
    options.branchId && options.branchId !== 'all'
      ? (branchNameMap.get(options.branchId) ?? 'فرع محدد')
      : options.bakeryId && options.bakeryId !== 'all'
        ? (dataset.bakeries.find((bk) => bk.id === options.bakeryId)?.name ?? 'مخبز محدد')
        : `موحد — جميع الفروع (${scopedBranches.length})`;

  const dateRangeLabel = `${options.range.fromDate} → ${options.range.toDate} (Africa/Khartoum)`;
  const baseMeta = {
    reportId: catalogItem.id,
    reportNumber: catalogItem.number,
    titleAr: catalogItem.titleAr,
    titleEn: catalogItem.titleEn,
    scopeLabelAr,
    dateRangeLabel,
  };

  // 1. Daily Branch Sales
  if (reportId === 'daily_branch_sales') {
    const groups = new Map<
      string,
      {
        khartoumDate: string;
        branchName: string;
        txCount: number;
        loaves: number;
        sales: number;
        cash: number;
        bank: number;
        credit: number;
      }
    >();

    for (const s of dataset.sales) {
      if (
        !scopedBranchIds.has(s.branch_id) ||
        s.is_voided ||
        s.sync_status !== 'synced' ||
        !isWithinKhartoumRange(s.local_created_at, options.range)
      ) {
        continue;
      }
      const kDate = toKhartoumDateKey(s.local_created_at);
      const key = `${kDate}__${s.branch_id}`;
      const existing = groups.get(key) ?? {
        khartoumDate: kDate,
        branchName: branchNameMap.get(s.branch_id) ?? s.branch_id,
        txCount: 0,
        loaves: 0,
        sales: 0,
        cash: 0,
        bank: 0,
        credit: 0,
      };
      existing.txCount += 1;
      existing.loaves += s.total_quantity;
      existing.sales = round2(existing.sales + s.total_amount);
      existing.cash = round2(existing.cash + (s.cash_received_amount - s.change_amount));
      existing.bank = round2(existing.bank + s.bank_transfer_amount);
      existing.credit = round2(existing.credit + s.remaining_amount);
      groups.set(key, existing);
    }

    const sorted = Array.from(groups.values()).sort(
      (a, b) => b.khartoumDate.localeCompare(a.khartoumDate) || a.branchName.localeCompare(b.branchName),
    );
    const totTx = sorted.reduce((s, r) => s + r.txCount, 0);
    const totLoaves = sorted.reduce((s, r) => s + r.loaves, 0);
    const totSales = round2(sorted.reduce((s, r) => s + r.sales, 0));
    const totCash = round2(sorted.reduce((s, r) => s + r.cash, 0));
    const totBank = round2(sorted.reduce((s, r) => s + r.bank, 0));
    const totCredit = round2(sorted.reduce((s, r) => s + r.credit, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'إجمالي المبيعات المؤكدة', labelEn: 'Confirmed Sales', value: fmtSdgShort(totSales), tone: 'success' },
        { labelAr: 'إجمالي الأرغفة', labelEn: 'Loaves Sold', value: fmtInt(totLoaves) },
        { labelAr: 'صافي النقدي', labelEn: 'Net Cash', value: fmtSdgShort(totCash) },
        { labelAr: 'التحويل البنكي + الآجل', labelEn: 'Bank + Credit', value: fmtSdgShort(totBank + totCredit) },
      ],
      columns: [
        { key: 'khartoumDate', labelAr: 'التاريخ (الخرطوم)', labelEn: 'Khartoum Date' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'txCount', labelAr: 'الفواتير', labelEn: 'Txns', align: 'end', format: 'integer' },
        { key: 'loaves', labelAr: 'الأرغفة', labelEn: 'Loaves', align: 'end', format: 'integer' },
        { key: 'sales', labelAr: 'إجمالي المبيعات (SDG)', labelEn: 'Sales (SDG)', align: 'end', format: 'sdg' },
        { key: 'cash', labelAr: 'نقدي صافي', labelEn: 'Net Cash', align: 'end', format: 'sdg' },
        { key: 'bank', labelAr: 'تحويل بنكي', labelEn: 'Bank', align: 'end', format: 'sdg' },
        { key: 'credit', labelAr: 'آجل', labelEn: 'Credit', align: 'end', format: 'sdg' },
      ],
      rows: sorted,
      totalsRow: {
        khartoumDate: 'الإجمالي',
        branchName: `${sorted.length} صف يومي`,
        txCount: totTx,
        loaves: totLoaves,
        sales: totSales,
        cash: totCash,
        bank: totBank,
        credit: totCredit,
      },
      reconciliationNoteAr:
        'البيانات تشمل المبيعات المتزامنة غير الملغاة فقط (sync_status = synced) بقطع يومي وفق Africa/Khartoum.',
    };
  }

  // 2. All Branches Consolidated Sales
  if (reportId === 'all_branches_sales') {
    const metrics = scopedBranches.map((b) => computeBranchMetrics(dataset, b, options.range));
    const rows = metrics.map((m) => ({
      branchName: `${m.branchName} (${m.branchCode})`,
      bakeryName: m.bakeryName,
      txCount: m.transactionsCount,
      loavesSold: m.loavesSold,
      avgPrice: m.loavesSold > 0 ? round2(m.totalSalesSdg / m.loavesSold) : 0,
      totalSalesSdg: m.totalSalesSdg,
      netCashReceiptsSdg: m.netCashReceiptsSdg,
      bankTransferReceiptsSdg: m.bankTransferReceiptsSdg,
      creditSalesSdg: m.creditSalesSdg,
    }));
    const totTx = rows.reduce((s, r) => s + r.txCount, 0);
    const totLoaves = rows.reduce((s, r) => s + r.loavesSold, 0);
    const totSales = round2(rows.reduce((s, r) => s + r.totalSalesSdg, 0));
    const totCash = round2(rows.reduce((s, r) => s + r.netCashReceiptsSdg, 0));
    const totBank = round2(rows.reduce((s, r) => s + r.bankTransferReceiptsSdg, 0));
    const totCredit = round2(rows.reduce((s, r) => s + r.creditSalesSdg, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'مبيعات جميع الفروع', labelEn: 'All Branches Sales', value: fmtSdgShort(totSales), tone: 'success' },
        { labelAr: 'عدد الأرغفة المباعة', labelEn: 'Loaves Sold', value: fmtInt(totLoaves) },
        { labelAr: 'متوسط سعر الرغيفة', labelEn: 'Avg Loaf Price', value: fmtSdgShort(totLoaves > 0 ? totSales / totLoaves : 0) },
        { labelAr: 'عدد الفروع المشمولة', labelEn: 'Branches Included', value: fmtInt(rows.length) },
      ],
      columns: [
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'bakeryName', labelAr: 'المخبز', labelEn: 'Bakery' },
        { key: 'txCount', labelAr: 'الفواتير', labelEn: 'Txns', align: 'end', format: 'integer' },
        { key: 'loavesSold', labelAr: 'الأرغفة', labelEn: 'Loaves', align: 'end', format: 'integer' },
        { key: 'avgPrice', labelAr: 'متوسط السعر', labelEn: 'Avg Price', align: 'end', format: 'sdg' },
        { key: 'totalSalesSdg', labelAr: 'المبيعات (SDG)', labelEn: 'Total Sales', align: 'end', format: 'sdg' },
        { key: 'netCashReceiptsSdg', labelAr: 'نقدي', labelEn: 'Cash', align: 'end', format: 'sdg' },
        { key: 'bankTransferReceiptsSdg', labelAr: 'بنكي', labelEn: 'Bank', align: 'end', format: 'sdg' },
        { key: 'creditSalesSdg', labelAr: 'آجل', labelEn: 'Credit', align: 'end', format: 'sdg' },
      ],
      rows,
      totalsRow: {
        branchName: 'الإجمالي الموحد',
        bakeryName: 'تطابق 100% مع الفروع',
        txCount: totTx,
        loavesSold: totLoaves,
        avgPrice: totLoaves > 0 ? round2(totSales / totLoaves) : 0,
        totalSalesSdg: totSales,
        netCashReceiptsSdg: totCash,
        bankTransferReceiptsSdg: totBank,
        creditSalesSdg: totCredit,
      },
      reconciliationNoteAr:
        'إجمالي التقرير الموحد يساوي رياضياً مجموع تقارير الفروع الفردية بدقة 0.00 SDG (Synced فقط).',
    };
  }

  // 3. Cashier Report
  if (reportId === 'cashier_report') {
    const groups = new Map<
      string,
      {
        cashierName: string;
        branchName: string;
        shiftsCount: number;
        txCount: number;
        loaves: number;
        totalSales: number;
        cashNet: number;
        bank: number;
        totalVariance: number;
      }
    >();

    for (const cs of dataset.cashSessions) {
      if (!scopedBranchIds.has(cs.branch_id) || !isWithinKhartoumRange(cs.opened_at, options.range)) {
        continue;
      }
      const key = `${cs.branch_id}__${cs.cashier_id}`;
      const row = groups.get(key) ?? {
        cashierName: userNameMap[cs.cashier_id] ?? `بنكجي (${cs.cashier_id.slice(-4)})`,
        branchName: branchNameMap.get(cs.branch_id) ?? cs.branch_id,
        shiftsCount: 0,
        txCount: 0,
        loaves: 0,
        totalSales: 0,
        cashNet: 0,
        bank: 0,
        totalVariance: 0,
      };
      row.shiftsCount += 1;
      row.totalVariance = round2(row.totalVariance + (cs.variance_amount ?? 0));
      groups.set(key, row);
    }

    for (const s of dataset.sales) {
      if (
        !scopedBranchIds.has(s.branch_id) ||
        s.is_voided ||
        s.sync_status !== 'synced' ||
        !isWithinKhartoumRange(s.local_created_at, options.range)
      ) {
        continue;
      }
      const key = `${s.branch_id}__${s.cashier_id}`;
      const row = groups.get(key) ?? {
        cashierName: userNameMap[s.cashier_id] ?? `بنكجي (${s.cashier_id.slice(-4)})`,
        branchName: branchNameMap.get(s.branch_id) ?? s.branch_id,
        shiftsCount: 0,
        txCount: 0,
        loaves: 0,
        totalSales: 0,
        cashNet: 0,
        bank: 0,
        totalVariance: 0,
      };
      row.txCount += 1;
      row.loaves += s.total_quantity;
      row.totalSales = round2(row.totalSales + s.total_amount);
      row.cashNet = round2(row.cashNet + (s.cash_received_amount - s.change_amount));
      row.bank = round2(row.bank + s.bank_transfer_amount);
      groups.set(key, row);
    }

    const rows = Array.from(groups.values());
    const totSales = round2(rows.reduce((s, r) => s + r.totalSales, 0));
    const totLoaves = rows.reduce((s, r) => s + r.loaves, 0);
    const totVariance = round2(rows.reduce((s, r) => s + r.totalVariance, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'عدد البنكجية النشطين', labelEn: 'Active Cashiers', value: fmtInt(rows.length) },
        { labelAr: 'إجمالي مبيعات البنكجية', labelEn: 'Cashier Sales', value: fmtSdgShort(totSales), tone: 'success' },
        { labelAr: 'الأرغفة المباعة', labelEn: 'Loaves Sold', value: fmtInt(totLoaves) },
        { labelAr: 'صافي فروق الورديات', labelEn: 'Net Shift Variance', value: fmtSdgShort(totVariance), tone: totVariance < 0 ? 'danger' : 'neutral' },
      ],
      columns: [
        { key: 'cashierName', labelAr: 'البنكجي', labelEn: 'Cashier' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'shiftsCount', labelAr: 'الورديات', labelEn: 'Shifts', align: 'end', format: 'integer' },
        { key: 'txCount', labelAr: 'الفواتير', labelEn: 'Txns', align: 'end', format: 'integer' },
        { key: 'loaves', labelAr: 'الأرغفة', labelEn: 'Loaves', align: 'end', format: 'integer' },
        { key: 'totalSales', labelAr: 'إجمالي المبيعات', labelEn: 'Total Sales', align: 'end', format: 'sdg' },
        { key: 'cashNet', labelAr: 'نقدي صافي', labelEn: 'Net Cash', align: 'end', format: 'sdg' },
        { key: 'bank', labelAr: 'بنكي', labelEn: 'Bank', align: 'end', format: 'sdg' },
        { key: 'totalVariance', labelAr: 'فرق الوردية', labelEn: 'Variance', align: 'end', format: 'sdg' },
      ],
      rows,
      totalsRow: {
        cashierName: 'الإجمالي',
        branchName: '—',
        shiftsCount: rows.reduce((s, r) => s + r.shiftsCount, 0),
        txCount: rows.reduce((s, r) => s + r.txCount, 0),
        loaves: totLoaves,
        totalSales: totSales,
        cashNet: round2(rows.reduce((s, r) => s + r.cashNet, 0)),
        bank: round2(rows.reduce((s, r) => s + r.bank, 0)),
        totalVariance: totVariance,
      },
      reconciliationNoteAr: 'تُقيد كل عملية بيع بـ cashier_id الفعلي مع مطابقة فروق الورديات المغلقة.',
    };
  }

  // 4. Shifts Report
  if (reportId === 'shifts_report') {
    const filtered = dataset.cashSessions
      .filter((cs) => scopedBranchIds.has(cs.branch_id) && isWithinKhartoumRange(cs.opened_at, options.range))
      .sort((a, b) => b.opened_at.localeCompare(a.opened_at));

    const statusLabels: Record<string, string> = {
      open: 'مفتوحة',
      pending_approval: 'بانتظار الاعتماد',
      closed: 'مغلقة',
      approved: 'معتمدة',
    };

    const rows = filtered.map((cs) => ({
      sessionNumber: cs.session_number,
      branchName: branchNameMap.get(cs.branch_id) ?? cs.branch_id,
      khartoumDate: toKhartoumDateKey(cs.opened_at),
      status: statusLabels[cs.status] ?? cs.status,
      openingCash: cs.opening_cash,
      expectedCash: cs.expected_cash ?? 0,
      actualCash: cs.actual_cash ?? 0,
      variance: cs.variance_amount ?? 0,
      syncStatus: cs.sync_status,
    }));

    const totExpected = round2(rows.reduce((s, r) => s + r.expectedCash, 0));
    const totActual = round2(rows.reduce((s, r) => s + r.actualCash, 0));
    const totVar = round2(rows.reduce((s, r) => s + r.variance, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'عدد الورديات', labelEn: 'Total Shifts', value: fmtInt(rows.length) },
        { labelAr: 'الورديات المفتوحة', labelEn: 'Open Shifts', value: fmtInt(filtered.filter((c) => c.status === 'open').length) },
        { labelAr: 'المتوقع بالصندوق', labelEn: 'Expected Cash', value: fmtSdgShort(totExpected) },
        { labelAr: 'إجمالي الفروقات', labelEn: 'Total Variance', value: fmtSdgShort(totVar), tone: totVar < 0 ? 'danger' : 'success' },
      ],
      columns: [
        { key: 'sessionNumber', labelAr: 'رقم الوردية', labelEn: 'Shift #' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'khartoumDate', labelAr: 'تاريخ الفتح', labelEn: 'Open Date' },
        { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        { key: 'openingCash', labelAr: 'افتتاحي', labelEn: 'Opening', align: 'end', format: 'sdg' },
        { key: 'expectedCash', labelAr: 'متوقع', labelEn: 'Expected', align: 'end', format: 'sdg' },
        { key: 'actualCash', labelAr: 'فعلي', labelEn: 'Actual', align: 'end', format: 'sdg' },
        { key: 'variance', labelAr: 'الفرق', labelEn: 'Variance', align: 'end', format: 'sdg' },
      ],
      rows,
      totalsRow: {
        sessionNumber: 'الإجمالي',
        branchName: `${rows.length} وردية`,
        khartoumDate: '—',
        status: '—',
        openingCash: round2(rows.reduce((s, r) => s + r.openingCash, 0)),
        expectedCash: totExpected,
        actualCash: totActual,
        variance: totVar,
      },
      reconciliationNoteAr:
        'المعادلة الملزمة: Expected Cash = Opening + Cash Receipts - Cash Payments - Cash Handovers.',
    };
  }

  // 5. Cash Box Ledger Report
  if (reportId === 'cash_ledger_report') {
    const typeLabels: Record<string, string> = {
      opening: 'رصيد افتتاحي',
      sale_receipt: 'مقبوضات بيع نقدي',
      credit_sale_receipt: 'تحصيل آجل نقدي',
      handover_out: 'تسليم عهدة',
      expense_payment: 'مصروف نقدي',
      purchase_payment: 'سداد فاتورة شراء',
      supplier_payment: 'سداد مورد',
      employee_payment: 'صرف راتب/سلفة',
      reversal: 'قيد عكسي',
    };

    const filtered = dataset.cashTransactions
      .filter(
        (ct) =>
          scopedBranchIds.has(ct.branch_id) &&
          isWithinKhartoumRange(ct.local_created_at ?? ct.created_at, options.range),
      )
      .sort((a, b) => (b.local_created_at ?? b.created_at).localeCompare(a.local_created_at ?? a.created_at));

    const rows = filtered.map((ct) => ({
      khartoumDate: toKhartoumDateKey(ct.local_created_at ?? ct.created_at),
      branchName: branchNameMap.get(ct.branch_id) ?? ct.branch_id,
      txType: typeLabels[ct.transaction_type] ?? ct.transaction_type,
      inAmount: ct.direction === 'in' ? ct.amount : 0,
      outAmount: ct.direction === 'out' ? ct.amount : 0,
      notes: ct.notes ?? '—',
    }));

    const totIn = round2(rows.reduce((s, r) => s + r.inAmount, 0));
    const totOut = round2(rows.reduce((s, r) => s + r.outAmount, 0));
    const netCash = round2(totIn - totOut);

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'إجمالي الوارد النقدي', labelEn: 'Total Cash In', value: fmtSdgShort(totIn), tone: 'success' },
        { labelAr: 'إجمالي المنصرف النقدي', labelEn: 'Total Cash Out', value: fmtSdgShort(totOut), tone: 'warning' },
        { labelAr: 'صافي حركة الصندوق', labelEn: 'Net Cash Flow', value: fmtSdgShort(netCash) },
        { labelAr: 'عدد القيود', labelEn: 'Entries', value: fmtInt(rows.length) },
      ],
      columns: [
        { key: 'khartoumDate', labelAr: 'التاريخ (الخرطوم)', labelEn: 'Date' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'txType', labelAr: 'نوع الحركة', labelEn: 'Type' },
        { key: 'inAmount', labelAr: 'وارد (SDG)', labelEn: 'In (SDG)', align: 'end', format: 'sdg' },
        { key: 'outAmount', labelAr: 'منصرف (SDG)', labelEn: 'Out (SDG)', align: 'end', format: 'sdg' },
        { key: 'notes', labelAr: 'البيان', labelEn: 'Notes' },
      ],
      rows,
      totalsRow: {
        khartoumDate: 'الإجمالي',
        branchName: 'صافي الصندوق',
        txType: fmtSdgShort(netCash),
        inAmount: totIn,
        outAmount: totOut,
        notes: '—',
      },
      reconciliationNoteAr: 'دفتر الصندوق غير قابل للتعديل؛ أي رفض لتسليم أو مصروف يُعالج بقيد عكسي (reversal).',
    };
  }

  // 6. Unified Inventory Report (Raw + Finished Bread + In-Transit)
  if (reportId === 'inventory_report') {
    const rows: Array<{
      branchName: string;
      assetClass: string;
      itemName: string;
      unit: string;
      qty: number;
      avgUnitCost: number;
      valuationSdg: number;
      status: string;
    }> = [];

    for (const bal of dataset.inventoryBalances) {
      if (!scopedBranchIds.has(bal.branch_id)) continue;
      const mat = materialMap.get(bal.raw_material_id);
      const valuation = round2(Math.max(0, bal.current_qty) * bal.avg_unit_cost);
      rows.push({
        branchName: branchNameMap.get(bal.branch_id) ?? bal.branch_id,
        assetClass: 'مادة خام',
        itemName: mat?.name ?? bal.raw_material_id,
        unit: mat?.base_unit ?? 'kg',
        qty: round3(bal.current_qty),
        avgUnitCost: round2(bal.avg_unit_cost),
        valuationSdg: valuation,
        status: bal.current_qty <= bal.reorder_level ? 'دون حد التنبيه' : 'طبيعي',
      });
    }

    for (const pbal of dataset.productInventoryBalances) {
      if (!scopedBranchIds.has(pbal.branch_id)) continue;
      const valuation = round2(Math.max(0, pbal.current_qty) * pbal.avg_unit_cost);
      rows.push({
        branchName: branchNameMap.get(pbal.branch_id) ?? pbal.branch_id,
        assetClass: 'خبز جاهز',
        itemName: 'عيش بلدي جاهز للبيع',
        unit: 'loaf',
        qty: pbal.current_qty,
        avgUnitCost: round2(pbal.avg_unit_cost),
        valuationSdg: valuation,
        status: pbal.current_qty < 0 ? 'رصيد سالب' : 'متاح للبيع',
      });
    }

    const inTransit = computeInTransitStockSummary(
      dataset.stockTransfers,
      dataset.stockTransferItems,
      scopedBranchIds,
    );
    for (const entry of inTransit.inTransitItems) {
      const mat = materialMap.get(entry.item.raw_material_id);
      rows.push({
        branchName: `${branchNameMap.get(entry.transfer.source_branch_id) ?? ''} ← ${branchNameMap.get(entry.transfer.destination_branch_id) ?? ''}`,
        assetClass: 'قيد النقل In-Transit',
        itemName: `${mat?.name ?? entry.item.raw_material_id} (${entry.transfer.transfer_number})`,
        unit: mat?.base_unit ?? 'kg',
        qty: round3(entry.item.base_dispatched_qty),
        avgUnitCost: round2(entry.item.unit_cost),
        valuationSdg: entry.valueSdg,
        status: 'في الطريق',
      });
    }

    const totalVal = round2(rows.reduce((s, r) => s + r.valuationSdg, 0));
    const rawVal = round2(rows.filter((r) => r.assetClass === 'مادة خام').reduce((s, r) => s + r.valuationSdg, 0));
    const breadVal = round2(rows.filter((r) => r.assetClass === 'خبز جاهز').reduce((s, r) => s + r.valuationSdg, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'إجمالي قيمة المخزون', labelEn: 'Total Inventory Value', value: fmtSdgShort(totalVal), tone: 'success' },
        { labelAr: 'قيمة المواد الخام', labelEn: 'Raw Materials', value: fmtSdgShort(rawVal) },
        { labelAr: 'قيمة الخبز الجاهز', labelEn: 'Finished Bread', value: fmtSdgShort(breadVal) },
        { labelAr: 'مخزون قيد النقل', labelEn: 'In-Transit Value', value: fmtSdgShort(inTransit.totalInTransitValueSdg), tone: inTransit.totalInTransitValueSdg > 0 ? 'warning' : 'neutral' },
      ],
      columns: [
        { key: 'branchName', labelAr: 'الفرع / المسار', labelEn: 'Branch / Route' },
        { key: 'assetClass', labelAr: 'الفئة', labelEn: 'Class' },
        { key: 'itemName', labelAr: 'الصنف', labelEn: 'Item' },
        { key: 'unit', labelAr: 'الوحدة', labelEn: 'Unit', align: 'center' },
        { key: 'qty', labelAr: 'الكمية', labelEn: 'Qty', align: 'end', format: 'number' },
        { key: 'avgUnitCost', labelAr: 'متوسط التكلفة', labelEn: 'Avg Cost', align: 'end', format: 'sdg' },
        { key: 'valuationSdg', labelAr: 'القيمة (SDG)', labelEn: 'Value (SDG)', align: 'end', format: 'sdg' },
        { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
      ],
      rows,
      totalsRow: {
        branchName: 'الإجمالي',
        assetClass: `${rows.length} بند`,
        itemName: 'خام + خبز + قيد النقل',
        unit: '—',
        qty: '—',
        avgUnitCost: '—',
        valuationSdg: totalVal,
        status: '—',
      },
      reconciliationNoteAr: 'يشمل أرصدة الفروع المستقلة مضافاً إليها المخزون قيد النقل (In-Transit) بالوزن الفعلي.',
    };
  }

  // 7. Purchases Report
  if (reportId === 'purchases_report') {
    const filtered = dataset.purchases
      .filter(
        (p) =>
          scopedBranchIds.has(p.branch_id) &&
          p.status !== 'cancelled' &&
          isWithinKhartoumRange(p.purchase_date, options.range),
      )
      .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date));

    const rows = filtered.map((p) => {
      const paid = round2(p.initial_paid_amount + p.settled_later_amount);
      return {
        khartoumDate: toKhartoumDateKey(p.purchase_date),
        branchName: branchNameMap.get(p.branch_id) ?? p.branch_id,
        invoiceNumber: p.invoice_number,
        supplierName: supplierMap.get(p.supplier_id) ?? '—',
        paymentMethod: p.payment_method === 'cash' ? 'نقدي' : p.payment_method === 'credit' ? 'آجل' : 'جزئي',
        totalAmount: p.total_amount,
        paidAmount: paid,
        remainingAmount: p.remaining_amount ?? round2(p.total_amount - paid),
        status: p.status === 'approved' ? 'معتمدة' : 'مسودة',
      };
    });

    const totAmt = round2(rows.reduce((s, r) => s + r.totalAmount, 0));
    const totPaid = round2(rows.reduce((s, r) => s + r.paidAmount, 0));
    const totRem = round2(rows.reduce((s, r) => s + r.remainingAmount, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'إجمالي المشتريات', labelEn: 'Total Purchases', value: fmtSdgShort(totAmt) },
        { labelAr: 'إجمالي المسدد', labelEn: 'Total Paid', value: fmtSdgShort(totPaid), tone: 'success' },
        { labelAr: 'المتبقي (ذمم)', labelEn: 'Remaining AP', value: fmtSdgShort(totRem), tone: totRem > 0 ? 'warning' : 'neutral' },
        { labelAr: 'عدد الفواتير', labelEn: 'Invoices', value: fmtInt(rows.length) },
      ],
      columns: [
        { key: 'khartoumDate', labelAr: 'التاريخ', labelEn: 'Date' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'invoiceNumber', labelAr: 'رقم الفاتورة', labelEn: 'Invoice #' },
        { key: 'supplierName', labelAr: 'المورد', labelEn: 'Supplier' },
        { key: 'paymentMethod', labelAr: 'الدفع', labelEn: 'Method' },
        { key: 'totalAmount', labelAr: 'الإجمالي', labelEn: 'Total', align: 'end', format: 'sdg' },
        { key: 'paidAmount', labelAr: 'المسدد', labelEn: 'Paid', align: 'end', format: 'sdg' },
        { key: 'remainingAmount', labelAr: 'المتبقي', labelEn: 'Remaining', align: 'end', format: 'sdg' },
        { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
      ],
      rows,
      totalsRow: {
        khartoumDate: 'الإجمالي',
        branchName: '—',
        invoiceNumber: `${rows.length} فاتورة`,
        supplierName: '—',
        paymentMethod: '—',
        totalAmount: totAmt,
        paidAmount: totPaid,
        remainingAmount: totRem,
        status: '—',
      },
      reconciliationNoteAr: 'تُستبعد فواتير الشراء الملغاة (cancelled) وتُرحّل المشتريات المعتمدة للمخزون والذمم ذرياً.',
    };
  }

  // 8. Suppliers Report (AP & Payments)
  if (reportId === 'suppliers_report') {
    const rows = dataset.suppliers.map((sup) => {
      const supPurchases = dataset.purchases.filter(
        (p) =>
          p.supplier_id === sup.id &&
          scopedBranchIds.has(p.branch_id) &&
          p.status === 'approved' &&
          isWithinKhartoumRange(p.purchase_date, options.range),
      );
      const supPayments = dataset.supplierPayments.filter(
        (sp) =>
          sp.supplier_id === sup.id &&
          scopedBranchIds.has(sp.branch_id) &&
          sp.status === 'posted' &&
          isWithinKhartoumRange(sp.paid_at, options.range),
      );
      const periodPurchased = round2(supPurchases.reduce((s, p) => s + p.total_amount, 0));
      const periodPaid = round2(
        supPurchases.reduce((s, p) => s + p.initial_paid_amount, 0) +
          supPayments.reduce((s, sp) => s + sp.amount, 0),
      );
      return {
        code: sup.code,
        name: sup.name,
        phone: sup.phone ?? '—',
        invoicesCount: supPurchases.length,
        periodPurchased,
        periodPaid,
        outstandingBalance: sup.outstanding_balance,
      };
    });

    const totPurchased = round2(rows.reduce((s, r) => s + r.periodPurchased, 0));
    const totPaid = round2(rows.reduce((s, r) => s + r.periodPaid, 0));
    const totAp = round2(rows.reduce((s, r) => s + r.outstandingBalance, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'عدد الموردين', labelEn: 'Suppliers', value: fmtInt(rows.length) },
        { labelAr: 'مشتريات الفترة', labelEn: 'Period Purchases', value: fmtSdgShort(totPurchased) },
        { labelAr: 'المدفوع للموردين', labelEn: 'Paid to Suppliers', value: fmtSdgShort(totPaid), tone: 'success' },
        { labelAr: 'إجمالي الذمم المستحقة', labelEn: 'Outstanding AP', value: fmtSdgShort(totAp), tone: totAp > 0 ? 'warning' : 'neutral' },
      ],
      columns: [
        { key: 'code', labelAr: 'الرمز', labelEn: 'Code' },
        { key: 'name', labelAr: 'المورد', labelEn: 'Supplier' },
        { key: 'phone', labelAr: 'الهاتف', labelEn: 'Phone' },
        { key: 'invoicesCount', labelAr: 'الفواتير', labelEn: 'Invoices', align: 'end', format: 'integer' },
        { key: 'periodPurchased', labelAr: 'مشتريات الفترة', labelEn: 'Purchased', align: 'end', format: 'sdg' },
        { key: 'periodPaid', labelAr: 'المدفوع', labelEn: 'Paid', align: 'end', format: 'sdg' },
        { key: 'outstandingBalance', labelAr: 'الرصيد المستحق (AP)', labelEn: 'Outstanding AP', align: 'end', format: 'sdg' },
      ],
      rows,
      totalsRow: {
        code: 'الإجمالي',
        name: `${rows.length} مورد`,
        phone: '—',
        invoicesCount: rows.reduce((s, r) => s + r.invoicesCount, 0),
        periodPurchased: totPurchased,
        periodPaid: totPaid,
        outstandingBalance: totAp,
      },
      reconciliationNoteAr: 'يشمل المبالغ المدفوعة عند الفاتورة والدفعات اللاحقة عبر سجل سداد الموردين (supplier_payments).',
    };
  }

  // 9. Production Report
  if (reportId === 'production_report') {
    const filtered = dataset.productionBatches
      .filter(
        (b) =>
          scopedBranchIds.has(b.branch_id) &&
          b.status !== 'cancelled' &&
          isWithinKhartoumRange(b.produced_at, options.range),
      )
      .sort((a, b) => b.produced_at.localeCompare(a.produced_at));

    const rows = filtered.map((b) => {
      const sellable = b.sellable_loaves ?? b.produced_loaves - b.damaged_loaves;
      return {
        khartoumDate: toKhartoumDateKey(b.produced_at),
        branchName: branchNameMap.get(b.branch_id) ?? b.branch_id,
        batchNumber: b.batch_number,
        producedLoaves: b.produced_loaves,
        damagedLoaves: b.damaged_loaves,
        sellableLoaves: sellable,
        materialCost: b.total_material_cost,
        unitLoafCost: round2(b.unit_loaf_cost),
        status: b.status === 'posted' ? 'مرحّلة' : 'مسودة',
      };
    });

    const totProduced = rows.reduce((s, r) => s + r.producedLoaves, 0);
    const totDamaged = rows.reduce((s, r) => s + r.damagedLoaves, 0);
    const totSellable = rows.reduce((s, r) => s + r.sellableLoaves, 0);
    const totCost = round2(rows.reduce((s, r) => s + r.materialCost, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'الأرغفة الصالحة للبيع', labelEn: 'Sellable Loaves', value: fmtInt(totSellable), tone: 'success' },
        { labelAr: 'التالف أثناء الخبز', labelEn: 'Baking Damaged', value: fmtInt(totDamaged), tone: totDamaged > 0 ? 'warning' : 'neutral' },
        { labelAr: 'تكلفة الإنتاج الكلية', labelEn: 'Production Cost', value: fmtSdgShort(totCost) },
        { labelAr: 'متوسط تكلفة الرغيفة', labelEn: 'Avg Loaf Cost', value: fmtSdgShort(totSellable > 0 ? totCost / totSellable : 0) },
      ],
      columns: [
        { key: 'khartoumDate', labelAr: 'التاريخ', labelEn: 'Date' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'batchNumber', labelAr: 'رقم الدفعة', labelEn: 'Batch #' },
        { key: 'producedLoaves', labelAr: 'المنتج', labelEn: 'Produced', align: 'end', format: 'integer' },
        { key: 'damagedLoaves', labelAr: 'التالف', labelEn: 'Damaged', align: 'end', format: 'integer' },
        { key: 'sellableLoaves', labelAr: 'الصالح', labelEn: 'Sellable', align: 'end', format: 'integer' },
        { key: 'materialCost', labelAr: 'تكلفة المواد', labelEn: 'Material Cost', align: 'end', format: 'sdg' },
        { key: 'unitLoafCost', labelAr: 'تكلفة الرغيفة', labelEn: 'Unit Cost', align: 'end', format: 'sdg' },
        { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
      ],
      rows,
      totalsRow: {
        khartoumDate: 'الإجمالي',
        branchName: `${rows.length} دفعة`,
        batchNumber: '—',
        producedLoaves: totProduced,
        damagedLoaves: totDamaged,
        sellableLoaves: totSellable,
        materialCost: totCost,
        unitLoafCost: totSellable > 0 ? round2(totCost / totSellable) : 0,
        status: '—',
      },
      reconciliationNoteAr: 'تُخصم المواد الخام وتُضاف الأرغفة الصالحة (sellable_loaves) لمخزون الخبز الجاهز ذرياً عند الترحيل.',
    };
  }

  // 10. Waste & Transfer Loss Report
  if (reportId === 'waste_report') {
    const rows: Array<{
      khartoumDate: string;
      branchName: string;
      wasteType: string;
      itemName: string;
      quantity: number;
      unit: string;
      costImpactSdg: number;
      notes: string;
    }> = [];

    // Baking damaged loaves (informational — cost already absorbed into sellable loaf unit cost)
    for (const b of dataset.productionBatches) {
      if (
        !scopedBranchIds.has(b.branch_id) ||
        b.status !== 'posted' ||
        b.damaged_loaves <= 0 ||
        !isWithinKhartoumRange(b.produced_at, options.range)
      ) {
        continue;
      }
      rows.push({
        khartoumDate: toKhartoumDateKey(b.produced_at),
        branchName: branchNameMap.get(b.branch_id) ?? b.branch_id,
        wasteType: 'تالف أثناء الخبز (ضمن تكلفة الإنتاج)',
        itemName: `عيش بلدي — دفعة ${b.batch_number}`,
        quantity: b.damaged_loaves,
        unit: 'loaf',
        costImpactSdg: 0, // Absorbed into unit_loaf_cost to avoid double counting in P&L
        notes: 'تكلفته محملة على تكلفة الرغيفة الصالحة (لا يُخصم مرتين)',
      });
    }

    // Stale bread waste (post-production)
    for (const m of dataset.productInventoryMovements) {
      if (
        !scopedBranchIds.has(m.branch_id) ||
        m.movement_type !== 'stale_waste_out' ||
        !isWithinKhartoumRange(m.created_at, options.range)
      ) {
        continue;
      }
      rows.push({
        khartoumDate: toKhartoumDateKey(m.created_at),
        branchName: branchNameMap.get(m.branch_id) ?? m.branch_id,
        wasteType: 'هالك خبز بائت بعد الإنتاج',
        itemName: 'عيش بلدي',
        quantity: m.quantity,
        unit: 'loaf',
        costImpactSdg: round2(m.quantity * m.unit_cost),
        notes: m.notes ?? 'خبز بائت / تالف بعد الإنتاج',
      });
    }

    // Raw material waste + Transfer loss
    for (const m of dataset.inventoryMovements) {
      if (
        !scopedBranchIds.has(m.branch_id) ||
        (m.movement_type !== 'waste_out' && m.movement_type !== 'transfer_loss') ||
        !isWithinKhartoumRange(m.created_at, options.range)
      ) {
        continue;
      }
      const mat = materialMap.get(m.raw_material_id);
      rows.push({
        khartoumDate: toKhartoumDateKey(m.created_at),
        branchName: branchNameMap.get(m.branch_id) ?? m.branch_id,
        wasteType: m.movement_type === 'transfer_loss' ? 'فاقد تحويل بين الفروع' : 'هالك مواد خام',
        itemName: mat?.name ?? m.raw_material_id,
        quantity: round3(m.quantity),
        unit: mat?.base_unit ?? 'kg',
        costImpactSdg: round2(m.quantity * m.unit_cost),
        notes: m.notes ?? '—',
      });
    }

    rows.sort((a, b) => b.khartoumDate.localeCompare(a.khartoumDate));
    const totalFinancialLoss = round2(rows.reduce((s, r) => s + r.costImpactSdg, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'إجمالي الأثر المالي للهالك والفاقد', labelEn: 'Financial Waste & Loss', value: fmtSdgShort(totalFinancialLoss), tone: totalFinancialLoss > 0 ? 'danger' : 'success' },
        { labelAr: 'حالات التلف المسجلة', labelEn: 'Waste Events', value: fmtInt(rows.length) },
      ],
      columns: [
        { key: 'khartoumDate', labelAr: 'التاريخ', labelEn: 'Date' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'wasteType', labelAr: 'التصنيف', labelEn: 'Category' },
        { key: 'itemName', labelAr: 'الصنف', labelEn: 'Item' },
        { key: 'quantity', labelAr: 'الكمية', labelEn: 'Qty', align: 'end', format: 'number' },
        { key: 'unit', labelAr: 'الوحدة', labelEn: 'Unit', align: 'center' },
        { key: 'costImpactSdg', labelAr: 'الأثر المالي (SDG)', labelEn: 'Loss (SDG)', align: 'end', format: 'sdg' },
        { key: 'notes', labelAr: 'الملاحظات', labelEn: 'Notes' },
      ],
      rows,
      totalsRow: {
        khartoumDate: 'الإجمالي',
        branchName: '—',
        wasteType: `${rows.length} بند`,
        itemName: '—',
        quantity: '—',
        unit: '—',
        costImpactSdg: totalFinancialLoss,
        notes: 'مطابق مع صافي الربح في P&L',
      },
      reconciliationNoteAr:
        'تالف الخبز أثناء الإنتاج محمّل على تكلفة الرغيفة الصالحة، بينما يُخصم الخبز البائت وهالك المواد وفاقد النقل في P&L.',
    };
  }

  // 11. Expenses Report (incl. Payroll with Zero Double-Counting)
  if (reportId === 'expenses_report') {
    const filtered = dataset.expenses
      .filter(
        (e) =>
          scopedBranchIds.has(e.branch_id) &&
          e.status === 'approved' &&
          isWithinKhartoumRange(e.expense_date, options.range),
      )
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date));

    const sourceLabels: Record<string, string> = {
      branch_cash: 'صندوق الفرع',
      bank: 'البنك',
      owner_direct: 'المالك مباشرة',
    };

    const rows = filtered.map((e) => {
      const cat = categoryMap.get(e.category_id);
      const isAutoPayroll = Boolean(e.employee_payment_id) || cat?.code === 'wages';
      return {
        khartoumDate: toKhartoumDateKey(e.expense_date),
        branchName: branchNameMap.get(e.branch_id) ?? e.branch_id,
        categoryName: cat?.name_ar ?? 'مصروفات',
        origin: isAutoPayroll ? 'رواتب/أجور (مرحّل آلياً)' : 'مصروف تشغيلي مباشر',
        paymentSource: sourceLabels[e.payment_source] ?? e.payment_source,
        amount: e.amount,
        description: e.description,
      };
    });

    const totExpenses = round2(rows.reduce((s, r) => s + r.amount, 0));
    const totWages = round2(
      rows.filter((r) => r.origin.includes('رواتب')).reduce((s, r) => s + r.amount, 0),
    );
    const totOther = round2(totExpenses - totWages);

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'إجمالي المصروفات التشغيلية', labelEn: 'Total Expenses', value: fmtSdgShort(totExpenses), tone: 'warning' },
        { labelAr: 'بند الأجور والرواتب', labelEn: 'Wages & Payroll', value: fmtSdgShort(totWages) },
        { labelAr: 'مصروفات تشغيلية أخرى', labelEn: 'Other OpEx', value: fmtSdgShort(totOther) },
        { labelAr: 'عدد القيود', labelEn: 'Entries', value: fmtInt(rows.length) },
      ],
      columns: [
        { key: 'khartoumDate', labelAr: 'التاريخ', labelEn: 'Date' },
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'categoryName', labelAr: 'التصنيف', labelEn: 'Category' },
        { key: 'origin', labelAr: 'المصدر المحاسبي', labelEn: 'Origin' },
        { key: 'paymentSource', labelAr: 'وسيلة الدفع', labelEn: 'Paid From' },
        { key: 'amount', labelAr: 'المبلغ (SDG)', labelEn: 'Amount', align: 'end', format: 'sdg' },
        { key: 'description', labelAr: 'البيان', labelEn: 'Description' },
      ],
      rows,
      totalsRow: {
        khartoumDate: 'الإجمالي',
        branchName: '—',
        categoryName: `${rows.length} مصروف`,
        origin: 'صفر ازدواجية للأجور',
        paymentSource: '—',
        amount: totExpenses,
        description: '—',
      },
      reconciliationNoteAr:
        'تُدرج الرواتب المدفوعة من employee_payments مرة واحدة فقط عبر القيد التلقائي في expenses (صفر ازدواجية).',
    };
  }

  // 12. P&L Report (Gross, Operating, Net — Branch-by-Branch & Consolidated)
  if (reportId === 'pnl_report') {
    const metrics = scopedBranches.map((b) => computeBranchMetrics(dataset, b, options.range));
    const rows = metrics.map((m) => ({
      branchName: `${m.branchName} (${m.branchCode})`,
      totalSalesSdg: m.totalSalesSdg,
      cogsSdg: m.cogsSdg,
      grossProfitSdg: m.grossProfitSdg,
      operatingExpensesSdg: m.operatingExpensesSdg,
      operatingProfitSdg: m.operatingProfitSdg,
      totalWasteAndLossSdg: m.totalWasteAndLossSdg,
      netProfitSdg: m.netProfitSdg,
      marginPct: m.netProfitMarginPct,
    }));

    const totSales = round2(rows.reduce((s, r) => s + r.totalSalesSdg, 0));
    const totCogs = round2(rows.reduce((s, r) => s + r.cogsSdg, 0));
    const totGross = round2(rows.reduce((s, r) => s + r.grossProfitSdg, 0));
    const totOpEx = round2(rows.reduce((s, r) => s + r.operatingExpensesSdg, 0));
    const totOpProfit = round2(rows.reduce((s, r) => s + r.operatingProfitSdg, 0));
    const totWaste = round2(rows.reduce((s, r) => s + r.totalWasteAndLossSdg, 0));
    const totNet = round2(rows.reduce((s, r) => s + r.netProfitSdg, 0));
    const totMargin = totSales > 0 ? round2((totNet / totSales) * 100) : 0;

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'المبيعات المؤكدة', labelEn: 'Confirmed Sales', value: fmtSdgShort(totSales) },
        { labelAr: 'الربح الإجمالي (Gross)', labelEn: 'Gross Profit', value: fmtSdgShort(totGross) },
        { labelAr: 'الربح التشغيلي (Operating)', labelEn: 'Operating Profit', value: fmtSdgShort(totOpProfit) },
        { labelAr: 'صافي الربح (Net Profit)', labelEn: 'Net Profit', value: fmtSdgShort(totNet), tone: totNet >= 0 ? 'success' : 'danger' },
      ],
      columns: [
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'totalSalesSdg', labelAr: 'المبيعات', labelEn: 'Sales', align: 'end', format: 'sdg' },
        { key: 'cogsSdg', labelAr: 'تكلفة المباع COGS', labelEn: 'COGS', align: 'end', format: 'sdg' },
        { key: 'grossProfitSdg', labelAr: 'الربح الإجمالي', labelEn: 'Gross Profit', align: 'end', format: 'sdg' },
        { key: 'operatingExpensesSdg', labelAr: 'المصروفات (بالأجور)', labelEn: 'OpEx (incl. Wages)', align: 'end', format: 'sdg' },
        { key: 'operatingProfitSdg', labelAr: 'الربح التشغيلي', labelEn: 'Op. Profit', align: 'end', format: 'sdg' },
        { key: 'totalWasteAndLossSdg', labelAr: 'الهالك وفاقد النقل', labelEn: 'Waste & Loss', align: 'end', format: 'sdg' },
        { key: 'netProfitSdg', labelAr: 'صافي الربح', labelEn: 'Net Profit', align: 'end', format: 'sdg' },
        { key: 'marginPct', labelAr: 'الهامش %', labelEn: 'Margin %', align: 'end', format: 'percent' },
      ],
      rows,
      totalsRow: {
        branchName: 'الإجمالي الموحد',
        totalSalesSdg: totSales,
        cogsSdg: totCogs,
        grossProfitSdg: totGross,
        operatingExpensesSdg: totOpEx,
        operatingProfitSdg: totOpProfit,
        totalWasteAndLossSdg: totWaste,
        netProfitSdg: totNet,
        marginPct: totMargin,
      },
      reconciliationNoteAr:
        'فصل محاسبي تام: Net Profit = (Sales - COGS) - Operating Expenses - (Stale Waste + Raw Waste + Transfer Loss).',
    };
  }

  // 13. Inter-Branch Transfers Report
  if (reportId === 'transfers_report') {
    const statusLabels: Record<string, string> = {
      draft: 'مسودة',
      approved: 'معتمد',
      in_transit: 'قيد النقل (In-Transit)',
      received: 'مستلم بالكامل',
      partially_received: 'استلام جزئي (يوجد فرق)',
      cancelled: 'ملغى',
    };

    const filtered = dataset.stockTransfers
      .filter(
        (t) =>
          (scopedBranchIds.has(t.source_branch_id) || scopedBranchIds.has(t.destination_branch_id)) &&
          isWithinKhartoumRange(t.dispatched_at ?? t.created_at, options.range),
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const rows = filtered.map((t) => {
      const items = dataset.stockTransferItems.filter((i) => i.transfer_id === t.id);
      const dispatchedVal = round2(
        items.reduce((s, i) => s + i.base_dispatched_qty * i.unit_cost, 0),
      );
      const receivedVal = round2(items.reduce((s, i) => s + i.base_received_qty * i.unit_cost, 0));
      const lossVal =
        t.status === 'partially_received'
          ? round2(
              items.reduce(
                (s, i) => s + Math.max(0, i.base_dispatched_qty - i.base_received_qty) * i.unit_cost,
                0,
              ),
            )
          : 0;
      return {
        transferNumber: t.transfer_number,
        khartoumDate: toKhartoumDateKey(t.dispatched_at ?? t.created_at),
        sourceBranch: branchNameMap.get(t.source_branch_id) ?? t.source_branch_id,
        destinationBranch: branchNameMap.get(t.destination_branch_id) ?? t.destination_branch_id,
        itemsCount: items.length,
        status: statusLabels[t.status] ?? t.status,
        dispatchedVal,
        receivedVal,
        lossVal,
      };
    });

    const totDisp = round2(rows.reduce((s, r) => s + r.dispatchedVal, 0));
    const totRec = round2(rows.reduce((s, r) => s + r.receivedVal, 0));
    const totLoss = round2(rows.reduce((s, r) => s + r.lossVal, 0));

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'عدد التحويلات', labelEn: 'Transfers', value: fmtInt(rows.length) },
        { labelAr: 'قيمة الشحنات المرسلة', labelEn: 'Dispatched Value', value: fmtSdgShort(totDisp) },
        { labelAr: 'قيمة الشحنات المستلمة', labelEn: 'Received Value', value: fmtSdgShort(totRec), tone: 'success' },
        { labelAr: 'قيمة فروق/فاقد النقل', labelEn: 'Discrepancy Value', value: fmtSdgShort(totLoss), tone: totLoss > 0 ? 'danger' : 'neutral' },
      ],
      columns: [
        { key: 'transferNumber', labelAr: 'رقم التحويل', labelEn: 'Transfer #' },
        { key: 'khartoumDate', labelAr: 'التاريخ', labelEn: 'Date' },
        { key: 'sourceBranch', labelAr: 'الفرع المصدر', labelEn: 'From Branch' },
        { key: 'destinationBranch', labelAr: 'الفرع المستلم', labelEn: 'To Branch' },
        { key: 'itemsCount', labelAr: 'الأصناف', labelEn: 'Items', align: 'end', format: 'integer' },
        { key: 'status', labelAr: 'الحالة', labelEn: 'Status' },
        { key: 'dispatchedVal', labelAr: 'قيمة المرسل', labelEn: 'Dispatched', align: 'end', format: 'sdg' },
        { key: 'receivedVal', labelAr: 'قيمة المستلم', labelEn: 'Received', align: 'end', format: 'sdg' },
        { key: 'lossVal', labelAr: 'فروق النقل', labelEn: 'Discrepancy', align: 'end', format: 'sdg' },
      ],
      rows,
      totalsRow: {
        transferNumber: 'الإجمالي',
        khartoumDate: '—',
        sourceBranch: '—',
        destinationBranch: '—',
        itemsCount: rows.reduce((s, r) => s + r.itemsCount, 0),
        status: '—',
        dispatchedVal: totDisp,
        receivedVal: totRec,
        lossVal: totLoss,
      },
      reconciliationNoteAr:
        'يُخصم المخزون من الفرع المصدر عند الإرسال (In-Transit) ولا يُضاف للمستلم إلا بعد الاستلام الفعلي.',
    };
  }

  // 14. Sync & Branch Connectivity Report
  if (reportId === 'sync_connectivity_report') {
    const connectivity = evaluateBranchConnectivity(
      scopedBranches,
      dataset.bakeries,
      dataset.devices,
      dataset.offlineThresholdMinutes,
      options.nowIso,
    );

    const rows = connectivity.map((c) => {
      const branchConflicts = dataset.syncConflicts.filter((cf) => cf.branch_id === c.branchId);
      const openCnt = branchConflicts.filter((cf) => cf.status === 'open').length;
      const resolvedCnt = branchConflicts.filter((cf) => cf.status !== 'open').length;
      return {
        branchName: `${c.branchName} (${c.branchCode})`,
        bakeryName: c.bakeryName,
        devicesCount: c.activeDevicesCount,
        connectivityState: c.isOffline ? 'منقطع عن الخادم' : 'متصل',
        minutesAgo: c.minutesSinceLastSeen ?? '—',
        lastSyncDate: c.lastSyncAt ? toKhartoumDateKey(c.lastSyncAt) : '—',
        openConflicts: openCnt,
        resolvedConflicts: resolvedCnt,
      };
    });

    const totalOpen = rows.reduce((s, r) => s + r.openConflicts, 0);
    const totalOffline = connectivity.filter((c) => c.isOffline).length;

    return {
      ...baseMeta,
      summaryMetrics: [
        { labelAr: 'الفروع المتصلة', labelEn: 'Online Branches', value: fmtInt(connectivity.length - totalOffline), tone: 'success' },
        { labelAr: 'الفروع المنقطعة', labelEn: 'Offline Branches', value: fmtInt(totalOffline), tone: totalOffline > 0 ? 'danger' : 'success' },
        { labelAr: 'تعارضات مفتوحة', labelEn: 'Open Conflicts', value: fmtInt(totalOpen), tone: totalOpen > 0 ? 'warning' : 'success' },
        { labelAr: 'عتبة الانقطاع', labelEn: 'Offline Threshold', value: `${dataset.offlineThresholdMinutes} د` },
      ],
      columns: [
        { key: 'branchName', labelAr: 'الفرع', labelEn: 'Branch' },
        { key: 'bakeryName', labelAr: 'المخبز', labelEn: 'Bakery' },
        { key: 'devicesCount', labelAr: 'الأجهزة النشطة', labelEn: 'Devices', align: 'end', format: 'integer' },
        { key: 'connectivityState', labelAr: 'حالة الاتصال', labelEn: 'Connectivity' },
        { key: 'minutesAgo', labelAr: 'منذ (دقيقة)', labelEn: 'Mins Ago', align: 'end' },
        { key: 'lastSyncDate', labelAr: 'آخر مزامنة', labelEn: 'Last Sync' },
        { key: 'openConflicts', labelAr: 'تعارضات مفتوحة', labelEn: 'Open Conflicts', align: 'end', format: 'integer' },
        { key: 'resolvedConflicts', labelAr: 'تعارضات محلولة', labelEn: 'Resolved', align: 'end', format: 'integer' },
      ],
      rows,
      totalsRow: {
        branchName: 'الإجمالي',
        bakeryName: `${rows.length} فرع`,
        devicesCount: rows.reduce((s, r) => s + r.devicesCount, 0),
        connectivityState: `${totalOffline} منقطع`,
        minutesAgo: '—',
        lastSyncDate: '—',
        openConflicts: totalOpen,
        resolvedConflicts: rows.reduce((s, r) => s + r.resolvedConflicts, 0),
      },
      reconciliationNoteAr:
        'يعتمد رصد انقطاع الفروع على مقارنة devices.last_seen_at مع branch_offline_threshold_minutes.',
    };
  }

  // 15. Audit Log Report
  const filteredAudit = dataset.auditLogs
    .filter(
      (a) =>
        (a.branch_id === null || scopedBranchIds.has(a.branch_id)) &&
        isWithinKhartoumRange(a.created_at, options.range),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const auditRows = filteredAudit.map((a) => ({
    khartoumDate: toKhartoumDateKey(a.created_at),
    branchName: a.branch_id ? (branchNameMap.get(a.branch_id) ?? a.branch_id) : 'المؤسسة (مركزي)',
    action: a.action,
    entityType: a.entity_type,
    entityId: a.entity_id ? a.entity_id.slice(-8) : '—',
    details: a.new_values ? JSON.stringify(a.new_values).slice(0, 90) : '—',
  }));

  return {
    ...baseMeta,
    summaryMetrics: [
      { labelAr: 'إجمالي أحداث التدقيق', labelEn: 'Audit Events', value: fmtInt(auditRows.length) },
      { labelAr: 'نطاق التدقيق', labelEn: 'Scope', value: scopeLabelAr },
    ],
    columns: [
      { key: 'khartoumDate', labelAr: 'التاريخ (الخرطوم)', labelEn: 'Date' },
      { key: 'branchName', labelAr: 'الفرع / النطاق', labelEn: 'Scope' },
      { key: 'action', labelAr: 'الحدث', labelEn: 'Action' },
      { key: 'entityType', labelAr: 'الكيان', labelEn: 'Entity' },
      { key: 'entityId', labelAr: 'المعرف', labelEn: 'ID' },
      { key: 'details', labelAr: 'التفاصيل', labelEn: 'Details' },
    ],
    rows: auditRows,
    totalsRow: null,
    reconciliationNoteAr:
      'سجل التدقيق محمي ضد التعديل والحذف (Immutable Append-Only) بقيود قاعدة البيانات.',
  };
}
