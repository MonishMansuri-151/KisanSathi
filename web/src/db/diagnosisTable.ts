import type { DiagnosisCreateResponse } from '../types/diagnosis';
import {
  normalizeStorageError,
  offlineDb,
  type KisanSathiOfflineDB,
  type LocalSyncStatus,
  type OfflineOwnerScope,
  type StoredDiagnosisRow,
} from './database';

export interface HistoryQueryFilters {
  search?: string;
  crop?: string;
  dateFrom?: string;
  dateTo?: string;
}

export const diagnosisTable = {
  async saveDiagnosis(
    response: DiagnosisCreateResponse,
    ownerScope: OfflineOwnerScope,
    options?: { localId?: string; syncStatus?: LocalSyncStatus; db?: KisanSathiOfflineDB }
  ): Promise<StoredDiagnosisRow> {
    const db = options?.db ?? offlineDb;
    const nowIso = new Date().toISOString();

    try {
      let existing: StoredDiagnosisRow | undefined;
      if (response.diagnosis_id) {
        existing = await db.diagnoses
          .where('[owner_scope+server_id]')
          .equals([ownerScope, response.diagnosis_id])
          .first();
      }
      if (!existing && response.client_request_id) {
        const byClientId = await db.diagnoses.get(response.client_request_id);
        if (byClientId && byClientId.owner_scope === ownerScope) {
          existing = byClientId;
        }
      }

      const localId =
        existing?.local_id ??
        options?.localId ??
        response.client_request_id ??
        response.diagnosis_id ??
        crypto.randomUUID();

      const syncStatus: LocalSyncStatus =
        options?.syncStatus ?? (response.persisted && response.diagnosis_id ? 'synced' : 'local_only');

      const row: StoredDiagnosisRow = {
        local_id: localId,
        server_id: response.diagnosis_id ?? existing?.server_id ?? null,
        owner_scope: ownerScope,
        crop_name: response.crop_name,
        condition_name: response.result.condition_name,
        category: response.result.category,
        confidence: response.result.confidence,
        severity: response.result.severity,
        diagnosis_result: response.result,
        growth_stage: response.growth_stage,
        district: response.district,
        symptoms_reported: response.symptoms_reported,
        language: response.language,
        sync_status: syncStatus,
        created_at: response.created_at || existing?.created_at || nowIso,
        updated_at: nowIso,
      };

      await db.diagnoses.put(row);
      return row;
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async listForScope(
    ownerScope: OfflineOwnerScope,
    filters: HistoryQueryFilters = {},
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<StoredDiagnosisRow[]> {
    try {
      const rows = await db.diagnoses
        .where('owner_scope')
        .equals(ownerScope)
        .toArray();

      const searchLower = filters.search?.trim().toLowerCase() ?? '';
      const cropLower = filters.crop?.trim().toLowerCase() ?? '';
      const fromTime = filters.dateFrom ? Date.parse(`${filters.dateFrom}T00:00:00.000Z`) : null;
      const toTime = filters.dateTo ? Date.parse(`${filters.dateTo}T23:59:59.999Z`) : null;

      return rows
        .filter((row) => row.sync_status !== 'pending_delete')
        .filter((row) => {
          if (cropLower && !row.crop_name.toLowerCase().includes(cropLower)) {
            return false;
          }
          if (searchLower) {
            const haystack = `${row.crop_name} ${row.condition_name} ${row.category}`.toLowerCase();
            if (!haystack.includes(searchLower)) {
              return false;
            }
          }
          const createdMs = Date.parse(row.created_at);
          if (fromTime !== null && !Number.isNaN(createdMs) && createdMs < fromTime) {
            return false;
          }
          if (toTime !== null && !Number.isNaN(createdMs) && createdMs > toTime) {
            return false;
          }
          return true;
        })
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async getByIdForScope(
    ownerScope: OfflineOwnerScope,
    id: string,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<StoredDiagnosisRow | null> {
    try {
      const direct = await db.diagnoses.get(id);
      if (direct && direct.owner_scope === ownerScope) {
        return direct;
      }
      const byServer = await db.diagnoses
        .where('[owner_scope+server_id]')
        .equals([ownerScope, id])
        .first();
      return byServer ?? null;
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async deleteByIdForScope(
    ownerScope: OfflineOwnerScope,
    localId: string,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<boolean> {
    try {
      const existing = await db.diagnoses.get(localId);
      if (!existing || existing.owner_scope !== ownerScope) {
        return false;
      }
      await db.diagnoses.delete(localId);
      return true;
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async clearAuthenticatedUserData(
    ownerScope: OfflineOwnerScope,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<void> {
    if (ownerScope === 'guest') {
      return;
    }
    try {
      await db.diagnoses.where('owner_scope').equals(ownerScope).delete();
      await db.pendingDiagnoses.where('owner_scope').equals(ownerScope).delete();
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },
};
