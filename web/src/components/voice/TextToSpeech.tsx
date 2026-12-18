import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SupportedLanguage } from '../../types/auth';
import { Alert, Button } from '../ui';

export interface TextToSpeechProps {
  text: string;
  language: SupportedLanguage;
  title?: string;
  className?: string;
}

interface VoiceMatch {
  voice: SpeechSynthesisVoice | null;
  usedRajasthaniFallback: boolean;
  noMatchingVoice: boolean;
}

function selectBrowserVoice(
  voices: SpeechSynthesisVoice[],
  language: SupportedLanguage
): VoiceMatch {
  if (voices.length === 0) {
    return {
      voice: null,
      usedRajasthaniFallback: language === 'raj',
      noMatchingVoice: false,
    };
  }

  const normalized = voices.map((voice) => ({
    voice,
    lang: voice.lang.toLowerCase(),
  }));

  if (language === 'raj') {
    const nativeRaj = normalized.find(
      (item) => item.lang.startsWith('raj') || item.lang.startsWith('mwr')
    );
    if (nativeRaj) {
      return {
        voice: nativeRaj.voice,
        usedRajasthaniFallback: false,
        noMatchingVoice: false,
      };
    }

    const hindiFallback =
      normalized.find((item) => item.lang === 'hi-in') ??
      normalized.find((item) => item.lang.startsWith('hi'));

    return {
      voice: hindiFallback?.voice ?? null,
      usedRajasthaniFallback: true,
      noMatchingVoice: !hindiFallback,
    };
  }

  if (language === 'hi') {
    const hindiVoice =
      normalized.find((item) => item.lang === 'hi-in') ??
      normalized.find((item) => item.lang.startsWith('hi'));
    return {
      voice: hindiVoice?.voice ?? null,
      usedRajasthaniFallback: false,
      noMatchingVoice: !hindiVoice,
    };
  }

  const englishVoice =
    normalized.find((item) => item.lang === 'en-in') ??
    normalized.find((item) => item.lang.startsWith('en'));

  return {
    voice: englishVoice?.voice ?? null,
    usedRajasthaniFallback: false,
    noMatchingVoice: !englishVoice,
  };
}

export function TextToSpeech({
  text,
  language,
  title,
  className = '',
}: TextToSpeechProps) {
  const { t } = useTranslation();

  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    isSupported ? window.speechSynthesis.getVoices() : []
  );
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');

  useEffect(() => {
    if (!isSupported) return undefined;

    const synth = window.speechSynthesis;
    const refreshVoices = () => {
      setVoices(synth.getVoices());
    };

    refreshVoices();
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refreshVoices);
    }

    return () => {
      if (typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', refreshVoices);
      }
      synth.cancel();
    };
  }, [isSupported]);

  if (!isSupported) {
    return (
      <div className={`print:hidden ${className}`.trim()}>
        <Alert variant="warning" title={title ?? t('voice.ttsHeading')}>
          {t('voice.ttsUnsupported')}
        </Alert>
      </div>
    );
  }

  const voiceMatch = selectBrowserVoice(voices, language);
  const cleanText = text.trim();

  const handlePlay = () => {
    if (!cleanText) return;
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = language === 'en' ? 'en-IN' : 'hi-IN';
    if (voiceMatch.voice) {
      utterance.voice = voiceMatch.voice;
    }

    utterance.onstart = () => setStatus('playing');
    utterance.onpause = () => setStatus('paused');
    utterance.onresume = () => setStatus('playing');
    utterance.onend = () => setStatus('idle');
    utterance.onerror = () => setStatus('idle');

    setStatus('playing');
    synth.speak(utterance);
  };

  const handlePause = () => {
    window.speechSynthesis.pause();
    setStatus('paused');
  };

  const handleResume = () => {
    window.speechSynthesis.resume();
    setStatus('playing');
  };

  const handleStop = () => {
    window.speechSynthesis.cancel();
    setStatus('idle');
  };

  return (
    <section
      aria-label={title ?? t('voice.ttsHeading')}
      className={`rounded-lg border border-neutral-200 bg-white p-4 space-y-2.5 print:hidden ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-neutral-900">
          {title ?? t('voice.ttsHeading')}
        </h2>
        {status !== 'idle' && (
          <span role="status" aria-live="polite" className="text-xs font-medium text-[#1B5E20]">
            {status === 'paused' ? t('voice.ttsPaused') : t('voice.ttsPlaying')}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {status === 'idle' && (
          <Button
            type="button"
            variant="primary"
            disabled={!cleanText}
            onClick={handlePlay}
          >
            ▶ {t('voice.ttsPlay')}
          </Button>
        )}

        {status === 'playing' && (
          <Button type="button" variant="secondary" onClick={handlePause}>
            ❚❚ {t('voice.ttsPause')}
          </Button>
        )}

        {status === 'paused' && (
          <Button type="button" variant="primary" onClick={handleResume}>
            ▶ {t('voice.ttsResume')}
          </Button>
        )}

        {status !== 'idle' && (
          <Button type="button" variant="ghost" onClick={handleStop}>
            ■ {t('voice.ttsStop')}
          </Button>
        )}
      </div>

      {voiceMatch.usedRajasthaniFallback && (
        <p className="text-xs text-neutral-600">{t('voice.ttsRajasthaniFallback')}</p>
      )}

      {!voiceMatch.usedRajasthaniFallback && voiceMatch.noMatchingVoice && (
        <p className="text-xs text-neutral-600">{t('voice.ttsNoVoice')}</p>
      )}
    </section>
  );
}
