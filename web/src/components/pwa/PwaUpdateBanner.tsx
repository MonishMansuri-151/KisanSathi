import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '../ui';

export function PwaUpdateBanner() {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(false);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      className="border-b border-forest-700/25 bg-forest-50 print:hidden"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-2.5 text-sm text-forest-900 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>{t('offline.updateAvailable')}</span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void updateServiceWorker(true)}
          >
            {t('offline.reloadUpdate')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDismissed(true)}
          >
            {t('offline.dismissUpdate')}
          </Button>
        </div>
      </div>
    </div>
  );
}
