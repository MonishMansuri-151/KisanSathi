import type { SupportedLanguage } from './auth';

export interface STTResponse {
  transcribed_text: string;
  detected_language: string | null;
  provider: string;
  status: string;
}

export interface STTRequestOptions {
  audioBlob: Blob;
  language?: SupportedLanguage;
  durationSeconds?: number;
  signal?: AbortSignal;
}
