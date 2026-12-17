import type { Role } from '../constants/domain';

/** The authenticated principal attached to each request by the access-token guard. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: Role;
}
