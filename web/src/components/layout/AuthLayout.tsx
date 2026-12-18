import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { BrandLogo, Card, LanguageSelector } from '../ui';

export function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen flex-col justify-between bg-surface-page px-4 py-8 text-ink-primary sm:px-6">
      <div className="mx-auto flex w-full max-w-md justify-end pb-4">
        <LanguageSelector compact id="auth-language-selector" />
      </div>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <div className="mb-6 flex justify-center">
          <BrandLogo showTagline />
        </div>
        <Card>{children}</Card>
      </main>

      <footer className="mx-auto mt-8 flex w-full max-w-md flex-wrap items-center justify-center gap-4 text-xs text-ink-muted">
        <Link to="/privacy" className="hover:text-ink-primary hover:underline">
          {t('auth.privacyTitle')}
        </Link>
        <span aria-hidden="true">&middot;</span>
        <Link to="/terms" className="hover:text-ink-primary hover:underline">
          {t('auth.termsTitle')}
        </Link>
      </footer>
    </div>
  );
}
