import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  avatarColor: text('avatar_color').notNull().default('#2563eb'),
  theme: text('theme', { enum: ['system', 'light', 'dark', 'amoled'] })
    .notNull()
    .default('system'),
  hapticsEnabled: integer('haptics_enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    lastSeenAt: integer('last_seen_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (table) => [
    index('idx_sessions_user_id').on(table.userId),
    index('idx_sessions_expires_at').on(table.expiresAt),
  ],
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    type: text('type', { enum: ['cash', 'card', 'savings', 'other'] })
      .notNull()
      .default('card'),
    balance: integer('balance').notNull().default(0), // integer kopecks
    isPersonal: integer('is_personal', { mode: 'boolean' }).notNull().default(false),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_accounts_owner_personal').on(table.ownerId, table.isPersonal),
    index('idx_accounts_sort').on(table.isArchived, table.sortOrder),
  ],
);

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    type: text('type', { enum: ['expense', 'income'] }).notNull(),
    icon: text('icon').notNull().default('Tag'),
    color: text('color').notNull().default('#2563eb'),
    isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_categories_type_sort').on(table.type, table.isArchived, table.sortOrder)],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    type: text('type', { enum: ['expense', 'income', 'transfer'] }).notNull(),
    amount: integer('amount').notNull(), // strictly positive integer kopecks
    date: text('date').notNull(), // YYYY-MM-DD
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    toAccountId: text('to_account_id').references(() => accounts.id, { onDelete: 'restrict' }),
    categoryId: text('category_id').references(() => categories.id, { onDelete: 'restrict' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    comment: text('comment').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_transactions_date_created').on(table.date, table.createdAt),
    index('idx_transactions_account_id').on(table.accountId),
    index('idx_transactions_to_account_id').on(table.toAccountId),
    index('idx_transactions_category_id').on(table.categoryId),
    index('idx_transactions_type_date').on(table.type, table.date),
  ],
);

export const budgets = sqliteTable(
  'budgets',
  {
    id: text('id').primaryKey(),
    month: text('month').notNull(), // YYYY-MM
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    limitAmount: integer('limit_amount').notNull(), // integer kopecks (> 0)
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_budgets_month_category').on(table.month, table.categoryId),
    index('idx_budgets_month').on(table.month),
  ],
);

export const goals = sqliteTable(
  'goals',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    targetAmount: integer('target_amount').notNull(), // integer kopecks (> 0)
    deadline: text('deadline'), // nullable YYYY-MM-DD
    icon: text('icon').notNull().default('Target'),
    color: text('color').notNull().default('#2563eb'),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_goals_archived_created').on(table.isArchived, table.createdAt)],
);

export const goalContributions = sqliteTable(
  'goal_contributions',
  {
    id: text('id').primaryKey(),
    goalId: text('goal_id')
      .notNull()
      .references(() => goals.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    amount: integer('amount').notNull(), // signed kopecks: >0 deposit, <0 withdrawal
    date: text('date').notNull(), // YYYY-MM-DD
    note: text('note').notNull().default(''),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_goal_contributions_goal_date').on(table.goalId, table.date, table.createdAt),
  ],
);

export const gameMatches = sqliteTable(
  'game_matches',
  {
    id: text('id').primaryKey(),
    gameId: text('game_id').notNull(), // e.g. 'battleship'
    mode: text('mode').notNull(), // 'bot_easy' | 'bot_medium' | 'pvp'
    status: text('status').notNull(), // 'setup' | 'playing' | 'finished' | 'abandoned'
    player1Id: text('player1_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    player2Id: text('player2_id').references(() => users.id, { onDelete: 'restrict' }),
    turnPlayer: text('turn_player').notNull().default('p1'), // 'p1' | 'p2'
    winnerRole: text('winner_role'), // 'p1' | 'p2' | null
    stateJson: text('state_json').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    finishedAt: integer('finished_at'),
  },
  (table) => [
    index('idx_game_matches_game_status').on(table.gameId, table.status, table.updatedAt),
    index('idx_game_matches_players').on(table.player1Id, table.player2Id),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type AccountRow = typeof accounts.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type BudgetRow = typeof budgets.$inferSelect;
export type GoalRow = typeof goals.$inferSelect;
export type GoalContributionRow = typeof goalContributions.$inferSelect;
export type GameMatchRow = typeof gameMatches.$inferSelect;
