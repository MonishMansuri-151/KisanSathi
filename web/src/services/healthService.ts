import { apiClient } from './apiClient';
import type { HealthResponse } from '../types/api';

/**
 * Feature-specific service for Phase 0 health verification.
 */
export const healthService = {
  getHealth(signal?: AbortSignal): Promise<HealthResponse> {
    return apiClient.get<HealthResponse>('/health', { signal });
  },
};
