import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  pinHash: text('pin_hash'),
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
    pinFailedAttempts: integer('pin_failed_attempts').notNull().default(0),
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
    time: text('time'), // Nullable local HH:mm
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
    index('idx_transactions_date_time_created').on(table.date, table.time, table.createdAt),
    index('idx_transactions_account_id').on(table.accountId),
    index('idx_transactions_to_account_id').on(table.toAccountId),
    index('idx_transactions_category_id').on(table.categoryId),
    index('idx_transactions_user_id').on(table.userId),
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
    index('idx_budgets_category_id').on(table.categoryId),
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
    gameId: text('game_id', { enum: ['battleship', 'uno-deluxe', 'gomoku', 'quiz'] }).notNull(),
    mode: text('mode', { enum: ['bot_easy', 'bot_medium', 'bot_hard', 'bot', 'pvp'] }).notNull(),
    status: text('status', { enum: ['setup', 'playing', 'finished', 'abandoned'] }).notNull(),
    player1Id: text('player1_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    player2Id: text('player2_id').references(() => users.id, { onDelete: 'restrict' }),
    turnPlayer: text('turn_player', { enum: ['p1', 'p2'] })
      .notNull()
      .default('p1'),
    winnerRole: text('winner_role', { enum: ['p1', 'p2'] }),
    stateJson: text('state_json').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    finishedAt: integer('finished_at'),
  },
  (table) => [
    index('idx_game_matches_game_status').on(table.gameId, table.status, table.updatedAt),
    index('idx_game_matches_status_updated').on(table.status, table.updatedAt),
    index('idx_game_matches_status_mode_finished').on(
      table.status,
      table.mode,
      table.finishedAt,
      table.updatedAt,
    ),
    index('idx_game_matches_status_finished').on(table.status, table.finishedAt),
    index('idx_game_matches_game_updated')
      .on(table.gameId, table.updatedAt)
      .where(sql`${table.status} != 'abandoned'`),
  ],
);

export const quizCustomQuestions = sqliteTable(
  'quiz_custom_questions',
  {
    id: text('id').primaryKey(),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    category: text('category', { enum: ['everyday', 'romance', 'fun', 'who'] })
      .notNull()
      .default('everyday'),
    prompt: text('prompt').notNull(),
    optionsJson: text('options_json').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_quiz_custom_questions_created').on(table.createdAt)],
);

export const fridgeNotes = sqliteTable(
  'fridge_notes',
  {
    id: text('id').primaryKey(),
    text: text('text').notNull(),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    heartedById: text('hearted_by_id').references(() => users.id, { onDelete: 'set null' }),
    heartedAt: integer('hearted_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_fridge_notes_created').on(table.createdAt)],
);

export const shoppingItems = sqliteTable(
  'shopping_items',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    quantity: text('quantity').notNull().default(''),
    isChecked: integer('is_checked', { mode: 'boolean' }).notNull().default(false),
    addedById: text('added_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    checkedById: text('checked_by_id').references(() => users.id, { onDelete: 'set null' }),
    checkedAt: integer('checked_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_shopping_items_checked_created').on(table.isChecked, table.createdAt)],
);

export const importantDates = sqliteTable(
  'important_dates',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    kind: text('kind', { enum: ['since', 'countdown'] })
      .notNull()
      .default('countdown'),
    repeatYearly: integer('repeat_yearly', { mode: 'boolean' }).notNull().default(false),
    icon: text('icon').notNull().default('Heart'),
    createdById: text('created_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_important_dates_date').on(table.date, table.createdAt)],
);

export const wishlistItems = sqliteTable(
  'wishlist_items',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    priceKopecks: integer('price_kopecks'),
    url: text('url').notNull().default(''),
    note: text('note').notNull().default(''),
    reservedById: text('reserved_by_id').references(() => users.id, { onDelete: 'set null' }),
    reservedAt: integer('reserved_at'),
    isReceived: integer('is_received', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_wishlist_owner_received').on(table.ownerId, table.isReceived, table.createdAt),
  ],
);

export const ideaItems = sqliteTable(
  'idea_items',
  {
    id: text('id').primaryKey(),
    category: text('category', { enum: ['date', 'movie', 'place', 'weekend'] }).notNull(),
    title: text('title').notNull(),
    note: text('note').notNull().default(''),
    placeType: text('place_type', { enum: ['home', 'city', 'nature'] }),
    budgetTier: text('budget_tier', { enum: ['free', 'budget', 'special'] }),
    addedById: text('added_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    isDone: integer('is_done', { mode: 'boolean' }).notNull().default(false),
    doneAt: integer('done_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_idea_items_cat_done').on(table.category, table.isDone, table.createdAt)],
);

export const ideaVotes = sqliteTable(
  'idea_votes',
  {
    id: text('id').primaryKey(),
    ideaId: text('idea_id')
      .notNull()
      .references(() => ideaItems.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    vote: text('vote', { enum: ['want', 'later'] }).notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [uniqueIndex('uq_idea_votes_idea_user').on(table.ideaId, table.userId)],
);

export const coupons = sqliteTable(
  'coupons',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    icon: text('icon').notNull().default('Gift'),
    fromUserId: text('from_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    toUserId: text('to_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: text('status', { enum: ['active', 'redeemed', 'fulfilled'] })
      .notNull()
      .default('active'),
    redeemedAt: integer('redeemed_at'),
    fulfilledAt: integer('fulfilled_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_coupons_users_status').on(
      table.toUserId,
      table.fromUserId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const plannedPurchases = sqliteTable(
  'planned_purchases',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    amountKopecks: integer('amount_kopecks').notNull(),
    note: text('note').notNull().default(''),
    categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
    status: text('status', { enum: ['discussing', 'approved', 'bought', 'declined'] })
      .notNull()
      .default('discussing'),
    proposedById: text('proposed_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_planned_purchases_status_created').on(table.status, table.createdAt),
    index('idx_planned_purchases_category_id').on(table.categoryId),
  ],
);

export const plannedPurchaseVotes = sqliteTable(
  'planned_purchase_votes',
  {
    id: text('id').primaryKey(),
    purchaseId: text('purchase_id')
      .notNull()
      .references(() => plannedPurchases.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    vote: text('vote', { enum: ['yes', 'think'] }).notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [uniqueIndex('uq_planned_purchase_votes_user').on(table.purchaseId, table.userId)],
);

export const monthlyChallenges = sqliteTable(
  'monthly_challenges',
  {
    id: text('id').primaryKey(),
    month: text('month').notNull(), // YYYY-MM
    title: text('title').notNull(),
    kind: text('kind', {
      enum: ['category_limit', 'total_expense_limit', 'savings_target'],
    }).notNull(),
    categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
    targetAmount: integer('target_amount').notNull(), // integer kopecks > 0
    createdById: text('created_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_monthly_challenges_month').on(table.month, table.createdAt),
    index('idx_monthly_challenges_category_id').on(table.categoryId),
  ],
);

export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => sessions.id, { onDelete: 'set null' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    deviceLabel: text('device_label').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_push_subscriptions_endpoint').on(table.endpoint),
    index('idx_push_subscriptions_user_id').on(table.userId),
    index('idx_push_subscriptions_session_id').on(table.sessionId),
  ],
);

export const pushPreferences = sqliteTable('push_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  games: integer('games', { mode: 'boolean' }).notNull().default(true),
  notesAndCoupons: integer('notes_and_coupons', { mode: 'boolean' }).notNull().default(true),
  sharedTransactions: integer('shared_transactions', { mode: 'boolean' }).notNull().default(true),
  approvals: integer('approvals', { mode: 'boolean' }).notNull().default(true),
  shopping: integer('shopping', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at').notNull(),
});

export const webauthnCredentials = sqliteTable(
  'webauthn_credentials',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    credentialId: text('credential_id').notNull(),
    publicKey: text('public_key').notNull(), // base64-encoded COSE public key
    counter: integer('counter').notNull().default(0),
    transports: text('transports').notNull().default('[]'), // JSON string[]
    deviceType: text('device_type').notNull().default('singleDevice'),
    backedUp: integer('backed_up', { mode: 'boolean' }).notNull().default(false),
    deviceName: text('device_name').notNull().default('Устройство'),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_webauthn_credentials_credential_id').on(table.credentialId),
    index('idx_webauthn_credentials_user_id').on(table.userId),
  ],
);

export const recurringPayments = sqliteTable(
  'recurring_payments',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    type: text('type', { enum: ['expense', 'income'] }).notNull(), // 'expense' | 'income'
    amount: integer('amount').notNull(), // kopecks
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    dayOfMonth: integer('day_of_month').notNull(),
    nextDueDate: text('next_due_date').notNull(), // YYYY-MM-DD
    comment: text('comment').notNull().default(''),
    remindBeforeDays: integer('remind_before_days').notNull().default(1),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    lastPaidAt: integer('last_paid_at'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_recurring_payments_next_due').on(table.nextDueDate),
    index('idx_recurring_payments_active_due').on(table.isActive, table.nextDueDate),
    index('idx_recurring_payments_account').on(table.accountId),
    index('idx_recurring_payments_category').on(table.categoryId),
  ],
);

export const reminderDeliveries = sqliteTable(
  'reminder_deliveries',
  {
    deliveryKey: text('delivery_key').primaryKey(),
    sentAt: integer('sent_at').notNull(),
  },
  (table) => [index('idx_reminder_deliveries_sent_at').on(table.sentAt)],
);

export type UserRow = typeof users.$inferSelect;
export type WebAuthnCredentialRow = typeof webauthnCredentials.$inferSelect;
export type RecurringPaymentRow = typeof recurringPayments.$inferSelect;
export type ReminderDeliveryRow = typeof reminderDeliveries.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type AccountRow = typeof accounts.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type BudgetRow = typeof budgets.$inferSelect;
export type GoalRow = typeof goals.$inferSelect;
export type GoalContributionRow = typeof goalContributions.$inferSelect;
export type GameMatchRow = typeof gameMatches.$inferSelect;
export type QuizCustomQuestionRow = typeof quizCustomQuestions.$inferSelect;
export type FridgeNoteRow = typeof fridgeNotes.$inferSelect;
export type ShoppingItemRow = typeof shoppingItems.$inferSelect;
export type ImportantDateRow = typeof importantDates.$inferSelect;
export type WishlistItemRow = typeof wishlistItems.$inferSelect;
export type IdeaItemRow = typeof ideaItems.$inferSelect;
export type IdeaVoteRow = typeof ideaVotes.$inferSelect;
export type CouponRow = typeof coupons.$inferSelect;
export type PlannedPurchaseRow = typeof plannedPurchases.$inferSelect;
export type PlannedPurchaseVoteRow = typeof plannedPurchaseVotes.$inferSelect;
export type MonthlyChallengeRow = typeof monthlyChallenges.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type PushPreferencesRow = typeof pushPreferences.$inferSelect;
