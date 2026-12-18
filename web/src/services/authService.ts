import {
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import {
  firebaseAuth,
  googleProvider,
  isFirebaseConfigured,
} from '../config/firebase';
import type { AuthUser } from '../types/auth';
import { mapFirebaseAuthError } from './firebaseErrors';
import { guestStorage } from './guestStorage';

let authUnsubscribe: Unsubscribe | null = null;
let phoneConfirmationResult: ConfirmationResult | null = null;
let recaptchaVerifier: RecaptchaVerifier | null = null;

function serializeFirebaseUser(user: User): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    phoneNumber: user.phoneNumber,
    displayName: user.displayName,
    photoURL: user.photoURL,
    providerId: user.providerData[0]?.providerId ?? null,
  };
}

function clearRecaptcha(): void {
  if (recaptchaVerifier) {
    try {
      recaptchaVerifier.clear();
    } catch {
      // Ignore cleanup errors if DOM element was already removed.
    }
    recaptchaVerifier = null;
  }
}

function requireFirebaseAuth() {
  if (!isFirebaseConfigured || !firebaseAuth) {
    throw new Error(
      'Firebase is not configured yet. Add your VITE_FIREBASE_* values to .env and restart the dev server.'
    );
  }
  return firebaseAuth;
}

export const authService = {
  /**
   * Registers a single Firebase onAuthStateChanged listener across the app lifetime.
   */
  subscribeToAuthState(onUserChange: (user: AuthUser | null) => void): Unsubscribe {
    if (authUnsubscribe) {
      return authUnsubscribe;
    }

    if (!isFirebaseConfigured || !firebaseAuth) {
      queueMicrotask(() => onUserChange(null));
      authUnsubscribe = () => {
        authUnsubscribe = null;
      };
      return authUnsubscribe;
    }

    authUnsubscribe = onAuthStateChanged(firebaseAuth, (firebaseUser) => {
      if (firebaseUser) {
        guestStorage.deactivateGuestSession();
        onUserChange(serializeFirebaseUser(firebaseUser));
      } else {
        onUserChange(null);
      }
    });

    return () => {
      if (authUnsubscribe) {
        authUnsubscribe();
        authUnsubscribe = null;
      }
    };
  },

  async signInWithGoogle(): Promise<AuthUser> {
    const auth = requireFirebaseAuth();
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      guestStorage.deactivateGuestSession();
      return serializeFirebaseUser(credential.user);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error, 'Google sign-in failed.'));
    }
  },

  async sendPhoneOtp(
    fullPhoneNumber: string,
    recaptchaContainerId: string
  ): Promise<void> {
    const auth = requireFirebaseAuth();
    clearRecaptcha();

    try {
      recaptchaVerifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
        size: 'invisible',
      });
      phoneConfirmationResult = await signInWithPhoneNumber(
        auth,
        fullPhoneNumber,
        recaptchaVerifier
      );
    } catch (error) {
      clearRecaptcha();
      throw new Error(mapFirebaseAuthError(error, 'Failed to send verification OTP.'));
    }
  },

  hasPendingConfirmation(): boolean {
    return phoneConfirmationResult !== null;
  },

  async verifyPhoneOtp(otpCode: string): Promise<AuthUser> {
    if (!phoneConfirmationResult) {
      throw new Error(
        'OTP session is not active. Please enter your phone number again.'
      );
    }

    try {
      const credential = await phoneConfirmationResult.confirm(otpCode);
      phoneConfirmationResult = null;
      clearRecaptcha();
      guestStorage.deactivateGuestSession();
      return serializeFirebaseUser(credential.user);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error, 'Failed to verify OTP code.'));
    }
  },

  clearPhoneSession(): void {
    phoneConfirmationResult = null;
    clearRecaptcha();
  },

  async signOutAll(): Promise<void> {
    phoneConfirmationResult = null;
    clearRecaptcha();
    guestStorage.deactivateGuestSession();

    if (firebaseAuth?.currentUser) {
      await signOut(firebaseAuth);
    }
  },
};
