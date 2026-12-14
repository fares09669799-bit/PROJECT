import {
  sortAndChunkOutboxOperations,
  STUCK_SYNCING_THRESHOLD_MS,
  SYNC_BATCH_CHUNK_SIZE,
} from '../../domain/syncEngine';
import type { SyncHistoryEntry, SyncRunResult } from '../../types/offline';
import { generateUuidV7 } from '../../utils/uuid';
import { sendDeviceHeartbeat, syncOfflineBatchRpc } from '../erp/erpService';
import { isSandboxRuntimeActive } from '../erp/sandboxStore';
import { getSupabaseClient } from '../supabase/client';
import { getNetworkStatusSnapshot, subscribeToNetworkStatus } from './network';
import { loadProvisionedOfflineContext } from './offlinePin';
import { outboxService } from './outbox';

const SYNC_LOCK_NAME = 'bakemanager_sync_lock';
const SYNC_STATE_EVENT = 'bakemanager:sync-state-change';

export interface SyncEngineSnapshot {
  isSyncing: boolean;
  authRequired: boolean;
  lastSyncAt: string | null;
  lastRunResult: SyncRunResult | null;
  supportsWebLocks: boolean;
}

let inMemoryLock = false;
let currentState: SyncEngineSnapshot = {
  isSyncing: false,
  authRequired: false,
  lastSyncAt: null,
  lastRunResult: null,
  supportsWebLocks: typeof navigator !== 'undefined' && 'locks' in navigator,
};

function emitSyncState(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_STATE_EVENT));
  }
}

export function getSyncEngineSnapshot(): SyncEngineSnapshot {
  return { ...currentState };
}

export function subscribeSyncEngineState(
  listener: (snapshot: SyncEngineSnapshot) => void,
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  const handler = () => listener(getSyncEngineSnapshot());
  window.addEventListener(SYNC_STATE_EVENT, handler);
  return () => {
    window.removeEventListener(SYNC_STATE_EVENT, handler);
  };
}

function isAuthError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; message?: string };
  if (e.status === 401 || e.status === 403) return true;
  const msg = (e.message ?? '').toLowerCase();
  return (
    msg.includes('jwt') ||
    msg.includes('unauthenticated') ||
    msg.includes('invalid refresh token') ||
    msg.includes('session expired') ||
    msg.includes('401')
  );
}

async function withCrossTabLock<T>(task: () => Promise<T>): Promise<{ acquired: boolean; value?: T }> {
  if (typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks) {
    let acquired = false;
    const value = await navigator.locks.request(
      SYNC_LOCK_NAME,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          return undefined;
        }
        acquired = true;
        return task();
      },
    );
    return { acquired, value };
  }

  if (inMemoryLock) {
    return { acquired: false };
  }
  inMemoryLock = true;
  try {
    const value = await task();
    return { acquired: true, value };
  } finally {
    inMemoryLock = false;
  }
}

async function resolveActiveDeviceId(explicitDeviceId?: string | null): Promise<string | null> {
  if (explicitDeviceId) return explicitDeviceId;
  const cachedPos = await outboxService.loadPosCacheSnapshot();
  if (cachedPos?.device_id) return cachedPos.device_id;
  const { envelope } = await loadProvisionedOfflineContext();
  if (envelope?.device_id) return envelope.device_id;
  if (isSandboxRuntimeActive()) {
    return '01950000-0000-7000-8000-000000000301';
  }
  return null;
}

export const syncService = {
  async recoverStuckOperations(staleAfterMs = STUCK_SYNCING_THRESHOLD_MS): Promise<number> {
    return outboxService.recoverStuckSyncing(staleAfterMs);
  },

  clearAuthRequiredFlag(): void {
    if (currentState.authRequired) {
      currentState = { ...currentState, authRequired: false };
      emitSyncState();
    }
  },

  async syncPendingBatch(options?: {
    trigger?: SyncHistoryEntry['trigger'];
    deviceId?: string | null;
    forceRetryFailed?: boolean;
  }): Promise<SyncRunResult> {
    const trigger = options?.trigger ?? 'manual';
    const network = getNetworkStatusSnapshot();
    const storedLastSync = await outboxService.getLastSyncAt();

    if (!network.isEffectiveOnline) {
      const skipped: SyncRunResult = {
        started: false,
        skippedReason: 'offline',
        authRequired: currentState.authRequired,
        recoveredStuckCount: 0,
        syncedCount: 0,
        alreadySyncedCount: 0,
        conflictCount: 0,
        failedCount: 0,
        processedCount: 0,
        lastSyncAt: storedLastSync,
      };
      currentState = { ...currentState, lastSyncAt: storedLastSync, lastRunResult: skipped };
      emitSyncState();
      return skipped;
    }

    const locked = await withCrossTabLock(async (): Promise<SyncRunResult> => {
      const startedAt = new Date().toISOString();
      currentState = {
        ...currentState,
        isSyncing: true,
        lastSyncAt: storedLastSync,
      };
      emitSyncState();

      let syncedCount = 0;
      let alreadySyncedCount = 0;
      let conflictCount = 0;
      let failedCount = 0;
      let processedCount = 0;
      let authRequired = false;
      let errorMessage: string | undefined;
      let serverTime: string | null = storedLastSync;

      try {
        // 1. Always recover operations stuck in `Syncing` (> 60s) first
        const recoveredStuckCount = await outboxService.recoverStuckSyncing(
          STUCK_SYNCING_THRESHOLD_MS,
        );

        if (options?.forceRetryFailed) {
          await outboxService.retryFailedNow();
        }

        const allRecords = await outboxService.listAll();
        const chunks = sortAndChunkOutboxOperations(
          allRecords,
          Date.now(),
          SYNC_BATCH_CHUNK_SIZE,
        );

        const deviceId =
          (await resolveActiveDeviceId(options?.deviceId)) ??
          chunks[0]?.[0]?.device_id ??
          null;

        if (!deviceId) {
          return {
            started: false,
            skippedReason: 'no_device',
            authRequired: false,
            recoveredStuckCount,
            syncedCount: 0,
            alreadySyncedCount: 0,
            conflictCount: 0,
            failedCount: 0,
            processedCount: 0,
            lastSyncAt: storedLastSync,
            errorMessage: 'لم يتم العثور على معرّف جهاز مسجل للمزامنة.',
          };
        }

        // 2. Refresh JWT when using real Supabase — NEVER delete outbox rows on 401
        const supabase = getSupabaseClient();
        if (!isSandboxRuntimeActive() && supabase) {
          const { data: sessionData, error: sessionErr } = await supabase.auth.refreshSession();
          if (sessionErr || !sessionData.session) {
            authRequired = true;
            errorMessage =
              'انتهت صلاحية جلسة المصادقة أثناء الانقطاع. أعد تسجيل الدخول لمواصلة المزامنة دون فقدان أي عمليات.';
            const result: SyncRunResult = {
              started: true,
              skippedReason: 'auth_required',
              authRequired: true,
              recoveredStuckCount,
              syncedCount: 0,
              alreadySyncedCount: 0,
              conflictCount: 0,
              failedCount: 0,
              processedCount: 0,
              lastSyncAt: storedLastSync,
              errorMessage,
            };
            await outboxService.appendSyncHistory({
              sync_run_id: generateUuidV7(),
              started_at: startedAt,
              completed_at: new Date().toISOString(),
              processed_count: 0,
              synced_count: 0,
              already_synced_count: 0,
              conflict_count: 0,
              failed_count: 0,
              auth_required: true,
              trigger,
              message: errorMessage,
            });
            return result;
          }
        }

        // 3. If queue is empty, still send a lightweight device heartbeat
        if (chunks.length === 0) {
          try {
            const hb = await sendDeviceHeartbeat(deviceId);
            serverTime = hb.server_time;
            await outboxService.setLastSyncAt(hb.server_time);
          } catch {
            // heartbeat failure is non-fatal when queue is empty
          }
          return {
            started: true,
            skippedReason: 'empty',
            authRequired: false,
            recoveredStuckCount,
            syncedCount: 0,
            alreadySyncedCount: 0,
            conflictCount: 0,
            failedCount: 0,
            processedCount: 0,
            lastSyncAt: serverTime,
          };
        }

        // 4. Process ordered chunks (max 50 operations per RPC call)
        for (const chunk of chunks) {
          const uuids = chunk.map((op) => op.operation_uuid);
          await outboxService.markSyncing(uuids);

          try {
            const response = await syncOfflineBatchRpc(deviceId, chunk);
            serverTime = response.server_time;
            await outboxService.markBatchResults(response.results);
            await outboxService.setLastSyncAt(response.server_time);

            for (const item of response.results) {
              processedCount += 1;
              if (item.status === 'synced') syncedCount += 1;
              else if (item.status === 'already_synced') alreadySyncedCount += 1;
              else if (item.status === 'conflict') conflictCount += 1;
              else failedCount += 1;
            }
          } catch (err) {
            if (isAuthError(err)) {
              authRequired = true;
              errorMessage =
                'يلزم إعادة تسجيل الدخول لتجديد الجلسة. جميع العمليات محفوظة بأمان في الطابور المحلي.';
              // Preserve outbox rows in Pending (not Failed) so login resumes immediately
              await outboxService.revertSyncingToPending(uuids, errorMessage);
              break;
            }

            const msg =
              err instanceof Error ? err.message : 'تعذر الاتصال بالخادم أثناء رفع الدفعة.';
            errorMessage = msg;
            failedCount += uuids.length;
            await outboxService.markNetworkFailure(uuids, msg);
            break;
          }
        }

        const completedAt = new Date().toISOString();
        const summaryMsg = authRequired
          ? errorMessage ?? 'تتطلب المزامنة إعادة تسجيل الدخول.'
          : conflictCount > 0
            ? `تمت مزامنة ${syncedCount + alreadySyncedCount} عملية مع عزل ${conflictCount} تعارض.`
            : `تمت مزامنة ${syncedCount + alreadySyncedCount} عملية بنجاح.`;

        await outboxService.appendSyncHistory({
          sync_run_id: generateUuidV7(),
          started_at: startedAt,
          completed_at: completedAt,
          processed_count: processedCount,
          synced_count: syncedCount,
          already_synced_count: alreadySyncedCount,
          conflict_count: conflictCount,
          failed_count: failedCount,
          auth_required: authRequired,
          trigger,
          message: summaryMsg,
        });

        return {
          started: true,
          authRequired,
          recoveredStuckCount,
          syncedCount,
          alreadySyncedCount,
          conflictCount,
          failedCount,
          processedCount,
          lastSyncAt: serverTime,
          errorMessage,
        };
      } finally {
        currentState = {
          ...currentState,
          isSyncing: false,
          authRequired,
          lastSyncAt: serverTime,
        };
        emitSyncState();
      }
    });

    if (!locked.acquired || !locked.value) {
      return {
        started: false,
        skippedReason: 'lock_busy',
        authRequired: currentState.authRequired,
        recoveredStuckCount: 0,
        syncedCount: 0,
        alreadySyncedCount: 0,
        conflictCount: 0,
        failedCount: 0,
        processedCount: 0,
        lastSyncAt: currentState.lastSyncAt,
      };
    }

    currentState = {
      ...currentState,
      isSyncing: false,
      authRequired: locked.value.authRequired,
      lastSyncAt: locked.value.lastSyncAt,
      lastRunResult: locked.value,
    };
    emitSyncState();
    return locked.value;
  },

  /**
   * Starts background listener for automatic sync when connectivity returns
   * and immediately recovers any stuck `Syncing` rows on app startup.
   */
  startAutoSyncListener(): () => void {
    void this.recoverStuckOperations(STUCK_SYNCING_THRESHOLD_MS);
    let wasOnline = getNetworkStatusSnapshot().isEffectiveOnline;

    return subscribeToNetworkStatus((snapshot) => {
      if (!wasOnline && snapshot.isEffectiveOnline) {
        void this.syncPendingBatch({ trigger: 'auto_online' });
      }
      wasOnline = snapshot.isEffectiveOnline;
    });
  },
};
