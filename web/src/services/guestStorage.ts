/**
 * Guest-only browser storage.
 * Kept strictly separated from authenticated user state and never synced to the cloud.
 */
const GUEST_SESSION_KEY = 'kisansathi:guest:session_active';
const GUEST_DATA_KEY = 'kisansathi:guest:local_workspace';

export interface GuestLocalWorkspace {
  createdAt: string;
  note: string;
}

export const guestStorage = {
  isGuestSessionActive(): boolean {
    try {
      return window.localStorage.getItem(GUEST_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  },

  activateGuestSession(): void {
    try {
      window.localStorage.setItem(GUEST_SESSION_KEY, 'true');
      if (!window.localStorage.getItem(GUEST_DATA_KEY)) {
        const initial: GuestLocalWorkspace = {
          createdAt: new Date().toISOString(),
          note: 'Local guest workspace on this device (not synced to cloud).',
        };
        window.localStorage.setItem(GUEST_DATA_KEY, JSON.stringify(initial));
      }
    } catch {
      // Ignore storage quota errors cleanly.
    }
  },

  deactivateGuestSession(): void {
    try {
      // Intentionally preserve GUEST_DATA_KEY so local guest data is not deleted on logout.
      window.localStorage.removeItem(GUEST_SESSION_KEY);
    } catch {
      // Ignore storage errors cleanly.
    }
  },

  getGuestWorkspace(): GuestLocalWorkspace | null {
    try {
      const raw = window.localStorage.getItem(GUEST_DATA_KEY);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as GuestLocalWorkspace;
    } catch {
      return null;
    }
  },
};
