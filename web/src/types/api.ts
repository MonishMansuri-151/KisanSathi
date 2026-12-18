export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  status: number;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
}
