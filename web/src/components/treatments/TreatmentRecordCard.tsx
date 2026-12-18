import { useTranslation } from 'react-i18next';
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui';
import type { TreatmentRecommendationItem } from '../../types/treatment';

export interface TreatmentRecordCardProps {
  title: string;
  subtitle: string;
  emptyText: string;
  records: TreatmentRecommendationItem[];
}

export function TreatmentRecordCard({
  title,
  subtitle,
  emptyText,
  records,
}: TreatmentRecordCardProps) {
  const { t } = useTranslation();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{subtitle}</CardDescription>
      </CardHeader>

      <div className="mt-4 space-y-4">
        {records.length === 0 ? (
          <p className="text-sm text-ink-muted">{emptyText}</p>
        ) : (
          records.map((rec) => (
            <article
              key={rec.id}
              className="space-y-3 rounded-md border border-border-subtle bg-surface-page p-4"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <h3 className="text-base font-semibold text-ink-primary">
                  {rec.title}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {rec.verification_status === 'verified' && !rec.is_demo ? (
                    <Badge variant="success">
                      {t('diagnosisResult.treatments.statusBadgeVerified')}
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      {t('diagnosisResult.treatments.statusBadgePending')}
                    </Badge>
                  )}
                  {rec.is_demo && (
                    <Badge variant="neutral">
                      {t('diagnosisResult.treatments.statusBadgeDemo')}
                    </Badge>
                  )}
                  {rec.is_provisional_translation && (
                    <Badge variant="warning">
                      {t('diagnosisResult.treatments.statusBadgeProvisional')}
                    </Badge>
                  )}
                </div>
              </div>

              <p className="text-sm text-ink-secondary">{rec.description}</p>

              {rec.instructions.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {t('diagnosisResult.treatments.instructionsLabel')}
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-primary">
                    {rec.instructions.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              )}

              {rec.precautions.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                    {t('diagnosisResult.treatments.precautionsLabel')}
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
                    {rec.precautions.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-col gap-1 border-t border-border-subtle pt-2.5 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {t('diagnosisResult.treatments.sourceLabel')}:{' '}
                  {rec.source_url ? (
                    <a
                      href={rec.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-forest-700 hover:underline"
                    >
                      {rec.source_name}
                    </a>
                  ) : (
                    <span className="font-medium text-ink-secondary">
                      {rec.source_name}
                    </span>
                  )}
                </span>

                {rec.applicable_growth_stages.length > 0 && (
                  <span>
                    {t('diagnosisResult.treatments.stagesLabel')}:{' '}
                    {rec.applicable_growth_stages.join(', ')}
                  </span>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </Card>
  );
}
