import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { OutboxRecord } from '../types/offline';
import {
  BACKOFF_SCHEDULE_MS,
  buildEmergencyOutboxExport,
  computeBackoffDelayMs,
  evaluateOfflineSaleServerRules,
  findStuckSyncingOperations,
  processOfflineBatchDeterministically,
  sortAndChunkOutboxOperations,
  summarizeOutboxCounts,
  type DeterministicBatchState,
} from './syncEngine.ts';

function makeOp(overrides: Partial<OutboxRecord> & Pick<OutboxRecord, 'operation_uuid' | 'local_seq' | 'operation_type'>): OutboxRecord {
  return {
    device_id: 'dev-1',
    organization_id: 'org-1',
    bakery_id: 'bak-1',
    branch_id: 'br-1',
    user_id: 'usr-1',
    entity_type: 'sale',
    entity_id: `ent-${overrides.local_seq}`,
    depends_on_uuid: null,
    local_timestamp: '2026-12-14T10:00:00.000Z',
    created_at: '2026-12-14T10:00:00.000Z',
    payload: {},
    sync_status: 'Pending',
    retry_count: 0,
    last_error: null,
    ...overrides,
  };
}

function makeBaseState(): DeterministicBatchState {
  return {
    server_now_iso: '2026-12-14T12:00:00.000Z',
    device_last_sync_at: '2026-12-14T08:00:00.000Z',
    price_offline_grace_hours: 24,
    device_clock_skew_max_minutes: 15,
    price_history: [
      {
        product_id: 'prod-baladi',
        branch_id: null,
        bakery_id: 'bak-1',
        unit_price_sdg: 150,
        effective_from: '2026-12-01T00:00:00.000Z',
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ],
    synced_operation_uuids: new Set(),
    shifts: new Map(),
    sales_count: 0,
    stock_loaves_by_branch: new Map([['br-1', 1000]]),
    conflicts: [],
  };
}

describe('Phase 5 Sync Engine — Outbox Scheduling, Recovery & Chunking', () => {
  it('computes exponential backoff schedule (5s, 15s, 45s, 2m, 5m)', () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6].map((retry) => computeBackoffDelayMs(retry)),
      [
        BACKOFF_SCHEDULE_MS[0],
        BACKOFF_SCHEDULE_MS[1],
        BACKOFF_SCHEDULE_MS[2],
        BACKOFF_SCHEDULE_MS[3],
        BACKOFF_SCHEDULE_MS[4],
        BACKOFF_SCHEDULE_MS[4],
      ],
    );
  });

  it('recovers operations stuck in Syncing longer than 60s after mid-upload crash', () => {
    const nowMs = Date.parse('2026-12-14T12:05:00.000Z');
    const ops: OutboxRecord[] = [
      makeOp({
        operation_uuid: 'op-stuck',
        local_seq: 1,
        operation_type: 'SALE_CREATE',
        sync_status: 'Syncing',
        syncing_started_at: '2026-12-14T12:03:30.000Z', // 90s ago -> stuck
      }),
      makeOp({
        operation_uuid: 'op-active',
        local_seq: 2,
        operation_type: 'SALE_CREATE',
        sync_status: 'Syncing',
        syncing_started_at: '2026-12-14T12:04:40.000Z', // 20s ago -> still active
      }),
      makeOp({
        operation_uuid: 'op-pending',
        local_seq: 3,
        operation_type: 'SALE_CREATE',
        sync_status: 'Pending',
      }),
    ];

    const stuck = findStuckSyncingOperations(ops, nowMs, 60_000);
    assert.equal(stuck.length, 1);
    assert.equal(stuck[0]?.operation_uuid, 'op-stuck');
  });

  it('sorts causally by local_seq, blocks children of conflicted parents, and chunks at 50', () => {
    const nowMs = Date.parse('2026-12-14T12:00:00.000Z');
    const ops: OutboxRecord[] = [
      makeOp({
        operation_uuid: 'op-parent-conflict',
        local_seq: 1,
        operation_type: 'SHIFT_OPEN',
        sync_status: 'Conflict',
      }),
      makeOp({
        operation_uuid: 'op-child-blocked',
        local_seq: 2,
        operation_type: 'SALE_CREATE',
        depends_on_uuid: 'op-parent-conflict',
        sync_status: 'Pending',
      }),
      makeOp({
        operation_uuid: 'op-seq-5',
        local_seq: 5,
        operation_type: 'SALE_CREATE',
        sync_status: 'Pending',
      }),
      makeOp({
        operation_uuid: 'op-seq-3',
        local_seq: 3,
        operation_type: 'SALE_CREATE',
        sync_status: 'Failed',
        next_retry_at: '2026-12-14T11:59:00.000Z', // due now
      }),
      makeOp({
        operation_uuid: 'op-seq-4-wait',
        local_seq: 4,
        operation_type: 'SALE_CREATE',
        sync_status: 'Failed',
        next_retry_at: '2026-12-14T12:05:00.000Z', // backoff not expired
      }),
    ];

    const chunks = sortAndChunkOutboxOperations(ops, nowMs, 1);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0]?.[0]?.operation_uuid, 'op-seq-3');
    assert.equal(chunks[1]?.[0]?.operation_uuid, 'op-seq-5');

    const counts = summarizeOutboxCounts(ops);
    assert.equal(counts.pending, 2);
    assert.equal(counts.failed, 2);
    assert.equal(counts.conflict, 1);
  });

  it('builds a valid Emergency Outbox JSON export preserving all operations', () => {
    const ops = [
      makeOp({ operation_uuid: 'op-2', local_seq: 2, operation_type: 'SALE_CREATE' }),
      makeOp({ operation_uuid: 'op-1', local_seq: 1, operation_type: 'SHIFT_OPEN' }),
    ];
    const exported = buildEmergencyOutboxExport(ops, {
      device_id: 'dev-1',
      organization_id: 'org-1',
      exported_at: '2026-12-14T12:00:00.000Z',
    });

    assert.equal(exported.schema_version, 'bakemanager.outbox.v1');
    assert.equal(exported.counts.pending, 2);
    assert.equal(exported.operations[0]?.operation_uuid, 'op-1');
    assert.equal(exported.operations[1]?.operation_uuid, 'op-2');
  });
});

describe('Phase 5 Sync Engine — Offline Shift Chaining, Idempotency & Conflict Isolation', () => {
  it('syncs full offline shift chaining (Shift #1 open -> sale -> credit receipt -> handover -> close -> Shift #2 open -> sale) with bank_transfer excluded from cash', () => {
    const state = makeBaseState();
    const batch: OutboxRecord[] = [
      makeOp({
        operation_uuid: 'op-1',
        local_seq: 1,
        operation_type: 'SHIFT_OPEN',
        entity_type: 'cash_session',
        entity_id: 'shift-1',
        payload: { cash_session_id: 'shift-1', opening_float_sdg: 10000 },
      }),
      makeOp({
        operation_uuid: 'op-2',
        local_seq: 2,
        operation_type: 'SALE_CREATE',
        entity_id: 'sale-1',
        depends_on_uuid: 'op-1',
        payload: {
          cash_session_id: 'shift-1',
          product_id: 'prod-baladi',
          quantity_loaves: 20,
          unit_price_sdg: 150,
          total_amount_sdg: 3000,
          payment_method: 'cash',
        },
      }),
      makeOp({
        operation_uuid: 'op-3',
        local_seq: 3,
        operation_type: 'SALE_CREATE',
        entity_id: 'sale-2',
        depends_on_uuid: 'op-1',
        payload: {
          cash_session_id: 'shift-1',
          product_id: 'prod-baladi',
          quantity_loaves: 10,
          unit_price_sdg: 150,
          total_amount_sdg: 1500,
          payment_method: 'bank_transfer',
        },
      }),
      makeOp({
        operation_uuid: 'op-4',
        local_seq: 4,
        operation_type: 'CREDIT_RECEIPT',
        entity_type: 'credit_receipt',
        entity_id: 'cr-1',
        depends_on_uuid: 'op-1',
        payload: { cash_session_id: 'shift-1', amount_sdg: 2000, customer_name: 'بقالة النيل' },
      }),
      makeOp({
        operation_uuid: 'op-5',
        local_seq: 5,
        operation_type: 'CASH_HANDOVER',
        entity_type: 'cash_handover',
        entity_id: 'ho-1',
        depends_on_uuid: 'op-1',
        payload: { cash_session_id: 'shift-1', amount_sdg: 5000, recipient_name: 'الخزينة' },
      }),
      makeOp({
        operation_uuid: 'op-6',
        local_seq: 6,
        operation_type: 'SHIFT_CLOSE',
        entity_type: 'cash_session',
        entity_id: 'shift-1',
        depends_on_uuid: 'op-1',
        payload: { cash_session_id: 'shift-1', actual_cash_counted_sdg: 10000 },
      }),
      makeOp({
        operation_uuid: 'op-7',
        local_seq: 7,
        operation_type: 'SHIFT_OPEN',
        entity_type: 'cash_session',
        entity_id: 'shift-2',
        depends_on_uuid: 'op-6',
        payload: { cash_session_id: 'shift-2', opening_float_sdg: 5000 },
      }),
      makeOp({
        operation_uuid: 'op-8',
        local_seq: 8,
        operation_type: 'SALE_CREATE',
        entity_id: 'sale-3',
        depends_on_uuid: 'op-7',
        payload: {
          cash_session_id: 'shift-2',
          product_id: 'prod-baladi',
          quantity_loaves: 12,
          unit_price_sdg: 150,
          total_amount_sdg: 1800,
          payment_method: 'cash',
        },
      }),
    ];

    const firstPass = processOfflineBatchDeterministically(state, batch);
    assert.equal(firstPass.length, 8);
    assert.ok(firstPass.every((item) => item.status === 'synced'));
    assert.equal(state.shifts.get('shift-1')?.status, 'pending_approval');
    assert.equal(state.shifts.get('shift-1')?.cash_sales_sdg, 3000);
    assert.equal(state.shifts.get('shift-1')?.bank_sales_sdg, 1500);
    assert.equal(state.shifts.get('shift-1')?.credit_receipts_sdg, 2000);
    assert.equal(state.shifts.get('shift-1')?.handovers_sdg, 5000);
    assert.equal(state.shifts.get('shift-2')?.status, 'open');
    assert.equal(state.shifts.get('shift-2')?.cash_sales_sdg, 1800);
    assert.equal(state.stock_loaves_by_branch.get('br-1'), 1000 - 42);
    assert.equal(state.conflicts.length, 0);

    // Duplicate retry must be 100% idempotent (zero double stock or cash deduction)
    const secondPass = processOfflineBatchDeterministically(state, batch);
    assert.ok(secondPass.every((item) => item.status === 'already_synced'));
    assert.equal(state.sales_count, 3);
    assert.equal(state.stock_loaves_by_branch.get('br-1'), 1000 - 42);
    assert.equal(state.shifts.get('shift-1')?.cash_sales_sdg, 3000);
  });

  it('accepts legitimate historical price while offline before syncing new price, and flags price_mismatch once synced after new price', () => {
    const priceHistory = [
      {
        product_id: 'prod-baladi',
        branch_id: null,
        bakery_id: 'bak-1',
        unit_price_sdg: 150,
        effective_from: '2026-12-01T00:00:00.000Z',
        created_at: '2026-12-01T00:00:00.000Z',
      },
      {
        product_id: 'prod-baladi',
        branch_id: null,
        bakery_id: 'bak-1',
        unit_price_sdg: 175,
        effective_from: '2026-12-14T09:00:00.000Z',
        created_at: '2026-12-14T09:00:00.000Z',
      },
    ];

    // Device last synced at 08:00 (BEFORE 09:00 price update), sale at 10:30 (within 24h grace) -> ALLOWED
    const offlineGraceResult = evaluateOfflineSaleServerRules({
      product_id: 'prod-baladi',
      branch_id: 'br-1',
      bakery_id: 'bak-1',
      quantity_loaves: 10,
      unit_price_sdg: 150,
      total_amount_sdg: 1500,
      local_timestamp: '2026-12-14T10:30:00.000Z',
      server_now_iso: '2026-12-14T12:00:00.000Z',
      device_last_sync_at: '2026-12-14T08:00:00.000Z',
      price_offline_grace_hours: 24,
      device_clock_skew_max_minutes: 15,
      price_history: priceHistory,
    });
    assert.equal(offlineGraceResult.ok, true);

    // Device ALREADY synced at 09:30 (AFTER 09:00 price update) -> CONFLICT price_mismatch
    const knownPriceViolation = evaluateOfflineSaleServerRules({
      product_id: 'prod-baladi',
      branch_id: 'br-1',
      bakery_id: 'bak-1',
      quantity_loaves: 10,
      unit_price_sdg: 150,
      total_amount_sdg: 1500,
      local_timestamp: '2026-12-14T10:30:00.000Z',
      server_now_iso: '2026-12-14T12:00:00.000Z',
      device_last_sync_at: '2026-12-14T09:30:00.000Z',
      price_offline_grace_hours: 24,
      device_clock_skew_max_minutes: 15,
      price_history: priceHistory,
    });
    assert.equal(knownPriceViolation.ok, false);
    assert.equal(knownPriceViolation.conflict_type, 'price_mismatch');
  });

  it('isolates tampered_payload and device_clock_skew into sync_conflicts without blocking valid sales', () => {
    const state = makeBaseState();
    state.shifts.set('shift-1', {
      id: 'shift-1',
      branch_id: 'br-1',
      status: 'open',
      opening_float_sdg: 5000,
      cash_sales_sdg: 0,
      bank_sales_sdg: 0,
      credit_sales_sdg: 0,
      credit_receipts_sdg: 0,
      handovers_sdg: 0,
      actual_cash_counted_sdg: null,
    });

    const results = processOfflineBatchDeterministically(state, [
      makeOp({
        operation_uuid: 'op-tampered',
        local_seq: 1,
        operation_type: 'SALE_CREATE',
        entity_id: 'sale-tamper',
        payload: {
          cash_session_id: 'shift-1',
          product_id: 'prod-baladi',
          quantity_loaves: 10,
          unit_price_sdg: 10, // Forged price!
          total_amount_sdg: 100,
          payment_method: 'cash',
        },
      }),
      makeOp({
        operation_uuid: 'op-skew',
        local_seq: 2,
        operation_type: 'SALE_CREATE',
        entity_id: 'sale-skew',
        local_timestamp: '2026-12-14T13:00:00.000Z', // 60 mins in future (>15m threshold)
        payload: {
          cash_session_id: 'shift-1',
          product_id: 'prod-baladi',
          quantity_loaves: 5,
          unit_price_sdg: 150,
          total_amount_sdg: 750,
          payment_method: 'cash',
        },
      }),
      makeOp({
        operation_uuid: 'op-valid',
        local_seq: 3,
        operation_type: 'SALE_CREATE',
        entity_id: 'sale-valid',
        payload: {
          cash_session_id: 'shift-1',
          product_id: 'prod-baladi',
          quantity_loaves: 6,
          unit_price_sdg: 150,
          total_amount_sdg: 900,
          payment_method: 'cash',
        },
      }),
    ]);

    assert.equal(results[0]?.status, 'conflict');
    assert.equal(results[0]?.conflict_type, 'tampered_payload');
    assert.equal(results[1]?.status, 'conflict');
    assert.equal(results[1]?.conflict_type, 'device_clock_skew');
    assert.equal(results[2]?.status, 'synced');
    assert.equal(state.conflicts.length, 2);
    assert.equal(state.sales_count, 1);
  });
});
