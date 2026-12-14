/**
 * Offline synchronization contracts aligned with Phase 1.1 (05-offline-sync-design.md).
 * Phase 2 establishes interfaces and storage boundaries only — no sync execution yet.
 */

export type SyncStatus = 'Pending' | 'Syncing' | 'Synced' | 'Failed' | 'Conflict';

export type OutboxOperationType =
  | 'SHIFT_OPEN'
  | 'SALE_CREATE'
  | 'CREDIT_RECEIPT'
  | 'CASH_HANDOVER'
  | 'SHIFT_CLOSE';

export type SyncConflictType =
  | 'price_mismatch'
  | 'duplicate_shift_close'
  | 'insufficient_stock'
  | 'device_clock_skew'
  | 'inactive_branch_or_user'
  | 'financial_rule_violation'
  | 'tampered_payload';

export interface OutboxRecord<TPayload = Record<string, unknown>> {
  operation_uuid: string;
  device_id: string;
  organization_id: string;
  bakery_id: string;
  branch_id: string;
  user_id: string;
  local_seq: number;
  operation_type: OutboxOperationType;
  entity_type: string;
  entity_id: string;
  depends_on_uuid: string | null;
  local_timestamp: string;
  created_at: string;
  payload: TPayload;
  sync_status: SyncStatus;
  retry_count: number;
  last_error: string | null;
}

export interface SyncBatchItemResult {
  operation_uuid: string;
  status: 'synced' | 'already_synced' | 'conflict' | 'failed';
  conflict_type?: SyncConflictType;
  error_message?: string;
}

export interface NetworkStatusSnapshot {
  isBrowserOnline: boolean;
  lastChangedAt: string;
  effectiveType: string | null;
}

export interface IndexedDbStatusSnapshot {
  isSupported: boolean;
  databaseName: string;
  schemaVersion: number;
  isPersistentStorageGranted: boolean | null;
}
