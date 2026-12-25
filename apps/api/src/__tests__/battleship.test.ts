import {
  generateRandomFleet,
  type BattleshipListResponse,
  type BattleshipMatchStateDto,
  type ShipPlacement,
  type WsServerMessage,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { gameMatches } from '../db/schema.js';
import { createSeededRng, createTestHarness } from './test-helpers.js';

const VANYA = { email: 'vanya@tanyavanya.ru', password: 'Password123!' };
const TANYA = { email: 'tanya@tanyavanya.ru', password: 'Password456!' };

function makeNamedFleet(prefix: string): ShipPlacement[] {
  return [
    { id: `${prefix}_4a`, x: 0, y: 0, length: 4, orientation: 'h' },
    { id: `${prefix}_3a`, x: 0, y: 2, length: 3, orientation: 'h' },
    { id: `${prefix}_3b`, x: 5, y: 2, length: 3, orientation: 'h' },
    { id: `${prefix}_2a`, x: 0, y: 4, length: 2, orientation: 'h' },
    { id: `${prefix}_2b`, x: 3, y: 4, length: 2, orientation: 'h' },
    { id: `${prefix}_2c`, x: 6, y: 4, length: 2, orientation: 'h' },
    { id: `${prefix}_1a`, x: 0, y: 6, length: 1, orientation: 'h' },
    { id: `${prefix}_1b`, x: 2, y: 6, length: 1, orientation: 'h' },
    { id: `${prefix}_1c`, x: 4, y: 6, length: 1, orientation: 'h' },
    { id: `${prefix}_1d`, x: 6, y: 6, length: 1, orientation: 'h' },
  ];
}

describe('Stage 5: Battleship API, Bot, PvP & Zero-Ship-Leak Guarantee', () => {
  it('NEVER leaks opponent unsunk ship coordinates in PvP REST responses or WS frames', async () => {
    const h = await createTestHarness(true);
    try {
      const address = await h.app.listen({ host: '127.0.0.1', port: 0 });
      const wsUrl = address.replace(/^http/, 'ws') + '/api/ws';

      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      const vanyaWs = new WebSocket(wsUrl, { headers: { cookie: vanyaCookie } });
      const vanyaWsRawMessages: string[] = [];
      await new Promise<void>((resolve) => {
        vanyaWs.on('message', (raw) => {
          const text = raw.toString('utf8');
          vanyaWsRawMessages.push(text);
          const msg = JSON.parse(text) as WsServerMessage;
          if (msg.type === 'connected') resolve();
        });
      });

      // Vanya creates a PvP match
      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp' },
      });
      expect(createRes.statusCode).toBe(201);
      const matchId = createRes.json<{ match: BattleshipMatchStateDto }>().match.id;

      // Both players submit fleets with distinctive IDs
      const vanyaFleet = makeNamedFleet('SECRET_VANYA');
      const tanyaFleet = makeNamedFleet('SECRET_TANYA');

      const vFleetRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${matchId}/fleet`,
        headers: { cookie: vanyaCookie },
        payload: { ships: vanyaFleet },
      });
      expect(vFleetRes.statusCode).toBe(200);
      expect(vFleetRes.json<{ match: BattleshipMatchStateDto }>().match.status).toBe('setup');

      const tFleetRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${matchId}/fleet`,
        headers: { cookie: tanyaCookie },
        payload: { ships: tanyaFleet },
      });
      expect(tFleetRes.statusCode).toBe(200);
      const tanyaBodyRaw = tFleetRes.body;

      // CRITICAL LEAK CHECK #1: Tanya's response MUST NOT contain any of Vanya's ship IDs
      expect(tanyaBodyRaw).not.toContain('SECRET_VANYA');
      expect(
        tFleetRes.json<{ match: BattleshipMatchStateDto }>().match.opponentBoard.revealedShips,
      ).toEqual([]);

      // CRITICAL LEAK CHECK #2: Vanya's GET state MUST NOT contain any of Tanya's ship IDs
      const vanyaGet = await h.app.inject({
        method: 'GET',
        url: `/api/games/battleship/matches/${matchId}`,
        headers: { cookie: vanyaCookie },
      });
      expect(vanyaGet.statusCode).toBe(200);
      expect(vanyaGet.body).not.toContain('SECRET_TANYA');
      const vanyaState = vanyaGet.json<{ match: BattleshipMatchStateDto }>().match;
      expect(vanyaState.status).toBe('playing');
      expect(vanyaState.isMyTurn).toBe(true);
      expect(vanyaState.opponentBoard.revealedShips).toEqual([]);

      // CRITICAL LEAK CHECK #3: WebSocket messages received by Vanya MUST NOT leak ship data
      await new Promise((r) => setTimeout(r, 80));
      const allWsText = vanyaWsRawMessages.join('\n');
      expect(allWsText).toContain('"games"');
      expect(allWsText).not.toContain('SECRET_TANYA');
      expect(allWsText).not.toContain('SECRET_VANYA');

      // Tanya tries to shoot out of turn -> 409
      const outOfTurn = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${matchId}/shot`,
        headers: { cookie: tanyaCookie },
        payload: { x: 0, y: 0 },
      });
      expect(outOfTurn.statusCode).toBe(409);

      // Vanya hits (but does NOT sink) Tanya's 4-cell ship at (0,0) -> still hidden from revealedShips!
      const hitRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${matchId}/shot`,
        headers: { cookie: vanyaCookie },
        payload: { x: 0, y: 0 },
      });
      expect(hitRes.statusCode).toBe(200);
      expect(hitRes.json<{ result: string }>().result).toBe('hit');
      expect(hitRes.body).not.toContain('SECRET_TANYA');
      expect(hitRes.json<{ match: BattleshipMatchStateDto }>().match.isMyTurn).toBe(true);

      // Vanya sinks Tanya's 1-cell ship at (0,6) -> ONLY SECRET_TANYA_1a revealed, all other 9 still hidden!
      const sinkRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${matchId}/shot`,
        headers: { cookie: vanyaCookie },
        payload: { x: 0, y: 6 },
      });
      expect(sinkRes.statusCode).toBe(200);
      expect(sinkRes.json<{ result: string }>().result).toBe('sunk');
      const afterSink = sinkRes.json<{ match: BattleshipMatchStateDto }>().match;
      expect(afterSink.opponentBoard.revealedShips).toHaveLength(1);
      expect(afterSink.opponentBoard.revealedShips[0]?.id).toBe('SECRET_TANYA_1a');
      expect(sinkRes.body).not.toContain('SECRET_TANYA_4a');
      expect(sinkRes.body).not.toContain('SECRET_TANYA_1b');

      // Vanya misses at (9,9) -> turn passes to Tanya
      const missRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${matchId}/shot`,
        headers: { cookie: vanyaCookie },
        payload: { x: 9, y: 9 },
      });
      expect(missRes.statusCode).toBe(200);
      expect(missRes.json<{ match: BattleshipMatchStateDto }>().match.isMyTurn).toBe(false);

      // Tanya surrenders -> Vanya wins, stats updated, and remaining ships revealed post-game
      const surrenderRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${matchId}/surrender`,
        headers: { cookie: tanyaCookie },
      });
      expect(surrenderRes.statusCode).toBe(200);
      const finalTanya = surrenderRes.json<{ match: BattleshipMatchStateDto }>().match;
      expect(finalTanya.status).toBe('finished');
      expect(finalTanya.didIWin).toBe(false);
      expect(finalTanya.opponentBoard.revealedShips).toHaveLength(10);

      const listVanya = (
        await h.app.inject({
          method: 'GET',
          url: '/api/games/battleship/matches',
          headers: { cookie: vanyaCookie },
        })
      ).json<BattleshipListResponse>();
      expect(listVanya.stats.pvpMyWins).toBe(1);
      expect(listVanya.stats.pvpPartnerWins).toBe(0);

      vanyaWs.close();
    } finally {
      await h.close();
    }
  });

  it('plays server-authoritative match vs medium bot without leaking bot fleet', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);

      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_medium' },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json<{ match: BattleshipMatchStateDto }>().match;
      expect(created.opponentBoard.ready).toBe(true);
      expect(created.opponentBoard.revealedShips).toEqual([]);

      // Submit player fleet -> transitions immediately to 'playing'
      const fleetRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${created.id}/fleet`,
        headers: { cookie: vanyaCookie },
        payload: { ships: generateRandomFleet(createSeededRng(101)) },
      });
      expect(fleetRes.statusCode).toBe(200);
      const playing = fleetRes.json<{ match: BattleshipMatchStateDto }>().match;
      expect(playing.status).toBe('playing');
      expect(playing.isMyTurn).toBe(true);
      expect(playing.opponentBoard.revealedShips).toEqual([]);

      // Fire until a miss happens so bot executes at least one turn
      let botActed = false;
      for (let y = 0; y < 10 && !botActed; y++) {
        for (let x = 0; x < 10 && !botActed; x++) {
          const shotRes = await h.app.inject({
            method: 'POST',
            url: `/api/games/battleship/matches/${created.id}/shot`,
            headers: { cookie: vanyaCookie },
            payload: { x, y },
          });
          if (shotRes.statusCode !== 200) continue;
          const payload = shotRes.json<{
            result: string;
            botShots: Array<{ x: number; y: number; result: string }>;
            match: BattleshipMatchStateDto;
          }>();
          if (payload.result === 'miss') {
            expect(payload.botShots.length).toBeGreaterThanOrEqual(1);
            expect(payload.match.myBoard.incomingShots.length).toBeGreaterThanOrEqual(1);
            botActed = true;
          }
        }
      }
      expect(botActed).toBe(true);
    } finally {
      await h.close();
    }
  });

  it('supports hard bot, salvo rules, quick reactions, idempotent PvP rematch, and pendingTurnsCount', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      // 1. Hard bot + Salvo mode: 10 shots per initial salvo, then bot fires a salvo back
      const salvoCreate = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_hard', rules: 'salvo' },
      });
      expect(salvoCreate.statusCode).toBe(201);
      const salvoMatch = salvoCreate.json<{ match: BattleshipMatchStateDto }>().match;
      expect(salvoMatch.mode).toBe('bot_hard');
      expect(salvoMatch.rules).toBe('salvo');

      const salvoFleet = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${salvoMatch.id}/fleet`,
        headers: { cookie: vanyaCookie },
        payload: { ships: generateRandomFleet(createSeededRng(201)) },
      });
      expect(salvoFleet.statusCode).toBe(200);
      const started = salvoFleet.json<{ match: BattleshipMatchStateDto }>().match;
      expect(started.shotsLeftInTurn).toBe(10);
      expect(started.opponentBoard.fleetTiers).toHaveLength(4);

      // Fire 10 distinct unshot cells -> 10th shot triggers hard bot's salvo!
      let lastBotShots: Array<{ x: number; y: number; result: string }> = [];
      let currentMatch = started;
      for (let i = 0; i < 10 && currentMatch.status === 'playing'; i++) {
        const shotKeys = new Set(currentMatch.opponentBoard.myShots.map((s) => `${s.x},${s.y}`));
        let target: { x: number; y: number } | null = null;
        for (let y = 0; y < 10 && !target; y++) {
          for (let x = 0; x < 10 && !target; x++) {
            if (!shotKeys.has(`${x},${y}`)) target = { x, y };
          }
        }
        expect(target).not.toBeNull();
        const res = await h.app.inject({
          method: 'POST',
          url: `/api/games/battleship/matches/${salvoMatch.id}/shot`,
          headers: { cookie: vanyaCookie },
          payload: target!,
        });
        expect(res.statusCode).toBe(200);
        const body = res.json<{
          botShots: Array<{ x: number; y: number; result: string }>;
          match: BattleshipMatchStateDto;
        }>();
        lastBotShots = body.botShots;
        currentMatch = body.match;
      }
      expect(lastBotShots.length).toBeGreaterThanOrEqual(1);
      expect(currentMatch.recentShots.length).toBeGreaterThanOrEqual(1);

      // 2. PvP quick reaction, pendingTurnsCount, surrender, and idempotent rematch
      const pvpCreate = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'classic' },
      });
      expect(pvpCreate.statusCode).toBe(201);
      const pvp = pvpCreate.json<{ match: BattleshipMatchStateDto }>().match;

      // Tanya should see pendingTurnsCount >= 1 because she needs to place her fleet
      const tanyaList = (
        await h.app.inject({
          method: 'GET',
          url: '/api/games/battleship/matches',
          headers: { cookie: tanyaCookie },
        })
      ).json<BattleshipListResponse>();
      expect(tanyaList.pendingTurnsCount).toBeGreaterThanOrEqual(1);

      // Quick phrase reaction
      const reactRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp.id}/reaction`,
        headers: { cookie: vanyaCookie },
        payload: { text: 'Красивый выстрел!' },
      });
      expect(reactRes.statusCode).toBe(200);
      expect(reactRes.json<{ match: BattleshipMatchStateDto }>().match.lastReaction?.text).toBe(
        'Красивый выстрел!',
      );

      // Finish via fleet + surrender, then rematch idempotently
      await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp.id}/fleet`,
        headers: { cookie: vanyaCookie },
        payload: { ships: generateRandomFleet(createSeededRng(301)) },
      });
      await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp.id}/fleet`,
        headers: { cookie: tanyaCookie },
        payload: { ships: generateRandomFleet(createSeededRng(302)) },
      });
      await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp.id}/surrender`,
        headers: { cookie: tanyaCookie },
      });

      const rematch1 = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp.id}/rematch`,
        headers: { cookie: vanyaCookie },
      });
      expect(rematch1.statusCode).toBe(201);
      const rematchMatch1 = rematch1.json<{ match: BattleshipMatchStateDto }>().match;

      // Tanya clicking rematch joins the exact same rematch match (idempotent)
      const rematch2 = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp.id}/rematch`,
        headers: { cookie: tanyaCookie },
      });
      expect(rematch2.statusCode).toBe(200);
      expect(rematch2.json<{ match: BattleshipMatchStateDto }>().match.id).toBe(rematchMatch1.id);
    } finally {
      await h.close();
    }
  });

  it('enforces 1 active PvP match (bots unrestricted), wager + coupon claim, and matchSummary stats', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      // 1. Create a PvP match with a wager ("Партия на желание")
      const createPvp1 = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'classic', wager: 'Кофе в постель' },
      });
      expect(createPvp1.statusCode).toBe(201);
      const pvp1 = createPvp1.json<{ match: BattleshipMatchStateDto }>().match;
      expect(pvp1.wager).toBe('Кофе в постель');
      expect(pvp1.wagerClaimed).toBe(false);

      // 2. Second active PvP match is rejected with 409 Conflict
      const createPvp2 = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: tanyaCookie },
        payload: { mode: 'pvp', rules: 'classic' },
      });
      expect(createPvp2.statusCode).toBe(409);

      // 3. Bot matches are unrestricted even while a PvP match is active
      const createBot = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot_medium', rules: 'classic' },
      });
      expect(createBot.statusCode).toBe(201);

      // 4. Deterministic fleets so Vanya sinks Tanya's 4-deck battleship in a 4-hit streak
      const vanyaShips = [
        { id: 's1', x: 0, y: 0, length: 4, orientation: 'h' as const },
        { id: 's2', x: 0, y: 2, length: 3, orientation: 'h' as const },
        { id: 's3', x: 4, y: 2, length: 3, orientation: 'h' as const },
        { id: 's4', x: 0, y: 4, length: 2, orientation: 'h' as const },
        { id: 's5', x: 3, y: 4, length: 2, orientation: 'h' as const },
        { id: 's6', x: 6, y: 4, length: 2, orientation: 'h' as const },
        { id: 's7', x: 0, y: 6, length: 1, orientation: 'h' as const },
        { id: 's8', x: 2, y: 6, length: 1, orientation: 'h' as const },
        { id: 's9', x: 4, y: 6, length: 1, orientation: 'h' as const },
        { id: 's10', x: 6, y: 6, length: 1, orientation: 'h' as const },
      ];
      const tanyaShips = vanyaShips.map((s) => ({ ...s }));

      await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp1.id}/fleet`,
        headers: { cookie: vanyaCookie },
        payload: { ships: vanyaShips },
      });
      await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp1.id}/fleet`,
        headers: { cookie: tanyaCookie },
        payload: { ships: tanyaShips },
      });

      // Vanya sinks Tanya's 4-deck ship at (0..3, 0), then misses once at (9, 9)
      for (let x = 0; x < 4; x++) {
        const res = await h.app.inject({
          method: 'POST',
          url: `/api/games/battleship/matches/${pvp1.id}/shot`,
          headers: { cookie: vanyaCookie },
          payload: { x, y: 0 },
        });
        expect(res.statusCode).toBe(200);
      }
      const missRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp1.id}/shot`,
        headers: { cookie: vanyaCookie },
        payload: { x: 9, y: 9 },
      });
      expect(missRes.statusCode).toBe(200);

      // Tanya surrenders -> Vanya wins!
      const surrenderRes = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp1.id}/surrender`,
        headers: { cookie: tanyaCookie },
      });
      expect(surrenderRes.statusCode).toBe(200);

      // 5. Verify matchSummary stats exclude auto halo dots and track streaks + 4-deck
      const vanyaFinal = (
        await h.app.inject({
          method: 'GET',
          url: `/api/games/battleship/matches/${pvp1.id}`,
          headers: { cookie: vanyaCookie },
        })
      ).json<{ match: BattleshipMatchStateDto }>().match;

      expect(vanyaFinal.status).toBe('finished');
      expect(vanyaFinal.didIWin).toBe(true);
      expect(vanyaFinal.matchSummary).not.toBeNull();
      // 4 hits + 1 manual miss = 5 shots (auto halo dots around 4-deck are NOT counted!)
      expect(vanyaFinal.matchSummary?.me.shots).toBe(5);
      expect(vanyaFinal.matchSummary?.me.hits).toBe(4);
      expect(vanyaFinal.matchSummary?.me.accuracyPercent).toBe(80);
      expect(vanyaFinal.matchSummary?.me.bestStreak).toBe(4);
      expect(vanyaFinal.matchSummary?.me.sunkShips).toBe(1);
      expect(vanyaFinal.matchSummary?.firstBattleshipSunkBy).toBe('me');

      // 6. Loser cannot claim wager (403)
      const loserClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp1.id}/claim-wager`,
        headers: { cookie: tanyaCookie },
      });
      expect(loserClaim.statusCode).toBe(403);

      // 7. Winner claims wager -> creates a real coupon in Together -> Coupons!
      const winnerClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp1.id}/claim-wager`,
        headers: { cookie: vanyaCookie },
      });
      expect(winnerClaim.statusCode).toBe(201);
      const claimPayload = winnerClaim.json<{
        couponId: string;
        match: BattleshipMatchStateDto;
      }>();
      expect(claimPayload.couponId).toBeTruthy();
      expect(claimPayload.match.wagerClaimed).toBe(true);
      expect(claimPayload.match.wagerCouponId).toBe(claimPayload.couponId);
      const claimedRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, pvp1.id)).get();
      expect(claimedRow).toBeDefined();
      const claimedState = JSON.parse(claimedRow!.stateJson) as Record<string, unknown>;
      expect(claimedState.wagerCouponId).toBe(claimPayload.couponId);
      expect(claimedState).not.toHaveProperty('wagerClaimed');

      // Duplicate claim is blocked with 409
      const dupClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp1.id}/claim-wager`,
        headers: { cookie: vanyaCookie },
      });
      expect(dupClaim.statusCode).toBe(409);

      // Coupon exists in /api/together with Coffee icon
      const togetherRes = await h.app.inject({
        method: 'GET',
        url: '/api/together',
        headers: { cookie: vanyaCookie },
      });
      expect(togetherRes.statusCode).toBe(200);
      const togetherData = togetherRes.json<{
        coupons: Array<{ id: string; title: string; icon: string; status: string }>;
      }>();
      const createdCoupon = togetherData.coupons.find((c) => c.id === claimPayload.couponId);
      expect(createdCoupon).toBeDefined();
      expect(createdCoupon?.title).toBe('Кофе в постель');
      expect(createdCoupon?.icon).toBe('Coffee');
      expect(createdCoupon?.status).toBe('active');

      // 8. After finishing PvP match, a new PvP match can be created again (and cancelled in setup)
      const createPvp3 = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: tanyaCookie },
        payload: { mode: 'pvp', rules: 'classic', wager: 'Массаж 20 минут' },
      });
      expect(createPvp3.statusCode).toBe(201);
      const pvp3 = createPvp3.json<{ match: BattleshipMatchStateDto }>().match;

      // Cancelling during setup abandons the match -> wager cannot be claimed (409)
      await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp3.id}/surrender`,
        headers: { cookie: tanyaCookie },
      });
      const abandonedClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp3.id}/claim-wager`,
        headers: { cookie: vanyaCookie },
      });
      expect(abandonedClaim.statusCode).toBe(409);

      // Rematch after abandoned wagered match is allowed and resets wager to null
      const abandonedRematch = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp3.id}/rematch`,
        headers: { cookie: vanyaCookie },
      });
      expect(abandonedRematch.statusCode).toBe(201);
      const rmMatch = abandonedRematch.json<{ match: BattleshipMatchStateDto }>().match;
      expect(rmMatch.wager).toBeNull();
    } finally {
      await h.close();
    }
  });

  it('preserves legacy claimed Battleship wagers without a coupon id and rejects a duplicate claim', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      await h.loginAs(TANYA.email, TANYA.password);
      const createRes = await h.app.inject({
        method: 'POST',
        url: '/api/games/battleship/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'pvp', rules: 'classic', wager: 'Кофе в постель' },
      });
      expect(createRes.statusCode).toBe(201);
      const match = createRes.json<{ match: BattleshipMatchStateDto }>().match;
      const row = h.db.select().from(gameMatches).where(eq(gameMatches.id, match.id)).get();
      expect(row).toBeDefined();
      if (!row) throw new Error('created Battleship match is missing from the database');

      const legacyState = JSON.parse(row.stateJson) as Record<string, unknown>;
      legacyState.wagerClaimed = true;
      delete legacyState.wagerCouponId;
      h.db
        .update(gameMatches)
        .set({
          status: 'finished',
          winnerRole: 'p1',
          finishedAt: row.updatedAt,
          stateJson: JSON.stringify(legacyState),
        })
        .where(eq(gameMatches.id, match.id))
        .run();

      const getRes = await h.app.inject({
        method: 'GET',
        url: `/api/games/battleship/matches/${match.id}`,
        headers: { cookie: vanyaCookie },
      });
      expect(getRes.statusCode).toBe(200);
      const legacyMatch = getRes.json<{ match: BattleshipMatchStateDto }>().match;
      expect(legacyMatch.wagerClaimed).toBe(true);
      expect(legacyMatch.wagerCouponId).toBeNull();

      const duplicateClaim = await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${match.id}/claim-wager`,
        headers: { cookie: vanyaCookie },
      });
      expect(duplicateClaim.statusCode).toBe(409);

      const afterClaimRow = h.db
        .select()
        .from(gameMatches)
        .where(eq(gameMatches.id, match.id))
        .get();
      expect(afterClaimRow).toBeDefined();
      if (!afterClaimRow) throw new Error('legacy Battleship row disappeared');
      const afterClaimState = JSON.parse(afterClaimRow.stateJson) as Record<string, unknown>;
      expect(afterClaimState.wagerClaimed).toBe(true);
      expect(afterClaimState.wagerCouponId).toBeUndefined();
    } finally {
      await h.close();
    }
  });

  it('R3: G-038 restricts bestAccuracyPercent/fastestWinMoves to PvP with hits>=20 and pvpCurrentStreak to count>=2', async () => {
    const h = await createTestHarness();
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);
      const vanyaId = (
        await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: vanyaCookie } })
      ).json<{ user: { id: string } }>().user.id;
      const tanyaId = (
        await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: tanyaCookie } })
      ).json<{ user: { id: string } }>().user.id;
      const ts = h.getTime();
      const makeShots = (count: number) =>
        Array.from({ length: count }, (_, i) => ({
          x: i % 10,
          y: Math.floor(i / 10),
          result: 'hit',
          at: ts,
        }));
      const emptyBoard = (hits: number) => ({
        ready: true,
        ships: [],
        shotsReceived: makeShots(hits),
      });

      h.dbCtx.db
        .insert(gameMatches)
        .values([
          // Bot 20/20 win -> must NOT count toward PvP records
          {
            id: 'bs-bot-perfect',
            gameId: 'battleship',
            mode: 'bot_easy',
            status: 'finished',
            player1Id: vanyaId,
            player2Id: null,
            turnPlayer: 'p1',
            winnerRole: 'p1',
            stateJson: JSON.stringify({
              rules: 'classic',
              p1: emptyBoard(0),
              p2: emptyBoard(20),
              shotsLog: [],
            }),
            createdAt: ts - 2000,
            updatedAt: ts - 2000,
            finishedAt: ts - 2000,
          },
          // PvP early surrender after 5/5 hits -> must NOT count as 100% accuracy; streak 1 -> null
          {
            id: 'bs-pvp-early',
            gameId: 'battleship',
            mode: 'pvp',
            status: 'finished',
            player1Id: vanyaId,
            player2Id: tanyaId,
            turnPlayer: 'p1',
            winnerRole: 'p1',
            stateJson: JSON.stringify({
              rules: 'classic',
              p1: emptyBoard(0),
              p2: emptyBoard(5),
              shotsLog: [],
            }),
            createdAt: ts - 1000,
            updatedAt: ts - 1000,
            finishedAt: ts - 1000,
          },
        ])
        .run();

      const list1 = (
        await h.app.inject({
          method: 'GET',
          url: '/api/games/battleship/matches',
          headers: { cookie: vanyaCookie },
        })
      ).json<BattleshipListResponse>();
      expect(list1.stats.bestAccuracyPercent).toBeNull();
      expect(list1.stats.fastestWinMoves).toBeNull();
      expect(list1.stats.pvpCurrentStreak).toBeNull();
      expect(list1.stats.botWins).toBe(1);
      expect(list1.stats.pvpMyWins).toBe(1);
    } finally {
      await h.close();
    }
  });
});
