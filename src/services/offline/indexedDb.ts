import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { IndexedDbStatusSnapshot, OutboxRecord } from '../../types/offline';
import { isIndexedDbSupported, requestPersistentStorage } from '../../lib/storage';

export const LOCAL_DB_NAME = 'bakemanager_local_db' as const;
export const LOCAL_DB_VERSION = 1 as const;

export const LOCAL_DB_STORES = [
  'bootstrap_meta',
  'auth_context',
  'reference_cache',
  'local_cash_sessions',
  'local_sales',
  'local_cash_events',
  'outbox_queue',
  'sync_history_log',
] as const;

export interface BakeManagerLocalDbSchema extends DBSchema {
  bootstrap_meta: {
    key: string;
    value: { key: string; value: unknown; updated_at: string };
  };
  auth_context: {
    key: string;
    value: { user_id: string; payload: unknown; offline_expires_at: string };
  };
  reference_cache: {
    key: string;
    value: { entity_key: string; payload: unknown; updated_at: string };
  };
  local_cash_sessions: {
    key: string;
    value: { id: string; status: string; opened_at: string; payload: unknown };
  };
  local_sales: {
    key: string;
    value: { id: string; cash_session_id: string; local_created_at: string; payload: unknown };
  };
  local_cash_events: {
    key: string;
    value: { id: string; cash_session_id: string; local_created_at: string; payload: unknown };
  };
  outbox_queue: {
    key: string;
    value: OutboxRecord;
    indexes: {
      'by-sync-status': string;
      'by-local-seq': number;
    };
  };
  sync_history_log: {
    key: string;
    value: { id: string; recorded_at: string; summary: unknown };
  };
}

let dbPromise: Promise<IDBPDatabase<BakeManagerLocalDbSchema>> | null = null;

/**
 * Opens the IndexedDB boundary defined in Phase 1 (05-offline-sync-design.md).
 * Creates schema object stores only; Phase 2 does not write business records.
 */
export function openLocalDatabase(): Promise<IDBPDatabase<BakeManagerLocalDbSchema>> {
  if (!isIndexedDbSupported()) {
    return Promise.reject(new Error('IndexedDB is not supported in this environment.'));
  }

  if (!dbPromise) {
    dbPromise = openDB<BakeManagerLocalDbSchema>(LOCAL_DB_NAME, LOCAL_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('bootstrap_meta')) {
          db.createObjectStore('bootstrap_meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('auth_context')) {
          db.createObjectStore('auth_context', { keyPath: 'user_id' });
        }
        if (!db.objectStoreNames.contains('reference_cache')) {
          db.createObjectStore('reference_cache', { keyPath: 'entity_key' });
        }
        if (!db.objectStoreNames.contains('local_cash_sessions')) {
          db.createObjectStore('local_cash_sessions', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('local_sales')) {
          db.createObjectStore('local_sales', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('local_cash_events')) {
          db.createObjectStore('local_cash_events', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('outbox_queue')) {
          const outboxStore = db.createObjectStore('outbox_queue', {
            keyPath: 'operation_uuid',
          });
          outboxStore.createIndex('by-sync-status', 'sync_status');
          outboxStore.createIndex('by-local-seq', 'local_seq');
        }
        if (!db.objectStoreNames.contains('sync_history_log')) {
          db.createObjectStore('sync_history_log', { keyPath: 'id' });
        }
      },
    });
  }

  return dbPromise;
}

export async function inspectIndexedDbBoundary(): Promise<IndexedDbStatusSnapshot> {
  const supported = isIndexedDbSupported();
  let persistent: boolean | null = null;

  if (supported) {
    await openLocalDatabase();
    persistent = await requestPersistentStorage();
  }

  return {
    isSupported: supported,
    databaseName: LOCAL_DB_NAME,
    schemaVersion: LOCAL_DB_VERSION,
    isPersistentStorageGranted: persistent,
  };
}
