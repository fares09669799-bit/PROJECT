import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBranchPnlSummary,
  computeCashShiftVariance,
  computeExpectedCashFromLedger,
  computePosPaymentBreakdown,
  computeProductionBatchCost,
  computeWeightedAverageCost,
  convertToBaseUnit,
  scaleRecipeBomToLoaves,
} from './erpMath.ts';

test('convertToBaseUnit requires actual_weight_kg for sacks and converts accurately', () => {
  assert.equal(convertToBaseUnit(20, 'sack', 'kg', 980), 980);
  assert.equal(convertToBaseUnit(1, 'sack', 'g', 48.5), 48500);
  assert.throws(() => convertToBaseUnit(20, 'sack', 'kg', null), RangeError);
  assert.throws(() => convertToBaseUnit(20, 'sack', 'kg', 0), RangeError);
  assert.throws(() => convertToBaseUnit(5, 'sack', 'liter', 240), RangeError);
});

test('convertToBaseUnit handles metric unit conversions deterministically', () => {
  assert.equal(convertToBaseUnit(500, 'g', 'kg'), 0.5);
  assert.equal(convertToBaseUnit(1.25, 'kg', 'g'), 1250);
  assert.equal(convertToBaseUnit(750, 'ml', 'liter'), 0.75);
  assert.equal(convertToBaseUnit(12, 'piece', 'piece'), 12);
});

test('computeWeightedAverageCost updates balance and avg_unit_cost with 4-decimal precision', () => {
  // Existing 100 kg @ 1200 SDG/kg + New 200 kg for 270,000 SDG (1350 SDG/kg)
  const res = computeWeightedAverageCost(100, 1200, 200, 270000);
  assert.equal(res.newQty, 300);
  assert.equal(res.newAvgCost, 1300);

  // Non-terminating decimal rounds to 4 decimals cleanly
  const res2 = computeWeightedAverageCost(10, 100, 20, 2500);
  assert.equal(res2.newQty, 30);
  assert.equal(res2.newAvgCost, 116.6667);
});

test('scaleRecipeBomToLoaves & computeProductionBatchCost compute variance and loaf COGS', () => {
  const scaled = scaleRecipeBomToLoaves(500, 1000, [
    { raw_material_id: 'flour', theoretical_qty: 50, unit: 'kg', base_unit: 'kg' },
    { raw_material_id: 'yeast', theoretical_qty: 500, unit: 'g', base_unit: 'kg' },
    { raw_material_id: 'oil', theoretical_qty: 2000, unit: 'ml', base_unit: 'liter' },
  ]);

  assert.deepEqual(scaled, [
    { raw_material_id: 'flour', theoretical_qty: 100, base_unit: 'kg' },
    { raw_material_id: 'yeast', theoretical_qty: 1, base_unit: 'kg' },
    { raw_material_id: 'oil', theoretical_qty: 4, base_unit: 'liter' },
  ]);

  const cost = computeProductionBatchCost({
    producedLoaves: 1000,
    damagedLoaves: 20,
    items: [
      { raw_material_id: 'flour', theoretical_qty: 100, actual_qty: 102, avg_unit_cost: 900 },
      { raw_material_id: 'yeast', theoretical_qty: 1, actual_qty: 1, avg_unit_cost: 6000 },
      { raw_material_id: 'oil', theoretical_qty: 4, actual_qty: 4, avg_unit_cost: 3000 },
    ],
  });

  assert.equal(cost.sellableLoaves, 980);
  assert.equal(cost.damageRatePercent, 2);
  // 102*900 + 6000 + 12000 = 91800 + 18000 = 109800
  assert.equal(cost.totalMaterialCostSdg, 109800);
  // 109800 / 980 = 112.040816... -> 112.0408
  assert.equal(cost.unitLoafCostSdg, 112.0408);
  assert.equal(cost.lineCosts[0]?.variance_qty, 2);
});

test('computePosPaymentBreakdown enforces loaf equation and separates cash from bank transfer', () => {
  // Mixed payment: 20 loaves @ 150 = 3000 SDG -> 2000 cash + 1000 bank_transfer
  const mixed = computePosPaymentBreakdown({
    quantity: 20,
    unitPriceSdg: 150,
    paymentMethod: 'mixed',
    cashReceivedSdg: 2500,
    bankTransferSdg: 1000,
    allowBankTransfer: true,
    allowCreditSales: false,
  });
  assert.equal(mixed.isValid, true);
  assert.equal(mixed.totalAmountSdg, 3000);
  assert.equal(mixed.changeAmountSdg, 500);
  assert.equal(mixed.netCashIntoDrawerSdg, 2000);
  assert.equal(mixed.bankTransferSdg, 1000);
  assert.equal(mixed.remainingAmountSdg, 0);

  // Pure bank transfer never enters cash drawer
  const bankOnly = computePosPaymentBreakdown({
    quantity: 10,
    unitPriceSdg: 150,
    paymentMethod: 'bank_transfer',
    cashReceivedSdg: 0,
    bankTransferSdg: 1500,
    allowBankTransfer: true,
  });
  assert.equal(bankOnly.isValid, true);
  assert.equal(bankOnly.netCashIntoDrawerSdg, 0);
  assert.equal(bankOnly.bankTransferSdg, 1500);

  // Rejects credit when branch disables credit sales
  const creditBlocked = computePosPaymentBreakdown({
    quantity: 10,
    unitPriceSdg: 150,
    paymentMethod: 'credit',
    cashReceivedSdg: 0,
    bankTransferSdg: 0,
    allowCreditSales: false,
  });
  assert.equal(creditBlocked.isValid, false);
});

test('cash ledger expected cash and reversal restore drawer balance accurately', () => {
  const ledger = [
    { direction: 'in', amount: 10000 }, // opening
    { direction: 'in', amount: 45000 }, // cash sales (net cash only)
    { direction: 'in', amount: 5000 }, // credit sale cash receipt
    { direction: 'out', amount: 20000 }, // handover_out
    { direction: 'out', amount: 3000 }, // expense_payment
    { direction: 'in', amount: 20000 }, // reversal of rejected handover
  ];
  const expected = computeExpectedCashFromLedger(ledger);
  assert.equal(expected, 57000);

  const variance = computeCashShiftVariance(expected, 56500, 5000);
  assert.equal(variance.varianceSdg, -500);
  assert.equal(variance.status, 'shortage');
  assert.equal(variance.exceedsThreshold, false);
});

test('computeBranchPnlSummary separates Sales, COGS, Gross, Operating, Waste, Net with zero wage double-counting', () => {
  const pnl = computeBranchPnlSummary({
    sales: [
      {
        is_voided: false,
        total_amount: 150000,
        cash_received_amount: 100000,
        change_amount: 0,
        bank_transfer_amount: 40000,
        remaining_amount: 10000,
      },
      {
        is_voided: true, // voided sale must be excluded
        total_amount: 30000,
        cash_received_amount: 30000,
        change_amount: 0,
        bank_transfer_amount: 0,
        remaining_amount: 0,
      },
    ],
    productMovements: [
      { movement_type: 'sale_out', quantity: 1000, unit_cost: 110 },
      { movement_type: 'sale_out', quantity: 200, unit_cost: 110 },
      { movement_type: 'sale_void_in', quantity: 200, unit_cost: 110 },
      { movement_type: 'stale_waste_out', quantity: 10, unit_cost: 110 },
    ],
    rawMovements: [{ movement_type: 'waste_out', quantity: 2, unit_cost: 900 }],
    expenses: [
      { status: 'approved', amount: 12000, employee_payment_id: null }, // electricity
      { status: 'approved', amount: 18000, employee_payment_id: 'emp-pay-1' }, // linked wage expense (1:1)
      { status: 'rejected', amount: 5000, employee_payment_id: null }, // rejected excluded
    ],
  });

  assert.equal(pnl.totalSalesSdg, 150000);
  assert.equal(pnl.cashReceiptsSdg, 100000);
  assert.equal(pnl.bankTransferReceiptsSdg, 40000);
  assert.equal(pnl.creditSalesSdg, 10000);
  assert.equal(pnl.cogsSdg, 110000);
  assert.equal(pnl.grossProfitSdg, 40000);
  assert.equal(pnl.operatingExpensesSdg, 30000);
  assert.equal(pnl.wagesExpensesSdg, 18000);
  assert.equal(pnl.operatingProfitSdg, 10000);
  // 10*110 (1100) + 2*900 (1800) = 2900
  assert.equal(pnl.postProductionWasteSdg, 2900);
  assert.equal(pnl.netProfitSdg, 7100);
});
