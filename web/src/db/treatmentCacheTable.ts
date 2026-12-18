import type { SupportedLanguage } from '../types/auth';
import type { TreatmentRecommendationResponse } from '../types/treatment';
import {
  normalizeStorageError,
  offlineDb,
  type KisanSathiOfflineDB,
} from './database';

const TREATMENT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function makeTreatmentCacheKey(
  conditionName: string,
  cropName: string,
  language: SupportedLanguage
): string {
  return `${cropName.trim().toLowerCase()}::${conditionName.trim().toLowerCase()}::${language}`;
}

export const treatmentCacheTable = {
  async cacheRecommendations(
    response: TreatmentRecommendationResponse,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<void> {
    try {
      const nowIso = new Date().toISOString();
      const expiresIso = new Date(Date.now() + TREATMENT_CACHE_TTL_MS).toISOString();
      const key = makeTreatmentCacheKey(
        response.condition,
        response.crop,
        response.resolved_language
      );
      await db.treatmentCache.put({
        cache_key: key,
        condition_key: response.condition.trim().toLowerCase(),
        crop_name: response.crop.trim().toLowerCase(),
        language: response.resolved_language,
        treatment_data: response,
        cached_at: nowIso,
        expires_at: expiresIso,
      });
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async getCachedRecommendations(
    conditionName: string,
    cropName: string,
    language: SupportedLanguage,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<{
    data: TreatmentRecommendationResponse | null;
    cachedAt: string | null;
    isStale: boolean;
  }> {
    try {
      const exactKey = makeTreatmentCacheKey(conditionName, cropName, language);
      let row = await db.treatmentCache.get(exactKey);
      if (!row && language !== 'en') {
        row = await db.treatmentCache.get(
          makeTreatmentCacheKey(conditionName, cropName, 'en')
        );
      }
      if (!row) {
        return { data: null, cachedAt: null, isStale: false };
      }
      return {
        data: row.treatment_data,
        cachedAt: row.cached_at,
        isStale: Date.parse(row.expires_at) < Date.now(),
      };
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async clearAll(db: KisanSathiOfflineDB = offlineDb): Promise<void> {
    try {
      await db.treatmentCache.clear();
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },
};
