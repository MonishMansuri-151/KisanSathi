import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Alert, Button } from '../components/ui';
import { isFirebaseConfigured } from '../config/firebase';
import { useAuthStore } from '../stores/authStore';

export interface LoginPageProps {
  mode?: 'login' | 'signup';
}

export function LoginPage({ mode = 'login' }: LoginPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const error = useAuthStore((s) => s.error);
  const isGuest = useAuthStore((s) => s.isGuest);
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const enterGuestMode = useAuthStore((s) => s.enterGuestMode);
  const clearError = useAuthStore((s) => s.clearError);

  useEffect(() => {
    clearError();
  }, [clearError, mode]);

  const handleGoogleLogin = async () => {
    const ok = await loginWithGoogle();
    if (ok) {
      navigate('/', { replace: true });
    }
  };

  const handleGuestContinue = () => {
    enterGuestMode();
    navigate('/', { replace: true });
  };

  const isSignup = mode === 'signup';

  return (
    <AuthLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-lg font-semibold text-ink-primary sm:text-xl">
            {isSignup ? t('auth.signupTitle') : t('auth.loginTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {isSignup ? t('auth.signupSubtitle') : t('auth.loginSubtitle')}
          </p>
        </div>

        {!isFirebaseConfigured && (
          <Alert variant="warning" title={t('auth.firebaseMissingTitle')}>
            {t('auth.firebaseMissingBody')}
          </Alert>
        )}

        {error && (
          <Alert variant="error" title={t('auth.signInErrorTitle')}>
            {error}
          </Alert>
        )}

        <div className="space-y-3">
          <Button
            variant="primary"
            fullWidth
            isLoading={isSubmitting}
            disabled={isSubmitting || !isFirebaseConfigured}
            onClick={() => void handleGoogleLogin()}
          >
            {t('auth.continueWithGoogle')}
          </Button>

          <Button
            variant="outline"
            fullWidth
            disabled={isSubmitting || !isFirebaseConfigured}
            onClick={() => navigate('/auth/phone')}
          >
            {t('auth.continueWithPhone')}
          </Button>
        </div>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-border-subtle" />
          <span className="mx-3 shrink-0 text-xs uppercase tracking-wide text-ink-muted">
            {t('auth.orDivider')}
          </span>
          <div className="flex-grow border-t border-border-subtle" />
        </div>

        <div className="space-y-2">
          <Button
            variant="secondary"
            fullWidth
            disabled={isSubmitting}
            onClick={handleGuestContinue}
          >
            {isGuest ? t('auth.returnToGuest') : t('auth.continueAsGuest')}
          </Button>
          <p className="text-center text-xs text-ink-muted">
            {t('auth.guestOfflineNote')}
          </p>
        </div>

        <div className="border-t border-border-subtle pt-4 text-center text-sm text-ink-secondary">
          {isSignup ? (
            <span>
              {t('auth.alreadyHaveAccount')}{' '}
              <Link to="/login" className="font-medium text-forest-700 hover:underline">
                {t('auth.signInLink')}
              </Link>
            </span>
          ) : (
            <span>
              {t('auth.newToApp')}{' '}
              <Link to="/signup" className="font-medium text-forest-700 hover:underline">
                {t('auth.createAccountLink')}
              </Link>
            </span>
          )}
        </div>
      </div>
    </AuthLayout>
  );
}
