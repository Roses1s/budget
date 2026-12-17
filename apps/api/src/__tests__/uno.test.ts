import {
  type GamesAttentionResponse,
  type UnoBotStep,
  type UnoListResponse,
  type UnoMatchStateDto,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { gameMatches } from '../db/schema.js';
import { RealtimeHub } from '../realtime/hub.js';
import { createTestHarness } from './test-helpers.js';

const VANYA = { email: 'vanya@tanyavanya.ru', password: 'Password123!' };
const TANYA = { email: 'tanya@tanyavanya.ru', password: 'Password456!' };

describe('UNO API, Bot, PvP, Zero-Card-Leak & Wager Coupons (v1.15.0)', () => {
  it('enforces Zero-Card-Leak, 1 active PvP limit (bots unrestricted), draw/play, and wager coupons', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      // 1. Create PvP match with wager in stack mode
      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'stack', wager: 'Массаж 20 минут' },
      });
      expect(createRes.statusCode).toBe(201);
      const vanyaMatch = createRes.json<{ match: UnoMatchStateDto }>().match;
      expect(vanyaMatch.mode).toBe('pvp');
      expect(vanyaMatch.rules).toBe('stack');
      expect(vanyaMatch.myHand).toHaveLength(7);
      expect(vanyaMatch.opponentCardCount).toBe(7);
      expect(vanyaMatch.wager).toBe('Массаж 20 минут');
      expect(vanyaMatch.isMyTurn).toBe(true);

      // 2. Zero-Card-Leak check: raw payload for Tanya never contains Vanya's card IDs or deck
      const tanyaRes = await h.app.inject({
        method: 'GET',
        url: `/api/games/uno-deluxe/matches/${vanyaMatch.id}`,
        headers: { cookie: tanyaCookie },
      });
      expect(tanyaRes.statusCode).toBe(200);
      const tanyaRaw = tanyaRes.body;
      const tanyaMatch = tanyaRes.json<{ match: UnoMatchStateDto }>().match;
      expect(tanyaMatch.myHand).toHaveLength(7);
      expect(tanyaMatch.isMyTurn).toBe(false);
      expect(tanyaRaw).not.toContain('"deck"');
      expect(tanyaRaw).not.toContain('"discardPile"');
      for (const card of vanyaMatch.myHand) {
        expect(tanyaRaw).not.toContain(`"${card.id}"`);
      }

      // 3. Second active PvP UNO match is rejected with 409 Conflict
      const dupPvp = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: tanyaCookie },
        payload: { mode: 'pvp', rules: 'classic' },
      });
      expect(dupPvp.statusCode).toBe(409);

      // 4. Bot matches remain unrestricted
      const botCreate = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_hard', rules: 'classic' },
      });
      expect(botCreate.statusCode).toBe(201);

      // 5. /api/games/attention reflects pending UNO turns
      const attRes = await h.app.inject({
        method: 'GET',
        url: '/api/games/attention',
        headers: { cookie: vanyaCookie },
      });
      expect(attRes.statusCode).toBe(200);
      const att = attRes.json<GamesAttentionResponse>();
      expect(att.byGame['uno-deluxe']).toBeGreaterThanOrEqual(2);

      // 6. Vanya makes at least one valid move (play if playable, otherwise draw + pass if drawn playable)
      let current = vanyaMatch;
      if (current.playableCardIds.length > 0) {
        const card = current.myHand.find((c) => c.id === current.playableCardIds[0])!;
        const playRes = await h.app.inject({
          method: 'POST',
          url: `/api/games/uno-deluxe/matches/${current.id}/play`,
          headers: { cookie: vanyaCookie },
          payload: {
            cardId: card.id,
            ...(card.color === 'wild' ? { chosenColor: 'blue' } : {}),
          },
        });
        expect(playRes.statusCode).toBe(200);
        current = playRes.json<{ match: UnoMatchStateDto }>().match;
      } else {
        const drawRes = await h.app.inject({
          method: 'POST',
          url: `/api/games/uno-deluxe/matches/${current.id}/draw`,
          headers: { cookie: vanyaCookie },
        });
        expect(drawRes.statusCode).toBe(200);
        const body = drawRes.json<{ canPlayDrawn: boolean; match: UnoMatchStateDto }>();
        current = body.match;
        if (body.canPlayDrawn) {
          const passRes = await h.app.inject({
            method: 'POST',
            url: `/api/games/uno-deluxe/matches/${current.id}/pass`,
            headers: { cookie: vanyaCookie },
          });
          expect(passRes.statusCode).toBe(200);
          current = passRes.json<{ match: UnoMatchStateDto }>().match;
        }
      }
      expect(current.moveCount).toBeGreaterThanOrEqual(1);

      // Quick phrase reaction
      const reactRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${current.id}/reaction`,
        headers: { cookie: vanyaCookie },
        payload: { text: 'Вот это комбо!' },
      });
      expect(reactRes.statusCode).toBe(200);
      expect(reactRes.json<{ match: UnoMatchStateDto }>().match.lastReaction?.text).toBe(
        'Вот это комбо!',
      );

      // 7. Tanya surrenders -> Vanya wins -> summary + wager coupon claim works
      const surrenderRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${current.id}/surrender`,
        headers: { cookie: tanyaCookie },
      });
      expect(surrenderRes.statusCode).toBe(200);

      const vanyaFinal = (
        await h.app.inject({
          method: 'GET',
          url: `/api/games/uno-deluxe/matches/${current.id}`,
          headers: { cookie: vanyaCookie },
        })
      ).json<{ match: UnoMatchStateDto }>().match;
      expect(vanyaFinal.status).toBe('finished');
      expect(vanyaFinal.didIWin).toBe(true);
      expect(vanyaFinal.matchSummary).not.toBeNull();

      // Loser cannot claim wager (403)
      const loserClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${current.id}/claim-wager`,
        headers: { cookie: tanyaCookie },
      });
      expect(loserClaim.statusCode).toBe(403);

      // Winner claims wager -> creates real Heart coupon in /api/together
      const winnerClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${current.id}/claim-wager`,
        headers: { cookie: vanyaCookie },
      });
      expect(winnerClaim.statusCode).toBe(201);
      const claimData = winnerClaim.json<{ couponId: string; match: UnoMatchStateDto }>();
      expect(claimData.match.wagerClaimed).toBe(true);

      // Duplicate claim rejected (409)
      const dupClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${current.id}/claim-wager`,
        headers: { cookie: vanyaCookie },
      });
      expect(dupClaim.statusCode).toBe(409);

      const togetherData = (
        await h.app.inject({
          method: 'GET',
          url: '/api/together',
          headers: { cookie: vanyaCookie },
        })
      ).json<{ coupons: Array<{ id: string; title: string; icon: string }> }>();
      const coupon = togetherData.coupons.find((c) => c.id === claimData.couponId);
      expect(coupon).toBeDefined();
      expect(coupon?.title).toBe('Массаж 20 минут');
      expect(coupon?.icon).toBe('Heart');

      // 8. Idempotent rematch in PvP (and wager NOT copied)
      const rematch1 = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${current.id}/rematch`,
        headers: { cookie: vanyaCookie },
      });
      expect(rematch1.statusCode).toBe(201);
      const rm1 = rematch1.json<{ match: UnoMatchStateDto }>().match;
      expect(rm1.wager).toBeNull();

      const rematch2 = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${current.id}/rematch`,
        headers: { cookie: tanyaCookie },
      });
      expect(rematch2.statusCode).toBe(200);
      expect(rematch2.json<{ match: UnoMatchStateDto }>().match.id).toBe(rm1.id);

      // Cancelling before any move marks match abandoned (no fake win)
      const cancelRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${rm1.id}/surrender`,
        headers: { cookie: vanyaCookie },
      });
      expect(cancelRes.statusCode).toBe(200);
      expect(cancelRes.json<{ match: UnoMatchStateDto }>().match.status).toBe('abandoned');
    } finally {
      await h.close();
    }
  });

  it('plays turns against bot_easy with botSteps replay and lists matches cleanly', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_easy', rules: 'classic' },
      });
      expect(createRes.statusCode).toBe(201);
      let match = createRes.json<{ match: UnoMatchStateDto }>().match;

      // Play/draw up to 6 turns until bot executes at least one step
      let sawBotSteps = false;
      for (let i = 0; i < 6 && match.status === 'playing' && !sawBotSteps; i++) {
        if (match.playableCardIds.length > 0) {
          const card = match.myHand.find((c) => c.id === match.playableCardIds[0])!;
          const res = await h.app.inject({
            method: 'POST',
            url: `/api/games/uno-deluxe/matches/${match.id}/play`,
            headers: { cookie: vanyaCookie },
            payload: {
              cardId: card.id,
              ...(card.color === 'wild' ? { chosenColor: 'green' } : {}),
            },
          });
          expect(res.statusCode).toBe(200);
          const body = res.json<{ botSteps: UnoBotStep[]; match: UnoMatchStateDto }>();
          if (body.botSteps.length > 0) sawBotSteps = true;
          match = body.match;
        } else {
          const res = await h.app.inject({
            method: 'POST',
            url: `/api/games/uno-deluxe/matches/${match.id}/draw`,
            headers: { cookie: vanyaCookie },
          });
          expect(res.statusCode).toBe(200);
          const body = res.json<{
            canPlayDrawn: boolean;
            botSteps: UnoBotStep[];
            match: UnoMatchStateDto;
          }>();
          if (body.botSteps.length > 0) sawBotSteps = true;
          match = body.match;
          if (body.canPlayDrawn && match.status === 'playing') {
            const passRes = await h.app.inject({
              method: 'POST',
              url: `/api/games/uno-deluxe/matches/${match.id}/pass`,
              headers: { cookie: vanyaCookie },
            });
            expect(passRes.statusCode).toBe(200);
            const passBody = passRes.json<{ botSteps: UnoBotStep[]; match: UnoMatchStateDto }>();
            if (passBody.botSteps.length > 0) sawBotSteps = true;
            match = passBody.match;
          }
        }
      }
      expect(sawBotSteps).toBe(true);

      const listRes = await h.app.inject({
        method: 'GET',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
      });
      expect(listRes.statusCode).toBe(200);
      const list = listRes.json<UnoListResponse>();
      expect(list.activeMatches.length + list.recentMatches.length).toBeGreaterThanOrEqual(1);
    } finally {
      await h.close();
    }
  });

  it('supports matching-number multi-drop combos, previousTopCards, and honest UNO catch (+2)', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'classic' },
      });
      expect(createRes.statusCode).toBe(201);
      const matchId = createRes.json<{ match: UnoMatchStateDto }>().match.id;

      // Seed deterministic hand: Vanya has three '1's (red, red, blue) + green 9 (4 cards total)
      // Dropping the three '1's in one combo leaves Vanya with 1 card -> forgets UNO -> Tanya catches (+2)!
      const row = h.dbCtx.db.select().from(gameMatches).where(eq(gameMatches.id, matchId)).get()!;
      const state = JSON.parse(row.stateJson) as Record<string, unknown>;
      state.activeColor = 'red';
      state.discardPile = [{ id: 'r_7_a', color: 'red', value: '7' }];
      state.p1Hand = [
        { id: 'r_1_a', color: 'red', value: '1' },
        { id: 'r_1_b', color: 'red', value: '1' },
        { id: 'b_1_a', color: 'blue', value: '1' },
        { id: 'g_9_a', color: 'green', value: '9' },
      ];
      state.p2Hand = [
        { id: 'b_4_a', color: 'blue', value: '4' },
        { id: 'y_6_a', color: 'yellow', value: '6' },
      ];
      h.dbCtx.db
        .update(gameMatches)
        .set({ stateJson: JSON.stringify(state) })
        .where(eq(gameMatches.id, matchId))
        .run();

      // Vanya plays all 3 '1's in one turn without calling UNO (callUno: false)
      const comboRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/play`,
        headers: { cookie: vanyaCookie },
        payload: { cardIds: ['r_1_a', 'r_1_b', 'b_1_a'], callUno: false },
      });
      expect(comboRes.statusCode).toBe(200);
      const afterCombo = comboRes.json<{ match: UnoMatchStateDto }>().match;
      expect(afterCombo.myHand).toHaveLength(1);
      expect(afterCombo.activeColor).toBe('blue');
      expect(afterCombo.topCard.id).toBe('b_1_a');
      expect(afterCombo.previousTopCards.map((c) => c.id)).toEqual(['r_7_a', 'r_1_a', 'r_1_b']);
      expect(afterCombo.canDeclareUno).toBe(true);

      // Tanya sees canCatchOpponentUno = true AND attention label mentions catching on UNO!
      const tanyaAtt = (
        await h.app.inject({
          method: 'GET',
          url: '/api/games/attention',
          headers: { cookie: tanyaCookie },
        })
      ).json<GamesAttentionResponse>();
      expect(tanyaAtt.pendingItem?.actionLabel).toContain('УНО');

      const tanyaState = (
        await h.app.inject({
          method: 'GET',
          url: `/api/games/uno-deluxe/matches/${matchId}`,
          headers: { cookie: tanyaCookie },
        })
      ).json<{ match: UnoMatchStateDto }>().match;
      expect(tanyaState.canCatchOpponentUno).toBe(true);

      // Tanya catches Vanya (+2 penalty cards -> Vanya now has 3 cards!)
      const catchRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/uno`,
        headers: { cookie: tanyaCookie },
        payload: { action: 'catch' },
      });
      expect(catchRes.statusCode).toBe(200);
      const afterCatch = catchRes.json<{ match: UnoMatchStateDto }>().match;
      expect(afterCatch.opponentCardCount).toBe(3);
      expect(afterCatch.canCatchOpponentUno).toBe(false);
    } finally {
      await h.close();
    }
  });

  it('returns controlled 500 error via parseGameStateJson when stored match JSON is corrupted', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_easy', rules: 'classic' },
      });
      expect(createRes.statusCode).toBe(201);
      const matchId = createRes.json<{ match: UnoMatchStateDto }>().match.id;

      h.dbCtx.db
        .update(gameMatches)
        .set({ stateJson: '{corrupted-json' })
        .where(eq(gameMatches.id, matchId))
        .run();

      const brokenRes = await h.app.inject({
        method: 'GET',
        url: `/api/games/uno-deluxe/matches/${matchId}`,
        headers: { cookie: vanyaCookie },
      });
      expect(brokenRes.statusCode).toBe(500);
      expect((brokenRes.json() as { error: string }).error).toContain('Повреждённое состояние');
    } finally {
      await h.close();
    }
  });

  it('serves UNO on uno-deluxe routes with attention badge and removes legacy uno/wordle endpoints', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);

      const legacyUnoRes = await h.app.inject({
        method: 'GET',
        url: '/api/games/uno/matches',
        headers: { cookie: vanyaCookie },
      });
      expect(legacyUnoRes.statusCode).toBe(404);

      const legacyWordleRes = await h.app.inject({
        method: 'GET',
        url: '/api/games/wordle/matches',
        headers: { cookie: vanyaCookie },
      });
      expect(legacyWordleRes.statusCode).toBe(404);

      const deluxeRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'stack', wager: 'Кофе в постель' },
      });
      expect(deluxeRes.statusCode).toBe(201);
      const deluxeMatch = deluxeRes.json<{ match: UnoMatchStateDto }>().match;
      expect(deluxeMatch.wager).toBe('Кофе в постель');

      const deluxeList = (
        await h.app.inject({
          method: 'GET',
          url: '/api/games/uno-deluxe/matches',
          headers: { cookie: vanyaCookie },
        })
      ).json<{ activeMatches: Array<{ id: string }> }>();
      expect(deluxeList.activeMatches.some((m) => m.id === deluxeMatch.id)).toBe(true);

      const att = (
        await h.app.inject({
          method: 'GET',
          url: '/api/games/attention',
          headers: { cookie: vanyaCookie },
        })
      ).json<{
        byGame: Record<string, number>;
        pendingCount: number;
        pendingItem: { gameTitle: string } | null;
      }>();
      expect(att.byGame['uno-deluxe']).toBe(1);
      expect(att.byGame.uno).toBeUndefined();
      expect(att.byGame.wordle).toBeUndefined();
      expect(att.pendingCount).toBe(1);
      expect(att.pendingItem?.gameTitle).toBe('УНО');
    } finally {
      await h.close();
    }
  });

  it('protects player with pre-armed callUno=true vs bot and closes stale UNO window after opponent draws', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      // Part A: pre-armed callUno=true vs bot_hard protects 100% from bot UNO catch
      const botRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_hard', rules: 'classic' },
      });
      expect(botRes.statusCode).toBe(201);
      const botMatchId = botRes.json<{ match: UnoMatchStateDto }>().match.id;

      const botRow = h.dbCtx.db
        .select()
        .from(gameMatches)
        .where(eq(gameMatches.id, botMatchId))
        .get()!;
      const botState = JSON.parse(botRow.stateJson) as Record<string, unknown>;
      botState.activeColor = 'red';
      botState.discardPile = [{ id: 'r_5_a', color: 'red', value: '5' }];
      botState.p1Hand = [
        { id: 'r_8_a', color: 'red', value: '8' },
        { id: 'b_9_a', color: 'blue', value: '9' },
      ];
      botState.p2Hand = [
        { id: 'r_3_a', color: 'red', value: '3' },
        { id: 'y_4_a', color: 'yellow', value: '4' },
        { id: 'g_6_a', color: 'green', value: '6' },
      ];
      h.dbCtx.db
        .update(gameMatches)
        .set({ stateJson: JSON.stringify(botState) })
        .where(eq(gameMatches.id, botMatchId))
        .run();

      const playProtected = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${botMatchId}/play`,
        headers: { cookie: vanyaCookie },
        payload: { cardIds: ['r_8_a'], callUno: true },
      });
      expect(playProtected.statusCode).toBe(200);
      const protectedBody = playProtected.json<{
        botSteps: UnoBotStep[];
        match: UnoMatchStateDto;
      }>();
      expect(protectedBody.botSteps.some((s) => s.type === 'catch')).toBe(false);
      expect(protectedBody.match.myHand).toHaveLength(1);
      expect(protectedBody.match.myUnoDeclared).toBe(true);
      expect(protectedBody.match.canDeclareUno).toBe(false);

      // Part B: in PvP, if opponent draws instead of catching, stale UNO window closes for both players
      const pvpRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'classic' },
      });
      expect(pvpRes.statusCode).toBe(201);
      const pvpMatchId = pvpRes.json<{ match: UnoMatchStateDto }>().match.id;

      const pvpRow = h.dbCtx.db
        .select()
        .from(gameMatches)
        .where(eq(gameMatches.id, pvpMatchId))
        .get()!;
      const pvpState = JSON.parse(pvpRow.stateJson) as Record<string, unknown>;
      pvpState.activeColor = 'red';
      pvpState.discardPile = [{ id: 'r_2_a', color: 'red', value: '2' }];
      pvpState.p1Hand = [
        { id: 'r_9_a', color: 'red', value: '9' },
        { id: 'g_7_a', color: 'green', value: '7' },
      ];
      pvpState.p2Hand = [
        { id: 'b_4_a', color: 'blue', value: '4' },
        { id: 'y_6_a', color: 'yellow', value: '6' },
      ];
      h.dbCtx.db
        .update(gameMatches)
        .set({ stateJson: JSON.stringify(pvpState) })
        .where(eq(gameMatches.id, pvpMatchId))
        .run();

      // Vanya forgets UNO
      const forgotRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${pvpMatchId}/play`,
        headers: { cookie: vanyaCookie },
        payload: { cardIds: ['r_9_a'], callUno: false },
      });
      expect(forgotRes.statusCode).toBe(200);
      expect(forgotRes.json<{ match: UnoMatchStateDto }>().match.canDeclareUno).toBe(true);

      // Tanya draws instead of catching -> window closes
      const drawInstead = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${pvpMatchId}/draw`,
        headers: { cookie: tanyaCookie },
      });
      expect(drawInstead.statusCode).toBe(200);
      expect(drawInstead.json<{ match: UnoMatchStateDto }>().match.canCatchOpponentUno).toBe(false);

      const vanyaAfter = (
        await h.app.inject({
          method: 'GET',
          url: `/api/games/uno-deluxe/matches/${pvpMatchId}`,
          headers: { cookie: vanyaCookie },
        })
      ).json<{ match: UnoMatchStateDto }>().match;
      expect(vanyaAfter.canDeclareUno).toBe(false);
    } finally {
      await h.close();
    }
  });

  it('chooses wild color from full bot hand after drawing, breaks infinite skip chains via safety fallback, and scopes bot broadcasts', async () => {
    const h = await createTestHarness(true);
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    const broadcastSpy = vi.spyOn(RealtimeHub.prototype, 'broadcastSync');
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const meRes = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: vanyaCookie },
      });
      const vanyaId = meRes.json<{ user: { id: string } }>().user.id;

      // 1. Bot draws a wild card and must pick 'blue' based on its remaining hand (not 'red' from empty hand with rng=0)
      broadcastSpy.mockClear();
      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_hard', rules: 'classic' },
      });
      expect(createRes.statusCode).toBe(201);
      const matchId = createRes.json<{ match: UnoMatchStateDto }>().match.id;
      expect(broadcastSpy).toHaveBeenCalledWith(
        expect.objectContaining({ entities: ['games'], onlyUserId: vanyaId }),
      );

      const row = h.dbCtx.db.select().from(gameMatches).where(eq(gameMatches.id, matchId)).get()!;
      const state = JSON.parse(row.stateJson) as Record<string, unknown>;
      state.activeColor = 'red';
      state.discardPile = [{ id: 'r_1_a', color: 'red', value: '1' }];
      state.p1Hand = [
        { id: 'r_2_a', color: 'red', value: '2' },
        { id: 'r_9_a', color: 'red', value: '9' },
        { id: 'y_7_a', color: 'yellow', value: '7' },
      ];
      state.p2Hand = [
        { id: 'b_3_a', color: 'blue', value: '3' },
        { id: 'b_4_a', color: 'blue', value: '4' },
        { id: 'b_5_a', color: 'blue', value: '5' },
        { id: 'b_6_a', color: 'blue', value: '6' },
      ];
      state.deck = [{ id: 'w_draw_1', color: 'wild', value: 'wild' }];
      h.dbCtx.db
        .update(gameMatches)
        .set({ stateJson: JSON.stringify(state), turnPlayer: 'p1' })
        .where(eq(gameMatches.id, matchId))
        .run();

      const playWildRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/play`,
        headers: { cookie: vanyaCookie },
        payload: { cardIds: ['r_2_a'] },
      });
      expect(playWildRes.statusCode).toBe(200);
      const afterWild = playWildRes.json<{ match: UnoMatchStateDto; botSteps: UnoBotStep[] }>();
      expect(afterWild.match.topCard.id).toBe('w_draw_1');
      expect(afterWild.match.activeColor).toBe('blue');
      expect(afterWild.match.isMyTurn).toBe(true);

      // 2. Safety cap (14) on consecutive Skip cards hands turn back to player instead of deadlocking
      const skipHand = Array.from({ length: 16 }, (_, i) => ({
        id: `r_skip_${i}`,
        color: 'red',
        value: 'skip',
      }));
      skipHand.push({ id: 'g_8_tail', color: 'green', value: '8' });

      const row2 = h.dbCtx.db.select().from(gameMatches).where(eq(gameMatches.id, matchId)).get()!;
      const state2 = JSON.parse(row2.stateJson) as Record<string, unknown>;
      state2.activeColor = 'red';
      state2.discardPile = [{ id: 'r_3_base', color: 'red', value: '3' }];
      state2.p1Hand = [
        { id: 'r_4_p1', color: 'red', value: '4' },
        { id: 'r_5_p1', color: 'red', value: '5' },
        { id: 'y_6_p1', color: 'yellow', value: '6' },
      ];
      state2.p2Hand = skipHand;
      state2.deck = [{ id: 'y_1_d', color: 'yellow', value: '1' }];
      h.dbCtx.db
        .update(gameMatches)
        .set({ stateJson: JSON.stringify(state2), turnPlayer: 'p1' })
        .where(eq(gameMatches.id, matchId))
        .run();

      const skipRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/play`,
        headers: { cookie: vanyaCookie },
        payload: { cardIds: ['r_4_p1'] },
      });
      expect(skipRes.statusCode).toBe(200);
      const afterSkip = skipRes.json<{ match: UnoMatchStateDto }>().match;
      expect(afterSkip.status).toBe('playing');
      expect(afterSkip.isMyTurn).toBe(true);

      const dbRowAfterSkip = h.dbCtx.db
        .select({ turnPlayer: gameMatches.turnPlayer })
        .from(gameMatches)
        .where(eq(gameMatches.id, matchId))
        .get()!;
      expect(dbRowAfterSkip.turnPlayer).toBe('p1');

      // 3. Surrendering a started bot match includes 'analytics' and keeps onlyUserId
      broadcastSpy.mockClear();
      const surrenderRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/surrender`,
        headers: { cookie: vanyaCookie },
      });
      expect(surrenderRes.statusCode).toBe(200);
      expect(surrenderRes.json<{ match: UnoMatchStateDto }>().match.status).toBe('finished');
      expect(broadcastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          entities: expect.arrayContaining(['games', 'analytics']),
          onlyUserId: vanyaId,
        }),
      );
    } finally {
      randomSpy.mockRestore();
      broadcastSpy.mockRestore();
      await h.close();
    }
  });

  it('allows stacking +4 on +2 (total +6, color change) in stack mode while keeping +2 rejected on +4', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/uno-deluxe/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'stack' },
      });
      expect(createRes.statusCode).toBe(201);
      const matchId = createRes.json<{ match: UnoMatchStateDto }>().match.id;

      const row = h.dbCtx.db.select().from(gameMatches).where(eq(gameMatches.id, matchId)).get()!;
      const state = JSON.parse(row.stateJson) as Record<string, unknown>;
      state.activeColor = 'red';
      state.discardPile = [{ id: 'r_5_a', color: 'red', value: '5' }];
      state.pendingDraw = 0;
      state.pendingDrawType = null;
      state.p1Hand = [
        { id: 'r_draw2_a', color: 'red', value: 'draw2' },
        { id: 'b_draw2_a', color: 'blue', value: 'draw2' },
        { id: 'y_3_a', color: 'yellow', value: '3' },
      ];
      state.p2Hand = [
        { id: 'w4_1', color: 'wild', value: 'wild4' },
        { id: 'g_7_a', color: 'green', value: '7' },
        { id: 'g_8_a', color: 'green', value: '8' },
      ];
      state.deck = Array.from({ length: 10 }, (_, i) => ({
        id: `y_d_${i}`,
        color: 'yellow',
        value: String(i % 10),
      }));
      h.dbCtx.db
        .update(gameMatches)
        .set({ stateJson: JSON.stringify(state), turnPlayer: 'p1' })
        .where(eq(gameMatches.id, matchId))
        .run();

      // Vanya plays red +2 -> pendingDraw becomes 2 ('draw2')
      const p1Play = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/play`,
        headers: { cookie: vanyaCookie },
        payload: { cardIds: ['r_draw2_a'] },
      });
      expect(p1Play.statusCode).toBe(200);
      expect(p1Play.json<{ match: UnoMatchStateDto }>().match).toMatchObject({
        pendingDraw: 2,
        pendingDrawType: 'draw2',
      });

      // Tanya sees w4_1 as playable, must supply chosenColor
      const tanyaView = await h.app.inject({
        method: 'GET',
        url: `/api/games/uno-deluxe/matches/${matchId}`,
        headers: { cookie: tanyaCookie },
      });
      expect(tanyaView.json<{ match: UnoMatchStateDto }>().match.playableCardIds).toEqual(['w4_1']);

      const missingColor = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/play`,
        headers: { cookie: tanyaCookie },
        payload: { cardIds: ['w4_1'] },
      });
      expect(missingColor.statusCode).toBe(400);

      // Tanya stacks +4 on +2 and picks green -> pendingDraw becomes 6 ('wild4')
      const p2Play = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/play`,
        headers: { cookie: tanyaCookie },
        payload: { cardIds: ['w4_1'], chosenColor: 'green' },
      });
      expect(p2Play.statusCode).toBe(200);
      expect(p2Play.json<{ match: UnoMatchStateDto }>().match).toMatchObject({
        pendingDraw: 6,
        pendingDrawType: 'wild4',
        activeColor: 'green',
      });

      // Vanya cannot stack +2 on top of +4
      const vanyaView = await h.app.inject({
        method: 'GET',
        url: `/api/games/uno-deluxe/matches/${matchId}`,
        headers: { cookie: vanyaCookie },
      });
      expect(vanyaView.json<{ match: UnoMatchStateDto }>().match.playableCardIds).toEqual([]);

      const rejectDraw2 = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/play`,
        headers: { cookie: vanyaCookie },
        payload: { cardIds: ['b_draw2_a'] },
      });
      expect(rejectDraw2.statusCode).toBe(400);

      // Vanya draws the stacked 6-card penalty (2 remaining + 6 = 8)
      const drawRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/uno-deluxe/matches/${matchId}/draw`,
        headers: { cookie: vanyaCookie },
      });
      expect(drawRes.statusCode).toBe(200);
      const afterDraw = drawRes.json<{ match: UnoMatchStateDto }>().match;
      expect(afterDraw.pendingDraw).toBe(0);
      expect(afterDraw.pendingDrawType).toBeNull();
      expect(afterDraw.myHand).toHaveLength(8);
    } finally {
      await h.close();
    }
  });
});
