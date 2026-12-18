import { useTranslation } from 'react-i18next';
import { TreatmentRecordCard } from './TreatmentRecordCard';
import type { TreatmentRecommendationItem } from '../../types/treatment';

export function BiologicalTreatmentCard({
  records,
}: {
  records: TreatmentRecommendationItem[];
}) {
  const { t } = useTranslation();
  return (
    <TreatmentRecordCard
      title={t('diagnosisResult.treatments.biologicalTitle')}
      subtitle={t('diagnosisResult.treatments.biologicalSubtitle')}
      emptyText={t('diagnosisResult.treatments.biologicalEmpty')}
      records={records}
    />
  );
}
