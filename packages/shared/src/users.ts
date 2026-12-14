import type { Role } from './enums.js';

/** A user as the API returns it. Never includes the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  timezone: string | null;
  joinedAt: string;
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Minimal teammate info every signed-in user may see. */
export interface DirectoryUser {
  id: string;
  name: string;
  role: Role;
}

/** Returned by login and refresh. The refresh token travels only as an httpOnly cookie. */
export interface AuthSession {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: PublicUser;
}

/** Returned once when the Admin creates an account or resets its credentials. */
export interface UserWithTemporaryPassword {
  user: PublicUser;
  temporaryPassword: string;
}

export interface AccountUsage {
  activeUsers: number;
  maxActiveUsers: number;
}

/** Password rules, checked by the backend (and shown by the frontend). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** Custom header the web app sends on cookie-authenticated requests (CSRF defence). */
export const CLIENT_HEADER = 'x-inteflow-client';
export const CLIENT_HEADER_VALUE = 'web';
