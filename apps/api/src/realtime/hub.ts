import { type SyncEntity, type WsClientMessage, type WsServerMessage } from '@budget/shared';
import { type FastifyInstance } from 'fastify';
import { type IncomingMessage } from 'node:http';
import { type Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { type AppDb } from '../db/index.js';
import { type AppEnv } from '../env.js';
import { isAllowedWsOrigin } from '../lib/origin.js';
import { SESSION_COOKIE_NAME, verifySessionToken } from '../plugins/auth.js';

interface TrackedSocket {
  ws: WebSocket;
  userId: string;
  sessionId: string;
  isAlive: boolean;
  visible: boolean;
}

export interface BroadcastSyncOptions {
  entities: SyncEntity[];
  actorId: string;
  /** If set, deliver ONLY to this user (e.g. personal account / personal transaction changes). */
  onlyUserId?: string;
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

  constructor(
    private readonly db: AppDb,
    private readonly env: AppEnv,
    now: () => number = () => Date.now(),
    private readonly heartbeatIntervalMs = 25_000,
  ) {
    this.now = now;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  }

  attach(app: FastifyInstance): void {
    const server = app.server;

    const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = request.url ?? '';
      const pathname = url.split('?')[0];
      if (pathname !== '/api/ws') {
        return;
      }

      if (
        this.env.NODE_ENV === 'production' &&
        !isAllowedWsOrigin(request.headers.origin, this.env.APP_ORIGIN)
      ) {
        socket.write(
          'HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nForbidden',
        );
        socket.destroy();
        return;
      }

      const cookies = parseCookies(request.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      const verified = rawToken
        ? verifySessionToken(this.db, rawToken, this.env.SESSION_TTL_DAYS, this.now())
        : null;

      if (!verified) {
        socket.write(
          'HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nUnauthorized',
        );
        socket.destroy();
        return;
      }

      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.handleConnection(ws, verified.user.id, verified.sessionId);
      });
    };

    server.on('upgrade', onUpgrade);

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          this.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }, this.heartbeatIntervalMs);
    this.heartbeatTimer.unref?.();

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

  private isOtherUserOnline(userId: string): boolean {
    for (const c of this.clients) {
      if (c.userId !== userId && c.ws.readyState === WebSocket.OPEN) {
        return true;
      }
    }
    return false;
  }

  private send(ws: WebSocket, message: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  private broadcastPresence(): void {
    for (const client of this.clients) {
      this.send(client.ws, {
        type: 'presence',
        partnerOnline: this.isOtherUserOnline(client.userId),
      });
    }
  }

  private handleConnection(ws: WebSocket, userId: string, sessionId: string): void {
    const tracked: TrackedSocket = { ws, userId, sessionId, isAlive: true, visible: true };
    this.clients.add(tracked);

    this.send(ws, {
      type: 'connected',
      userId,
      partnerOnline: this.isOtherUserOnline(userId),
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
          tracked.visible = parsed.visible;
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      this.clients.delete(tracked);
      this.broadcastPresence();
    });

    ws.on('error', () => {
      this.clients.delete(tracked);
      ws.terminate();
      this.broadcastPresence();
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
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (onlyUserId && client.userId !== onlyUserId) continue;
      client.ws.send(serialized);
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
