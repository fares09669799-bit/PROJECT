import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  HardDrive,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FieldWrapper, TextInput } from '../../components/ui/Field';
import { summarizeOutboxCounts } from '../../domain/syncEngine';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { useAuth } from '../../services/auth/useAuth';
import { listSyncConflicts, resolveSyncConflict } from '../../services/erp/erpService';
import { inspectIndexedDbBoundary } from '../../services/offline/indexedDb';
import { setSimulatedOffline } from '../../services/offline/network';
import { loadProvisionedOfflineContext } from '../../services/offline/offlinePin';
import { outboxService, subscribeOutboxChanges } from '../../services/offline/outbox';
import {
  getSyncEngineSnapshot,
  subscribeSyncEngineState,
  syncService,
  type SyncEngineSnapshot,
} from '../../services/offline/sync';
import type { AppLocale } from '../../types/common';
import type {
  ConflictResolutionStatus,
  IndexedDbStatusSnapshot,
  OfflinePosCacheSnapshot,
  OutboxOperationType,
  OutboxRecord,
  SyncConflictRow,
  SyncConflictType,
  SyncHistoryEntry,
  SyncStatus,
} from '../../types/offline';
import type { PwaInstallState } from '../../types/pwa';
import { formatSdg } from '../../utils/currency';
import { formatKhartoumDateTime } from '../../utils/datetime';

interface SyncCenterViewProps {
  locale: AppLocale;
  pwaState: PwaInstallState;
  onReauthenticate: () => void;
}

type SyncTabId = 'outbox' | 'conflicts' | 'readiness';

const OP_LABELS: Record<OutboxOperationType, { ar: string; en: string }> = {
  SHIFT_OPEN: { ar: 'فتح وردية', en: 'Open Shift' },
  SALE_CREATE: { ar: 'فاتورة بيع POS', en: 'POS Sale' },
  CREDIT_RECEIPT: { ar: 'تحصيل آجل', en: 'Credit Receipt' },
  CASH_HANDOVER: { ar: 'تسليم نقدية', en: 'Cash Handover' },
  SHIFT_CLOSE: { ar: 'إغلاق وردية', en: 'Close Shift' },
};

const CONFLICT_LABELS: Record<SyncConflictType, { ar: string; en: string }> = {
  price_mismatch: { ar: 'تعارض تسعير', en: 'Price Mismatch' },
  duplicate_shift_close: { ar: 'إغلاق وردية مكرر', en: 'Duplicate Shift Close' },
  insufficient_stock: { ar: 'نقص مخزون', en: 'Insufficient Stock' },
  device_clock_skew: { ar: 'انحراف ساعة الجهاز', en: 'Device Clock Skew' },
  inactive_branch_or_user: { ar: 'فرع أو مستخدم غير نشط', en: 'Inactive Branch/User' },
  financial_rule_violation: { ar: 'مخالفة قاعدة مالية', en: 'Financial Rule Violation' },
  tampered_payload: { ar: 'اشتباه تعديل حمولة', en: 'Tampered Payload' },
};

const RESOLUTION_LABELS: Record<ConflictResolutionStatus, { ar: string; en: string }> = {
  open: { ar: 'مفتوح', en: 'Open' },
  resolved_accept_client: { ar: 'اعتماد عملية الجهاز', en: 'Accepted Client' },
  resolved_keep_server: { ar: 'إبقاء حالة الخادم', en: 'Kept Server' },
  resolved_manual_adjustment: { ar: 'تسوية يدوية', en: 'Manual Adjustment' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
};

export function SyncCenterView({ locale, pwaState, onReauthenticate }: SyncCenterViewProps) {
  const isArabic = locale === 'ar';
  const networkStatus = useNetworkStatus();
  const { status, access, offlineEnvelope, hasPermission } = useAuth();
  const isOfflineUnlocked = status === 'offline_unlocked';
  const canResolveConflicts = !isOfflineUnlocked && hasPermission('sync:resolve');

  const organizationId = isOfflineUnlocked
    ? (offlineEnvelope?.organization_id ?? '')
    : (access?.activeOrganization?.id ?? '');

  const [activeTab, setActiveTab] = useState<SyncTabId>('outbox');
  const [statusFilter, setStatusFilter] = useState<'All' | SyncStatus>('All');
  const [outboxRows, setOutboxRows] = useState<OutboxRecord[]>([]);
  const [historyRows, setHistoryRows] = useState<SyncHistoryEntry[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflictRow[]>([]);
  const [dbStatus, setDbStatus] = useState<IndexedDbStatusSnapshot | null>(null);
  const [posCache, setPosCache] = useState<OfflinePosCacheSnapshot | null>(null);
  const [provisionedExpiry, setProvisionedExpiry] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncEngineSnapshot>(() => getSyncEngineSnapshot());

  const [notesByConflict, setNotesByConflict] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const loadAllDiagnostics = useCallback(async () => {
    const [ops, hist, dbSnap, cacheSnap, prov, storedSyncAt] = await Promise.all([
      outboxService.listAll(),
      outboxService.listSyncHistory(20),
      inspectIndexedDbBoundary(),
      outboxService.loadPosCacheSnapshot(),
      loadProvisionedOfflineContext(),
      outboxService.getLastSyncAt(),
    ]);

    setOutboxRows(ops);
    setHistoryRows(hist);
    setDbStatus(dbSnap);
    setPosCache(cacheSnap);
    setProvisionedExpiry(prov.envelope?.offline_expires_at ?? null);
    setLastSyncAt(storedSyncAt);

    if (organizationId && networkStatus.isEffectiveOnline && !isOfflineUnlocked) {
      try {
        const serverConflicts = await listSyncConflicts(organizationId);
        setConflicts(serverConflicts);
      } catch {
        // Keep previously loaded conflicts if unreachable
      }
    }
  }, [organizationId, networkStatus.isEffectiveOnline, isOfflineUnlocked]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadAllDiagnostics();
    });
    const unsubOutbox = subscribeOutboxChanges(() => {
      if (active) void loadAllDiagnostics();
    });
    const unsubEngine = subscribeSyncEngineState((next) => {
      if (active) {
        setSyncState(next);
        if (next.lastSyncAt) {
          setLastSyncAt(next.lastSyncAt);
        }
      }
    });
    return () => {
      active = false;
      unsubOutbox();
      unsubEngine();
    };
  }, [loadAllDiagnostics]);

  const counts = useMemo(() => summarizeOutboxCounts(outboxRows), [outboxRows]);
  const openConflictsCount = useMemo(
    () => conflicts.filter((c) => c.status === 'open').length,
    [conflicts],
  );

  const filteredOutbox = useMemo(() => {
    const sorted = [...outboxRows].sort((a, b) => b.local_seq - a.local_seq);
    if (statusFilter === 'All') return sorted;
    return sorted.filter((row) => row.sync_status === statusFilter);
  }, [outboxRows, statusFilter]);

  const handleSyncNow = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const result = await syncService.syncPendingBatch({
        trigger: 'manual',
        forceRetryFailed: true,
      });

      if (result.skippedReason === 'offline') {
        setFeedback({
          tone: 'error',
          text: isArabic
            ? 'الجهاز غير متصل بالإنترنت حالياً. أعد الاتصال أولاً ثم اضغط «مزامنة الآن».'
            : 'Device is currently offline. Reconnect first, then tap Sync Now.',
        });
      } else if (result.authRequired) {
        setFeedback({
          tone: 'error',
          text:
            result.errorMessage ??
            (isArabic
              ? 'انتهت جلسة المصادقة. أعد تسجيل الدخول لمواصلة المزامنة دون فقدان أي بيانات.'
              : 'Authentication expired. Sign in again to resume sync without losing data.'),
        });
      } else if (result.skippedReason === 'empty') {
        setFeedback({
          tone: 'success',
          text: isArabic
            ? 'لا توجد عمليات محلية بانتظار الرفع. تم تحديث نبض اتصال الجهاز بنجاح.'
            : 'Queue is empty. Device heartbeat refreshed.',
        });
      } else if (result.conflictCount > 0) {
        setFeedback({
          tone: 'error',
          text: isArabic
            ? `تمت مزامنة ${result.syncedCount + result.alreadySyncedCount} عملية، وتم عزل ${result.conflictCount} عملية في قائمة التعارضات.`
            : `Synced ${result.syncedCount + result.alreadySyncedCount} operations; ${result.conflictCount} isolated to Conflicts.`,
        });
      } else {
        setFeedback({
          tone: 'success',
          text: isArabic
            ? `تمت مزامنة ${result.syncedCount} عملية جديدة (${result.alreadySyncedCount} مطابقة مسبقاً) بنجاح.`
            : `Synced ${result.syncedCount} new operations (${result.alreadySyncedCount} already synced).`,
        });
      }

      await loadAllDiagnostics();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر تنفيذ المزامنة.' : 'Sync failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverStuck = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const recovered = await syncService.recoverStuckOperations(0);
      setFeedback({
        tone: 'success',
        text:
          recovered > 0
            ? isArabic
              ? `تمت استعادة ${recovered} عملية عالقة إلى حالة الانتظار (Pending).`
              : `Recovered ${recovered} stuck operations back to Pending.`
            : isArabic
              ? 'لا توجد عمليات عالقة في حالة Syncing حالياً.'
              : 'No stuck Syncing operations found.',
      });
      await loadAllDiagnostics();
    } finally {
      setBusy(false);
    }
  };

  const handleEmergencyExport = async () => {
    const exported = await outboxService.exportEmergencyJson({
      device_id: posCache?.device_id ?? offlineEnvelope?.device_id ?? null,
      organization_id: organizationId || null,
    });
    const blob = new Blob([JSON.stringify(exported, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bakemanager-outbox-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setFeedback({
      tone: 'success',
      text: isArabic
        ? `تم تنزيل نسخة احتياطية طارئة لـ ${exported.operations.length} عملية بصيغة JSON.`
        : `Exported emergency JSON backup (${exported.operations.length} operations).`,
    });
  };

  const handleToggleOfflineSimulation = () => {
    const nextOffline = !networkStatus.isSimulatedOffline;
    setSimulatedOffline(nextOffline);
    setFeedback({
      tone: 'success',
      text: nextOffline
        ? isArabic
          ? 'تم تفعيل وضع محاكاة انقطاع الإنترنت — جميع عمليات البيع والورديات ستُحفظ محلياً في IndexedDB.'
          : 'Simulated offline mode enabled — POS & shift operations will queue locally in IndexedDB.'
        : isArabic
          ? 'تمت استعادة الاتصال — يمكنك الآن مزامنة العمليات المحلية مع الخادم.'
          : 'Online mode restored — ready to sync queued operations.',
    });
  };

  const handleResolveConflict = async (
    conflict: SyncConflictRow,
    resolutionStatus: Exclude<ConflictResolutionStatus, 'open'>,
  ) => {
    const note = (notesByConflict[conflict.id] ?? '').trim();
    if (!note) {
      setFeedback({
        tone: 'error',
        text: isArabic
          ? 'يرجى كتابة ملاحظة توضح سبب قرار حل التعارض قبل الاعتماد.'
          : 'Please enter a resolution note explaining your decision.',
      });
      return;
    }

    setFeedback(null);
    setBusy(true);
    try {
      await resolveSyncConflict({
        conflictId: conflict.id,
        resolutionStatus,
        resolutionNotes: note,
      });
      setFeedback({
        tone: 'success',
        text: isArabic
          ? 'تم تسجيل القرار الإداري لحل التعارض بنجاح وتوثيقه في سجل المراجعة.'
          : 'Conflict resolution recorded in audit trail.',
      });
      await loadAllDiagnostics();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : isArabic ? 'تعذر حل التعارض.' : 'Failed to resolve conflict.',
      });
    } finally {
      setBusy(false);
    }
  };

  const formatSyncStatus = (s: SyncStatus) => {
    const map: Record<SyncStatus, { ar: string; en: string; cls: string }> = {
      Pending: { ar: 'قيد الانتظار', en: 'Pending', cls: 'text-amber-800' },
      Syncing: { ar: 'جاري الرفع', en: 'Syncing', cls: 'text-sky-800' },
      Synced: { ar: 'متزامن', en: 'Synced', cls: 'text-emerald-700' },
      Failed: { ar: 'فشل مؤقت', en: 'Failed', cls: 'text-rose-700' },
      Conflict: { ar: 'تعارض', en: 'Conflict', cls: 'text-rose-800' },
    };
    const item = map[s];
    return <span className={`font-semibold ${item.cls}`}>{isArabic ? item.ar : item.en}</span>;
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'عمليات بانتظار المزامنة' : 'Pending Outbox'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-900 tabular-nums">
            {counts.pending + counts.syncing + counts.failed}
          </p>
          <p className="mt-1 text-xs text-stone-500 tabular-nums">
            {isArabic
              ? `انتظار ${counts.pending} · فشل مؤقت ${counts.failed}`
              : `Pending ${counts.pending} · Failed ${counts.failed}`}
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'عمليات متزامنة بالكامل' : 'Synced Operations'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
            {counts.synced}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {lastSyncAt
              ? `${isArabic ? 'آخر مزامنة:' : 'Last sync:'} ${formatKhartoumDateTime(lastSyncAt, locale)}`
              : isArabic
                ? 'لم تُنفذ مزامنة بعد'
                : 'No sync recorded yet'}
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'تعارضات تتطلب قراراً' : 'Open Sync Conflicts'}
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              openConflictsCount > 0 ? 'text-rose-700' : 'text-stone-900'
            }`}
          >
            {openConflictsCount}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {isArabic
              ? `إجمالي السجلات: ${conflicts.length}`
              : `Total records: ${conflicts.length}`}
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-stone-500">
            {isArabic ? 'حماية التخزين الدائم (PWA)' : 'Persistent Storage'}
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-base font-bold text-stone-900">
            <HardDrive className="h-4 w-4 text-amber-800" />
            {dbStatus?.isPersistentStorageGranted
              ? isArabic
                ? 'مفعّل ومحصّن'
                : 'Granted'
              : isArabic
                ? 'متاح (قياسي)'
                : 'Standard'}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {syncState.supportsWebLocks
              ? isArabic
                ? 'قفل Web Locks نشط'
                : 'Web Locks active'
              : isArabic
                ? 'قفل داخلي نشط'
                : 'In-memory lock active'}
          </p>
        </Card>
      </div>

      {/* Auth Required Protection Banner */}
      {syncState.authRequired && (
        <Card className="border-rose-300 bg-rose-50/80">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
              <div>
                <p className="text-sm font-bold text-rose-950">
                  {isArabic
                    ? 'يلزم إعادة تسجيل الدخول لاستكمال المزامنة'
                    : 'Re-authentication Required to Resume Sync'}
                </p>
                <p className="mt-1 text-xs text-rose-800">
                  {isArabic
                    ? 'جميع عملياتك المحلية محفوظة بأمان تام في IndexedDB ولن يُحذف أي سجل. أعد تسجيل الدخول لاستئناف الرفع فوراً.'
                    : 'All local operations remain safely preserved in IndexedDB. Sign in again to resume upload immediately.'}
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={onReauthenticate}>
              {isArabic ? 'إعادة تسجيل الدخول' : 'Sign In Again'}
            </Button>
          </div>
        </Card>
      )}

      {/* Action Control Bar */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              disabled={busy || syncState.isSyncing}
              onClick={() => void handleSyncNow()}
            >
              <RefreshCw
                className={`h-4 w-4 ${syncState.isSyncing ? 'animate-spin' : ''}`}
              />
              {syncState.isSyncing
                ? isArabic
                  ? 'جاري المزامنة...'
                  : 'Syncing...'
                : isArabic
                  ? 'مزامنة الآن'
                  : 'Sync Now'}
            </Button>

            <Button
              type="button"
              variant="secondary"
              disabled={busy || syncState.isSyncing}
              onClick={() => void handleRecoverStuck()}
            >
              <RotateCcw className="h-4 w-4" />
              {isArabic ? 'استعادة العالقة' : 'Recover Stuck'}
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleEmergencyExport()}
            >
              <Download className="h-4 w-4" />
              {isArabic ? 'تصدير طارئ JSON' : 'Emergency JSON'}
            </Button>
          </div>

          <Button
            type="button"
            variant={networkStatus.isSimulatedOffline ? 'primary' : 'secondary'}
            onClick={handleToggleOfflineSimulation}
          >
            {networkStatus.isSimulatedOffline ? (
              <>
                <Wifi className="h-4 w-4" />
                {isArabic ? 'استعادة الاتصال الآن' : 'Restore Online Mode'}
              </>
            ) : (
              <>
                <WifiOff className="h-4 w-4" />
                {isArabic ? 'محاكاة انقطاع الإنترنت' : 'Simulate Offline Mode'}
              </>
            )}
          </Button>
        </div>
      </Card>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        {(
          [
            {
              id: 'outbox',
              ar: `طابور المزامنة (${outboxRows.length})`,
              en: `Outbox Queue (${outboxRows.length})`,
              icon: Database,
            },
            {
              id: 'conflicts',
              ar: `التعارضات (${openConflictsCount})`,
              en: `Conflicts (${openConflictsCount})`,
              icon: ShieldAlert,
            },
            {
              id: 'readiness',
              ar: 'جاهزية الجهاز والتطبيق',
              en: 'Device & PWA Readiness',
              icon: Smartphone,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors ${
                active
                  ? 'bg-amber-800 text-white'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{isArabic ? tab.ar : tab.en}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OUTBOX QUEUE & SYNC HISTORY */}
      {activeTab === 'outbox' && (
        <div className="space-y-6">
          <Card
            title={isArabic ? 'طابور العمليات المحلي (IndexedDB Outbox)' : 'Local Outbox Queue'}
            subtitle={
              isArabic
                ? 'تُرفع العمليات بالترتيب السببي (local_seq) في دفعات بحد أقصى 50 عملية مع ضمان عدم التكرار.'
                : 'Operations upload in strict causal local_seq order in chunks of 50 with full idempotency.'
            }
          >
            <div className="mb-4 flex flex-wrap gap-2">
              {(['All', 'Pending', 'Syncing', 'Synced', 'Failed', 'Conflict'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      statusFilter === st
                        ? 'border-amber-800 bg-amber-800 text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {st === 'All' ? (isArabic ? 'الكل' : 'All') : st}
                  </button>
                ),
              )}
            </div>

            {filteredOutbox.length === 0 ? (
              <p className="py-4 text-xs text-stone-500">
                {isArabic
                  ? 'لا توجد عمليات محلية مطابقة للتصفية الحالية.'
                  : 'No local outbox operations match this filter.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pe-3 text-start font-semibold">#Seq</th>
                      <th className="py-2 pe-3 text-start font-semibold">
                        {isArabic ? 'العملية' : 'Operation'}
                      </th>
                      <th className="py-2 pe-3 text-start font-semibold">
                        {isArabic ? 'الوقت المحلي' : 'Local Time'}
                      </th>
                      <th className="py-2 pe-3 text-start font-semibold">
                        {isArabic ? 'الحالة' : 'Status'}
                      </th>
                      <th className="py-2 pe-3 text-end font-semibold">
                        {isArabic ? 'المحاولات' : 'Retries'}
                      </th>
                      <th className="py-2 text-start font-semibold">
                        {isArabic ? 'التفاصيل' : 'Details'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {filteredOutbox.map((row) => (
                      <tr key={row.operation_uuid}>
                        <td className="py-2.5 pe-3 font-mono font-bold text-stone-900">
                          #{row.local_seq}
                        </td>
                        <td className="py-2.5 pe-3 font-semibold text-stone-900">
                          {isArabic
                            ? OP_LABELS[row.operation_type].ar
                            : OP_LABELS[row.operation_type].en}
                        </td>
                        <td className="py-2.5 pe-3 text-stone-600">
                          {formatKhartoumDateTime(row.local_timestamp, locale)}
                        </td>
                        <td className="py-2.5 pe-3">{formatSyncStatus(row.sync_status)}</td>
                        <td className="py-2.5 pe-3 text-end text-stone-700">{row.retry_count}</td>
                        <td className="py-2.5 text-stone-600">
                          {row.last_error ? (
                            <span className="text-rose-700">{row.last_error}</span>
                          ) : (
                            <span className="font-mono text-[11px] text-stone-400">
                              {row.operation_uuid.slice(0, 14)}...
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title={isArabic ? 'سجل دورات المزامنة (Sync History)' : 'Sync Run History'}
            subtitle={
              isArabic
                ? 'آخر 20 دورة مزامنة محلية على هذا الجهاز.'
                : 'Last 20 sync batches executed on this device.'
            }
          >
            {historyRows.length === 0 ? (
              <p className="py-3 text-xs text-stone-500">
                {isArabic ? 'لا توجد دورات مزامنة مسجلة بعد.' : 'No sync runs recorded yet.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {historyRows.map((entry) => (
                  <div
                    key={entry.sync_run_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <History className="h-4 w-4 shrink-0 text-amber-800" />
                      <div>
                        <p className="font-semibold text-stone-900">{entry.message}</p>
                        <p className="text-[11px] text-stone-500">
                          {formatKhartoumDateTime(entry.completed_at, locale)} · {entry.trigger}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums text-[11px] font-semibold">
                      <span className="text-emerald-700">
                        {isArabic ? `تم: ${entry.synced_count}` : `Synced: ${entry.synced_count}`}
                      </span>
                      {entry.already_synced_count > 0 && (
                        <span className="text-stone-600">
                          {isArabic
                            ? `مطابق: ${entry.already_synced_count}`
                            : `Dup: ${entry.already_synced_count}`}
                        </span>
                      )}
                      {entry.conflict_count > 0 && (
                        <span className="text-rose-700">
                          {isArabic
                            ? `تعارض: ${entry.conflict_count}`
                            : `Conflicts: ${entry.conflict_count}`}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: SYNC CONFLICTS QUEUE */}
      {activeTab === 'conflicts' && (
        <div className="space-y-4">
          {!networkStatus.isEffectiveOnline || isOfflineUnlocked ? (
            <Card>
              <p className="text-xs text-stone-600">
                {isArabic
                  ? 'معالجة وحسم التعارضات تتطلب اتصالاً نشطاً بالخادم وصلاحية (sync:resolve).'
                  : 'Resolving server sync conflicts requires an online session and sync:resolve permission.'}
              </p>
            </Card>
          ) : conflicts.length === 0 ? (
            <Card>
              <div className="flex items-center gap-2.5 text-emerald-800">
                <CheckCircle2 className="h-5 w-5" />
                <p className="text-sm font-semibold">
                  {isArabic
                    ? 'لا توجد تعارضات مزامنة مسجلة — جميع الفروع متطابقة تماماً.'
                    : 'No sync conflicts recorded — all branches are cleanly reconciled.'}
                </p>
              </div>
            </Card>
          ) : (
            conflicts.map((conflict) => {
              const isOpen = conflict.status === 'open';
              const typeMeta = CONFLICT_LABELS[conflict.conflict_type];
              const resMeta = RESOLUTION_LABELS[conflict.status];
              return (
                <Card key={conflict.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <AlertTriangle
                          className={`h-4 w-4 ${isOpen ? 'text-rose-700' : 'text-emerald-700'}`}
                        />
                        <h3 className="text-sm font-bold text-stone-900">
                          {isArabic ? typeMeta.ar : typeMeta.en}
                        </h3>
                        <span className="text-xs text-stone-400">·</span>
                        <span
                          className={`text-xs font-bold ${
                            isOpen ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {isArabic ? resMeta.ar : resMeta.en}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-stone-500">
                        OP: {conflict.operation_uuid} ·{' '}
                        {formatKhartoumDateTime(conflict.created_at, locale)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                      <p className="mb-2 text-xs font-bold text-stone-700">
                        {isArabic ? 'بيانات الجهاز (Client Payload)' : 'Client Payload'}
                      </p>
                      <pre
                        dir="ltr"
                        className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-stone-800"
                      >
                        {JSON.stringify(conflict.client_payload, null, 2)}
                      </pre>
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                      <p className="mb-2 text-xs font-bold text-amber-950">
                        {isArabic ? 'لقطة الخادم المعتمدة (Server Snapshot)' : 'Server Snapshot'}
                      </p>
                      <pre
                        dir="ltr"
                        className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-stone-800"
                      >
                        {JSON.stringify(conflict.server_snapshot ?? {}, null, 2)}
                      </pre>
                    </div>
                  </div>

                  {isOpen ? (
                    canResolveConflicts ? (
                      <div className="mt-4 space-y-3 border-t border-stone-100 pt-4">
                        <FieldWrapper
                          label={
                            isArabic
                              ? 'ملاحظات القرار الإداري (إلزامية لسجل المراجعة)'
                              : 'Administrative Resolution Notes (Required)'
                          }
                        >
                          <TextInput
                            value={notesByConflict[conflict.id] ?? ''}
                            onChange={(e) =>
                              setNotesByConflict((prev) => ({
                                ...prev,
                                [conflict.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              isArabic
                                ? 'مثال: تم التحقق من سعر الوردية قبل التحديث واعتماد تسوية الفارق...'
                                : 'e.g., Verified shift price prior to update and approved resolution...'
                            }
                          />
                        </FieldWrapper>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            disabled={busy}
                            onClick={() =>
                              void handleResolveConflict(conflict, 'resolved_accept_client')
                            }
                          >
                            {isArabic ? 'اعتماد عملية الجهاز' : 'Accept Client'}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() =>
                              void handleResolveConflict(conflict, 'resolved_keep_server')
                            }
                          >
                            {isArabic ? 'إبقاء حالة الخادم' : 'Keep Server'}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() =>
                              void handleResolveConflict(conflict, 'resolved_manual_adjustment')
                            }
                          >
                            {isArabic ? 'تسوية يدوية' : 'Manual Adjustment'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void handleResolveConflict(conflict, 'rejected')}
                          >
                            {isArabic ? 'رفض العملية' : 'Reject'}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-stone-500">
                        {isArabic
                          ? 'حل التعارضات متاح لمالك المؤسسة ومدير المخبز فقط (sync:resolve).'
                          : 'Only Organization Owner or Bakery Manager can resolve conflicts.'}
                      </p>
                    )
                  ) : (
                    <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                      <strong>{isArabic ? 'قرار الحل:' : 'Resolution:'}</strong>{' '}
                      {conflict.resolution_notes ?? '—'}
                      {conflict.resolved_at && (
                        <span className="ms-2 text-emerald-700">
                          ({formatKhartoumDateTime(conflict.resolved_at, locale)})
                        </span>
                      )}
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: DEVICE & PWA OFFLINE READINESS */}
      {activeTab === 'readiness' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card
            title={isArabic ? 'حالة التخزين المحلي وIndexedDB' : 'IndexedDB & Storage Health'}
          >
            <dl className="divide-y divide-stone-100 text-xs">
              <div className="flex justify-between py-2.5">
                <dt className="text-stone-500">{isArabic ? 'قاعدة البيانات المحلية' : 'Local DB'}</dt>
                <dd className="font-mono font-semibold text-stone-900">
                  {dbStatus ? `${dbStatus.databaseName} (v${dbStatus.schemaVersion})` : '—'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-stone-500">{isArabic ? 'حماية عدم مسح البيانات' : 'Persistent Storage'}</dt>
                <dd className="font-semibold text-stone-900">
                  {dbStatus?.isPersistentStorageGranted
                    ? isArabic
                      ? 'مفعّل (navigator.storage.persist)'
                      : 'Granted'
                    : isArabic
                      ? 'غير مضمون — يُنصح بتثبيت التطبيق كـ PWA'
                      : 'Not guaranteed — install PWA'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-stone-500">{isArabic ? 'منع تداخل التبويبات' : 'Cross-Tab Mutex'}</dt>
                <dd className="font-semibold text-stone-900">
                  {syncState.supportsWebLocks ? 'Web Locks API' : 'In-Memory Lock'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-stone-500">{isArabic ? 'حالة الشبكة الفعلية' : 'Effective Network'}</dt>
                <dd className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
                  {networkStatus.isEffectiveOnline ? (
                    <>
                      <Cloud className="h-3.5 w-3.5 text-emerald-700" />
                      {isArabic ? 'متصل' : 'Online'}
                    </>
                  ) : (
                    <>
                      <CloudOff className="h-3.5 w-3.5 text-amber-800" />
                      {isArabic ? 'غير متصل' : 'Offline'}
                    </>
                  )}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-stone-500">{isArabic ? 'وضع التثبيت (PWA)' : 'PWA Mode'}</dt>
                <dd className="font-semibold text-stone-900">
                  {pwaState.isStandalone
                    ? isArabic
                      ? 'مثبّت (Standalone)'
                      : 'Installed (Standalone)'
                    : pwaState.isInstallable
                      ? isArabic
                        ? 'جاهز للتثبيت'
                        : 'Installable'
                      : isArabic
                        ? 'متصفح ويب'
                        : 'Browser Tab'}
                </dd>
              </div>
            </dl>
          </Card>

          <Card
            title={isArabic ? 'لقطة التسعير والجهاز المخزّنة محلياً' : 'Cached POS Bootstrap Snapshot'}
          >
            {posCache ? (
              <dl className="divide-y divide-stone-100 text-xs">
                <div className="flex justify-between py-2.5">
                  <dt className="text-stone-500">{isArabic ? 'الفرع المخزّن' : 'Cached Branch'}</dt>
                  <dd className="font-semibold text-stone-900">
                    {posCache.branch_name} ({posCache.branch_code})
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-stone-500">{isArabic ? 'رمز الجهاز' : 'Device Code'}</dt>
                  <dd className="font-mono font-semibold text-stone-900">{posCache.device_code}</dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-stone-500">{isArabic ? 'سعر العيش البلدي المخزّن' : 'Cached Loaf Price'}</dt>
                  <dd className="font-bold text-amber-900 tabular-nums">
                    {formatSdg(posCache.unit_price_sdg)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-stone-500">{isArabic ? 'نافذة سماح السعر أوفلاين' : 'Offline Price Grace'}</dt>
                  <dd className="font-semibold text-stone-900 tabular-nums">
                    {posCache.price_offline_grace_hours} {isArabic ? 'ساعة' : 'hours'}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-stone-500">{isArabic ? 'آخر تحديث للنسخة المحلية' : 'Snapshot Updated'}</dt>
                  <dd className="text-stone-700">
                    {formatKhartoumDateTime(posCache.cached_at, locale)}
                  </dd>
                </div>
                {provisionedExpiry && (
                  <div className="flex justify-between py-2.5">
                    <dt className="text-stone-500">{isArabic ? 'انتهاء صلاحية PIN المحلي' : 'Offline PIN Expiry'}</dt>
                    <dd className="text-stone-700">
                      {formatKhartoumDateTime(provisionedExpiry, locale)}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-xs text-stone-500">
                {isArabic
                  ? 'افتح شاشة نقطة البيع POS مرة واحدة أثناء الاتصال ليتم حفظ بيانات الفرع والسعر المعتمد تلقائياً.'
                  : 'Open Fast POS once while online to automatically cache branch settings and approved loaf pricing.'}
              </p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
