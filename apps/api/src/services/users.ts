import { hexColorSchema, type PartnerDto, type UserDto } from '@budget/shared';
import { count, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { users, webauthnCredentials, type UserRow } from '../db/schema.js';
import { generateId, hashPassword } from '../lib/crypto.js';

export const MAX_USERS = 2;

export class UserLimitReachedError extends Error {
  constructor() {
    super(`Лимит достигнут: в приложении разрешено не более ${MAX_USERS} пользователей.`);
    this.name = 'UserLimitReachedError';
  }
}

export class DuplicateEmailError extends Error {
  constructor(email: string) {
    super(`Пользователь с email ${email} уже существует.`);
    this.name = 'DuplicateEmailError';
  }
}

const createUserInputSchema = z.object({
  email: z.string().trim().email('Некорректный email').max(120),
  name: z.string().trim().min(1, 'Имя обязательно').max(40),
  password: z.string().min(8, 'Пароль должен содержать минимум 8 символов').max(128),
  avatarColor: hexColorSchema.optional(),
});

export type CreateUserInput = z.infer<typeof createUserInputSchema>;

const DEFAULT_AVATAR_COLORS = ['#2563eb', '#db2777'];

export function getUserPasskeyCount(db: AppDb, userId: string): number {
  const row = db
    .select({ total: count() })
    .from(webauthnCredentials)
    .where(eq(webauthnCredentials.userId, userId))
    .get();
  return row?.total ?? 0;
}

export function toUserDto(row: UserRow, passkeyCount = 0): UserDto {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarColor: row.avatarColor,
    theme: row.theme,
    hapticsEnabled: row.hapticsEnabled,
    hasPin: Boolean(row.pinHash),
    passkeyCount,
  };
}

export type PublicUser = Pick<UserRow, 'id' | 'name' | 'avatarColor'>;

export function toPartnerDto(row: PublicUser): PartnerDto {
  return {
    id: row.id,
    name: row.name,
    avatarColor: row.avatarColor,
  };
}

export function loadPublicUsersMap(db: Pick<AppDb, 'select'>): Map<string, PublicUser> {
  const rows = db
    .select({
      id: users.id,
      name: users.name,
      avatarColor: users.avatarColor,
    })
    .from(users)
    .all();
  return new Map(rows.map((u) => [u.id, u]));
}

export function getPartner(db: Pick<AppDb, 'select'>, userId: string): PartnerDto | null {
  const row = db
    .select({
      id: users.id,
      name: users.name,
      avatarColor: users.avatarColor,
    })
    .from(users)
    .where(ne(users.id, userId))
    .get();
  return row ? toPartnerDto(row) : null;
}

export function getUsersCount(db: AppDb): number {
  const row = db.select({ total: count() }).from(users).get();
  return row?.total ?? 0;
}

export async function createUserAccount(db: AppDb, rawInput: CreateUserInput): Promise<UserDto> {
  const input = createUserInputSchema.parse(rawInput);
  const normalizedEmail = input.email.toLowerCase();

  // Fail fast before running argon2 if limit is already reached
  const existingCount = getUsersCount(db);
  if (existingCount >= MAX_USERS) {
    throw new UserLimitReachedError();
  }

  const passwordHash = await hashPassword(input.password);
  const now = Date.now();
  const id = generateId('usr');

  const created = db.transaction((tx) => {
    const currentCount = tx.select({ total: count() }).from(users).get()?.total ?? 0;
    if (currentCount >= MAX_USERS) {
      throw new UserLimitReachedError();
    }

    const dup = tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .get();
    if (dup) {
      throw new DuplicateEmailError(normalizedEmail);
    }

    const avatarColor = input.avatarColor ?? DEFAULT_AVATAR_COLORS[currentCount] ?? '#2563eb';

    const row: typeof users.$inferInsert = {
      id,
      email: normalizedEmail,
      passwordHash,
      name: input.name,
      avatarColor,
      theme: 'system',
      hapticsEnabled: true,
      createdAt: now,
      updatedAt: now,
    };

    tx.insert(users).values(row).run();

    const inserted = tx.select().from(users).where(eq(users.id, id)).get();
    if (!inserted) {
      throw new Error('Failed to read inserted user');
    }
    return inserted;
  });

  return toUserDto(created);
}
