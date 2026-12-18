import { FirebaseError } from 'firebase/app';

const FIREBASE_ERROR_MESSAGES: Record<string, string> = {
  'auth/invalid-phone-number':
    'Please enter a valid phone number including the country code.',
  'auth/missing-phone-number': 'Please enter your phone number.',
  'auth/invalid-verification-code':
    'The OTP code you entered is incorrect. Please check and try again.',
  'auth/code-expired': 'This OTP code has expired. Please request a new OTP.',
  'auth/session-expired':
    'Your verification session expired. Please request a new OTP.',
  'auth/too-many-requests':
    'Too many attempts. Please wait a few minutes before trying again.',
  'auth/quota-exceeded':
    'SMS verification quota exceeded. Please try again later or use Google Sign-In.',
  'auth/popup-closed-by-user':
    'Google sign-in was cancelled before completion.',
  'auth/cancelled-popup-request':
    'Previous sign-in popup was superseded. Please try again.',
  'auth/popup-blocked':
    'Your browser blocked the sign-in popup. Please allow popups for this site and try again.',
  'auth/network-request-failed':
    'Network error while contacting Firebase. Check your internet connection and retry.',
  'auth/invalid-api-key':
    'Firebase configuration is invalid. Verify your VITE_FIREBASE_* environment variables.',
  'auth/configuration-not-found':
    'Firebase Authentication is not enabled for this project yet. Open Firebase Console -> Authentication -> Get started, then enable Google and Phone providers.',
  'auth/operation-not-allowed':
    'This sign-in method is not enabled in Firebase Authentication Console.',
  'auth/captcha-check-failed':
    'reCAPTCHA verification failed. Please refresh and try again.',
};

export function mapFirebaseAuthError(error: unknown, fallback: string): string {
  if (error instanceof FirebaseError) {
    if (
      error.code === 'auth/operation-not-allowed' &&
      /region|sms/i.test(error.message)
    ) {
      return 'SMS OTP is not enabled for this region in Firebase Console. Enable India (+91) under Authentication -> Settings -> SMS region policy (or configure a test phone number).';
    }
    return FIREBASE_ERROR_MESSAGES[error.code] ?? `${fallback} (${error.code})`;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
