import { type MeResponse, type PasskeysResponse } from '@budget/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pushSubscriptions, webauthnCredentials } from '../db/schema.js';
import { createTestHarness, type TestHarness } from './test-helpers.js';

describe('Security API: 4-digit PIN & WebAuthn Passkeys (v1.21.0)', () => {
  let harness: TestHarness;
  let vanyaCookie: string;
  let tanyaCookie: string;

  beforeEach(async () => {
    harness = await createTestHarness();
    vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');
  });

  afterEach(async () => {
    await harness.close();
  });

  it('sets, verifies, locks out after 5 wrong attempts (revoking session & push), and removes 4-digit PIN', async () => {
    // Initially no PIN and no passkeys
    const me0 = (
      await harness.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: vanyaCookie },
      })
    ).json() as MeResponse;
    expect(me0.user.hasPin).toBe(false);
    expect(me0.user.passkeyCount).toBe(0);

    // Register a push subscription on Vanya's current session so we can assert PIN_LOCKOUT cleans it up
    const subRes = await harness.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanyaCookie },
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/pin-lockout-test-sub',
        keys: { p256dh: 'test-p256dh-key-123456', auth: 'test-auth-key-123456' },
      },
    });
    expect(subRes.statusCode).toBe(201);

    // Invalid PIN format rejected
    const badFormatRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/pin',
      headers: { cookie: vanyaCookie },
      payload: { pin: '12ab', currentPassword: 'Password123!' },
    });
    expect(badFormatRes.statusCode).toBe(400);

    // Wrong current password rejected
    const badPassRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/pin',
      headers: { cookie: vanyaCookie },
      payload: { pin: '2580', currentPassword: 'WrongPassword!' },
    });
    expect(badPassRes.statusCode).toBe(401);

    // Set PIN with valid password
    const setRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/pin',
      headers: { cookie: vanyaCookie },
      payload: { pin: '2580', currentPassword: 'Password123!' },
    });
    expect(setRes.statusCode).toBe(200);
    expect((setRes.json() as { user: MeResponse['user'] }).user.hasPin).toBe(true);

    // Verify correct PIN
    const okRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/pin/verify',
      headers: { cookie: vanyaCookie },
      payload: { pin: '2580' },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json()).toEqual({ ok: true });

    // 4 wrong attempts -> INVALID_PIN with decreasing remainingAttempts
    for (let i = 1; i <= 4; i++) {
      const failRes = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/pin/verify',
        headers: { cookie: vanyaCookie },
        payload: { pin: '0000' },
      });
      expect(failRes.statusCode).toBe(401);
      const body = failRes.json() as { code: string; remainingAttempts: number };
      expect(body.code).toBe('INVALID_PIN');
      expect(body.remainingAttempts).toBe(5 - i);
    }

    // 5th wrong attempt -> PIN_LOCKOUT, session deleted, and session push subscription purged
    const lockoutRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/pin/verify',
      headers: { cookie: vanyaCookie },
      payload: { pin: '0000' },
    });
    expect(lockoutRes.statusCode).toBe(401);
    expect((lockoutRes.json() as { code: string }).code).toBe('PIN_LOCKOUT');

    const afterLockoutMe = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: vanyaCookie },
    });
    expect(afterLockoutMe.statusCode).toBe(401);

    const remainingSubs = harness.dbCtx.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, me0.user.id))
      .all();
    expect(remainingSubs).toHaveLength(0);

    // Re-login with password and remove PIN
    const freshCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const delRes = await harness.app.inject({
      method: 'DELETE',
      url: '/api/auth/pin',
      headers: { cookie: freshCookie },
      payload: { currentPassword: 'Password123!' },
    });
    expect(delRes.statusCode).toBe(200);
    expect((delRes.json() as { user: MeResponse['user'] }).user.hasPin).toBe(false);
  });

  it('requires password for passkey registration, isolates challenges/users, and revokes push on password change', async () => {
    // Registration options reject missing or wrong password
    const noPassReg = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/options',
      headers: { cookie: vanyaCookie },
      payload: {},
    });
    expect(noPassReg.statusCode).toBe(400);

    const wrongPassReg = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/options',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'WrongPassword!' },
    });
    expect(wrongPassReg.statusCode).toBe(401);

    // Registration options succeed with valid password
    const regOptRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/options',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'Password123!' },
    });
    expect(regOptRes.statusCode).toBe(200);
    const regOpt = regOptRes.json() as {
      challengeId: string;
      options: {
        rp: { id: string };
        challenge: string;
        authenticatorSelection?: { userVerification?: string };
      };
    };
    expect(regOpt.options.rp.id).toBe('tanyavanya.ru');
    expect(regOpt.options.authenticatorSelection?.userVerification).toBe('required');

    // First verify attempt with bogus attestation fails AND consumes the challenge
    const badVerify1 = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/verify',
      headers: { cookie: vanyaCookie },
      payload: { challengeId: regOpt.challengeId, response: {} },
    });
    expect(badVerify1.statusCode).toBe(400);

    // Replay of the same challengeId fails immediately with expired/consumed challenge error
    const replayRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/verify',
      headers: { cookie: vanyaCookie },
      payload: { challengeId: regOpt.challengeId, response: {} },
    });
    expect(replayRes.statusCode).toBe(400);
    expect((replayRes.json() as { error: string }).error).toContain('истекла');

    // Public login options work without auth
    const loginOptRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/login/options',
    });
    expect(loginOptRes.statusCode).toBe(200);
    const loginOpt = loginOptRes.json() as { challengeId: string; options: { rpId: string } };
    expect(loginOpt.options.rpId).toBe('tanyavanya.ru');

    // Unknown credential on login verify -> 401 with PASSKEY_NOT_FOUND code
    const unknownLoginRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/login/verify',
      payload: { challengeId: loginOpt.challengeId, response: { id: 'non-existent-cred' } },
    });
    expect(unknownLoginRes.statusCode).toBe(401);
    expect((unknownLoginRes.json() as { code?: string }).code).toBe('PASSKEY_NOT_FOUND');

    // Unlock options fail when user has no passkeys
    const noUnlockRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/unlock/options',
      headers: { cookie: vanyaCookie },
    });
    expect(noUnlockRes.statusCode).toBe(400);

    // Seed a credential for Vanya and verify list, rename, cross-user isolation, unlock options, and delete
    const meVanya = (
      await harness.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: vanyaCookie },
      })
    ).json() as MeResponse;

    const ts = harness.getTime();
    harness.dbCtx.db
      .insert(webauthnCredentials)
      .values({
        id: 'pk_test_1',
        userId: meVanya.user.id,
        credentialId: 'cred-vanya-1',
        publicKey: Buffer.from([1, 2, 3, 4]).toString('base64'),
        counter: 0,
        transports: JSON.stringify(['internal']),
        deviceType: 'multiDevice',
        backedUp: true,
        deviceName: 'iPhone · Safari',
        createdAt: ts,
        lastUsedAt: ts,
      })
      .run();

    const listRes = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/passkeys',
      headers: { cookie: vanyaCookie },
    });
    expect(listRes.statusCode).toBe(200);
    expect((listRes.json() as PasskeysResponse).passkeys).toHaveLength(1);

    // Unlock options now include only Vanya's credential
    const unlockOptRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/unlock/options',
      headers: { cookie: vanyaCookie },
    });
    expect(unlockOptRes.statusCode).toBe(200);
    const unlockOpt = unlockOptRes.json() as {
      options: { allowCredentials?: Array<{ id: string }> };
    };
    expect(unlockOpt.options.allowCredentials?.map((c) => c.id)).toEqual(['cred-vanya-1']);

    // Tanya cannot rename or delete Vanya's passkey
    const tanyaRename = await harness.app.inject({
      method: 'PATCH',
      url: '/api/auth/passkeys/pk_test_1',
      headers: { cookie: tanyaCookie },
      payload: { deviceName: 'Hack' },
    });
    expect(tanyaRename.statusCode).toBe(404);

    const tanyaDel = await harness.app.inject({
      method: 'DELETE',
      url: '/api/auth/passkeys/pk_test_1',
      headers: { cookie: tanyaCookie },
    });
    expect(tanyaDel.statusCode).toBe(404);

    // Vanya renames and then deletes his passkey
    const renameRes = await harness.app.inject({
      method: 'PATCH',
      url: '/api/auth/passkeys/pk_test_1',
      headers: { cookie: vanyaCookie },
      payload: { deviceName: 'Galaxy A55 Вани' },
    });
    expect(renameRes.statusCode).toBe(200);
    expect((renameRes.json() as { passkey: { deviceName: string } }).passkey.deviceName).toBe(
      'Galaxy A55 Вани',
    );

    const delKeyRes = await harness.app.inject({
      method: 'DELETE',
      url: '/api/auth/passkeys/pk_test_1',
      headers: { cookie: vanyaCookie },
    });
    expect(delKeyRes.statusCode).toBe(200);
    expect((delKeyRes.json() as { user: MeResponse['user'] }).user.passkeyCount).toBe(0);

    // Changing password revokes push subscriptions belonging to other sessions while keeping current session's push
    const secondDeviceCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    await harness.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanyaCookie },
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/current-device-sub',
        keys: { p256dh: 'cur-p256dh-123456', auth: 'cur-auth-123456' },
      },
    });
    await harness.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: secondDeviceCookie },
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/other-device-sub',
        keys: { p256dh: 'oth-p256dh-123456', auth: 'oth-auth-123456' },
      },
    });

    const changePwRes = await harness.app.inject({
      method: 'POST',
      url: '/api/profile/password',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'Password123!', newPassword: 'NewPassword789!' },
    });
    expect(changePwRes.statusCode).toBe(200);

    const subsAfterPw = harness.dbCtx.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, meVanya.user.id))
      .all();
    expect(subsAfterPw).toHaveLength(1);
    expect(subsAfterPw[0]?.endpoint).toBe('https://fcm.googleapis.com/fcm/send/current-device-sub');
  });

  it('enforces passkeyLoginOptionsLimiter, isolates authChallenges from login floods, shares profilePasswordRateLimiter, revokes push on email change, and rate-limits unlock/verify', async () => {
    // 1. Shared profilePasswordRateLimiter across /api/profile/password, /api/auth/pin, and /api/auth/passkeys/register/options
    const bad1 = await harness.app.inject({
      method: 'POST',
      url: '/api/profile/password',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'WrongPass1!', newPassword: 'NewPassword123!' },
    });
    expect(bad1.statusCode).toBe(400);

    const bad2 = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/pin',
      headers: { cookie: vanyaCookie },
      payload: { pin: '1234', currentPassword: 'WrongPass2!' },
    });
    expect(bad2.statusCode).toBe(401);

    const bad3 = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/options',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'WrongPass3!' },
    });
    expect(bad3.statusCode).toBe(401);

    const bad4 = await harness.app.inject({
      method: 'POST',
      url: '/api/profile/email',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'WrongPass4!', newEmail: 'new-vanya@tanyavanya.ru' },
    });
    expect(bad4.statusCode).toBe(400);

    const bad5 = await harness.app.inject({
      method: 'DELETE',
      url: '/api/auth/pin',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'WrongPass5!' },
    });
    expect(bad5.statusCode).toBe(401);

    // 6th attempt on ANY password-protected endpoint returns 429 + Retry-After
    const blocked = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/options',
      headers: { cookie: vanyaCookie },
      payload: { currentPassword: 'Password123!' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();

    // 2. Challenge pool isolation: 120 unauthenticated login/options from distinct IPs do NOT evict Tanya's auth challenge
    const tanyaReg = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/options',
      headers: { cookie: tanyaCookie },
      payload: { currentPassword: 'Password456!' },
    });
    expect(tanyaReg.statusCode).toBe(200);
    const tanyaChallengeId = (tanyaReg.json() as { challengeId: string }).challengeId;

    for (let i = 0; i < 120; i++) {
      const flood = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/passkeys/login/options',
        remoteAddress: `10.0.${Math.floor(i / 20)}.${(i % 20) + 1}`,
      });
      expect(flood.statusCode).toBe(200);
    }

    // Tanya's challenge is STILL present (fails attestation check, NOT "истекла")
    const tanyaVerify = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/verify',
      headers: { cookie: tanyaCookie },
      payload: { challengeId: tanyaChallengeId, response: {} },
    });
    expect(tanyaVerify.statusCode).toBe(400);
    expect((tanyaVerify.json() as { error: string }).error).not.toContain('истекла');

    // 3. passkeyLoginOptionsLimiter caps single IP at 20 requests per 5 min
    for (let i = 0; i < 20; i++) {
      const okOpt = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/passkeys/login/options',
        remoteAddress: '192.168.55.10',
      });
      expect(okOpt.statusCode).toBe(200);
    }
    const cappedOpt = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/login/options',
      remoteAddress: '192.168.55.10',
    });
    expect(cappedOpt.statusCode).toBe(429);
    expect(cappedOpt.headers['retry-after']).toBeDefined();

    // 4. Email change revokes push subscriptions on other sessions while keeping current session's push
    const tanyaMe = (
      await harness.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: tanyaCookie },
      })
    ).json() as MeResponse;
    const tanyaSecondCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');
    await harness.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanyaCookie },
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/tanya-keep-sub',
        keys: { p256dh: 'tanya-cur-p256dh-1234', auth: 'tanya-cur-auth-1234' },
      },
    });
    await harness.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanyaSecondCookie },
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/tanya-drop-sub',
        keys: { p256dh: 'tanya-oth-p256dh-1234', auth: 'tanya-oth-auth-1234' },
      },
    });

    const emailRes = await harness.app.inject({
      method: 'POST',
      url: '/api/profile/email',
      headers: { cookie: tanyaCookie },
      payload: { currentPassword: 'Password456!', newEmail: 'tanya.new@tanyavanya.ru' },
    });
    expect(emailRes.statusCode).toBe(200);

    const tanyaSubs = harness.dbCtx.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, tanyaMe.user.id))
      .all();
    expect(tanyaSubs).toHaveLength(1);
    expect(tanyaSubs[0]?.endpoint).toBe('https://fcm.googleapis.com/fcm/send/tanya-keep-sub');

    // 5. passkeyUnlockLimiter blocks after 10 failed unlock verifications on the same session
    const ts = harness.getTime();
    harness.dbCtx.db
      .insert(webauthnCredentials)
      .values({
        id: 'pk_tanya_unlock',
        userId: tanyaMe.user.id,
        credentialId: 'cred-tanya-unlock',
        publicKey: Buffer.from([5, 6, 7, 8]).toString('base64'),
        counter: 0,
        transports: JSON.stringify(['internal']),
        deviceType: 'multiDevice',
        backedUp: true,
        deviceName: 'iPhone Тани',
        createdAt: ts,
        lastUsedAt: ts,
      })
      .run();

    for (let i = 0; i < 10; i++) {
      const optRes = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/passkeys/unlock/options',
        headers: { cookie: tanyaCookie },
      });
      expect(optRes.statusCode).toBe(200);
      const { challengeId } = optRes.json() as { challengeId: string };
      const failUnlock = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/passkeys/unlock/verify',
        headers: { cookie: tanyaCookie },
        payload: { challengeId, response: { id: 'wrong-key-id' } },
      });
      expect(failUnlock.statusCode).toBe(403);
    }

    const opt11 = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/unlock/options',
      headers: { cookie: tanyaCookie },
    });
    const { challengeId: ch11 } = opt11.json() as { challengeId: string };
    const blockedUnlock = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/unlock/verify',
      headers: { cookie: tanyaCookie },
      payload: { challengeId: ch11, response: { id: 'cred-tanya-unlock' } },
    });
    expect(blockedUnlock.statusCode).toBe(429);
    expect(blockedUnlock.headers['retry-after']).toBeDefined();

    // 6. globalLoginRateLimiter triggers after 20 failed passkeys/login/verify attempts across distinct IPs
    for (let i = 0; i < 20; i++) {
      const ip = `172.16.0.${i + 1}`;
      const opt = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/passkeys/login/options',
        remoteAddress: ip,
      });
      expect(opt.statusCode).toBe(200);
      const { challengeId } = opt.json() as { challengeId: string };
      const fail = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/passkeys/login/verify',
        remoteAddress: ip,
        payload: { challengeId, response: { id: 'unknown-cred' } },
      });
      expect(fail.statusCode).toBe(401);
    }

    const globalBlocked = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/login/options',
      remoteAddress: '172.16.0.250',
    });
    expect(globalBlocked.statusCode).toBe(429);
    expect(globalBlocked.headers['retry-after']).toBeDefined();
  });
});
