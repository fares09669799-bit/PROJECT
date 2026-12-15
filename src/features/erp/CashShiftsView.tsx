import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  CloudOff,
  Lock,
  RotateCcw,
  ShieldAlert,
  Unlock,
  X,
} from 'lucide-react';
import { BranchSelector } from '../../components/erp/BranchSelector';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, SelectInput, TextInput } from '../../components/ui/Field';
import { KpiCard } from '../../components/ui/KpiCard';
import {
  computeCashShiftVariance,
  computeExpectedCashFromLedger,
  round2,
} from '../../domain/erpMath';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { useAuth } from '../../services/auth/useAuth';
import {
  closeCashSession,
  decideApproval,
  fetchPosContext,
  listApprovals,
  listCashHandovers,
  listCashSessions,
  listCashTransactions,
  listSales,
  openCashSession,
  recordCashHandover,
  recordCustomerCreditReceipt,
  rejectCashEvent,
  shouldUseSandbox,
} from '../../services/erp/erpService';
import {
  closeShiftOffline,
  mergeSalesWithLocal,
  mergeSessionsWithLocal,
  openShiftOffline,
  recordCreditReceiptOffline,
  recordHandoverOffline,
} from '../../services/offline/offlineOperations';
import { outboxService, subscribeOutboxChanges } from '../../services/offline/outbox';
import type { BranchRow } from '../../types/auth';
import type { AppLocale } from '../../types/common';
import type {
  ApprovalRow,
  CashHandoverRow,
  CashSessionRow,
  CashTransactionRow,
  HandoverType,
  SaleWithItems,
} from '../../types/erp';
import { formatSdg } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface CashShiftsViewProps {
  locale: AppLocale;
}

export function CashShiftsView({ locale }: CashShiftsViewProps) {
  const isArabic = locale === 'ar';
  const networkStatus = useNetworkStatus();
  const { status, access, offlineEnvelope, hasPermission } = useAuth();
  const isOfflineUnlocked = status === 'offline_unlocked';
  const isOfflineMode = isOfflineUnlocked || !networkStatus.isEffectiveOnline;

  const organizationId = isOfflineUnlocked
    ? (offlineEnvelope?.organization_id ?? '')
    : (access?.activeOrganization?.id ?? '');
  const userId = isOfflineUnlocked
    ? (offlineEnvelope?.user_id ?? '')
    : (access?.userId ?? '');

  const branches = useMemo<BranchRow[]>(() => {
    if (access?.accessibleBranches && access.accessibleBranches.length > 0) {
      return access.accessibleBranches;
    }
    if (offlineEnvelope?.branch_id) {
      return [
        {
          id: offlineEnvelope.branch_id,
          organization_id: offlineEnvelope.organization_id,
          bakery_id: '',
          code: 'BR',
          name: offlineEnvelope.branch_name ?? 'الفرع المحلي',
          address: null,
          manager_name: null,
          phone: null,
          status: 'active',
          working_hours: {},
          created_at: offlineEnvelope.provisioned_at,
          updated_at: offlineEnvelope.provisioned_at,
        },
      ];
    }
    return [];
  }, [access?.accessibleBranches, offlineEnvelope]);

  const [selectedBranchId, setSelectedBranchId] = useState(branches[0]?.id ?? '');
  const activeBranchId = branches.some((b) => b.id === selectedBranchId)
    ? selectedBranchId
    : (branches[0]?.id ?? '');
  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? null;

  const [sessions, setSessions] = useState<CashSessionRow[]>([]);
  const [transactions, setTransactions] = useState<CashTransactionRow[]>([]);
  const [handovers, setHandovers] = useState<CashHandoverRow[]>([]);
  const [sales, setSales] = useState<SaleWithItems[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [defaultDeviceId, setDefaultDeviceId] = useState<string | null>(
    offlineEnvelope?.device_id ?? null,
  );
  const [varianceThreshold, setVarianceThreshold] = useState<number>(5000);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const [openingCash, setOpeningCash] = useState('10000');
  const [actualCash, setActualCash] = useState('');
  const [closeReason, setCloseReason] = useState('');

  const [handoverAmount, setHandoverAmount] = useState('');
  const [handoverType, setHandoverType] = useState<HandoverType>('safe_drop');
  const [handoverNotes, setHandoverNotes] = useState('');

  const [creditSaleId, setCreditSaleId] = useState('');
  const [creditMethod, setCreditMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const [creditAmount, setCreditAmount] = useState('');

  const canApproveShift = hasPermission('shift:approve');

  const refreshData = useCallback(async () => {
    if (!organizationId || !activeBranchId) return;
    setLoading(true);
    try {
      const [localSessions, localSales] = await Promise.all([
        outboxService.listLocalSessions(activeBranchId),
        outboxService.listLocalSales(activeBranchId),
      ]);
      if (!isOfflineMode) {
        const [sess, txs, hds, sls, apps, posCtx] = await Promise.all([
          listCashSessions(organizationId, activeBranchId),
          listCashTransactions(organizationId, activeBranchId),
          listCashHandovers(organizationId, activeBranchId),
          listSales(organizationId, activeBranchId),
          listApprovals(organizationId, activeBranchId),
          fetchPosContext(organizationId, activeBranchId),
        ]);
        setSessions(mergeSessionsWithLocal(sess, localSessions));
        setTransactions(txs);
        setHandovers(hds);
        setSales(mergeSalesWithLocal(sls, localSales));
        setApprovals(apps);
        setDefaultDeviceId(posCtx.devices[0]?.id ?? offlineEnvelope?.device_id ?? null);
        setVarianceThreshold(posCtx.cashVarianceApprovalThreshold);

        void outboxService.cacheServerSessionsSnapshot(sess);
        void outboxService.cacheServerSalesSnapshot(sls);
      } else {
        const cached = await outboxService.loadPosCacheSnapshot(activeBranchId);
        if (cached?.device_id) {
          setDefaultDeviceId(cached.device_id);
        }
        setSessions((prev) => mergeSessionsWithLocal(prev, localSessions));
        setSales((prev) => mergeSalesWithLocal(prev, localSales));
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر تحميل بيانات الصندوق.'
              : 'Failed to load cash data.',
      });
    } finally {
      setLoading(false);
    }
  }, [organizationId, activeBranchId, isOfflineMode, offlineEnvelope, isArabic]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void refreshData();
    });
    const unsub = subscribeOutboxChanges(() => {
      if (active) void refreshData();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [refreshData]);

  const openSession = useMemo(
    () => sessions.find((s) => s.status === 'open') ?? null,
    [sessions],
  );

  const openSessionTxs = useMemo(
    () => (openSession ? transactions.filter((t) => t.cash_session_id === openSession.id) : []),
    [openSession, transactions],
  );

  const expectedCash = useMemo(() => {
    if (!openSession) return 0;
    return computeExpectedCashFromLedger(
      openSessionTxs.map((t) => ({ direction: t.direction, amount: Number(t.amount) })),
    );
  }, [openSession, openSessionTxs]);

  const sessionBankTransfersTotal = useMemo(() => {
    if (!openSession) return 0;
    return round2(
      sales
        .filter((s) => s.cash_session_id === openSession.id && !s.is_voided)
        .reduce((sum, s) => sum + Number(s.bank_transfer_amount), 0),
    );
  }, [openSession, sales]);

  const liveCloseVariance = useMemo(() => {
    if (!openSession || actualCash === '') return null;
    return computeCashShiftVariance(expectedCash, Number(actualCash) || 0, varianceThreshold);
  }, [openSession, expectedCash, actualCash, varianceThreshold]);

  const openCreditSales = useMemo(
    () =>
      sales.filter(
        (s) =>
          !s.is_voided &&
          Number(s.remaining_amount) - Number(s.collected_credit_amount ?? 0) > 0.005,
      ),
    [sales],
  );

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'pending'),
    [approvals],
  );

  const resolveDeviceId = () => {
    const resolved =
      defaultDeviceId ??
      offlineEnvelope?.device_id ??
      (shouldUseSandbox() ? '01950000-0000-7000-8000-000000000301' : null);
    if (!resolved) {
      throw new Error(
        isArabic
          ? 'يلزم تسجيل/تهيئة جهاز POS أولاً من شاشة تهيئة الأجهزة قبل تنفيذ العمليات دون إنترنت.'
          : 'Device provisioning is required before executing offline cash operations.',
      );
    }
    return resolved;
  };

  const handleOpenShift = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch) return;
    setFeedback(null);
    setBusy(true);
    try {
      if (isOfflineMode) {
        const localShift = await openShiftOffline({
          organizationId,
          bakeryId: activeBranch.bakery_id,
          branchId: activeBranch.id,
          branchCode: activeBranch.code,
          userId,
          deviceId: resolveDeviceId(),
          openingCash: Number(openingCash) || 0,
        });
        setFeedback({
          tone: 'success',
          text: isArabic
            ? `تم فتح الوردية ${localShift.session_number} محلياً دون إنترنت (بانتظار المزامنة).`
            : `Shift ${localShift.session_number} opened offline (pending sync).`,
        });
      } else {
        await openCashSession({
          organizationId,
          branchId: activeBranch.id,
          branchCode: activeBranch.code,
          deviceId: defaultDeviceId,
          openingCash: Number(openingCash) || 0,
        });
        setFeedback({
          tone: 'success',
          text: isArabic
            ? 'تم فتح الوردية وقيد الرصيد الافتتاحي في دفتر الصندوق.'
            : 'Cash shift opened.',
        });
      }
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر فتح الوردية.'
              : 'Failed to open shift.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCloseShift = async (e: FormEvent) => {
    e.preventDefault();
    if (!openSession || !activeBranch) return;
    setFeedback(null);
    setBusy(true);
    try {
      if (isOfflineMode) {
        await closeShiftOffline({
          session: openSession,
          organizationId,
          bakeryId: activeBranch.bakery_id,
          branchId: activeBranch.id,
          userId,
          deviceId: resolveDeviceId(),
          actualCash: Number(actualCash) || 0,
          expectedCash,
          reason: closeReason,
        });
        setActualCash('');
        setCloseReason('');
        setFeedback({
          tone: 'success',
          text: isArabic
            ? 'تم إغلاق الوردية محلياً (بانتظار الاعتماد والمزامنة). يمكنك الآن فتح الوردية التالية مباشرة دون انتظار الإنترنت.'
            : 'Shift closed offline (pending approval & sync). You may now open the next shift immediately.',
        });
      } else {
        const shiftStatus = await closeCashSession({
          sessionId: openSession.id,
          actualCash: Number(actualCash) || 0,
          reason: closeReason,
        });
        setActualCash('');
        setCloseReason('');
        setFeedback({
          tone: 'success',
          text:
            shiftStatus === 'pending_approval'
              ? isArabic
                ? 'تم إغلاق الوردية وتحويلها للموافقة الإدارية بسبب وجود فرق نقدي (عجز/زيادة).'
                : 'Shift closed and flagged for approval due to cash variance.'
              : isArabic
                ? 'تم إغلاق الوردية ومطابقة الصندوق بنجاح.'
                : 'Cash shift closed and balanced.',
        });
      }
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر إغلاق الوردية.'
              : 'Failed to close shift.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleHandover = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !openSession) return;
    setFeedback(null);
    setBusy(true);
    try {
      if (isOfflineMode) {
        await recordHandoverOffline({
          organizationId,
          bakeryId: activeBranch.bakery_id,
          branchId: activeBranch.id,
          userId,
          deviceId: resolveDeviceId(),
          cashSessionId: openSession.id,
          amount: Number(handoverAmount) || 0,
          handoverType,
          notes: handoverNotes,
        });
        setHandoverAmount('');
        setHandoverNotes('');
        setFeedback({
          tone: 'success',
          text: isArabic
            ? 'تم حفظ توريد النقدية محلياً في طابور المزامنة.'
            : 'Cash handover queued locally for sync.',
        });
      } else {
        await recordCashHandover({
          organizationId,
          branchId: activeBranch.id,
          cashSessionId: openSession.id,
          amount: Number(handoverAmount) || 0,
          handoverType,
          notes: handoverNotes,
        });
        setHandoverAmount('');
        setHandoverNotes('');
        setFeedback({
          tone: 'success',
          text: isArabic
            ? 'تم قيد تسليم/توريد النقدية وخصمها من رصيد الصندوق المتوقع.'
            : 'Cash handover recorded.',
        });
      }
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر تسجيل التسليم.'
              : 'Handover failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRejectHandover = async (handover: CashHandoverRow) => {
    setFeedback(null);
    setBusy(true);
    try {
      await rejectCashEvent(
        'cash_handovers',
        handover.id,
        isArabic ? 'رفض إداري وقيد عكسي لإرجاع المبلغ للصندوق' : 'Manager rejection reversal',
      );
      setFeedback({
        tone: 'success',
        text: isArabic
          ? `تم رفض التسليم (${formatSdg(handover.amount)}) وإضافة قيد عكسي (reversal) يعيد المبلغ للصندوق.`
          : 'Handover rejected and reversal entry appended.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error ? err.message : isArabic ? 'تعذر عكس القيد.' : 'Reversal failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCollectCredit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !creditSaleId) return;
    setFeedback(null);
    if (creditMethod === 'cash' && !openSession) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'يلزم وجود وردية صندوق مفتوحة لتحصيل الآجل نقداً.'
          : 'Open a cash shift to collect credit in cash.',
      });
      return;
    }
    setBusy(true);
    try {
      if (isOfflineMode) {
        await recordCreditReceiptOffline({
          organizationId,
          bakeryId: activeBranch.bakery_id,
          branchId: activeBranch.id,
          userId,
          deviceId: resolveDeviceId(),
          saleId: creditSaleId,
          cashSessionId: creditMethod === 'cash' ? (openSession?.id ?? null) : null,
          paymentMethod: creditMethod,
          amount: Number(creditAmount) || 0,
        });
        setCreditAmount('');
        setCreditSaleId('');
        setFeedback({
          tone: 'success',
          text: isArabic
            ? 'تم حفظ تحصيل الآجل محلياً في طابور المزامنة.'
            : 'Credit receipt queued locally for sync.',
        });
      } else {
        await recordCustomerCreditReceipt({
          organizationId,
          branchId: activeBranch.id,
          saleId: creditSaleId,
          cashSessionId: creditMethod === 'cash' ? (openSession?.id ?? null) : null,
          paymentMethod: creditMethod,
          amount: Number(creditAmount) || 0,
        });
        setCreditAmount('');
        setCreditSaleId('');
        setFeedback({
          tone: 'success',
          text:
            creditMethod === 'cash'
              ? isArabic
                ? 'تم تحصيل الآجل نقداً وإضافته لرصيد الصندوق.'
                : 'Credit collected in cash and added to drawer.'
              : isArabic
                ? 'تم تحصيل الآجل عبر التحويل البنكي (بنكك) بدون التأثير على الصندوق النقدي.'
                : 'Credit collected via bank transfer (cash drawer unchanged).',
        });
      }
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر تحصيل الآجل.'
              : 'Credit collection failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDecideApproval = async (approval: ApprovalRow, decision: 'approved' | 'rejected') => {
    setFeedback(null);
    setBusy(true);
    try {
      await decideApproval(approval.id, decision);
      setFeedback({
        tone: 'success',
        text:
          decision === 'approved'
            ? isArabic
              ? 'تم اعتماد الطلب وتحديث القيود المرتبطة.'
              : 'Approval granted.'
            : isArabic
              ? 'تم رفض الطلب.'
              : 'Approval rejected.',
      });
      await refreshData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isArabic
              ? 'تعذر معالجة الموافقة.'
              : 'Decision failed.',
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
          openSession ? (
            <Badge tone="success" dot>
              <Clock aria-hidden="true" className="h-3 w-3" />
              {isArabic
                ? `وردية مفتوحة: ${openSession.session_number}`
                : `Open Shift: ${openSession.session_number}`}
            </Badge>
          ) : (
            <Badge tone="neutral">
              {isArabic ? 'لا توجد وردية مفتوحة' : 'No open shift'}
            </Badge>
          )
        }
      />

      {isOfflineMode && (
        <AlertBanner tone="warning">
          <span className="inline-flex items-center gap-2 font-medium">
            <CloudOff aria-hidden="true" className="h-4 w-4 shrink-0" />
            {isArabic
              ? 'وضع الصندوق المحلي (Offline Shift Chaining): يمكنك إغلاق الوردية الحالية وفتح الوردية التالية مباشرة دون إنترنت.'
              : 'Offline Shift Chaining active: you can close the current shift and immediately open the next shift offline.'}
          </span>
        </AlertBanner>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label={isArabic ? 'الرصيد الافتتاحي للوردية' : 'Shift Opening Cash'}
          value={formatSdg(openSession?.opening_cash ?? 0)}
          tone="neutral"
        />
        <KpiCard
          highlight
          label={isArabic ? 'النقد المتوقع بالصندوق' : 'Expected Drawer Cash'}
          value={formatSdg(expectedCash)}
          tone="accent"
        />
        <KpiCard
          label={isArabic ? 'تحويلات بنكك (خارج الصندوق)' : 'Bank Transfers (Non-Cash)'}
          value={formatSdg(sessionBankTransfersTotal)}
          tone="neutral"
        />
        <KpiCard
          label={isArabic ? 'طلبات موافقة معلّقة' : 'Pending Approvals'}
          value={pendingApprovals.length}
          tone={pendingApprovals.length > 0 ? 'warning' : 'neutral'}
        />
      </div>

      {feedback && (
        <AlertBanner tone={feedback.tone === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </AlertBanner>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {!openSession ? (
          <Card
            title={isArabic ? 'فتح وردية صندوق جديدة' : 'Open New Cash Shift'}
            subtitle={
              isArabic
                ? 'لا يمكن البيع في نقطة البيع أو تسجيل صرف نقدي بدون وردية مفتوحة.'
                : 'POS sales and cash disbursements require an open shift.'
            }
          >
            <form onSubmit={(e) => void handleOpenShift(e)} className="space-y-4">
              <FieldWrapper
                label={isArabic ? 'عهدة الافتتاح النقدية (SDG)' : 'Opening Cash Float (SDG)'}
              >
                <TextInput
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                />
              </FieldWrapper>
              <Button type="submit" disabled={busy}>
                <Unlock aria-hidden="true" className="h-4 w-4" />
                {isArabic ? 'فتح الوردية الآن' : 'Open Shift'}
              </Button>
            </form>
          </Card>
        ) : (
          <Card
            title={
              isArabic
                ? `إغلاق ومطابقة الوردية (${openSession.session_number})`
                : `Close & Reconcile (${openSession.session_number})`
            }
            subtitle={
              isArabic
                ? 'التحويلات البنكية (بنكك) مفصولة بالكامل ولا تدخل في حساب النقد المتوقع بالصندوق.'
                : 'Bank transfers are strictly excluded from expected cash drawer reconciliation.'
            }
          >
            <form onSubmit={(e) => void handleCloseShift(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldWrapper
                  label={
                    isArabic ? 'النقد الفعلي المعدود بالصندوق (SDG)' : 'Actual Counted Cash (SDG)'
                  }
                >
                  <TextInput
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={actualCash}
                    onChange={(e) => setActualCash(e.target.value)}
                    placeholder={String(expectedCash)}
                  />
                </FieldWrapper>
                <FieldWrapper label={isArabic ? 'ملاحظات الإغلاق / سبب الفرق' : 'Variance Reason'}>
                  <TextInput
                    value={closeReason}
                    onChange={(e) => setCloseReason(e.target.value)}
                    placeholder={isArabic ? 'اختياري عند المطابقة' : 'Optional if balanced'}
                  />
                </FieldWrapper>
              </div>
              {liveCloseVariance && (
                <div className="rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-subtle)] px-3.5 py-2.5 text-xs tabular-nums">
                  <span className="text-[var(--bm-fg-muted)]">
                    {isArabic ? 'الفرق المتوقع:' : 'Variance:'}
                  </span>{' '}
                  <strong
                    className={`font-mono ${
                      liveCloseVariance.varianceSdg === 0
                        ? 'text-[var(--bm-success-fg)]'
                        : liveCloseVariance.varianceSdg < 0
                          ? 'text-[var(--bm-danger-fg)]'
                          : 'text-[var(--bm-warning-fg)]'
                    }`}
                  >
                    {liveCloseVariance.varianceSdg > 0 ? '+' : ''}
                    {formatSdg(liveCloseVariance.varianceSdg)}
                  </strong>
                  {liveCloseVariance.exceedsThreshold && (
                    <span className="ms-2 font-medium text-[var(--bm-warning-fg)]">
                      ({isArabic ? 'سيتطلب موافقة إدارية' : 'Requires approval'})
                    </span>
                  )}
                </div>
              )}
              <Button type="submit" disabled={busy}>
                <Lock aria-hidden="true" className="h-4 w-4" />
                {isArabic ? 'إغلاق الوردية' : 'Close Shift'}
              </Button>
            </form>
          </Card>
        )}

        <Card
          title={isArabic ? 'تسليمات وتوريدات النقدية (Handovers)' : 'Cash Handovers'}
          subtitle={
            isArabic
              ? 'إيداع بالخزنة أو تسليم للمدير؛ يمكن رفض التسليم لاحقاً عبر قيد عكسي بدون حذف.'
              : 'Safe drops and manager collections; rejections append an immutable reversal entry.'
          }
        >
          <form onSubmit={(e) => void handleHandover(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldWrapper label={isArabic ? 'نوع التسليم' : 'Handover Type'}>
                <SelectInput
                  value={handoverType}
                  onChange={(e) => setHandoverType(e.target.value as HandoverType)}
                >
                  <option value="safe_drop">{isArabic ? 'توريد للخزينة' : 'Safe Drop'}</option>
                  <option value="manager_collection">
                    {isArabic ? 'تسليم لمدير المخبز' : 'Manager Collection'}
                  </option>
                  <option value="bank_deposit">{isArabic ? 'إيداع بنكي' : 'Bank Deposit'}</option>
                </SelectInput>
              </FieldWrapper>
              <FieldWrapper label={isArabic ? 'المبلغ (SDG)' : 'Amount (SDG)'}>
                <TextInput
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={handoverAmount}
                  onChange={(e) => setHandoverAmount(e.target.value)}
                  placeholder="5000"
                />
              </FieldWrapper>
            </div>
            <FieldWrapper label={isArabic ? 'ملاحظات' : 'Notes'}>
              <TextInput
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder={isArabic ? 'اسم المستلم أو رقم الإيصال' : 'Receiver or ref'}
              />
            </FieldWrapper>
            <Button type="submit" disabled={busy || !openSession}>
              {isArabic ? 'تسجيل توريد نقدي' : 'Record Handover'}
            </Button>
          </form>

          {handovers.length > 0 && (
            <div className="mt-5 divide-y divide-[var(--bm-border-subtle)] border-t border-[var(--bm-border-subtle)] pt-3">
              {handovers.slice(0, 6).map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--bm-fg)] tabular-nums">
                      {formatSdg(h.amount)}
                    </span>
                    <span className="text-[var(--bm-fg-muted)]">{h.handover_type}</span>
                    <Badge tone={h.status === 'rejected' ? 'danger' : 'success'}>
                      {h.status === 'rejected'
                        ? isArabic
                          ? 'مرفوض (معكوس)'
                          : 'Reversed'
                        : isArabic
                          ? 'مقيد'
                          : h.status}
                    </Badge>
                  </div>
                  {h.status !== 'rejected' && canApproveShift && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleRejectHandover(h)}
                    >
                      <RotateCcw
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--bm-danger-fg)]"
                      />
                      {isArabic ? 'رفض وعكس القيد' : 'Reject & Reverse'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title={isArabic ? 'تحصيل مبيعات العملاء الآجلة' : 'Collect Customer Credit Sales'}
          subtitle={
            isArabic
              ? 'التحصيل النقدي يُضاف لرصيد الصندوق؛ التحصيل عبر بنكك يُسدد الذمة دون التأثير على النقد بالدرج.'
              : 'Cash collection enters drawer; bank transfer settles credit without touching drawer cash.'
          }
        >
          {openCreditSales.length === 0 ? (
            <p className="text-xs text-[var(--bm-fg-muted)]">
              {isArabic ? 'لا توجد فواتير مبيعات آجلة مفتوحة لهذا الفرع.' : 'No open credit sales.'}
            </p>
          ) : (
            <form onSubmit={(e) => void handleCollectCredit(e)} className="space-y-4">
              <FieldWrapper label={isArabic ? 'فاتورة البيع الآجل' : 'Credit Sale'}>
                <SelectInput
                  required
                  value={creditSaleId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCreditSaleId(id);
                    const found = openCreditSales.find((s) => s.id === id);
                    if (found) {
                      const rem = round2(
                        Number(found.remaining_amount) - Number(found.collected_credit_amount ?? 0),
                      );
                      setCreditAmount(String(rem));
                    }
                  }}
                >
                  <option value="">{isArabic ? 'اختر الفاتورة...' : 'Select sale...'}</option>
                  {openCreditSales.map((s) => {
                    const rem = round2(
                      Number(s.remaining_amount) - Number(s.collected_credit_amount ?? 0),
                    );
                    return (
                      <option key={s.id} value={s.id}>
                        {s.sale_number} — {isArabic ? 'متبقي:' : 'Remaining:'} {formatSdg(rem)}
                      </option>
                    );
                  })}
                </SelectInput>
              </FieldWrapper>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldWrapper label={isArabic ? 'طريقة التحصيل' : 'Collection Method'}>
                  <SelectInput
                    value={creditMethod}
                    onChange={(e) => setCreditMethod(e.target.value as 'cash' | 'bank_transfer')}
                  >
                    <option value="cash">
                      {isArabic ? 'نقدي (يدخل الصندوق)' : 'Cash (Enters Drawer)'}
                    </option>
                    <option value="bank_transfer">
                      {isArabic ? 'تحويل بنكي — بنكك' : 'Bank Transfer'}
                    </option>
                  </SelectInput>
                </FieldWrapper>
                <FieldWrapper label={isArabic ? 'المبلغ المحصل (SDG)' : 'Collected Amount (SDG)'}>
                  <TextInput
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={creditAmount}
                    onChange={(e) => setCreditAmount(e.target.value)}
                  />
                </FieldWrapper>
              </div>
              <Button type="submit" disabled={busy}>
                {isArabic ? 'تأكيد تحصيل الآجل' : 'Record Credit Receipt'}
              </Button>
            </form>
          )}
        </Card>

        <Card
          title={
            isArabic
              ? 'طلبات الموافقات الإدارية (عجز الصندوق / إلغاء فاتورة)'
              : 'Pending Approvals'
          }
        >
          {pendingApprovals.length === 0 ? (
            <p className="text-xs text-[var(--bm-fg-muted)]">
              {isArabic ? 'لا توجد طلبات موافقة معلّقة.' : 'No pending approvals.'}
            </p>
          ) : (
            <div className="space-y-3">
              {pendingApprovals.map((app) => (
                <div
                  key={app.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--bm-warning-border)] bg-[var(--bm-warning-bg)] p-3 text-xs"
                >
                  <div>
                    <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--bm-fg)]">
                      <ShieldAlert
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--bm-warning-fg)]"
                      />
                      {app.approval_type === 'sale_void'
                        ? isArabic
                          ? 'طلب إلغاء فاتورة بيع'
                          : 'Sale Void Request'
                        : isArabic
                          ? 'موافقة فرق صندوق وردية'
                          : 'Cash Variance Approval'}
                    </p>
                    <p className="mt-1 text-[var(--bm-fg-muted)]">
                      {app.decision_notes ?? app.entity_type}
                    </p>
                  </div>
                  {canApproveShift && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleDecideApproval(app, 'approved')}
                      >
                        <Check aria-hidden="true" className="h-3.5 w-3.5" />
                        {isArabic ? 'اعتماد' : 'Approve'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleDecideApproval(app, 'rejected')}
                      >
                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                        {isArabic ? 'رفض' : 'Reject'}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card
        noPadding
        title={isArabic ? 'دفتر حركات الصندوق (Append-Only Ledger)' : 'Immutable Cash Ledger'}
        subtitle={
          isArabic
            ? 'جميع القيود النقدية للوردية لا تُحذف ولا تُعدّل؛ التصحيحات تتم بقيد عكسي.'
            : 'All drawer movements are append-only; corrections are posted as reversals.'
        }
      >
        {loading ? (
          <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
            {isArabic ? 'جاري التحميل…' : 'Loading…'}
          </p>
        ) : transactions.length === 0 ? (
          <p className="p-5 text-xs text-[var(--bm-fg-muted)]">
            {isArabic ? 'لا توجد حركات نقدية مسجلة بعد.' : 'No cash transactions yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="bm-table text-xs">
              <thead>
                <tr>
                  <th className="text-start">{isArabic ? 'نوع القيد' : 'Event'}</th>
                  <th className="text-start">{isArabic ? 'التوقيت' : 'Time'}</th>
                  <th className="text-start">{isArabic ? 'ملاحظات' : 'Notes'}</th>
                  <th className="text-end">{isArabic ? 'المبلغ (SDG)' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {transactions.slice(0, 40).map((tx) => (
                  <tr key={tx.id}>
                    <td className="font-semibold text-[var(--bm-fg)]">
                      <span className="inline-flex items-center gap-1.5">
                        {tx.direction === 'in' ? (
                          <ArrowDownLeft
                            aria-hidden="true"
                            className="h-3.5 w-3.5 text-[var(--bm-success-fg)]"
                          />
                        ) : (
                          <ArrowUpRight
                            aria-hidden="true"
                            className="h-3.5 w-3.5 text-[var(--bm-danger-fg)]"
                          />
                        )}
                        {tx.transaction_type}
                      </span>
                    </td>
                    <td className="text-[var(--bm-fg-muted)]">
                      {formatKhartoumDateTime(tx.created_at, locale)}
                    </td>
                    <td className="text-[var(--bm-fg-muted)]">{tx.notes ?? '—'}</td>
                    <td
                      className={`text-end font-mono font-semibold ${
                        tx.direction === 'in'
                          ? 'text-[var(--bm-success-fg)]'
                          : 'text-[var(--bm-danger-fg)]'
                      }`}
                    >
                      {tx.direction === 'in' ? '+' : '-'}
                      {formatSdg(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
