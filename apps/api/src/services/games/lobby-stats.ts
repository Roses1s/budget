import {
  GAME_SHORT_TITLES,
  GAME_SLUGS,
  pluralizeRu,
  type GameAchievementDto,
  type GameHistoryItemDto,
  type GameHistoryOutcome,
  type GameLeaderPerGameDto,
  type GameMonthlyCupDto,
  type GamesHistoryResponse,
  type GameSlug,
} from '@budget/shared';
import { type GameMatchRow } from '../../db/schema.js';
import { currentMoscowHour, currentMoscowMonth } from '../../lib/date.js';

const GAME_SLUG_SET: ReadonlySet<string> = new Set(GAME_SLUGS);

export interface MatchSortKey {
  id: string;
  finishedAt: number | null;
  updatedAt: number;
}

export function compareMatchesByFinishedAsc(a: MatchSortKey, b: MatchSortKey): number {
  const diff = (a.finishedAt ?? a.updatedAt) - (b.finishedAt ?? b.updatedAt);
  return diff !== 0 ? diff : a.id.localeCompare(b.id);
}

export function compareMatchesByFinishedDesc(a: MatchSortKey, b: MatchSortKey): number {
  return compareMatchesByFinishedAsc(b, a);
}

export interface ScoreCounters {
  myWins: number;
  partnerWins: number;
  draws: number;
  total: number;
}

export function resolvePvpOutcome(
  player1Id: string,
  winnerRole: string | null,
  userId: string,
  isSync: boolean,
): GameHistoryOutcome {
  if (isSync) return 'sync';
  const myRole: 'p1' | 'p2' = player1Id === userId ? 'p1' : 'p2';
  if (winnerRole === myRole) return 'win';
  if (winnerRole === 'p1' || winnerRole === 'p2') return 'lose';
  return 'draw';
}

export function applyOutcomeToCounters(
  counters: Pick<ScoreCounters, 'myWins' | 'partnerWins' | 'draws'>,
  outcome: GameHistoryOutcome,
): void {
  if (outcome === 'win') counters.myWins += 1;
  else if (outcome === 'lose') counters.partnerWins += 1;
  else if (outcome === 'draw') counters.draws += 1;
}

export function resolveCompetitiveLeader(
  counters: Pick<ScoreCounters, 'myWins' | 'partnerWins' | 'draws'>,
): 'me' | 'partner' | 'tie' | null {
  if (counters.myWins + counters.partnerWins + counters.draws === 0) return null;
  if (counters.myWins > counters.partnerWins) return 'me';
  if (counters.partnerWins > counters.myWins) return 'partner';
  return 'tie';
}

export function computeCurrentPvpStreak(
  outcomesDesc: readonly GameHistoryOutcome[],
): { by: 'me' | 'partner'; count: number } | null {
  let leader: 'me' | 'partner' | null = null;
  let count = 0;
  for (const outcome of outcomesDesc) {
    if (outcome === 'sync') continue;
    if (outcome === 'draw') break;
    const side: 'me' | 'partner' = outcome === 'win' ? 'me' : 'partner';
    if (leader === null) {
      leader = side;
      count = 1;
    } else if (leader === side) {
      count += 1;
    } else {
      break;
    }
  }
  return leader && count >= 2 ? { by: leader, count } : null;
}

export function isQuizSyncState(gameId: string, state: RawGameState): boolean {
  return gameId === 'quiz' && state.mode === 'sync';
}

export function isKnownGameSlug(slug: string): slug is GameSlug {
  return GAME_SLUG_SET.has(slug);
}

export function isNudgeQuietHours(ts: number): boolean {
  const hour = currentMoscowHour(ts);
  return hour < 9 || hour >= 21;
}

export type RawGameState = Record<string, unknown>;

/**
 * Намеренно мягкий парсер `stateJson` для read-only агрегаций лобби (`attention`, `overview`,
 * `history`, `analytics`): одна повреждённая историческая запись не должна ронять весь экран.
 * Все мутации обязаны использовать строгий `parseGameStateJson` (HTTP 500).
 */
export function parseRawGameState(raw: string): RawGameState {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as RawGameState;
    }
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[games] ignoring malformed legacy stateJson in read-only aggregation:', err);
    }
  }
  return {};
}

export function extractMatchWager(state: RawGameState): string | null {
  if (typeof state.wager !== 'string') return null;
  const trimmed = state.wager.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isMatchWagerClaimed(state: RawGameState): boolean {
  return Boolean(
    (typeof state.wagerCouponId === 'string' && state.wagerCouponId.length > 0) ||
    state.wagerClaimed === true,
  );
}

export function extractEffectiveLastNudgeAt(
  state: RawGameState,
  matchUpdatedAt: number,
): number | null {
  const raw = state.lastNudgeAt;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  // A newer move updates `row.updatedAt`, so a nudge from an earlier turn no longer applies.
  if (raw < matchUpdatedAt) return null;
  return raw;
}

export interface MatchTurnEvaluation {
  needsMyAction: boolean;
  waitingForPartner: boolean;
  myActionLabel: string;
  waitingLabel: string;
}

export function evaluateActiveMatchTurn(
  row: Pick<GameMatchRow, 'gameId' | 'status' | 'turnPlayer'>,
  myRole: 'p1' | 'p2',
  state: RawGameState,
): MatchTurnEvaluation {
  const oppRole: 'p1' | 'p2' = myRole === 'p1' ? 'p2' : 'p1';

  if (row.gameId === 'battleship') {
    if (row.status === 'setup') {
      const myBoard = state[myRole] as { ready?: unknown } | undefined;
      const oppBoard = state[oppRole] as { ready?: unknown } | undefined;
      const myReady = myBoard?.ready === true;
      const oppReady = oppBoard?.ready === true;
      if (myReady && oppReady) {
        const isMine = row.turnPlayer === myRole;
        return {
          needsMyAction: isMine,
          waitingForPartner: !isMine,
          myActionLabel: 'Ваш ход',
          waitingLabel: 'Ход партнёра',
        };
      }
      return {
        needsMyAction: !myReady,
        waitingForPartner: myReady && !oppReady,
        myActionLabel: 'Расставьте флот',
        waitingLabel: 'Расставляет флот',
      };
    }
    const isMine = row.turnPlayer === myRole;
    return {
      needsMyAction: isMine,
      waitingForPartner: !isMine,
      myActionLabel: 'Ваш ход',
      waitingLabel: 'Ход партнёра',
    };
  }

  if (row.gameId === 'gomoku') {
    const isMine = row.status === 'playing' && row.turnPlayer === myRole;
    const isOpp = row.status === 'playing' && row.turnPlayer === oppRole;
    return {
      needsMyAction: isMine,
      waitingForPartner: isOpp,
      myActionLabel: 'Ваш ход',
      waitingLabel: 'Ход партнёра',
    };
  }

  if (row.gameId === 'quiz') {
    const isSync = state.mode === 'sync';
    const isMine = row.status === 'playing' && row.turnPlayer === myRole;
    const isOpp = row.status === 'playing' && row.turnPlayer === oppRole;
    return {
      needsMyAction: isMine,
      waitingForPartner: isOpp,
      myActionLabel: isSync ? 'Ответьте на блиц на совпадение' : 'Пройдите викторину',
      waitingLabel: isSync ? 'Отвечает на блиц' : 'Проходит викторину',
    };
  }

  if (row.gameId === 'uno-deluxe' && row.status === 'playing') {
    const oppVulnerable = state.unoVulnerable === oppRole;
    if (row.turnPlayer === myRole) {
      return {
        needsMyAction: true,
        waitingForPartner: false,
        myActionLabel: oppVulnerable ? 'Ваш ход · можно поймать на УНО!' : 'Ваш ход',
        waitingLabel: 'Ход партнёра',
      };
    }
    if (oppVulnerable) {
      return {
        needsMyAction: true,
        waitingForPartner: false,
        myActionLabel: 'Поймайте на «УНО!» (+2)',
        waitingLabel: 'Ход партнёра',
      };
    }
    return {
      needsMyAction: false,
      waitingForPartner: true,
      myActionLabel: 'Ваш ход',
      waitingLabel: 'Ход партнёра',
    };
  }

  return {
    needsMyAction: false,
    waitingForPartner: false,
    myActionLabel: 'Ваш ход',
    waitingLabel: 'Ход партнёра',
  };
}

function formatCountRu(count: number, one: string, few: string, many: string): string {
  return `${count} ${pluralizeRu(count, one, few, many)}`;
}

const BATTLESHIP_FULL_FLEET_HITS = 20;

function computeBattleshipWinnerStats(
  state: RawGameState,
  winnerRole: string | null,
): { accuracy: number; hits: number } | null {
  if (winnerRole !== 'p1' && winnerRole !== 'p2') return null;
  const loserRole = winnerRole === 'p1' ? 'p2' : 'p1';
  const board = state[loserRole] as { shotsReceived?: unknown } | undefined;
  if (!board || !Array.isArray(board.shotsReceived)) return null;
  let shots = 0;
  let hits = 0;
  for (const entry of board.shotsReceived) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as { result?: unknown; auto?: unknown };
    if (rec.auto === true) continue;
    shots += 1;
    if (rec.result === 'hit' || rec.result === 'sunk') hits += 1;
  }
  if (shots === 0) return null;
  return { accuracy: Math.round((hits / shots) * 100), hits };
}

function extractUnoCatchesByRole(state: RawGameState): { p1: number; p2: number } {
  const stats = state.stats as
    { p1?: { unoCatches?: unknown }; p2?: { unoCatches?: unknown } } | undefined;
  const p1 = typeof stats?.p1?.unoCatches === 'number' ? stats.p1.unoCatches : 0;
  const p2 = typeof stats?.p2?.unoCatches === 'number' ? stats.p2.unoCatches : 0;
  return { p1, p2 };
}

function formatMatchSummary(
  slug: GameSlug,
  state: RawGameState,
  winnerRole: string | null,
): string | null {
  if (slug === 'quiz') {
    const percent = typeof state.percent === 'number' ? state.percent : null;
    const correct = typeof state.correctCount === 'number' ? state.correctCount : null;
    const total = Array.isArray(state.questions) ? state.questions.length : null;
    if (state.mode === 'sync') {
      return percent !== null ? `Блиц · ${percent}% совпадений` : 'Блиц на совпадение';
    }
    if (correct !== null && total !== null && percent !== null) {
      return `${correct} из ${total} (${percent}%)`;
    }
    return null;
  }

  if (slug === 'battleship') {
    const stats = computeBattleshipWinnerStats(state, winnerRole);
    const moves = typeof state.moveCount === 'number' ? state.moveCount : null;
    if (stats !== null && moves !== null) {
      return `Точность ${stats.accuracy}% · ${formatCountRu(moves, 'ход', 'хода', 'ходов')}`;
    }
    if (stats !== null) return `Точность ${stats.accuracy}%`;
    return moves !== null ? formatCountRu(moves, 'ход', 'хода', 'ходов') : null;
  }

  if (slug === 'gomoku') {
    const moves = typeof state.moveCount === 'number' ? state.moveCount : null;
    const size = state.boardSize === 11 || state.boardSize === 15 ? state.boardSize : null;
    const parts: string[] = [];
    if (size) parts.push(`${size}×${size}`);
    if (moves !== null) parts.push(formatCountRu(moves, 'ход', 'хода', 'ходов'));
    return parts.length > 0 ? parts.join(' · ') : null;
  }

  if (slug === 'uno-deluxe') {
    const moves = typeof state.moveCount === 'number' ? state.moveCount : null;
    return moves !== null ? formatCountRu(moves, 'ход', 'хода', 'ходов') : null;
  }

  return null;
}

export type FinishedPvpMatchRow = Pick<
  GameMatchRow,
  'id' | 'gameId' | 'player1Id' | 'winnerRole' | 'stateJson' | 'finishedAt' | 'updatedAt'
>;

export interface BuildGamesHistoryOptions {
  rows: FinishedPvpMatchRow[];
  userId: string;
  myName: string;
  partnerName: string | null;
  nowMs: number;
  filterGame?: GameSlug;
  wagerOnly?: boolean;
  recentLimit?: number;
}

export function buildGamesHistory({
  rows,
  userId,
  myName,
  partnerName,
  nowMs,
  filterGame,
  wagerOnly = false,
  recentLimit = 20,
}: BuildGamesHistoryOptions): GamesHistoryResponse {
  const oppLabel = partnerName ?? 'Партнёр';
  const currentMonth = currentMoscowMonth(nowMs);

  // Process chronologically (oldest → newest) with deterministic `id` tie-breaker
  // for exact streaks and first-unlock timestamps.
  const chronological = [...rows]
    .filter((r) => isKnownGameSlug(r.gameId))
    .sort(compareMatchesByFinishedAsc);

  const perGame = new Map<
    GameSlug,
    { myWins: number; partnerWins: number; draws: number; total: number }
  >();
  for (const slug of GAME_SLUGS) {
    perGame.set(slug, { myWins: 0, partnerWins: 0, draws: 0, total: 0 });
  }

  const months = new Map<
    string,
    { myWins: number; partnerWins: number; draws: number; total: number }
  >();
  const playedGames = new Set<GameSlug>();

  let myWinsTotal = 0;
  let partnerWinsTotal = 0;
  let couponsClaimed = 0;
  let wagerMatches = 0;
  let quizSyncSum = 0;
  let quizSyncCount = 0;
  let totalUnoCatches = 0;
  let bestBattleshipAccuracy = 0;

  let curStreakLeader: 'me' | 'partner' | null = null;
  let curStreakCount = 0;
  let bestStreak: { name: string; count: number } | null = null;

  const unlockedAt: Partial<Record<GameAchievementDto['id'], number>> = {};
  const holders: Partial<Record<GameAchievementDto['id'], string | null>> = {};

  const markUnlocked = (id: GameAchievementDto['id'], ts: number, holder: string | null = null) => {
    if (unlockedAt[id] === undefined) {
      unlockedAt[id] = ts;
      holders[id] = holder;
    }
  };

  const allHistoryItems: GameHistoryItemDto[] = [];

  for (const row of chronological) {
    const slug = row.gameId;
    const ts = row.finishedAt ?? row.updatedAt;
    const state = parseRawGameState(row.stateJson);
    const myRole: 'p1' | 'p2' = row.player1Id === userId ? 'p1' : 'p2';
    const isSync = isQuizSyncState(slug, state);
    const outcome = resolvePvpOutcome(row.player1Id, row.winnerRole, userId, isSync);
    const winnerName = outcome === 'win' ? myName : outcome === 'lose' ? oppLabel : null;

    const bucket = perGame.get(slug)!;
    const monthKey = currentMoscowMonth(ts);
    let monthBucket = months.get(monthKey);
    if (!monthBucket) {
      monthBucket = { myWins: 0, partnerWins: 0, draws: 0, total: 0 };
      months.set(monthKey, monthBucket);
    }

    bucket.total += 1;
    monthBucket.total += 1;
    applyOutcomeToCounters(bucket, outcome);
    applyOutcomeToCounters(monthBucket, outcome);
    if (outcome === 'win') myWinsTotal += 1;
    else if (outcome === 'lose') partnerWinsTotal += 1;

    playedGames.add(slug);
    markUnlocked('first_match', ts);
    if (playedGames.size === GAME_SLUGS.length) {
      markUnlocked('all_games', ts);
    }

    const hour = currentMoscowHour(ts);
    if (hour >= 23 || hour < 5) {
      markUnlocked('night_owl', ts);
    }

    const wager = extractMatchWager(state);
    const wagerClaimed = isMatchWagerClaimed(state);
    if (wager) {
      wagerMatches += 1;
      if (wagerMatches >= 5) markUnlocked('generous_wager', ts);
    }
    if (wagerClaimed) {
      couponsClaimed += 1;
      markUnlocked('first_coupon', ts, winnerName);
    }

    if (outcome === 'draw') {
      curStreakLeader = null;
      curStreakCount = 0;
    } else if (outcome === 'win' || outcome === 'lose') {
      const side: 'me' | 'partner' = outcome === 'win' ? 'me' : 'partner';
      if (curStreakLeader === side) {
        curStreakCount += 1;
      } else {
        curStreakLeader = side;
        curStreakCount = 1;
      }
      const sideName = side === 'me' ? myName : oppLabel;
      if (!bestStreak || curStreakCount > bestStreak.count) {
        bestStreak = { name: sideName, count: curStreakCount };
      }
      if (curStreakCount >= 3) markUnlocked('streak_3', ts, sideName);
      if (curStreakCount >= 5) markUnlocked('streak_5', ts, sideName);
    }

    if (myWinsTotal >= 10) markUnlocked('ten_wins', ts, myName);
    if (partnerWinsTotal >= 10) markUnlocked('ten_wins', ts, oppLabel);

    if (isSync && typeof state.percent === 'number') {
      quizSyncSum += state.percent;
      quizSyncCount += 1;
      if (state.percent === 100) {
        markUnlocked('telepaths', ts);
      }
    }

    if (slug === 'battleship' && (outcome === 'win' || outcome === 'lose')) {
      const stats = computeBattleshipWinnerStats(state, row.winnerRole);
      if (stats !== null && stats.hits >= BATTLESHIP_FULL_FLEET_HITS) {
        if (stats.accuracy > bestBattleshipAccuracy) bestBattleshipAccuracy = stats.accuracy;
        if (stats.accuracy >= 45) markUnlocked('sniper', ts, winnerName);
      }
    }

    if (slug === 'uno-deluxe') {
      const catches = extractUnoCatchesByRole(state);
      const matchCatches = catches.p1 + catches.p2;
      totalUnoCatches += matchCatches;
      const unoMaxWins = Math.max(bucket.myWins, bucket.partnerWins);
      if (totalUnoCatches >= 1 || unoMaxWins >= 10) {
        let holder: string | null = null;
        if (bucket.myWins >= 10) {
          holder = myName;
        } else if (bucket.partnerWins >= 10) {
          holder = oppLabel;
        } else if (matchCatches > 0) {
          const myCatches = myRole === 'p1' ? catches.p1 : catches.p2;
          const oppCatches = myRole === 'p1' ? catches.p2 : catches.p1;
          holder = myCatches > oppCatches ? myName : oppCatches > myCatches ? oppLabel : null;
        }
        markUnlocked('uno_master', ts, holder);
      }
    }

    if (slug === 'gomoku' && (outcome === 'win' || outcome === 'lose')) {
      markUnlocked('strategist', ts, winnerName);
    }

    allHistoryItems.push({
      matchId: row.id,
      gameId: slug,
      gameTitle: GAME_SHORT_TITLES[slug],
      opponentName: oppLabel,
      outcome,
      winnerName,
      summary: formatMatchSummary(slug, state, row.winnerRole),
      wager,
      wagerClaimed,
      finishedAt: ts,
    });
  }

  const filtered = allHistoryItems
    .slice()
    .reverse()
    .filter((item) => {
      if (filterGame && item.gameId !== filterGame) return false;
      if (wagerOnly && !item.wager) return false;
      return true;
    });

  const monthlyCups: GameMonthlyCupDto[] = Array.from(months.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, m]) => {
      const leader = resolveCompetitiveLeader(m);
      return {
        month,
        myWins: m.myWins,
        partnerWins: m.partnerWins,
        draws: m.draws,
        total: m.total,
        leader,
        leaderName: leader === 'me' ? myName : leader === 'partner' ? oppLabel : null,
        isCurrentMonth: month === currentMonth,
      };
    });

  const leadersByGame: GameLeaderPerGameDto[] = GAME_SLUGS.map((slug) => {
    const g = perGame.get(slug)!;
    const leader = resolveCompetitiveLeader(g);
    return {
      gameId: slug,
      gameTitle: GAME_SHORT_TITLES[slug],
      myWins: g.myWins,
      partnerWins: g.partnerWins,
      draws: g.draws,
      total: g.total,
      leader,
      leaderName: leader === 'me' ? myName : leader === 'partner' ? oppLabel : null,
    };
  });

  const maxWins = Math.max(myWinsTotal, partnerWinsTotal);
  const unoBucket = perGame.get('uno-deluxe')!;
  const unoProgress =
    totalUnoCatches >= 1 ? 10 : Math.min(10, Math.max(unoBucket.myWins, unoBucket.partnerWins));
  const bestStreakCount = bestStreak?.count ?? 0;
  const totalMatches = chronological.length;

  const achievements: GameAchievementDto[] = [
    {
      id: 'first_match',
      title: 'Первая партия',
      description: 'Завершите первую игру вдвоём',
      unlocked: unlockedAt.first_match !== undefined,
      progress: Math.min(1, totalMatches),
      target: 1,
      unlockedAt: unlockedAt.first_match ?? null,
      holderName: holders.first_match ?? null,
    },
    {
      id: 'first_coupon',
      title: 'Первый купон',
      description: 'Заберите выигранное желание как купон',
      unlocked: unlockedAt.first_coupon !== undefined,
      progress: Math.min(1, couponsClaimed),
      target: 1,
      unlockedAt: unlockedAt.first_coupon ?? null,
      holderName: holders.first_coupon ?? null,
    },
    {
      id: 'all_games',
      title: 'Во все четыре',
      description: 'Сыграйте вдвоём в каждую из 4 игр',
      unlocked: unlockedAt.all_games !== undefined,
      progress: playedGames.size,
      target: GAME_SLUGS.length,
      unlockedAt: unlockedAt.all_games ?? null,
      holderName: holders.all_games ?? null,
    },
    {
      id: 'streak_3',
      title: 'Серия ×3',
      description: 'Одержите 3 победы подряд',
      unlocked: unlockedAt.streak_3 !== undefined,
      progress: Math.min(3, bestStreakCount),
      target: 3,
      unlockedAt: unlockedAt.streak_3 ?? null,
      holderName: holders.streak_3 ?? null,
    },
    {
      id: 'streak_5',
      title: 'Серия ×5',
      description: 'Одержите 5 побед подряд',
      unlocked: unlockedAt.streak_5 !== undefined,
      progress: Math.min(5, bestStreakCount),
      target: 5,
      unlockedAt: unlockedAt.streak_5 ?? null,
      holderName: holders.streak_5 ?? null,
    },
    {
      id: 'ten_wins',
      title: 'Десять побед',
      description: 'Наберите 10 побед вдвоём у одного игрока',
      unlocked: unlockedAt.ten_wins !== undefined,
      progress: Math.min(10, maxWins),
      target: 10,
      unlockedAt: unlockedAt.ten_wins ?? null,
      holderName: holders.ten_wins ?? null,
    },
    {
      id: 'telepaths',
      title: 'Телепаты',
      description: 'Совпадите на 100% в слепом блице викторины',
      unlocked: unlockedAt.telepaths !== undefined,
      progress: unlockedAt.telepaths !== undefined ? 1 : 0,
      target: 1,
      unlockedAt: unlockedAt.telepaths ?? null,
      holderName: holders.telepaths ?? null,
    },
    {
      id: 'sniper',
      title: 'Снайпер',
      description: 'Победите в «Морском бое», потопив весь флот (20 попаданий) с точностью от 45%',
      unlocked: unlockedAt.sniper !== undefined,
      progress: Math.min(45, bestBattleshipAccuracy),
      target: 45,
      unlockedAt: unlockedAt.sniper ?? null,
      holderName: holders.sniper ?? null,
    },
    {
      id: 'uno_master',
      title: 'Мастер УНО',
      description: 'Поймайте на «УНО!» или выиграйте 10 партий',
      unlocked: unlockedAt.uno_master !== undefined,
      progress: unoProgress,
      target: 10,
      unlockedAt: unlockedAt.uno_master ?? null,
      holderName: holders.uno_master ?? null,
    },
    {
      id: 'strategist',
      title: 'Стратег',
      description: 'Победа в партии «5 в ряд» вдвоём',
      unlocked: unlockedAt.strategist !== undefined,
      progress: unlockedAt.strategist !== undefined ? 1 : 0,
      target: 1,
      unlockedAt: unlockedAt.strategist ?? null,
      holderName: holders.strategist ?? null,
    },
    {
      id: 'night_owl',
      title: 'Ночная партия',
      description: 'Завершите игру с 23:00 до 05:00 по Москве',
      unlocked: unlockedAt.night_owl !== undefined,
      progress: unlockedAt.night_owl !== undefined ? 1 : 0,
      target: 1,
      unlockedAt: unlockedAt.night_owl ?? null,
      holderName: holders.night_owl ?? null,
    },
    {
      id: 'generous_wager',
      title: 'Щедрая ставка',
      description: 'Сыграйте 5 партий на желание',
      unlocked: unlockedAt.generous_wager !== undefined,
      progress: Math.min(5, wagerMatches),
      target: 5,
      unlockedAt: unlockedAt.generous_wager ?? null,
      holderName: holders.generous_wager ?? null,
    },
  ];

  return {
    myName,
    partnerName,
    recent: filtered.slice(0, recentLimit),
    totalFiltered: filtered.length,
    monthlyCups,
    records: {
      bestStreak: bestStreak && bestStreak.count >= 2 ? bestStreak : null,
      couponsClaimed,
      wagerMatches,
      quizAvgSyncPercent: quizSyncCount > 0 ? Math.round(quizSyncSum / quizSyncCount) : null,
      quizSyncCount,
      leadersByGame,
    },
    achievements,
    unlockedCount: achievements.filter((a) => a.unlocked).length,
  };
}
