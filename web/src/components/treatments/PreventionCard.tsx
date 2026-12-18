import { useTranslation } from 'react-i18next';
import { TreatmentRecordCard } from './TreatmentRecordCard';
import type { TreatmentRecommendationItem } from '../../types/treatment';

export function PreventionCard({
  records,
}: {
  records: TreatmentRecommendationItem[];
}) {
  const { t } = useTranslation();
  return (
    <TreatmentRecordCard
      title={t('diagnosisResult.treatments.preventionTitle')}
      subtitle={t('diagnosisResult.treatments.preventionSubtitle')}
      emptyText={t('diagnosisResult.treatments.preventionEmpty')}
      records={records}
    />
  );
}
