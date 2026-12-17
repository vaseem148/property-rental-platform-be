import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Role } from '../../common/constants/domain';
import { DATABASE, type Database } from '../../database/database.types';
import { type UserRow, users } from '../../database/schema';

export interface CreateUserInput {
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  phone?: string;
  agencyName?: string;
}

@Injectable()
export class UsersService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async findByEmail(email: string): Promise<UserRow | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.email, email.toLowerCase()));
    return user;
  }

  async findById(id: string): Promise<UserRow | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getById(id: string): Promise<UserRow> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async create(input: CreateUserInput): Promise<UserRow> {
    if (await this.findByEmail(input.email)) {
      throw new ConflictException('An account with this email already exists');
    }
    const [user] = await this.db
      .insert(users)
      .values({ ...input, email: input.email.toLowerCase() })
      .returning();
    if (!user) throw new Error('User insert returned no row');
    return user;
  }
}
