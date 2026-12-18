import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useOfflineStore } from '../../stores/offlineStore';
import { Alert, Badge, Button, Spinner } from '../ui';

export function OfflineStatusBar() {
  const { t } = useTranslation();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const syncState = useOfflineStore((s) => s.syncState);
  const pendingCount = useOfflineStore((s) => s.pendingCount);
  const lastSyncAt = useOfflineStore((s) => s.lastSyncAt);
  const lastSyncError = useOfflineStore((s) => s.lastSyncError);
  const storageError = useOfflineStore((s) => s.storageError);
  const syncNow = useOfflineStore((s) => s.syncNow);

  const shouldShowExpanded =
    !isOnline ||
    pendingCount > 0 ||
    syncState === 'syncing' ||
    Boolean(lastSyncError) ||
    Boolean(storageError);

  if (!shouldShowExpanded && !lastSyncAt) {
    return null;
  }

  return (
    <div className="border-b border-border-subtle bg-surface-card print:hidden">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-2 text-xs sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isOnline ? 'success' : 'warning'}>
              {isOnline ? t('offline.statusOnline') : t('offline.statusOffline')}
            </Badge>

            {syncState === 'syncing' && (
              <span className="inline-flex items-center gap-1.5 font-medium text-forest-800">
                <Spinner size="sm" />
                {t('offline.statusSyncing')}
              </span>
            )}

            {pendingCount > 0 && (
              <Link
                to="/history"
                className="font-medium text-forest-800 hover:underline"
              >
                {t('offline.pendingCount', { count: pendingCount })}
              </Link>
            )}

            {lastSyncAt && (
              <span className="text-ink-muted">
                {t('offline.lastSynced', {
                  time: new Date(lastSyncAt).toLocaleString(),
                })}
              </span>
            )}
          </div>

          {(pendingCount > 0 || lastSyncError) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!isOnline || syncState === 'syncing'}
              onClick={() => void syncNow({ includeFailed: true })}
            >
              {t('offline.syncNow')}
            </Button>
          )}
        </div>

        {!isOnline && (
          <p className="text-xs text-ink-secondary">
            {t('offline.offlineBannerNote')}
          </p>
        )}

        {lastSyncError && (
          <Alert variant="error" title={t('offline.syncFailedTitle')}>
            {lastSyncError}
          </Alert>
        )}

        {storageError && (
          <Alert variant="error" title={t('offline.storageErrorTitle')}>
            {storageError}
          </Alert>
        )}
      </div>
    </div>
  );
}
