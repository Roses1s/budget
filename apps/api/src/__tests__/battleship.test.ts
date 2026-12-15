import {
  generateRandomFleet,
  type BattleshipListResponse,
  type BattleshipMatchStateDto,
  type ShipPlacement,
  type WsServerMessage,
} from '@budget/shared';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createTestHarness } from './test-helpers.js';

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
        payload: { ships: generateRandomFleet() },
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
        payload: { ships: generateRandomFleet() },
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
        payload: { ships: generateRandomFleet() },
      });
      await h.app.inject({
        method: 'POST',
        url: `/api/games/battleship/matches/${pvp.id}/fleet`,
        headers: { cookie: tanyaCookie },
        payload: { ships: generateRandomFleet() },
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
});
