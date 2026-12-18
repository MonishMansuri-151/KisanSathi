export type AuthStatus = 'loading' | 'authenticated' | 'guest' | 'unauthenticated';
export type UserRole = 'farmer' | 'seller' | 'admin';
export type SupportedLanguage = 'en' | 'hi' | 'raj';

export interface AuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  displayName: string | null;
  photoURL: string | null;
  providerId: string | null;
}

export interface PendingPhoneAuth {
  countryCode: string;
  localNumber: string;
  fullPhoneNumber: string;
}

export interface DbUserProfile {
  id: string;
  firebase_uid: string;
  phone: string | null;
  email: string | null;
  display_name: string | null;
  role: UserRole;
  language: SupportedLanguage;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface VerifiedBackendUser {
  uid: string;
  email: string | null;
  email_verified: boolean;
  phone_number: string | null;
  name: string | null;
  picture: string | null;
  sign_in_provider: string | null;
  user: DbUserProfile;
}

export interface UserSyncResponse {
  created: boolean;
  user: DbUserProfile;
}

export interface UserProfileUpdatePayload {
  display_name?: string;
  language?: SupportedLanguage;
}
