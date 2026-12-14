import type { Database } from './database.types';

export type RawMaterialBaseUnit = 'kg' | 'g' | 'liter' | 'piece';
export type InputMaterialUnit = 'sack' | 'kg' | 'g' | 'liter' | 'ml' | 'piece';
export type RecipeMaterialUnit = 'kg' | 'g' | 'liter' | 'ml' | 'piece';
export type RawMaterialCategory =
  | 'flour'
  | 'oil'
  | 'yeast'
  | 'salt'
  | 'sugar'
  | 'fuel'
  | 'packaging'
  | 'other';

export type PurchasePaymentMethod = 'cash' | 'credit' | 'partial';
export type PurchaseStatus = 'draft' | 'approved' | 'cancelled';
export type PaymentSource = 'branch_cash' | 'bank' | 'owner_direct';
export type PosPaymentMethod = 'cash' | 'bank_transfer' | 'credit' | 'mixed';
export type HandoverType = 'safe_drop' | 'bank_deposit' | 'manager_collection';
export type SalaryType = 'daily' | 'weekly' | 'monthly' | 'per_shift';
export type EmployeePaymentType = 'salary' | 'advance' | 'bonus' | 'overtime';
export type ThermalPaperWidth = '58mm' | '80mm';

export type SupplierRow = Database['public']['Tables']['suppliers']['Row'];
export type PurchaseRow = Database['public']['Tables']['purchases']['Row'];
export type PurchaseItemRow = Database['public']['Tables']['purchase_items']['Row'];
export type SupplierPaymentRow = Database['public']['Tables']['supplier_payments']['Row'];
export type RawMaterialRow = Database['public']['Tables']['raw_materials']['Row'];
export type InventoryBalanceRow = Database['public']['Tables']['inventory_balances']['Row'];
export type InventoryMovementRow = Database['public']['Tables']['inventory_movements']['Row'];
export type ProductInventoryBalanceRow =
  Database['public']['Tables']['product_inventory_balances']['Row'];
export type ProductInventoryMovementRow =
  Database['public']['Tables']['product_inventory_movements']['Row'];
export type RecipeRow = Database['public']['Tables']['recipes']['Row'];
export type RecipeItemRow = Database['public']['Tables']['recipe_items']['Row'];
export type ProductionBatchRow = Database['public']['Tables']['production_batches']['Row'];
export type ProductionBatchItemRow = Database['public']['Tables']['production_batch_items']['Row'];
export type CashSessionRow = Database['public']['Tables']['cash_sessions']['Row'];
export type SaleRow = Database['public']['Tables']['sales']['Row'];
export type SaleItemRow = Database['public']['Tables']['sale_items']['Row'];
export type CustomerCreditReceiptRow =
  Database['public']['Tables']['customer_credit_receipts']['Row'];
export type CashTransactionRow = Database['public']['Tables']['cash_transactions']['Row'];
export type CashHandoverRow = Database['public']['Tables']['cash_handovers']['Row'];
export type ExpenseCategoryRow = Database['public']['Tables']['expense_categories']['Row'];
export type ExpenseRow = Database['public']['Tables']['expenses']['Row'];
export type EmployeeRow = Database['public']['Tables']['employees']['Row'];
export type EmployeePaymentRow = Database['public']['Tables']['employee_payments']['Row'];
export type ApprovalRow = Database['public']['Tables']['approvals']['Row'];

export interface PurchaseWithItems extends PurchaseRow {
  supplier_name?: string;
  items: PurchaseItemRow[];
}

export interface RecipeWithItems extends RecipeRow {
  items: RecipeItemRow[];
}

export interface ProductionBatchWithItems extends ProductionBatchRow {
  recipe_name?: string;
  items: ProductionBatchItemRow[];
}

export interface SaleWithItems extends SaleRow {
  items: SaleItemRow[];
  collected_credit_amount?: number;
}

export interface PosReceiptPayload {
  organizationName: string;
  bakeryName: string;
  branchName: string;
  branchCode: string;
  deviceCode: string;
  saleNumber: string;
  sessionNumber: string;
  cashierName: string;
  localCreatedAt: string;
  productNameAr: string;
  quantity: number;
  unitPriceSdg: number;
  totalAmountSdg: number;
  paymentMethod: PosPaymentMethod;
  cashReceivedSdg: number;
  bankTransferSdg: number;
  changeAmountSdg: number;
  remainingAmountSdg: number;
  syncStatus: string;
  paperWidth: ThermalPaperWidth;
  footerText: string;
}

export type TransferStatus =
  | 'draft'
  | 'approved'
  | 'in_transit'
  | 'received'
  | 'partially_received'
  | 'cancelled';

export type TransferDiscrepancyStatus =
  | 'none'
  | 'pending_approval'
  | 'resolved_loss'
  | 'resolved_returned';

export type StockTransferRow = Database['public']['Tables']['stock_transfers']['Row'];
export type StockTransferItemRow = Database['public']['Tables']['stock_transfer_items']['Row'];
export type AuditLogRow = Database['public']['Tables']['audit_logs']['Row'];

export interface StockTransferWithItems extends StockTransferRow {
  source_branch_name?: string;
  destination_branch_name?: string;
  items: StockTransferItemRow[];
}

export interface BranchConnectivityStatus {
  organizationId: string;
  bakeryId: string;
  bakeryName: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  branchStatus: string;
  activeDevicesCount: number;
  lastSeenAt: string | null;
  lastSyncAt: string | null;
  minutesSinceLastSeen: number | null;
  offlineThresholdMinutes: number;
  isOffline: boolean;
}

export interface BranchPnlSummary {
  totalSalesSdg: number;
  cashReceiptsSdg: number;
  bankTransferReceiptsSdg: number;
  creditSalesSdg: number;
  cogsSdg: number;
  grossProfitSdg: number;
  operatingExpensesSdg: number;
  wagesExpensesSdg: number;
  operatingProfitSdg: number;
  postProductionWasteSdg: number;
  netProfitSdg: number;
}

