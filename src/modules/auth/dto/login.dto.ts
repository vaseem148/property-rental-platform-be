import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  /** @example tenant@sakan.demo */
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsEmail()
  email: string;

  /** @example Demo@123 */
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}
