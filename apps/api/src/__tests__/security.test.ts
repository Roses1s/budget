import { type MeResponse, type PasskeysResponse } from '@budget/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { webauthnCredentials } from '../db/schema.js';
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

  it('sets, verifies, locks out after 5 wrong attempts, and removes 4-digit PIN', async () => {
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

    // 5th wrong attempt -> PIN_LOCKOUT and session is invalidated in DB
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

  it('generates single-use WebAuthn challenges and isolates passkey management per user', async () => {
    // Registration options contain RP ID from APP_ORIGIN and require user verification
    const regOptRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/register/options',
      headers: { cookie: vanyaCookie },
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

    // Unknown credential on login verify -> 401
    const unknownLoginRes = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/passkeys/login/verify',
      payload: { challengeId: loginOpt.challengeId, response: { id: 'non-existent-cred' } },
    });
    expect(unknownLoginRes.statusCode).toBe(401);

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
  });
});
