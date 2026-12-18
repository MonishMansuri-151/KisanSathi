import { create } from 'zustand';
import {
  OfflineStorageError,
  settingsTable,
  type OfflineOwnerScope,
} from '../db';
import { syncManager, type SyncRunResult } from '../services/sync';

export type OfflineSyncState = 'idle' | 'syncing' | 'success' | 'error';

interface OfflineStoreState {
  isOnline: boolean;
  syncState: OfflineSyncState;
  pendingCount: number;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  storageError: string | null;
  activeScope: OfflineOwnerScope;

  setOnline: (online: boolean) => void;
  setActiveScope: (scope: OfflineOwnerScope) => void;
  setStorageError: (message: string | null) => void;
  refreshPendingCount: (scope?: OfflineOwnerScope) => Promise<number>;
  loadInitialState: (scope: OfflineOwnerScope) => Promise<void>;
  syncNow: (options?: {
    scope?: OfflineOwnerScope;
    includeFailed?: boolean;
    district?: string;
  }) => Promise<SyncRunResult>;
  clearAccountErrors: () => void;
}

export const useOfflineStore = create<OfflineStoreState>((set, get) => ({
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncState: 'idle',
  pendingCount: 0,
  lastSyncAt: null,
  lastSyncError: null,
  storageError: null,
  activeScope: 'guest',

  setOnline: (online) => set({ isOnline: online }),

  setActiveScope: (scope) => set({ activeScope: scope }),

  setStorageError: (message) => set({ storageError: message }),

  clearAccountErrors: () => set({ lastSyncError: null, storageError: null, syncState: 'idle' }),

  refreshPendingCount: async (scope) => {
    const targetScope = scope ?? get().activeScope;
    try {
      const count = await syncManager.getPendingCount(targetScope);
      set({ pendingCount: count, storageError: null });
      return count;
    } catch (error) {
      if (error instanceof OfflineStorageError) {
        set({ storageError: error.message });
      }
      return 0;
    }
  },

  loadInitialState: async (scope) => {
    set({ activeScope: scope });
    try {
      const [count, lastSync] = await Promise.all([
        syncManager.getPendingCount(scope),
        settingsTable.get<string>('last_sync_at'),
      ]);
      set({
        pendingCount: count,
        lastSyncAt: lastSync,
        storageError: null,
      });
    } catch (error) {
      if (error instanceof OfflineStorageError) {
        set({ storageError: error.message });
      }
    }
  },

  syncNow: async (options) => {
    const targetScope = options?.scope ?? get().activeScope;
    set({ syncState: 'syncing', lastSyncError: null });

    const result = await syncManager.runSync({
      ownerScope: targetScope,
      includeFailed: options?.includeFailed,
      district: options?.district,
    });

    await get().refreshPendingCount(targetScope);

    if (!result.started || result.errorMessage) {
      set({
        syncState: 'error',
        lastSyncError: result.errorMessage,
      });
    } else {
      set({
        syncState: 'success',
        lastSyncAt: result.completedAt,
        lastSyncError: null,
      });
    }

    return result;
  },
}));
