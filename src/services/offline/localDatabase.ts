import type { IndexedDbStatusSnapshot } from '../../types/offline';
import { inspectIndexedDbBoundary, LOCAL_DB_STORES, openLocalDatabase } from './indexedDb';

export interface LocalDatabaseService {
  getStoreNames(): readonly string[];
  initializeBoundary(): Promise<IndexedDbStatusSnapshot>;
  isReady(): Promise<boolean>;
}

export class IndexedDbBoundaryService implements LocalDatabaseService {
  getStoreNames(): readonly string[] {
    return LOCAL_DB_STORES;
  }

  async initializeBoundary(): Promise<IndexedDbStatusSnapshot> {
    return inspectIndexedDbBoundary();
  }

  async isReady(): Promise<boolean> {
    try {
      await openLocalDatabase();
      return true;
    } catch {
      return false;
    }
  }
}

export const localDatabaseService: LocalDatabaseService = new IndexedDbBoundaryService();
