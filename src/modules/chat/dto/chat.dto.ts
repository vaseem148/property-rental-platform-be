import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class StartConversationDto {
  @IsUUID()
  listingId: string;

  @IsOptional()
  @trim()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message?: string;
}

export class SendMessageDto {
  @trim()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;
}

export class MessagesQueryDto {
  /** Return messages created before this ISO timestamp (for loading older history). */
  @IsOptional()
  @IsDateString()
  before?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;
}
