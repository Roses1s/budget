/**
 * Сервисный слой операций: проверка доступа и семантики (инвариант 1A),
 * атомарное обновление балансов счетов и единый маппинг `TransactionDto`.
 */
import { type CreateTransactionInput, type TransactionDto } from '@budget/shared';
import { eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { type AppDb } from '../db/index.js';
import {
  accounts,
  categories,
  transactions,
  users,
  type AccountRow,
  type TransactionRow,
} from '../db/schema.js';
import { HttpError } from '../lib/errors.js';
import { canAccessAccount } from '../routes/accounts.js';

export type TransactionDbLike = Pick<AppDb, 'select' | 'insert' | 'update' | 'delete'>;

export interface JoinedTransactionRow {
  tx: TransactionRow;
  fromName: string;
  fromIsPersonal: boolean;
  toName: string | null;
  catName: string | null;
  catIcon: string | null;
  catColor: string | null;
  userName: string;
  userAvatarColor: string;
}

export function mapTransactionRowToDto(row: JoinedTransactionRow): TransactionDto {
  return {
    id: row.tx.id,
    type: row.tx.type,
    amount: row.tx.amount,
    date: row.tx.date,
    time: row.tx.time,
    accountId: row.tx.accountId,
    accountName: row.fromName,
    accountIsPersonal: row.fromIsPersonal,
    toAccountId: row.tx.toAccountId,
    toAccountName: row.toName ?? null,
    categoryId: row.tx.categoryId,
    categoryName: row.catName ?? null,
    categoryIcon: row.catIcon ?? null,
    categoryColor: row.catColor ?? null,
    userId: row.tx.userId,
    userName: row.userName,
    userAvatarColor: row.userAvatarColor,
    comment: row.tx.comment,
    createdAt: row.tx.createdAt,
    updatedAt: row.tx.updatedAt,
  };
}

export function createTransactionAliases() {
  return {
    fromAcc: alias(accounts, 'from_acc'),
    toAcc: alias(accounts, 'to_acc'),
  };
}

export function transactionDtoSelectFields(
  fromAcc: ReturnType<typeof createTransactionAliases>['fromAcc'],
  toAcc: ReturnType<typeof createTransactionAliases>['toAcc'],
) {
  return {
    tx: transactions,
    fromName: fromAcc.name,
    fromIsPersonal: fromAcc.isPersonal,
    toName: toAcc.name,
    catName: categories.name,
    catIcon: categories.icon,
    catColor: categories.color,
    userName: users.name,
    userAvatarColor: users.avatarColor,
  };
}

function assertAccountAccessible(
  db: TransactionDbLike,
  accountId: string,
  userId: string,
): AccountRow {
  const acc = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (!acc || !canAccessAccount(acc, userId)) {
    throw new HttpError(404, 'Счёт не найден');
  }
  return acc;
}

function applyBalanceDelta(
  db: TransactionDbLike,
  accountId: string,
  delta: number,
  timestamp: number,
): void {
  db.update(accounts)
    .set({
      balance: sql`${accounts.balance} + ${delta}`,
      updatedAt: timestamp,
    })
    .where(eq(accounts.id, accountId))
    .run();
}

export function applyTransactionEffect(
  db: TransactionDbLike,
  tx: {
    type: 'expense' | 'income' | 'transfer';
    amount: number;
    accountId: string;
    toAccountId: string | null;
  },
  direction: 1 | -1,
  timestamp: number,
): void {
  const signed = tx.amount * direction;
  if (tx.type === 'expense') {
    applyBalanceDelta(db, tx.accountId, -signed, timestamp);
  } else if (tx.type === 'income') {
    applyBalanceDelta(db, tx.accountId, signed, timestamp);
  } else {
    if (!tx.toAccountId) {
      throw new HttpError(400, 'Для перевода требуется счёт зачисления');
    }
    applyBalanceDelta(db, tx.accountId, -signed, timestamp);
    applyBalanceDelta(db, tx.toAccountId, signed, timestamp);
  }
}

export function validateTransactionSemantics(
  db: TransactionDbLike,
  input: CreateTransactionInput,
  currentUserId: string,
  existing?: TransactionRow,
): { resolvedUserId: string } {
  const fromAccount = assertAccountAccessible(db, input.accountId, currentUserId);
  if (fromAccount.isArchived && (!existing || existing.accountId !== input.accountId)) {
    throw new HttpError(400, 'Нельзя создать операцию по архивному счёту');
  }

  if (fromAccount.isPersonal && input.userId && input.userId !== currentUserId) {
    throw new HttpError(400, 'Операция по личному счёту может принадлежать только владельцу счёта');
  }

  const resolvedUserId = fromAccount.isPersonal ? currentUserId : (input.userId ?? currentUserId);
  const actor = db.select({ id: users.id }).from(users).where(eq(users.id, resolvedUserId)).get();
  if (!actor) {
    throw new HttpError(400, 'Указанный пользователь не найден');
  }

  if (input.type === 'transfer') {
    if (!input.toAccountId) {
      throw new HttpError(400, 'Выберите счёт зачисления');
    }
    const toAccount = assertAccountAccessible(db, input.toAccountId, currentUserId);
    if (toAccount.isArchived && (!existing || existing.toAccountId !== input.toAccountId)) {
      throw new HttpError(400, 'Нельзя перевести на архивный счёт');
    }

    // Confirmed Decision 1A: transfers only allowed between shared↔shared or own personal↔own personal
    if (fromAccount.isPersonal !== toAccount.isPersonal) {
      throw new HttpError(
        400,
        'Прямой перевод между личным и общим счётом запрещён. Оформите его как расход и доход.',
      );
    }
  } else {
    if (!input.categoryId) {
      throw new HttpError(400, 'Выберите категорию');
    }
    const cat = db.select().from(categories).where(eq(categories.id, input.categoryId)).get();
    if (!cat) {
      throw new HttpError(404, 'Категория не найдена');
    }
    if (cat.isArchived && (!existing || existing.categoryId !== input.categoryId)) {
      throw new HttpError(400, 'Нельзя выбрать архивную категорию');
    }
    if (cat.type !== input.type) {
      throw new HttpError(400, 'Тип категории не соответствует типу операции');
    }
  }

  return { resolvedUserId };
}

export function fetchTransactionDto(
  db: TransactionDbLike,
  id: string,
  currentUserId: string,
): TransactionDto | null {
  const { fromAcc, toAcc } = createTransactionAliases();

  const row = db
    .select({
      ...transactionDtoSelectFields(fromAcc, toAcc),
      fromOwnerId: fromAcc.ownerId,
      toIsPersonal: toAcc.isPersonal,
      toOwnerId: toAcc.ownerId,
    })
    .from(transactions)
    .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
    .leftJoin(toAcc, eq(transactions.toAccountId, toAcc.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .innerJoin(users, eq(transactions.userId, users.id))
    .where(eq(transactions.id, id))
    .get();

  if (!row) return null;

  if (row.fromIsPersonal && row.fromOwnerId !== currentUserId) return null;
  if (row.toIsPersonal && row.toOwnerId !== currentUserId) return null;

  return mapTransactionRowToDto(row);
}

export function canAccessExistingTransaction(
  db: TransactionDbLike,
  existing: TransactionRow,
  userId: string,
): boolean {
  const fromAcc = db.select().from(accounts).where(eq(accounts.id, existing.accountId)).get();
  if (!fromAcc || !canAccessAccount(fromAcc, userId)) return false;

  if (existing.toAccountId) {
    const toAcc = db.select().from(accounts).where(eq(accounts.id, existing.toAccountId)).get();
    if (!toAcc || !canAccessAccount(toAcc, userId)) return false;
  }

  return true;
}
