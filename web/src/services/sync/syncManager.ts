import {
  pendingDiagnosisTable,
  settingsTable,
  type OfflineOwnerScope,
} from '../../db';
import { ApiClientError } from '../apiClient';
import { refreshPublicOfflineCaches } from './cacheSync';
import {
  refreshAuthenticatedDiagnosisHistory,
  syncPendingDiagnoses,
} from './diagnosisSync';

export interface SyncRunResult {
  started: boolean;
  queuedProcessed: number;
  queuedSucceeded: number;
  queuedFailed: number;
  queuedNeedsAttention: number;
  historyRefreshedCount: number;
  productsCached: number;
  weatherUpdated: boolean;
  authExpired: boolean;
  errorMessage: string | null;
  completedAt: string | null;
}

class SyncCoordinator {
  private activePromise: Promise<SyncRunResult> | null = null;
  private followUpOptions: {
    ownerScope: OfflineOwnerScope;
    includeFailed?: boolean;
    district?: string;
  } | null = null;

  isSyncing(): boolean {
    return this.activePromise !== null;
  }

  async runSync(options: {
    ownerScope: OfflineOwnerScope;
    includeFailed?: boolean;
    district?: string;
  }): Promise<SyncRunResult> {
    if (this.activePromise) {
      // Queue at least one follow-up pass so items added mid-sync are never dropped.
      this.followUpOptions = {
        ownerScope: options.ownerScope,
        includeFailed: Boolean(
          (this.followUpOptions?.ownerScope === options.ownerScope &&
            this.followUpOptions?.includeFailed) ||
            options.includeFailed
        ),
        district: options.district ?? this.followUpOptions?.district,
      };
      return this.activePromise;
    }

    this.activePromise = this.runWithFollowUps(options).finally(() => {
      this.activePromise = null;
      this.followUpOptions = null;
    });
    return this.activePromise;
  }

  private async runWithFollowUps(initialOptions: {
    ownerScope: OfflineOwnerScope;
    includeFailed?: boolean;
    district?: string;
  }): Promise<SyncRunResult> {
    let result = await this.executeSync(initialOptions);
    let iterations = 0;

    while (this.followUpOptions !== null && iterations < 5) {
      const next = this.followUpOptions;
      this.followUpOptions = null;
      iterations += 1;
      result = await this.executeSync(next);
    }

    return result;
  }

  private async executeSync(options: {
    ownerScope: OfflineOwnerScope;
    includeFailed?: boolean;
    district?: string;
  }): Promise<SyncRunResult> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        started: false,
        queuedProcessed: 0,
        queuedSucceeded: 0,
        queuedFailed: 0,
        queuedNeedsAttention: 0,
        historyRefreshedCount: 0,
        productsCached: 0,
        weatherUpdated: false,
        authExpired: false,
        errorMessage: 'Device is offline. Synchronization will resume when connected.',
        completedAt: null,
      };
    }

    let queueSummary = {
      processed: 0,
      succeeded: 0,
      failed: 0,
      requiresAttention: 0,
      authExpired: false,
      lastError: null as string | null,
    };

    try {
      queueSummary = await syncPendingDiagnoses(options.ownerScope, {
        includeFailed: options.includeFailed,
      });
    } catch (err) {
      queueSummary.lastError =
        err instanceof Error ? err.message : 'Unable to process pending diagnosis queue.';
    }

    let historyRefreshedCount = 0;
    let authExpired = queueSummary.authExpired;
    let historyError: string | null = null;

    if (options.ownerScope !== 'guest' && !authExpired) {
      try {
        historyRefreshedCount = await refreshAuthenticatedDiagnosisHistory(
          options.ownerScope
        );
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          authExpired = true;
          historyError = 'Authentication session expired. Please sign in again.';
        } else {
          historyError =
            err instanceof Error ? err.message : 'Failed to refresh diagnosis history.';
        }
      }
    }

    const cacheSummary = await refreshPublicOfflineCaches({
      district: options.district,
    });

    const completedAt = new Date().toISOString();
    const errorMessage = queueSummary.lastError ?? historyError ?? null;

    if (!errorMessage) {
      try {
        await settingsTable.set('last_sync_at', completedAt);
      } catch {
        // Non-fatal if settings write fails.
      }
    }

    return {
      started: true,
      queuedProcessed: queueSummary.processed,
      queuedSucceeded: queueSummary.succeeded,
      queuedFailed: queueSummary.failed,
      queuedNeedsAttention: queueSummary.requiresAttention,
      historyRefreshedCount,
      productsCached: cacheSummary.productsCached,
      weatherUpdated: cacheSummary.weatherUpdated,
      authExpired,
      errorMessage,
      completedAt,
    };
  }

  async getPendingCount(ownerScope: OfflineOwnerScope): Promise<number> {
    const items = await pendingDiagnosisTable.listForScope(ownerScope);
    return items.filter(
      (item) =>
        item.queue_status === 'pending' ||
        item.queue_status === 'processing' ||
        item.queue_status === 'failed'
    ).length;
  }
}

export const syncManager = new SyncCoordinator();
