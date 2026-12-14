import type {
  AccountUsage,
  ApiSuccess,
  PublicUser,
  UserWithTemporaryPassword,
} from '@inteflow/shared';
import { apiRequest, apiRequestEnvelope } from './api-client';

export interface ListUsersParams {
  status?: 'active' | 'inactive' | 'all';
  search?: string;
  page?: number;
  pageSize?: number;
}

export function listUsers(
  params: ListUsersParams,
): Promise<ApiSuccess<PublicUser[]>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return apiRequestEnvelope<PublicUser[]>(`/users?${query.toString()}`);
}

export function getAccountUsage(): Promise<AccountUsage> {
  return apiRequest<AccountUsage>('/users/usage');
}

export function createUser(input: {
  name: string;
  email: string;
  timezone?: string;
  joinedAt?: string;
}): Promise<UserWithTemporaryPassword> {
  return apiRequest('/users', { method: 'POST', body: JSON.stringify(input) });
}

export function updateUser(
  id: string,
  input: {
    name?: string;
    email?: string;
    timezone?: string | null;
    joinedAt?: string;
  },
): Promise<PublicUser> {
  return apiRequest(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deactivateUser(id: string): Promise<PublicUser> {
  return apiRequest(`/users/${id}/deactivate`, { method: 'POST' });
}

export function reactivateUser(id: string): Promise<PublicUser> {
  return apiRequest(`/users/${id}/reactivate`, { method: 'POST' });
}

export function resetCredentials(
  id: string,
): Promise<UserWithTemporaryPassword> {
  return apiRequest(`/users/${id}/reset-credentials`, { method: 'POST' });
}

export function updateProfile(input: {
  name?: string;
  timezone?: string | null;
}): Promise<PublicUser> {
  return apiRequest('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}
