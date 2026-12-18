import { useTranslation } from 'react-i18next';
import { TreatmentRecordCard } from './TreatmentRecordCard';
import type { TreatmentRecommendationItem } from '../../types/treatment';

export function CulturalPracticeCard({
  records,
}: {
  records: TreatmentRecommendationItem[];
}) {
  const { t } = useTranslation();
  return (
    <TreatmentRecordCard
      title={t('diagnosisResult.treatments.culturalTitle')}
      subtitle={t('diagnosisResult.treatments.culturalSubtitle')}
      emptyText={t('diagnosisResult.treatments.culturalEmpty')}
      records={records}
    />
  );
}
