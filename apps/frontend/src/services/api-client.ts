import type { ApiError, ApiResponse } from '@inteflow/shared';

/** Error thrown for any failed API call, carrying the server's message. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/**
 * Calls the InteFlow API. The browser always uses the same origin
 * (/api/v1/...); Next.js forwards the request to the backend.
 * Returns the response's `data`, or throws ApiRequestError.
 */
export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiRequestError(
      'Cannot reach the InteFlow server. Check your connection.',
      0,
      'NETWORK_ERROR',
    );
  }

  const body = (await response
    .json()
    .catch(() => null)) as ApiResponse<T> | null;

  if (body && body.success) {
    return body.data;
  }

  const error = (body as ApiError | null)?.error;
  throw new ApiRequestError(
    error?.message ??
      (response.status >= 500
        ? 'The InteFlow API is not responding. Is the backend running?'
        : `Request failed (${response.status})`),
    error?.statusCode ?? response.status,
    error?.code ?? 'UNKNOWN',
    error?.details,
  );
}
