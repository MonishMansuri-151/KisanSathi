import { create } from 'zustand';
import { buildOwnerScope, diagnosisTable } from '../db';
import { authService } from '../services/authService';
import { guestStorage } from '../services/guestStorage';
import { useDiagnosisStore } from './diagnosisStore';
import { useOfflineStore } from './offlineStore';
import type {
  AuthStatus,
  AuthUser,
  PendingPhoneAuth,
  VerifiedBackendUser,
} from '../types/auth';

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  isGuest: boolean;
  isSubmitting: boolean;
  error: string | null;
  pendingPhoneAuth: PendingPhoneAuth | null;
  verifiedBackendProfile: VerifiedBackendUser | null;
  listenerInitialized: boolean;

  initializeAuth: () => () => void;
  loginWithGoogle: () => Promise<boolean>;
  sendPhoneOtp: (
    countryCode: string,
    localNumber: string,
    recaptchaContainerId: string
  ) => Promise<boolean>;
  verifyPhoneOtp: (otpCode: string) => Promise<boolean>;
  enterGuestMode: () => void;
  logout: () => Promise<void>;
  clearError: () => void;
  clearPendingPhoneAuth: () => void;
  setVerifiedBackendProfile: (profile: VerifiedBackendUser | null) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  isGuest: false,
  isSubmitting: false,
  error: null,
  pendingPhoneAuth: null,
  verifiedBackendProfile: null,
  listenerInitialized: false,

  initializeAuth: () => {
    if (get().listenerInitialized) {
      return () => undefined;
    }

    set({ listenerInitialized: true, status: 'loading' });

    const unsubscribe = authService.subscribeToAuthState((firebaseUser) => {
      if (firebaseUser) {
        set({
          status: 'authenticated',
          user: firebaseUser,
          isGuest: false,
          error: null,
        });
        return;
      }

      if (guestStorage.isGuestSessionActive()) {
        set({
          status: 'guest',
          user: null,
          isGuest: true,
          verifiedBackendProfile: null,
        });
        return;
      }

      set({
        status: 'unauthenticated',
        user: null,
        isGuest: false,
        verifiedBackendProfile: null,
      });
    });

    return () => {
      unsubscribe();
      set({ listenerInitialized: false });
    };
  },

  loginWithGoogle: async () => {
    set({ isSubmitting: true, error: null });
    try {
      const user = await authService.signInWithGoogle();
      set({
        status: 'authenticated',
        user,
        isGuest: false,
        isSubmitting: false,
        error: null,
        pendingPhoneAuth: null,
      });
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to sign in with Google.';
      set({ isSubmitting: false, error: message });
      return false;
    }
  },

  sendPhoneOtp: async (countryCode, localNumber, recaptchaContainerId) => {
    const cleanLocal = localNumber.replace(/\D/g, '');
    const fullPhoneNumber = `${countryCode}${cleanLocal}`;

    set({ isSubmitting: true, error: null });
    try {
      await authService.sendPhoneOtp(fullPhoneNumber, recaptchaContainerId);
      set({
        isSubmitting: false,
        error: null,
        pendingPhoneAuth: {
          countryCode,
          localNumber: cleanLocal,
          fullPhoneNumber,
        },
      });
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to send OTP.';
      set({ isSubmitting: false, error: message });
      return false;
    }
  },

  verifyPhoneOtp: async (otpCode) => {
    set({ isSubmitting: true, error: null });
    try {
      const user = await authService.verifyPhoneOtp(otpCode.trim());
      set({
        status: 'authenticated',
        user,
        isGuest: false,
        isSubmitting: false,
        error: null,
        pendingPhoneAuth: null,
      });
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'OTP verification failed.';
      set({ isSubmitting: false, error: message });
      return false;
    }
  },

  enterGuestMode: () => {
    authService.clearPhoneSession();
    guestStorage.activateGuestSession();
    set({
      status: 'guest',
      user: null,
      isGuest: true,
      isSubmitting: false,
      error: null,
      pendingPhoneAuth: null,
      verifiedBackendProfile: null,
    });
  },

  logout: async () => {
    const previousUid = get().user?.uid;
    set({ isSubmitting: true, error: null });
    try {
      await authService.signOutAll();
    } finally {
      if (previousUid) {
        try {
          await diagnosisTable.clearAuthenticatedUserData(
            buildOwnerScope(previousUid)
          );
        } catch {
          // Non-fatal if browser storage is unavailable.
        }
      }
      useDiagnosisStore.getState().clearLatestDiagnosis();
      useOfflineStore.getState().clearAccountErrors();
      useOfflineStore.getState().setActiveScope('guest');
      set({
        status: 'unauthenticated',
        user: null,
        isGuest: false,
        isSubmitting: false,
        error: null,
        pendingPhoneAuth: null,
        verifiedBackendProfile: null,
      });
    }
  },

  clearError: () => set({ error: null }),

  clearPendingPhoneAuth: () => {
    authService.clearPhoneSession();
    set({ pendingPhoneAuth: null, error: null });
  },

  setVerifiedBackendProfile: (profile) => set({ verifiedBackendProfile: profile }),
}));
