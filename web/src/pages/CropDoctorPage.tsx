import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Spinner,
} from '../components/ui';
import { VoiceInput } from '../components/voice';
import { ApiClientError } from '../services/apiClient';
import { diagnosisApiService } from '../services/diagnosisApiService';
import {
  compressCropImage,
  isSupportedImageFile,
  MAX_DIAGNOSIS_IMAGES,
} from '../services/imageCompression';
import {
  buildOwnerScope,
  diagnosisTable,
  OfflineStorageError,
  pendingDiagnosisTable,
} from '../db';
import { useAuthStore } from '../stores/authStore';
import { useDiagnosisStore } from '../stores/diagnosisStore';
import { useLanguageStore } from '../stores/languageStore';
import { useOfflineStore } from '../stores/offlineStore';
import type { SupportedLanguage } from '../types/auth';

interface SelectedImageItem {
  id: string;
  file: File;
  previewUrl: string;
}

export function CropDoctorPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const authStatus = useAuthStore((s) => s.status);
  const authUser = useAuthStore((s) => s.user);
  const ownerScope = buildOwnerScope(authStatus === 'authenticated' ? authUser?.uid : null);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const refreshPendingCount = useOfflineStore((s) => s.refreshPendingCount);
  const storeLanguage = useLanguageStore((s) => s.language);
  const setStoreLanguage = useLanguageStore((s) => s.setLanguage);
  const setLatestDiagnosis = useDiagnosisStore((s) => s.setLatestDiagnosis);

  const cropPresets = useMemo(
    () => [
      { value: '', label: t('cropDoctor.cropPresets.select') },
      { value: 'Wheat', label: t('cropDoctor.cropPresets.wheat') },
      { value: 'Mustard', label: t('cropDoctor.cropPresets.mustard') },
      { value: 'Pearl Millet (Bajra)', label: t('cropDoctor.cropPresets.bajra') },
      { value: 'Tomato', label: t('cropDoctor.cropPresets.tomato') },
      { value: 'Cotton', label: t('cropDoctor.cropPresets.cotton') },
      { value: 'Gram (Chana)', label: t('cropDoctor.cropPresets.chana') },
      { value: 'Cumin (Jeera)', label: t('cropDoctor.cropPresets.jeera') },
      { value: 'Onion', label: t('cropDoctor.cropPresets.onion') },
      { value: '__other__', label: t('cropDoctor.cropPresets.other') },
    ],
    [t]
  );

  const growthStages = useMemo(
    () => [
      { value: '', label: t('cropDoctor.growthStages.optional') },
      { value: 'Seedling', label: t('cropDoctor.growthStages.seedling') },
      { value: 'Vegetative', label: t('cropDoctor.growthStages.vegetative') },
      { value: 'Flowering', label: t('cropDoctor.growthStages.flowering') },
      { value: 'Fruiting / Podding', label: t('cropDoctor.growthStages.fruiting') },
      { value: 'Maturity', label: t('cropDoctor.growthStages.maturity') },
    ],
    [t]
  );

  const languageOptions = useMemo(
    () => [
      { value: 'en', label: t('languageSelector.en') },
      { value: 'hi', label: t('languageSelector.hi') },
      { value: 'raj', label: t('languageSelector.raj') },
    ],
    [t]
  );

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const selectedRef = useRef<SelectedImageItem[]>([]);

  const [selectedImages, setSelectedImages] = useState<SelectedImageItem[]>([]);
  const [cropPreset, setCropPreset] = useState('');
  const [customCrop, setCustomCrop] = useState('');
  const [growthStage, setGrowthStage] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>(storeLanguage);
  const [district, setDistrict] = useState('');
  const [symptoms, setSymptoms] = useState('');

  useEffect(() => {
    setLanguage(storeLanguage);
  }, [storeLanguage]);

  const [formError, setFormError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isQueueing, setIsQueueing] = useState(false);
  const [queueSuccessMsg, setQueueSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    selectedRef.current = selectedImages;
  }, [selectedImages]);

  useEffect(() => {
    return () => {
      for (const item of selectedRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    setFormError(null);
    setApiError(null);

    const incoming = Array.from(fileList);
    const validFiles: File[] = [];

    for (const file of incoming) {
      if (!isSupportedImageFile(file)) {
        setFormError(t('cropDoctor.invalidImageFormat'));
        return;
      }
      validFiles.push(file);
    }

    if (selectedImages.length + validFiles.length > MAX_DIAGNOSIS_IMAGES) {
      setFormError(
        t('cropDoctor.tooManyImages', { max: MAX_DIAGNOSIS_IMAGES })
      );
      return;
    }

    const newItems: SelectedImageItem[] = validFiles.map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setSelectedImages((prev) => [...prev, ...newItems]);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(e.target.files);
    e.target.value = '';
  };

  const handleRemoveImage = (id: string) => {
    setSelectedImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
    setFormError(null);
  };

  const resolvedCropName =
    cropPreset === '__other__' ? customCrop.trim() : cropPreset.trim();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setApiError(null);

    if (selectedImages.length === 0) {
      setFormError(t('cropDoctor.imageRequired'));
      return;
    }

    if (!resolvedCropName) {
      setFormError(t('cropDoctor.cropRequired'));
      return;
    }

    setQueueSuccessMsg(null);
    if (!isOnline) {
      setApiError(t('offline.liveDiagnosisRequiresInternet'));
      return;
    }

    setIsAnalyzing(true);
    try {
      const response = await diagnosisApiService.submitDiagnosis({
        images: selectedImages.map((item) => item.file),
        cropName: resolvedCropName,
        growthStage,
        language,
        symptoms,
        district,
      });
      setLatestDiagnosis(response);
      let storedLocalId: string | undefined;
      try {
        const stored = await diagnosisTable.saveDiagnosis(response, ownerScope);
        storedLocalId = stored.local_id;
      } catch {
        // Non-fatal if IndexedDB quota is reached; live view still works.
      }
      navigate(`/diagnosis/${response.diagnosis_id ?? storedLocalId ?? 'guest'}`);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setApiError(error.message);
      } else {
        setApiError(t('common.unexpectedError'));
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleQueueOffline = async () => {
    setFormError(null);
    setApiError(null);
    setQueueSuccessMsg(null);

    if (selectedImages.length === 0) {
      setFormError(t('cropDoctor.imageRequired'));
      return;
    }
    if (!resolvedCropName) {
      setFormError(t('cropDoctor.cropRequired'));
      return;
    }

    setIsQueueing(true);
    try {
      const compressed = await Promise.all(
        selectedImages.map((item) => compressCropImage(item.file))
      );
      await pendingDiagnosisTable.enqueue({
        ownerScope,
        cropName: resolvedCropName,
        growthStage,
        language,
        symptoms,
        district,
        compressedImages: compressed.map((file) => ({
          name: file.name,
          type: file.type || 'image/jpeg',
          blob: file,
        })),
      });
      await refreshPendingCount(ownerScope);
      setQueueSuccessMsg(t('offline.queuedSuccess'));
    } catch (error) {
      const message =
        error instanceof OfflineStorageError
          ? error.message
          : t('offline.queueFailed');
      setFormError(message);
    } finally {
      setIsQueueing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink-primary sm:text-2xl">
          {t('cropDoctor.title')}
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          {t('cropDoctor.subtitle')}
        </p>
      </div>

      {authStatus === 'guest' && (
        <Alert variant="info" title={t('cropDoctor.guestAlertTitle')}>
          {t('cropDoctor.guestAlertBody')}
        </Alert>
      )}

      {!isOnline && (
        <Alert variant="warning" title={t('offline.diagnosisOfflineTitle')}>
          {t('offline.liveDiagnosisRequiresInternet')}
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('cropDoctor.cardTitle')}</CardTitle>
          <CardDescription>
            {t('cropDoctor.cardDesc', { max: MAX_DIAGNOSIS_IMAGES })}
          </CardDescription>
        </CardHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-5" noValidate>
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                aria-label="Choose crop images from gallery"
                className="hidden"
                onChange={handleFileChange}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                aria-label="Capture crop photo with camera"
                className="hidden"
                onChange={handleFileChange}
              />

              <Button
                type="button"
                variant="outline"
                disabled={isAnalyzing || selectedImages.length >= MAX_DIAGNOSIS_IMAGES}
                onClick={() => galleryInputRef.current?.click()}
                className="w-full sm:w-auto"
              >
                {t('cropDoctor.galleryButton', {
                  count: selectedImages.length,
                  max: MAX_DIAGNOSIS_IMAGES,
                })}
              </Button>

              <Button
                type="button"
                variant="secondary"
                disabled={isAnalyzing || selectedImages.length >= MAX_DIAGNOSIS_IMAGES}
                onClick={() => cameraInputRef.current?.click()}
                className="w-full sm:w-auto"
              >
                {t('cropDoctor.cameraButton')}
              </Button>
            </div>

            {selectedImages.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {selectedImages.map((item, idx) => (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-md border border-border-subtle bg-surface-page"
                  >
                    <img
                      src={item.previewUrl}
                      alt={t('cropDoctor.photoAlt', { index: idx + 1 })}
                      className="h-40 w-full object-cover"
                    />
                    <div className="flex items-center justify-between gap-2 p-2">
                      <span className="truncate text-xs text-ink-secondary">
                        {t('cropDoctor.photoLabel', { index: idx + 1 })}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isAnalyzing}
                        onClick={() => handleRemoveImage(item.id)}
                        aria-label={`Remove photo ${idx + 1}`}
                      >
                        {t('common.remove')}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label={t('cropDoctor.cropNameLabel')}
              options={cropPresets}
              value={cropPreset}
              onChange={(e) => {
                setCropPreset(e.target.value);
                if (formError) setFormError(null);
              }}
              disabled={isAnalyzing}
            />

            {cropPreset === '__other__' && (
              <Input
                label={t('cropDoctor.customCropLabel')}
                placeholder={t('cropDoctor.customCropPlaceholder')}
                value={customCrop}
                onChange={(e) => {
                  setCustomCrop(e.target.value);
                  if (formError) setFormError(null);
                }}
                disabled={isAnalyzing}
              />
            )}

            <Select
              label={t('cropDoctor.growthStageLabel')}
              options={growthStages}
              value={growthStage}
              onChange={(e) => setGrowthStage(e.target.value)}
              disabled={isAnalyzing}
            />

            <Select
              label={t('cropDoctor.responseLanguageLabel')}
              options={languageOptions}
              value={language}
              onChange={(e) => {
                const next = e.target.value as SupportedLanguage;
                setLanguage(next);
                setStoreLanguage(next);
              }}
              disabled={isAnalyzing}
            />

            <Input
              label={t('cropDoctor.districtLabel')}
              placeholder={t('cropDoctor.districtPlaceholder')}
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              disabled={isAnalyzing}
            />
          </div>

          <div className="space-y-3">
            <VoiceInput
              value={symptoms}
              onChange={setSymptoms}
              language={language}
              disabled={isAnalyzing}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="symptoms-input"
                className="block text-sm font-medium text-ink-primary"
              >
                {t('cropDoctor.symptomsLabel')}
              </label>
              <textarea
                id="symptoms-input"
                rows={3}
                placeholder={t('cropDoctor.symptomsPlaceholder')}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                disabled={isAnalyzing}
                className="block w-full rounded-md border border-border-strong bg-surface-card px-3 py-2 text-base text-ink-primary placeholder:text-ink-muted focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-700/25 disabled:bg-surface-muted sm:text-sm"
              />
            </div>
          </div>

          {formError && (
            <Alert variant="error" title={t('cropDoctor.checkInputTitle')}>
              {formError}
            </Alert>
          )}

          {apiError && (
            <Alert variant="error" title={t('cropDoctor.diagnosisFailedTitle')}>
              {apiError}
            </Alert>
          )}

          {queueSuccessMsg && (
            <Alert variant="success" title={t('offline.queuedTitle')}>
              <div className="space-y-2">
                <p>{queueSuccessMsg}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigate('/history')}
                >
                  {t('offline.viewQueueInHistory')}
                </Button>
              </div>
            </Alert>
          )}

          {isAnalyzing && (
            <div className="rounded-md border border-border-subtle bg-surface-page p-4">
              <Spinner label={t('cropDoctor.analyzingStatus')} />
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={isAnalyzing}
              disabled={isAnalyzing || isQueueing || !isOnline}
              className="sm:w-auto"
            >
              {isAnalyzing
                ? t('cropDoctor.submittingButton')
                : t('cropDoctor.submitButton')}
            </Button>

            {(!isOnline || Boolean(apiError)) && (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                fullWidth
                isLoading={isQueueing}
                disabled={isAnalyzing || isQueueing}
                onClick={() => void handleQueueOffline()}
                className="sm:w-auto"
              >
                {t('offline.queueForLaterButton')}
              </Button>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
