import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeProductionBatchCost,
  computeWeightedAverageCost,
  convertToBaseUnit,
} from './erpMath.ts';
import {
  buildExecutiveDashboardSnapshot,
  generateSrsReport,
  type ConsolidatedOrgDataset,
} from './reportingEngine.ts';
import {
  computeBackoffDelayMs,
  findStuckSyncingOperations,
  processOfflineBatchDeterministically,
  sortAndChunkOutboxOperations,
  type DeterministicBatchState,
} from './syncEngine.ts';
import type { OutboxRecord } from '../types/offline';

test('PART 17 Full 20-Step Acceptance Scenario: 2 Bakeries, 4 Branches, 20 Sacks -> Production -> 3000 Loaves Offline -> Single Sync -> Consolidated Report & Isolation', () => {
  // Steps 1-5: Org + 2 Bakeries + 4 Branches
  const orgId = 'org-nile';
  const b1 = 'bakery-1';
  const b2 = 'bakery-2';
  const b1f1 = 'branch-1-1';
  const b1f2 = 'branch-1-2';
  const b2f1 = 'branch-2-1';
  const b2f2 = 'branch-2-2';
  const flourId = 'mat-flour';
  const breadId = 'prod-baladi';

  // Steps 6-7: Purchase 20 sacks of flour with explicit actual weight (1000 kg @ 200 SDG/kg = 200,000 SDG)
  const flourBaseKg = convertToBaseUnit(20, 'sack', 'kg', 1000);
  assert.equal(flourBaseKg, 1000);
  const balAfterPurchase = computeWeightedAverageCost(0, 0, flourBaseKg, 200_000);
  assert.equal(balAfterPurchase.newQty, 1000);
  assert.equal(balAfterPurchase.newAvgCost, 200);

  // Steps 8-9: Production batch produces 3,500 loaves (100 damaged -> 3,400 sellable), consuming 500 kg flour
  const batchCost = computeProductionBatchCost({
    producedLoaves: 3500,
    damagedLoaves: 100,
    items: [
      {
        raw_material_id: flourId,
        theoretical_qty: 525,
        actual_qty: 500,
        avg_unit_cost: balAfterPurchase.newAvgCost,
      },
    ],
  });
  assert.equal(batchCost.sellableLoaves, 3400);
  assert.equal(batchCost.totalMaterialCostSdg, 100_000);
  assert.equal(batchCost.unitLoafCostSdg, 29.4118);

  // Steps 10-15: Cashier opens shift -> offline outage -> sells 3,000 loaves @ 150 SDG = 450,000 SDG -> reconnects -> syncs ONCE + duplicate retry
  const opOpen: OutboxRecord = {
    operation_uuid: '01950000-0000-7000-8000-100000000001',
    device_id: 'dev-b1f1',
    organization_id: orgId,
    bakery_id: b1,
    branch_id: b1f1,
    user_id: 'cashier-1',
    operation_type: 'SHIFT_OPEN',
    entity_type: 'cash_session',
    entity_id: 'shift-b1f1-1',
    depends_on_uuid: null,
    local_seq: 1,
    local_timestamp: '2026-12-14T08:00:00.000Z',
    created_at: '2026-12-14T08:00:00.000Z',
    payload: { opening_float_sdg: 5000, opening_cash: 5000 },
    sync_status: 'Pending',
    retry_count: 0,
    last_error: null,
  };
  const opSale: OutboxRecord = {
    operation_uuid: '01950000-0000-7000-8000-100000000002',
    device_id: 'dev-b1f1',
    organization_id: orgId,
    bakery_id: b1,
    branch_id: b1f1,
    user_id: 'cashier-1',
    operation_type: 'SALE_CREATE',
    entity_type: 'sale',
    entity_id: 'sale-3000',
    depends_on_uuid: opOpen.operation_uuid,
    local_seq: 2,
    local_timestamp: '2026-12-14T09:15:00.000Z',
    created_at: '2026-12-14T09:15:00.000Z',
    payload: {
      cash_session_id: 'shift-b1f1-1',
      product_id: breadId,
      quantity_loaves: 3000,
      unit_price_sdg: 150,
      total_amount_sdg: 450_000,
      payment_method: 'cash',
      cash_received_amount: 450_000,
      bank_transfer_amount: 0,
      change_amount: 0,
      remaining_amount: 0,
    },
    sync_status: 'Pending',
    retry_count: 0,
    last_error: null,
  };
  const opClose: OutboxRecord = {
    operation_uuid: '01950000-0000-7000-8000-100000000003',
    device_id: 'dev-b1f1',
    organization_id: orgId,
    bakery_id: b1,
    branch_id: b1f1,
    user_id: 'cashier-1',
    operation_type: 'SHIFT_CLOSE',
    entity_type: 'cash_session',
    entity_id: 'shift-b1f1-1',
    depends_on_uuid: opSale.operation_uuid,
    local_seq: 3,
    local_timestamp: '2026-12-14T11:30:00.000Z',
    created_at: '2026-12-14T11:30:00.000Z',
    payload: { cash_session_id: 'shift-b1f1-1', actual_cash_counted_sdg: 455_000 },
    sync_status: 'Pending',
    retry_count: 0,
    last_error: null,
  };

  // Verify outage retry / stuck recovery behavior
  const stuckRecovered = findStuckSyncingOperations(
    [{ ...opSale, sync_status: 'Syncing', syncing_started_at: '2026-12-14T10:00:00.000Z' }],
    Date.parse('2026-12-14T10:02:00.000Z'),
  );
  assert.equal(stuckRecovered.length, 1);
  assert.equal(computeBackoffDelayMs(1), 5000);
  assert.equal(computeBackoffDelayMs(2), 15_000);

  const chunks = sortAndChunkOutboxOperations([opClose, opSale, opOpen], Date.now(), 50);
  assert.equal(chunks.length, 1);
  assert.deepEqual(
    chunks[0]!.map((o) => o.operation_type),
    ['SHIFT_OPEN', 'SALE_CREATE', 'SHIFT_CLOSE'],
  );

  const serverState: DeterministicBatchState = {
    server_now_iso: '2026-12-14T12:00:00.000Z',
    device_last_sync_at: '2026-12-14T07:50:00.000Z',
    price_offline_grace_hours: 24,
    device_clock_skew_max_minutes: 15,
    price_history: [
      {
        product_id: breadId,
        branch_id: null,
        bakery_id: b1,
        unit_price_sdg: 150,
        effective_from: '2026-12-01T00:00:00.000Z',
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ],
    synced_operation_uuids: new Set(),
    shifts: new Map(),
    sales_count: 0,
    stock_loaves_by_branch: new Map([[b1f1, 3400]]),
    conflicts: [],
  };

  const firstSync = processOfflineBatchDeterministically(serverState, chunks[0]!);
  assert.deepEqual(
    firstSync.map((r) => r.status),
    ['synced', 'synced', 'synced'],
  );
  assert.equal(serverState.stock_loaves_by_branch.get(b1f1), 400);
  const syncedShift = serverState.shifts.get('shift-b1f1-1');
  assert.ok(syncedShift);
  assert.equal(syncedShift.status, 'pending_approval');
  assert.equal(syncedShift.opening_float_sdg + syncedShift.cash_sales_sdg, 455_000);
  assert.equal(syncedShift.actual_cash_counted_sdg, 455_000);

  // Duplicate retry must be idempotent without re-deducting inventory or duplicating sale
  const duplicateSync = processOfflineBatchDeterministically(serverState, chunks[0]!);
  assert.deepEqual(
    duplicateSync.map((r) => r.status),
    ['already_synced', 'already_synced', 'already_synced'],
  );
  assert.equal(serverState.sales_count, 1);
  assert.equal(serverState.stock_loaves_by_branch.get(b1f1), 400);

  // Steps 16-20: Consolidated Dashboard & Branch Independence across all 4 branches
  const dataset: ConsolidatedOrgDataset = {
    organizationName: 'مؤسسة النيل للمخابز',
    offlineThresholdMinutes: 15,
    bakeries: [
      { id: b1, organization_id: orgId, code: 'B1', name: 'مخبز الخرطوم', address: null, phone: null, email: null, status: 'active', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
      { id: b2, organization_id: orgId, code: 'B2', name: 'مخبز بحري', address: null, phone: null, email: null, status: 'active', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
    ],
    branches: [
      { id: b1f1, organization_id: orgId, bakery_id: b1, code: 'B1F1', name: 'فرع 1-1', address: null, manager_name: null, phone: null, status: 'active', working_hours: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
      { id: b1f2, organization_id: orgId, bakery_id: b1, code: 'B1F2', name: 'فرع 1-2', address: null, manager_name: null, phone: null, status: 'active', working_hours: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
      { id: b2f1, organization_id: orgId, bakery_id: b2, code: 'B2F1', name: 'فرع 2-1', address: null, manager_name: null, phone: null, status: 'active', working_hours: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
      { id: b2f2, organization_id: orgId, bakery_id: b2, code: 'B2F2', name: 'فرع 2-2', address: null, manager_name: null, phone: null, status: 'active', working_hours: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
    ],
    devices: [
      { id: 'dev-b1f1', organization_id: orgId, branch_id: b1f1, device_code: 'POS-1', device_fingerprint: 'fp-1', device_name: 'POS B1F1', platform: 'desktop', registered_by: 'owner', last_seen_at: '2026-12-14T11:55:00Z', last_sync_at: '2026-12-14T11:55:00Z', is_active: true, created_at: '2026-12-01T00:00:00Z' },
      { id: 'dev-b1f2', organization_id: orgId, branch_id: b1f2, device_code: 'POS-2', device_fingerprint: 'fp-2', device_name: 'POS B1F2', platform: 'desktop', registered_by: 'owner', last_seen_at: '2026-12-14T11:56:00Z', last_sync_at: '2026-12-14T11:56:00Z', is_active: true, created_at: '2026-12-01T00:00:00Z' },
      { id: 'dev-b2f1', organization_id: orgId, branch_id: b2f1, device_code: 'POS-3', device_fingerprint: 'fp-3', device_name: 'POS B2F1', platform: 'desktop', registered_by: 'owner', last_seen_at: '2026-12-14T11:57:00Z', last_sync_at: '2026-12-14T11:57:00Z', is_active: true, created_at: '2026-12-01T00:00:00Z' },
      { id: 'dev-b2f2', organization_id: orgId, branch_id: b2f2, device_code: 'POS-4', device_fingerprint: 'fp-4', device_name: 'POS B2F2', platform: 'desktop', registered_by: 'owner', last_seen_at: '2026-12-14T10:00:00Z', last_sync_at: '2026-12-14T10:00:00Z', is_active: true, created_at: '2026-12-01T00:00:00Z' },
    ],
    suppliers: [{ id: 'sup-1', organization_id: orgId, code: 'SUP-1', name: 'مطاحن النيل', phone: null, address: null, notes: null, outstanding_balance: 200_000, is_active: true, created_at: '2026-12-01T00:00:00Z' }],
    purchases: [],
    purchaseItems: [],
    supplierPayments: [],
    rawMaterials: [{ id: flourId, organization_id: orgId, code: 'FLR', name: 'دقيق', category: 'flour', base_unit: 'kg', requires_actual_weight: true, alert_threshold: 100, is_active: true, created_at: '2026-12-01T00:00:00Z' }],
    inventoryBalances: [
      { id: 'ib-1', organization_id: orgId, branch_id: b1f1, raw_material_id: flourId, opening_qty: 0, in_qty: 1000, out_qty: 500, current_qty: 500, avg_unit_cost: 200, updated_at: '2026-12-14T11:55:00Z' },
    ],
    inventoryMovements: [],
    productInventoryBalances: [
      { id: 'pb-1', organization_id: orgId, branch_id: b1f1, product_id: breadId, opening_qty: 0, in_qty: 3400, out_qty: 3000, current_qty: 400, avg_unit_cost: 29.4118, updated_at: '2026-12-14T11:55:00Z' },
    ],
    productInventoryMovements: [],
    productionBatches: [
      { id: 'bat-1', organization_id: orgId, bakery_id: b1, branch_id: b1f1, recipe_id: 'rec-1', batch_number: 'BAT-01', produced_at: '2026-12-14T07:00:00Z', supervisor_id: 'mgr-1', produced_loaves: 3500, damaged_loaves: 100, sellable_loaves: 3400, total_material_cost: 100_000, unit_loaf_cost: 29.4118, status: 'posted', posted_at: '2026-12-14T07:00:00Z', posted_by: 'mgr-1', notes: null, created_at: '2026-12-14T07:00:00Z' },
    ],
    productionBatchItems: [
      { id: 'bi-1', organization_id: orgId, production_batch_id: 'bat-1', raw_material_id: flourId, theoretical_qty: 525, actual_qty: 500, variance_qty: -25, unit_cost: 200, total_cost: 100_000 },
    ],
    cashSessions: [],
    sales: [
      { id: 'sale-3000', organization_id: orgId, bakery_id: b1, branch_id: b1f1, cash_session_id: 'shift-b1f1-1', cashier_id: 'cashier-1', created_by: 'cashier-1', device_id: 'dev-b1f1', sale_number: 'POS-3000', total_quantity: 3000, total_amount: 450_000, cash_received_amount: 450_000, bank_transfer_amount: 0, amount_received: 450_000, change_amount: 0, remaining_amount: 0, payment_method: 'cash', local_created_at: '2026-12-14T09:15:00Z', server_received_at: '2026-12-14T11:40:00Z', idempotency_key: opSale.operation_uuid, sync_status: 'synced', is_voided: false, void_reason: null },
    ],
    saleItems: [
      { id: 'si-1', organization_id: orgId, sale_id: 'sale-3000', product_id: breadId, product_price_id: 'pr-1', quantity: 3000, unit_price: 150, line_total: 450_000 },
    ],
    customerCreditReceipts: [],
    cashTransactions: [],
    cashHandovers: [],
    expenseCategories: [],
    expenses: [],
    employees: [],
    employeePayments: [],
    stockTransfers: [],
    stockTransferItems: [],
    syncConflicts: [],
    auditLogs: [],
  };

  const snap = buildExecutiveDashboardSnapshot(dataset, {
    bakeryId: 'all',
    branchId: 'all',
    range: { fromDate: '2026-12-14', toDate: '2026-12-14' },
    nowIso: '2026-12-14T12:00:00Z',
  });

  assert.equal(snap.totalBakeries, 2);
  assert.equal(snap.activeBranchesCount, 4);
  assert.equal(snap.branchMetrics.length, 4);
  assert.equal(snap.totalSyncedSalesSdg, 450_000);
  assert.equal(snap.totalProducedLoaves, 3500);
  assert.equal(snap.totalSupplierPayablesSdg, 200_000);
  assert.equal(snap.offlineBranchesCount, 1);

  const b1f1Metrics = snap.branchMetrics.find((m) => m.branchId === b1f1)!;
  const b1f2Metrics = snap.branchMetrics.find((m) => m.branchId === b1f2)!;
  assert.equal(b1f1Metrics.totalSalesSdg, 450_000);
  assert.equal(b1f1Metrics.loavesSold, 3000);
  assert.equal(b1f1Metrics.flourConsumedKg, 500);
  assert.equal(b1f2Metrics.totalSalesSdg, 0);
  assert.equal(b1f2Metrics.loavesSold, 0);

  const pnlReport = generateSrsReport(dataset, 'pnl_report', {
    bakeryId: 'all',
    branchId: 'all',
    range: { fromDate: '2026-12-14', toDate: '2026-12-14' },
  });
  assert.equal(pnlReport.rows.length, 4);
  assert.equal(Number(pnlReport.totalsRow?.totalSalesSdg ?? 0), 450_000);
});
