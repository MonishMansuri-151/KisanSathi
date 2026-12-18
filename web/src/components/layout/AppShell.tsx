import { Link, NavLink, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';
import { OfflineStatusBar, PwaUpdateBanner } from '../pwa';
import { Badge, BrandLogo, Button, LanguageSelector } from '../ui';

export interface AppShellProps {
  children: ReactNode;
}

const navItems = [
  { to: '/', labelKey: 'nav.dashboard' },
  { to: '/crop-doctor', labelKey: 'nav.cropDoctor' },
  { to: '/history', labelKey: 'nav.history' },
  { to: '/weather', labelKey: 'nav.weather' },
  { to: '/marketplace', labelKey: 'nav.marketplace' },
];

export function AppShell({ children }: AppShellProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const logout = useAuthStore((s) => s.logout);

  const isGuest = status === 'guest';
  const accountLabel = user?.displayName || user?.email || user?.phoneNumber || 'Account';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface-page text-ink-primary">
      <PwaUpdateBanner />
      <OfflineStatusBar />
      <header className="border-b border-border-subtle bg-surface-card print:hidden">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-700 focus-visible:ring-offset-2"
          >
            <BrandLogo showTagline />
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    [
                      'inline-flex min-h-[38px] items-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-700',
                      isActive
                        ? 'bg-forest-50 text-forest-800'
                        : 'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary',
                    ].join(' ')
                  }
                >
                  {t(item.labelKey)}
                </NavLink>
              ))}
            </nav>

            <LanguageSelector compact />

            {isGuest ? (
              <Badge variant="warning">{t('nav.guestMode')}</Badge>
            ) : (
              <Badge variant="success" className="hidden sm:inline-flex">
                {accountLabel}
              </Badge>
            )}

            {isGuest && (
              <Link to="/login" className="hidden sm:block">
                <Button variant="primary" size="sm">
                  {t('nav.signIn')}
                </Button>
              </Link>
            )}

            <Button
              variant="outline"
              size="sm"
              isLoading={isSubmitting}
              onClick={() => void handleLogout()}
            >
              {isGuest ? t('nav.exitGuest') : t('nav.signOut')}
            </Button>
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex border-t border-border-subtle bg-surface-card px-4 py-2 md:hidden"
        >
          <div className="flex w-full flex-wrap gap-2">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  [
                    'inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md border px-3 py-1.5 text-center text-sm font-medium transition-colors',
                    isActive
                      ? 'border-forest-700/25 bg-forest-50 text-forest-800'
                      : 'border-border-subtle bg-surface-card text-ink-secondary hover:bg-surface-muted',
                  ].join(' ')
                }
              >
                {t(item.labelKey)}
              </NavLink>
            ))}
          </div>
        </nav>
      </header>

      {isGuest && (
        <div className="border-b border-amber-200 bg-amber-50 print:hidden">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:text-sm">
            <span>
              <strong>{t('nav.guestBannerPrefix')}</strong> {t('nav.guestBannerBody')}
            </span>
            <Link to="/login" className="font-semibold text-forest-800 hover:underline">
              {t('nav.guestBannerLink')}
            </Link>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-border-subtle bg-surface-card print:hidden">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>{t('nav.footerTagline')}</span>
          <div className="flex items-center gap-3">
            <Link to="/privacy" className="hover:text-ink-primary hover:underline">
              {t('nav.privacy')}
            </Link>
            <Link to="/terms" className="hover:text-ink-primary hover:underline">
              {t('nav.terms')}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
