import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Button } from '../components/ui';

export function PrivacyPolicyPage() {
  const { t } = useTranslation();

  return (
    <AuthLayout>
      <div className="space-y-4">
        <h1 className="text-lg font-semibold text-ink-primary">
          {t('auth.privacyTitle')}
        </h1>
        <p className="text-sm text-ink-secondary">{t('auth.privacyBody')}</p>
        <Link to="/login" className="block">
          <Button variant="outline" fullWidth>
            {t('auth.backToSignIn')}
          </Button>
        </Link>
      </div>
    </AuthLayout>
  );
}

export function TermsPage() {
  const { t } = useTranslation();

  return (
    <AuthLayout>
      <div className="space-y-4">
        <h1 className="text-lg font-semibold text-ink-primary">
          {t('auth.termsTitle')}
        </h1>
        <p className="text-sm text-ink-secondary">{t('auth.termsBody')}</p>
        <Link to="/login" className="block">
          <Button variant="outline" fullWidth>
            {t('auth.backToSignIn')}
          </Button>
        </Link>
      </div>
    </AuthLayout>
  );
}
