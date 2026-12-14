/** Shape of every successful API response. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

/** Shape of every failed API response. */
export interface ApiError {
  success: false;
  error: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
  };
  path: string;
  timestamp: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type DependencyStatus = 'up' | 'down';

/** GET /api/v1/health */
export interface HealthStatus {
  status: 'ok' | 'degraded';
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  database: {
    status: DependencyStatus;
    latencyMs: number | null;
  };
}

/** The API prefix used by every backend route. */
export const API_PREFIX = 'api/v1';
