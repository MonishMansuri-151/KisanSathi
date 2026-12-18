import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Spinner,
} from '../components/ui';
import {
  buildOwnerScope,
  buildWeatherLocationKey,
  diagnosisTable,
  settingsTable,
  weatherCacheTable,
  type StoredDiagnosisRow,
} from '../db';
import { ApiClientError } from '../services/apiClient';
import { authApiService } from '../services/authApiService';
import { weatherApiService } from '../services/weatherApiService';
import { useAuthStore } from '../stores/authStore';
import { useLanguageStore } from '../stores/languageStore';
import { useOfflineStore } from '../stores/offlineStore';
import type { SupportedLanguage } from '../types/auth';
import type { DistrictInfo, WeatherForecastResponse } from '../types/weather';

type ProfileSyncState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success' }
  | { status: 'error'; message: string; code: string };

function getInitials(label: string): string {
  const cleaned = label.trim();
  if (!cleaned) return 'KS';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function formatDateFriendly(iso: string | null | undefined, locale: string): string {
  if (!iso) return '--';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--';
  return dt.toLocaleDateString(locale === 'en' ? 'en-IN' : 'hi-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const verifiedBackendProfile = useAuthStore((s) => s.verifiedBackendProfile);
  const setVerifiedBackendProfile = useAuthStore((s) => s.setVerifiedBackendProfile);
  const storeLanguage = useLanguageStore((s) => s.language);
  const setStoreLanguage = useLanguageStore((s) => s.setLanguage);
  const pendingCount = useOfflineStore((s) => s.pendingCount);

  const ownerScope = buildOwnerScope(authStatus === 'authenticated' ? user?.uid : null);

  const languageOptions = useMemo(
    () => [
      { value: 'en', label: t('languageSelector.en') },
      { value: 'hi', label: t('languageSelector.hi') },
      { value: 'raj', label: t('languageSelector.raj') },
    ],
    [t]
  );

  const [profileSyncState, setProfileSyncState] = useState<ProfileSyncState>({ status: 'idle' });
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>(storeLanguage);
  const [homeDistrict, setHomeDistrict] = useState('jaipur');
  const [districts, setDistricts] = useState<DistrictInfo[]>([]);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  const [recentScans, setRecentScans] = useState<StoredDiagnosisRow[]>([]);
  const [weatherSnapshot, setWeatherSnapshot] = useState<WeatherForecastResponse | null>(null);

  const districtOptions = useMemo(() => {
    if (districts.length === 0) {
      return [{ value: 'jaipur', label: 'Jaipur (Rajasthan)' }];
    }
    return districts.map((d) => ({
      value: d.code,
      label: `${d.name} (${d.state_name})`,
    }));
  }, [districts]);

  const loadVerifiedProfile = useCallback(
    async (signal?: AbortSignal) => {
      if (authStatus !== 'authenticated') return;
      setProfileSyncState({ status: 'loading' });
      try {
        const profile = await authApiService.getVerifiedProfile(signal);
        if (!signal?.aborted) {
          setVerifiedBackendProfile(profile);
          setDisplayName(profile.user.display_name ?? '');
          setLanguage(profile.user.language);
          setProfileSyncState({ status: 'success' });
        }
      } catch (error) {
        if (signal?.aborted) return;
        setVerifiedBackendProfile(null);
        if (error instanceof ApiClientError) {
          setProfileSyncState({ status: 'error', message: error.message, code: error.code });
        } else {
          setProfileSyncState({
            status: 'error',
            message: t('dashboard.preferencesError'),
            code: 'UNKNOWN_ERROR',
          });
        }
      }
    },
    [authStatus, setVerifiedBackendProfile, t]
  );

  useEffect(() => {
    if (authStatus !== 'authenticated') {
      setProfileSyncState({ status: 'idle' });
      return undefined;
    }
    const controller = new AbortController();
    void loadVerifiedProfile(controller.signal);
    return () => controller.abort();
  }, [authStatus, loadVerifiedProfile]);

  useEffect(() => {
    const controller = new AbortController();
    weatherApiService
      .listDistricts(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setDistricts(list);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    const loadDashboardData = async () => {
      try {
        const [storedDistrict, scans] = await Promise.all([
          settingsTable.get<string>('last_selected_district').catch(() => null),
          diagnosisTable.listForScope(ownerScope).catch(() => []),
        ]);
        if (!active) return;

        const targetDistrict = storedDistrict || 'jaipur';
        setHomeDistrict(targetDistrict);
        setRecentScans(scans);

        const locKey = buildWeatherLocationKey({ district: targetDistrict });
        const cachedWeather = await weatherCacheTable.getCachedForecast(locKey).catch(() => null);
        if (!active) return;
        if (cachedWeather?.data) {
          setWeatherSnapshot(cachedWeather.data);
        }
      } catch {
        // Non-fatal if offline storage is unavailable.
      }
    };
    void loadDashboardData();
    return () => {
      active = false;
    };
  }, [ownerScope, pendingCount]);

  useEffect(() => {
    setLanguage(storeLanguage);
  }, [storeLanguage]);

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileFeedback(null);

    try {
      await settingsTable.set('last_selected_district', homeDistrict);

      if (authStatus === 'authenticated' && verifiedBackendProfile) {
        const updated = await authApiService.updateMyProfile({
          display_name: displayName.trim() || undefined,
          language,
        });
        setVerifiedBackendProfile({
          ...verifiedBackendProfile,
          user: updated,
        });
      }

      setStoreLanguage(language);
      const locKey = buildWeatherLocationKey({ district: homeDistrict });
      const cached = await weatherCacheTable.getCachedForecast(locKey).catch(() => null);
      setWeatherSnapshot(cached?.data ?? null);

      setIsEditingProfile(false);
      setProfileFeedback({
        variant: 'success',
        message: t('dashboard.preferencesSaved'),
      });
    } catch (error) {
      const message =
        error instanceof ApiClientError ? error.message : t('dashboard.preferencesError');
      setProfileFeedback({ variant: 'error', message });
    } finally {
      setSavingProfile(false);
    }
  };

  const dbUser = verifiedBackendProfile?.user;
  const resolvedName =
    authStatus === 'authenticated'
      ? dbUser?.display_name || user?.displayName || t('dashboard.nameNotSet')
      : t('dashboard.guestFarmerName');

  const resolvedPhone =
    verifiedBackendProfile?.phone_number || dbUser?.phone || user?.phoneNumber || null;
  const resolvedEmail = verifiedBackendProfile?.email || dbUser?.email || user?.email || null;
  const providerRaw = verifiedBackendProfile?.sign_in_provider ?? user?.providerId ?? 'firebase';
  const providerLabel =
    providerRaw === 'phone'
      ? t('dashboard.providerLabels.phone')
      : providerRaw === 'google.com'
        ? t('dashboard.providerLabels.google.com')
        : t('dashboard.providerLabels.firebase');
  const roleLabel = dbUser?.role
    ? t(`dashboard.roleLabels.${dbUser.role}`, { defaultValue: dbUser.role })
    : t('dashboard.roleLabels.farmer');

  const selectedDistrictLabel =
    districtOptions.find((d) => d.value === homeDistrict)?.label ?? homeDistrict;

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
            {t('dashboard.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {authStatus === 'guest'
              ? t('dashboard.farmerProfileSubtitleGuest')
              : t('dashboard.farmerProfileSubtitleAuth')}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link to="/crop-doctor" className="w-full sm:w-auto">
            <Button variant="primary" fullWidth className="sm:w-auto">
              {t('dashboard.openCropDoctor')}
            </Button>
          </Link>
          <Link to="/weather" className="w-full sm:w-auto">
            <Button variant="secondary" fullWidth className="sm:w-auto">
              {t('dashboard.openWeather')}
            </Button>
          </Link>
          <Link to="/marketplace" className="w-full sm:w-auto">
            <Button variant="secondary" fullWidth className="sm:w-auto">
              {t('dashboard.browseMarketplace')}
            </Button>
          </Link>
        </div>
      </section>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            {authStatus === 'authenticated' && user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={resolvedName}
                className="h-14 w-14 shrink-0 rounded-full border border-border-subtle object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-forest-700/20 bg-forest-50 text-base font-bold text-forest-800"
              >
                {getInitials(resolvedName)}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="truncate">{resolvedName}</CardTitle>
                {authStatus === 'authenticated' ? (
                  <>
                    <Badge variant="success">{roleLabel}</Badge>
                    <Badge variant="neutral">{providerLabel}</Badge>
                  </>
                ) : (
                  <Badge variant="warning">{t('nav.guestMode')}</Badge>
                )}
              </div>
              <CardDescription className="mt-1">
                {t('dashboard.farmerProfileTitle')}
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setProfileFeedback(null);
                setIsEditingProfile((prev) => !prev);
              }}
            >
              {isEditingProfile ? t('dashboard.cancelEdit') : t('dashboard.editProfile')}
            </Button>

            {authStatus === 'guest' && (
              <Link to="/login">
                <Button variant="primary" size="sm">
                  {t('dashboard.createAccountBtn')}
                </Button>
              </Link>
            )}
          </div>
        </CardHeader>

        <div className="mt-4 space-y-4">
          {profileSyncState.status === 'loading' && (
            <div className="rounded-md border border-border-subtle bg-surface-page p-4">
              <Spinner label={t('dashboard.syncingUser')} />
            </div>
          )}

          {profileSyncState.status === 'error' && (
            <Alert
              variant="error"
              title={t('dashboard.syncFailedTitle', { code: profileSyncState.code })}
            >
              {profileSyncState.message}
            </Alert>
          )}

          {profileFeedback && (
            <Alert variant={profileFeedback.variant}>{profileFeedback.message}</Alert>
          )}

          {authStatus === 'guest' && (
            <Alert variant="warning" title={t('dashboard.guestActiveTitle')}>
              {t('dashboard.guestActiveBody')}
            </Alert>
          )}

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border border-border-subtle bg-surface-page p-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('dashboard.mobileLabel')}
              </dt>
              <dd className="mt-1 break-all text-sm font-medium text-ink-primary">
                {resolvedPhone || t('dashboard.notProvided')}
              </dd>
            </div>

            <div className="rounded-md border border-border-subtle bg-surface-page p-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('dashboard.emailLabel')}
              </dt>
              <dd className="mt-1 break-words text-sm font-medium text-ink-primary">
                {resolvedEmail || t('dashboard.notProvided')}
              </dd>
            </div>

            <div className="rounded-md border border-border-subtle bg-surface-page p-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('dashboard.homeDistrictLabel')}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink-primary">
                {selectedDistrictLabel}
              </dd>
            </div>

            <div className="rounded-md border border-border-subtle bg-surface-page p-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {authStatus === 'authenticated'
                  ? t('dashboard.memberSinceLabel')
                  : t('dashboard.preferredLanguageLabel')}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink-primary">
                {authStatus === 'authenticated'
                  ? formatDateFriendly(dbUser?.created_at, i18n.language)
                  : languageOptions.find((l) => l.value === language)?.label ?? language}
              </dd>
            </div>
          </dl>

          {isEditingProfile && (
            <form
              onSubmit={(e) => void handleProfileSave(e)}
              className="space-y-3 rounded-md border border-border-subtle bg-surface-page p-4"
            >
              <h2 className="text-sm font-semibold text-ink-primary">
                {t('dashboard.profilePreferences')}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {authStatus === 'authenticated' && (
                  <Input
                    label={t('dashboard.displayNameLabel')}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t('dashboard.displayNamePlaceholder')}
                    disabled={savingProfile}
                  />
                )}
                <Select
                  label={t('dashboard.preferredLanguageLabel')}
                  options={languageOptions}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                  disabled={savingProfile}
                />
                <Select
                  label={t('dashboard.homeDistrictLabel')}
                  options={districtOptions}
                  value={homeDistrict}
                  onChange={(e) => setHomeDistrict(e.target.value)}
                  disabled={savingProfile}
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={savingProfile}
                disabled={savingProfile}
              >
                {t('dashboard.savePreferences')}
              </Button>
            </form>
          )}
        </div>
      </Card>

      <section aria-labelledby="overview-heading" className="space-y-3">
        <h2 id="overview-heading" className="text-base font-semibold text-ink-primary">
          {t('dashboard.overviewHeading')}
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card padding="sm" className="flex flex-col justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('dashboard.savedScansLabel')}
              </p>
              <p className="mt-1 text-2xl font-bold text-ink-primary">{recentScans.length}</p>
            </div>
            <Link to="/history" className="text-sm font-medium text-forest-700 hover:underline">
              {t('dashboard.viewHistoryLink')} →
            </Link>
          </Card>

          <Card padding="sm" className="flex flex-col justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('dashboard.syncQueueLabel')}
              </p>
              <div className="mt-1.5">
                {pendingCount > 0 ? (
                  <Badge variant="warning">
                    {t('dashboard.pendingCountLabel', { count: pendingCount })}
                  </Badge>
                ) : (
                  <Badge variant="success">{t('dashboard.allSyncedLabel')}</Badge>
                )}
              </div>
            </div>
            <Link to="/history" className="text-sm font-medium text-forest-700 hover:underline">
              {t('dashboard.viewHistoryLink')} →
            </Link>
          </Card>

          <Card padding="sm" className="flex flex-col justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                {t('dashboard.localWeatherLabel')}
              </p>
              {weatherSnapshot ? (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-xl font-bold text-ink-primary">
                    {weatherSnapshot.current.temperature_c !== null
                      ? `${weatherSnapshot.current.temperature_c}°C`
                      : '--'}
                  </span>
                  <Badge variant="neutral">{weatherSnapshot.location_name}</Badge>
                </div>
              ) : (
                <p className="mt-1 text-sm text-ink-secondary">
                  {t('dashboard.weatherSnapshotUnavailable')}
                </p>
              )}
            </div>
            <Link to="/weather" className="text-sm font-medium text-forest-700 hover:underline">
              {t('dashboard.openWeather')} →
            </Link>
          </Card>
        </div>
      </section>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{t('dashboard.recentDiagnosesTitle')}</CardTitle>
            <CardDescription>{selectedDistrictLabel}</CardDescription>
          </div>
          <Link to="/history" className="text-sm font-medium text-forest-700 hover:underline">
            {t('dashboard.viewHistoryLink')} →
          </Link>
        </CardHeader>

        <div className="mt-4">
          {recentScans.length === 0 ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-md border border-border-subtle bg-surface-page p-4 sm:flex-row sm:items-center">
              <p className="text-sm text-ink-secondary">{t('dashboard.recentDiagnosesEmpty')}</p>
              <Link to="/crop-doctor" className="shrink-0">
                <Button variant="primary" size="sm">
                  {t('dashboard.openCropDoctor')}
                </Button>
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-border-subtle rounded-md border border-border-subtle">
              {recentScans.slice(0, 3).map((scan) => {
                const targetId = scan.server_id ?? scan.local_id;
                return (
                  <li
                    key={scan.local_id}
                    className="flex flex-col justify-between gap-2 p-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">
                        {scan.crop_name} · {scan.condition_name}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {formatDateFriendly(scan.created_at, i18n.language)} ·{' '}
                        {t('dashboard.confidenceShort', {
                          pct: Math.round(scan.confidence * 100),
                        })}
                      </p>
                    </div>
                    <Link to={`/diagnosis/${encodeURIComponent(targetId)}`}>
                      <Button variant="outline" size="sm">
                        {t('history.openReport')}
                      </Button>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
