import type { StoredDiagnosisRow } from '../../db';

export interface ExportableDiagnosisRecord {
  crop_name: string;
  condition_name: string;
  category: string;
  created_at: string;
  confidence_percent: number;
  severity: string;
  sync_status: string;
  language: string;
  growth_stage: string | null;
  district: string | null;
  symptoms_reported: string | null;
  diagnosis_result: StoredDiagnosisRow['diagnosis_result'];
}

export function sanitizeRecordsForExport(
  rows: StoredDiagnosisRow[]
): ExportableDiagnosisRecord[] {
  return rows.map((row) => ({
    crop_name: row.crop_name,
    condition_name: row.condition_name,
    category: row.category,
    created_at: row.created_at,
    confidence_percent: Math.round(row.confidence * 100),
    severity: row.severity,
    sync_status: row.sync_status,
    language: row.language,
    growth_stage: row.growth_stage,
    district: row.district,
    symptoms_reported: row.symptoms_reported,
    diagnosis_result: row.diagnosis_result,
  }));
}

export function exportDiagnosesAsJson(rows: StoredDiagnosisRow[]): string {
  const payload = {
    exported_at: new Date().toISOString(),
    record_count: rows.length,
    records: sanitizeRecordsForExport(rows),
  };
  return JSON.stringify(payload, null, 2);
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportDiagnosesAsCsv(rows: StoredDiagnosisRow[]): string {
  const headers = [
    'Crop',
    'Condition',
    'Category',
    'Date (ISO)',
    'Confidence (%)',
    'Severity',
    'Sync Status',
    'Language',
    'District',
    'Visible Symptoms',
    'Disclaimer',
  ];

  const cleanRows = sanitizeRecordsForExport(rows);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...cleanRows.map((item) =>
      [
        item.crop_name,
        item.condition_name,
        item.category,
        item.created_at,
        String(item.confidence_percent),
        item.severity,
        item.sync_status,
        item.language,
        item.district ?? '',
        item.diagnosis_result.visible_symptoms.join('; '),
        item.diagnosis_result.disclaimer,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return lines.join('\r\n');
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
