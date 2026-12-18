import { firebaseAuth } from '../config/firebase';
import { ApiClientError, apiClient } from './apiClient';
import type {
  DbUserProfile,
  UserProfileUpdatePayload,
  UserSyncResponse,
  VerifiedBackendUser,
} from '../types/auth';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const currentUser = firebaseAuth?.currentUser;
  if (!currentUser) {
    throw new ApiClientError(
      'Sign in with Google or Phone OTP to access authenticated backend endpoints.',
      401,
      'UNAUTHORIZED'
    );
  }

  const idToken = await currentUser.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
  };
}

/**
 * Backend identity verification and database user profile calls.
 * Never passes frontend-trusted user IDs; sends verified Firebase ID token via Bearer header.
 */
export const authApiService = {
  async getVerifiedProfile(signal?: AbortSignal): Promise<VerifiedBackendUser> {
    const headers = await getBearerHeaders();
    return apiClient.get<VerifiedBackendUser>('/v1/me', { signal, headers });
  },

  async syncUser(signal?: AbortSignal): Promise<UserSyncResponse> {
    const headers = await getBearerHeaders();
    return apiClient.post<UserSyncResponse>('/v1/users/sync', { signal, headers });
  },

  async getMyProfile(signal?: AbortSignal): Promise<DbUserProfile> {
    const headers = await getBearerHeaders();
    return apiClient.get<DbUserProfile>('/v1/users/me', { signal, headers });
  },

  async updateMyProfile(
    payload: UserProfileUpdatePayload,
    signal?: AbortSignal
  ): Promise<DbUserProfile> {
    const headers = await getBearerHeaders();
    return apiClient.patch<DbUserProfile>('/v1/users/me', {
      signal,
      headers,
      body: payload,
    });
  },
};
