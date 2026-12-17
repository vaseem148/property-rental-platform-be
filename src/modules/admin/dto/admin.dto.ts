import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ROLES, type Role } from '../../../common/constants/domain';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export const MODERATION_FILTERS = ['pending', 'draft', 'active', 'rented', 'all'] as const;
export type ModerationFilter = (typeof MODERATION_FILTERS)[number];

export class AdminListingsQueryDto extends PaginationQueryDto {
  /** "pending" = drafts submitted for review. */
  @IsOptional()
  @IsIn(MODERATION_FILTERS)
  status: ModerationFilter = 'pending';
}

export class RejectListingDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason: string;
}

export class AdminUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(ROLES)
  role?: Role;

  /** Matches name or email. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class UpdateUserDto {
  @IsOptional()
  @IsIn(ROLES)
  role?: Role;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
