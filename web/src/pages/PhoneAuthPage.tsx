import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Alert, Button, Input, Select } from '../components/ui';
import { isFirebaseConfigured } from '../config/firebase';
import { useAuthStore } from '../stores/authStore';

const COUNTRY_CODES = [
  { value: '+91', label: 'India (+91)' },
  { value: '+1', label: 'United States (+1)' },
  { value: '+44', label: 'United Kingdom (+44)' },
  { value: '+61', label: 'Australia (+61)' },
  { value: '+971', label: 'UAE (+971)' },
];

export function PhoneAuthPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const storeError = useAuthStore((s) => s.error);
  const sendPhoneOtp = useAuthStore((s) => s.sendPhoneOtp);
  const clearError = useAuthStore((s) => s.clearError);

  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    clearError();
  }, [clearError]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    clearError();

    const digitsOnly = phoneNumber.replace(/\D/g, '');
    if (countryCode === '+91' && digitsOnly.length !== 10) {
      setValidationError(t('auth.invalidIndianPhone'));
      return;
    }
    if (digitsOnly.length < 7 || digitsOnly.length > 15) {
      setValidationError(t('auth.invalidGeneralPhone'));
      return;
    }

    const sent = await sendPhoneOtp(countryCode, digitsOnly, 'recaptcha-container');
    if (sent) {
      navigate('/auth/verify-otp');
    }
  };

  return (
    <AuthLayout>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <div>
          <h1 className="text-lg font-semibold text-ink-primary sm:text-xl">
            {t('auth.phoneTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t('auth.phoneSubtitle')}
          </p>
        </div>

        {!isFirebaseConfigured && (
          <Alert variant="warning" title={t('auth.firebaseMissingTitle')}>
            {t('auth.phoneFirebaseMissing')}
          </Alert>
        )}

        {storeError && (
          <Alert variant="error" title={t('auth.otpSendErrorTitle')}>
            {storeError}
          </Alert>
        )}

        <div className="space-y-4">
          <Select
            label={t('auth.countryCodeLabel')}
            options={COUNTRY_CODES}
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            disabled={isSubmitting}
          />

          <Input
            label={t('auth.mobileNumberLabel')}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder={t('auth.mobileNumberPlaceholder')}
            value={phoneNumber}
            onChange={(e) => {
              setPhoneNumber(e.target.value);
              if (validationError) setValidationError(null);
            }}
            error={validationError ?? undefined}
            helperText={t('auth.mobileNumberHelper')}
            disabled={isSubmitting}
          />
        </div>

        <div id="recaptcha-container" />

        <div className="space-y-3">
          <Button
            type="submit"
            variant="primary"
            fullWidth
            isLoading={isSubmitting}
            disabled={isSubmitting || !isFirebaseConfigured}
          >
            {isSubmitting ? t('auth.sendingOtp') : t('auth.sendOtp')}
          </Button>

          <Link to="/login" className="block">
            <Button variant="ghost" fullWidth disabled={isSubmitting}>
              {t('auth.backToSignIn')}
            </Button>
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
