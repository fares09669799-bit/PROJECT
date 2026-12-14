import type { OutboxRecord, SyncStatus } from '../../types/offline';

export interface OutboxService {
  enqueue<TPayload>(record: OutboxRecord<TPayload>): Promise<void>;
  listByStatus(status: SyncStatus): Promise<OutboxRecord[]>;
  getPendingCount(): Promise<number>;
  recoverStuckSyncing(staleAfterMs?: number): Promise<number>;
}

/**
 * Phase 2 architectural boundary only.
 * Operational outbox persistence is implemented in Phase 5 after database & auth phases.
 */
export class OutboxBoundaryNotImplementedError extends Error {
  constructor(methodName: string) {
    super(
      `OutboxService.${methodName} is a Phase 2 architectural boundary and is intentionally unimplemented until Phase 5.`,
    );
    this.name = 'OutboxBoundaryNotImplementedError';
  }
}

export const outboxService: OutboxService = {
  async enqueue() {
    throw new OutboxBoundaryNotImplementedError('enqueue');
  },
  async listByStatus() {
    throw new OutboxBoundaryNotImplementedError('listByStatus');
  },
  async getPendingCount() {
    return 0;
  },
  async recoverStuckSyncing() {
    return 0;
  },
};
