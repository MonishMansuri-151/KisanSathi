import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n, { LANGUAGE_STORAGE_KEY } from '../../../i18n';
import enTranslation from '../../../locales/en/translation.json';
import hiTranslation from '../../../locales/hi/translation.json';
import rajTranslation from '../../../locales/raj/translation.json';
import { ApiClientError } from '../../../services/apiClient';
import { sttApiService } from '../../../services/sttApiService';
import { useLanguageStore } from '../../../stores/languageStore';
import { LanguageSelector } from '../../ui/LanguageSelector';
import { TextToSpeech } from '../TextToSpeech';
import { VoiceInput } from '../VoiceInput';

function collectNestedKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectNestedKeys(v as Record<string, unknown>, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys.sort();
}

describe('Phase 8 i18n and Voice Components', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    act(() => {
      useLanguageStore.getState().setLanguage('en');
    });
  });

  it('maintains identical translation keys across en, hi, and raj locales', () => {
    const enKeys = collectNestedKeys(enTranslation);
    const hiKeys = collectNestedKeys(hiTranslation);
    const rajKeys = collectNestedKeys(rajTranslation);

    expect(hiKeys).toEqual(enKeys);
    expect(rajKeys).toEqual(enKeys);
  });

  it('switches language via LanguageSelector and persists to localStorage', () => {
    render(<LanguageSelector />);

    const selector = screen.getByLabelText(/language/i) as HTMLSelectElement;
    expect(selector.value).toBe('en');

    fireEvent.change(selector, { target: { value: 'hi' } });

    expect(useLanguageStore.getState().language).toBe('hi');
    expect(i18n.language).toBe('hi');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
  });

  it('shows localized error when microphone permission is denied', async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));

    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const FakeMediaRecorder = vi.fn();
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      value: FakeMediaRecorder,
    });

    render(<VoiceInput value="" onChange={vi.fn()} language="en" />);

    fireEvent.click(screen.getByRole('button', { name: /start recording/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/microphone permission was denied/i)
      ).toBeInTheDocument();
    });
  });

  it('records audio, shows active recording indicator, calls Whisper STT, and supports retry/clear', async () => {
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }],
    });
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    class MockMediaRecorder {
      static isTypeSupported = () => true;
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;

      start() {
        this.state = 'recording';
      }

      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({
          data: new Blob(['webm-audio-bytes'], { type: 'audio/webm' }),
        });
        this.onstop?.();
      }
    }

    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      value: MockMediaRecorder,
    });

    const sttSpy = vi
      .spyOn(sttApiService, 'transcribeAudio')
      .mockRejectedValueOnce(new ApiClientError('Temporary STT timeout', 504, 'STT_TIMEOUT'))
      .mockResolvedValueOnce({
        transcribed_text: 'Leaves have brown spots',
        detected_language: 'en',
        provider: 'groq',
        status: 'completed',
      });

    const onChange = vi.fn();
    const { rerender } = render(
      <VoiceInput value="" onChange={onChange} language="en" />
    );

    fireEvent.click(screen.getByRole('button', { name: /start recording/i }));

    await waitFor(() => {
      expect(screen.getByText(/recording in progress/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /stop recording/i }));

    await waitFor(() => {
      expect(screen.getByText(/temporary stt timeout/i)).toBeInTheDocument();
    });
    expect(stopTrack).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(sttSpy).toHaveBeenCalledTimes(2);
      expect(onChange).toHaveBeenCalledWith('Leaves have brown spots');
      expect(
        screen.getByText(/transcribed by server whisper \(groq\)/i)
      ).toBeInTheDocument();
    });

    rerender(
      <VoiceInput value="Leaves have brown spots" onChange={onChange} language="en" />
    );
    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('plays and stops Web Speech TTS only on user action and shows Rajasthani fallback note', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    const pause = vi.fn();
    const resume = vi.fn();
    const getVoices = vi.fn(() => [
      { lang: 'hi-IN', name: 'Google हिन्दी', default: false } as SpeechSynthesisVoice,
    ]);

    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: vi.fn().mockImplementation(function (this: Record<string, unknown>, text: string) {
        this.text = text;
        this.lang = '';
        this.voice = null;
      }),
    });

    Object.defineProperty(globalThis, 'speechSynthesis', {
      configurable: true,
      value: {
        speak,
        cancel,
        pause,
        resume,
        getVoices,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    render(<TextToSpeech text="पत्तों पर धब्बे हैं।" language="raj" />);

    expect(speak).not.toHaveBeenCalled();
    expect(
      screen.getByText(/native rajasthani voice is unavailable/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /play audio/i }));
    expect(speak).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /stop/i }));
    expect(cancel).toHaveBeenCalled();
  });
});
