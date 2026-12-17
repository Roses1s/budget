import { computeImportantDateMetrics, diffIsoDays, pluralizeRuDays } from '@budget/shared';
import { eq, lt } from 'drizzle-orm';
import { type AppDb } from '../db/index.js';
import {
  accounts,
  importantDates,
  recurringPayments,
  reminderDeliveries,
  users,
} from '../db/schema.js';
import { currentMoscowDate, currentMoscowHour } from '../lib/date.js';
import { formatPushMoney, type PushService } from './service.js';

export interface ReminderTickOptions {
  db: AppDb;
  push: PushService;
  now?: () => number;
  /** Skip 09:00–21:00 Moscow quiet-hours check (useful in deterministic tests) */
  ignoreQuietHours?: boolean;
}

export interface ReminderTickResult {
  skippedQuietHours: boolean;
  dateRemindersSent: number;
  recurringRemindersSent: number;
}

const RETENTION_MS = 90 * 86_400_000;

export async function runReminderTick({
  db,
  push,
  now = () => Date.now(),
  ignoreQuietHours = false,
}: ReminderTickOptions): Promise<ReminderTickResult> {
  if (!push.isConfigured) {
    return { skippedQuietHours: false, dateRemindersSent: 0, recurringRemindersSent: 0 };
  }

  const ts = now();
  const hour = currentMoscowHour(ts);
  if (!ignoreQuietHours && (hour < 9 || hour >= 21)) {
    return { skippedQuietHours: true, dateRemindersSent: 0, recurringRemindersSent: 0 };
  }

  const todayIso = currentMoscowDate(ts);
  const allUsers = db.select({ id: users.id }).from(users).all();
  if (allUsers.length === 0) {
    return { skippedQuietHours: false, dateRemindersSent: 0, recurringRemindersSent: 0 };
  }

  const hasDelivered = (key: string): boolean =>
    db
      .select({ key: reminderDeliveries.deliveryKey })
      .from(reminderDeliveries)
      .where(eq(reminderDeliveries.deliveryKey, key))
      .get() !== undefined;

  const markDelivered = (key: string) => {
    db.insert(reminderDeliveries)
      .values({ deliveryKey: key, sentAt: ts })
      .onConflictDoNothing()
      .run();
  };

  let dateRemindersSent = 0;
  let recurringRemindersSent = 0;

  // 1. Important dates: remind 7 days before and on the exact day (0 days)
  const dates = db.select().from(importantDates).all();
  for (const d of dates) {
    const metrics = computeImportantDateMetrics(
      d.date,
      d.kind as 'since' | 'countdown',
      d.repeatYearly,
      todayIso,
    );
    const daysLeft = d.kind === 'since' ? metrics.nextAnniversaryInDays : metrics.daysDelta;
    if (daysLeft !== 0 && daysLeft !== 7) continue;

    const title = daysLeft === 0 ? `Сегодня: ${d.title}` : `Через 7 дней: ${d.title}`;
    const body =
      daysLeft === 0
        ? 'Важная дата сегодня — загляните в «Мы вдвоём»!'
        : 'Есть неделя, чтобы подготовиться к важной дате';

    for (const user of allUsers) {
      const key = `date:${d.id}:${todayIso}:d${daysLeft}:${user.id}`;
      if (hasDelivered(key)) continue;

      const sent = await push.notifyUserAsync(user.id, 'notesAndCoupons', {
        title,
        body,
        url: '/together?tab=dates',
        tag: `date-reminder-${d.id}-${daysLeft}`,
      });
      if (sent) {
        markDelivered(key);
        dateRemindersSent += 1;
      }
    }
  }

  // 2. Recurring payments: remind `remindBeforeDays` ahead (if > 0) and on due day (0)
  const recRows = db
    .select({ rec: recurringPayments, account: accounts })
    .from(recurringPayments)
    .innerJoin(accounts, eq(recurringPayments.accountId, accounts.id))
    .where(eq(recurringPayments.isActive, true))
    .all();

  for (const { rec, account } of recRows) {
    if (account.isArchived) continue;
    const daysUntilDue = diffIsoDays(todayIso, rec.nextDueDate);
    const shouldRemind =
      daysUntilDue === 0 || (rec.remindBeforeDays > 0 && daysUntilDue === rec.remindBeforeDays);
    if (!shouldRemind) continue;

    // Decision 1A: personal account reminders go strictly to the owner
    const targetUserIds = account.isPersonal
      ? account.ownerId
        ? [account.ownerId]
        : []
      : allUsers.map((u) => u.id);

    const whenLabel =
      daysUntilDue === 0
        ? 'Сегодня'
        : daysUntilDue === 1
          ? 'Завтра'
          : `Через ${daysUntilDue} ${pluralizeRuDays(daysUntilDue)}`;
    const kindLabel = rec.type === 'income' ? 'поступление' : 'платёж';
    const title = `${whenLabel} ${kindLabel}: ${rec.title}`;
    const body = `${formatPushMoney(rec.amount)} · ${account.name} — можно провести в 1 тап`;

    for (const userId of targetUserIds) {
      const key = `rec:${rec.id}:${rec.nextDueDate}:d${daysUntilDue}:${userId}`;
      if (hasDelivered(key)) continue;

      const sent = await push.notifyUserAsync(userId, 'sharedTransactions', {
        title,
        body,
        url: '/budget?tab=recurring',
        tag: `rec-reminder-${rec.id}-${daysUntilDue}`,
      });
      if (sent) {
        markDelivered(key);
        recurringRemindersSent += 1;
      }
    }
  }

  // Prune old delivery keys (> 90 days)
  db.delete(reminderDeliveries)
    .where(lt(reminderDeliveries.sentAt, ts - RETENTION_MS))
    .run();

  return {
    skippedQuietHours: false,
    dateRemindersSent,
    recurringRemindersSent,
  };
}
