import type { SyncBatchItemResult } from '../../types/offline';

export const SYNC_LOCK_NAME = 'bakemanager_sync_lock' as const;
export const SYNC_BATCH_CHUNK_SIZE = 50 as const;

export interface SyncRunSummary {
  attempted: number;
  synced: number;
  conflicts: number;
  failed: number;
  results: SyncBatchItemResult[];
}

export interface SyncService {
  isSyncLockSupported(): boolean;
  syncPendingBatch(): Promise<SyncRunSummary>;
}

/**
 * Phase 2 architectural boundary only.
 * Real synchronization with rpc_sync_offline_batch is deferred to Phase 5.
 */
export class SyncBoundaryNotImplementedError extends Error {
  constructor(methodName: string) {
    super(
      `SyncService.${methodName} is a Phase 2 architectural boundary and is intentionally unimplemented until Phase 5.`,
    );
    this.name = 'SyncBoundaryNotImplementedError';
  }
}

export const syncService: SyncService = {
  isSyncLockSupported(): boolean {
    return typeof navigator !== 'undefined' && 'locks' in navigator;
  },
  async syncPendingBatch(): Promise<SyncRunSummary> {
    throw new SyncBoundaryNotImplementedError('syncPendingBatch');
  },
};
