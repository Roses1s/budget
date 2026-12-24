import {
  DEFAULT_PUSH_PREFERENCES,
  formatMoney,
  parseDeviceLabelFromUa,
  type DeletePushSubscriptionInput,
  type PushCategory,
  type PushPreferences,
  type PushSubscriptionDto,
  type PushSubscriptionInput,
  type PushTestResponse,
  type UpdatePushPreferencesInput,
} from '@budget/shared';
import { and, desc, eq, isNull, ne, or } from 'drizzle-orm';
import crypto from 'node:crypto';
import { sendNotification } from 'web-push';
import { type AppDb } from '../db/index.js';
import { pushPreferences, pushSubscriptions, users } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { HttpError } from '../lib/errors.js';
import { type RealtimeHub } from '../realtime/hub.js';

export interface PushDeliveryTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export type PushTransport = (target: PushDeliveryTarget, payload: PushPayload) => Promise<void>;

export interface NotifyPartnerOptions {
  actorId: string;
  category: PushCategory;
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export interface PushLogger {
  warn: (obj: Record<string, unknown>, msg: string) => void;
  debug: (obj: Record<string, unknown>, msg: string) => void;
}

const PUSH_TIMEOUT_MS = 10_000;
const PUSH_TTL_SECONDS = 86_400; // 24 hours

function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host || !host.includes('.')) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // Reject IPv6 literals ([::1], [fe80::1], etc.)
  if (host.startsWith('[') || host.includes(':')) {
    return true;
  }
  // Reject raw IPv4 private / loopback / link-local / CGNAT / unspecified ranges
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  if (isPrivateOrLocalHost(parsed.hostname)) return false;
  return true;
}

export { parseDeviceLabelFromUa };

export function removePushSubscriptionsForSession(
  conn: Pick<AppDb, 'delete'>,
  sessionId: string,
): void {
  conn.delete(pushSubscriptions).where(eq(pushSubscriptions.sessionId, sessionId)).run();
}

/**
 * Deletes all push subscriptions of a user (optionally keeping `exceptSessionId`) in a single query.
 * Designed to run inside the same `db.transaction` that deletes the corresponding `sessions` rows,
 * including rows whose `session_id` is `NULL` (legacy/detached subscriptions).
 */
export function removePushSubscriptionsForUser(
  conn: Pick<AppDb, 'delete'>,
  userId: string,
  exceptSessionId?: string,
): void {
  const condition = exceptSessionId
    ? and(
        eq(pushSubscriptions.userId, userId),
        or(isNull(pushSubscriptions.sessionId), ne(pushSubscriptions.sessionId, exceptSessionId)),
      )
    : eq(pushSubscriptions.userId, userId);
  conn.delete(pushSubscriptions).where(condition).run();
}

export function truncatePushText(text: string, maxLen = 90): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1).trimEnd()}…`;
}

export function formatPushMoney(kopecks: number): string {
  return formatMoney(kopecks, { hideZeroKopecks: true });
}

function getHttpStatusCode(err: unknown): number | null {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const code = (err as { statusCode?: unknown }).statusCode;
    if (typeof code === 'number') return code;
  }
  return null;
}

export class PushService {
  private readonly vapidPublicKey: string | null;
  private readonly vapidPrivateKey: string | null;
  private readonly vapidSubject: string;
  private readonly transport: PushTransport | null;
  private readonly now: () => number;
  private readonly logger?: PushLogger;

  constructor(
    private readonly db: AppDb,
    env: AppEnv,
    private readonly hub: RealtimeHub,
    options?: {
      transport?: PushTransport;
      now?: () => number;
      logger?: PushLogger;
    },
  ) {
    this.now = options?.now ?? (() => Date.now());
    this.logger = options?.logger;
    this.vapidPublicKey = env.VAPID_PUBLIC_KEY ?? null;
    this.vapidPrivateKey = env.VAPID_PRIVATE_KEY ?? null;
    this.vapidSubject = env.VAPID_SUBJECT ?? 'mailto:admin@tanyavanya.ru';

    if (options?.transport) {
      this.transport = options.transport;
    } else if (this.vapidPublicKey && this.vapidPrivateKey) {
      const vapidDetails = {
        subject: this.vapidSubject,
        publicKey: this.vapidPublicKey,
        privateKey: this.vapidPrivateKey,
      };
      this.transport = async (target, payload) => {
        await sendNotification(
          {
            endpoint: target.endpoint,
            keys: { p256dh: target.p256dh, auth: target.auth },
          },
          JSON.stringify(payload),
          {
            TTL: PUSH_TTL_SECONDS,
            timeout: PUSH_TIMEOUT_MS,
            urgency: 'high',
            vapidDetails,
          },
        );
      };
    } else {
      this.transport = null;
    }
  }

  get isConfigured(): boolean {
    return this.transport !== null;
  }

  getPublicKey(): string | null {
    return this.vapidPublicKey;
  }

  getPreferences(userId: string): PushPreferences {
    const row = this.db
      .select()
      .from(pushPreferences)
      .where(eq(pushPreferences.userId, userId))
      .get();

    if (!row) {
      return { ...DEFAULT_PUSH_PREFERENCES };
    }
    return {
      games: row.games,
      notesAndCoupons: row.notesAndCoupons,
      sharedTransactions: row.sharedTransactions,
      approvals: row.approvals,
      shopping: row.shopping,
    };
  }

  /**
   * Возвращает причину, по которой push в указанной категории гарантированно не будет доставлен
   * пользователю (до постановки в отправку и без списания cooldown).
   */
  getUserDeliveryBlockReason(
    userId: string,
    category: PushCategory,
  ): 'push_disabled' | 'partner_muted' | 'no_subscription' | null {
    if (!this.isConfigured) return 'push_disabled';
    if (!this.getPreferences(userId)[category]) return 'partner_muted';
    const sub = this.db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .limit(1)
      .get();
    if (!sub) return 'no_subscription';
    return null;
  }

  updatePreferences(userId: string, patch: UpdatePushPreferencesInput): PushPreferences {
    const current = this.getPreferences(userId);
    const next: PushPreferences = {
      games: patch.games ?? current.games,
      notesAndCoupons: patch.notesAndCoupons ?? current.notesAndCoupons,
      sharedTransactions: patch.sharedTransactions ?? current.sharedTransactions,
      approvals: patch.approvals ?? current.approvals,
      shopping: patch.shopping ?? current.shopping,
    };
    const ts = this.now();

    this.db
      .insert(pushPreferences)
      .values({
        userId,
        ...next,
        updatedAt: ts,
      })
      .onConflictDoUpdate({
        target: pushPreferences.userId,
        set: {
          ...next,
          updatedAt: ts,
        },
      })
      .run();

    return next;
  }

  listSubscriptions(userId: string, currentSessionId: string): PushSubscriptionDto[] {
    const rows = this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .orderBy(desc(pushSubscriptions.lastUsedAt))
      .all();

    return rows.map((row) => ({
      id: row.id,
      endpoint: row.endpoint,
      deviceLabel: row.deviceLabel || parseDeviceLabelFromUa(row.userAgent),
      isCurrentSession: row.sessionId === currentSessionId,
      createdAt: row.createdAt,
      lastUsedAt: row.lastUsedAt,
    }));
  }

  upsertSubscription(
    userId: string,
    sessionId: string,
    input: PushSubscriptionInput,
    userAgent: string,
  ): PushSubscriptionDto {
    if (!isAllowedPushEndpoint(input.endpoint)) {
      throw new HttpError(400, 'Недопустимый адрес push-сервера');
    }

    const ts = this.now();
    const label = input.deviceLabel?.trim() || parseDeviceLabelFromUa(userAgent);
    const trimmedUa = userAgent.slice(0, 400);

    const existing = this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, input.endpoint))
      .get();

    if (existing) {
      this.db
        .update(pushSubscriptions)
        .set({
          userId,
          sessionId,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          deviceLabel: label,
          userAgent: trimmedUa,
          lastUsedAt: ts,
        })
        .where(eq(pushSubscriptions.id, existing.id))
        .run();

      return {
        id: existing.id,
        endpoint: input.endpoint,
        deviceLabel: label,
        isCurrentSession: true,
        createdAt: existing.createdAt,
        lastUsedAt: ts,
      };
    }

    const id = crypto.randomUUID();
    this.db
      .insert(pushSubscriptions)
      .values({
        id,
        userId,
        sessionId,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        deviceLabel: label,
        userAgent: trimmedUa,
        createdAt: ts,
        lastUsedAt: ts,
      })
      .run();

    return {
      id,
      endpoint: input.endpoint,
      deviceLabel: label,
      isCurrentSession: true,
      createdAt: ts,
      lastUsedAt: ts,
    };
  }

  deleteSubscription(userId: string, input: DeletePushSubscriptionInput): boolean {
    const condition = input.id
      ? and(eq(pushSubscriptions.id, input.id), eq(pushSubscriptions.userId, userId))
      : and(eq(pushSubscriptions.endpoint, input.endpoint!), eq(pushSubscriptions.userId, userId));

    const res = this.db.delete(pushSubscriptions).where(condition).run();
    return res.changes > 0;
  }

  deleteSubscriptionsForSession(sessionId: string): void {
    removePushSubscriptionsForSession(this.db, sessionId);
  }

  deleteSubscriptionsForUser(userId: string, exceptSessionId?: string): void {
    removePushSubscriptionsForUser(this.db, userId, exceptSessionId);
  }

  private async deliverToUser(
    userId: string,
    payload: PushPayload,
  ): Promise<{ sent: number; failed: number }> {
    const transport = this.transport;
    if (!transport) return { sent: 0, failed: 0 };

    const subs = this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .all();

    if (subs.length === 0) return { sent: 0, failed: 0 };

    let sent = 0;
    let failed = 0;
    const ts = this.now();

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await transport({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, payload);
          sent += 1;
          this.db
            .update(pushSubscriptions)
            .set({ lastUsedAt: ts })
            .where(eq(pushSubscriptions.id, sub.id))
            .run();
        } catch (err) {
          failed += 1;
          const status = getHttpStatusCode(err);
          if (status === 404 || status === 410) {
            // Subscription expired / revoked by browser or push service — auto-clean
            this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id)).run();
            this.logger?.debug({ subId: sub.id, status }, 'Removed expired Web Push subscription');
          } else {
            this.logger?.warn(
              {
                subId: sub.id,
                status,
                error: err instanceof Error ? err.message : String(err),
              },
              'Web Push delivery failed',
            );
          }
        }
      }),
    );

    return { sent, failed };
  }

  async sendTestPush(userId: string): Promise<PushTestResponse> {
    if (!this.isConfigured) {
      throw new HttpError(503, 'Push-уведомления не настроены на сервере');
    }
    return this.deliverToUser(userId, {
      title: 'Бюджет · Тест',
      body: 'Уведомления работают! Новые события будут приходить сюда.',
      url: '/more',
      tag: 'push-test',
    });
  }

  /**
   * Asynchronously notify the partner (all users except actorId) about an event.
   * Respects per-category preferences and suppresses redundant pushes when the partner
   * is actively viewing the app in the foreground via WebSocket.
   */
  notifyPartner(options: NotifyPartnerOptions): void {
    if (!this.isConfigured) return;

    void this.notifyPartnerAsync(options).catch((err) => {
      this.logger?.warn(
        { error: err instanceof Error ? err.message : String(err) },
        'Unexpected error in notifyPartner',
      );
    });
  }

  async notifyPartnerAsync(options: NotifyPartnerOptions): Promise<void> {
    if (!this.isConfigured) return;

    const recipients = this.db
      .select({ id: users.id })
      .from(users)
      .where(ne(users.id, options.actorId))
      .all();

    if (recipients.length === 0) return;

    await Promise.all(
      recipients.map(async (recipient) => {
        // Suppress redundant push if partner is currently looking at the app in the foreground
        if (this.hub.isUserActivelyViewing(recipient.id)) {
          return;
        }
        const prefs = this.getPreferences(recipient.id);
        if (!prefs[options.category]) {
          return;
        }
        await this.deliverToUser(recipient.id, {
          title: options.title,
          body: options.body,
          url: options.url,
          tag: options.tag,
        });
      }),
    );
  }

  /**
   * Sends a scheduled system reminder push to a specific user if their category preference allows it.
   */
  async notifyUserAsync(
    userId: string,
    category: PushCategory,
    payload: PushPayload,
  ): Promise<boolean> {
    if (!this.isConfigured) return false;
    const prefs = this.getPreferences(userId);
    if (!prefs[category]) return false;
    const res = await this.deliverToUser(userId, payload);
    return res.sent > 0;
  }
}
