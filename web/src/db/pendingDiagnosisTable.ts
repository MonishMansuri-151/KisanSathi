import type { SupportedLanguage } from '../types/auth';
import {
  normalizeStorageError,
  offlineDb,
  type KisanSathiOfflineDB,
  type OfflineOwnerScope,
  type PendingDiagnosisRow,
  type PendingQueueStatus,
  type StoredPendingImage,
} from './database';

export interface EnqueueDiagnosisInput {
  ownerScope: OfflineOwnerScope;
  cropName: string;
  growthStage?: string;
  language: SupportedLanguage;
  symptoms?: string;
  district?: string;
  compressedImages: StoredPendingImage[];
  localId?: string;
}

export const MAX_PENDING_RETRIES = 3;

export const pendingDiagnosisTable = {
  async enqueue(
    input: EnqueueDiagnosisInput,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<PendingDiagnosisRow> {
    try {
      const localId = input.localId ?? crypto.randomUUID();
      const existing = await db.pendingDiagnoses
        .where('local_id')
        .equals(localId)
        .first();

      if (
        existing &&
        existing.owner_scope === input.ownerScope &&
        (existing.queue_status === 'pending' || existing.queue_status === 'processing')
      ) {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const row: PendingDiagnosisRow = {
        queue_id: localId,
        local_id: localId,
        owner_scope: input.ownerScope,
        request_metadata: {
          cropName: input.cropName.trim(),
          growthStage: input.growthStage?.trim() || undefined,
          language: input.language,
          symptoms: input.symptoms?.trim() || undefined,
          district: input.district?.trim() || undefined,
        },
        compressed_images: input.compressedImages,
        language: input.language,
        created_at: nowIso,
        updated_at: nowIso,
        retry_count: 0,
        next_retry_at: null,
        queue_status: 'pending',
        last_error: null,
        server_diagnosis_id: null,
      };

      await db.pendingDiagnoses.put(row);
      return row;
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async listForScope(
    ownerScope: OfflineOwnerScope,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<PendingDiagnosisRow[]> {
    try {
      const rows = await db.pendingDiagnoses
        .where('owner_scope')
        .equals(ownerScope)
        .toArray();
      return rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async listRunnableForScope(
    ownerScope: OfflineOwnerScope,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<PendingDiagnosisRow[]> {
    const all = await this.listForScope(ownerScope, db);
    const nowMs = Date.now();
    return all.filter((item) => {
      if (item.queue_status === 'pending') return true;
      if (item.queue_status === 'failed' && item.retry_count < MAX_PENDING_RETRIES) {
        if (!item.next_retry_at) return true;
        return Date.parse(item.next_retry_at) <= nowMs;
      }
      return false;
    });
  },

  async updateStatus(
    queueId: string,
    updates: {
      queue_status: PendingQueueStatus;
      retry_count?: number;
      next_retry_at?: string | null;
      last_error?: string | null;
      server_diagnosis_id?: string | null;
      clearImages?: boolean;
    },
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<void> {
    try {
      const patch: Partial<PendingDiagnosisRow> = {
        queue_status: updates.queue_status,
        updated_at: new Date().toISOString(),
      };
      if (updates.retry_count !== undefined) {
        patch.retry_count = updates.retry_count;
      }
      if (updates.next_retry_at !== undefined) {
        patch.next_retry_at = updates.next_retry_at;
      }
      if (updates.last_error !== undefined) {
        patch.last_error = updates.last_error;
      }
      if (updates.server_diagnosis_id !== undefined) {
        patch.server_diagnosis_id = updates.server_diagnosis_id;
      }
      if (updates.clearImages) {
        patch.compressed_images = [];
      }
      await db.pendingDiagnoses.update(queueId, patch);
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async removeForScope(
    ownerScope: OfflineOwnerScope,
    queueId: string,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<boolean> {
    try {
      const existing = await db.pendingDiagnoses.get(queueId);
      if (!existing || existing.owner_scope !== ownerScope) {
        return false;
      }
      await db.pendingDiagnoses.delete(queueId);
      return true;
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },
};
