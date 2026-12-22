import Fastify from 'fastify';
import { type WsServerMessage } from '@budget/shared';
import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { openDatabase } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { gameMatches, users } from '../db/schema.js';
import { loadEnv } from '../env.js';
import { hashPassword } from '../lib/crypto.js';
import { createSession, SESSION_COOKIE_NAME } from '../plugins/auth.js';
import { RealtimeHub, WS_CLOSE_REPLACED } from '../realtime/hub.js';

function sendRawUpgrade(port: number, rawRequest: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      socket.write(rawRequest);
    });
    let data = '';
    socket.on('data', (chunk) => {
      data += chunk.toString('utf8');
    });
    socket.on('close', () => resolve(data));
    socket.on('error', reject);
  });
}

function waitForMessage<T extends WsServerMessage['type']>(
  ws: WebSocket,
  predicate: (msg: WsServerMessage) => boolean,
  timeoutMs = 2000,
): Promise<Extract<WsServerMessage, { type: T }>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString('utf8')) as WsServerMessage;
      if (predicate(parsed)) {
        cleanup();
        resolve(parsed as Extract<WsServerMessage, { type: T }>);
      }
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.off('message', onMessage);
    };
    ws.on('message', onMessage);
  });
}

async function openWs(url: string, cookie: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { cookie } });
    ws.once('open', () => resolve(ws));
    ws.once('unexpected-response', (_req, res) =>
      reject(new Error(`Unexpected HTTP ${res.statusCode}`)),
    );
    ws.once('error', reject);
  });
}

describe('RealtimeHub hardening', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  async function setupHub(limits?: {
    maxConnectionsPerUser?: number;
    maxTotalConnections?: number;
  }) {
    const dbCtx = openDatabase(':memory:');
    runMigrations(dbCtx.db);
    cleanups.push(() => dbCtx.close());

    const ts = 1_797_650_000_000;
    const pw = await hashPassword('Password123!');
    dbCtx.db
      .insert(users)
      .values([
        {
          id: 'u_vanya',
          name: 'Ваня',
          email: 'vanya@tanyavanya.ru',
          passwordHash: pw,
          avatarColor: '#2563eb',
          theme: 'light',
          hapticsEnabled: true,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'u_tanya',
          name: 'Таня',
          email: 'tanya@tanyavanya.ru',
          passwordHash: pw,
          avatarColor: '#db2777',
          theme: 'light',
          hapticsEnabled: true,
          createdAt: ts,
          updatedAt: ts,
        },
      ])
      .run();

    const env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      SESSION_TTL_DAYS: '30',
      APP_ORIGIN: 'https://tanyavanya.ru',
    });

    const vanyaCookie = `${SESSION_COOKIE_NAME}=${createSession(dbCtx.db, 'u_vanya', 'test', 30, ts).token}`;
    const tanyaCookie = `${SESSION_COOKIE_NAME}=${createSession(dbCtx.db, 'u_tanya', 'test', 30, ts).token}`;

    const app = Fastify();
    const hub = new RealtimeHub(dbCtx.db, env, () => ts, 0, limits);
    hub.attach(app);
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    cleanups.push(() => app.close());

    const port = new URL(address).port;
    return {
      hub,
      db: dbCtx.db,
      ts,
      port: Number(port),
      wsUrl: `${address.replace(/^http/, 'ws')}/api/ws`,
      vanyaCookie,
      tanyaCookie,
    };
  }

  it('closes non-/api/ws upgrades with 404 and non-websocket upgrades with 426', async () => {
    const { port, vanyaCookie } = await setupHub();

    const notFound = await sendRawUpgrade(
      port,
      `GET /api/unknown HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nCookie: ${vanyaCookie}\r\n\r\n`,
    );
    expect(notFound.startsWith('HTTP/1.1 404 Not Found')).toBe(true);

    const wrongProto = await sendRawUpgrade(
      port,
      `GET /api/ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: h2c\r\nCookie: ${vanyaCookie}\r\n\r\n`,
    );
    expect(wrongProto.startsWith('HTTP/1.1 426 Upgrade Required')).toBe(true);
  });

  it('evicts the oldest socket when maxConnectionsPerUser is exceeded and rejects with 503 at maxTotalConnections', async () => {
    const { hub, wsUrl, vanyaCookie, tanyaCookie } = await setupHub({
      maxConnectionsPerUser: 2,
      maxTotalConnections: 3,
    });

    const v1 = await openWs(wsUrl, vanyaCookie);
    cleanups.push(() => v1.terminate());
    const v2 = await openWs(wsUrl, vanyaCookie);
    cleanups.push(() => v2.terminate());
    expect(hub.connectionCount).toBe(2);

    const v1Closed = new Promise<number>((resolve) => {
      v1.once('close', (code) => resolve(code));
    });

    const v3 = await openWs(wsUrl, vanyaCookie);
    cleanups.push(() => v3.terminate());

    expect(await v1Closed).toBe(WS_CLOSE_REPLACED);
    expect(hub.connectionCount).toBe(2);

    // 3rd total connection (Tanya) succeeds
    const t1 = await openWs(wsUrl, tanyaCookie);
    cleanups.push(() => t1.terminate());
    expect(hub.connectionCount).toBe(3);

    // 4th total connection (Tanya) exceeds maxTotalConnections (3) -> 503
    const status = await new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(wsUrl, { headers: { cookie: tanyaCookie } });
      ws.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
      ws.once('open', () => {
        ws.close();
        resolve(101);
      });
      ws.once('error', reject);
    });
    expect(status).toBe(503);
    expect(hub.connectionCount).toBe(3);
  });

  it('updates partnerOnline presence when a client toggles visibility', async () => {
    const { hub, wsUrl, vanyaCookie, tanyaCookie } = await setupHub();

    const vanya = await openWs(wsUrl, vanyaCookie);
    cleanups.push(() => vanya.terminate());

    const tanyaOnlinePromise = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerOnline === true,
    );
    const tanya = await openWs(wsUrl, tanyaCookie);
    cleanups.push(() => tanya.terminate());
    await tanyaOnlinePromise;
    expect(hub.isUserActivelyViewing('u_tanya')).toBe(true);

    const tanyaOfflinePromise = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerOnline === false,
    );
    tanya.send(JSON.stringify({ type: 'visibility', visible: false }));
    await tanyaOfflinePromise;
    expect(hub.isUserActivelyViewing('u_tanya')).toBe(false);

    const tanyaBackPromise = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerOnline === true,
    );
    tanya.send(JSON.stringify({ type: 'visibility', visible: true }));
    await tanyaBackPromise;
    expect(hub.isUserActivelyViewing('u_tanya')).toBe(true);
  });

  it('broadcasts partnerMatchKey only for PvP matches and clears on bot/hide', async () => {
    const { db, ts, wsUrl, vanyaCookie, tanyaCookie } = await setupHub();
    db.insert(gameMatches)
      .values([
        {
          id: 'match_42',
          gameId: 'uno-deluxe',
          mode: 'pvp',
          status: 'playing',
          player1Id: 'u_vanya',
          player2Id: 'u_tanya',
          turnPlayer: 'p1',
          winnerRole: null,
          stateJson: '{}',
          createdAt: ts,
          updatedAt: ts,
          finishedAt: null,
        },
        {
          id: 'bot_99',
          gameId: 'uno-deluxe',
          mode: 'bot_easy',
          status: 'playing',
          player1Id: 'u_tanya',
          player2Id: null,
          turnPlayer: 'p1',
          winnerRole: null,
          stateJson: '{}',
          createdAt: ts,
          updatedAt: ts,
          finishedAt: null,
        },
      ])
      .run();

    const vanya = await openWs(wsUrl, vanyaCookie);
    cleanups.push(() => vanya.terminate());

    const tanyaOnline = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerOnline === true,
    );
    const tanya = await openWs(wsUrl, tanyaCookie);
    cleanups.push(() => tanya.terminate());
    await tanyaOnline;

    const leakedKeys: Array<string | null> = [];
    const onMsg = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString('utf8')) as WsServerMessage;
      if (parsed.type === 'presence') leakedKeys.push(parsed.partnerMatchKey);
    };
    vanya.on('message', onMsg);

    // Invalid, nonexistent, and bot match keys are suppressed; valid PvP key is broadcast
    const atTable = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerMatchKey === 'uno-deluxe:match_42',
    );
    tanya.send(JSON.stringify({ type: 'view', matchKey: 'unknown:drop table' }));
    tanya.send(JSON.stringify({ type: 'view', matchKey: 'uno-deluxe:ghost_1' }));
    tanya.send(JSON.stringify({ type: 'view', matchKey: 'uno-deluxe:bot_99' }));
    tanya.send(JSON.stringify({ type: 'view', matchKey: 'uno-deluxe:match_42' }));
    const atTableMsg = await atTable;
    expect(atTableMsg.partnerOnline).toBe(true);
    expect(atTableMsg.partnerMatchKey).toBe('uno-deluxe:match_42');
    expect(leakedKeys).not.toContain('uno-deluxe:bot_99');
    expect(leakedKeys).not.toContain('uno-deluxe:ghost_1');

    // Switching from PvP match to a bot match clears partnerMatchKey without leaking bot ID
    const switchedToBot = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerOnline === true && m.partnerMatchKey === null,
    );
    tanya.send(JSON.stringify({ type: 'view', matchKey: 'uno-deluxe:bot_99' }));
    await switchedToBot;
    expect(leakedKeys).not.toContain('uno-deluxe:bot_99');
    vanya.off('message', onMsg);

    // Return to PvP table, then verify hide/show and explicit view: null
    const returnedToTable = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerMatchKey === 'uno-deluxe:match_42',
    );
    tanya.send(JSON.stringify({ type: 'view', matchKey: 'uno-deluxe:match_42' }));
    await returnedToTable;

    // Hiding tab clears partnerMatchKey alongside partnerOnline
    const hidden = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerOnline === false && m.partnerMatchKey === null,
    );
    tanya.send(JSON.stringify({ type: 'visibility', visible: false }));
    await hidden;

    // Returning restores matchKey, and view: null clears it while staying online
    const backAtTable = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerMatchKey === 'uno-deluxe:match_42',
    );
    tanya.send(JSON.stringify({ type: 'visibility', visible: true }));
    await backAtTable;

    const leftTable = waitForMessage<'presence'>(
      vanya,
      (m) => m.type === 'presence' && m.partnerOnline === true && m.partnerMatchKey === null,
    );
    tanya.send(JSON.stringify({ type: 'view', matchKey: null }));
    await leftTable;
  });
});
