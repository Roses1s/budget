import {
  GAME_SLUGS,
  type GameSlug,
  type SyncEntity,
  type WsClientMessage,
  type WsServerMessage,
} from '@budget/shared';
import { and, eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { type IncomingMessage } from 'node:http';
import { type Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { type AppDb } from '../db/index.js';
import { gameMatches } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { isAllowedWsOrigin } from '../lib/origin.js';
import { SESSION_COOKIE_NAME, verifySessionToken } from '../plugins/auth.js';

interface TrackedSocket {
  ws: WebSocket;
  userId: string;
  sessionId: string;
  connectedSeq: number;
  isAlive: boolean;
  visible: boolean;
  matchKey: string | null;
}

const GAME_SLUG_SET: ReadonlySet<string> = new Set(GAME_SLUGS);
const MATCH_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function sanitizeMatchKey(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const separator = value.indexOf(':');
  if (separator < 1 || separator !== value.lastIndexOf(':')) return undefined;
  const slug = value.slice(0, separator);
  const matchId = value.slice(separator + 1);
  return GAME_SLUG_SET.has(slug) && MATCH_ID_RE.test(matchId) ? value : undefined;
}

export interface RealtimeHubLimits {
  maxConnectionsPerUser?: number;
  maxTotalConnections?: number;
}

export interface BroadcastSyncOptions {
  entities: SyncEntity[];
  actorId: string;
  /** If set, deliver ONLY to this user (e.g. personal account / personal transaction changes). */
  onlyUserId?: string;
}

const DEFAULT_MAX_CONNECTIONS_PER_USER = 8;
const DEFAULT_MAX_TOTAL_CONNECTIONS = 20;
const MAX_CLIENT_BUFFERED_BYTES = 256 * 1024;
export const WS_CLOSE_REPLACED = 4408;

function rejectUpgrade(socket: Duplex, statusLine: string, body: string): void {
  if (!socket.destroyed) {
    socket.write(
      `HTTP/1.1 ${statusLine}\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n${body}`,
    );
    socket.destroy();
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export class RealtimeHub {
  private readonly wss: WebSocketServer;
  private readonly clients = new Set<TrackedSocket>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly now: () => number;
  private readonly maxConnectionsPerUser: number;
  private readonly maxTotalConnections: number;
  private nextSeq = 1;

  constructor(
    private readonly db: AppDb,
    private readonly env: AppEnv,
    now: () => number = () => Date.now(),
    private readonly heartbeatIntervalMs = 25_000,
    limits: RealtimeHubLimits = {},
  ) {
    this.now = now;
    this.maxConnectionsPerUser = limits.maxConnectionsPerUser ?? DEFAULT_MAX_CONNECTIONS_PER_USER;
    this.maxTotalConnections = limits.maxTotalConnections ?? DEFAULT_MAX_TOTAL_CONNECTIONS;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  }

  private pruneClosedClients(): void {
    for (const client of this.clients) {
      if (client.ws.readyState === WebSocket.CLOSED || client.ws.readyState === WebSocket.CLOSING) {
        this.clients.delete(client);
      }
    }
  }

  attach(app: FastifyInstance): void {
    const server = app.server;

    const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = request.url ?? '';
      const pathname = url.split('?')[0];
      if (pathname !== '/api/ws') {
        rejectUpgrade(socket, '404 Not Found', 'Not Found');
        return;
      }

      if ((request.headers.upgrade ?? '').toLowerCase() !== 'websocket') {
        rejectUpgrade(socket, '426 Upgrade Required', 'Upgrade Required');
        return;
      }

      if (
        this.env.NODE_ENV === 'production' &&
        !isAllowedWsOrigin(request.headers.origin, this.env.APP_ORIGIN)
      ) {
        rejectUpgrade(socket, '403 Forbidden', 'Forbidden');
        return;
      }

      const cookies = parseCookies(request.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      const verified = rawToken
        ? verifySessionToken(this.db, rawToken, this.env.SESSION_TTL_DAYS, this.now())
        : null;

      if (!verified) {
        rejectUpgrade(socket, '401 Unauthorized', 'Unauthorized');
        return;
      }

      this.pruneClosedClients();

      // Cap per-user sockets by evicting the oldest socket of the same user so stale mobile/zombie
      // tabs never lock out a fresh connection.
      const userClients: TrackedSocket[] = [];
      for (const client of this.clients) {
        if (client.userId === verified.user.id) {
          userClients.push(client);
        }
      }
      if (userClients.length >= this.maxConnectionsPerUser) {
        userClients.sort((a, b) => a.connectedSeq - b.connectedSeq);
        const excess = userClients.length - this.maxConnectionsPerUser + 1;
        for (let i = 0; i < excess; i += 1) {
          const oldest = userClients[i];
          if (!oldest) continue;
          this.clients.delete(oldest);
          try {
            oldest.ws.close(WS_CLOSE_REPLACED, 'Replaced by newer connection');
          } catch {
            oldest.ws.terminate();
          }
        }
      }

      if (this.clients.size >= this.maxTotalConnections) {
        rejectUpgrade(socket, '503 Service Unavailable', 'Too many connections');
        return;
      }

      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.handleConnection(ws, verified.user.id, verified.sessionId);
      });
    };

    server.on('upgrade', onUpgrade);

    if (this.heartbeatIntervalMs > 0) {
      this.heartbeatTimer = setInterval(() => {
        let removedAny = false;
        for (const client of this.clients) {
          if (!client.isAlive || client.ws.readyState !== WebSocket.OPEN) {
            this.clients.delete(client);
            removedAny = true;
            try {
              client.ws.terminate();
            } catch {
              // ignore already-closed socket errors
            }
            continue;
          }
          client.isAlive = false;
          try {
            client.ws.ping();
          } catch {
            this.clients.delete(client);
            removedAny = true;
            try {
              client.ws.terminate();
            } catch {
              // ignore
            }
          }
        }
        if (removedAny) {
          this.broadcastPresence();
        }
      }, this.heartbeatIntervalMs);
      this.heartbeatTimer.unref?.();
    }

    app.addHook('onClose', async () => {
      server.off('upgrade', onUpgrade);
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      for (const client of this.clients) {
        client.ws.terminate();
      }
      this.clients.clear();
      await new Promise<void>((resolve) => {
        this.wss.close(() => resolve());
      });
    });
  }

  private resolveVisibleMatchKey(userId: string, raw: unknown): string | null | undefined {
    const key = sanitizeMatchKey(raw);
    if (key === undefined || key === null) return key;
    const sep = key.indexOf(':');
    const gameId = key.slice(0, sep) as GameSlug;
    const matchId = key.slice(sep + 1);
    const row = this.db
      .select({
        mode: gameMatches.mode,
        player1Id: gameMatches.player1Id,
        player2Id: gameMatches.player2Id,
      })
      .from(gameMatches)
      .where(and(eq(gameMatches.id, matchId), eq(gameMatches.gameId, gameId)))
      .get();
    if (!row || row.mode !== 'pvp' || (row.player1Id !== userId && row.player2Id !== userId)) {
      return null;
    }
    return key;
  }

  private getPartnerPresence(userId: string): {
    partnerOnline: boolean;
    partnerMatchKey: string | null;
  } {
    let online = false;
    let matchKey: string | null = null;
    for (const c of this.clients) {
      if (c.userId !== userId && c.ws.readyState === WebSocket.OPEN && c.visible) {
        online = true;
        if (c.matchKey) {
          matchKey = c.matchKey;
        }
      }
    }
    return { partnerOnline: online, partnerMatchKey: matchKey };
  }

  private safeSendRaw(ws: WebSocket, serialized: string): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_CLIENT_BUFFERED_BYTES) {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
      return;
    }
    try {
      ws.send(serialized);
    } catch {
      // ignore transient write errors on closing sockets
    }
  }

  private send(ws: WebSocket, message: WsServerMessage): void {
    this.safeSendRaw(ws, JSON.stringify(message));
  }

  private broadcastPresence(): void {
    for (const client of this.clients) {
      const presence = this.getPartnerPresence(client.userId);
      this.send(client.ws, {
        type: 'presence',
        partnerOnline: presence.partnerOnline,
        partnerMatchKey: presence.partnerMatchKey,
      });
    }
  }

  private handleConnection(ws: WebSocket, userId: string, sessionId: string): void {
    const tracked: TrackedSocket = {
      ws,
      userId,
      sessionId,
      connectedSeq: this.nextSeq++,
      isAlive: true,
      visible: true,
      matchKey: null,
    };
    this.clients.add(tracked);

    const initialPresence = this.getPartnerPresence(userId);
    this.send(ws, {
      type: 'connected',
      userId,
      partnerOnline: initialPresence.partnerOnline,
      partnerMatchKey: initialPresence.partnerMatchKey,
      serverTime: this.now(),
    });
    this.broadcastPresence();

    ws.on('pong', () => {
      tracked.isAlive = true;
    });

    ws.on('message', (raw) => {
      tracked.isAlive = true;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        const parsed = JSON.parse(text) as Partial<WsClientMessage>;
        if (parsed.type === 'ping') {
          this.send(ws, { type: 'pong', ts: this.now() });
        } else if (parsed.type === 'visibility' && typeof parsed.visible === 'boolean') {
          if (tracked.visible !== parsed.visible) {
            tracked.visible = parsed.visible;
            this.broadcastPresence();
          }
        } else if (parsed.type === 'view') {
          const nextKey = this.resolveVisibleMatchKey(
            userId,
            (parsed as { matchKey?: unknown }).matchKey,
          );
          if (nextKey !== undefined && tracked.matchKey !== nextKey) {
            tracked.matchKey = nextKey;
            this.broadcastPresence();
          }
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      if (this.clients.delete(tracked)) {
        this.broadcastPresence();
      }
    });

    ws.on('error', () => {
      const removed = this.clients.delete(tracked);
      ws.terminate();
      if (removed) {
        this.broadcastPresence();
      }
    });
  }

  broadcastSync({ entities, actorId, onlyUserId }: BroadcastSyncOptions): void {
    if (this.clients.size === 0 || entities.length === 0) return;

    const payload: WsServerMessage = {
      type: 'sync',
      entities,
      actorId,
      ts: this.now(),
    };
    const serialized = JSON.stringify(payload);

    for (const client of this.clients) {
      if (onlyUserId && client.userId !== onlyUserId) continue;
      this.safeSendRaw(client.ws, serialized);
    }
  }

  /** Immediately close WebSocket connections belonging to a revoked session. */
  disconnectSession(sessionId: string): void {
    let removed = false;
    for (const client of Array.from(this.clients)) {
      if (client.sessionId !== sessionId) continue;
      this.clients.delete(client);
      removed = true;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.close(4401, 'Session revoked');
      } else {
        client.ws.terminate();
      }
    }
    if (removed) {
      this.broadcastPresence();
    }
  }

  /** Immediately close WebSocket connections for a user (optionally keeping the current session). */
  disconnectUserSessions(userId: string, exceptSessionId?: string): void {
    let removed = false;
    for (const client of Array.from(this.clients)) {
      if (client.userId !== userId) continue;
      if (exceptSessionId && client.sessionId === exceptSessionId) continue;
      this.clients.delete(client);
      removed = true;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.close(4401, 'Session revoked');
      } else {
        client.ws.terminate();
      }
    }
    if (removed) {
      this.broadcastPresence();
    }
  }

  /** Returns true if the user has at least one active, foreground WebSocket connection. */
  isUserActivelyViewing(userId: string): boolean {
    for (const client of this.clients) {
      if (client.userId === userId && client.ws.readyState === WebSocket.OPEN && client.visible) {
        return true;
      }
    }
    return false;
  }

  get connectionCount(): number {
    return this.clients.size;
  }
}
