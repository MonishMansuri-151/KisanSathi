import {
  normalizeStorageError,
  offlineDb,
  type KisanSathiOfflineDB,
} from './database';

export const settingsTable = {
  async get<T>(key: string, db: KisanSathiOfflineDB = offlineDb): Promise<T | null> {
    try {
      const row = await db.settings.get(key);
      return row ? (row.value as T) : null;
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },

  async set<T>(
    key: string,
    value: T,
    db: KisanSathiOfflineDB = offlineDb
  ): Promise<void> {
    try {
      await db.settings.put({
        key,
        value,
        updated_at: new Date().toISOString(),
      });
    } catch (error) {
      throw normalizeStorageError(error);
    }
  },
};
