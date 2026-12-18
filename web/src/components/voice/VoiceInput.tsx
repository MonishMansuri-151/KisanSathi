import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError } from '../../services/apiClient';
import { sttApiService } from '../../services/sttApiService';
import type { SupportedLanguage } from '../../types/auth';
import { Alert, Badge, Button, Spinner } from '../ui';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  0: BrowserSpeechRecognitionAlternative;
  isFinal: boolean;
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

interface SpeechWindow extends Window {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
}

type TranscriptionSource = 'server' | 'browser' | null;

export interface VoiceInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  language: SupportedLanguage;
  disabled?: boolean;
}

function getSpeechRecognitionConstructor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as SpeechWindow;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function mapLanguageToSpeechLocale(language: SupportedLanguage): string {
  if (language === 'hi' || language === 'raj') return 'hi-IN';
  return 'en-IN';
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

function mergeTranscribedText(existing: string, incoming: string): string {
  const cleanedIncoming = incoming.trim();
  if (!cleanedIncoming) return existing;
  const cleanedExisting = existing.trim();
  if (!cleanedExisting) return cleanedIncoming;
  return `${cleanedExisting} ${cleanedIncoming}`;
}

export function VoiceInput({ value, onChange, language, disabled = false }: VoiceInputProps) {
  const { t } = useTranslation();

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recordingStartRef = useRef<number>(0);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isDictatingFallback, setIsDictatingFallback] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sourceInfo, setSourceInfo] = useState<{
    kind: TranscriptionSource;
    provider?: string;
  }>({ kind: null });
  const [lastRecording, setLastRecording] = useState<{
    blob: Blob;
    durationSeconds: number;
  } | null>(null);

  const supportsMediaRecorder =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const supportsSpeechRecognition = getSpeechRecognitionConstructor() !== null;

  const stopTimer = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const stopMediaTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopTimer();
      stopMediaTracks();
      abortControllerRef.current?.abort();
      try {
        recognitionRef.current?.abort?.();
      } catch {
        // Ignore cleanup errors on unmount
      }
    };
  }, [stopMediaTracks, stopTimer]);

  const sendAudioToStt = useCallback(
    async (blob: Blob, durationSeconds: number) => {
      if (!blob || blob.size === 0) {
        setErrorMessage(t('voice.emptyRecording'));
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsTranscribing(true);
      setErrorMessage(null);

      try {
        const result = await sttApiService.transcribeAudio({
          audioBlob: blob,
          language,
          durationSeconds,
          signal: controller.signal,
        });

        const text = result.transcribed_text.trim();
        if (!text) {
          setErrorMessage(t('voice.emptyRecording'));
          return;
        }

        onChange(mergeTranscribedText(value, text));
        setSourceInfo({ kind: 'server', provider: result.provider });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        if (error instanceof ApiClientError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage(t('voice.transcriptionFailed'));
        }
      } finally {
        setIsTranscribing(false);
      }
    },
    [language, onChange, t, value]
  );

  const handleStartRecording = async () => {
    if (!supportsMediaRecorder) {
      setErrorMessage(t('voice.mediaRecorderUnsupported'));
      return;
    }

    setErrorMessage(null);
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopTimer();
        stopMediaTracks();
        setIsRecording(false);

        const durationSeconds = Math.max(
          1,
          Math.round((Date.now() - recordingStartRef.current) / 1000)
        );
        const resolvedType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: resolvedType });

        if (blob.size === 0) {
          setErrorMessage(t('voice.emptyRecording'));
          return;
        }

        setLastRecording({ blob, durationSeconds });
        void sendAudioToStt(blob, durationSeconds);
      };

      recorder.onerror = () => {
        stopTimer();
        stopMediaTracks();
        setIsRecording(false);
        setErrorMessage(t('voice.transcriptionFailed'));
      };

      mediaRecorderRef.current = recorder;
      recordingStartRef.current = Date.now();
      setElapsedSeconds(0);
      setIsRecording(true);
      recorder.start();

      timerIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds(Math.max(0, Math.round((Date.now() - recordingStartRef.current) / 1000)));
      }, 500);
    } catch (error) {
      stopMediaTracks();
      setIsRecording(false);
      if (
        error instanceof DOMException &&
        (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')
      ) {
        setErrorMessage(t('voice.micPermissionDenied'));
      } else {
        setErrorMessage(t('voice.mediaRecorderUnsupported'));
      }
    }
  };

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopTimer();
      stopMediaTracks();
      setIsRecording(false);
    }
  };

  const handleRetryTranscription = () => {
    if (!lastRecording) return;
    void sendAudioToStt(lastRecording.blob, lastRecording.durationSeconds);
  };

  const handleStartBrowserFallback = () => {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setErrorMessage(t('voice.speechRecognitionUnsupported'));
      return;
    }

    setErrorMessage(null);
    const recognition = new RecognitionCtor();
    recognition.lang = mapLanguageToSpeechLocale(language);
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        const transcript = event.results[i]?.[0]?.transcript?.trim();
        if (transcript) {
          parts.push(transcript);
        }
      }
      const combined = parts.join(' ').trim();
      if (combined) {
        onChange(mergeTranscribedText(value, combined));
        setSourceInfo({ kind: 'browser' });
      } else {
        setErrorMessage(t('voice.emptyRecording'));
      }
    };

    recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
      setIsDictatingFallback(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setErrorMessage(t('voice.micPermissionDenied'));
      } else {
        setErrorMessage(t('voice.transcriptionFailed'));
      }
    };

    recognition.onend = () => {
      setIsDictatingFallback(false);
    };

    recognitionRef.current = recognition;
    setIsDictatingFallback(true);
    recognition.start();
  };

  const handleStopBrowserFallback = () => {
    recognitionRef.current?.stop();
    setIsDictatingFallback(false);
  };

  const handleClear = () => {
    onChange('');
    setErrorMessage(null);
    setSourceInfo({ kind: null });
    setLastRecording(null);
  };

  const busy = disabled || isTranscribing;

  return (
    <div className="rounded-lg border border-neutral-200 bg-[#FAFAF7] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-neutral-900">
          {t('voice.inputHeading')}
        </span>
        {sourceInfo.kind === 'server' && (
          <Badge variant="success">
            {t('voice.sourceServerWhisper', { provider: sourceInfo.provider ?? 'whisper' })}
          </Badge>
        )}
        {sourceInfo.kind === 'browser' && (
          <Badge variant="warning">{t('voice.sourceBrowserFallback')}</Badge>
        )}
      </div>

      <p className="text-xs text-neutral-600">{t('voice.inputHelper')}</p>

      <div className="flex flex-wrap items-center gap-2">
        {supportsMediaRecorder ? (
          isRecording ? (
            <Button
              type="button"
              variant="secondary"
              onClick={handleStopRecording}
              className="border-red-700 text-red-800 hover:bg-red-50"
            >
              ■ {t('voice.stopRecording')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              disabled={busy || isDictatingFallback}
              onClick={() => void handleStartRecording()}
            >
              ● {t('voice.startRecording')}
            </Button>
          )
        ) : (
          <span className="text-xs text-neutral-600">
            {t('voice.mediaRecorderUnsupported')}
          </span>
        )}

        {supportsSpeechRecognition && !isRecording && (
          isDictatingFallback ? (
            <Button
              type="button"
              variant="secondary"
              onClick={handleStopBrowserFallback}
            >
              ■ {t('voice.stopDictation')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={handleStartBrowserFallback}
            >
              {t('voice.browserFallbackButton')}
            </Button>
          )
        )}

        {value.trim().length > 0 && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy || isRecording}
            onClick={handleClear}
          >
            {t('common.clear')}
          </Button>
        )}
      </div>

      {isRecording && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950"
        >
          <span aria-hidden="true" className="font-bold">
            [REC]
          </span>
          <span>{t('voice.recordingActive', { seconds: elapsedSeconds })}</span>
        </div>
      )}

      {isDictatingFallback && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950"
        >
          <span aria-hidden="true" className="font-bold">
            [REC]
          </span>
          <span>{t('voice.browserListening')}</span>
        </div>
      )}

      {isTranscribing && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-800"
        >
          <Spinner size="sm" />
          <span>{t('voice.transcribing')}</span>
        </div>
      )}

      {errorMessage && (
        <Alert variant="error" title={t('voice.transcriptionFailed')}>
          <div className="space-y-2">
            <p>{errorMessage}</p>
            {lastRecording && !isTranscribing && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleRetryTranscription}
              >
                {t('common.retry')}
              </Button>
            )}
          </div>
        </Alert>
      )}
    </div>
  );
}
