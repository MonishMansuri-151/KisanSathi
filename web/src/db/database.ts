import Dexie, { type Table } from 'dexie';
import type { SupportedLanguage } from '../types/auth';
import type { DiagnosisCreateResponse, GeminiDiagnosisPayload } from '../types/diagnosis';
import type {
  MarketplaceProductDetailResponse,
  MarketplaceProductSummary,
} from '../types/marketplace';
import type { TreatmentRecommendationResponse } from '../types/treatment';
import type { WeatherForecastResponse } from '../types/weather';

export type OfflineOwnerScope = 'guest' | `user:${string}`;

export type LocalSyncStatus = 'local_only' | 'synced' | 'pending_delete';

export type PendingQueueStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'requires_attention';

export interface StoredDiagnosisRow {
  local_id: string;
  server_id: string | null;
  owner_scope: OfflineOwnerScope;
  crop_name: string;
  condition_name: string;
  category: string;
  confidence: number;
  severity: string;
  diagnosis_result: GeminiDiagnosisPayload;
  growth_stage: string | null;
  district: string | null;
  symptoms_reported: string | null;
  language: SupportedLanguage;
  sync_status: LocalSyncStatus;
  created_at: string;
  updated_at: string;
}

export interface StoredPendingImage {
  name: string;
  type: string;
  blob: Blob;
}

export interface PendingDiagnosisRow {
  queue_id: string;
  local_id: string;
  owner_scope: OfflineOwnerScope;
  request_metadata: {
    cropName: string;
    growthStage?: string;
    language: SupportedLanguage;
    symptoms?: string;
    district?: string;
  };
  compressed_images: StoredPendingImage[];
  language: SupportedLanguage;
  created_at: string;
  updated_at: string;
  retry_count: number;
  next_retry_at: string | null;
  queue_status: PendingQueueStatus;
  last_error: string | null;
  server_diagnosis_id: string | null;
}

export interface CachedProductRow {
  product_id: string;
  product_data: MarketplaceProductSummary;
  detail_data: MarketplaceProductDetailResponse | null;
  cached_at: string;
  last_updated_at: string;
  expires_at: string;
}

export interface CachedTreatmentRow {
  cache_key: string;
  condition_key: string;
  crop_name: string;
  language: SupportedLanguage;
  treatment_data: TreatmentRecommendationResponse;
  cached_at: string;
  expires_at: string;
}

export interface CachedWeatherRow {
  location_key: string;
  weather_data: WeatherForecastResponse;
  fetched_at: string;
  expires_at: string;
}

export interface OfflineSettingRow {
  key: string;
  value: unknown;
  updated_at: string;
}

export class OfflineStorageError extends Error {
  readonly code: 'QUOTA_EXCEEDED' | 'STORAGE_ERROR';

  constructor(message: string, code: 'QUOTA_EXCEEDED' | 'STORAGE_ERROR') {
    super(message);
    this.name = 'OfflineStorageError';
    this.code = code;
  }
}

export function normalizeStorageError(error: unknown): OfflineStorageError {
  if (error instanceof OfflineStorageError) {
    return error;
  }
  const errName = error instanceof Error ? error.name : '';
  const errMsg = error instanceof Error ? error.message : String(error);
  if (
    errName === 'QuotaExceededError' ||
    /quota/i.test(errMsg)
  ) {
    return new OfflineStorageError(
      'Browser offline storage quota exceeded. Delete older cached data or pending items and try again.',
      'QUOTA_EXCEEDED'
    );
  }
  return new OfflineStorageError(
    'Unable to access browser offline storage (IndexedDB).',
    'STORAGE_ERROR'
  );
}

export function buildOwnerScope(uid: string | null | undefined): OfflineOwnerScope {
  if (uid && uid.trim()) {
    return `user:${uid.trim()}`;
  }
  return 'guest';
}

export function storedRowToDiagnosisResponse(
  row: StoredDiagnosisRow
): DiagnosisCreateResponse {
  return {
    diagnosis_id: row.server_id,
    client_request_id: row.local_id,
    persisted: row.sync_status === 'synced' && Boolean(row.server_id),
    crop_name: row.crop_name,
    growth_stage: row.growth_stage,
    language: row.language,
    district: row.district,
    symptoms_reported: row.symptoms_reported,
    created_at: row.created_at,
    result: row.diagnosis_result,
  };
}

export class KisanSathiOfflineDB extends Dexie {
  diagnoses!: Table<StoredDiagnosisRow, string>;
  pendingDiagnoses!: Table<PendingDiagnosisRow, string>;
  productCache!: Table<CachedProductRow, string>;
  treatmentCache!: Table<CachedTreatmentRow, string>;
  weatherCache!: Table<CachedWeatherRow, string>;
  settings!: Table<OfflineSettingRow, string>;

  constructor(dbName = 'kisansathi_offline_db') {
    super(dbName);

    this.version(1).stores({
      diagnoses:
        'local_id, server_id, owner_scope, crop_name, condition_name, created_at, updated_at, sync_status, [owner_scope+created_at], [owner_scope+server_id]',
      pendingDiagnoses:
        'queue_id, local_id, owner_scope, queue_status, created_at, [owner_scope+queue_status]',
      productCache: 'product_id, cached_at, last_updated_at',
      treatmentCache: 'cache_key, condition_key, crop_name, language, cached_at',
      weatherCache: 'location_key, fetched_at, expires_at',
      settings: 'key, updated_at',
    });

    this.version(2)
      .stores({
        diagnoses:
          'local_id, server_id, owner_scope, crop_name, condition_name, created_at, updated_at, sync_status, [owner_scope+created_at], [owner_scope+server_id]',
        pendingDiagnoses:
          'queue_id, local_id, owner_scope, queue_status, created_at, [owner_scope+queue_status]',
        productCache: 'product_id, cached_at, last_updated_at, expires_at',
        treatmentCache:
          'cache_key, condition_key, crop_name, language, cached_at, expires_at',
        weatherCache: 'location_key, fetched_at, expires_at',
        settings: 'key, updated_at',
      })
      .upgrade(async (tx) => {
        const fallbackExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        await tx
          .table('productCache')
          .toCollection()
          .modify((row: Partial<CachedProductRow>) => {
            if (!row.expires_at) {
              row.expires_at = fallbackExpiry;
            }
          });
        await tx
          .table('treatmentCache')
          .toCollection()
          .modify((row: Partial<CachedTreatmentRow>) => {
            if (!row.expires_at) {
              row.expires_at = fallbackExpiry;
            }
          });
      });
  }
}

export const offlineDb = new KisanSathiOfflineDB();
