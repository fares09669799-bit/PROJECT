import type {
  BranchPnlSummary,
  InputMaterialUnit,
  PosPaymentMethod,
  RawMaterialBaseUnit,
  RecipeMaterialUnit,
} from '../types/erp';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Deterministic conversion matching PostgreSQL `private.convert_to_base_unit`.
 * Enforces the architectural rule that `sack` is NEVER a base storage unit and
 * ALWAYS requires a positive `actual_weight_kg`.
 */
export function convertToBaseUnit(
  inputQty: number,
  inputUnit: InputMaterialUnit,
  baseUnit: RawMaterialBaseUnit,
  actualWeightKg?: number | null,
): number {
  if (!Number.isFinite(inputQty) || inputQty <= 0) {
    throw new RangeError('الكمية المدخلة يجب أن تكون موجبة.');
  }

  if (inputUnit === 'sack') {
    if (actualWeightKg == null || !Number.isFinite(actualWeightKg) || actualWeightKg <= 0) {
      throw new RangeError('الوزن الفعلي بالكيلوغرام إلزامي عند الشراء أو الإدخال بالجوال.');
    }
    if (baseUnit === 'kg') {
      return round3(actualWeightKg);
    }
    if (baseUnit === 'g') {
      return round3(actualWeightKg * 1000);
    }
    throw new RangeError(`لا يمكن تحويل وزن الجوال إلى وحدة التخزين الأساسية (${baseUnit}).`);
  }

  if (inputUnit === baseUnit) {
    return round3(inputQty);
  }
  if (inputUnit === 'g' && baseUnit === 'kg') {
    return round3(inputQty / 1000);
  }
  if (inputUnit === 'kg' && baseUnit === 'g') {
    return round3(inputQty * 1000);
  }
  if (inputUnit === 'ml' && baseUnit === 'liter') {
    return round3(inputQty / 1000);
  }

  throw new RangeError(`تحويل غير مدعوم من (${inputUnit}) إلى (${baseUnit}).`);
}

/**
 * Weighted average unit cost matching PostgreSQL `rpc_approve_purchase` and
 * `rpc_post_production_batch` (NUMERIC(14,4)).
 */
export function computeWeightedAverageCost(
  currentQty: number,
  currentAvgCost: number,
  addedQty: number,
  addedTotalCost: number,
): { newQty: number; newAvgCost: number } {
  if (!Number.isFinite(addedQty) || addedQty <= 0) {
    throw new RangeError('الكمية المضافة يجب أن تكون موجبة.');
  }
  if (!Number.isFinite(addedTotalCost) || addedTotalCost < 0) {
    throw new RangeError('التكلفة المضافة لا يمكن أن تكون سالبة.');
  }

  const safeCurrentQty = Math.max(0, currentQty);
  const newQty = round3(safeCurrentQty + addedQty);
  if (newQty <= 0) {
    return { newQty: 0, newAvgCost: 0 };
  }

  const newAvgCost = round4((safeCurrentQty * currentAvgCost + addedTotalCost) / newQty);
  return { newQty, newAvgCost };
}

export interface ScaledBomLine {
  raw_material_id: string;
  theoretical_qty: number;
  base_unit: RawMaterialBaseUnit;
}

/**
 * Scales a recipe's Bill of Materials (BOM) to `producedLoaves` and converts
 * every recipe ingredient deterministically to its material `base_unit`.
 */
export function scaleRecipeBomToLoaves(
  standardOutputLoaves: number,
  producedLoaves: number,
  recipeItems: ReadonlyArray<{
    raw_material_id: string;
    theoretical_qty: number;
    unit: RecipeMaterialUnit;
    base_unit: RawMaterialBaseUnit;
  }>,
): ScaledBomLine[] {
  if (!Number.isInteger(standardOutputLoaves) || standardOutputLoaves <= 0) {
    throw new RangeError('الإنتاج القياسي للوصفة يجب أن يكون عدداً صحيحاً موجباً.');
  }
  if (!Number.isInteger(producedLoaves) || producedLoaves <= 0) {
    throw new RangeError('عدد الأرغفة المنتجة يجب أن يكون عدداً صحيحاً موجباً.');
  }

  const factor = producedLoaves / standardOutputLoaves;
  return recipeItems.map((item) => {
    const basePerStandard = convertToBaseUnit(item.theoretical_qty, item.unit, item.base_unit);
    return {
      raw_material_id: item.raw_material_id,
      theoretical_qty: round3(basePerStandard * factor),
      base_unit: item.base_unit,
    };
  });
}

export interface ProductionCostResult {
  sellableLoaves: number;
  damageRatePercent: number;
  totalMaterialCostSdg: number;
  unitLoafCostSdg: number;
  lineCosts: Array<{
    raw_material_id: string;
    actual_qty: number;
    theoretical_qty: number;
    variance_qty: number;
    unit_cost: number;
    total_cost: number;
  }>;
}

/**
 * Computes production batch cost, material variance, sellable loaves, and exact
 * unit loaf cost matching PostgreSQL `rpc_post_production_batch`.
 */
export function computeProductionBatchCost(input: {
  producedLoaves: number;
  damagedLoaves: number;
  items: ReadonlyArray<{
    raw_material_id: string;
    theoretical_qty: number;
    actual_qty: number;
    avg_unit_cost: number;
  }>;
}): ProductionCostResult {
  if (!Number.isInteger(input.producedLoaves) || input.producedLoaves <= 0) {
    throw new RangeError('عدد الأرغفة المنتجة يجب أن يكون عدداً صحيحاً موجباً.');
  }
  if (
    !Number.isInteger(input.damagedLoaves) ||
    input.damagedLoaves < 0 ||
    input.damagedLoaves > input.producedLoaves
  ) {
    throw new RangeError('عدد الأرغفة التالفة لا يمكن أن يتجاوز الأرغفة المنتجة أو يكون سالباً.');
  }

  const sellableLoaves = input.producedLoaves - input.damagedLoaves;
  let totalMaterialCostSdg = 0;

  const lineCosts = input.items.map((item) => {
    if (item.actual_qty < 0 || item.theoretical_qty < 0) {
      throw new RangeError('كميات المواد لا يمكن أن تكون سالبة.');
    }
    const totalCost = round2(item.actual_qty * item.avg_unit_cost);
    totalMaterialCostSdg = round2(totalMaterialCostSdg + totalCost);
    return {
      raw_material_id: item.raw_material_id,
      actual_qty: round3(item.actual_qty),
      theoretical_qty: round3(item.theoretical_qty),
      variance_qty: round3(item.actual_qty - item.theoretical_qty),
      unit_cost: round4(item.avg_unit_cost),
      total_cost: totalCost,
    };
  });

  const unitLoafCostSdg = sellableLoaves > 0 ? round4(totalMaterialCostSdg / sellableLoaves) : 0;
  const damageRatePercent = round2((input.damagedLoaves / input.producedLoaves) * 100);

  return {
    sellableLoaves,
    damageRatePercent,
    totalMaterialCostSdg,
    unitLoafCostSdg,
    lineCosts,
  };
}

export interface PosPaymentBreakdown {
  totalAmountSdg: number;
  cashReceivedSdg: number;
  bankTransferSdg: number;
  changeAmountSdg: number;
  remainingAmountSdg: number;
  netCashIntoDrawerSdg: number;
  isValid: boolean;
  errorAr: string | null;
}

/**
 * Validates and computes exact POS payment equation from SRS FR-POS-02:
 *   Total = Quantity * Unit Price (single loaf unit only)
 *   (cash_received - change) + bank_transfer + remaining = total
 *   change <= cash_received
 *   Net cash entering cash_transactions = cash_received - change (STRICTLY excludes bank_transfer)
 */
export function computePosPaymentBreakdown(input: {
  quantity: number;
  unitPriceSdg: number;
  paymentMethod: PosPaymentMethod;
  cashReceivedSdg: number;
  bankTransferSdg: number;
  allowBankTransfer?: boolean;
  allowCreditSales?: boolean;
}): PosPaymentBreakdown {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    return {
      totalAmountSdg: 0,
      cashReceivedSdg: 0,
      bankTransferSdg: 0,
      changeAmountSdg: 0,
      remainingAmountSdg: 0,
      netCashIntoDrawerSdg: 0,
      isValid: false,
      errorAr: 'يجب إدخال عدد صحيح موجب من الأرغفة.',
    };
  }

  if (!Number.isFinite(input.unitPriceSdg) || input.unitPriceSdg <= 0) {
    return {
      totalAmountSdg: 0,
      cashReceivedSdg: 0,
      bankTransferSdg: 0,
      changeAmountSdg: 0,
      remainingAmountSdg: 0,
      netCashIntoDrawerSdg: 0,
      isValid: false,
      errorAr: 'سعر الرغيفة غير محدد أو غير صالح.',
    };
  }

  const total = round2(input.quantity * input.unitPriceSdg);
  const rawCash = Number.isFinite(input.cashReceivedSdg) ? round2(Math.max(0, input.cashReceivedSdg)) : 0;
  const rawBank = Number.isFinite(input.bankTransferSdg) ? round2(Math.max(0, input.bankTransferSdg)) : 0;
  const allowBank = input.allowBankTransfer ?? true;
  const allowCredit = input.allowCreditSales ?? false;

  if ((input.paymentMethod === 'bank_transfer' || input.paymentMethod === 'mixed') && !allowBank && rawBank > 0) {
    return {
      totalAmountSdg: total,
      cashReceivedSdg: rawCash,
      bankTransferSdg: rawBank,
      changeAmountSdg: 0,
      remainingAmountSdg: 0,
      netCashIntoDrawerSdg: 0,
      isValid: false,
      errorAr: 'التحويل البنكي غير مفعل في إعدادات هذا الفرع.',
    };
  }

  let cashReceived = 0;
  let bankTransfer = 0;
  let changeAmount = 0;
  let remainingAmount = 0;

  if (input.paymentMethod === 'cash') {
    cashReceived = rawCash;
    if (cashReceived < total) {
      return {
        totalAmountSdg: total,
        cashReceivedSdg: cashReceived,
        bankTransferSdg: 0,
        changeAmountSdg: 0,
        remainingAmountSdg: round2(total - cashReceived),
        netCashIntoDrawerSdg: cashReceived,
        isValid: false,
        errorAr: 'المبلغ النقدي المستلم أقل من إجمالي الفاتورة.',
      };
    }
    changeAmount = round2(cashReceived - total);
  } else if (input.paymentMethod === 'bank_transfer') {
    if (!allowBank) {
      return {
        totalAmountSdg: total,
        cashReceivedSdg: 0,
        bankTransferSdg: 0,
        changeAmountSdg: 0,
        remainingAmountSdg: total,
        netCashIntoDrawerSdg: 0,
        isValid: false,
        errorAr: 'التحويل البنكي (بنكك) غير مفعل في إعدادات الفرع.',
      };
    }
    bankTransfer = total;
  } else if (input.paymentMethod === 'credit') {
    if (!allowCredit) {
      return {
        totalAmountSdg: total,
        cashReceivedSdg: 0,
        bankTransferSdg: 0,
        changeAmountSdg: 0,
        remainingAmountSdg: total,
        netCashIntoDrawerSdg: 0,
        isValid: false,
        errorAr: 'البيع الآجل غير مفعل في إعدادات هذا الفرع.',
      };
    }
    remainingAmount = total;
  } else {
    // mixed payment: cash + bank_transfer (+ optional credit remainder if allowed)
    cashReceived = rawCash;
    bankTransfer = rawBank;

    if (bankTransfer > total) {
      return {
        totalAmountSdg: total,
        cashReceivedSdg: cashReceived,
        bankTransferSdg: bankTransfer,
        changeAmountSdg: 0,
        remainingAmountSdg: 0,
        netCashIntoDrawerSdg: 0,
        isValid: false,
        errorAr: 'مبلغ التحويل البنكي لا يمكن أن يتجاوز إجمالي الفاتورة.',
      };
    }

    const neededCash = round2(total - bankTransfer);
    if (cashReceived >= neededCash) {
      changeAmount = round2(cashReceived - neededCash);
      remainingAmount = 0;
    } else {
      const unpaid = round2(neededCash - cashReceived);
      if (!allowCredit) {
        return {
          totalAmountSdg: total,
          cashReceivedSdg: cashReceived,
          bankTransferSdg: bankTransfer,
          changeAmountSdg: 0,
          remainingAmountSdg: unpaid,
          netCashIntoDrawerSdg: cashReceived,
          isValid: false,
          errorAr: 'مجموع النقد والتحويل البنكي أقل من الإجمالي (والآجل غير مفعل).',
        };
      }
      remainingAmount = unpaid;
    }
  }

  const netCash = round2(cashReceived - changeAmount);
  const equationSum = round2(netCash + bankTransfer + remainingAmount);
  const balanced = Math.abs(equationSum - total) < 0.005 && changeAmount <= cashReceived;

  return {
    totalAmountSdg: total,
    cashReceivedSdg: cashReceived,
    bankTransferSdg: bankTransfer,
    changeAmountSdg: changeAmount,
    remainingAmountSdg: remainingAmount,
    netCashIntoDrawerSdg: netCash,
    isValid: balanced,
    errorAr: balanced ? null : 'معادلة الدفع غير متزنة.',
  };
}

/**
 * Computes Expected Cash strictly from immutable cash ledger rows (`cash_transactions`).
 * Matches PostgreSQL `private.compute_session_expected_cash`.
 */
export function computeExpectedCashFromLedger(
  transactions: ReadonlyArray<{ direction: string; amount: number }>,
): number {
  let sum = 0;
  for (const tx of transactions) {
    const amt = Number.isFinite(tx.amount) ? tx.amount : 0;
    sum += tx.direction === 'in' ? amt : -amt;
  }
  return round2(sum);
}

/**
 * Computes cash shift variance & determines whether manager/owner approval is needed.
 */
export function computeCashShiftVariance(
  expectedCashSdg: number,
  actualCashSdg: number,
  approvalThresholdSdg: number,
): {
  varianceSdg: number;
  status: 'balanced' | 'shortage' | 'surplus';
  exceedsThreshold: boolean;
} {
  const varianceSdg = round2(actualCashSdg - expectedCashSdg);
  const status =
    Math.abs(varianceSdg) < 0.005 ? 'balanced' : varianceSdg < 0 ? 'shortage' : 'surplus';
  return {
    varianceSdg,
    status,
    exceedsThreshold: Math.abs(varianceSdg) > approvalThresholdSdg,
  };
}

/**
 * Computes exact branch P&L separating Sales, COGS, Gross Profit, Operating Expenses,
 * Post-Production Waste, and Net Profit — matching `v_daily_branch_pnl` and SRS FR-EXP-02.
 * Never conflates total sales with profit, and guarantees zero wage double-counting
 * because wages appear ONCE in `expenses` via the 1:1 `employee_payment_id` link.
 */
export function computeBranchPnlSummary(input: {
  sales: ReadonlyArray<{
    is_voided: boolean;
    total_amount: number;
    cash_received_amount: number;
    change_amount: number;
    bank_transfer_amount: number;
    remaining_amount: number;
  }>;
  productMovements: ReadonlyArray<{
    movement_type: string;
    quantity: number;
    unit_cost: number;
  }>;
  rawMovements: ReadonlyArray<{
    movement_type: string;
    quantity: number;
    unit_cost: number;
  }>;
  expenses: ReadonlyArray<{
    status: string;
    amount: number;
    employee_payment_id: string | null;
  }>;
}): BranchPnlSummary {
  let totalSalesSdg = 0;
  let cashReceiptsSdg = 0;
  let bankTransferReceiptsSdg = 0;
  let creditSalesSdg = 0;

  for (const sale of input.sales) {
    if (sale.is_voided) continue;
    totalSalesSdg = round2(totalSalesSdg + sale.total_amount);
    cashReceiptsSdg = round2(cashReceiptsSdg + (sale.cash_received_amount - sale.change_amount));
    bankTransferReceiptsSdg = round2(bankTransferReceiptsSdg + sale.bank_transfer_amount);
    creditSalesSdg = round2(creditSalesSdg + sale.remaining_amount);
  }

  let cogsRaw = 0;
  let breadWasteRaw = 0;
  for (const mv of input.productMovements) {
    if (mv.movement_type === 'sale_out') {
      cogsRaw += mv.quantity * mv.unit_cost;
    } else if (mv.movement_type === 'sale_void_in') {
      cogsRaw -= mv.quantity * mv.unit_cost;
    } else if (mv.movement_type === 'stale_waste_out') {
      breadWasteRaw += mv.quantity * mv.unit_cost;
    }
  }

  let rawWasteRaw = 0;
  for (const mv of input.rawMovements) {
    if (mv.movement_type === 'waste_out' || mv.movement_type === 'transfer_loss') {
      rawWasteRaw += mv.quantity * mv.unit_cost;
    }
  }

  let operatingExpensesSdg = 0;
  let wagesExpensesSdg = 0;
  for (const exp of input.expenses) {
    if (exp.status !== 'approved') continue;
    operatingExpensesSdg = round2(operatingExpensesSdg + exp.amount);
    if (exp.employee_payment_id) {
      wagesExpensesSdg = round2(wagesExpensesSdg + exp.amount);
    }
  }

  const cogsSdg = round2(cogsRaw);
  const grossProfitSdg = round2(totalSalesSdg - cogsSdg);
  const operatingProfitSdg = round2(grossProfitSdg - operatingExpensesSdg);
  const postProductionWasteSdg = round2(breadWasteRaw + rawWasteRaw);
  const netProfitSdg = round2(operatingProfitSdg - postProductionWasteSdg);

  return {
    totalSalesSdg,
    cashReceiptsSdg,
    bankTransferReceiptsSdg,
    creditSalesSdg,
    cogsSdg,
    grossProfitSdg,
    operatingExpensesSdg,
    wagesExpensesSdg,
    operatingProfitSdg,
    postProductionWasteSdg,
    netProfitSdg,
  };
}
