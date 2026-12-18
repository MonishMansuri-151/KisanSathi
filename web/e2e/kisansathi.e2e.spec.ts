import { expect, test, type Page } from '@playwright/test';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function makeSampleDiagnosisJson(cropName = 'Tomato') {
  return {
    diagnosis_id: null,
    persisted: false,
    crop_name: cropName,
    growth_stage: 'Vegetative',
    language: 'en',
    district: 'Jaipur',
    symptoms_reported: 'Yellow spots on lower leaves',
    created_at: new Date().toISOString(),
    result: {
      category: 'disease',
      condition_name: 'Early Blight',
      scientific_name: 'Alternaria solani',
      affected_crop: cropName,
      confidence: 0.78,
      top_alternatives: [
        {
          condition_name: 'Septoria Leaf Spot',
          reason: 'Similar dark leaf lesions on older foliage.',
        },
      ],
      visible_symptoms: ['Brown concentric rings on older leaves'],
      likely_causes: ['Warm humid weather favoring fungal spread'],
      severity: 'medium',
      spread_risk: 'medium',
      organic_treatments: ['Remove heavily spotted lower leaves'],
      cultural_practices: ['Water at base instead of overhead'],
      preventive_measures: ['Rotate crops next season'],
      chemical_active_ingredients: ['Mancozeb'],
      needs_expert_referral: false,
      referral_reason: null,
      disclaimer:
        'AI-generated preliminary assessment. Consult an agricultural expert for confirmation.',
    },
  };
}

function makeMockForecastJson(districtName = 'Jaipur, Rajasthan', districtCode = 'jaipur') {
  return {
    location_name: districtName,
    district_code: districtCode,
    location_source: 'district',
    timezone: 'Asia/Kolkata',
    timezone_abbreviation: 'IST',
    latitude: 26.9124,
    longitude: 75.7873,
    fetched_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 600_000).toISOString(),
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
      timestamp: '2026-12-18T10:30',
      temperature_c: 24.5,
      relative_humidity_pct: 52,
      precipitation_mm: 0.0,
      wind_speed_kmh: 7.2,
      wind_gusts_kmh: 11.4,
      weather_code: 1,
      condition_key: 'partly_cloudy',
      condition_label: 'Mainly clear to overcast',
    },
    hourly: [
      {
        timestamp: '2026-12-18T11:00',
        temperature_c: 25.0,
        relative_humidity_pct: 50,
        precipitation_probability_pct: 10,
        precipitation_mm: 0.0,
        wind_speed_kmh: 7.5,
        wind_gusts_kmh: 11.0,
        weather_code: 1,
        condition_key: 'partly_cloudy',
        condition_label: 'Mainly clear to overcast',
      },
    ],
    daily: [
      {
        date: '2026-12-18',
        temperature_max_c: 27.0,
        temperature_min_c: 13.0,
        precipitation_probability_max_pct: 15,
        precipitation_sum_mm: 0.0,
        wind_speed_max_kmh: 9.0,
        wind_gusts_max_kmh: 14.0,
        weather_code: 0,
        condition_key: 'clear_sky',
        condition_label: 'Clear sky',
      },
    ],
    spray_window: {
      current_status: 'favorable_weather',
      current_reasons: [
        'Wind (7.2 km/h), temperature (24.5°C), and 10% rain chance appear within preliminary general screening limits.',
      ],
      slots: [
        {
          timestamp: '2026-12-18T11:00',
          status: 'favorable_weather',
          temperature_c: 25.0,
          wind_speed_kmh: 7.5,
          wind_gusts_kmh: 11.0,
          precipitation_probability_pct: 10,
          precipitation_mm: 0.0,
          reasons: ['Wind and rain chance within general limits.'],
        },
      ],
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
      label_override_notice:
        'Always follow the exact product label, crop instructions, PPE requirements and expert guidance. This weather indicator does not replace pesticide label instructions.',
    },
    disease_risk: {
      risk_level: 'low',
      is_crop_specific: false,
      crop_selected: null,
      relevant_weather_factors: [
        {
          factor: 'Relative humidity',
          observed_value: 'Avg 50% (peak 52%)',
          note: '0 hour(s) at or above 80% humidity.',
        },
      ],
      explanation: 'Forecast humidity and rainfall remain relatively low.',
      forecast_period: 'Next 48 hours',
      confidence_note: 'General environmental screening heuristic using forecast averages.',
      recommended_monitoring_action: 'Continue routine weekly field observation.',
      disclaimer:
        'General weather-related risk indicator. This does not confirm crop disease.',
    },
    warnings: [],
  };
}

async function enterGuestMode(page: Page) {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /continue as guest/i })).toBeVisible();
  await page.getByRole('button', { name: /continue as guest/i }).click();
  await expect(page.getByRole('heading', { name: /kisansathi dashboard/i })).toBeVisible();
}

test.describe('KisanSathi Phase 11 End-to-End Verification', () => {
  test('Protected routes redirect logged-out users and backend auth fails closed', async ({
    page,
    request,
  }) => {
    await page.goto('/crop-doctor');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/history');
    await expect(page).toHaveURL(/\/login$/);

    const healthResp = await request.get('/api/health');
    expect(healthResp.status()).toBe(200);
    const healthJson = await healthResp.json();
    expect(healthJson.status).toBe('ok');

    // Protected backend endpoints must fail closed (401) without Firebase Bearer token
    const meResp = await request.get('/api/v1/me');
    expect(meResp.status()).toBe(401);

    const historyResp = await request.get('/api/v1/diagnoses');
    expect(historyResp.status()).toBe(401);

    const delResp = await request.delete('/api/v1/diagnoses/nonexistent-id');
    expect(delResp.status()).toBe(401);
  });

  test('Journey A: Guest farmer completes language switch, Crop Doctor, treatments, marketplace, weather, and history lifecycle', async ({
    page,
  }) => {
    // Route Gemini vision endpoint cleanly at browser edge if GEMINI_API_KEY is unconfigured in local .env;
    // all other backend endpoints (health, treatments preview, marketplace, weather districts) hit real FastAPI.
    await page.route('**/api/v1/diagnoses', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeSampleDiagnosisJson('Tomato')),
        });
        return;
      }
      await route.continue();
    });

    await enterGuestMode(page);

    // Verify Farmer Profile section renders and /api/health passes through Vite preview proxy
    await expect(page.getByText('Farmer Profile')).toBeVisible();
    const healthResp = await page.request.get('/api/health');
    expect(healthResp.status()).toBe(200);

    // Switch language to Hindi and back to English (target stable #global-language-selector id)
    const langSelect = page.locator('#global-language-selector');
    await langSelect.selectOption('hi');
    await expect(page.getByRole('heading', { name: 'किसानसाथी डैशबोर्ड' })).toBeVisible();
    await langSelect.selectOption('en');
    await expect(page.getByRole('heading', { name: 'KisanSathi Dashboard' })).toBeVisible();

    const primaryNav = page.getByRole('navigation', { name: 'Primary navigation' });

    // Navigate to Crop Doctor
    await primaryNav.getByRole('link', { name: 'Crop Doctor' }).click();
    await expect(page.getByRole('heading', { name: 'AI Crop Doctor' })).toBeVisible();

    const fileInput = page.getByLabel('Choose crop images from gallery');
    await fileInput.setInputFiles({
      name: 'tomato-leaf.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await expect(page.getByAltText(/selected crop 1/i)).toBeVisible();

    await page.getByLabel('Crop Name *').selectOption('Tomato');
    await page.getByRole('button', { name: /analyze crop health/i }).click();

    // Diagnosis result + real FastAPI treatment preview + real FastAPI marketplace preview
    await expect(page.getByRole('heading', { name: 'AI Crop Diagnosis Report' })).toBeVisible();
    await expect(page.getByText('Early Blight')).toBeVisible();
    await expect(page.getByText(/treatment & prevention guidance/i)).toBeVisible();

    // Browse Marketplace (hits real FastAPI DB seeded with demo catalog)
    await primaryNav.getByRole('link', { name: 'Marketplace' }).click();
    await expect(page.getByRole('heading', { name: 'Smart Agri Marketplace' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Apply Filters' })).toBeVisible();

    // Check Weather page (districts fetched from real FastAPI; forecast mocked if sandboxed without external internet)
    await page.route('**/api/v1/weather/forecast*', async (route) => {
      const url = route.request().url();
      const district = url.includes('sikar') ? 'sikar' : 'jaipur';
      const label = district === 'sikar' ? 'Sikar, Rajasthan' : 'Jaipur, Rajasthan';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeMockForecastJson(label, district)),
      });
    });

    await primaryNav.getByRole('link', { name: 'Weather' }).click();
    await expect(
      page.getByRole('heading', { name: 'Weather Intelligence & Spray Window' })
    ).toBeVisible();
    await expect(page.getByText('Jaipur, Rajasthan')).toBeVisible();
    await page.getByLabel('District').selectOption('sikar');
    await expect(page.getByText('Sikar, Rajasthan')).toBeVisible();

    // Open History, verify guest diagnosis persisted locally across reload, then delete it
    await primaryNav.getByRole('link', { name: 'History' }).click();
    await expect(page.getByText('Early Blight')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Early Blight')).toBeVisible();

    await page.getByRole('button', { name: /^delete$/i }).click();
    await page.getByRole('button', { name: /confirm delete/i }).click();
    await expect(page.getByText(/local diagnosis deleted from this device/i)).toBeVisible();
  });

  test('Journey C: Offline PWA service worker registers, blocks live Gemini offline, queues diagnosis, and syncs on reconnect', async ({
    page,
    context,
  }) => {
    await enterGuestMode(page);

    // Wait for Workbox service worker registration and active controller
    const swRegistered = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg && reg.active);
    });
    expect(swRegistered).toBe(true);

    // Reload once if SW wasn't yet controlling the initial document load
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    if (!hasController) {
      await page.reload();
      await page.waitForLoadState('networkidle');
    }

    const primaryNav = page.getByRole('navigation', { name: 'Primary navigation' });

    // Cache marketplace page while online
    await primaryNav.getByRole('link', { name: 'Marketplace' }).click();
    await expect(page.getByRole('heading', { name: 'Smart Agri Marketplace' })).toBeVisible();

    // Go offline
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));

    await expect(page.getByText('Offline', { exact: true })).toBeVisible();

    // Navigate to Crop Doctor while offline: submit is disabled & queue button is enabled
    await primaryNav.getByRole('link', { name: 'Crop Doctor' }).click();
    await expect(
      page.getByText(/internet required for live ai diagnosis/i)
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /analyze crop health/i })).toBeDisabled();

    const fileInput = page.getByLabel('Choose crop images from gallery');
    await fileInput.setInputFiles({
      name: 'wheat-leaf.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await page.getByLabel('Crop Name *').selectOption('Wheat');
    await page.getByRole('button', { name: /save request to offline queue/i }).click();
    await expect(page.getByText(/saved to offline queue/i)).toBeVisible();

    // Mock diagnosis API before reconnecting so automatic sync can complete cleanly
    await page.route('**/api/v1/diagnoses', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeSampleDiagnosisJson('Wheat')),
        });
        return;
      }
      await route.continue();
    });

    await page.getByRole('button', { name: /view queue in history/i }).click();
    await expect(page.getByText('Pending', { exact: true })).toBeVisible();

    // Reconnect network -> triggers sync
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));

    await expect(page.getByText('Completed', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Early Blight')).toBeVisible();
  });

  test('Responsive & Accessibility check at 360px, 390px, 768px, 1024px, and 1440px', async ({
    page,
  }) => {
    const viewports = [
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ];

    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.route('**/api/v1/weather/forecast*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeMockForecastJson()),
      });
    });

    await enterGuestMode(page);

    const routesToCheck = ['/', '/crop-doctor', '/marketplace', '/weather', '/history'];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of routesToCheck) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          metrics.scrollWidth,
          `Horizontal overflow detected on ${route} at ${vp.width}px`
        ).toBeLessThanOrEqual(metrics.innerWidth);
      }
    }

    expect(consoleErrors).toEqual([]);
  });
});
