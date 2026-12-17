import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { VIEWING_ACTIONS, type ViewingAction } from '../viewing-state-machine';

export class CreateViewingDto {
  @IsUUID()
  listingId: string;

  /** ISO 8601 date-time in the future. @example 2026-12-20T14:00:00.000Z */
  @IsDateString()
  scheduledAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ViewingActionDto {
  @IsIn(VIEWING_ACTIONS)
  action: ViewingAction;

  /** Required when the agent proposes a new time. */
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
