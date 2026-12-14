import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExecutiveDashboardSnapshot,
  computeBranchMetrics,
  computeTransferDiscrepancy,
  evaluateBranchConnectivity,
  generateSrsReport,
  REPORT_CATALOG,
  toKhartoumDateKey,
  type ConsolidatedOrgDataset,
  type ReportingDateRange,
} from './reportingEngine.ts';

function createFixtureDataset(): ConsolidatedOrgDataset {
  const orgId = 'org-1';
  const bakeryId = 'bk-1';
  const branchA = 'br-riyadh';
  const branchB = 'br-bahri';
  const matFlour = 'mat-flour';
  const prodBread = 'prod-bread';
  const catWages = 'cat-wages';
  const catElec = 'cat-elec';

  return {
    organizationName: 'مخابز النيل البلدية',
    offlineThresholdMinutes: 15,
    bakeries: [
      {
        id: bakeryId,
        organization_id: orgId,
        code: 'B1',
        name: 'مخبز النيل الرئيسي',
        address: 'الخرطوم',
        phone: null,
        email: null,
        status: 'active',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    branches: [
      {
        id: branchA,
        organization_id: orgId,
        bakery_id: bakeryId,
        code: 'B1F1',
        name: 'فرع الرياض',
        address: null,
        manager_name: null,
        phone: null,
        status: 'active',
        working_hours: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      {
        id: branchB,
        organization_id: orgId,
        bakery_id: bakeryId,
        code: 'B1F2',
        name: 'فرع بحري',
        address: null,
        manager_name: null,
        phone: null,
        status: 'active',
        working_hours: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    devices: [
      {
        id: 'dev-1',
        organization_id: orgId,
        branch_id: branchA,
        device_code: 'D01',
        device_fingerprint: 'fp1',
        device_name: 'جهاز الرياض',
        platform: 'desktop',
        registered_by: 'u1',
        last_seen_at: '2026-12-14T11:55:00Z', // 5 mins ago -> online
        last_sync_at: '2026-12-14T11:55:00Z',
        is_active: true,
        created_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 'dev-2',
        organization_id: orgId,
        branch_id: branchB,
        device_code: 'D02',
        device_fingerprint: 'fp2',
        device_name: 'جهاز بحري',
        platform: 'desktop',
        registered_by: 'u1',
        last_seen_at: '2026-12-14T11:10:00Z', // 50 mins ago -> offline (> 15m)
        last_sync_at: '2026-12-14T11:10:00Z',
        is_active: true,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    suppliers: [
      {
        id: 'sup-1',
        organization_id: orgId,
        code: 'SUP-01',
        name: 'مطاحن سيقا',
        phone: null,
        address: null,
        outstanding_balance: 180000,
        is_active: true,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    purchases: [
      {
        id: 'pur-1',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchA,
        supplier_id: 'sup-1',
        invoice_number: 'PUR-001',
        purchase_date: '2026-12-14T07:00:00Z',
        payment_method: 'partial',
        total_amount: 450000,
        initial_paid_amount: 270000,
        settled_later_amount: 0,
        remaining_amount: 180000,
        status: 'approved',
        attachment_paths: [],
        created_by: 'u1',
        approved_by: 'u1',
        approved_at: '2026-12-14T07:05:00Z',
        created_at: '2026-12-14T07:00:00Z',
      },
    ],
    purchaseItems: [],
    supplierPayments: [],
    rawMaterials: [
      {
        id: matFlour,
        organization_id: orgId,
        code: 'RM-FLOUR',
        name: 'دقيق قمح بلدي',
        category: 'flour',
        base_unit: 'kg',
        requires_actual_weight: true,
        reorder_level_default: 200,
        is_active: true,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    inventoryBalances: [
      {
        id: 'ib-1',
        organization_id: orgId,
        branch_id: branchA,
        raw_material_id: matFlour,
        opening_qty: 100,
        in_qty: 490,
        out_qty: 100,
        current_qty: 490,
        reorder_level: 200,
        avg_unit_cost: 900,
        updated_at: '2026-12-14T08:00:00Z',
      },
      {
        id: 'ib-2',
        organization_id: orgId,
        branch_id: branchB,
        raw_material_id: matFlour,
        opening_qty: 150,
        in_qty: 0,
        out_qty: 0,
        current_qty: 150,
        reorder_level: 200,
        avg_unit_cost: 920,
        updated_at: '2026-12-14T08:00:00Z',
      },
    ],
    inventoryMovements: [
      {
        id: 'im-loss',
        organization_id: orgId,
        branch_id: branchB,
        raw_material_id: matFlour,
        movement_type: 'transfer_loss',
        quantity: 2,
        input_qty: 2,
        input_unit: 'kg',
        actual_weight_kg: 2,
        unit_cost: 900,
        balance_before: 150,
        balance_after: 150,
        reference_type: 'stock_transfers',
        reference_id: 'trf-2',
        idempotency_key: 'trf-loss-1',
        created_by: 'u1',
        notes: 'فاقد جوال ممزق',
        created_at: '2026-12-14T10:00:00Z',
      },
    ],
    productInventoryBalances: [
      {
        id: 'pib-1',
        organization_id: orgId,
        branch_id: branchA,
        product_id: prodBread,
        opening_qty: 0,
        in_qty: 1000,
        out_qty: 400,
        current_qty: 600,
        is_negative_alert: false,
        avg_unit_cost: 100,
        updated_at: '2026-12-14T08:00:00Z',
      },
      {
        id: 'pib-2',
        organization_id: orgId,
        branch_id: branchB,
        product_id: prodBread,
        opening_qty: 0,
        in_qty: 800,
        out_qty: 300,
        current_qty: 500,
        is_negative_alert: false,
        avg_unit_cost: 110,
        updated_at: '2026-12-14T08:00:00Z',
      },
    ],
    productInventoryMovements: [
      {
        id: 'pm-a1',
        organization_id: orgId,
        branch_id: branchA,
        product_id: prodBread,
        movement_type: 'sale_out',
        quantity: 400,
        unit_cost: 100,
        balance_before: 1000,
        balance_after: 600,
        reference_type: 'sales',
        reference_id: 'sale-a1',
        idempotency_key: 'sale-out-a1',
        created_by: 'u1',
        notes: null,
        created_at: '2026-12-14T09:00:00Z',
      },
      {
        id: 'pm-a-waste',
        organization_id: orgId,
        branch_id: branchA,
        product_id: prodBread,
        movement_type: 'stale_waste_out',
        quantity: 10,
        unit_cost: 100,
        balance_before: 600,
        balance_after: 590,
        reference_type: 'product_adjustments',
        reference_id: 'pib-1',
        idempotency_key: 'waste-a1',
        created_by: 'u1',
        notes: 'خبز بائت',
        created_at: '2026-12-14T11:00:00Z',
      },
      {
        id: 'pm-b1',
        organization_id: orgId,
        branch_id: branchB,
        product_id: prodBread,
        movement_type: 'sale_out',
        quantity: 300,
        unit_cost: 110,
        balance_before: 800,
        balance_after: 500,
        reference_type: 'sales',
        reference_id: 'sale-b1',
        idempotency_key: 'sale-out-b1',
        created_by: 'u2',
        notes: null,
        created_at: '2026-12-14T09:30:00Z',
      },
    ],
    productionBatches: [
      {
        id: 'prd-a1',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchA,
        recipe_id: 'rec-1',
        batch_number: 'PRD-A1',
        produced_at: '2026-12-14T05:00:00Z',
        supervisor_id: 'u1',
        produced_loaves: 1020,
        damaged_loaves: 20,
        sellable_loaves: 1000,
        total_material_cost: 100000,
        unit_loaf_cost: 100,
        status: 'posted',
        posted_at: '2026-12-14T05:30:00Z',
        posted_by: 'u1',
        notes: null,
        created_at: '2026-12-14T05:00:00Z',
      },
    ],
    productionBatchItems: [],
    cashSessions: [],
    sales: [
      // Synced sale Branch A: 400 * 150 = 60,000
      {
        id: 'sale-a1',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchA,
        cash_session_id: 'sh-1',
        cashier_id: 'u1',
        created_by: 'u1',
        device_id: 'dev-1',
        sale_number: 'B1F1-D01-00001',
        total_quantity: 400,
        total_amount: 60000,
        cash_received_amount: 40000,
        bank_transfer_amount: 15000,
        amount_received: 55000,
        change_amount: 0,
        remaining_amount: 5000,
        payment_method: 'mixed',
        local_created_at: '2026-12-14T09:00:00Z',
        server_received_at: '2026-12-14T09:00:01Z',
        idempotency_key: 'k-a1',
        sync_status: 'synced',
        is_voided: false,
        void_reason: null,
      },
      // Pending (unsynced) sale Branch A — MUST BE EXCLUDED from central reports!
      {
        id: 'sale-a-pending',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchA,
        cash_session_id: 'sh-1',
        cashier_id: 'u1',
        created_by: 'u1',
        device_id: 'dev-1',
        sale_number: 'B1F1-D01-00002',
        total_quantity: 100,
        total_amount: 15000,
        cash_received_amount: 15000,
        bank_transfer_amount: 0,
        amount_received: 15000,
        change_amount: 0,
        remaining_amount: 0,
        payment_method: 'cash',
        local_created_at: '2026-12-14T09:10:00Z',
        server_received_at: null,
        idempotency_key: 'k-a2',
        sync_status: 'pending',
        is_voided: false,
        void_reason: null,
      },
      // Voided sale Branch B — MUST BE EXCLUDED!
      {
        id: 'sale-b-void',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchB,
        cash_session_id: 'sh-2',
        cashier_id: 'u2',
        created_by: 'u2',
        device_id: 'dev-2',
        sale_number: 'B1F2-D02-00001',
        total_quantity: 50,
        total_amount: 7500,
        cash_received_amount: 7500,
        bank_transfer_amount: 0,
        amount_received: 7500,
        change_amount: 0,
        remaining_amount: 0,
        payment_method: 'cash',
        local_created_at: '2026-12-14T09:15:00Z',
        server_received_at: '2026-12-14T09:15:02Z',
        idempotency_key: 'k-b0',
        sync_status: 'synced',
        is_voided: true,
        void_reason: 'إدخال خاطئ',
      },
      // Synced sale Branch B: 300 * 150 = 45,000
      {
        id: 'sale-b1',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchB,
        cash_session_id: 'sh-2',
        cashier_id: 'u2',
        created_by: 'u2',
        device_id: 'dev-2',
        sale_number: 'B1F2-D02-00002',
        total_quantity: 300,
        total_amount: 45000,
        cash_received_amount: 35000,
        bank_transfer_amount: 10000,
        amount_received: 45000,
        change_amount: 0,
        remaining_amount: 0,
        payment_method: 'mixed',
        local_created_at: '2026-12-14T09:30:00Z',
        server_received_at: '2026-12-14T09:30:02Z',
        idempotency_key: 'k-b1',
        sync_status: 'synced',
        is_voided: false,
        void_reason: null,
      },
    ],
    saleItems: [],
    customerCreditReceipts: [],
    cashTransactions: [],
    cashHandovers: [],
    expenseCategories: [
      { id: catWages, organization_id: orgId, code: 'wages', name_ar: 'الأجور والرواتب', is_system: true },
      { id: catElec, organization_id: orgId, code: 'electricity', name_ar: 'الكهرباء', is_system: true },
    ],
    expenses: [
      // Auto-posted wage expense (linked to employee_payments)
      {
        id: 'exp-wage-1',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchA,
        category_id: catWages,
        cash_session_id: null,
        employee_payment_id: 'ep-1',
        expense_date: '2026-12-14T10:00:00Z',
        amount: 8000,
        payment_source: 'branch_cash',
        description: 'أجر يومي خباز',
        attachment_path: null,
        status: 'approved',
        idempotency_key: 'emp-pay-1',
        created_by: 'u1',
        approved_by: 'u1',
        created_at: '2026-12-14T10:00:00Z',
      },
      // Electricity expense Branch B
      {
        id: 'exp-elec-1',
        organization_id: orgId,
        bakery_id: bakeryId,
        branch_id: branchB,
        category_id: catElec,
        cash_session_id: null,
        employee_payment_id: null,
        expense_date: '2026-12-14T10:30:00Z',
        amount: 4500,
        payment_source: 'bank',
        description: 'فاتورة كهرباء بحري',
        attachment_path: null,
        status: 'approved',
        idempotency_key: 'elec-1',
        created_by: 'u1',
        approved_by: 'u1',
        created_at: '2026-12-14T10:30:00Z',
      },
    ],
    employees: [],
    employeePayments: [
      // Linked via exp-wage-1.employee_payment_id — MUST NOT be double-counted on top of expenses!
      {
        id: 'ep-1',
        organization_id: orgId,
        branch_id: branchA,
        employee_id: 'emp-1',
        cash_session_id: null,
        payment_source: 'branch_cash',
        payment_type: 'salary',
        amount: 8000,
        paid_at: '2026-12-14T10:00:00Z',
        status: 'posted',
        idempotency_key: 'emp-pay-1',
        notes: null,
        created_by: 'u1',
        created_at: '2026-12-14T10:00:00Z',
      },
    ],
    stockTransfers: [
      {
        id: 'trf-1',
        organization_id: orgId,
        transfer_number: 'TRF-2026-001',
        source_branch_id: branchA,
        destination_branch_id: branchB,
        status: 'in_transit',
        requested_by: 'u1',
        approved_by: 'u1',
        dispatched_by: 'u1',
        received_by: null,
        dispatched_at: '2026-12-14T08:30:00Z',
        received_at: null,
        notes: 'تحويل 2 جوال دقيق',
        created_at: '2026-12-14T08:00:00Z',
        updated_at: '2026-12-14T08:30:00Z',
      },
    ],
    stockTransferItems: [
      {
        id: 'trfi-1',
        organization_id: orgId,
        transfer_id: 'trf-1',
        raw_material_id: matFlour,
        unit: 'sack',
        requested_qty: 2,
        dispatched_qty: 2,
        received_qty: 0,
        discrepancy_qty: 2,
        actual_weight_kg: 98,
        base_dispatched_qty: 98,
        base_received_qty: 0,
        unit_cost: 900,
        discrepancy_status: 'none',
        discrepancy_reason: null,
      },
    ],
    syncConflicts: [],
    auditLogs: [
      {
        id: 'aud-1',
        organization_id: orgId,
        branch_id: branchA,
        actor_user_id: 'u1',
        device_id: 'dev-1',
        action: 'TRANSFER_DISPATCHED',
        entity_type: 'stock_transfers',
        entity_id: 'trf-1',
        old_values: null,
        new_values: { qty: 98 },
        ip_address: null,
        created_at: '2026-12-14T08:30:00Z',
      },
    ],
  };
}

test('toKhartoumDateKey applies Africa/Khartoum (UTC+2) daily cutoff accurately', () => {
  // 21:59 UTC is 23:59 Khartoum (same day)
  assert.equal(toKhartoumDateKey('2026-12-14T21:59:59Z'), '2026-12-14');
  // 22:00 UTC is 00:00 next day in Khartoum!
  assert.equal(toKhartoumDateKey('2026-12-14T22:00:00Z'), '2026-12-15');
  assert.equal(toKhartoumDateKey('2026-12-14T22:30:00Z'), '2026-12-15');
});

test('Consolidated Executive & P&L totals equal exact sum of independent branch reports (zero wage double-counting & synced-only)', () => {
  const ds = createFixtureDataset();
  const range: ReportingDateRange = { fromDate: '2026-12-14', toDate: '2026-12-14' };

  const branchA = computeBranchMetrics(ds, ds.branches[0]!, range);
  const branchB = computeBranchMetrics(ds, ds.branches[1]!, range);
  const consolidated = buildExecutiveDashboardSnapshot(ds, {
    bakeryId: 'all',
    branchId: 'all',
    range,
    nowIso: '2026-12-14T12:00:00Z',
  });

  // Branch A: Sales 60,000 (pending 15,000 excluded), COGS 40,000, Gross 20,000, OpEx 8,000 (wages counted ONCE!), Stale waste 1,000 => Net 11,000
  assert.equal(branchA.totalSalesSdg, 60000);
  assert.equal(branchA.cogsSdg, 40000);
  assert.equal(branchA.grossProfitSdg, 20000);
  assert.equal(branchA.operatingExpensesSdg, 8000);
  assert.equal(branchA.wagesExpensesSdg, 8000);
  assert.equal(branchA.operatingProfitSdg, 12000);
  assert.equal(branchA.staleBreadWasteSdg, 1000);
  assert.equal(branchA.netProfitSdg, 11000);

  // Branch B: Sales 45,000 (voided 7,500 excluded), COGS 33,000, Gross 12,000, OpEx 4,500, Transfer loss 1,800 => Net 5,700
  assert.equal(branchB.totalSalesSdg, 45000);
  assert.equal(branchB.cogsSdg, 33000);
  assert.equal(branchB.grossProfitSdg, 12000);
  assert.equal(branchB.operatingExpensesSdg, 4500);
  assert.equal(branchB.transferLossSdg, 1800);
  assert.equal(branchB.netProfitSdg, 5700);

  // Exact Reconciliation Invariant: Consolidated === Branch A + Branch B
  assert.equal(consolidated.totalSyncedSalesSdg, branchA.totalSalesSdg + branchB.totalSalesSdg);
  assert.equal(consolidated.totalCogsSdg, branchA.cogsSdg + branchB.cogsSdg);
  assert.equal(consolidated.totalGrossProfitSdg, branchA.grossProfitSdg + branchB.grossProfitSdg);
  assert.equal(
    consolidated.totalOperatingExpensesSdg,
    branchA.operatingExpensesSdg + branchB.operatingExpensesSdg,
  );
  assert.equal(
    consolidated.totalWasteAndLossSdg,
    branchA.totalWasteAndLossSdg + branchB.totalWasteAndLossSdg,
  );
  assert.equal(consolidated.totalNetProfitSdg, branchA.netProfitSdg + branchB.netProfitSdg);
  assert.equal(consolidated.totalNetProfitSdg, 16700);

  // In-Transit valuation included in total inventory value (98 kg * 900 SDG = 88,200 SDG)
  assert.equal(consolidated.totalInTransitValueSdg, 88200);
  assert.equal(consolidated.inTransitTransfersCount, 1);
  assert.equal(
    consolidated.totalInventoryValueSdg,
    branchA.rawInventoryValueSdg +
      branchB.rawInventoryValueSdg +
      branchA.breadInventoryValueSdg +
      branchB.breadInventoryValueSdg +
      88200,
  );
});

test('evaluateBranchConnectivity flags branches offline past threshold', () => {
  const ds = createFixtureDataset();
  const statuses = evaluateBranchConnectivity(
    ds.branches,
    ds.bakeries,
    ds.devices,
    15,
    '2026-12-14T12:00:00Z',
  );
  assert.equal(statuses.length, 2);
  assert.equal(statuses[0]!.isOffline, false); // 5 mins <= 15
  assert.equal(statuses[1]!.isOffline, true); // 50 mins > 15
  assert.equal(statuses[1]!.minutesSinceLastSeen, 50);
});

test('computeTransferDiscrepancy calculates partial receipt loss and full receipt status', () => {
  const full = computeTransferDiscrepancy(98, 98, 900);
  assert.equal(full.hasDiscrepancy, false);
  assert.equal(full.discrepancyBaseQty, 0);
  assert.equal(full.lossValueSdg, 0);
  assert.equal(full.nextTransferStatus, 'received');

  const partial = computeTransferDiscrepancy(98, 95.5, 900);
  assert.equal(partial.hasDiscrepancy, true);
  assert.equal(partial.discrepancyBaseQty, 2.5);
  assert.equal(partial.lossValueSdg, 2250);
  assert.equal(partial.nextTransferStatus, 'partially_received');

  assert.throws(() => computeTransferDiscrepancy(98, 99, 900));
});

test('All 15 SRS reports generate cleanly and P&L report reconciles consolidated totals to branches', () => {
  const ds = createFixtureDataset();
  const range: ReportingDateRange = { fromDate: '2026-12-14', toDate: '2026-12-14' };

  assert.equal(REPORT_CATALOG.length, 15);
  for (const item of REPORT_CATALOG) {
    const rep = generateSrsReport(ds, item.id, {
      bakeryId: 'all',
      branchId: 'all',
      range,
      nowIso: '2026-12-14T12:00:00Z',
    });
    assert.equal(rep.reportId, item.id);
    assert.ok(rep.columns.length >= 4);
  }

  const pnlAll = generateSrsReport(ds, 'pnl_report', { bakeryId: 'all', branchId: 'all', range });
  const pnlA = generateSrsReport(ds, 'pnl_report', { bakeryId: 'all', branchId: 'br-riyadh', range });
  const pnlB = generateSrsReport(ds, 'pnl_report', { bakeryId: 'all', branchId: 'br-bahri', range });

  assert.equal(
    pnlAll.totalsRow?.netProfitSdg,
    Number(pnlA.totalsRow?.netProfitSdg) + Number(pnlB.totalsRow?.netProfitSdg),
  );
  assert.equal(
    pnlAll.totalsRow?.totalSalesSdg,
    Number(pnlA.totalsRow?.totalSalesSdg) + Number(pnlB.totalsRow?.totalSalesSdg),
  );
});
