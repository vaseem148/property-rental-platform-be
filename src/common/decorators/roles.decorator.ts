import { SetMetadata } from '@nestjs/common';
import type { Role } from '../constants/domain';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
