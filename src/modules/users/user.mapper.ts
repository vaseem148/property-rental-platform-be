import type { Role } from '../../common/constants/domain';
import type { UserRow } from '../../database/schema';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  phone: string | null;
  agencyName: string | null;
  avatarUrl: string | null;
  languages: string[];
  isActive: boolean;
  createdAt: string;
}

export const toPublicUser = (row: UserRow): PublicUser => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  phone: row.phone,
  agencyName: row.agencyName,
  avatarUrl: row.avatarUrl,
  languages: row.languages,
  isActive: row.isActive,
  createdAt: row.createdAt.toISOString(),
});
