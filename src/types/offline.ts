/**
 * Offline synchronization contracts aligned with Phase 1.1 (05-offline-sync-design.md)
 * and Phase 5 operational implementation.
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

export type ConflictResolutionStatus =
  | 'open'
  | 'resolved_accept_client'
  | 'resolved_keep_server'
  | 'resolved_manual_adjustment'
  | 'rejected';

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
  syncing_started_at?: string | null;
  next_retry_at?: string | null;
}

export interface SyncBatchItemResult {
  operation_uuid: string;
  status: 'synced' | 'already_synced' | 'conflict' | 'failed';
  conflict_type?: SyncConflictType;
  conflict_id?: string;
  error_message?: string;
  result?: Record<string, unknown>;
}

export interface SyncBatchRpcResponse {
  device_id: string;
  processed_count: number;
  server_time: string;
  results: SyncBatchItemResult[];
}

export interface OutboxSummaryCounts {
  pending: number;
  syncing: number;
  synced: number;
  failed: number;
  conflict: number;
  total: number;
}

export interface SyncHistoryEntry {
  sync_run_id: string;
  started_at: string;
  completed_at: string;
  processed_count: number;
  synced_count: number;
  already_synced_count: number;
  conflict_count: number;
  failed_count: number;
  auth_required: boolean;
  trigger: 'manual' | 'auto_online' | 'startup' | 'recovery';
  message: string;
}

export interface SyncRunResult {
  started: boolean;
  skippedReason?: 'offline' | 'lock_busy' | 'empty' | 'no_device' | 'auth_required';
  authRequired: boolean;
  recoveredStuckCount: number;
  syncedCount: number;
  alreadySyncedCount: number;
  conflictCount: number;
  failedCount: number;
  processedCount: number;
  lastSyncAt: string | null;
  errorMessage?: string;
}

export interface SyncConflictRow {
  id: string;
  organization_id: string;
  bakery_id?: string;
  branch_id: string;
  sync_operation_id?: string;
  device_id?: string | null;
  operation_uuid: string;
  conflict_type: SyncConflictType;
  entity_type?: string;
  entity_id?: string | null;
  client_payload: Record<string, unknown>;
  server_snapshot: Record<string, unknown> | null;
  status: ConflictResolutionStatus;
  resolution_status?: ConflictResolutionStatus;
  resolved_by: string | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface OfflinePosCacheSnapshot {
  organization_id: string;
  bakery_id: string;
  branch_id: string;
  branch_name: string;
  branch_code: string;
  bakery_name: string;
  device_id: string;
  device_code: string;
  product_id: string;
  product_name: string;
  product_price_id?: string;
  unit_price_sdg: number;
  price_effective_from: string;
  price_offline_grace_hours: number;
  device_clock_skew_max_minutes: number;
  cash_variance_alert_threshold_sdg: number;
  cached_at: string;
}

export interface EmergencyOutboxExport {
  schema_version: 'bakemanager.outbox.v1';
  exported_at: string;
  device_id: string | null;
  organization_id: string | null;
  counts: OutboxSummaryCounts;
  operations: OutboxRecord[];
}

export interface NetworkStatusSnapshot {
  isBrowserOnline: boolean;
  isSimulatedOffline: boolean;
  isEffectiveOnline: boolean;
  lastChangedAt: string;
  effectiveType: string | null;
}

export interface IndexedDbStatusSnapshot {
  isSupported: boolean;
  databaseName: string;
  schemaVersion: number;
  isPersistentStorageGranted: boolean | null;
}
