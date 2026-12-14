import type {
  EmergencyOutboxExport,
  OutboxRecord,
  OutboxSummaryCounts,
  SyncBatchItemResult,
  SyncConflictType,
} from '../types/offline';

export const SYNC_BATCH_CHUNK_SIZE = 50;
export const STUCK_SYNCING_THRESHOLD_MS = 60_000;
export const MAX_OFFLINE_PIN_ATTEMPTS = 5;
export const OFFLINE_PIN_LOCKOUT_MS = 5 * 60_000;

/**
 * Exponential backoff schedule from 05-offline-sync-design.md:
 * 5s -> 15s -> 45s -> 2m -> 5m (capped at 5m).
 */
export const BACKOFF_SCHEDULE_MS = [5_000, 15_000, 45_000, 120_000, 300_000] as const;

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeBackoffDelayMs(retryCount: number): number {
  const index = Math.max(0, Math.min(retryCount - 1, BACKOFF_SCHEDULE_MS.length - 1));
  return BACKOFF_SCHEDULE_MS[index] ?? 300_000;
}

export function computeNextRetryAt(retryCount: number, nowMs: number): string {
  return new Date(nowMs + computeBackoffDelayMs(retryCount)).toISOString();
}

export function summarizeOutboxCounts(records: readonly OutboxRecord[]): OutboxSummaryCounts {
  const counts: OutboxSummaryCounts = {
    pending: 0,
    syncing: 0,
    synced: 0,
    failed: 0,
    conflict: 0,
    total: records.length,
  };

  for (const record of records) {
    if (record.sync_status === 'Pending') counts.pending += 1;
    else if (record.sync_status === 'Syncing') counts.syncing += 1;
    else if (record.sync_status === 'Synced') counts.synced += 1;
    else if (record.sync_status === 'Failed') counts.failed += 1;
    else if (record.sync_status === 'Conflict') counts.conflict += 1;
  }

  return counts;
}

/**
 * Finds operations stuck in `Syncing` longer than `staleAfterMs` (default 60s)
 * after an unexpected crash or browser reload mid-upload.
 */
export function findStuckSyncingOperations(
  records: readonly OutboxRecord[],
  nowMs: number,
  staleAfterMs = STUCK_SYNCING_THRESHOLD_MS,
): OutboxRecord[] {
  return records.filter((record) => {
    if (record.sync_status !== 'Syncing') {
      return false;
    }
    const refTimestamp = record.syncing_started_at ?? record.created_at;
    const startedMs = Date.parse(refTimestamp);
    if (Number.isNaN(startedMs)) {
      return true;
    }
    return nowMs - startedMs >= staleAfterMs;
  });
}

export function isRecordEligibleForSync(record: OutboxRecord, nowMs: number): boolean {
  if (record.sync_status === 'Pending') {
    return true;
  }
  if (record.sync_status === 'Failed') {
    if (!record.next_retry_at) {
      return true;
    }
    const nextRetryMs = Date.parse(record.next_retry_at);
    return Number.isNaN(nextRetryMs) || nextRetryMs <= nowMs;
  }
  return false;
}

/**
 * Sorts eligible operations strictly by `local_seq ASC`, blocks operations whose
 * `depends_on_uuid` ended in `Conflict` or `Failed` (not currently eligible),
 * and slices them into ordered chunks of at most `chunkSize` (default 50).
 */
export function sortAndChunkOutboxOperations(
  allRecords: readonly OutboxRecord[],
  nowMs: number,
  chunkSize = SYNC_BATCH_CHUNK_SIZE,
): OutboxRecord[][] {
  const byUuid = new Map<string, OutboxRecord>();
  for (const record of allRecords) {
    byUuid.set(record.operation_uuid, record);
  }

  const eligible = allRecords
    .filter((record) => isRecordEligibleForSync(record, nowMs))
    .sort((a, b) => a.local_seq - b.local_seq);

  const eligibleUuids = new Set(eligible.map((item) => item.operation_uuid));
  const blockedUuids = new Set<string>();
  const dispatchable: OutboxRecord[] = [];

  for (const record of eligible) {
    if (record.depends_on_uuid) {
      const parent = byUuid.get(record.depends_on_uuid);
      if (parent) {
        if (
          parent.sync_status === 'Conflict' ||
          blockedUuids.has(parent.operation_uuid) ||
          (parent.sync_status !== 'Synced' && !eligibleUuids.has(parent.operation_uuid))
        ) {
          blockedUuids.add(record.operation_uuid);
          continue;
        }
      }
    }
    dispatchable.push(record);
  }

  const chunks: OutboxRecord[][] = [];
  const safeChunkSize = Math.max(1, Math.floor(chunkSize));
  for (let i = 0; i < dispatchable.length; i += safeChunkSize) {
    chunks.push(dispatchable.slice(i, i + safeChunkSize));
  }
  return chunks;
}

export function buildEmergencyOutboxExport(
  records: readonly OutboxRecord[],
  meta: { device_id: string | null; organization_id: string | null; exported_at?: string },
): EmergencyOutboxExport {
  const sorted = [...records].sort((a, b) => a.local_seq - b.local_seq);
  return {
    schema_version: 'bakemanager.outbox.v1',
    exported_at: meta.exported_at ?? new Date().toISOString(),
    device_id: meta.device_id,
    organization_id: meta.organization_id,
    counts: summarizeOutboxCounts(sorted),
    operations: sorted,
  };
}

export interface AuthoritativePriceEntry {
  product_id: string;
  branch_id: string | null;
  bakery_id: string;
  unit_price_sdg: number;
  effective_from: string;
  created_at: string;
}

export interface OfflineSaleValidationInput {
  product_id: string;
  branch_id: string;
  bakery_id: string;
  quantity_loaves: number;
  unit_price_sdg: number;
  total_amount_sdg: number;
  local_timestamp: string;
  server_now_iso: string;
  device_last_sync_at: string | null;
  price_offline_grace_hours: number;
  device_clock_skew_max_minutes: number;
  price_history: readonly AuthoritativePriceEntry[];
}

export interface OfflineSaleValidationOutcome {
  ok: boolean;
  conflict_type?: SyncConflictType;
  error_message?: string;
  server_snapshot?: Record<string, unknown>;
}

/**
 * Mirrors PostgreSQL `rpc_sync_offline_batch` security & historical pricing validation:
 * 1. Rejects future clock skew exceeding `device_clock_skew_max_minutes`.
 * 2. Verifies `unit_price_sdg` existed at `local_timestamp` and `qty * price == total` (anti-tamper).
 * 3. Allows legitimate historical price if device had NOT synced after the newer price was created
 *    AND `local_timestamp` is within `price_offline_grace_hours` of the newer price effective_from.
 */
export function evaluateOfflineSaleServerRules(
  input: OfflineSaleValidationInput,
): OfflineSaleValidationOutcome {
  const localMs = Date.parse(input.local_timestamp);
  const serverMs = Date.parse(input.server_now_iso);
  const skewMinutes = (localMs - serverMs) / 60_000;

  if (skewMinutes > input.device_clock_skew_max_minutes) {
    return {
      ok: false,
      conflict_type: 'device_clock_skew',
      error_message: 'Device clock exceeds allowed future skew threshold',
      server_snapshot: {
        server_time: input.server_now_iso,
        skew_minutes: roundMoney(skewMinutes),
        max_allowed_minutes: input.device_clock_skew_max_minutes,
      },
    };
  }

  const expectedTotal = roundMoney(input.quantity_loaves * input.unit_price_sdg);
  const matchingPrices = input.price_history
    .filter(
      (entry) =>
        entry.product_id === input.product_id &&
        (entry.branch_id === input.branch_id ||
          (entry.branch_id === null && entry.bakery_id === input.bakery_id)) &&
        roundMoney(entry.unit_price_sdg) === roundMoney(input.unit_price_sdg) &&
        Date.parse(entry.effective_from) <= localMs,
    )
    .sort((a, b) => {
      if (a.branch_id && !b.branch_id) return -1;
      if (!a.branch_id && b.branch_id) return 1;
      return Date.parse(b.effective_from) - Date.parse(a.effective_from);
    });

  const matchedPrice = matchingPrices[0];
  if (!matchedPrice || expectedTotal !== roundMoney(input.total_amount_sdg)) {
    return {
      ok: false,
      conflict_type: 'tampered_payload',
      error_message: 'Tampered price or arithmetic mismatch detected',
      server_snapshot: {
        reason: 'Submitted unit_price_sdg or total_amount_sdg does not match authoritative pricing history',
        expected_total: expectedTotal,
      },
    };
  }

  const newerPrices = input.price_history
    .filter(
      (entry) =>
        entry.product_id === input.product_id &&
        (entry.branch_id === input.branch_id ||
          (entry.branch_id === null && entry.bakery_id === input.bakery_id)) &&
        Date.parse(entry.effective_from) > Date.parse(matchedPrice.effective_from) &&
        Date.parse(entry.effective_from) <= localMs,
    )
    .sort((a, b) => Date.parse(b.effective_from) - Date.parse(a.effective_from));

  const newerPrice = newerPrices[0];
  if (newerPrice) {
    const deviceSyncedAfterNewPrice =
      input.device_last_sync_at !== null &&
      Date.parse(input.device_last_sync_at) > Date.parse(newerPrice.created_at);
    const graceDeadlineMs =
      Date.parse(newerPrice.effective_from) + input.price_offline_grace_hours * 3_600_000;
    const graceExpired = localMs > graceDeadlineMs;

    if (deviceSyncedAfterNewPrice || graceExpired) {
      return {
        ok: false,
        conflict_type: 'price_mismatch',
        error_message: 'Newer authoritative price was already known or offline grace period expired',
        server_snapshot: {
          expected_price_sdg: newerPrice.unit_price_sdg,
          effective_from: newerPrice.effective_from,
          grace_hours: input.price_offline_grace_hours,
          device_last_sync_at: input.device_last_sync_at,
        },
      };
    }
  }

  return { ok: true };
}

export interface SimulatedShiftRecord {
  id: string;
  branch_id: string;
  status: 'open' | 'pending_approval' | 'approved' | 'rejected';
  opening_float_sdg: number;
  cash_sales_sdg: number;
  bank_sales_sdg: number;
  credit_sales_sdg: number;
  credit_receipts_sdg: number;
  handovers_sdg: number;
  actual_cash_counted_sdg: number | null;
}

export interface SimulatedConflictRecord {
  id: string;
  operation_uuid: string;
  conflict_type: SyncConflictType;
  entity_type: string;
  entity_id: string | null;
  client_payload: Record<string, unknown>;
  server_snapshot: Record<string, unknown>;
  error_message: string;
}

export interface DeterministicBatchState {
  server_now_iso: string;
  device_last_sync_at: string | null;
  price_offline_grace_hours: number;
  device_clock_skew_max_minutes: number;
  price_history: AuthoritativePriceEntry[];
  synced_operation_uuids: Set<string>;
  shifts: Map<string, SimulatedShiftRecord>;
  sales_count: number;
  stock_loaves_by_branch: Map<string, number>;
  conflicts: SimulatedConflictRecord[];
}

/**
 * Pure deterministic server-faithful batch processor implementing all 5 operation types
 * (`SHIFT_OPEN`, `SALE_CREATE`, `CREDIT_RECEIPT`, `CASH_HANDOVER`, `SHIFT_CLOSE`)
 * with idempotency, shift chaining, clock skew check, tamper check, and conflict isolation.
 */
export function processOfflineBatchDeterministically(
  state: DeterministicBatchState,
  operations: readonly OutboxRecord[],
): SyncBatchItemResult[] {
  const ordered = [...operations].sort((a, b) => a.local_seq - b.local_seq);
  const results: SyncBatchItemResult[] = [];
  const serverMs = Date.parse(state.server_now_iso);

  for (const op of ordered) {
    if (state.synced_operation_uuids.has(op.operation_uuid)) {
      results.push({
        operation_uuid: op.operation_uuid,
        status: 'already_synced',
      });
      continue;
    }

    const localMs = Date.parse(op.local_timestamp);
    const skewMinutes = (localMs - serverMs) / 60_000;
    if (skewMinutes > state.device_clock_skew_max_minutes) {
      const conflictId = `conf-${op.operation_uuid}`;
      state.conflicts.push({
        id: conflictId,
        operation_uuid: op.operation_uuid,
        conflict_type: 'device_clock_skew',
        entity_type: op.entity_type,
        entity_id: op.entity_id,
        client_payload: op as unknown as Record<string, unknown>,
        server_snapshot: {
          server_time: state.server_now_iso,
          skew_minutes: roundMoney(skewMinutes),
          max_allowed_minutes: state.device_clock_skew_max_minutes,
        },
        error_message: 'Device clock exceeds allowed future skew threshold',
      });
      results.push({
        operation_uuid: op.operation_uuid,
        status: 'conflict',
        conflict_type: 'device_clock_skew',
        conflict_id: conflictId,
        error_message: 'Device clock exceeds allowed future skew threshold',
      });
      continue;
    }

    const payload = op.payload as Record<string, unknown>;

    if (op.operation_type === 'SHIFT_OPEN') {
      const shiftId = String(op.entity_id || payload.cash_session_id || '');
      const hasOpenShiftInBranch = Array.from(state.shifts.values()).some(
        (shift) => shift.branch_id === op.branch_id && shift.status === 'open',
      );
      if (hasOpenShiftInBranch) {
        const conflictId = `conf-${op.operation_uuid}`;
        state.conflicts.push({
          id: conflictId,
          operation_uuid: op.operation_uuid,
          conflict_type: 'financial_rule_violation',
          entity_type: 'cash_session',
          entity_id: shiftId,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: { error: 'Branch already has an open cash session' },
          error_message: 'Branch already has an open cash session',
        });
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'financial_rule_violation',
          conflict_id: conflictId,
          error_message: 'Branch already has an open cash session',
        });
        continue;
      }

      state.shifts.set(shiftId, {
        id: shiftId,
        branch_id: op.branch_id,
        status: 'open',
        opening_float_sdg: Number(payload.opening_float_sdg ?? 0),
        cash_sales_sdg: 0,
        bank_sales_sdg: 0,
        credit_sales_sdg: 0,
        credit_receipts_sdg: 0,
        handovers_sdg: 0,
        actual_cash_counted_sdg: null,
      });
      state.synced_operation_uuids.add(op.operation_uuid);
      results.push({ operation_uuid: op.operation_uuid, status: 'synced' });
      continue;
    }

    if (op.operation_type === 'SALE_CREATE') {
      const shiftId = String(payload.cash_session_id ?? '');
      const shift = state.shifts.get(shiftId);
      if (!shift || shift.status !== 'open') {
        const conflictId = `conf-${op.operation_uuid}`;
        state.conflicts.push({
          id: conflictId,
          operation_uuid: op.operation_uuid,
          conflict_type: 'financial_rule_violation',
          entity_type: 'sale',
          entity_id: op.entity_id,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: { error: 'Cash session is not open' },
          error_message: 'Cash session is not open',
        });
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'financial_rule_violation',
          conflict_id: conflictId,
          error_message: 'Cash session is not open',
        });
        continue;
      }

      const qty = Number(payload.quantity_loaves ?? 0);
      const unitPrice = Number(payload.unit_price_sdg ?? 0);
      const total = Number(payload.total_amount_sdg ?? 0);
      const paymentMethod = String(payload.payment_method ?? 'cash');

      const validation = evaluateOfflineSaleServerRules({
        product_id: String(payload.product_id ?? ''),
        branch_id: op.branch_id,
        bakery_id: op.bakery_id,
        quantity_loaves: qty,
        unit_price_sdg: unitPrice,
        total_amount_sdg: total,
        local_timestamp: op.local_timestamp,
        server_now_iso: state.server_now_iso,
        device_last_sync_at: state.device_last_sync_at,
        price_offline_grace_hours: state.price_offline_grace_hours,
        device_clock_skew_max_minutes: state.device_clock_skew_max_minutes,
        price_history: state.price_history,
      });

      if (!validation.ok && validation.conflict_type) {
        const conflictId = `conf-${op.operation_uuid}`;
        state.conflicts.push({
          id: conflictId,
          operation_uuid: op.operation_uuid,
          conflict_type: validation.conflict_type,
          entity_type: 'sale',
          entity_id: op.entity_id,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: validation.server_snapshot ?? {},
          error_message: validation.error_message ?? 'Sale validation failed',
        });
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: validation.conflict_type,
          conflict_id: conflictId,
          error_message: validation.error_message,
        });
        continue;
      }

      if (paymentMethod === 'cash') {
        shift.cash_sales_sdg = roundMoney(shift.cash_sales_sdg + total);
      } else if (paymentMethod === 'bank_transfer') {
        shift.bank_sales_sdg = roundMoney(shift.bank_sales_sdg + total);
      } else if (paymentMethod === 'credit') {
        shift.credit_sales_sdg = roundMoney(shift.credit_sales_sdg + total);
      }

      const currentStock = state.stock_loaves_by_branch.get(op.branch_id) ?? 0;
      state.stock_loaves_by_branch.set(op.branch_id, currentStock - qty);
      state.sales_count += 1;
      state.synced_operation_uuids.add(op.operation_uuid);
      results.push({ operation_uuid: op.operation_uuid, status: 'synced' });
      continue;
    }

    if (op.operation_type === 'CASH_HANDOVER') {
      const shiftId = String(payload.cash_session_id ?? '');
      const shift = state.shifts.get(shiftId);
      const amount = Number(payload.amount_sdg ?? 0);
      if (!shift || shift.status !== 'open' || amount <= 0) {
        const conflictId = `conf-${op.operation_uuid}`;
        state.conflicts.push({
          id: conflictId,
          operation_uuid: op.operation_uuid,
          conflict_type: 'financial_rule_violation',
          entity_type: 'cash_handover',
          entity_id: op.entity_id,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: { error: 'Cash session is not open or invalid handover amount' },
          error_message: 'Cash session is not open or invalid handover amount',
        });
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'financial_rule_violation',
          conflict_id: conflictId,
          error_message: 'Cash session is not open or invalid handover amount',
        });
        continue;
      }

      shift.handovers_sdg = roundMoney(shift.handovers_sdg + amount);
      state.synced_operation_uuids.add(op.operation_uuid);
      results.push({ operation_uuid: op.operation_uuid, status: 'synced' });
      continue;
    }

    if (op.operation_type === 'CREDIT_RECEIPT') {
      const shiftId = String(payload.cash_session_id ?? '');
      const shift = state.shifts.get(shiftId);
      const amount = Number(payload.amount_sdg ?? 0);
      if (!shift || shift.status !== 'open' || amount <= 0) {
        const conflictId = `conf-${op.operation_uuid}`;
        state.conflicts.push({
          id: conflictId,
          operation_uuid: op.operation_uuid,
          conflict_type: 'financial_rule_violation',
          entity_type: 'credit_receipt',
          entity_id: op.entity_id,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: { error: 'Cash session is not open or invalid credit receipt amount' },
          error_message: 'Cash session is not open or invalid credit receipt amount',
        });
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'financial_rule_violation',
          conflict_id: conflictId,
          error_message: 'Cash session is not open or invalid credit receipt amount',
        });
        continue;
      }

      shift.credit_receipts_sdg = roundMoney(shift.credit_receipts_sdg + amount);
      state.synced_operation_uuids.add(op.operation_uuid);
      results.push({ operation_uuid: op.operation_uuid, status: 'synced' });
      continue;
    }

    if (op.operation_type === 'SHIFT_CLOSE') {
      const shiftId = String(payload.cash_session_id ?? op.entity_id ?? '');
      const shift = state.shifts.get(shiftId);
      if (!shift || shift.status !== 'open') {
        const conflictId = `conf-${op.operation_uuid}`;
        state.conflicts.push({
          id: conflictId,
          operation_uuid: op.operation_uuid,
          conflict_type: 'duplicate_shift_close',
          entity_type: 'cash_session',
          entity_id: shiftId,
          client_payload: op as unknown as Record<string, unknown>,
          server_snapshot: {
            error: 'Cash session is already closed or not found',
            current_status: shift?.status ?? null,
          },
          error_message: 'Cash session is already closed or not found',
        });
        results.push({
          operation_uuid: op.operation_uuid,
          status: 'conflict',
          conflict_type: 'duplicate_shift_close',
          conflict_id: conflictId,
          error_message: 'Cash session is already closed or not found',
        });
        continue;
      }

      shift.status = 'pending_approval';
      shift.actual_cash_counted_sdg = Number(payload.actual_cash_counted_sdg ?? 0);
      state.synced_operation_uuids.add(op.operation_uuid);
      results.push({ operation_uuid: op.operation_uuid, status: 'synced' });
      continue;
    }
  }

  state.device_last_sync_at = state.server_now_iso;
  return results;
}
