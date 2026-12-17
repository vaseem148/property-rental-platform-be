import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import type { AccessTokenPayload } from '../../common/types/auth-user';
import { AppConfig } from '../../config/app-config.service';
import type { UserRow } from '../../database/schema';
import { type PublicUser, toPublicUser } from '../users/user.mapper';
import { UsersService } from '../users/users.service';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { type IssuedRefreshToken, RefreshTokenService } from './refresh-token.service';

export interface AuthSession {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: PublicUser;
}

export interface AuthResult {
  session: AuthSession;
  refreshToken: IssuedRefreshToken;
}

const BCRYPT_COST = 10;
// Compared against when the email is unknown, so both paths cost one bcrypt check.
const TIMING_DUMMY_HASH = bcrypt.hashSync('timing-dummy-password', BCRYPT_COST);

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const user = await this.users.create({
      email: dto.email,
      name: dto.name,
      role: dto.role,
      phone: dto.phone,
      agencyName: dto.role === 'agent' ? dto.agencyName : undefined,
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_COST),
    });
    return this.startSession(user);
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.users.findByEmail(dto.email);
    const valid = await bcrypt.compare(dto.password, user?.passwordHash ?? TIMING_DUMMY_HASH);
    if (!user || !valid) throw new UnauthorizedException('Email or password is incorrect');
    if (!user.isActive) throw new ForbiddenException('This account has been deactivated');
    return this.startSession(user);
  }

  async refresh(rawToken: string | undefined): Promise<AuthResult> {
    if (!rawToken) throw new UnauthorizedException('No refresh token');
    const { userId, ...refreshToken } = await this.refreshTokens.rotate(rawToken);
    const user = await this.users.findById(userId);
    if (!user?.isActive) {
      await this.refreshTokens.revokeAllForUser(userId);
      throw new UnauthorizedException('Account is not active');
    }
    return { session: await this.createSession(user), refreshToken };
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (rawToken) await this.refreshTokens.revoke(rawToken);
  }

  async me(userId: string): Promise<PublicUser> {
    return toPublicUser(await this.users.getById(userId));
  }

  private async startSession(user: UserRow): Promise<AuthResult> {
    const refreshToken = await this.refreshTokens.issue(user.id);
    return { session: await this.createSession(user), refreshToken };
  }

  private async createSession(user: UserRow): Promise<AuthSession> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };
    return {
      accessToken: await this.jwt.signAsync(payload),
      expiresIn: this.config.get('JWT_ACCESS_TTL_SECONDS'),
      user: toPublicUser(user),
    };
  }
}
