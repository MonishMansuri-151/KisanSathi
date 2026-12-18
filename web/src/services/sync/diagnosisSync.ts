import {
  MAX_PENDING_RETRIES,
  diagnosisTable,
  pendingDiagnosisTable,
  type OfflineOwnerScope,
  type PendingDiagnosisRow,
} from '../../db';
import { ApiClientError } from '../apiClient';
import { diagnosisApiService } from '../diagnosisApiService';
import { reconcileServerDiagnoses } from './conflictResolver';

export interface PendingSyncSummary {
  processed: number;
  succeeded: number;
  failed: number;
  requiresAttention: number;
  authExpired: boolean;
  lastError: string | null;
}

function isPermanentValidationError(status: number): boolean {
  return status === 400 || status === 413 || status === 415 || status === 422;
}

function computeNextRetryIso(retryCount: number): string {
  const delayMs = Math.min(5 * 60 * 1000, 15_000 * Math.pow(2, Math.max(0, retryCount - 1)));
  return new Date(Date.now() + delayMs).toISOString();
}

export async function processPendingQueueItem(
  item: PendingDiagnosisRow
): Promise<'succeeded' | 'failed' | 'requires_attention' | 'auth_expired'> {
  if (!item.compressed_images || item.compressed_images.length === 0) {
    await pendingDiagnosisTable.updateStatus(item.queue_id, {
      queue_status: 'requires_attention',
      last_error: 'Queued images are missing. Please remove this item and submit again.',
    });
    return 'requires_attention';
  }

  await pendingDiagnosisTable.updateStatus(item.queue_id, {
    queue_status: 'processing',
    last_error: null,
  });

  try {
    const response = await diagnosisApiService.submitPreparedImages({
      images: item.compressed_images.map(
        (img) => new File([img.blob], img.name, { type: img.type })
      ),
      cropName: item.request_metadata.cropName,
      growthStage: item.request_metadata.growthStage,
      language: item.request_metadata.language,
      symptoms: item.request_metadata.symptoms,
      district: item.request_metadata.district,
      clientRequestId: item.local_id,
    });

    if (!response?.result || typeof response.result.condition_name !== 'string') {
      throw new ApiClientError('Server returned an incomplete diagnosis response.', 502, 'INVALID_RESPONSE');
    }

    await diagnosisTable.saveDiagnosis(response, item.owner_scope, {
      localId: item.local_id,
      syncStatus: response.persisted ? 'synced' : 'local_only',
    });

    await pendingDiagnosisTable.updateStatus(item.queue_id, {
      queue_status: 'completed',
      last_error: null,
      server_diagnosis_id: response.diagnosis_id,
      clearImages: true,
    });

    return 'succeeded';
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
      await pendingDiagnosisTable.updateStatus(item.queue_id, {
        queue_status: 'pending',
        last_error: 'Authentication session expired. Sign in again to resume upload.',
      });
      return 'auth_expired';
    }

    const message =
      error instanceof ApiClientError
        ? error.message
        : 'Temporary network error while submitting diagnosis.';

    if (error instanceof ApiClientError && isPermanentValidationError(error.status)) {
      await pendingDiagnosisTable.updateStatus(item.queue_id, {
        queue_status: 'requires_attention',
        last_error: message,
      });
      return 'requires_attention';
    }

    const nextRetryCount = item.retry_count + 1;
    if (nextRetryCount >= MAX_PENDING_RETRIES) {
      await pendingDiagnosisTable.updateStatus(item.queue_id, {
        queue_status: 'requires_attention',
        retry_count: nextRetryCount,
        next_retry_at: null,
        last_error: message,
      });
      return 'requires_attention';
    }

    await pendingDiagnosisTable.updateStatus(item.queue_id, {
      queue_status: 'failed',
      retry_count: nextRetryCount,
      next_retry_at: computeNextRetryIso(nextRetryCount),
      last_error: message,
    });
    return 'failed';
  }
}

export async function syncPendingDiagnoses(
  ownerScope: OfflineOwnerScope,
  options?: { includeFailed?: boolean }
): Promise<PendingSyncSummary> {
  const allItems = await pendingDiagnosisTable.listForScope(ownerScope);
  const runnable = options?.includeFailed
    ? allItems.filter((item) => item.queue_status === 'pending' || item.queue_status === 'failed')
    : await pendingDiagnosisTable.listRunnableForScope(ownerScope);

  const summary: PendingSyncSummary = {
    processed: 0,
    succeeded: 0,
    failed: 0,
    requiresAttention: 0,
    authExpired: false,
    lastError: null,
  };

  for (const item of runnable) {
    summary.processed += 1;
    const outcome = await processPendingQueueItem(item);
    if (outcome === 'succeeded') {
      summary.succeeded += 1;
    } else if (outcome === 'auth_expired') {
      summary.authExpired = true;
      summary.lastError = 'Sign in again to sync authenticated diagnosis requests.';
      break;
    } else if (outcome === 'requires_attention') {
      summary.requiresAttention += 1;
      const latest = await pendingDiagnosisTable.listForScope(ownerScope);
      summary.lastError =
        latest.find((r) => r.queue_id === item.queue_id)?.last_error ?? summary.lastError;
    } else {
      summary.failed += 1;
      const latest = await pendingDiagnosisTable.listForScope(ownerScope);
      summary.lastError =
        latest.find((r) => r.queue_id === item.queue_id)?.last_error ?? summary.lastError;
    }
  }

  return summary;
}

export async function refreshAuthenticatedDiagnosisHistory(
  ownerScope: OfflineOwnerScope
): Promise<number> {
  if (ownerScope === 'guest') {
    return 0;
  }

  const historyResp = await diagnosisApiService.listHistory({ limit: 50, offset: 0 });
  const localRows = await diagnosisTable.listForScope(ownerScope);
  const reconciled = reconcileServerDiagnoses(historyResp.items, localRows);

  for (const item of reconciled) {
    await diagnosisTable.saveDiagnosis(item.response, ownerScope, {
      localId: item.localId,
      syncStatus: 'synced',
    });
  }

  return reconciled.length;
}
