import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Spinner,
  type BadgeVariant,
} from '../components/ui';
import {
  buildOwnerScope,
  diagnosisTable,
  OfflineStorageError,
  pendingDiagnosisTable,
  productCacheTable,
  treatmentCacheTable,
  weatherCacheTable,
  type PendingDiagnosisRow,
  type PendingQueueStatus,
  type StoredDiagnosisRow,
} from '../db';
import { ApiClientError } from '../services/apiClient';
import { diagnosisApiService } from '../services/diagnosisApiService';
import {
  exportDiagnosesAsCsv,
  exportDiagnosesAsJson,
  processPendingQueueItem,
  triggerFileDownload,
} from '../services/sync';
import { useAuthStore } from '../stores/authStore';
import { useOfflineStore } from '../stores/offlineStore';

function queueStatusBadge(status: PendingQueueStatus): BadgeVariant {
  if (status === 'completed') return 'success';
  if (status === 'processing' || status === 'pending') return 'warning';
  return 'danger';
}

export function HistoryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const authStatus = useAuthStore((s) => s.status);
  const authUser = useAuthStore((s) => s.user);
  const ownerScope = useMemo(
    () => buildOwnerScope(authStatus === 'authenticated' ? authUser?.uid : null),
    [authStatus, authUser?.uid]
  );

  const isOnline = useOfflineStore((s) => s.isOnline);
  const syncState = useOfflineStore((s) => s.syncState);
  const syncNow = useOfflineStore((s) => s.syncNow);
  const refreshPendingCount = useOfflineStore((s) => s.refreshPendingCount);

  const [historyItems, setHistoryItems] = useState<StoredDiagnosisRow[]>([]);
  const [queueItems, setQueueItems] = useState<PendingDiagnosisRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'error' | 'warning' | 'info';
    message: string;
  } | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [cropFilter, setCropFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmClearCaches, setConfirmClearCaches] = useState(false);

  const loadLocalRecords = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, pending] = await Promise.all([
        diagnosisTable.listForScope(ownerScope, {
          search: searchInput,
          crop: cropFilter,
          dateFrom,
          dateTo,
        }),
        pendingDiagnosisTable.listForScope(ownerScope),
      ]);
      setHistoryItems(rows);
      setQueueItems(pending);
      await refreshPendingCount(ownerScope);
    } catch (error) {
      const message =
        error instanceof OfflineStorageError
          ? error.message
          : t('history.errors.loadFailed');
      setFeedback({ variant: 'error', message });
    } finally {
      setLoading(false);
    }
  }, [cropFilter, dateFrom, dateTo, ownerScope, refreshPendingCount, searchInput, t]);

  useEffect(() => {
    void loadLocalRecords();
  }, [loadLocalRecords]);

  useEffect(() => {
    if (syncState === 'success' || syncState === 'error') {
      void loadLocalRecords();
    }
  }, [syncState, loadLocalRecords]);

  const handleSyncAll = async () => {
    setFeedback(null);
    const result = await syncNow({ scope: ownerScope, includeFailed: true });
    await loadLocalRecords();
    if (result.errorMessage) {
      setFeedback({ variant: 'error', message: result.errorMessage });
    } else {
      setFeedback({
        variant: 'success',
        message: t('history.syncCompletedMsg', {
          queued: result.queuedSucceeded,
          history: result.historyRefreshedCount,
        }),
      });
    }
  };

  const handleDeleteHistoryItem = async (row: StoredDiagnosisRow) => {
    setDeletingId(row.local_id);
    setFeedback(null);
    try {
      if (row.sync_status === 'synced' && row.server_id) {
        if (!isOnline) {
          setFeedback({
            variant: 'warning',
            message: t('history.errors.deleteRequiresOnline'),
          });
          setConfirmDeleteId(null);
          return;
        }
        await diagnosisApiService.deleteDiagnosis(row.server_id);
      }

      await diagnosisTable.deleteByIdForScope(ownerScope, row.local_id);
      setConfirmDeleteId(null);
      await loadLocalRecords();
      setFeedback({
        variant: 'success',
        message:
          row.sync_status === 'synced' && row.server_id
            ? t('history.deletedServerAndLocal')
            : t('history.deletedLocalOnly'),
      });
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : t('history.errors.deleteFailed');
      setFeedback({ variant: 'error', message });
    } finally {
      setDeletingId(null);
    }
  };

  const handleRetryQueueItem = async (item: PendingDiagnosisRow) => {
    if (!isOnline) {
      setFeedback({ variant: 'warning', message: t('offline.offlineQueueSubmitWait') });
      return;
    }
    setFeedback(null);
    const outcome = await processPendingQueueItem(item);
    await loadLocalRecords();
    if (outcome === 'succeeded') {
      setFeedback({ variant: 'success', message: t('history.queueItemSucceeded') });
    } else {
      setFeedback({ variant: 'error', message: t('history.queueItemFailed') });
    }
  };

  const handleRemoveQueueItem = async (queueId: string) => {
    setFeedback(null);
    await pendingDiagnosisTable.removeForScope(ownerScope, queueId);
    await loadLocalRecords();
    setFeedback({ variant: 'info', message: t('history.queueItemRemoved') });
  };

  const handleExportJson = () => {
    const content = exportDiagnosesAsJson(historyItems);
    triggerFileDownload(
      `kisansathi-history-${new Date().toISOString().slice(0, 10)}.json`,
      content,
      'application/json'
    );
  };

  const handleExportCsv = () => {
    const content = exportDiagnosesAsCsv(historyItems);
    triggerFileDownload(
      `kisansathi-history-${new Date().toISOString().slice(0, 10)}.csv`,
      content,
      'text/csv;charset=utf-8'
    );
  };

  const handleClearCaches = async () => {
    await Promise.all([
      productCacheTable.clearAll(),
      treatmentCacheTable.clearAll(),
      weatherCacheTable.clearAll(),
    ]);
    setConfirmClearCaches(false);
    setFeedback({ variant: 'success', message: t('history.cachesCleared') });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            {t('history.pageTitle')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('history.pageSubtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            disabled={!isOnline || syncState === 'syncing'}
            isLoading={syncState === 'syncing'}
            onClick={() => void handleSyncAll()}
          >
            {t('offline.syncNow')}
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate('/crop-doctor')}>
            {t('diagnosisResult.actions.newDiagnosis')}
          </Button>
        </div>
      </div>

      {authStatus === 'guest' ? (
        <Alert variant="warning" title={t('history.guestStorageTitle')}>
          {t('history.guestStorageBody')}
        </Alert>
      ) : (
        <Alert variant="info" title={t('history.authStorageTitle')}>
          {t('history.authStorageBody')}
        </Alert>
      )}

      {feedback && (
        <Alert variant={feedback.variant}>{feedback.message}</Alert>
      )}

      {/* Pending Diagnosis Queue */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{t('history.queueTitle')}</CardTitle>
            <CardDescription>{t('history.queueSubtitle')}</CardDescription>
          </div>
          <Badge variant={queueItems.length > 0 ? 'warning' : 'neutral'}>
            {queueItems.length}
          </Badge>
        </CardHeader>

        <div className="mt-4 space-y-3">
          {queueItems.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('history.queueEmpty')}</p>
          ) : (
            queueItems.map((item) => (
              <div
                key={item.queue_id}
                className="flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-page p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink-primary">
                      {item.request_metadata.cropName}
                    </span>
                    <Badge variant={queueStatusBadge(item.queue_status)}>
                      {t(`history.queueStatuses.${item.queue_status}`)}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {new Date(item.created_at).toLocaleString()} &middot;{' '}
                    {t('history.queueImagesCount', {
                      count: item.compressed_images.length,
                    })}{' '}
                    &middot; {t('history.retryCountLabel', { count: item.retry_count })}
                  </p>
                  {item.last_error && (
                    <p className="text-xs text-red-700">{item.last_error}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {(item.queue_status === 'pending' ||
                    item.queue_status === 'failed' ||
                    item.queue_status === 'requires_attention') && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={!isOnline}
                      onClick={() => void handleRetryQueueItem(item)}
                    >
                      {t('common.retry')}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleRemoveQueueItem(item.queue_id)}
                  >
                    {t('common.remove')}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Search & Filters + Export */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{t('history.recordsTitle')}</CardTitle>
            <CardDescription>{t('history.recordsSubtitle')}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={historyItems.length === 0}
              onClick={handleExportJson}
            >
              {t('history.exportJson')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={historyItems.length === 0}
              onClick={handleExportCsv}
            >
              {t('history.exportCsv')}
            </Button>
          </div>
        </CardHeader>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={t('history.searchLabel')}
            placeholder={t('history.searchPlaceholder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <Input
            label={t('history.cropFilterLabel')}
            placeholder={t('history.cropFilterPlaceholder')}
            value={cropFilter}
            onChange={(e) => setCropFilter(e.target.value)}
          />
          <Input
            label={t('history.dateFromLabel')}
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <Input
            label={t('history.dateToLabel')}
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="flex justify-center py-6">
              <Spinner label={t('common.loading')} />
            </div>
          ) : historyItems.length === 0 ? (
            <EmptyState
              title={t('history.emptyTitle')}
              description={t('history.emptyDescription')}
              action={
                <Button variant="primary" onClick={() => navigate('/crop-doctor')}>
                  {t('diagnosisResult.actions.newDiagnosis')}
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {historyItems.map((row) => {
                const targetRouteId = row.server_id ?? row.local_id;
                const confidencePct = Math.round(row.confidence * 100);
                const isConfirming = confirmDeleteId === row.local_id;
                const isDeleting = deletingId === row.local_id;

                return (
                  <div
                    key={row.local_id}
                    className="rounded-md border border-border-subtle bg-surface-page p-4 space-y-3"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-ink-primary">
                            {row.condition_name}
                          </h3>
                          <Badge variant={row.sync_status === 'synced' ? 'success' : 'warning'}>
                            {row.sync_status === 'synced'
                              ? t('history.syncBadgeSynced')
                              : t('history.syncBadgeLocal')}
                          </Badge>
                        </div>
                        <p className="text-sm text-ink-secondary">
                          {row.crop_name} &middot; {confidencePct}%{' '}
                          {t('history.confidenceShort')} &middot;{' '}
                          {new Date(row.created_at).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() =>
                            navigate(`/diagnosis/${encodeURIComponent(targetRouteId)}`)
                          }
                        >
                          {t('history.openReport')}
                        </Button>

                        {!isConfirming ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmDeleteId(row.local_id)}
                          >
                            {t('history.deleteButton')}
                          </Button>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              isLoading={isDeleting}
                              disabled={isDeleting}
                              onClick={() => void handleDeleteHistoryItem(row)}
                            >
                              {t('history.confirmDelete')}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              {t('common.cancel')}
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {/* Local Offline Cache Controls */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{t('history.cacheControlTitle')}</CardTitle>
            <CardDescription>{t('history.cacheControlSubtitle')}</CardDescription>
          </div>

          {!confirmClearCaches ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmClearCaches(true)}
            >
              {t('history.clearCachesButton')}
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleClearCaches()}
              >
                {t('history.confirmClearCaches')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmClearCaches(false)}
              >
                {t('common.cancel')}
              </Button>
            </div>
          )}
        </CardHeader>
      </Card>
    </div>
  );
}
