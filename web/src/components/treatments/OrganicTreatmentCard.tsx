import { useTranslation } from 'react-i18next';
import { TreatmentRecordCard } from './TreatmentRecordCard';
import type { TreatmentRecommendationItem } from '../../types/treatment';

export function OrganicTreatmentCard({
  records,
}: {
  records: TreatmentRecommendationItem[];
}) {
  const { t } = useTranslation();
  return (
    <TreatmentRecordCard
      title={t('diagnosisResult.treatments.organicTitle')}
      subtitle={t('diagnosisResult.treatments.organicSubtitle')}
      emptyText={t('diagnosisResult.treatments.organicEmpty')}
      records={records}
    />
  );
}
