import type { AuthSession, PublicUser } from '@inteflow/shared';
import { apiRequest } from './api-client';

export function login(input: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthSession> {
  return apiRequest<AuthSession>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function logout(): Promise<{ signedOut: true }> {
  return apiRequest('/auth/logout', { method: 'POST' });
}

export function getMe(): Promise<PublicUser> {
  return apiRequest<PublicUser>('/auth/me');
}

export function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<AuthSession> {
  return apiRequest<AuthSession>('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
