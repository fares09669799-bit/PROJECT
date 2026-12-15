import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BarChart3, Plus, Receipt, RotateCcw, TrendingUp, Users, Wallet } from 'lucide-react';
import { BranchSelector } from '../../components/erp/BranchSelector';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { KpiCard } from '../../components/ui/KpiCard';
import { computeBranchPnlSummary } from '../../domain/erpMath';
import { useAuth } from '../../services/auth/useAuth';
import {
  createEmployee,
  listCashSessions,
  listEmployeePayments,
  listEmployees,
  listExpenseCategories,
  listExpenses,
  listInventorySnapshot,
  listSales,
  recordEmployeePayment,
  recordExpense,
  rejectCashEvent,
} from '../../services/erp/erpService';
import type { AppLocale } from '../../types/common';
import type {
  CashSessionRow,
  EmployeePaymentRow,
  EmployeePaymentType,
  EmployeeRow,
  ExpenseCategoryRow,
  ExpenseRow,
  InventoryMovementRow,
  PaymentSource,
  ProductInventoryMovementRow,
  SalaryType,
  SaleWithItems,
} from '../../types/erp';
import { formatSdg } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface ExpensesPayrollViewProps {
  locale: AppLocale;
}

export function ExpensesPayrollView({ locale }: ExpensesPayrollViewProps) {
  const isArabic = locale === 'ar';
  const { access, hasPermission } = useAuth();
  const organizationId = access?.activeOrganization?.id ?? '';
  const branches = useMemo(() => access?.accessibleBranches ?? [], [access?.accessibleBranches]);

  const [selectedBranchId, setSelectedBranchId] = useState(branches[0]?.id ?? '');
  const activeBranchId = branches.some((b) => b.id === selectedBranchId)
    ? selectedBranchId
    : (branches[0]?.id ?? '');
  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? null;

  const [tab, setTab] = useState<'pnl' | 'expenses' | 'payroll'>('pnl');
  const [categories, setCategories] = useState<ExpenseCategoryRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [employeePayments, setEmployeePayments] = useState<EmployeePaymentRow[]>([]);
  const [sales, setSales] = useState<SaleWithItems[]>([]);
  const [breadMovements, setBreadMovements] = useState<ProductInventoryMovementRow[]>([]);
  const [rawMovements, setRawMovements] = useState<InventoryMovementRow[]>([]);
  const [openSession, setOpenSession] = useState<CashSessionRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // Expense form
  const [expCategoryId, setExpCategoryId] = useState('');
  const [expSource, setExpSource] = useState<PaymentSource>('branch_cash');
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');

  // Employee form
  const [empName, setEmpName] = useState('');
  const [empTitle, setEmpTitle] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empSalaryType, setEmpSalaryType] = useState<SalaryType>('daily');
  const [empBaseRate, setEmpBaseRate] = useState('12000');

  // Payroll disbursement form
  const [payEmpId, setPayEmpId] = useState('');
  const [paySource, setPaySource] = useState<PaymentSource>('branch_cash');
  const [payType, setPayType] = useState<EmployeePaymentType>('salary');
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const canManageExpenses = hasPermission('expense:manage');
  const canReject = hasPermission('shift:approve');
  const canManageEmployees =
    access?.primaryRoleCode === 'organization_owner' ||
    access?.primaryRoleCode === 'bakery_manager';

  const refreshData = useCallback(async () => {
    if (!organizationId || !activeBranchId) return;
    setLoading(true);
    try {
      const [cats, exps, emps, empPays, sls, inv, sessions] = await Promise.all([
        listExpenseCategories(organizationId),
        listExpenses(organizationId, activeBranchId),
        listEmployees(organizationId, activeBranchId),
        listEmployeePayments(organizationId, activeBranchId),
        listSales(organizationId, activeBranchId),
        listInventorySnapshot(organizationId, activeBranchId),
        listCashSessions(organizationId, activeBranchId),
      ]);
      setCategories(cats);
      setExpenses(exps);
      setEmployees(emps);
      setEmployeePayments(empPays);
      setSales(sls);
      setBreadMovements(inv.breadMovements);
      setRawMovements(inv.rawMovements);
      setOpenSession(sessions.find((s) => s.status === 'open') ?? null);

      const nonWageCats = cats.filter((c) => c.code !== 'wages');
      setExpCategoryId((prev) => prev || nonWageCats[0]?.id || '');
      setPayEmpId((prev) => prev || emps[0]?.id || '');
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تحميل بيانات المصروفات.' : 'Failed to load expenses.',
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

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const manualCategories = useMemo(
    () => categories.filter((c) => c.code !== 'wages'),
    [categories],
  );

  const pnl = useMemo(() => {
    return computeBranchPnlSummary({
      sales,
      productMovements: breadMovements,
      rawMovements,
      expenses,
    });
  }, [sales, breadMovements, rawMovements, expenses]);

  const handleRecordExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !expCategoryId) return;
    setFeedback(null);
    if (expSource === 'branch_cash' && !openSession) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'يلزم فتح وردية صندوق لصرف مصروف نقدي من خزينة الفرع.'
          : 'Open a cash shift to pay an expense from branch cash.',
      });
      return;
    }
    setBusy(true);
    try {
      await recordExpense({
        organizationId,
        branchId: activeBranch.id,
        categoryId: expCategoryId,
        cashSessionId: expSource === 'branch_cash' ? (openSession?.id ?? null) : null,
        amount: Number(expAmount) || 0,
        paymentSource: expSource,
        description: expDesc,
      });
      setExpAmount('');
      setExpDesc('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم تسجيل المصروف التشغيلي بنجاح.' : 'Operating expense recorded.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تسجيل المصروف.' : 'Expense failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRejectExpense = async (exp: ExpenseRow) => {
    setFeedback(null);
    setBusy(true);
    try {
      await rejectCashEvent(
        'expenses',
        exp.id,
        isArabic ? 'رفض مصروف وقيد عكسي لإعادة المبلغ للصندوق' : 'Expense rejected & reversed',
      );
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم رفض المصروف وتسجيل قيد عكسي بالصندوق.' : 'Expense rejected & reversed.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر رفض المصروف.' : 'Reject failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEmployee = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch) return;
    setFeedback(null);
    setBusy(true);
    try {
      await createEmployee({
        organizationId,
        bakeryId: activeBranch.bakery_id,
        branchId: activeBranch.id,
        fullName: empName,
        jobTitle: empTitle,
        phone: empPhone,
        salaryType: empSalaryType,
        baseRate: Number(empBaseRate) || 0,
        hiredAt: new Date().toISOString().slice(0, 10),
      });
      setEmpName('');
      setEmpTitle('');
      setEmpPhone('');
      setFeedback({
        tone: 'success',
        text: isArabic ? 'تم تسجيل الموظف في الفرع بنجاح.' : 'Employee added.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر إضافة الموظف.' : 'Employee creation failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePayEmployee = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !payEmpId) return;
    setFeedback(null);
    if (paySource === 'branch_cash' && !openSession) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'يلزم فتح وردية صندوق لصرف أجر من خزينة الفرع.'
          : 'Open a cash shift to disburse wages from branch cash.',
      });
      return;
    }
    setBusy(true);
    try {
      await recordEmployeePayment({
        organizationId,
        branchId: activeBranch.id,
        employeeId: payEmpId,
        cashSessionId: paySource === 'branch_cash' ? (openSession?.id ?? null) : null,
        paymentSource: paySource,
        paymentType: payType,
        amount: Number(payAmount) || 0,
        notes: payNotes,
      });
      setPayAmount('');
      setPayNotes('');
      setFeedback({
        tone: 'success',
        text: isArabic
          ? 'تم صرف المستحق وإنشاء قيد مصروف أجور مرتبط (1:1) بدون أي ازدواجية.'
          : 'Payroll disbursed with 1:1 linked wages expense (zero double-counting).',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر صرف المستحق.' : 'Payroll failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <BranchSelector
        locale={locale}
        branches={branches}
        selectedBranchId={activeBranchId}
        onSelectBranch={setSelectedBranchId}
        rightSlot={
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTab('pnl')}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'pnl'
                  ? 'bg-[var(--bm-surface)] font-semibold text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              {isArabic ? 'الأرباح والخسائر (P&L)' : 'Branch P&L'}
            </button>
            <button
              type="button"
              onClick={() => setTab('expenses')}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'expenses'
                  ? 'bg-[var(--bm-surface)] font-semibold text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              {isArabic ? 'المصروفات' : 'Expenses'}
            </button>
            <button
              type="button"
              onClick={() => setTab('payroll')}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                tab === 'payroll'
                  ? 'bg-[var(--bm-surface)] font-semibold text-[var(--bm-fg)] shadow-[var(--bm-shadow-xs)]'
                  : 'text-[var(--bm-fg-muted)] hover:text-[var(--bm-fg)]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              {isArabic ? 'الموظفون والأجور' : 'Payroll'}
            </button>
          </div>
        }
      />

      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      {tab === 'pnl' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label={isArabic ? 'إجمالي المبيعات (الإيرادات)' : 'Total Sales Revenue'}
              value={formatSdg(pnl.totalSalesSdg)}
              icon={<Wallet className="h-4 w-4" />}
              tone="neutral"
            />
            <KpiCard
              label={isArabic ? 'تكلفة البضاعة المباعة (COGS)' : 'Cost of Goods Sold'}
              value={formatSdg(pnl.cogsSdg)}
              icon={<Receipt className="h-4 w-4" />}
              tone="neutral"
            />
            <KpiCard
              label={isArabic ? 'إجمالي الربح (Gross Profit)' : 'Gross Profit'}
              value={formatSdg(pnl.grossProfitSdg)}
              icon={<TrendingUp className="h-4 w-4" />}
              tone="success"
            />
            <KpiCard
              label={isArabic ? 'صافي الربح (Net Profit)' : 'Net Profit'}
              value={formatSdg(pnl.netProfitSdg)}
              icon={<BarChart3 className="h-4 w-4" />}
              tone={pnl.netProfitSdg >= 0 ? 'accent' : 'danger'}
              highlight
            />
          </div>

          <Card
            title={isArabic ? 'قائمة الأرباح والخسائر التفصيلية للفرع' : 'Detailed Branch P&L Statement'}
            subtitle={
              isArabic
                ? 'فصل صريح بين المبيعات والتكاليف والمصروفات والهالك؛ الأجور تُحتسب مرة واحدة فقط عبر ربط 1:1.'
                : 'Strictly separates revenue, COGS, operating expenses, wages (counted once via 1:1 link), and stale waste.'
            }
          >
            <div className="divide-y divide-[var(--bm-border-subtle)] text-sm tabular-nums">
              <div className="flex items-center justify-between py-3">
                <span className="font-semibold text-[var(--bm-fg)]">
                  {isArabic ? '1. إجمالي المبيعات المعتمدة' : '1. Total Valid Sales'}
                </span>
                <strong className="font-mono text-[var(--bm-fg)]">
                  {formatSdg(pnl.totalSalesSdg)}
                </strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2 bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--bm-fg-muted)]">
                <span>
                  {isArabic ? 'صافي النقدي:' : 'Net Cash:'}{' '}
                  <strong className="font-mono text-[var(--bm-fg)]">
                    {formatSdg(pnl.cashReceiptsSdg)}
                  </strong>
                </span>
                <span>
                  {isArabic ? 'تحويل بنكي (بنكك):' : 'Bank Transfer:'}{' '}
                  <strong className="font-mono text-[var(--bm-fg)]">
                    {formatSdg(pnl.bankTransferReceiptsSdg)}
                  </strong>
                </span>
                <span>
                  {isArabic ? 'مبيعات آجلة:' : 'Credit Sales:'}{' '}
                  <strong className="font-mono text-[var(--bm-fg)]">
                    {formatSdg(pnl.creditSalesSdg)}
                  </strong>
                </span>
              </div>
              <div className="flex items-center justify-between py-3 text-[var(--bm-fg-muted)]">
                <span>{isArabic ? '2. يُطرح: تكلفة الخبز المباع (COGS)' : '2. Less: COGS'}</span>
                <span className="font-mono font-medium text-[var(--bm-danger-fg)]">
                  - {formatSdg(pnl.cogsSdg)}
                </span>
              </div>
              <div className="flex items-center justify-between py-3 font-semibold text-[var(--bm-fg)]">
                <span>{isArabic ? '3. إجمالي الربح (Gross Profit)' : '3. Gross Profit'}</span>
                <span className="font-mono text-[var(--bm-success-fg)]">
                  {formatSdg(pnl.grossProfitSdg)}
                </span>
              </div>
              <div className="flex items-center justify-between py-3 text-[var(--bm-fg-muted)]">
                <span>
                  {isArabic ? '4. يُطرح: المصروفات التشغيلية' : '4. Less: Operating Expenses'}{' '}
                  <span className="text-xs text-[var(--bm-fg-subtle)]">
                    ({isArabic ? 'منها أجور مرتبطة:' : 'incl. linked wages:'}{' '}
                    {formatSdg(pnl.wagesExpensesSdg)})
                  </span>
                </span>
                <span className="font-mono font-medium text-[var(--bm-danger-fg)]">
                  - {formatSdg(pnl.operatingExpensesSdg)}
                </span>
              </div>
              <div className="flex items-center justify-between py-3 text-[var(--bm-fg-muted)]">
                <span>
                  {isArabic
                    ? '5. يُطرح: تكلفة العيش البايت / هالك ما بعد الإنتاج'
                    : '5. Less: Post-Production Stale Waste'}
                </span>
                <span className="font-mono font-medium text-[var(--bm-danger-fg)]">
                  - {formatSdg(pnl.postProductionWasteSdg)}
                </span>
              </div>
              <div className="flex items-center justify-between py-3.5 text-base font-bold">
                <span className="font-display text-[var(--bm-fg)]">
                  {isArabic ? '6. صافي الربح النهائي (Net Profit)' : '6. Net Profit'}
                </span>
                <span
                  className={`font-display font-mono ${
                    pnl.netProfitSdg >= 0
                      ? 'text-[var(--bm-accent-text)]'
                      : 'text-[var(--bm-danger-fg)]'
                  }`}
                >
                  {formatSdg(pnl.netProfitSdg)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {canManageExpenses && (
            <Card
              title={isArabic ? 'تسجيل مصروف تشغيلي' : 'Record Operating Expense'}
              subtitle={
                isArabic
                  ? 'بند "الأجور والرواتب" محجوب من الإدخال اليدوي لمنع التكرار، ويُسجل تلقائياً من تبويب الموظفين والأجور.'
                  : 'Wages category is blocked from manual entry to prevent double-counting; use the Payroll tab.'
              }
            >
              <form onSubmit={(e) => void handleRecordExpense(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrapper label={isArabic ? 'تصنيف المصروف' : 'Category'}>
                    <SelectInput
                      required
                      value={expCategoryId}
                      onChange={(e) => setExpCategoryId(e.target.value)}
                    >
                      {manualCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {isArabic ? c.name_ar : `${c.name_ar} (${c.code})`}
                        </option>
                      ))}
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'مصدر الصرف' : 'Payment Source'}>
                    <SelectInput
                      value={expSource}
                      onChange={(e) => setExpSource(e.target.value as PaymentSource)}
                    >
                      <option value="branch_cash">
                        {isArabic ? 'صندوق الفرع (الوردية)' : 'Branch Cash'}
                      </option>
                      <option value="bank">
                        {isArabic ? 'تحويل بنكي (بنكك)' : 'Bank Transfer'}
                      </option>
                      <option value="owner_direct">
                        {isArabic ? 'دفع مباشر من المالك' : 'Owner Direct'}
                      </option>
                    </SelectInput>
                  </FieldWrapper>
                </div>

                <FieldWrapper label={isArabic ? 'المبلغ (SDG)' : 'Amount (SDG)'}>
                  <TextInput
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="3500"
                    className="font-mono tabular-nums"
                  />
                </FieldWrapper>

                <FieldWrapper label={isArabic ? 'بيان المصروف' : 'Description'}>
                  <TextInput
                    required
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder={
                      isArabic ? 'مثال: صيانة سير الفرن أو فاتورة كهرباء' : 'Oven belt maintenance'
                    }
                  />
                </FieldWrapper>

                <Button type="submit" disabled={busy}>
                  <Plus className="h-4 w-4" />
                  {isArabic ? 'تسجيل المصروف' : 'Record Expense'}
                </Button>
              </form>
            </Card>
          )}

          <Card
            title={isArabic ? 'سجل المصروفات (شاملاً الأجور المرتبطة)' : 'Expenses Ledger'}
            noPadding
          >
            {loading ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'جاري التحميل...' : 'Loading...'}
              </p>
            ) : expenses.length === 0 ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'لا توجد مصروفات مسجلة بعد.' : 'No expenses recorded yet.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--bm-border-subtle)]">
                {expenses.map((exp) => {
                  const cat = catMap.get(exp.category_id);
                  return (
                    <div
                      key={exp.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs transition-colors hover:bg-[var(--bm-surface-subtle)]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-[var(--bm-fg)]">
                            {cat?.name_ar ?? (isArabic ? 'مصروف' : 'Expense')}
                          </p>
                          {exp.employee_payment_id && (
                            <Badge tone="accent">
                              {isArabic ? 'مرتبط بصرف أجر 1:1' : '1:1 Payroll Linked'}
                            </Badge>
                          )}
                          <Badge tone={exp.status === 'rejected' ? 'danger' : 'success'}>
                            {exp.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[var(--bm-fg-muted)]">{exp.description}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--bm-fg-subtle)]">
                          {exp.payment_source} · {formatKhartoumDateTime(exp.expense_date, locale)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[var(--bm-fg)] tabular-nums">
                          {formatSdg(exp.amount)}
                        </span>
                        {exp.status !== 'rejected' && canReject && !exp.employee_payment_id && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleRejectExpense(exp)}
                            aria-label={isArabic ? 'رفض المصروف' : 'Reject expense'}
                          >
                            <RotateCcw className="h-3.5 w-3.5 text-[var(--bm-danger-fg)]" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {canManageExpenses && (
            <Card
              title={isArabic ? 'صرف راتب / يومية / سلفة لموظف' : 'Disburse Employee Payment'}
              subtitle={
                isArabic
                  ? 'يُنشئ النظام تلقائياً سجل مصروف واحد مرتبط (1:1) في فئة الأجور ويقيده في الصندوق إذا كان الدفع نقداً.'
                  : 'Automatically creates one 1:1 linked wages expense and cash outflow when paid from drawer.'
              }
            >
              <form onSubmit={(e) => void handlePayEmployee(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrapper label={isArabic ? 'الموظف' : 'Employee'}>
                    <SelectInput
                      required
                      value={payEmpId}
                      onChange={(e) => setPayEmpId(e.target.value)}
                    >
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.full_name} ({emp.job_title})
                        </option>
                      ))}
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'نوع الصرف' : 'Payment Type'}>
                    <SelectInput
                      value={payType}
                      onChange={(e) => setPayType(e.target.value as EmployeePaymentType)}
                    >
                      <option value="salary">
                        {isArabic ? 'راتب / يومية' : 'Salary / Daily Wage'}
                      </option>
                      <option value="advance">{isArabic ? 'سلفة' : 'Advance'}</option>
                      <option value="overtime">{isArabic ? 'إضافي' : 'Overtime'}</option>
                      <option value="bonus">{isArabic ? 'مكافأة' : 'Bonus'}</option>
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'مصدر الصرف' : 'Payment Source'}>
                    <SelectInput
                      value={paySource}
                      onChange={(e) => setPaySource(e.target.value as PaymentSource)}
                    >
                      <option value="branch_cash">
                        {isArabic ? 'صندوق الفرع (الوردية)' : 'Branch Cash'}
                      </option>
                      <option value="bank">
                        {isArabic ? 'تحويل بنكي (بنكك)' : 'Bank Transfer'}
                      </option>
                      <option value="owner_direct">
                        {isArabic ? 'دفع من المالك' : 'Owner Direct'}
                      </option>
                    </SelectInput>
                  </FieldWrapper>

                  <FieldWrapper label={isArabic ? 'المبلغ (SDG)' : 'Amount (SDG)'}>
                    <TextInput
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="12000"
                      className="font-mono tabular-nums"
                    />
                  </FieldWrapper>
                </div>

                <FieldWrapper label={isArabic ? 'ملاحظات' : 'Notes'}>
                  <TextInput
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder={isArabic ? 'يومية الوردية الصباحية' : 'Morning shift wage'}
                  />
                </FieldWrapper>

                <Button type="submit" disabled={busy || employees.length === 0}>
                  {isArabic ? 'تأكيد صرف المستحق' : 'Record Payroll Payment'}
                </Button>
              </form>
            </Card>
          )}

          {canManageEmployees && (
            <Card title={isArabic ? 'إضافة موظف جديد للفرع' : 'Add Branch Employee'}>
              <form onSubmit={(e) => void handleCreateEmployee(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldWrapper label={isArabic ? 'الاسم الكامل' : 'Full Name'}>
                    <TextInput
                      required
                      value={empName}
                      onChange={(e) => setEmpName(e.target.value)}
                      placeholder={isArabic ? 'مثال: الطيب عثمان' : 'Full name'}
                    />
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'المسمى الوظيفي' : 'Job Title'}>
                    <TextInput
                      required
                      value={empTitle}
                      onChange={(e) => setEmpTitle(e.target.value)}
                      placeholder={isArabic ? 'عجّان / فرّان / محاسب' : 'Baker / Cashier'}
                    />
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'نظام الأجر' : 'Salary Type'}>
                    <SelectInput
                      value={empSalaryType}
                      onChange={(e) => setEmpSalaryType(e.target.value as SalaryType)}
                    >
                      <option value="daily">{isArabic ? 'يومي' : 'Daily'}</option>
                      <option value="per_shift">{isArabic ? 'بالوردية' : 'Per Shift'}</option>
                      <option value="weekly">{isArabic ? 'أسبوعي' : 'Weekly'}</option>
                      <option value="monthly">{isArabic ? 'شهري' : 'Monthly'}</option>
                    </SelectInput>
                  </FieldWrapper>
                  <FieldWrapper label={isArabic ? 'الأجر الأساسي (SDG)' : 'Base Rate (SDG)'}>
                    <TextInput
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={empBaseRate}
                      onChange={(e) => setEmpBaseRate(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </FieldWrapper>
                </div>
                <FieldWrapper label={isArabic ? 'الهاتف' : 'Phone'}>
                  <TextInput
                    value={empPhone}
                    onChange={(e) => setEmpPhone(e.target.value)}
                    placeholder="+249..."
                    dir="ltr"
                  />
                </FieldWrapper>
                <Button type="submit" disabled={busy}>
                  <Plus className="h-4 w-4" />
                  {isArabic ? 'حفظ الموظف' : 'Add Employee'}
                </Button>
              </form>
            </Card>
          )}

          <Card title={isArabic ? 'فريق عمل الفرع' : 'Branch Staff'} noPadding>
            {employees.length === 0 ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'لا يوجد موظفون مسجلون في هذا الفرع بعد.' : 'No staff registered yet.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--bm-border-subtle)] text-sm">
                {employees.map((emp) => (
                  <div
                    key={emp.id}
                    className="flex items-center justify-between px-5 py-3 transition-colors hover:bg-[var(--bm-surface-subtle)]"
                  >
                    <div>
                      <p className="font-semibold text-[var(--bm-fg)]">{emp.full_name}</p>
                      <p className="text-xs text-[var(--bm-fg-muted)]">
                        {emp.job_title} · {emp.salary_type}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-[var(--bm-fg)] tabular-nums">
                      {formatSdg(emp.base_rate)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title={isArabic ? 'سجل صرفيات الأجور والرواتب' : 'Payroll Disbursement History'} noPadding>
            {employeePayments.length === 0 ? (
              <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
                {isArabic ? 'لا توجد صرفيات أجور بعد.' : 'No payroll disbursements yet.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--bm-border-subtle)] text-xs tabular-nums">
                {employeePayments.map((ep) => (
                  <div
                    key={ep.id}
                    className="flex items-center justify-between px-5 py-3 transition-colors hover:bg-[var(--bm-surface-subtle)]"
                  >
                    <div>
                      <p className="font-semibold text-[var(--bm-fg)]">
                        {empMap.get(ep.employee_id)?.full_name ?? ep.employee_id}
                      </p>
                      <p className="mt-0.5 text-[var(--bm-fg-muted)]">
                        {ep.payment_type} · {ep.payment_source} ·{' '}
                        {formatKhartoumDateTime(ep.paid_at, locale)}
                      </p>
                    </div>
                    <strong className="font-mono text-sm text-[var(--bm-fg)]">
                      {formatSdg(ep.amount)}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
