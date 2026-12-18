import { firebaseAuth } from '../config/firebase';
import { ApiClientError, apiClient } from './apiClient';
import { compressCropImage } from './imageCompression';
import type {
  DiagnosisCreateResponse,
  DiagnosisDeleteResponse,
  DiagnosisHistoryListResponse,
  DiagnosisSubmitInput,
} from '../types/diagnosis';

export const diagnosisApiService = {
  async submitDiagnosis(
    input: DiagnosisSubmitInput,
    signal?: AbortSignal
  ): Promise<DiagnosisCreateResponse> {
    const compressedFiles = await Promise.all(
      input.images.map((file) => compressCropImage(file))
    );

    return this.submitPreparedImages(
      {
        ...input,
        images: compressedFiles,
      },
      signal
    );
  },

  async submitPreparedImages(
    input: Omit<DiagnosisSubmitInput, 'images'> & { images: Blob[] | File[] },
    signal?: AbortSignal
  ): Promise<DiagnosisCreateResponse> {
    const formData = new FormData();
    for (let i = 0; i < input.images.length; i += 1) {
      const item = input.images[i];
      if (item instanceof File) {
        formData.append('images', item);
      } else {
        const ext = item.type.includes('png')
          ? 'png'
          : item.type.includes('webp')
            ? 'webp'
            : 'jpg';
        formData.append('images', item, `queued_crop_${i + 1}.${ext}`);
      }
    }

    formData.append('crop_name', input.cropName.trim());
    formData.append('language', input.language);

    if (input.growthStage?.trim()) {
      formData.append('growth_stage', input.growthStage.trim());
    }
    if (input.symptoms?.trim()) {
      formData.append('symptoms', input.symptoms.trim());
    }
    if (input.district?.trim()) {
      formData.append('district', input.district.trim());
    }
    if (input.clientRequestId?.trim()) {
      formData.append('client_request_id', input.clientRequestId.trim());
    }

    const headers: Record<string, string> = {};
    const currentUser = firebaseAuth?.currentUser;
    if (currentUser) {
      const idToken = await currentUser.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    }

    return apiClient.postFormData<DiagnosisCreateResponse>('/v1/diagnoses', formData, {
      headers,
      signal,
    });
  },

  async listHistory(
    params: {
      crop?: string;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
      limit?: number;
      offset?: number;
    } = {},
    signal?: AbortSignal
  ): Promise<DiagnosisHistoryListResponse> {
    const currentUser = firebaseAuth?.currentUser;
    if (!currentUser) {
      throw new ApiClientError(
        'Sign in to fetch cloud diagnosis history.',
        401,
        'UNAUTHORIZED'
      );
    }

    const searchParams = new URLSearchParams();
    if (params.crop?.trim()) searchParams.set('crop', params.crop.trim());
    if (params.search?.trim()) searchParams.set('search', params.search.trim());
    if (params.dateFrom?.trim()) searchParams.set('date_from', params.dateFrom.trim());
    if (params.dateTo?.trim()) searchParams.set('date_to', params.dateTo.trim());
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.offset !== undefined) searchParams.set('offset', String(params.offset));

    const qs = searchParams.toString();
    const idToken = await currentUser.getIdToken();
    return apiClient.get<DiagnosisHistoryListResponse>(
      qs ? `/v1/diagnoses?${qs}` : '/v1/diagnoses',
      {
        headers: { Authorization: `Bearer ${idToken}` },
        signal,
      }
    );
  },

  async getDiagnosisById(
    diagnosisId: string,
    signal?: AbortSignal
  ): Promise<DiagnosisCreateResponse> {
    const currentUser = firebaseAuth?.currentUser;
    if (!currentUser) {
      throw new ApiClientError(
        'Sign in to access saved diagnosis reports.',
        401,
        'UNAUTHORIZED'
      );
    }

    const idToken = await currentUser.getIdToken();
    return apiClient.get<DiagnosisCreateResponse>(
      `/v1/diagnoses/${encodeURIComponent(diagnosisId)}`,
      {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        signal,
      }
    );
  },

  async deleteDiagnosis(
    diagnosisId: string,
    signal?: AbortSignal
  ): Promise<DiagnosisDeleteResponse> {
    const currentUser = firebaseAuth?.currentUser;
    if (!currentUser) {
      throw new ApiClientError(
        'Sign in to delete cloud diagnosis records.',
        401,
        'UNAUTHORIZED'
      );
    }

    const idToken = await currentUser.getIdToken();
    return apiClient.delete<DiagnosisDeleteResponse>(
      `/v1/diagnoses/${encodeURIComponent(diagnosisId)}`,
      {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        signal,
      }
    );
  },
};
