import { describe, expect, it } from 'vitest';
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
});
