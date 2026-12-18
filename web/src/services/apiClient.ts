import { env } from '../config/env';
import type { ApiErrorResponse } from '../types/api';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 0, code = 'NETWORK_ERROR') {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  headers?: Record<string, string>;
  body?: unknown;
}

function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${env.apiBasePath}${normalizedPath}`;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  try {
    const data = (await response.json()) as Partial<ApiErrorResponse>;
    if (data.error?.message) {
      return new ApiClientError(
        data.error.message,
        data.error.status ?? response.status,
        data.error.code ?? `HTTP_${response.status}`
      );
    }
  } catch {
    // Non-JSON error body; fall back to HTTP status message below.
  }

  return new ApiClientError(
    `Request failed with status ${response.status}.`,
    response.status,
    `HTTP_${response.status}`
  );
}

async function executeFetch<T>(
  url: string,
  init: RequestInit,
  options: Pick<RequestOptions, 'signal' | 'timeoutMs'>
): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 8000;
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw await parseErrorResponse(response);
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiClientError(
        'Request timed out or was cancelled.',
        0,
        'REQUEST_ABORTED'
      );
    }
    throw new ApiClientError(
      'Unable to reach the backend API. Ensure the FastAPI server is running.',
      0,
      'NETWORK_ERROR'
    );
  } finally {
    window.clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const hasBody = options.body !== undefined;
  return executeFetch<T>(
    buildApiUrl(path),
    {
      method,
      headers: {
        Accept: 'application/json',
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
      body: hasBody ? JSON.stringify(options.body) : undefined,
    },
    options
  );
}

/**
 * Centralized HTTP client for backend API calls using relative /api paths.
 */
export const apiClient = {
  get<T>(path: string, options: Omit<RequestOptions, 'body'> = {}): Promise<T> {
    return request<T>('GET', path, options);
  },

  post<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return request<T>('POST', path, options);
  },

  patch<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return request<T>('PATCH', path, options);
  },

  delete<T>(path: string, options: Omit<RequestOptions, 'body'> = {}): Promise<T> {
    return request<T>('DELETE', path, options);
  },

  postFormData<T>(
    path: string,
    formData: FormData,
    options: Omit<RequestOptions, 'body'> = {}
  ): Promise<T> {
    return executeFetch<T>(
      buildApiUrl(path),
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          ...options.headers,
        },
        body: formData,
      },
      { timeoutMs: options.timeoutMs ?? 45000, signal: options.signal }
    );
  },
};
