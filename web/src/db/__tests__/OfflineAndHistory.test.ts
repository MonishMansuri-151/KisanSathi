import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KisanSathiOfflineDB,
  OfflineStorageError,
  buildOwnerScope,
  buildWeatherLocationKey,
  diagnosisTable,
  normalizeStorageError,
  pendingDiagnosisTable,
  productCacheTable,
  treatmentCacheTable,
  weatherCacheTable,
} from '../index';
import { ApiClientError } from '../../services/apiClient';
import { diagnosisApiService } from '../../services/diagnosisApiService';
import {
  exportDiagnosesAsCsv,
  exportDiagnosesAsJson,
  syncManager,
} from '../../services/sync';
import type { DiagnosisCreateResponse } from '../../types/diagnosis';
import type { WeatherForecastResponse } from '../../types/weather';

function makeSampleDiagnosis(
  overrides: Partial<DiagnosisCreateResponse> = {}
): DiagnosisCreateResponse {
  return {
    diagnosis_id: null,
    persisted: false,
    crop_name: 'Tomato',
    growth_stage: 'Vegetative',
    language: 'en',
    district: 'Jaipur',
    symptoms_reported: 'Yellow rings',
    created_at: '2026-12-18T02:00:00Z',
    ...overrides,
    result: {
      category: 'disease',
      condition_name: 'Early Blight',
      scientific_name: 'Alternaria solani',
      affected_crop: 'Tomato',
      confidence: 0.82,
      top_alternatives: [],
      visible_symptoms: ['Concentric spots'],
      likely_causes: ['Humid air'],
      severity: 'medium',
      spread_risk: 'medium',
      organic_treatments: ['Remove lower leaves'],
      cultural_practices: ['Space plants'],
      preventive_measures: ['Crop rotation'],
      chemical_active_ingredients: [],
      needs_expert_referral: false,
      referral_reason: null,
      disclaimer:
        'AI-generated preliminary assessment. Consult an agricultural expert for confirmation.',
    },
  };
}

describe('Phase 10 Dexie Offline Storage & Synchronization', () => {
  let db: KisanSathiOfflineDB;

  beforeEach(async () => {
    vi.restoreAllMocks();
    db = new KisanSathiOfflineDB(`test_db_${crypto.randomUUID()}`);
    await db.open();
  });

  it('initializes Dexie tables and migrates cleanly across versions', async () => {
    expect(db.verno).toBe(2);
    expect(db.tables.map((t) => t.name).sort()).toEqual([
      'diagnoses',
      'pendingDiagnoses',
      'productCache',
      'settings',
      'treatmentCache',
      'weatherCache',
    ]);
  });

  it('normalizes storage quota errors cleanly', () => {
    const quotaErr = new DOMException('Storage quota exceeded', 'QuotaExceededError');
    const normalized = normalizeStorageError(quotaErr);
    expect(normalized).toBeInstanceOf(OfflineStorageError);
    expect(normalized.code).toBe('QUOTA_EXCEEDED');
  });

  it('enforces account-switching isolation and keeps guest data separate', async () => {
    const guestScope = buildOwnerScope(null);
    const userAScope = buildOwnerScope('uid-a');
    const userBScope = buildOwnerScope('uid-b');

    await diagnosisTable.saveDiagnosis(
      makeSampleDiagnosis({ crop_name: 'Bajra', persisted: false }),
      guestScope,
      { db }
    );
    await diagnosisTable.saveDiagnosis(
      makeSampleDiagnosis({
        diagnosis_id: 'srv-a1',
        persisted: true,
        crop_name: 'Wheat',
      }),
      userAScope,
      { db }
    );
    await diagnosisTable.saveDiagnosis(
      makeSampleDiagnosis({
        diagnosis_id: 'srv-b1',
        persisted: true,
        crop_name: 'Mustard',
      }),
      userBScope,
      { db }
    );

    const userARows = await diagnosisTable.listForScope(userAScope, {}, db);
    const userBRows = await diagnosisTable.listForScope(userBScope, {}, db);
    expect(userARows).toHaveLength(1);
    expect(userARows[0].crop_name).toBe('Wheat');
    expect(userBRows).toHaveLength(1);
    expect(userBRows[0].crop_name).toBe('Mustard');

    // Logging out User A clears only User A's cached data; Guest stays intact.
    await diagnosisTable.clearAuthenticatedUserData(userAScope, db);
    expect(await diagnosisTable.listForScope(userAScope, {}, db)).toHaveLength(0);
    const guestRows = await diagnosisTable.listForScope(guestScope, {}, db);
    expect(guestRows).toHaveLength(1);
    expect(guestRows[0].crop_name).toBe('Bajra');
  });

  it('prevents duplicate pending queue entries and removes blobs cleanly', async () => {
    const scope = buildOwnerScope('uid-q');
    const blob = new Blob(['img'], { type: 'image/jpeg' });

    const first = await pendingDiagnosisTable.enqueue(
      {
        ownerScope: scope,
        cropName: 'Tomato',
        language: 'en',
        localId: 'fixed-local-id',
        compressedImages: [{ name: 'leaf.jpg', type: 'image/jpeg', blob }],
      },
      db
    );
    const duplicate = await pendingDiagnosisTable.enqueue(
      {
        ownerScope: scope,
        cropName: 'Tomato',
        language: 'en',
        localId: 'fixed-local-id',
        compressedImages: [{ name: 'leaf.jpg', type: 'image/jpeg', blob }],
      },
      db
    );

    expect(first.queue_id).toBe(duplicate.queue_id);
    expect(await pendingDiagnosisTable.listForScope(scope, db)).toHaveLength(1);

    await pendingDiagnosisTable.removeForScope(scope, first.queue_id, db);
    expect(await pendingDiagnosisTable.listForScope(scope, db)).toHaveLength(0);
  });

  it('handles sync retry, permanent validation stop, and successful completion', async () => {
    const scope = buildOwnerScope('uid-sync');
    const blob = new Blob(['img'], { type: 'image/jpeg' });

    // Enqueue in global default offlineDb because syncManager uses singleton tables
    await diagnosisTable.clearAuthenticatedUserData(scope);

    const queued = await pendingDiagnosisTable.enqueue({
      ownerScope: scope,
      cropName: 'Wheat',
      language: 'hi',
      compressedImages: [{ name: 'wheat.jpg', type: 'image/jpeg', blob }],
    });

    vi.spyOn(diagnosisApiService, 'submitPreparedImages')
      .mockRejectedValueOnce(new ApiClientError('Network down', 0, 'NETWORK_ERROR'))
      .mockResolvedValueOnce(
        makeSampleDiagnosis({
          diagnosis_id: 'srv-wheat-1',
          client_request_id: queued.local_id,
          persisted: true,
          crop_name: 'Wheat',
          language: 'hi',
        })
      );
    vi.spyOn(diagnosisApiService, 'listHistory').mockResolvedValue({
      items: [],
      total: 0,
      limit: 50,
      offset: 0,
    });

    const firstAttempt = await syncManager.runSync({ ownerScope: scope, includeFailed: true });
    expect(firstAttempt.queuedFailed).toBe(1);

    const retryAttempt = await syncManager.runSync({ ownerScope: scope, includeFailed: true });
    expect(retryAttempt.queuedSucceeded).toBe(1);

    const queueAfter = await pendingDiagnosisTable.listForScope(scope);
    const completedRow = queueAfter.find((r) => r.queue_id === queued.queue_id);
    expect(completedRow?.queue_status).toBe('completed');
    expect(completedRow?.compressed_images).toHaveLength(0);

    // Permanent 422 stops immediately in requires_attention without endless retry
    const badQueue = await pendingDiagnosisTable.enqueue({
      ownerScope: scope,
      cropName: 'Unknown',
      language: 'en',
      compressedImages: [{ name: 'bad.jpg', type: 'image/jpeg', blob }],
    });
    vi.spyOn(diagnosisApiService, 'submitPreparedImages').mockRejectedValueOnce(
      new ApiClientError('Invalid image', 422, 'INVALID_IMAGE')
    );

    const thirdAttempt = await syncManager.runSync({ ownerScope: scope, includeFailed: true });
    expect(thirdAttempt.queuedNeedsAttention).toBe(1);
    await pendingDiagnosisTable.removeForScope(scope, badQueue.queue_id);
    await pendingDiagnosisTable.removeForScope(scope, queued.queue_id);
    await diagnosisTable.clearAuthenticatedUserData(scope);
  });

  it('caches weather with expired/stale detection plus product & treatment offline snapshots', async () => {
    const locKey = buildWeatherLocationKey({ district: 'jaipur' });
    const expiredForecast: WeatherForecastResponse = {
      location_name: 'Jaipur, Rajasthan',
      district_code: 'jaipur',
      location_source: 'district',
      timezone: 'Asia/Kolkata',
      timezone_abbreviation: 'IST',
      latitude: 26.91,
      longitude: 75.78,
      fetched_at: '2026-12-01T00:00:00Z',
      expires_at: '2026-12-01T00:10:00Z',
      cache_hit: false,
      provider: 'open-meteo',
      forecast_hours: 48,
      forecast_days: 7,
      units: {
        temperature: '°C',
        humidity: '%',
        wind_speed: 'km/h',
        wind_gusts: 'km/h',
        precipitation: 'mm',
        precipitation_probability: '%',
      },
      current: {
        timestamp: '2026-12-01T05:30',
        temperature_c: 22,
        relative_humidity_pct: 50,
        precipitation_mm: 0,
        wind_speed_kmh: 5,
        wind_gusts_kmh: 8,
        weather_code: 0,
        condition_key: 'clear_sky',
        condition_label: 'Clear sky',
      },
      hourly: [],
      daily: [],
      spray_window: {
        current_status: 'favorable_weather',
        current_reasons: [],
        slots: [],
        thresholds_used: {
          wind_preferred_max_kmh: 10,
          wind_caution_max_kmh: 15,
          gust_caution_max_kmh: 20,
          rain_prob_preferred_max_pct: 30,
          rain_prob_caution_max_pct: 50,
          precip_max_mm: 0.5,
          temp_min_c: 10,
          temp_caution_max_c: 32,
          temp_unfavorable_max_c: 36,
        },
        label_override_notice: 'Follow product label.',
      },
      disease_risk: {
        risk_level: 'low',
        is_crop_specific: false,
        crop_selected: null,
        relevant_weather_factors: [],
        explanation: 'Low risk.',
        forecast_period: 'Next 48h',
        confidence_note: 'General heuristic.',
        recommended_monitoring_action: 'Scout crops.',
        disclaimer: 'General weather-related risk indicator. This does not confirm crop disease.',
      },
      warnings: [],
    };

    await weatherCacheTable.cacheForecast(locKey, expiredForecast, db);
    const cachedWeather = await weatherCacheTable.getCachedForecast(locKey, db);
    expect(cachedWeather.data?.location_name).toBe('Jaipur, Rajasthan');
    expect(cachedWeather.isExpired).toBe(true);

    await productCacheTable.cacheProductList(
      [
        {
          id: 'prod-1',
          name: 'Copper Oxychloride 50% WP (Demo)',
          brand: 'DemoAgri',
          description: 'Demo fungicide entry',
          category: 'fungicides',
          category_label: 'Fungicides',
          usage_type: 'chemical',
          active_ingredients: ['Copper oxychloride'],
          supported_crops: ['Tomato'],
          target_conditions: ['Early Blight'],
          image_url: null,
          label_verified: false,
          is_demo: true,
          lowest_price: 250,
          currency: 'INR',
          stock_status: 'in_stock',
          primary_seller_name: 'Demo Seller',
          primary_seller_verification_status: 'verified',
          listing_count: 1,
        },
      ],
      db
    );
    const cachedProducts = await productCacheTable.getCachedProductList({ search: 'Copper' }, db);
    expect(cachedProducts.response.items).toHaveLength(1);
    expect(cachedProducts.response.items[0].label_verified).toBe(false);

    await treatmentCacheTable.cacheRecommendations(
      {
        diagnosis_id: null,
        crop: 'Tomato',
        condition: 'Early Blight',
        category: 'disease',
        requested_language: 'en',
        resolved_language: 'en',
        fallback_language_used: false,
        preliminary_only: false,
        expert_review_required: false,
        data_status: 'demo',
        safety_notice: 'Follow expert advice.',
        chemical_safety_notice: 'Chemical label required.',
        empty_reason: null,
        recommendations: {
          organic: [],
          biological: [],
          cultural: [],
          preventive: [],
          chemical_guidance: [],
        },
      },
      db
    );
    const cachedTreatments = await treatmentCacheTable.getCachedRecommendations(
      'Early Blight',
      'Tomato',
      'en',
      db
    );
    expect(cachedTreatments.data?.crop).toBe('Tomato');
  });

  it('sanitizes JSON and CSV exports without leaking user IDs or tokens', async () => {
    const scope = buildOwnerScope('secret-firebase-uid-999');
    const stored = await diagnosisTable.saveDiagnosis(
      makeSampleDiagnosis({
        diagnosis_id: 'srv-exp-1',
        persisted: true,
        crop_name: 'Mustard',
      }),
      scope,
      { db }
    );

    const jsonOut = exportDiagnosesAsJson([stored]);
    const csvOut = exportDiagnosesAsCsv([stored]);

    expect(jsonOut).toContain('Mustard');
    expect(jsonOut).not.toContain('secret-firebase-uid-999');
    expect(csvOut).toContain('Crop,Condition,Category');
    expect(csvOut).toContain('Mustard,Early Blight');
    expect(csvOut).not.toContain('secret-firebase-uid-999');
  });
});
