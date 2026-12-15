import {
  CLIENT_HEADER,
  CLIENT_HEADER_VALUE,
  type ApiError,
  type ApiResponse,
  type ApiSuccess,
  type AuthSession,
} from '@inteflow/shared';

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

// ---------------------------------------------------------------------------
// Access token: kept in memory only (never localStorage), so a script injected
// into the page cannot read it from storage. The refresh token lives in an
// httpOnly cookie that JavaScript cannot see at all.
// ---------------------------------------------------------------------------
let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;
let refreshing: Promise<AuthSession | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** The current access token (for the realtime connection). */
export function getAccessToken(): string | null {
  return accessToken;
}

/** Called when the session cannot be renewed (signs the user out in the UI). */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

/**
 * Gets a new access token using the refresh cookie. Parallel callers share
 * one request, because each refresh rotates the cookie.
 */
export function refreshSession(): Promise<AuthSession | null> {
  refreshing ??= (async () => {
    try {
      const session = await rawRequest<AuthSession>('/auth/refresh', {
        method: 'POST',
      });
      accessToken = session.accessToken;
      return session;
    } catch {
      accessToken = null;
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * Calls the InteFlow API and returns the response's `data`.
 * The browser always uses the same origin (/api/v1/...); Next.js forwards
 * the request to the backend. An expired access token is renewed once
 * automatically.
 */
export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const envelope = await apiRequestEnvelope<T>(path, init);
  return envelope.data;
}

/** Like apiRequest, but returns the whole envelope (for pagination meta). */
export async function apiRequestEnvelope<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiSuccess<T>> {
  try {
    return await rawEnvelope<T>(path, init);
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      error.statusCode === 401 &&
      !path.startsWith('/auth/')
    ) {
      const session = await refreshSession();
      if (session) {
        return rawEnvelope<T>(path, init);
      }
      onSessionExpired?.();
    }
    throw error;
  }
}

async function rawRequest<T>(path: string, init: RequestInit): Promise<T> {
  return (await rawEnvelope<T>(path, init)).data;
}

async function rawEnvelope<T>(
  path: string,
  init: RequestInit,
): Promise<ApiSuccess<T>> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        [CLIENT_HEADER]: CLIENT_HEADER_VALUE,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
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

  if (response.status === 204) {
    // No content (e.g. a successful delete).
    return { success: true, data: undefined as T };
  }

  const body = (await response
    .json()
    .catch(() => null)) as ApiResponse<T> | null;

  if (body && body.success) {
    return body;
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

/** A readable message for any error, including validation details. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (Array.isArray(error.details) && error.details.length > 0) {
      return error.details.join('. ');
    }
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
