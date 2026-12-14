import type { Role } from '@inteflow/shared';

/** The signed-in user, attached to the request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  mustChangePassword: boolean;
}

/** Claims inside an access token. */
export interface AccessTokenPayload {
  sub: string;
  role: Role;
  iat: number;
  exp: number;
}
