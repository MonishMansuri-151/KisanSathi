import {
  buildWeatherLocationKey,
  productCacheTable,
  settingsTable,
  weatherCacheTable,
} from '../../db';
import { marketplaceApiService } from '../marketplaceApiService';
import { weatherApiService } from '../weatherApiService';

export interface CacheRefreshSummary {
  productsCached: number;
  weatherUpdated: boolean;
  warnings: string[];
}

export async function refreshPublicOfflineCaches(options?: {
  district?: string;
}): Promise<CacheRefreshSummary> {
  const warnings: string[] = [];
  let productsCached = 0;
  let weatherUpdated = false;

  try {
    const productResp = await marketplaceApiService.listProducts({
      page: 1,
      page_size: 20,
    });
    await productCacheTable.cacheProductList(productResp.items);
    productsCached = productResp.items.length;
  } catch {
    warnings.push('Marketplace cache refresh skipped due to connectivity or server error.');
  }

  const storedDistrict =
    options?.district ??
    (await settingsTable.get<string>('last_selected_district')) ??
    'jaipur';

  try {
    const locKey = buildWeatherLocationKey({ district: storedDistrict });
    const existingCache = await weatherCacheTable.getCachedForecast(locKey);
    if (existingCache.data && !existingCache.isExpired) {
      weatherUpdated = true;
    } else {
      const forecast = await weatherApiService.getForecast({
        district: storedDistrict,
        hours: 48,
        days: 7,
      });
      await weatherCacheTable.cacheForecast(locKey, forecast);
      weatherUpdated = true;
    }
  } catch {
    warnings.push('Weather cache refresh skipped due to connectivity or provider error.');
  }

  return {
    productsCached,
    weatherUpdated,
    warnings,
  };
}
