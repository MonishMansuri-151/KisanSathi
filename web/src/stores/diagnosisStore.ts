import { create } from 'zustand';
import type { DiagnosisCreateResponse } from '../types/diagnosis';

interface DiagnosisState {
  latestDiagnosis: DiagnosisCreateResponse | null;
  setLatestDiagnosis: (diagnosis: DiagnosisCreateResponse) => void;
  clearLatestDiagnosis: () => void;
}

export const useDiagnosisStore = create<DiagnosisState>((set) => ({
  latestDiagnosis: null,
  setLatestDiagnosis: (diagnosis) => set({ latestDiagnosis: diagnosis }),
  clearLatestDiagnosis: () => set({ latestDiagnosis: null }),
}));
