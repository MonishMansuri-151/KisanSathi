import { firebaseAuth } from '../config/firebase';
import type { STTRequestOptions, STTResponse } from '../types/stt';
import { apiClient } from './apiClient';

function resolveAudioFilename(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('ogg')) return 'recording.ogg';
  if (normalized.includes('wav')) return 'recording.wav';
  if (normalized.includes('mp4') || normalized.includes('m4a')) return 'recording.m4a';
  if (normalized.includes('mpeg') || normalized.includes('mp3')) return 'recording.mp3';
  if (normalized.includes('flac')) return 'recording.flac';
  return 'recording.webm';
}

export const sttApiService = {
  async transcribeAudio({
    audioBlob,
    language,
    durationSeconds,
    signal,
  }: STTRequestOptions): Promise<STTResponse> {
    const formData = new FormData();
    const filename = resolveAudioFilename(audioBlob.type || 'audio/webm');
    formData.append('audio', audioBlob, filename);

    if (language) {
      formData.append('language', language);
    }

    if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 0) {
      formData.append('duration_seconds', durationSeconds.toFixed(2));
    }

    const headers: Record<string, string> = {};
    const currentUser = firebaseAuth?.currentUser;
    if (currentUser) {
      const idToken = await currentUser.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    }

    return apiClient.postFormData<STTResponse>('/v1/stt', formData, {
      signal,
      timeoutMs: 35_000,
      headers,
    });
  },
};
