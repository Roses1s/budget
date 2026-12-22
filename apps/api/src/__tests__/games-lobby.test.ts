import {
  GAMES_NUDGE_COOLDOWN_MS,
  type AnalyticsResponse,
  type GameNudgeResponse,
  type GamesAttentionResponse,
  type GamesHistoryResponse,
  type GamesOverviewResponse,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { gameMatches, quizCustomQuestions, users } from '../db/schema.js';
import { gameIdParamSchema } from '../lib/game-routes.js';
import { createTestHarness, flushAsyncTasks, type TestHarness } from './test-helpers.js';

interface LobbyHarness extends TestHarness {
  vanyaUser: typeof users.$inferSelect;
  tanyaUser: typeof users.$inferSelect;
  sentPayloads: TestHarness['sentPushPayloads'];
}

async function setupLobbyHarness(withPush = true): Promise<LobbyHarness> {
  const harness = await createTestHarness({ withPush });
  const allUsers = harness.db.select().from(users).all();
  const vanyaUser = allUsers.find((user) => user.email === 'vanya@tanyavanya.ru');
  const tanyaUser = allUsers.find((user) => user.email === 'tanya@tanyavanya.ru');
  if (!vanyaUser || !tanyaUser) {
    await harness.close();
    throw new Error('Lobby test users were not seeded');
  }

  return {
    ...harness,
    vanyaUser,
    tanyaUser,
    sentPayloads: harness.sentPushPayloads,
  };
}

describe('Games lobby v1.24.0: waiting list, nudge, unclaimed prizes & history/achievements', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  it('finds older unclaimed wagers beyond the recent non-wager winner window (G-036)', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const baseTs = h.getTime() - 1_000_000;
    const recentNoWagerWins = Array.from({ length: 205 }, (_, index) => ({
      id: `r7-no-wager-${index}`,
      gameId: 'gomoku' as const,
      mode: 'pvp' as const,
      status: 'finished' as const,
      player1Id: h.vanyaUser.id,
      player2Id: h.tanyaUser.id,
      turnPlayer: 'p2' as const,
      winnerRole: 'p1' as const,
      stateJson: JSON.stringify({ wager: null }),
      createdAt: baseTs + index,
      updatedAt: baseTs + index,
      finishedAt: baseTs + index,
    }));
    h.db
      .insert(gameMatches)
      .values([
        ...recentNoWagerWins,
        {
          id: 'r7-older-unclaimed-wager',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'finished',
          player1Id: h.vanyaUser.id,
          player2Id: h.tanyaUser.id,
          turnPlayer: 'p2',
          winnerRole: 'p1',
          stateJson: JSON.stringify({ wager: 'Массаж', wagerCouponId: null }),
          createdAt: baseTs - 1,
          updatedAt: baseTs - 1,
          finishedAt: baseTs - 1,
        },
        {
          id: 'r7-malformed-winner-state',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'finished',
          player1Id: h.vanyaUser.id,
          player2Id: h.tanyaUser.id,
          turnPlayer: 'p2',
          winnerRole: 'p1',
          stateJson: '{not valid JSON',
          createdAt: baseTs - 2,
          updatedAt: baseTs - 2,
          finishedAt: baseTs - 2,
        },
      ])
      .run();

    const response = await h.app.inject({
      method: 'GET',
      url: '/api/games/attention',
      headers: { cookie: vanya },
    });
    expect(response.statusCode).toBe(200);
    const attention = response.json() as GamesAttentionResponse;
    expect(attention.unclaimedPrizes.map((prize) => prize.matchId)).toContain(
      'r7-older-unclaimed-wager',
    );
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
    expect(tanyaAtt.pendingItems[0]?.isPvp).toBe(true);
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
    await flushAsyncTasks();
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

  it('refuses POST /nudge with 500 on corrupted or array stateJson', async () => {
    const h = await setupLobbyHarness(true);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: {
        endpoint: 'https://web.push.apple.com/tanya-nudge-corrupt',
        keys: {
          p256dh:
            'BL9w6fM4S2P1zQ5_xX0qT8y7uN3cW9rE2vB5kL1mP4sH6jD8fG0hJ2kL4mN6pQ8rS0tU2vW4xY6zA8bC0dE2fG4',
          auth: 'mN9pQ2rS5tU8vW1xY4zA7b',
        },
      },
    });

    const createRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    const matchId = (createRes.json() as { match: { id: string } }).match.id;
    await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/move`,
      headers: { cookie: vanya },
      payload: { x: 5, y: 5 },
    });
    await flushAsyncTasks();
    const pushesBefore = h.sentPayloads.length;

    for (const badJson of ['{corrupted-json', '[]']) {
      h.db.update(gameMatches).set({ stateJson: badJson }).where(eq(gameMatches.id, matchId)).run();

      const res = await h.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${matchId}/nudge`,
        headers: { cookie: vanya },
      });
      expect(res.statusCode).toBe(500);
      expect((res.json() as { error: string }).error).toContain('Повреждённое состояние');

      const stored = h.db
        .select({ stateJson: gameMatches.stateJson })
        .from(gameMatches)
        .where(eq(gameMatches.id, matchId))
        .get();
      expect(stored?.stateJson).toBe(badJson);
    }

    expect(h.sentPayloads).toHaveLength(pushesBefore);
  });

  it('computes history filters, monthly cups, records, and achievements', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    const nov1 = Date.UTC(2026, 10, 10, 20, 30, 0); // 23:30 MSK -> night_owl
    const dec1 = Date.UTC(2026, 11, 2, 10, 0, 0);
    const dec2 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const dec3 = Date.UTC(2026, 11, 8, 10, 0, 0);
    const dec4 = Date.UTC(2026, 11, 10, 10, 0, 0);
    const dec5 = Date.UTC(2026, 11, 12, 10, 0, 0);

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

    // Full 20-hit fleet sink in 30 manual shots (67% >= 45%) -> sniper unlocked
    const fullFleetShots = [
      ...Array.from({ length: 19 }, (_, i) => ({
        x: i % 10,
        y: Math.floor(i / 10),
        result: 'hit',
      })),
      { x: 9, y: 1, result: 'sunk' },
      ...Array.from({ length: 10 }, (_, i) => ({ x: i, y: 9, result: 'miss' })),
      { x: 0, y: 8, result: 'miss', auto: true },
    ];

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
          moveCount: 30,
          wager: 'Ужин',
          p1: { ready: true, ships: [], shotsReceived: [] },
          p2: { ready: true, ships: [], shotsReceived: fullFleetShots },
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
        makeRow('m4', 'quiz', null, dec3, {
          mode: 'sync',
          percent: 100,
        }),
        makeRow('m4b', 'quiz', 'p2', dec4, {
          mode: 'classic',
          percent: 80,
          correctCount: 4,
          questions: [1, 2, 3, 4, 5],
          wager: 'Фильм',
        }),
        makeRow('m5', 'quiz', null, dec5, {
          mode: 'sync',
          percent: 60,
          wager: 'Массаж',
        }),
      ])
      .run();

    const allRes = (
      await h.app.inject({ method: 'GET', url: '/api/games/history', headers: { cookie: vanya } })
    ).json() as GamesHistoryResponse;

    expect(allRes.recent).toHaveLength(6);
    expect(allRes.recent[0]?.matchId).toBe('m5');
    expect(allRes.recent[0]?.outcome).toBe('sync');
    expect(allRes.records.bestStreak).toEqual({ name: 'Ваня', count: 3 });
    expect(allRes.records.couponsClaimed).toBe(1);
    expect(allRes.records.wagerMatches).toBe(5);
    expect(allRes.records.quizAvgSyncPercent).toBe(80);
    expect(allRes.records.quizSyncCount).toBe(2);

    expect(allRes.monthlyCups).toHaveLength(2);
    expect(allRes.monthlyCups[0]).toMatchObject({
      month: '2026-12',
      myWins: 2,
      partnerWins: 1,
      draws: 0,
      total: 5,
      leader: 'me',
      isCurrentMonth: true,
    });
    expect(allRes.monthlyCups[1]).toMatchObject({
      month: '2026-11',
      myWins: 1,
      partnerWins: 0,
      draws: 0,
      total: 1,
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
    expect(quizOnly.recent.map((r) => r.matchId)).toEqual(['m5', 'm4b']);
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

    const savedOptionsJson = h.db
      .select({ optionsJson: quizCustomQuestions.optionsJson })
      .from(quizCustomQuestions)
      .where(eq(quizCustomQuestions.id, customId))
      .get()!.optionsJson;
    h.db
      .update(quizCustomQuestions)
      .set({ optionsJson: '{' })
      .where(eq(quizCustomQuestions.id, customId))
      .run();
    const corruptList = await h.app.inject({
      method: 'GET',
      url: '/api/games/quiz/custom-questions',
      headers: { cookie: tanya },
    });
    expect(corruptList.statusCode).toBe(500);
    h.db
      .update(quizCustomQuestions)
      .set({ optionsJson: savedOptionsJson })
      .where(eq(quizCustomQuestions.id, customId))
      .run();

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
    expect(usedPrompts).toContain('уникальный вопрос один');
    expect(usedPrompts).toContain('уникальный вопрос два');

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

  it('preserves updatedAt on reactions, claim-wager, rematch, and UNO declare (nudge cooldown intact, duplicate UNO 409)', async () => {
    const h = await setupLobbyHarness(true);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Subscribe Tanya so push delivery works
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: {
        endpoint: 'https://web.push.apple.com/tanya-audit-sub',
        keys: {
          p256dh:
            'BL9w6fM4S2P1zQ5_xX0qT8y7uN3cW9rE2vB5kL1mP4sH6jD8fG0hJ2kL4mN6pQ8rS0tU2vW4xY6zA8bC0dE2fG4',
          auth: 'mN9pQ2rS5tU8vW1xY4zA7b',
        },
      },
    });

    // Create Gomoku PvP with wager and make 1 move so it is Tanya's turn
    const createRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11, wager: 'Пицца' },
    });
    const gmId = (createRes.json() as { match: { id: string } }).match.id;
    h.advanceTime(5_000);
    await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/move`,
      headers: { cookie: vanya },
      payload: { x: 5, y: 5 },
    });
    const afterMoveRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, gmId)).get()!;

    // Nudge Tanya -> succeeds
    h.advanceTime(60_000);
    const nudge1 = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(nudge1.statusCode).toBe(200);
    expect((nudge1.json() as { sent: boolean }).sent).toBe(true);
    await flushAsyncTasks();

    // Reaction 10 min later MUST NOT bump updatedAt or reset nudge cooldown
    h.advanceTime(10 * 60_000);
    const pushesBeforeReact = h.sentPayloads.length;
    const reactRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Ау!' },
    });
    expect(reactRes.statusCode).toBe(200);
    await flushAsyncTasks();
    expect(h.sentPayloads.length).toBe(pushesBeforeReact + 1);
    const afterReactRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, gmId)).get()!;
    expect(afterReactRow.updatedAt).toBe(afterMoveRow.updatedAt);

    // Second nudge is still blocked by 3h cooldown
    const nudge2 = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(nudge2.statusCode).toBe(429);

    // Tanya surrenders after a move -> finished, Vanya wins
    h.advanceTime(30_000);
    const surrenderRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/abandon`,
      headers: { cookie: tanya },
    });
    expect(surrenderRes.statusCode).toBe(200);
    const afterFinishRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, gmId)).get()!;
    expect(afterFinishRow.status).toBe('finished');
    expect(afterFinishRow.winnerRole).toBe('p1');

    // Claim wager & create rematch MUST NOT bump old match's updatedAt
    h.advanceTime(60_000);
    const claimRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/claim-wager`,
      headers: { cookie: vanya },
    });
    expect(claimRes.statusCode).toBe(201);
    const rematchRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/rematch`,
      headers: { cookie: vanya },
    });
    expect(rematchRes.statusCode).toBe(201);
    const afterClaimRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, gmId)).get()!;
    expect(afterClaimRow.updatedAt).toBe(afterFinishRow.updatedAt);

    // Reaction on finished PvP match is still allowed ("Хорошая игра!")
    const postReact = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gmId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Хорошая игра!' },
    });
    expect(postReact.statusCode).toBe(200);

    // UNO declare: preserves updatedAt and rejects duplicate declare with 409
    const unoRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'classic' },
    });
    const unoId = (unoRes.json() as { match: { id: string } }).match.id;
    const unoRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, unoId)).get()!;
    const unoState = JSON.parse(unoRow.stateJson) as Record<string, unknown>;
    unoState.p1Hand = [{ id: 'c1', color: 'red', value: '5' }];
    unoState.unoDeclared = { p1: false, p2: false };
    unoState.unoVulnerable = 'p1';
    h.db
      .update(gameMatches)
      .set({ stateJson: JSON.stringify(unoState) })
      .where(eq(gameMatches.id, unoId))
      .run();

    h.advanceTime(25_000);
    const decl1 = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoId}/uno`,
      headers: { cookie: vanya },
      payload: { action: 'declare' },
    });
    expect(decl1.statusCode).toBe(200);
    const afterDeclRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, unoId)).get()!;
    expect(afterDeclRow.updatedAt).toBe(unoRow.updatedAt);

    const decl2 = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoId}/uno`,
      headers: { cookie: vanya },
      payload: { action: 'declare' },
    });
    expect(decl2.statusCode).toBe(409);
  });

  it('handles gomoku abandon before/after first move, cleanup finishedAt, and hides abandoned from recentMatches', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    // Cancel before first move -> abandoned (no winner), excluded from recentMatches
    const g0Res = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    const g0Id = (g0Res.json() as { match: { id: string } }).match.id;
    const initialGomokuStateJson = h.db
      .select()
      .from(gameMatches)
      .where(eq(gameMatches.id, g0Id))
      .get()!.stateJson;
    const cancelRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${g0Id}/abandon`,
      headers: { cookie: vanya },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(
      (cancelRes.json() as { match: { status: string; winnerId: string | null } }).match,
    ).toMatchObject({
      status: 'abandoned',
      winnerId: null,
    });
    expect(h.db.select().from(gameMatches).where(eq(gameMatches.id, g0Id)).get()!.stateJson).toBe(
      initialGomokuStateJson,
    );

    // Reaction on abandoned match is rejected with 409
    const reactAbandoned = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${g0Id}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Ой' },
    });
    expect(reactAbandoned.statusCode).toBe(409);

    // Create 2 bot matches, clean up -> finishedAt is set and none appear in recentMatches
    const b1 = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
    });
    const b1Id = (b1.json() as { match: { id: string } }).match.id;
    await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
    });
    const cleanup = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/bot-matches/cleanup',
      headers: { cookie: vanya },
    });
    expect(cleanup.statusCode).toBe(200);
    expect((cleanup.json() as { removedCount: number }).removedCount).toBe(2);

    const b1Row = h.db.select().from(gameMatches).where(eq(gameMatches.id, b1Id)).get()!;
    expect(b1Row.status).toBe('abandoned');
    expect(b1Row.finishedAt).not.toBeNull();

    const listRes = (
      await h.app.inject({
        method: 'GET',
        url: '/api/games/gomoku/matches',
        headers: { cookie: vanya },
      })
    ).json() as { recentMatches: Array<{ id: string }> };
    expect(listRes.recentMatches).toHaveLength(0);
  });

  it('rejects reactions on bot matches in Battleship/UNO and allows UNO rematch after abandon', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    const bsBot = await h.app.inject({
      method: 'POST',
      url: '/api/games/battleship/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot_easy', rules: 'classic' },
    });
    const bsBotId = (bsBot.json() as { match: { id: string } }).match.id;
    const bsForeignMatch = await h.app.inject({
      method: 'GET',
      url: `/api/games/battleship/matches/${bsBotId}`,
      headers: { cookie: tanya },
    });
    expect(bsForeignMatch.statusCode).toBe(403);
    const bsReact = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${bsBotId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Бот?' },
    });
    expect(bsReact.statusCode).toBe(400);

    const unoBot = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot_easy', rules: 'classic' },
    });
    const unoBotId = (unoBot.json() as { match: { id: string } }).match.id;
    const unoForeignMatch = await h.app.inject({
      method: 'GET',
      url: `/api/games/uno-deluxe/matches/${unoBotId}`,
      headers: { cookie: tanya },
    });
    expect(unoForeignMatch.statusCode).toBe(403);
    const unoReact = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoBotId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Бот?' },
    });
    expect(unoReact.statusCode).toBe(400);

    // UNO PvP abandoned before first move allows rematch and resets wager to null
    const unoPvp = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'stack', wager: 'Чай' },
    });
    const unoPvpId = (unoPvp.json() as { match: { id: string } }).match.id;
    const cancel = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoPvpId}/surrender`,
      headers: { cookie: vanya },
    });
    expect((cancel.json() as { match: { status: string } }).match.status).toBe('abandoned');
    const abandonedUnoGet = await h.app.inject({
      method: 'GET',
      url: `/api/games/uno-deluxe/matches/${unoPvpId}`,
      headers: { cookie: vanya },
    });
    expect(abandonedUnoGet.statusCode).toBe(200);
    expect((abandonedUnoGet.json() as { match: { status: string } }).match.status).toBe(
      'abandoned',
    );

    const rematch = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoPvpId}/rematch`,
      headers: { cookie: vanya },
    });
    expect(rematch.statusCode).toBe(201);
    expect((rematch.json() as { match: { wager: string | null } }).match.wager).toBeNull();
  });

  it('does not count quiz sync as draw or break streaks, enforces 20-hit sniper, and credits uno_master to the catcher', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    const base = Date.UTC(2026, 11, 1, 10, 0, 0);
    const row = (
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
        // Win 1: Vanya wins Battleship by surrender after 1 hit (100% acc, < 20 hits -> NO sniper!)
        row('s1', 'battleship', 'p1', base, {
          moveCount: 1,
          p1: { ready: true, ships: [], shotsReceived: [] },
          p2: { ready: true, ships: [], shotsReceived: [{ x: 0, y: 0, result: 'hit' }] },
        }),
        // Cooperative sync quiz between two Vanya wins -> must NOT break streak or count as draw
        row('s2', 'quiz', null, base + 1000, { mode: 'sync', percent: 40 }),
        // Win 2: Vanya wins UNO, BUT Tanya (p2) made the UNO catch -> uno_master holder MUST be Tanya!
        row('s3', 'uno-deluxe', 'p1', base + 2000, {
          moveCount: 18,
          stats: {
            p1: { cardsPlayed: 8, cardsDrawn: 2, actionsPlayed: 1, unoCatches: 0 },
            p2: { cardsPlayed: 7, cardsDrawn: 4, actionsPlayed: 1, unoCatches: 1 },
            maxStack: 2,
          },
        }),
      ])
      .run();

    const overview = (
      await h.app.inject({ method: 'GET', url: '/api/games/overview', headers: { cookie: vanya } })
    ).json() as GamesOverviewResponse;
    expect(overview.allTime).toMatchObject({ myWins: 2, partnerWins: 0, draws: 0, total: 3 });
    expect(overview.byGame.quiz).toMatchObject({
      myWins: 0,
      partnerWins: 0,
      draws: 0,
      totalFinished: 1,
    });
    expect(overview.currentStreak).toEqual({ leader: 'me', name: 'Ваня', count: 2 });

    const history = (
      await h.app.inject({ method: 'GET', url: '/api/games/history', headers: { cookie: vanya } })
    ).json() as GamesHistoryResponse;
    expect(history.records.bestStreak).toEqual({ name: 'Ваня', count: 2 });
    const syncItem = history.recent.find((r) => r.matchId === 's2');
    expect(syncItem?.outcome).toBe('sync');
    const sniper = history.achievements.find((a) => a.id === 'sniper');
    expect(sniper?.unlocked).toBe(false);
    const unoMaster = history.achievements.find((a) => a.id === 'uno_master');
    expect(unoMaster?.unlocked).toBe(true);
    expect(unoMaster?.holderName).toBe('Таня');
  });

  it('does not truncate Battleship (100+) or UNO (50+) list stats across many matches', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    const base = Date.UTC(2026, 10, 1, 10, 0, 0);
    const unoRows = Array.from({ length: 60 }, (_, i) => ({
      id: `uno_bulk_${i}`,
      gameId: 'uno-deluxe',
      mode: 'pvp',
      status: 'finished',
      player1Id: h.vanyaUser.id,
      player2Id: h.tanyaUser.id,
      turnPlayer: 'p1',
      winnerRole: 'p1',
      stateJson: JSON.stringify({
        rules: 'classic',
        deck: [],
        discardPile: [{ id: 'd0', color: 'red', value: '1' }],
        activeColor: 'red',
        p1Hand: [],
        p2Hand: [{ id: 'd1', color: 'blue', value: '2' }],
        pendingDraw: 0,
        pendingDrawType: null,
        drawnCardId: null,
        unoDeclared: { p1: false, p2: false },
        unoVulnerable: null,
        moveCount: 10,
        recentEvents: [],
        lastReaction: null,
        wager: null,
        wagerCouponId: null,
        rematchMatchId: null,
        stats: {
          p1: { cardsPlayed: 7, cardsDrawn: 0, actionsPlayed: 0, unoCatches: 0 },
          p2: { cardsPlayed: 6, cardsDrawn: 0, actionsPlayed: 0, unoCatches: 0 },
          maxStack: 0,
        },
      }),
      createdAt: base + i * 1000,
      updatedAt: base + i * 1000,
      finishedAt: base + i * 1000,
    }));
    const bsRows = Array.from({ length: 105 }, (_, i) => ({
      id: `bs_bulk_${i}`,
      gameId: 'battleship',
      mode: 'pvp',
      status: 'finished',
      player1Id: h.vanyaUser.id,
      player2Id: h.tanyaUser.id,
      turnPlayer: 'p1',
      winnerRole: 'p1',
      stateJson: JSON.stringify({
        p1: { ready: true, ships: [], shotsReceived: [] },
        p2: { ready: true, ships: [], shotsReceived: [] },
        moveCount: 25,
        lastShot: null,
      }),
      createdAt: base + i * 1000,
      updatedAt: base + i * 1000,
      finishedAt: base + i * 1000,
    }));
    h.db
      .insert(gameMatches)
      .values([...unoRows, ...bsRows])
      .run();

    const unoList = (
      await h.app.inject({
        method: 'GET',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanya },
      })
    ).json() as { stats: { pvpWins: number }; recentMatches: unknown[] };
    expect(unoList.stats.pvpWins).toBe(60);
    expect(unoList.recentMatches).toHaveLength(15);

    const bsList = (
      await h.app.inject({
        method: 'GET',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanya },
      })
    ).json() as { stats: { pvpMyWins: number }; recentMatches: unknown[] };
    expect(bsList.stats.pvpMyWins).toBe(105);
    expect(bsList.recentMatches).toHaveLength(10);
  });

  it('enforces gameIdParamSchema max length (G-005) and per-user game create rate limit with Retry-After (G-004)', async () => {
    expect(gameIdParamSchema.safeParse({ id: 'a'.repeat(128) }).success).toBe(true);
    expect(gameIdParamSchema.safeParse({ id: 'a'.repeat(129) }).success).toBe(false);

    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    for (let i = 0; i < 30; i += 1) {
      const res = await h.app.inject({
        method: 'POST',
        url: '/api/games/gomoku/matches',
        headers: { cookie: vanya },
        payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
      });
      expect(res.statusCode).toBe(201);
    }

    const limited = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
    });
    expect(limited.statusCode).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect((limited.json() as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(0);

    // Other user and GET endpoints remain unaffected
    const tanyaRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: tanya },
      payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
    });
    expect(tanyaRes.statusCode).toBe(201);

    h.advanceTime(61_000);
    const afterWindow = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
    });
    expect(afterWindow.statusCode).toBe(201);
  });

  it('returns partner_online without burning nudge cooldown when partner actively views app (G-058)', async () => {
    const h = await setupLobbyHarness(true);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: {
        endpoint: 'https://web.push.apple.com/tanya-nudge-online',
        keys: {
          p256dh:
            'BL9w6fM4S2P1zQ5_xX0qT8y7uN3cW9rE2vB5kL1mP4sH6jD8fG0hJ2kL4mN6pQ8rS0tU2vW4xY6zA8bC0dE2fG4',
          auth: 'kL9mN2pQ5rS8tU1vW4xY7z',
        },
      },
    });

    const createRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    const matchId = (createRes.json() as { match: { id: string } }).match.id;
    await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/move`,
      headers: { cookie: vanya },
      payload: { x: 5, y: 5 },
    });
    await flushAsyncTasks();
    h.sentPayloads.length = 0;

    // Connect Tanya over WS (visible=true by default)
    const address = await h.app.listen({ port: 0, host: '127.0.0.1' });
    const ws = new WebSocket(`${address.replace(/^http/, 'ws')}/api/ws`, {
      headers: { cookie: tanya },
    });
    await new Promise<void>((resolve, reject) => {
      ws.once('message', () => resolve());
      ws.once('error', reject);
    });

    try {
      const nudgeOnline = await h.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${matchId}/nudge`,
        headers: { cookie: vanya },
      });
      expect(nudgeOnline.statusCode).toBe(200);
      expect(nudgeOnline.json()).toEqual({
        ok: true,
        sent: false,
        reason: 'partner_online',
        lastNudgeAt: null,
        nextNudgeAt: null,
      });
      await flushAsyncTasks();
      expect(h.sentPayloads).toHaveLength(0);

      // Hide Tanya's tab -> cooldown was NOT burned, nudge now sends push
      const visibilityAck = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          ws.off('message', onPresence);
          reject(new Error('Timed out waiting for visibility presence update'));
        }, 3000);
        const onPresence = (raw: WebSocket.RawData) => {
          const message = JSON.parse(raw.toString('utf8')) as { type?: string };
          if (message.type !== 'presence') return;
          clearTimeout(timer);
          ws.off('message', onPresence);
          resolve();
        };
        ws.on('message', onPresence);
      });
      ws.send(JSON.stringify({ type: 'visibility', visible: false }));
      await visibilityAck;

      const nudgeOffline = await h.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${matchId}/nudge`,
        headers: { cookie: vanya },
      });
      expect(nudgeOffline.statusCode).toBe(200);
      expect(nudgeOffline.json()).toMatchObject({ ok: true, sent: true });
      await flushAsyncTasks();
      expect(h.sentPayloads).toHaveLength(1);
      expect(h.sentPayloads[0]!.tag).toBe(`game:gomoku:nudge:${matchId}`);
    } finally {
      ws.terminate();
    }
  });

  it('R3: G-029 nudge returns no_subscription / partner_muted without burning 3h cooldown', async () => {
    const h = await setupLobbyHarness(true);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    const createRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    const matchId = (createRes.json() as { match: { id: string } }).match.id;
    await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/move`,
      headers: { cookie: vanya },
      payload: { x: 5, y: 5 },
    });

    // 1. No subscription yet -> no_subscription, no cooldown burned
    const noSub = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(noSub.statusCode).toBe(200);
    expect(noSub.json() as GameNudgeResponse).toEqual({
      ok: true,
      sent: false,
      reason: 'no_subscription',
      lastNudgeAt: null,
      nextNudgeAt: null,
    });

    // 2. Subscribe Tanya, mute `games` category -> partner_muted, no cooldown burned
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: {
        endpoint: 'https://web.push.apple.com/tanya-nudge-muted',
        keys: {
          p256dh:
            'BL9w6fM4S2P1zQ5_xX0qT8y7uN3cW9rE2vB5kL1mP4sH6jD8fG0hJ2kL4mN6pQ8rS0tU2vW4xY6zA8bC0dE2fG4',
          auth: 'kL9mN2pQ5rS8tU1vW4xY7z',
        },
      },
    });
    await h.app.inject({
      method: 'PATCH',
      url: '/api/push/preferences',
      headers: { cookie: tanya },
      payload: { games: false },
    });
    const muted = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(muted.statusCode).toBe(200);
    expect(muted.json() as GameNudgeResponse).toEqual({
      ok: true,
      sent: false,
      reason: 'partner_muted',
      lastNudgeAt: null,
      nextNudgeAt: null,
    });

    // 3. Re-enable `games` -> sent immediately (cooldown never burned)
    await h.app.inject({
      method: 'PATCH',
      url: '/api/push/preferences',
      headers: { cookie: tanya },
      payload: { games: true },
    });
    const sent = await h.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${matchId}/nudge`,
      headers: { cookie: vanya },
    });
    expect(sent.statusCode).toBe(200);
    expect(sent.json() as GameNudgeResponse).toMatchObject({ ok: true, sent: true });
    expect((sent.json() as GameNudgeResponse).nextNudgeAt).toBe(
      Date.UTC(2026, 11, 15, 10, 0, 0) + GAMES_NUDGE_COOLDOWN_MS,
    );
  });

  it('R3: G-028/G-031/G-034/G-059/G-069 sync-only monthly cup leader=null, history limit, id tie-break, wrapped.games PvP-only', async () => {
    const h = await setupLobbyHarness(false);
    closers.push(h.close);
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const allUsers = h.db.select().from(users).all();
    const vanyaId = allUsers.find((u) => u.email === 'vanya@tanyavanya.ru')!.id;
    const tanyaId = allUsers.find((u) => u.email === 'tanya@tanyavanya.ru')!.id;

    // November 2026: sync-only quiz + Tanya's private bot win (must NOT leak to wrapped.games)
    const novTs = Date.UTC(2026, 10, 15, 10, 0, 0);
    // December 2026: 2 tied-timestamp PvP wins + 1 match with finishedAt=null (COALESCE fallback)
    const decTs = Date.UTC(2026, 11, 10, 10, 0, 0);

    h.db
      .insert(gameMatches)
      .values([
        {
          id: 'r3-nov-sync',
          gameId: 'quiz',
          mode: 'pvp',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: tanyaId,
          turnPlayer: 'p2',
          winnerRole: null,
          stateJson: JSON.stringify({
            mode: 'sync',
            title: 'Блиц',
            questions: [],
            answers: [],
            correctCount: 3,
            percent: 60,
          }),
          createdAt: novTs,
          updatedAt: novTs,
          finishedAt: novTs,
        },
        {
          id: 'r3-nov-tanya-bot',
          gameId: 'gomoku',
          mode: 'bot_easy',
          status: 'finished',
          player1Id: tanyaId,
          player2Id: null,
          turnPlayer: 'p1',
          winnerRole: 'p1',
          stateJson: '{"not_read":true}',
          createdAt: novTs,
          updatedAt: novTs,
          finishedAt: novTs,
        },
        {
          id: 'r3-dec-a-loss',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: tanyaId,
          turnPlayer: 'p2',
          winnerRole: 'p2',
          stateJson: '{}',
          createdAt: decTs,
          updatedAt: decTs,
          finishedAt: decTs,
        },
        {
          id: 'r3-dec-b-win',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: tanyaId,
          turnPlayer: 'p1',
          winnerRole: 'p1',
          stateJson: '{}',
          createdAt: decTs,
          updatedAt: decTs,
          finishedAt: decTs,
        },
        {
          id: 'r3-dec-c-win-null-fin',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: tanyaId,
          turnPlayer: 'p1',
          winnerRole: 'p1',
          stateJson: '{}',
          createdAt: decTs,
          updatedAt: decTs,
          finishedAt: null,
        },
      ])
      .run();

    // History with limit=1 (G-069) + sync-only cup leader=null (G-028)
    const histRes = await h.app.inject({
      method: 'GET',
      url: '/api/games/history?limit=1',
      headers: { cookie: vanya },
    });
    expect(histRes.statusCode).toBe(200);
    const hist = histRes.json() as GamesHistoryResponse;
    expect(hist.recent).toHaveLength(1);
    expect(hist.recent[0]!.matchId).toBe('r3-dec-c-win-null-fin');
    expect(hist.totalFiltered).toBe(4);
    const novCup = hist.monthlyCups.find((c) => c.month === '2026-11');
    expect(novCup).toMatchObject({ leader: null, leaderName: null, total: 1 });
    expect(hist.records.bestStreak).toEqual({ name: 'Ваня', count: 2 });

    // Overview agrees on tie-broken streak (r3-dec-c, r3-dec-b = 2 wins for Vanya after r3-dec-a loss)
    const ovRes = await h.app.inject({
      method: 'GET',
      url: '/api/games/overview',
      headers: { cookie: vanya },
    });
    expect(ovRes.statusCode).toBe(200);
    const ov = ovRes.json() as GamesOverviewResponse;
    expect(ov.currentStreak).toEqual({ leader: 'me', name: 'Ваня', count: 2 });

    // Analytics wrapped.games for Nov: sync-only, no bot leak (G-059)
    const novAnalytics = (
      await h.app.inject({
        method: 'GET',
        url: '/api/analytics?month=2026-11',
        headers: { cookie: vanya },
      })
    ).json() as AnalyticsResponse;
    expect(novAnalytics.wrapped.games).toMatchObject({
      totalFinished: 1,
      pvpFinished: 1,
      syncFinished: 1,
      draws: 0,
      botWins: 0,
    });
    expect(novAnalytics.wrapped.games.winsByUser.every((u) => u.wins === 0)).toBe(true);

    // Analytics wrapped.games for Dec: includes COALESCE(finished_at, updated_at) match
    const decAnalytics = (
      await h.app.inject({
        method: 'GET',
        url: '/api/analytics?month=2026-12',
        headers: { cookie: vanya },
      })
    ).json() as AnalyticsResponse;
    expect(decAnalytics.wrapped.games.totalFinished).toBe(3);
    expect(decAnalytics.wrapped.games.winsByUser.find((u) => u.userId === vanyaId)?.wins).toBe(2);
    expect(decAnalytics.wrapped.games.winsByUser.find((u) => u.userId === tanyaId)?.wins).toBe(1);
  });
});
