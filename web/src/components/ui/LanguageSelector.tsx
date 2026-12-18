import type { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { SupportedLanguage } from '../../types/auth';
import { useLanguageStore } from '../../stores/languageStore';

const LANGUAGE_CODES: readonly SupportedLanguage[] = ['en', 'hi', 'raj'];

export interface LanguageSelectorProps {
  id?: string;
  compact?: boolean;
  className?: string;
  onLanguageChange?: (language: SupportedLanguage) => void;
}

export function LanguageSelector({
  id = 'global-language-selector',
  compact = false,
  className = '',
  onLanguageChange,
}: LanguageSelectorProps) {
  const { t } = useTranslation();
  const language = useLanguageStore((state) => state.language);
  const setLanguage = useLanguageStore((state) => state.setLanguage);

  const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value as SupportedLanguage;
    setLanguage(next);
    onLanguageChange?.(next);
  };

  return (
    <div className={`inline-flex items-center gap-2 ${className}`.trim()}>
      <label
        htmlFor={id}
        className={compact ? 'sr-only' : 'text-xs font-medium text-neutral-700'}
      >
        {t('languageSelector.label')}
      </label>
      <select
        id={id}
        aria-label={t('languageSelector.label')}
        value={language}
        onChange={handleChange}
        className="min-h-[44px] rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm font-medium text-neutral-900 focus:border-[#1B5E20] focus:outline-none focus:ring-2 focus:ring-[#1B5E20]/20"
      >
        {LANGUAGE_CODES.map((code) => (
          <option key={code} value={code}>
            {t(`languageSelector.${code}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
