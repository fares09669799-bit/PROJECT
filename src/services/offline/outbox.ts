import {
  buildEmergencyOutboxExport,
  computeNextRetryAt,
  findStuckSyncingOperations,
  STUCK_SYNCING_THRESHOLD_MS,
  summarizeOutboxCounts,
} from '../../domain/syncEngine';
import type { CashSessionRow, SaleWithItems } from '../../types/erp';
import type {
  EmergencyOutboxExport,
  OfflinePosCacheSnapshot,
  OutboxOperationType,
  OutboxRecord,
  OutboxSummaryCounts,
  SyncBatchItemResult,
  SyncHistoryEntry,
  SyncStatus,
} from '../../types/offline';
import { generateUuidV7 } from '../../utils/uuid';
import { openLocalDatabase } from './indexedDb';

const BOOTSTRAP_META_LAST_SEQ_KEY = 'last_local_seq';
const BOOTSTRAP_META_LAST_SYNC_KEY = 'last_sync_at';
const REF_CACHE_POS_KEY = 'offline_pos_snapshot';
const OUTBOX_CHANGE_EVENT = 'bakemanager:outbox-change';

function notifyOutboxChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OUTBOX_CHANGE_EVENT));
  }
}

export function subscribeOutboxChanges(listener: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  window.addEventListener(OUTBOX_CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener(OUTBOX_CHANGE_EVENT, listener);
  };
}

export interface EnqueueOperationInput<TPayload = Record<string, unknown>> {
  operation_uuid?: string;
  device_id: string;
  organization_id: string;
  bakery_id: string;
  branch_id: string;
  user_id: string;
  operation_type: OutboxOperationType;
  entity_type: string;
  entity_id: string;
  depends_on_uuid?: string | null;
  local_timestamp?: string;
  payload: TPayload;
}

export interface LocalCashEventRecord {
  id: string;
  branch_id: string;
  cash_session_id: string;
  event_type: 'CASH_HANDOVER' | 'CREDIT_RECEIPT';
  amount: number;
  payment_method?: 'cash' | 'bank_transfer';
  handover_type?: string;
  sale_id?: string;
  customer_name?: string;
  notes: string | null;
  local_created_at: string;
  sync_status: 'local_pending' | 'synced';
}

export const outboxService = {
  async getNextLocalSeq(): Promise<number> {
    const db = await openLocalDatabase();
    const tx = db.transaction('bootstrap_meta', 'readwrite');
    const current = await tx.store.get(BOOTSTRAP_META_LAST_SEQ_KEY);
    const prevSeq = typeof current?.value === 'number' ? current.value : 0;
    const nextSeq = prevSeq + 1;
    await tx.store.put({
      key: BOOTSTRAP_META_LAST_SEQ_KEY,
      value: nextSeq,
      updated_at: new Date().toISOString(),
    });
    await tx.done;
    return nextSeq;
  },

  async enqueue<TPayload = Record<string, unknown>>(
    input: EnqueueOperationInput<TPayload>,
  ): Promise<OutboxRecord<TPayload>> {
    const db = await openLocalDatabase();
    const nowIso = new Date().toISOString();
    const localSeq = await this.getNextLocalSeq();

    const record: OutboxRecord<TPayload> = {
      operation_uuid: input.operation_uuid ?? generateUuidV7(),
      device_id: input.device_id,
      organization_id: input.organization_id,
      bakery_id: input.bakery_id,
      branch_id: input.branch_id,
      user_id: input.user_id,
      local_seq: localSeq,
      operation_type: input.operation_type,
      entity_type: input.entity_type,
      entity_id: input.entity_id,
      depends_on_uuid: input.depends_on_uuid ?? null,
      local_timestamp: input.local_timestamp ?? nowIso,
      created_at: nowIso,
      payload: input.payload,
      sync_status: 'Pending',
      retry_count: 0,
      last_error: null,
      syncing_started_at: null,
      next_retry_at: null,
    };

    await db.put('outbox_queue', record as OutboxRecord);
    notifyOutboxChange();
    return record;
  },

  async listAll(): Promise<OutboxRecord[]> {
    try {
      const db = await openLocalDatabase();
      const rows = await db.getAllFromIndex('outbox_queue', 'by-local-seq');
      return rows;
    } catch {
      return [];
    }
  },

  async listByStatus(status: SyncStatus): Promise<OutboxRecord[]> {
    try {
      const db = await openLocalDatabase();
      const rows = await db.getAllFromIndex('outbox_queue', 'by-sync-status', status);
      return rows.sort((a, b) => a.local_seq - b.local_seq);
    } catch {
      return [];
    }
  },

  async getPendingCount(): Promise<number> {
    const all = await this.listAll();
    const counts = summarizeOutboxCounts(all);
    return counts.pending + counts.syncing + counts.failed;
  },

  async getSummaryCounts(): Promise<OutboxSummaryCounts> {
    const all = await this.listAll();
    return summarizeOutboxCounts(all);
  },

  async markSyncing(operationUuids: readonly string[]): Promise<void> {
    if (operationUuids.length === 0) return;
    const db = await openLocalDatabase();
    const tx = db.transaction('outbox_queue', 'readwrite');
    const nowIso = new Date().toISOString();

    for (const uuid of operationUuids) {
      const existing = await tx.store.get(uuid);
      if (existing) {
        existing.sync_status = 'Syncing';
        existing.syncing_started_at = nowIso;
        await tx.store.put(existing);
      }
    }

    await tx.done;
    notifyOutboxChange();
  },

  async markBatchResults(results: readonly SyncBatchItemResult[]): Promise<void> {
    if (results.length === 0) return;
    const db = await openLocalDatabase();
    const tx = db.transaction(['outbox_queue', 'local_sales', 'local_cash_sessions', 'local_cash_events'], 'readwrite');
    const outboxStore = tx.objectStore('outbox_queue');
    const localSalesStore = tx.objectStore('local_sales');
    const localSessionsStore = tx.objectStore('local_cash_sessions');
    const localEventsStore = tx.objectStore('local_cash_events');
    const nowMs = Date.now();

    for (const res of results) {
      const existing = await outboxStore.get(res.operation_uuid);
      if (!existing) continue;

      if (res.status === 'synced' || res.status === 'already_synced') {
        existing.sync_status = 'Synced';
        existing.last_error = null;
        existing.syncing_started_at = null;
        existing.next_retry_at = null;
        await outboxStore.put(existing);

        // Reflect synced status on local shadow caches so UI drops "Local Pending" indicator
        if (existing.operation_type === 'SALE_CREATE') {
          const saleRec = await localSalesStore.get(existing.entity_id);
          if (saleRec) {
            const payload = saleRec.payload as SaleWithItems;
            saleRec.payload = { ...payload, sync_status: 'synced' };
            await localSalesStore.put(saleRec);
          }
        } else if (existing.operation_type === 'SHIFT_OPEN' || existing.operation_type === 'SHIFT_CLOSE') {
          const shiftRec = await localSessionsStore.get(existing.entity_id);
          if (shiftRec) {
            const payload = shiftRec.payload as CashSessionRow;
            shiftRec.payload = { ...payload, sync_status: 'synced' };
            await localSessionsStore.put(shiftRec);
          }
        } else if (
          existing.operation_type === 'CASH_HANDOVER' ||
          existing.operation_type === 'CREDIT_RECEIPT'
        ) {
          const evRec = await localEventsStore.get(existing.entity_id);
          if (evRec) {
            const payload = evRec.payload as LocalCashEventRecord;
            evRec.payload = { ...payload, sync_status: 'synced' };
            await localEventsStore.put(evRec);
          }
        }
      } else if (res.status === 'conflict') {
        existing.sync_status = 'Conflict';
        existing.last_error = res.error_message ?? res.conflict_type ?? 'Sync conflict';
        existing.syncing_started_at = null;
        existing.next_retry_at = null;
        await outboxStore.put(existing);
      } else {
        const nextRetryCount = existing.retry_count + 1;
        existing.sync_status = 'Failed';
        existing.retry_count = nextRetryCount;
        existing.last_error = res.error_message ?? 'Temporary sync failure';
        existing.syncing_started_at = null;
        existing.next_retry_at = computeNextRetryAt(nextRetryCount, nowMs);
        await outboxStore.put(existing);
      }
    }

    await tx.done;
    notifyOutboxChange();
  },

  async revertSyncingToPending(operationUuids: readonly string[], reason?: string): Promise<void> {
    if (operationUuids.length === 0) return;
    const db = await openLocalDatabase();
    const tx = db.transaction('outbox_queue', 'readwrite');

    for (const uuid of operationUuids) {
      const existing = await tx.store.get(uuid);
      if (existing && existing.sync_status === 'Syncing') {
        existing.sync_status = 'Pending';
        existing.syncing_started_at = null;
        if (reason) {
          existing.last_error = reason;
        }
        await tx.store.put(existing);
      }
    }

    await tx.done;
    notifyOutboxChange();
  },

  async markNetworkFailure(operationUuids: readonly string[], errorMessage: string): Promise<void> {
    if (operationUuids.length === 0) return;
    const db = await openLocalDatabase();
    const tx = db.transaction('outbox_queue', 'readwrite');
    const nowMs = Date.now();

    for (const uuid of operationUuids) {
      const existing = await tx.store.get(uuid);
      if (existing && existing.sync_status === 'Syncing') {
        const nextRetryCount = existing.retry_count + 1;
        existing.sync_status = 'Failed';
        existing.retry_count = nextRetryCount;
        existing.last_error = errorMessage;
        existing.syncing_started_at = null;
        existing.next_retry_at = computeNextRetryAt(nextRetryCount, nowMs);
        await tx.store.put(existing);
      }
    }

    await tx.done;
    notifyOutboxChange();
  },

  /**
   * Resets any `Syncing` rows older than `staleAfterMs` (default 60s) back to `Pending`.
   */
  async recoverStuckSyncing(staleAfterMs = STUCK_SYNCING_THRESHOLD_MS): Promise<number> {
    const all = await this.listAll();
    const stuck = findStuckSyncingOperations(all, Date.now(), staleAfterMs);
    if (stuck.length === 0) {
      return 0;
    }

    const db = await openLocalDatabase();
    const tx = db.transaction('outbox_queue', 'readwrite');
    for (const record of stuck) {
      record.sync_status = 'Pending';
      record.syncing_started_at = null;
      record.last_error = 'استعادة تلقائية بعد توقف سابق أثناء الرفع';
      await tx.store.put(record);
    }
    await tx.done;
    notifyOutboxChange();
    return stuck.length;
  },

  async retryFailedNow(): Promise<number> {
    const failed = await this.listByStatus('Failed');
    if (failed.length === 0) return 0;
    const db = await openLocalDatabase();
    const tx = db.transaction('outbox_queue', 'readwrite');
    for (const row of failed) {
      row.sync_status = 'Pending';
      row.next_retry_at = null;
      await tx.store.put(row);
    }
    await tx.done;
    notifyOutboxChange();
    return failed.length;
  },

  async exportEmergencyJson(meta: {
    device_id: string | null;
    organization_id: string | null;
  }): Promise<EmergencyOutboxExport> {
    const all = await this.listAll();
    return buildEmergencyOutboxExport(all, meta);
  },

  async saveLocalSession(session: CashSessionRow): Promise<void> {
    const db = await openLocalDatabase();
    await db.put('local_cash_sessions', {
      id: session.id,
      status: session.status,
      opened_at: session.opened_at,
      payload: session,
    });
    notifyOutboxChange();
  },

  async cacheServerSessionsSnapshot(sessions: readonly CashSessionRow[]): Promise<void> {
    if (sessions.length === 0) return;
    try {
      const db = await openLocalDatabase();
      const tx = db.transaction('local_cash_sessions', 'readwrite');
      for (const session of sessions) {
        const existing = await tx.store.get(session.id);
        const existingPayload = existing?.payload as CashSessionRow | undefined;
        // Never overwrite an unsynced local modification (e.g. offline SHIFT_CLOSE)
        if (existingPayload && existingPayload.sync_status === 'pending') {
          continue;
        }
        await tx.store.put({
          id: session.id,
          status: session.status,
          opened_at: session.opened_at,
          payload: session,
        });
      }
      await tx.done;
    } catch {
      // ignore storage errors
    }
  },

  async listLocalSessions(branchId?: string): Promise<CashSessionRow[]> {
    try {
      const db = await openLocalDatabase();
      const rows = await db.getAll('local_cash_sessions');
      const sessions = rows.map((row) => row.payload as CashSessionRow);
      return (branchId ? sessions.filter((s) => s.branch_id === branchId) : sessions).sort((a, b) =>
        b.opened_at.localeCompare(a.opened_at),
      );
    } catch {
      return [];
    }
  },

  async saveLocalSale(sale: SaleWithItems): Promise<void> {
    const db = await openLocalDatabase();
    await db.put('local_sales', {
      id: sale.id,
      cash_session_id: sale.cash_session_id,
      local_created_at: sale.local_created_at,
      payload: sale,
    });
    notifyOutboxChange();
  },

  async cacheServerSalesSnapshot(sales: readonly SaleWithItems[]): Promise<void> {
    if (sales.length === 0) return;
    try {
      const db = await openLocalDatabase();
      const tx = db.transaction('local_sales', 'readwrite');
      for (const sale of sales.slice(0, 30)) {
        const existing = await tx.store.get(sale.id);
        const existingPayload = existing?.payload as SaleWithItems | undefined;
        if (existingPayload && existingPayload.sync_status === 'pending') {
          continue;
        }
        await tx.store.put({
          id: sale.id,
          cash_session_id: sale.cash_session_id,
          local_created_at: sale.local_created_at,
          payload: sale,
        });
      }
      await tx.done;
    } catch {
      // ignore storage errors
    }
  },

  async listLocalSales(branchId?: string): Promise<SaleWithItems[]> {
    try {
      const db = await openLocalDatabase();
      const rows = await db.getAll('local_sales');
      const sales = rows.map((row) => row.payload as SaleWithItems);
      return (branchId ? sales.filter((s) => s.branch_id === branchId) : sales).sort((a, b) =>
        b.local_created_at.localeCompare(a.local_created_at),
      );
    } catch {
      return [];
    }
  },

  async saveLocalCashEvent(event: LocalCashEventRecord): Promise<void> {
    const db = await openLocalDatabase();
    await db.put('local_cash_events', {
      id: event.id,
      cash_session_id: event.cash_session_id,
      local_created_at: event.local_created_at,
      payload: event,
    });
    notifyOutboxChange();
  },

  async listLocalCashEvents(branchId?: string): Promise<LocalCashEventRecord[]> {
    try {
      const db = await openLocalDatabase();
      const rows = await db.getAll('local_cash_events');
      const events = rows.map((row) => row.payload as LocalCashEventRecord);
      return (branchId ? events.filter((e) => e.branch_id === branchId) : events).sort((a, b) =>
        b.local_created_at.localeCompare(a.local_created_at),
      );
    } catch {
      return [];
    }
  },

  async savePosCacheSnapshot(snapshot: OfflinePosCacheSnapshot): Promise<void> {
    try {
      const db = await openLocalDatabase();
      await db.put('reference_cache', {
        entity_key: `${REF_CACHE_POS_KEY}:${snapshot.branch_id}`,
        payload: snapshot,
        updated_at: snapshot.cached_at,
      });
      await db.put('reference_cache', {
        entity_key: REF_CACHE_POS_KEY,
        payload: snapshot,
        updated_at: snapshot.cached_at,
      });
    } catch {
      // ignore if IndexedDB is restricted
    }
  },

  async loadPosCacheSnapshot(branchId?: string): Promise<OfflinePosCacheSnapshot | null> {
    try {
      const db = await openLocalDatabase();
      if (branchId) {
        const specific = await db.get('reference_cache', `${REF_CACHE_POS_KEY}:${branchId}`);
        if (specific?.payload) {
          return specific.payload as OfflinePosCacheSnapshot;
        }
      }
      const latest = await db.get('reference_cache', REF_CACHE_POS_KEY);
      return (latest?.payload as OfflinePosCacheSnapshot | undefined) ?? null;
    } catch {
      return null;
    }
  },

  async setLastSyncAt(iso: string): Promise<void> {
    try {
      const db = await openLocalDatabase();
      await db.put('bootstrap_meta', {
        key: BOOTSTRAP_META_LAST_SYNC_KEY,
        value: iso,
        updated_at: iso,
      });
    } catch {
      // ignore
    }
  },

  async getLastSyncAt(): Promise<string | null> {
    try {
      const db = await openLocalDatabase();
      const row = await db.get('bootstrap_meta', BOOTSTRAP_META_LAST_SYNC_KEY);
      return typeof row?.value === 'string' ? row.value : null;
    } catch {
      return null;
    }
  },

  async appendSyncHistory(entry: SyncHistoryEntry): Promise<void> {
    try {
      const db = await openLocalDatabase();
      await db.put('sync_history_log', {
        id: entry.sync_run_id,
        recorded_at: entry.completed_at,
        summary: entry,
      });
      notifyOutboxChange();
    } catch {
      // ignore
    }
  },

  async listSyncHistory(limit = 20): Promise<SyncHistoryEntry[]> {
    try {
      const db = await openLocalDatabase();
      const rows = await db.getAll('sync_history_log');
      return rows
        .map((row) => row.summary as SyncHistoryEntry)
        .sort((a, b) => b.completed_at.localeCompare(a.completed_at))
        .slice(0, limit);
    } catch {
      return [];
    }
  },
};
