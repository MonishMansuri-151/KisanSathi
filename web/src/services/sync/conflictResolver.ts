import type { StoredDiagnosisRow } from '../../db';
import type { DiagnosisCreateResponse } from '../../types/diagnosis';

export interface ReconciledRecord {
  response: DiagnosisCreateResponse;
  localId: string;
}

/**
 * Reconcile authoritative server diagnosis records against local IndexedDB rows.
 * Server records always win for synced items and are deduplicated by server_id.
 */
export function reconcileServerDiagnoses(
  serverItems: DiagnosisCreateResponse[],
  localRows: StoredDiagnosisRow[]
): ReconciledRecord[] {
  const byServerId = new Map<string, StoredDiagnosisRow>();
  const byClientId = new Map<string, StoredDiagnosisRow>();

  for (const row of localRows) {
    if (row.server_id) {
      byServerId.set(row.server_id, row);
    }
    byClientId.set(row.local_id, row);
  }

  return serverItems
    .filter((item) => Boolean(item.diagnosis_id))
    .map((item) => {
      const serverId = item.diagnosis_id!;
      const existingByServer = byServerId.get(serverId);
      const existingByClient = item.client_request_id
        ? byClientId.get(item.client_request_id)
        : undefined;

      const existing = existingByServer ?? existingByClient;
      const localId = existing?.local_id ?? item.client_request_id ?? serverId;

      return {
        response: item,
        localId,
      };
    });
}
