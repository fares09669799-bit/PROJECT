import { computePosPaymentBreakdown, round2 } from '../../domain/erpMath';
import type {
  CashSessionRow,
  HandoverType,
  PosPaymentMethod,
  SaleWithItems,
} from '../../types/erp';
import { generateUuidV7 } from '../../utils/uuid';
import { outboxService, type LocalCashEventRecord } from './outbox';

const LAST_SHIFT_OP_KEY = 'bakemanager_last_shift_op_uuid';

function getLastShiftOpUuid(branchId: string): string | null {
  try {
    return window.sessionStorage.getItem(`${LAST_SHIFT_OP_KEY}:${branchId}`);
  } catch {
    return null;
  }
}

function setLastShiftOpUuid(branchId: string, opUuid: string): void {
  try {
    window.sessionStorage.setItem(`${LAST_SHIFT_OP_KEY}:${branchId}`, opUuid);
  } catch {
    // ignore
  }
}

function generateOfflineDocNumber(prefix: string, branchCode: string, deviceCode?: string): string {
  const iso = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(2, 14);
  const rand = generateUuidV7().replace(/-/g, '').slice(-4).toUpperCase();
  return deviceCode
    ? `${prefix}-${branchCode}-${deviceCode}-${iso}-${rand}`
    : `${prefix}-${branchCode}-${iso}-${rand}`;
}

export async function openShiftOffline(input: {
  organizationId: string;
  bakeryId: string;
  branchId: string;
  branchCode: string;
  userId: string;
  deviceId: string;
  openingCash: number;
}): Promise<CashSessionRow> {
  const nowIso = new Date().toISOString();
  const shiftId = generateUuidV7();
  const opUuid = generateUuidV7();
  const sessionNumber = generateOfflineDocNumber('SH-OFF', input.branchCode);
  const dependsOn = getLastShiftOpUuid(input.branchId);

  const localSession: CashSessionRow = {
    id: shiftId,
    organization_id: input.organizationId,
    bakery_id: input.bakeryId,
    branch_id: input.branchId,
    cashier_id: input.userId,
    device_id: input.deviceId,
    session_number: sessionNumber,
    opened_at: nowIso,
    closed_at: null,
    opening_cash: round2(input.openingCash),
    client_expected_cash: round2(input.openingCash),
    expected_cash: round2(input.openingCash),
    actual_cash: null,
    variance_amount: null,
    variance_reason: null,
    status: 'open',
    manager_approved_by: null,
    manager_approved_at: null,
    idempotency_key: opUuid,
    sync_status: 'pending',
    created_at: nowIso,
  };

  await outboxService.saveLocalSession(localSession);
  await outboxService.enqueue({
    operation_uuid: opUuid,
    device_id: input.deviceId,
    organization_id: input.organizationId,
    bakery_id: input.bakeryId,
    branch_id: input.branchId,
    user_id: input.userId,
    operation_type: 'SHIFT_OPEN',
    entity_type: 'cash_session',
    entity_id: shiftId,
    depends_on_uuid: dependsOn,
    local_timestamp: nowIso,
    payload: {
      cash_session_id: shiftId,
      session_number: sessionNumber,
      opening_float_sdg: round2(input.openingCash),
      opening_cash: round2(input.openingCash),
    },
  });

  setLastShiftOpUuid(input.branchId, opUuid);
  return localSession;
}

export async function createSaleOffline(input: {
  organizationId: string;
  bakeryId: string;
  branchId: string;
  branchCode: string;
  userId: string;
  deviceId: string;
  deviceCode: string;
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
}): Promise<SaleWithItems> {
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

  const nowIso = new Date().toISOString();
  const saleId = generateUuidV7();
  const opUuid = generateUuidV7();
  const saleNumber = generateOfflineDocNumber('POS-OFF', input.branchCode, input.deviceCode || 'DEV');
  const dependsOn = getLastShiftOpUuid(input.branchId);

  const saleItem = {
    id: generateUuidV7(),
    organization_id: input.organizationId,
    sale_id: saleId,
    product_id: input.productId,
    product_price_id: input.productPriceId,
    quantity: input.quantity,
    unit_price: input.unitPrice,
    line_total: calc.totalAmountSdg,
  };

  const localSale: SaleWithItems = {
    id: saleId,
    organization_id: input.organizationId,
    bakery_id: input.bakeryId,
    branch_id: input.branchId,
    cash_session_id: input.cashSessionId,
    cashier_id: input.userId,
    created_by: input.userId,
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
    local_created_at: nowIso,
    server_received_at: nowIso,
    idempotency_key: opUuid,
    sync_status: 'pending',
    is_voided: false,
    void_reason: null,
    items: [saleItem],
    collected_credit_amount: 0,
  };

  await outboxService.saveLocalSale(localSale);
  await outboxService.enqueue({
    operation_uuid: opUuid,
    device_id: input.deviceId,
    organization_id: input.organizationId,
    bakery_id: input.bakeryId,
    branch_id: input.branchId,
    user_id: input.userId,
    operation_type: 'SALE_CREATE',
    entity_type: 'sale',
    entity_id: saleId,
    depends_on_uuid: dependsOn,
    local_timestamp: nowIso,
    payload: {
      sale_id: saleId,
      sale_number: saleNumber,
      cash_session_id: input.cashSessionId,
      product_id: input.productId,
      product_price_id: input.productPriceId,
      quantity: input.quantity,
      quantity_loaves: input.quantity,
      unit_price: input.unitPrice,
      unit_price_sdg: input.unitPrice,
      total_amount: calc.totalAmountSdg,
      total_amount_sdg: calc.totalAmountSdg,
      payment_method: input.paymentMethod,
      cash_received_amount: calc.cashReceivedSdg,
      bank_transfer_amount: calc.bankTransferSdg,
      change_amount: calc.changeAmountSdg,
      remaining_amount: calc.remainingAmountSdg,
    },
  });

  return localSale;
}

export async function recordHandoverOffline(input: {
  organizationId: string;
  bakeryId: string;
  branchId: string;
  userId: string;
  deviceId: string;
  cashSessionId: string;
  amount: number;
  handoverType: HandoverType;
  notes?: string;
}): Promise<LocalCashEventRecord> {
  const amt = round2(input.amount);
  if (amt <= 0) throw new Error('مبلغ التسليم يجب أن يكون أكبر من صفر.');

  const nowIso = new Date().toISOString();
  const eventId = generateUuidV7();
  const opUuid = generateUuidV7();
  const dependsOn = getLastShiftOpUuid(input.branchId);

  const event: LocalCashEventRecord = {
    id: eventId,
    branch_id: input.branchId,
    cash_session_id: input.cashSessionId,
    event_type: 'CASH_HANDOVER',
    amount: amt,
    handover_type: input.handoverType,
    notes: input.notes?.trim() || null,
    local_created_at: nowIso,
    sync_status: 'local_pending',
  };

  await outboxService.saveLocalCashEvent(event);
  await outboxService.enqueue({
    operation_uuid: opUuid,
    device_id: input.deviceId,
    organization_id: input.organizationId,
    bakery_id: input.bakeryId,
    branch_id: input.branchId,
    user_id: input.userId,
    operation_type: 'CASH_HANDOVER',
    entity_type: 'cash_handover',
    entity_id: eventId,
    depends_on_uuid: dependsOn,
    local_timestamp: nowIso,
    payload: {
      cash_session_id: input.cashSessionId,
      amount: amt,
      amount_sdg: amt,
      handover_type: input.handoverType,
      recipient_name: input.handoverType,
      notes: input.notes?.trim() || null,
    },
  });

  return event;
}

export async function recordCreditReceiptOffline(input: {
  organizationId: string;
  bakeryId: string;
  branchId: string;
  userId: string;
  deviceId: string;
  saleId: string;
  cashSessionId: string | null;
  paymentMethod: 'cash' | 'bank_transfer';
  amount: number;
}): Promise<LocalCashEventRecord> {
  const amt = round2(input.amount);
  if (amt <= 0) throw new Error('مبلغ التحصيل يجب أن يكون أكبر من صفر.');

  const nowIso = new Date().toISOString();
  const eventId = generateUuidV7();
  const opUuid = generateUuidV7();
  const dependsOn = getLastShiftOpUuid(input.branchId);

  const event: LocalCashEventRecord = {
    id: eventId,
    branch_id: input.branchId,
    cash_session_id: input.cashSessionId ?? '',
    event_type: 'CREDIT_RECEIPT',
    amount: amt,
    payment_method: input.paymentMethod,
    sale_id: input.saleId,
    notes: null,
    local_created_at: nowIso,
    sync_status: 'local_pending',
  };

  await outboxService.saveLocalCashEvent(event);
  await outboxService.enqueue({
    operation_uuid: opUuid,
    device_id: input.deviceId,
    organization_id: input.organizationId,
    bakery_id: input.bakeryId,
    branch_id: input.branchId,
    user_id: input.userId,
    operation_type: 'CREDIT_RECEIPT',
    entity_type: 'credit_receipt',
    entity_id: eventId,
    depends_on_uuid: dependsOn,
    local_timestamp: nowIso,
    payload: {
      sale_id: input.saleId,
      cash_session_id: input.cashSessionId,
      payment_method: input.paymentMethod,
      amount: amt,
      amount_sdg: amt,
    },
  });

  return event;
}

/**
 * Closes a shift locally during an outage and marks it `pending_approval`
 * so Offline Shift Chaining allows immediately opening Shift #2 while offline.
 */
export async function closeShiftOffline(input: {
  session: CashSessionRow;
  organizationId: string;
  bakeryId: string;
  branchId: string;
  userId: string;
  deviceId: string;
  actualCash: number;
  expectedCash: number;
  reason?: string;
}): Promise<CashSessionRow> {
  const nowIso = new Date().toISOString();
  const opUuid = generateUuidV7();
  const dependsOn = getLastShiftOpUuid(input.branchId);
  const actual = round2(input.actualCash);
  const variance = round2(actual - input.expectedCash);

  const closedLocal: CashSessionRow = {
    ...input.session,
    closed_at: nowIso,
    client_expected_cash: round2(input.expectedCash),
    expected_cash: round2(input.expectedCash),
    actual_cash: actual,
    variance_amount: variance,
    variance_reason: input.reason?.trim() || null,
    status: 'pending_approval',
    sync_status: 'pending',
  };

  await outboxService.saveLocalSession(closedLocal);
  await outboxService.enqueue({
    operation_uuid: opUuid,
    device_id: input.deviceId,
    organization_id: input.organizationId,
    bakery_id: input.bakeryId,
    branch_id: input.branchId,
    user_id: input.userId,
    operation_type: 'SHIFT_CLOSE',
    entity_type: 'cash_session',
    entity_id: input.session.id,
    depends_on_uuid: dependsOn,
    local_timestamp: nowIso,
    payload: {
      cash_session_id: input.session.id,
      client_expected_cash: round2(input.expectedCash),
      actual_cash_counted_sdg: actual,
      actual_cash: actual,
      variance_reason: input.reason?.trim() || null,
      variance_notes: input.reason?.trim() || null,
    },
  });

  setLastShiftOpUuid(input.branchId, opUuid);
  return closedLocal;
}

export function mergeSessionsWithLocal(
  serverSessions: readonly CashSessionRow[],
  localSessions: readonly CashSessionRow[],
): CashSessionRow[] {
  const byId = new Map<string, CashSessionRow>();
  for (const s of serverSessions) {
    byId.set(s.id, s);
  }
  for (const local of localSessions) {
    const existing = byId.get(local.id);
    // Keep pending local updates (e.g. offline SHIFT_CLOSE -> pending_approval)
    if (!existing || local.sync_status === 'pending') {
      byId.set(local.id, local);
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.opened_at.localeCompare(a.opened_at));
}

export function mergeSalesWithLocal(
  serverSales: readonly SaleWithItems[],
  localSales: readonly SaleWithItems[],
): SaleWithItems[] {
  const byId = new Map<string, SaleWithItems>();
  for (const s of serverSales) {
    byId.set(s.id, s);
  }
  for (const local of localSales) {
    if (!byId.has(local.id)) {
      byId.set(local.id, local);
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    b.local_created_at.localeCompare(a.local_created_at),
  );
}
