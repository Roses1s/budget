import {
  GAMES_NUDGE_COOLDOWN_MS,
  type GamesAttentionResponse,
  type GamesHistoryResponse,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { openDatabase } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { gameMatches, users } from '../db/schema.js';
import { loadEnv } from '../env.js';
import { type PushPayload, type PushTransport } from '../push/service.js';
import { createUserAccount } from '../services/users.js';

async function setupLobbyHarness(withPush = true) {
  let currentTime = Date.UTC(2026, 11, 15, 10, 0, 0); // 13:00 MSK (daytime)
  const sentPayloads: PushPayload[] = [];

  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    SESSION_TTL_DAYS: '30',
    ...(withPush
      ? {
          VAPID_PUBLIC_KEY:
            'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
          VAPID_PRIVATE_KEY: 'test-private-key-value-for-unit-tests',
          VAPID_SUBJECT: 'mailto:test@tanyavanya.ru',
        }
      : {}),
  });

  const dbCtx = openDatabase(':memory:');
  runMigrations(dbCtx.db);

  await createUserAccount(dbCtx.db, {
    email: 'vanya@tanyavanya.ru',
    name: 'Ваня',
    password: 'Password123!',
    avatarColor: '#2563eb',
  });
  await createUserAccount(dbCtx.db, {
    email: 'tanya@tanyavanya.ru',
    name: 'Таня',
    password: 'Password456!',
    avatarColor: '#db2777',
  });

  const allUsers = dbCtx.db.select().from(users).all();
  const vanyaUser = allUsers.find((u) => u.email === 'vanya@tanyavanya.ru')!;
  const tanyaUser = allUsers.find((u) => u.email === 'tanya@tanyavanya.ru')!;

  const transport: PushTransport | undefined = withPush
    ? async (_target, payload) => {
        sentPayloads.push(payload);
      }
    : undefined;

  const app = buildApp({
    env,
    db: dbCtx.db,
    pushTransport: transport,
    logger: false,
    now: () => currentTime,
  });

  const loginAs = async (email: string, password: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
    });
    const setCookie = res.headers['set-cookie'];
    const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    return (raw ?? '').split(';')[0]!;
  };

  return {
    app,
    db: dbCtx.db,
    vanyaUser,
    tanyaUser,
    sentPayloads,
    setTime: (ts: number) => {
      currentTime = ts;
    },
    advanceTime: (ms: number) => {
      currentTime += ms;
    },
    getTime: () => currentTime,
    loginAs,
    close: async () => {
      await app.close();
      dbCtx.sqlite.close();
    },
  };
}

describe('Games lobby v1.24.0: waiting list, nudge, unclaimed prizes & history/achievements', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  it('returns wager on pendingItems, waitingItems, unclaimedPrizes, and enforces nudge cooldown & quiet hours', async () => {
    const h = await setupLobbyHarness(true);
    closers.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Subscribe Tanya to push so nudge delivery is observable
    const subRes = await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: {
        endpoint: 'https://web.push.apple.com/tanya-sub',
        keys: {
          p256dh:
            'BL9w6fM4S2P1zQ5_xX0qT8y7uN3cW9rE2vB5kL1mP4sH6jD8fG0hJ2kL4mN6pQ8rS0tU2vW4xY6zA8bC0dE2fG4',
          auth: 'mN9pQ2rS5tU8vW1xY4zA7b',
        },
      },
    });
    expect(subRes.statusCode).toBe(201);

    // Create a PvP gomoku match with a wager and let Vanya make the first move
    const createRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11, wager: 'Кофе в постель' },
    });
    expect(createRes.statusCode).toBe(201);
    const matchId = createRes.json().match.id as string;

    // On Vanya's own turn, nudge is rejected (409)
    const selfNudge = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(selfNudge.statusCode).toBe(409);

    // Vanya plays -> now waiting for Tanya
    h.advanceTime(60_000);
    const moveRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/move`,
      headers: { cookie: vanya },
      payload: { x: 5, y: 5 },
    });
    expect(moveRes.statusCode).toBe(200);
    const moveUpdatedAt = h.getTime();

    // Seed an unclaimed winning PvP match for Vanya
    h.db
      .insert(gameMatches)
      .values({
        id: 'gm_unclaimed_1',
        gameId: 'gomoku',
        mode: 'pvp',
        status: 'finished',
        player1Id: h.vanyaUser.id,
        player2Id: h.tanyaUser.id,
        turnPlayer: 'p2',
        winnerRole: 'p1',
        stateJson: JSON.stringify({
          boardSize: 11,
          board: Array.from({ length: 11 }, () => Array.from({ length: 11 }, () => 0)),
          botDifficulty: null,
          moveCount: 9,
          lastMove: null,
          winningLine: null,
          winnerSymbol: 1,
          isDraw: false,
          wager: 'Массаж 15 минут',
        }),
        createdAt: moveUpdatedAt - 10_000,
        updatedAt: moveUpdatedAt - 5_000,
        finishedAt: moveUpdatedAt - 5_000,
      })
      .run();

    // Check Tanya's attention: sees pending item with wager
    const tanyaAtt = (
      await h.app.inject({ method: 'GET', url: '/api/games/attention', headers: { cookie: tanya } })
    ).json() as GamesAttentionResponse;
    expect(tanyaAtt.pendingItems).toHaveLength(1);
    expect(tanyaAtt.pendingItems[0]?.wager).toBe('Кофе в постель');
    expect(tanyaAtt.unclaimedPrizes).toHaveLength(0);

    // Check Vanya's attention: sees waiting item & unclaimed prize
    const vanyaAtt = (
      await h.app.inject({ method: 'GET', url: '/api/games/attention', headers: { cookie: vanya } })
    ).json() as GamesAttentionResponse;
    expect(vanyaAtt.waitingItems).toHaveLength(1);
    expect(vanyaAtt.waitingItems[0]?.matchId).toBe(matchId);
    expect(vanyaAtt.waitingItems[0]?.nextNudgeAt).toBeNull();
    expect(vanyaAtt.unclaimedPrizes).toHaveLength(1);
    expect(vanyaAtt.unclaimedPrizes[0]?.wager).toBe('Массаж 15 минут');

    // Claiming the prize clears unclaimedPrizes
    const claimRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches/gm_unclaimed_1/claim-wager',
      headers: { cookie: vanya },
    });
    expect(claimRes.statusCode).toBe(201);
    const afterClaim = (
      await h.app.inject({ method: 'GET', url: '/api/games/attention', headers: { cookie: vanya } })
    ).json() as GamesAttentionResponse;
    expect(afterClaim.unclaimedPrizes).toHaveLength(0);

    // Quiet hours (22:00 MSK = 19:00 UTC): returns sent=false without burning cooldown
    h.setTime(Date.UTC(2026, 11, 15, 19, 0, 0));
    const quietRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(quietRes.statusCode).toBe(200);
    expect(quietRes.json()).toMatchObject({ ok: true, sent: false, reason: 'quiet_hours' });

    // Next morning 11:00 MSK = 08:00 UTC: nudge succeeds, push sent, updatedAt preserved
    const nudgeTs = Date.UTC(2026, 11, 16, 8, 0, 0);
    h.setTime(nudgeTs);
    const okRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json()).toEqual({
      ok: true,
      sent: true,
      lastNudgeAt: nudgeTs,
      nextNudgeAt: nudgeTs + GAMES_NUDGE_COOLDOWN_MS,
    });
    await new Promise((r) => setTimeout(r, 25));
    expect(h.sentPayloads.length).toBeGreaterThanOrEqual(1);
    expect(h.sentPayloads.at(-1)?.body).toContain('Ваня ждёт твой ход');

    const rowAfterNudge = h.db
      .select({ updatedAt: gameMatches.updatedAt })
      .from(gameMatches)
      .where(eq(gameMatches.id, matchId))
      .get();
    expect(rowAfterNudge?.updatedAt).toBe(moveUpdatedAt);

    // Immediate second nudge -> 429
    h.advanceTime(10 * 60_000);
    const blockedRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(blockedRes.statusCode).toBe(429);

    // After 3 hours cooldown -> succeeds again
    h.setTime(nudgeTs + GAMES_NUDGE_COOLDOWN_MS + 1000);
    const okAgain = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(okAgain.statusCode).toBe(200);
    expect(okAgain.json().sent).toBe(true);

    // Partner moves & Vanya moves again -> cooldown resets immediately for the new turn
    h.advanceTime(60_000);
    await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/move`,
      headers: { cookie: tanya },
      payload: { x: 5, y: 6 },
    });
    h.advanceTime(60_000);
    await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/move`,
      headers: { cookie: vanya },
      payload: { x: 6, y: 5 },
    });
    const resetRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.json().sent).toBe(true);
  });

  it('returns push_disabled when VAPID is not configured', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    const createRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    const matchId = createRes.json().match.id as string;
    await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/move`,
      headers: { cookie: vanya },
      payload: { x: 0, y: 0 },
    });

    const nudgeRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(nudgeRes.statusCode).toBe(200);
    expect(nudgeRes.json()).toMatchObject({ ok: true, sent: false, reason: 'push_disabled' });
  });

  it('computes history filters, monthly cups, records, and achievements', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    const nov1 = Date.UTC(2026, 10, 10, 20, 30, 0); // 23:30 MSK -> night_owl
    const dec1 = Date.UTC(2026, 11, 2, 10, 0, 0);
    const dec2 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const dec3 = Date.UTC(2026, 11, 8, 10, 0, 0);
    const dec4 = Date.UTC(2026, 11, 12, 10, 0, 0);

    const makeRow = (
      id: string,
      gameId: string,
      winnerRole: 'p1' | 'p2' | null,
      ts: number,
      state: Record<string, unknown>,
    ) => ({
      id,
      gameId,
      mode: 'pvp',
      status: 'finished',
      player1Id: h.vanyaUser.id,
      player2Id: h.tanyaUser.id,
      turnPlayer: 'p1',
      winnerRole,
      stateJson: JSON.stringify(state),
      createdAt: ts - 1000,
      updatedAt: ts,
      finishedAt: ts,
    });

    h.db
      .insert(gameMatches)
      .values([
        makeRow('m1', 'gomoku', 'p1', nov1, {
          boardSize: 11,
          moveCount: 15,
          wager: 'Кофе',
          wagerCouponId: 'cpn_1',
        }),
        makeRow('m2', 'battleship', 'p1', dec1, {
          moveCount: 4,
          wager: 'Ужин',
          p1: { ready: true, ships: [], shotsReceived: [] },
          p2: {
            ready: true,
            ships: [],
            shotsReceived: [
              { x: 0, y: 0, result: 'hit' },
              { x: 1, y: 0, result: 'sunk' },
              { x: 2, y: 0, result: 'miss' },
              { x: 3, y: 0, result: 'miss', auto: true },
            ],
          },
        }),
        makeRow('m3', 'uno-deluxe', 'p1', dec2, {
          moveCount: 22,
          wager: 'Десерт',
          stats: {
            p1: { cardsPlayed: 10, cardsDrawn: 2, actionsPlayed: 3, unoCatches: 1 },
            p2: { cardsPlayed: 9, cardsDrawn: 5, actionsPlayed: 1, unoCatches: 0 },
            maxStack: 4,
          },
        }),
        makeRow('m4', 'quiz', 'p2', dec3, {
          mode: 'sync',
          percent: 100,
          wager: 'Фильм',
        }),
        makeRow('m5', 'quiz', 'p1', dec4, {
          mode: 'sync',
          percent: 60,
          wager: 'Массаж',
        }),
      ])
      .run();

    const allRes = (
      await h.app.inject({ method: 'GET', url: '/api/games/history', headers: { cookie: vanya } })
    ).json() as GamesHistoryResponse;

    expect(allRes.recent).toHaveLength(5);
    expect(allRes.recent[0]?.matchId).toBe('m5');
    expect(allRes.records.bestStreak).toEqual({ name: 'Ваня', count: 3 });
    expect(allRes.records.couponsClaimed).toBe(1);
    expect(allRes.records.wagerMatches).toBe(5);
    expect(allRes.records.quizAvgSyncPercent).toBe(80);
    expect(allRes.records.quizSyncCount).toBe(2);

    expect(allRes.monthlyCups).toHaveLength(2);
    expect(allRes.monthlyCups[0]).toMatchObject({
      month: '2026-12',
      myWins: 3,
      partnerWins: 1,
      leader: 'me',
      isCurrentMonth: true,
    });
    expect(allRes.monthlyCups[1]).toMatchObject({
      month: '2026-11',
      myWins: 1,
      partnerWins: 0,
      leader: 'me',
      isCurrentMonth: false,
    });

    const unlocked = new Set(allRes.achievements.filter((a) => a.unlocked).map((a) => a.id));
    expect(unlocked).toEqual(
      new Set([
        'first_match',
        'first_coupon',
        'all_games',
        'streak_3',
        'telepaths',
        'sniper',
        'uno_master',
        'strategist',
        'night_owl',
        'generous_wager',
      ]),
    );
    expect(allRes.unlockedCount).toBe(10);

    // Filter by game
    const quizOnly = (
      await h.app.inject({
        method: 'GET',
        url: '/api/games/history?game=quiz&wagerOnly=1',
        headers: { cookie: vanya },
      })
    ).json() as GamesHistoryResponse;
    expect(quizOnly.recent.map((r) => r.matchId)).toEqual(['m5', 'm4']);
    expect(quizOnly.totalFiltered).toBe(2);
  });

  it('accepts custom reaction phrases up to 80 chars in UNO and Battleship and rejects longer ones', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    // Create UNO PvP match
    const unoRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'classic' },
    });
    expect(unoRes.statusCode).toBe(201);
    const unoId = (unoRes.json() as { match: { id: string } }).match.id;

    const custom80 = 'А'.repeat(80);
    const unoOk = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: `  ${custom80}  ` },
    });
    expect(unoOk.statusCode).toBe(200);

    const unoTooLong = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'А'.repeat(81) },
    });
    expect(unoTooLong.statusCode).toBe(400);

    // Create Battleship PvP match
    const bsRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/battleship/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'classic' },
    });
    expect(bsRes.statusCode).toBe(201);
    const bsId = (bsRes.json() as { match: { id: string } }).match.id;

    const bsOk = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${bsId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Держись, сейчас прилетит в угол!' },
    });
    expect(bsOk.statusCode).toBe(200);

    const bsTooLong = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${bsId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Б'.repeat(81) },
    });
    expect(bsTooLong.statusCode).toBe(400);
  });

  it('cleans up only caller unfinished bot matches without touching PvP, finished, or partner bot matches', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Vanya: 2 unfinished bot matches + 1 finished bot match + 1 active PvP match
    const b1 = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot_easy', rules: 'classic' },
    });
    const b2 = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot_hard', rules: 'stack' },
    });
    const bFin = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot_easy', rules: 'classic' },
    });
    const bFinId = (bFin.json() as { match: { id: string } }).match.id;
    h.db.update(gameMatches).set({ status: 'finished' }).where(eq(gameMatches.id, bFinId)).run();

    const pvp = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'classic' },
    });
    const pvpId = (pvp.json() as { match: { id: string } }).match.id;

    // Tanya: 1 unfinished bot match (must remain untouched)
    const tanyaBot = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: tanya },
      payload: { mode: 'bot_easy', rules: 'classic' },
    });
    const tanyaBotId = (tanyaBot.json() as { match: { id: string } }).match.id;

    const cleanupRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/bot-matches/cleanup',
      headers: { cookie: vanya },
    });
    expect(cleanupRes.statusCode).toBe(200);
    expect(cleanupRes.json()).toEqual({ ok: true, removedCount: 2 });

    const b1Id = (b1.json() as { match: { id: string } }).match.id;
    const b2Id = (b2.json() as { match: { id: string } }).match.id;
    const statuses = new Map(
      h.db
        .select({ id: gameMatches.id, status: gameMatches.status })
        .from(gameMatches)
        .all()
        .map((r) => [r.id, r.status]),
    );
    expect(statuses.get(b1Id)).toBe('abandoned');
    expect(statuses.get(b2Id)).toBe('abandoned');
    expect(statuses.get(bFinId)).toBe('finished');
    expect(statuses.get(pvpId)).toBe('playing');
    expect(statuses.get(tanyaBotId)).toBe('playing');

    // Second cleanup is a no-op
    const again = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/bot-matches/cleanup',
      headers: { cookie: vanya },
    });
    expect(again.json()).toEqual({ ok: true, removedCount: 0 });
  });

  it('supports quiz custom questions CRUD, usedPrompts tracking, and idempotent rematch resetting wager to null', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // 1. Custom question bank CRUD
    const createdCustom = await h.app.inject({
      method: 'POST',
      url: '/api/games/quiz/custom-questions',
      headers: { cookie: vanya },
      payload: {
        category: 'romance',
        prompt: 'Где мы впервые пили какао зимой?',
        options: ['В парке', 'Дома', 'В кофейне у метро', 'На катке'],
      },
    });
    expect(createdCustom.statusCode).toBe(201);
    const customId = (createdCustom.json() as { item: { id: string } }).item.id;

    // Duplicate (case/whitespace-insensitive) -> 409
    const dupCustom = await h.app.inject({
      method: 'POST',
      url: '/api/games/quiz/custom-questions',
      headers: { cookie: tanya },
      payload: {
        category: 'romance',
        prompt: '  где мы впервые   пили какао зимой? ',
        options: ['А', 'Б'],
      },
    });
    expect(dupCustom.statusCode).toBe(409);

    // List returns saved question to partner as well
    const listCustom = await h.app.inject({
      method: 'GET',
      url: '/api/games/quiz/custom-questions',
      headers: { cookie: tanya },
    });
    expect(listCustom.statusCode).toBe(200);
    expect((listCustom.json() as { items: Array<{ id: string }> }).items).toHaveLength(1);

    // Partner cannot delete Vanya's question -> 403
    const forbiddenDel = await h.app.inject({
      method: 'DELETE',
      url: `/api/games/quiz/custom-questions/${customId}`,
      headers: { cookie: tanya },
    });
    expect(forbiddenDel.statusCode).toBe(403);

    // Author deletes -> 200
    const okDel = await h.app.inject({
      method: 'DELETE',
      url: `/api/games/quiz/custom-questions/${customId}`,
      headers: { cookie: vanya },
    });
    expect(okDel.statusCode).toBe(200);

    // 2. Create quiz with wager, finish it, check usedPrompts and rematch
    const sampleQuestions = [
      { prompt: 'Уникальный вопрос один?', options: ['Да', 'Нет'], correctIndex: 0 },
      { prompt: 'Уникальный вопрос два?', options: ['Да', 'Нет'], correctIndex: 1 },
      { prompt: 'Уникальный вопрос три?', options: ['Да', 'Нет'], correctIndex: 0 },
    ];
    const mRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanya },
      payload: { mode: 'classic', wager: 'Массаж плеч', questions: sampleQuestions },
    });
    expect(mRes.statusCode).toBe(201);
    const matchId = (mRes.json() as { match: { id: string; wager: string } }).match.id;
    expect((mRes.json() as { match: { wager: string } }).match.wager).toBe('Массаж плеч');

    // Rematch while playing -> 409
    const earlyRematch = await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${matchId}/rematch`,
      headers: { cookie: tanya },
      payload: { questions: sampleQuestions },
    });
    expect(earlyRematch.statusCode).toBe(409);

    // Tanya submits answers -> finished
    const subRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${matchId}/submit`,
      headers: { cookie: tanya },
      payload: { answers: [0, 1, 0] },
    });
    expect(subRes.statusCode).toBe(200);

    // usedPrompts contains normalized prompts
    const listRes = await h.app.inject({
      method: 'GET',
      url: '/api/games/quiz/matches',
      headers: { cookie: tanya },
    });
    const usedPrompts = (listRes.json() as { usedPrompts: string[] }).usedPrompts;
    expect(usedPrompts).toContain('уникальный вопрос один?');
    expect(usedPrompts).toContain('уникальный вопрос два?');

    // Rematch created -> wager MUST be reset to null even if client tried to pass wager
    const rematch1 = await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${matchId}/rematch`,
      headers: { cookie: tanya },
      payload: {
        mode: 'classic',
        wager: 'Не должно сохраниться',
        questions: [
          { prompt: 'Новый вопрос реванша 1?', options: ['А', 'Б'], correctIndex: 0 },
          { prompt: 'Новый вопрос реванша 2?', options: ['А', 'Б'], correctIndex: 0 },
          { prompt: 'Новый вопрос реванша 3?', options: ['А', 'Б'], correctIndex: 0 },
        ],
      },
    });
    expect(rematch1.statusCode).toBe(201);
    const rematchMatch = (rematch1.json() as { match: { id: string; wager: string | null } }).match;
    expect(rematchMatch.wager).toBeNull();

    // Idempotent second rematch call returns the same match
    const rematch2 = await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${matchId}/rematch`,
      headers: { cookie: vanya },
      payload: { questions: sampleQuestions },
    });
    expect(rematch2.statusCode).toBe(200);
    expect((rematch2.json() as { match: { id: string } }).match.id).toBe(rematchMatch.id);
  });
});
