import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Alert, Button, Input } from '../components/ui';
import { authService } from '../services/authService';
import { useAuthStore } from '../stores/authStore';

const RESEND_COOLDOWN_SECONDS = 30;

export function VerifyOtpPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pendingPhoneAuth = useAuthStore((s) => s.pendingPhoneAuth);
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const storeError = useAuthStore((s) => s.error);
  const verifyPhoneOtp = useAuthStore((s) => s.verifyPhoneOtp);
  const sendPhoneOtp = useAuthStore((s) => s.sendPhoneOtp);
  const clearError = useAuthStore((s) => s.clearError);
  const clearPendingPhoneAuth = useAuthStore((s) => s.clearPendingPhoneAuth);

  const [otpCode, setOtpCode] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  useEffect(() => {
    clearError();
  }, [clearError]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const hasSession = Boolean(pendingPhoneAuth && authService.hasPendingConfirmation());

  if (!hasSession || !pendingPhoneAuth) {
    return (
      <AuthLayout>
        <div className="space-y-4">
          <h1 className="text-lg font-semibold text-ink-primary">
            {t('auth.otpMissingTitle')}
          </h1>
          <Alert variant="warning" title={t('auth.otpMissingTitle')}>
            {t('auth.otpMissingBody')}
          </Alert>
          <Link to="/auth/phone" className="block">
            <Button variant="primary" fullWidth>
              {t('auth.enterPhoneButton')}
            </Button>
          </Link>
        </div>
      </AuthLayout>
    );
  }

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setResendMessage(null);

    const digits = otpCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setValidationError(t('auth.invalidOtpFormat'));
      return;
    }

    const ok = await verifyPhoneOtp(digits);
    if (ok) {
      navigate('/', { replace: true });
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || isSubmitting) return;
    setResendMessage(null);
    const ok = await sendPhoneOtp(
      pendingPhoneAuth.countryCode,
      pendingPhoneAuth.localNumber,
      'recaptcha-resend-container'
    );
    if (ok) {
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setResendMessage(
        t('auth.otpResentBody', { phone: pendingPhoneAuth.fullPhoneNumber })
      );
    }
  };

  return (
    <AuthLayout>
      <form onSubmit={(e) => void handleVerify(e)} className="space-y-5" noValidate>
        <div>
          <h1 className="text-lg font-semibold text-ink-primary sm:text-xl">
            {t('auth.verifyOtpTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {t('auth.verifyOtpSubtitle')}{' '}
            <span className="font-medium text-ink-primary">
              {pendingPhoneAuth.fullPhoneNumber}
            </span>
            .
          </p>
        </div>

        {storeError && (
          <Alert variant="error" title={t('auth.otpFailedTitle')}>
            {storeError}
          </Alert>
        )}

        {resendMessage && (
          <Alert variant="success" title={t('auth.otpResentTitle')}>
            {resendMessage}
          </Alert>
        )}

        <Input
          label={t('auth.otpInputLabel')}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="123456"
          value={otpCode}
          onChange={(e) => {
            setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
            if (validationError) setValidationError(null);
          }}
          error={validationError ?? undefined}
          disabled={isSubmitting}
        />

        <div id="recaptcha-resend-container" />

        <div className="space-y-3">
          <Button
            type="submit"
            variant="primary"
            fullWidth
            isLoading={isSubmitting}
            disabled={isSubmitting}
          >
            {isSubmitting ? t('auth.verifyingOtp') : t('auth.verifyOtpButton')}
          </Button>

          <Button
            type="button"
            variant="outline"
            fullWidth
            disabled={cooldown > 0 || isSubmitting}
            onClick={() => void handleResend()}
          >
            {cooldown > 0
              ? t('auth.resendOtpCooldown', { seconds: cooldown })
              : t('auth.resendOtp')}
          </Button>

          <Button
            type="button"
            variant="ghost"
            fullWidth
            disabled={isSubmitting}
            onClick={() => {
              clearPendingPhoneAuth();
              navigate('/auth/phone');
            }}
          >
            {t('auth.changePhoneNumber')}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
