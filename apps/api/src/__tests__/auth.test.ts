import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { buildApp } from '../app.js';
import { openDatabase } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { loadEnv } from '../env.js';
import { LoginRateLimiter } from '../lib/rate-limit.js';
import {
  createUserAccount,
  DuplicateEmailError,
  UserLimitReachedError,
} from '../services/users.js';
import { createTestHarness } from './test-helpers.js';

describe('Health, 2-user limit, Auth & Rate Limiting', () => {
  it('returns 200 on /api/health and 404 JSON on unknown /api/* route', async () => {
    const h = await createTestHarness(false);
    try {
      const health = await h.app.inject({ method: 'GET', url: '/api/health' });
      expect(health.statusCode).toBe(200);
      expect(health.json<{ status: string }>().status).toBe('ok');
      expect(health.headers['x-robots-tag']).toBe('noindex, nofollow');

      const notFound = await h.app.inject({ method: 'GET', url: '/api/does-not-exist' });
      expect(notFound.statusCode).toBe(404);
      expect(notFound.json()).toEqual({ error: 'Not Found' });
    } finally {
      await h.close();
    }
  });

  it('strictly enforces the 2-user limit and unique email', async () => {
    const h = await createTestHarness(false);
    try {
      const u1 = await createUserAccount(h.dbCtx.db, {
        email: 'Vanya@Example.com',
        name: 'Ваня',
        password: 'StrongPassword1',
      });
      expect(u1.email).toBe('vanya@example.com');

      await expect(
        createUserAccount(h.dbCtx.db, {
          email: 'vanya@example.com',
          name: 'Дубль',
          password: 'StrongPassword2',
        }),
      ).rejects.toBeInstanceOf(DuplicateEmailError);

      await createUserAccount(h.dbCtx.db, {
        email: 'tanya@example.com',
        name: 'Таня',
        password: 'StrongPassword2',
      });

      // Third user MUST be blocked
      await expect(
        createUserAccount(h.dbCtx.db, {
          email: 'third@example.com',
          name: 'Третий',
          password: 'StrongPassword3',
        }),
      ).rejects.toBeInstanceOf(UserLimitReachedError);
    } finally {
      await h.close();
    }
  });

  it('requires authentication on protected endpoints', async () => {
    const h = await createTestHarness(true);
    try {
      for (const url of [
        '/api/auth/me',
        '/api/accounts',
        '/api/categories',
        '/api/transactions',
        '/api/overview',
      ]) {
        const res = await h.app.inject({ method: 'GET', url });
        expect(res.statusCode).toBe(401);
      }
    } finally {
      await h.close();
    }
  });

  it('rate-limits login to 5 failed attempts per 15 minutes', async () => {
    const h = await createTestHarness(true);
    try {
      for (let i = 0; i < 5; i++) {
        const res = await h.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          remoteAddress: '10.0.0.42',
          payload: { email: 'vanya@tanyavanya.ru', password: 'WrongPassword!' },
        });
        expect(res.statusCode).toBe(401);
      }

      // 6th attempt within 15 min -> 429 Too Many Requests
      const blocked = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '10.0.0.42',
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      expect(blocked.statusCode).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();

      // Advance 15 minutes + 1 second -> allowed again
      h.advanceTime(15 * 60 * 1000 + 1000);
      const ok = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '10.0.0.42',
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      expect(ok.statusCode).toBe(200);
    } finally {
      await h.close();
    }
  });

  it('handles login, sliding renewal, profile update, password change, and logout-all', async () => {
    const h = await createTestHarness(true);
    try {
      const cookie1 = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
      const cookie2 = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

      // /api/auth/me returns user and partner
      const me = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie1 },
      });
      expect(me.statusCode).toBe(200);
      const meBody = me.json<{ user: { name: string }; partner: { name: string } | null }>();
      expect(meBody.user.name).toBe('Ваня');
      expect(meBody.partner?.name).toBe('Таня');

      // Sliding renewal after 20 days extends session
      h.advanceTime(20 * 24 * 60 * 60 * 1000);
      const renewed = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie1 },
      });
      expect(renewed.statusCode).toBe(200);
      expect(renewed.headers['set-cookie']).toBeDefined();

      // Even 20 days later (40 days since initial login), renewed session is STILL valid
      h.advanceTime(20 * 24 * 60 * 60 * 1000);
      const stillAlive = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie1 },
      });
      expect(stillAlive.statusCode).toBe(200);

      // Update profile (including AMOLED theme)
      const prof = await h.app.inject({
        method: 'PATCH',
        url: '/api/profile',
        headers: { cookie: cookie1 },
        payload: { name: 'Иван', theme: 'amoled', hapticsEnabled: false, avatarColor: '#0ea5e9' },
      });
      expect(prof.statusCode).toBe(200);
      expect(
        prof.json<{ user: { name: string; theme: string; hapticsEnabled: boolean } }>().user,
      ).toMatchObject({
        name: 'Иван',
        theme: 'amoled',
        hapticsEnabled: false,
      });

      // Change password using cookie1 -> cookie2 is revoked, cookie1 stays active
      const pw = await h.app.inject({
        method: 'POST',
        url: '/api/profile/password',
        headers: { cookie: cookie1 },
        payload: { currentPassword: 'Password123!', newPassword: 'NewStrongPassword9!' },
      });
      expect(pw.statusCode).toBe(200);

      const device2Check = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie2 },
      });
      expect(device2Check.statusCode).toBe(401);

      const device1Check = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie1 },
      });
      expect(device1Check.statusCode).toBe(200);

      // Logout all devices revokes cookie1 too
      const logoutAll = await h.app.inject({
        method: 'POST',
        url: '/api/auth/logout-all',
        headers: { cookie: cookie1 },
      });
      expect(logoutAll.statusCode).toBe(204);

      const afterLogout = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie1 },
      });
      expect(afterLogout.statusCode).toBe(401);
    } finally {
      await h.close();
    }
  });

  it('allows changing email with password verification and prevents duplicate partner email', async () => {
    const h = await createTestHarness();
    try {
      const cookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

      // Wrong password rejected
      const wrongPw = await h.app.inject({
        method: 'POST',
        url: '/api/profile/email',
        headers: { cookie },
        payload: { newEmail: 'new-vanya@example.com', currentPassword: 'WrongPassword!' },
      });
      expect(wrongPw.statusCode).toBe(400);

      // Partner's email rejected with 409
      const duplicate = await h.app.inject({
        method: 'POST',
        url: '/api/profile/email',
        headers: { cookie },
        payload: { newEmail: 'tanya@tanyavanya.ru', currentPassword: 'Password123!' },
      });
      expect(duplicate.statusCode).toBe(409);

      // Valid change succeeds and normalizes case
      const ok = await h.app.inject({
        method: 'POST',
        url: '/api/profile/email',
        headers: { cookie },
        payload: { newEmail: '  NewVanya@Example.COM ', currentPassword: 'Password123!' },
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.json<{ user: { email: string } }>().user.email).toBe('newvanya@example.com');

      // Login works with new email, fails with old email
      const oldLogin = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      expect(oldLogin.statusCode).toBe(401);

      const newLogin = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'newvanya@example.com', password: 'Password123!' },
      });
      expect(newLogin.statusCode).toBe(200);
    } finally {
      await h.close();
    }
  });

  it('rate-limits login per email across rotating IPs and rate-limits profile password checks', async () => {
    const h = await createTestHarness(true);
    try {
      // 5 failed attempts against the same email from 5 DIFFERENT IPs
      for (let i = 0; i < 5; i++) {
        const res = await h.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          remoteAddress: `10.1.0.${i + 1}`,
          payload: { email: 'vanya@tanyavanya.ru', password: 'WrongPassword!' },
        });
        expect(res.statusCode).toBe(401);
      }

      // 6th attempt from yet another IP is blocked because email limit was hit
      const blockedByEmail = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '10.1.0.99',
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      expect(blockedByEmail.statusCode).toBe(429);

      // Unknown email still returns 401 cleanly (constant-time dummy Argon2 check)
      const unknown = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '10.2.0.1',
        payload: { email: 'nobody@example.com', password: 'Password123!' },
      });
      expect(unknown.statusCode).toBe(401);

      // Profile password check rate-limit on /api/profile/email
      const tanyaCookie = await h.loginAs('tanya@tanyavanya.ru', 'Password456!', '10.3.0.1');
      for (let i = 0; i < 5; i++) {
        const bad = await h.app.inject({
          method: 'POST',
          url: '/api/profile/email',
          headers: { cookie: tanyaCookie },
          payload: { newEmail: 'tanya2@example.com', currentPassword: 'Wrong!' },
        });
        expect(bad.statusCode).toBe(400);
      }
      const lockedProfile = await h.app.inject({
        method: 'POST',
        url: '/api/profile/email',
        headers: { cookie: tanyaCookie },
        payload: { newEmail: 'tanya2@example.com', currentPassword: 'Password456!' },
      });
      expect(lockedProfile.statusCode).toBe(429);
    } finally {
      await h.close();
    }
  });

  it('lists active devices, revokes individual sessions, prevents cross-user revocation, and revokes others on email change', async () => {
    const h = await createTestHarness(true);
    try {
      const login1 = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1' },
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      const cookie1 = String(login1.headers['set-cookie']).split(';')[0] ?? '';

      const login2 = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0.0.0' },
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      const cookie2 = String(login2.headers['set-cookie']).split(';')[0] ?? '';

      const tanyaCookie = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

      const listRes = await h.app.inject({
        method: 'GET',
        url: '/api/auth/sessions',
        headers: { cookie: cookie1 },
      });
      expect(listRes.statusCode).toBe(200);
      const { sessions: vanyaSessions } = listRes.json<{
        sessions: Array<{ id: string; userAgent: string; isCurrent: boolean }>;
      }>();
      expect(vanyaSessions).toHaveLength(2);
      expect(vanyaSessions[0]?.isCurrent).toBe(true);
      const otherSession = vanyaSessions.find((s) => !s.isCurrent);
      expect(otherSession).toBeDefined();

      // Tanya CANNOT revoke Vanya's session
      const crossRevoke = await h.app.inject({
        method: 'DELETE',
        url: `/api/auth/sessions/${otherSession!.id}`,
        headers: { cookie: tanyaCookie },
      });
      expect(crossRevoke.statusCode).toBe(404);

      // Vanya revokes his other session
      const revokeRes = await h.app.inject({
        method: 'DELETE',
        url: `/api/auth/sessions/${otherSession!.id}`,
        headers: { cookie: cookie1 },
      });
      expect(revokeRes.statusCode).toBe(204);

      // Revoked session is immediately rejected
      const check2 = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie2 },
      });
      expect(check2.statusCode).toBe(401);

      // Changing email revokes other active sessions
      const cookie3 = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
      const emailChange = await h.app.inject({
        method: 'POST',
        url: '/api/profile/email',
        headers: { cookie: cookie1 },
        payload: { newEmail: 'vanya-secure@example.com', currentPassword: 'Password123!' },
      });
      expect(emailChange.statusCode).toBe(200);

      const check3 = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie3 },
      });
      expect(check3.statusCode).toBe(401);
    } finally {
      await h.close();
    }
  });

  it('enforces strict Origin checks in production for mutating HTTP requests and WebSocket upgrades', async () => {
    const dbCtx = openDatabase(':memory:');
    runMigrations(dbCtx.db);
    await createUserAccount(dbCtx.db, {
      email: 'vanya@tanyavanya.ru',
      name: 'Ваня',
      password: 'Password123!',
    });

    const env = loadEnv({
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://tanyavanya.ru',
      DATABASE_PATH: ':memory:',
      SESSION_TTL_DAYS: '30',
    });

    const app = buildApp({ env, db: dbCtx.db, logger: false });
    try {
      // Cross-origin POST rejected with 403
      const evilPost = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: 'https://evil.example' },
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      expect(evilPost.statusCode).toBe(403);

      // Matching Origin POST succeeds
      const goodPost = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: 'https://tanyavanya.ru' },
        payload: { email: 'vanya@tanyavanya.ru', password: 'Password123!' },
      });
      expect(goodPost.statusCode).toBe(200);
      const cookie = String(goodPost.headers['set-cookie']).split(';')[0] ?? '';

      // Cross-origin WebSocket upgrade rejected with 403
      const address = await app.listen({ host: '127.0.0.1', port: 0 });
      const wsUrl = address.replace(/^http/, 'ws') + '/api/ws';

      const evilWsStatus = await new Promise<number>((resolve, reject) => {
        const ws = new WebSocket(wsUrl, {
          headers: { origin: 'https://evil.example', cookie },
        });
        ws.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
        ws.once('open', () => {
          ws.close();
          resolve(101);
        });
        ws.once('error', (err) => reject(err));
      });
      expect(evilWsStatus).toBe(403);

      // Matching Origin WebSocket upgrade succeeds
      const goodWsOpened = await new Promise<boolean>((resolve, reject) => {
        const ws = new WebSocket(wsUrl, {
          headers: { origin: 'https://tanyavanya.ru', cookie },
        });
        ws.once('open', () => {
          ws.close();
          resolve(true);
        });
        ws.once('unexpected-response', (_req, res) =>
          reject(new Error(`Unexpected status ${res.statusCode}`)),
        );
        ws.once('error', (err) => reject(err));
      });
      expect(goodWsOpened).toBe(true);
    } finally {
      await app.close();
      dbCtx.close();
    }
  });

  it('disconnects active WebSocket connections with 4401 when their session is revoked', async () => {
    const h = await createTestHarness(true);
    try {
      const address = await h.app.listen({ host: '127.0.0.1', port: 0 });
      const wsUrl = address.replace(/^http/, 'ws') + '/api/ws';

      const cookie1 = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
      const cookie2 = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

      const openWs = (cookie: string) =>
        new Promise<WebSocket>((resolve, reject) => {
          const ws = new WebSocket(wsUrl, { headers: { cookie } });
          ws.once('open', () => resolve(ws));
          ws.once('error', reject);
        });

      const ws1 = await openWs(cookie1);
      const ws2 = await openWs(cookie2);

      const ws2Closed = new Promise<number>((resolve) => {
        ws2.once('close', (code) => resolve(code));
      });

      // Find session 2 from session 1's device list and revoke it
      const listRes = await h.app.inject({
        method: 'GET',
        url: '/api/auth/sessions',
        headers: { cookie: cookie1 },
      });
      const list = listRes.json<{ sessions: { id: string; isCurrent: boolean }[] }>().sessions;
      const otherSession = list.find((s) => !s.isCurrent);
      expect(otherSession).toBeDefined();

      const revokeRes = await h.app.inject({
        method: 'DELETE',
        url: `/api/auth/sessions/${otherSession!.id}`,
        headers: { cookie: cookie1 },
      });
      expect(revokeRes.statusCode).toBe(204);

      expect(await ws2Closed).toBe(4401);
      expect(ws1.readyState).toBe(WebSocket.OPEN);

      ws1.close();
    } finally {
      await h.close();
    }
  });

  it('caps tracked keys in LoginRateLimiter under distributed floods', () => {
    let clock = 1_000_000;
    const limiter = new LoginRateLimiter({
      maxAttempts: 3,
      windowMs: 60_000,
      maxKeys: 5,
      now: () => clock,
    });

    for (let i = 0; i < 12; i++) {
      limiter.recordAttempt(`ip:10.0.0.${i}`);
      clock += 10;
    }

    // Oldest key (ip:10.0.0.0) was evicted; newest keys remain tracked
    expect(limiter.check('ip:10.0.0.0').remaining).toBe(3);
    expect(limiter.check('ip:10.0.0.11').remaining).toBe(2);
  });
});
