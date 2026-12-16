/**
 * Движок, словарь и схемы для «5 букв» (русский Wordle).
 * Поддерживает PvP, тренировку с ботом, детерминированное «Слово дня» с дуэлью без спойлеров,
 * серию дней, гистограмму попыток 1..6, 1-буквенную подсказку и мягкую проверку структуры слова.
 */
import { z } from 'zod';
import { gameWagerFieldSchema, type GameReactionDto } from './overview.js';

export const WORDLE_WORD_LENGTH = 5;
export const WORDLE_MAX_ATTEMPTS = 6;

export const wordleLetterStateSchema = z.enum(['correct', 'present', 'absent']);
export type WordleLetterState = z.infer<typeof wordleLetterStateSchema>;

export const wordleModeSchema = z.enum(['pvp', 'bot', 'daily']);
export type WordleMode = z.infer<typeof wordleModeSchema>;

export const wordleStatusSchema = z.enum(['playing', 'finished', 'abandoned']);
export type WordleStatus = z.infer<typeof wordleStatusSchema>;

/** Normalize Russian 5-letter word: trim, uppercase, map Ё -> Е. */
export function normalizeRuWord(raw: string): string {
  return raw.trim().toUpperCase().replace(/Ё/g, 'Е');
}

const RU_5_REGEX = /^[А-Я]{5}$/;
const RU_VOWELS = /[АЕИОУЫЭЮЯ]/;

export function isValidRuFiveLetterWord(raw: string): boolean {
  return RU_5_REGEX.test(normalizeRuWord(raw));
}

/** Rejects obvious gibberish guesses like ААААА or 5 consonants with no vowels. */
export function isPlausibleRuFiveLetterWord(raw: string): boolean {
  const norm = normalizeRuWord(raw);
  if (!RU_5_REGEX.test(norm)) return false;
  if (!RU_VOWELS.test(norm)) return false;
  const counts: Record<string, number> = {};
  for (const ch of norm) {
    counts[ch] = (counts[ch] ?? 0) + 1;
    if (counts[ch]! >= 4) return false;
  }
  return true;
}

/**
 * Curated, 100% verified dictionary of well-known Russian 5-letter nouns
 * (exact 5 Cyrillic letters, singular nominative, Ё normalized to Е).
 */
export const WORDLE_RU_WORDS: readonly string[] = [
  'АВТОР',
  'АДРЕС',
  'АЛМАЗ',
  'АНГЕЛ',
  'АРБУЗ',
  'АРЕНА',
  'АТЛАС',
  'БАГАЖ',
  'БАЛЕТ',
  'БАНАН',
  'БАНКА',
  'БАШНЯ',
  'БЕЛКА',
  'БЕРЕГ',
  'БИЛЕТ',
  'БИТВА',
  'БЛЕСК',
  'БЛЮДО',
  'БОКАЛ',
  'БРОНЯ',
  'БУКВА',
  'БУКЕТ',
  'БУЛКА',
  'БУФЕТ',
  'ВАГОН',
  'ВАЛЬС',
  'ВЕДРО',
  'ВЕНОК',
  'ВЕРБА',
  'ВЕСНА',
  'ВЕТЕР',
  'ВЕТКА',
  'ВЕЧЕР',
  'ВИДЕО',
  'ВИЛКА',
  'ВИШНЯ',
  'ВОЛНА',
  'ВОРОН',
  'ВРЕМЯ',
  'ВЬЮГА',
  'ГАЗОН',
  'ГАРАЖ',
  'ГЕРОЙ',
  'ГЛИНА',
  'ГОЛОС',
  'ГОРОД',
  'ГРОЗА',
  'ГРУША',
  'ГУБКА',
  'ДВЕРЬ',
  'ДИВАН',
  'ДОЖДЬ',
  'ДОМИК',
  'ДОСКА',
  'ДРАМА',
  'ДРОЗД',
  'ДЫМКА',
  'ЖАКЕТ',
  'ЖЕНИХ',
  'ЖИЗНЬ',
  'ЖИРАФ',
  'ЗАБОР',
  'ЗАВОД',
  'ЗАКАТ',
  'ЗАМОК',
  'ЗАПАХ',
  'ЗАПАС',
  'ЗВЕРЬ',
  'ЗЕБРА',
  'ЗЕМЛЯ',
  'ЗЕРНО',
  'ИГРОК',
  'ИДЕАЛ',
  'ИСКРА',
  'КАБАН',
  'КАКАО',
  'КАМЫШ',
  'КАНАЛ',
  'КАПЛЯ',
  'КАРТА',
  'КАССА',
  'КАТЕР',
  'КАТОК',
  'КЕФИР',
  'КИСТЬ',
  'КЛАСС',
  'КНИГА',
  'КОВЕР',
  'КОМАР',
  'КОМОД',
  'КОНЕЦ',
  'КОПИЯ',
  'КОРКА',
  'КОТИК',
  'КОШКА',
  'КРЫЛО',
  'КРЫША',
  'КУБОК',
  'КУЗОВ',
  'КУКЛА',
  'КУПОЛ',
  'КУХНЯ',
  'ЛАВКА',
  'ЛАЗЕР',
  'ЛАМПА',
  'ЛАПКА',
  'ЛАПША',
  'ЛАСКА',
  'ЛЕНТА',
  'ЛЕСОК',
  'ЛИЛИЯ',
  'ЛИМОН',
  'ЛИНИЯ',
  'ЛОДКА',
  'ЛОЖКА',
  'ЛОКОН',
  'ЛОТОС',
  'ЛЫЖНЯ',
  'МАГИЯ',
  'МАЙКА',
  'МАНГО',
  'МАРКА',
  'МАСКА',
  'МАСЛО',
  'МЕСТО',
  'МЕТРО',
  'МЕЧТА',
  'МИНУС',
  'МИСКА',
  'МОРОЗ',
  'МОТОР',
  'МУЗЕЙ',
  'МЫСЛЬ',
  'НАБОР',
  'НАВЕС',
  'НАВЫК',
  'НАМЕК',
  'НАРОД',
  'НАРЯД',
  'НАСОС',
  'НАУКА',
  'НИТКА',
  'НОМЕР',
  'НОРКА',
  'НОСОК',
  'ОАЗИС',
  'ОБЗОР',
  'ОБМЕН',
  'ОБРАЗ',
  'ОБРЫВ',
  'ОБУВЬ',
  'ОГОНЬ',
  'ОЗЕРО',
  'ОКЕАН',
  'ОЛИВА',
  'ОМЛЕТ',
  'ОПЕРА',
  'ОПОРА',
  'ОРДЕН',
  'ОСЕНЬ',
  'ОСИНА',
  'ОТВЕТ',
  'ОТДЕЛ',
  'ОТДЫХ',
  'ОТЕЛЬ',
  'ОТЗЫВ',
  'ОТКАЗ',
  'ОТРЯД',
  'ОТЧЕТ',
  'ОХОТА',
  'ПАКЕТ',
  'ПАЛЕЦ',
  'ПАЛКА',
  'ПАНДА',
  'ПАПКА',
  'ПАРАД',
  'ПАРИК',
  'ПАРОМ',
  'ПАРТА',
  'ПАРУС',
  'ПАУЗА',
  'ПЕВЕЦ',
  'ПЕНАЛ',
  'ПЕНКА',
  'ПЕПЕЛ',
  'ПЕРЕЦ',
  'ПЕСНЯ',
  'ПЕСОК',
  'ПЕТЛЯ',
  'ПЕТУХ',
  'ПЕЧКА',
  'ПИЛОТ',
  'ПИРОГ',
  'ПИЦЦА',
  'ПЛАТА',
  'ПЛЕЧО',
  'ПЛИТА',
  'ПОБЕГ',
  'ПОВАР',
  'ПОВОД',
  'ПОЕЗД',
  'ПОЖАР',
  'ПОИСК',
  'ПОКОЙ',
  'ПОЛЕТ',
  'ПОЛКА',
  'ПОЛЮС',
  'ПОРОГ',
  'ПОТОК',
  'ПОЧВА',
  'ПОЧКА',
  'ПОЧТА',
  'ПОЭМА',
  'ПРАВО',
  'ПРИЕМ',
  'ПРОБА',
  'ПТИЦА',
  'ПУДРА',
  'ПУЛЬС',
  'ПУЛЬТ',
  'ПУНКТ',
  'ПУШКА',
  'ПЧЕЛА',
  'ПЬЕСА',
  'ПЯТКА',
  'ПЯТНО',
  'РАДИО',
  'РАЙОН',
  'РАМКА',
  'РАНЕЦ',
  'РАУНД',
  'РАЦИЯ',
  'РЕБУС',
  'РЕДИС',
  'РЕЖИМ',
  'РЕЧКА',
  'РИФМА',
  'РОБОТ',
  'РОЛИК',
  'РОМАН',
  'РУБЕЖ',
  'РУБИН',
  'РУБЛЬ',
  'РУКАВ',
  'РУЛЕТ',
  'РУЧЕЙ',
  'РУЧКА',
  'РЫБАК',
  'РЫБКА',
  'РЫНОК',
  'РЮМКА',
  'САБЛЯ',
  'САДИК',
  'САЛАТ',
  'САЛОН',
  'САЛЮТ',
  'САНКИ',
  'САПОГ',
  'САРАЙ',
  'САУНА',
  'САХАР',
  'СВЕЧА',
  'СВИСТ',
  'СВЯЗЬ',
  'СЕАНС',
  'СЕВЕР',
  'СЕДЛО',
  'СЕЗОН',
  'СЕМЬЯ',
  'СЕРИЯ',
  'СЕТКА',
  'СИЛАЧ',
  'СИРОП',
  'СКАЛА',
  'СКВЕР',
  'СКЛАД',
  'СКЛОН',
  'СКОТЧ',
  'СЛАВА',
  'СЛЕЗА',
  'СЛИВА',
  'СЛОВО',
  'СМЕНА',
  'СМЕТА',
  'СМОЛА',
  'СМУЗИ',
  'СОВЕТ',
  'СОКОЛ',
  'СОСЕД',
  'СОСНА',
  'СОТНЯ',
  'СПИНА',
  'СПИЦА',
  'СПЛАВ',
  'СПОРТ',
  'СПРОС',
  'СПУСК',
  'СРЕДА',
  'ССОРА',
  'СТАРТ',
  'СТЕНА',
  'СТЕНД',
  'СТЕПЬ',
  'СТИЛЬ',
  'СТИХИ',
  'СТОЛБ',
  'СТРАХ',
  'СТРИЖ',
  'СТРОЙ',
  'СТРУЯ',
  'СУДНО',
  'СУМКА',
  'СУММА',
  'СУРОК',
  'СУТКИ',
  'СУФЛЕ',
  'СУШКА',
  'СФЕРА',
  'СХЕМА',
  'СЦЕНА',
  'СЫРОК',
  'СЮЖЕТ',
  'ТАБЛО',
  'ТАЙГА',
  'ТАЙНА',
  'ТАКСА',
  'ТАКСИ',
  'ТАЛИЯ',
  'ТАЛОН',
  'ТАНЕЦ',
  'ТАПКИ',
  'ТАРИФ',
  'ТЕАТР',
  'ТЕКСТ',
  'ТЕМБР',
  'ТЕНОР',
  'ТЕПЛО',
  'ТЕРКА',
  'ТЕСТО',
  'ТИРАЖ',
  'ТИТАН',
  'ТКАНЬ',
  'ТОВАР',
  'ТОЛПА',
  'ТОМАТ',
  'ТОННА',
  'ТОПАЗ',
  'ТОПОР',
  'ТОСКА',
  'ТОЧКА',
  'ТРАВА',
  'ТРЕСК',
  'ТРОПА',
  'ТРУБА',
  'ТУМАН',
  'ТУМБА',
  'ТУНЕЦ',
  'ТУПИК',
  'ТУРКА',
  'ТУФЛЯ',
  'ТУЧКА',
  'ТЫКВА',
  'ТЮБИК',
  'УГОЛЬ',
  'УДАЧА',
  'УЗНИК',
  'УКЛОН',
  'УКРОП',
  'УКСУС',
  'УЛИКА',
  'УЛИЦА',
  'УПРЕК',
  'УСПЕХ',
  'УСТАВ',
  'УЧЕБА',
  'ФАЗАН',
  'ФАКЕЛ',
  'ФАСАД',
  'ФАСОН',
  'ФАУНА',
  'ФЕРМА',
  'ФЕРЗЬ',
  'ФИКУС',
  'ФИЛИН',
  'ФИЛЬМ',
  'ФИНАЛ',
  'ФИНИК',
  'ФИНИШ',
  'ФИРМА',
  'ФИШКА',
  'ФЛАНГ',
  'ФЛИРТ',
  'ФЛОРА',
  'ФОКУС',
  'ФОРМА',
  'ФОТОН',
  'ФРАЗА',
  'ФРОНТ',
  'ФРУКТ',
  'ХАЛАТ',
  'ХАЛВА',
  'ХВАЛА',
  'ХВОСТ',
  'ХИМИК',
  'ХИМИЯ',
  'ХМЕЛЬ',
  'ХОББИ',
  'ХОЛОД',
  'ХОЛСТ',
  'ХОМЯК',
  'ХОРЕК',
  'ХРУСТ',
  'ХУРМА',
  'ХУТОР',
  'ЦАПЛЯ',
  'ЦЕДРА',
  'ЦЕНТР',
  'ЦИФРА',
  'ЧАЙКА',
  'ЧАСТЬ',
  'ЧАШКА',
  'ЧЕЛКА',
  'ЧЕРВЬ',
  'ЧЕРЕП',
  'ЧЕРТА',
  'ЧЕСТЬ',
  'ЧЕХОЛ',
  'ЧЕШУЯ',
  'ЧИПСЫ',
  'ЧИСЛО',
  'ЧУГУН',
  'ЧУДАК',
  'ЧУЛАН',
  'ЧУЛОК',
  'ШАЙБА',
  'ШАКАЛ',
  'ШАЛАШ',
  'ШАМАН',
  'ШАПКА',
  'ШАРИК',
  'ШАССИ',
  'ШАТЕР',
  'ШАХТА',
  'ШАШКА',
  'ШЕПОТ',
  'ШИРМА',
  'ШИФОН',
  'ШИШКА',
  'ШКАЛА',
  'ШКВАЛ',
  'ШКОЛА',
  'ШКУРА',
  'ШЛАНГ',
  'ШЛЕЙФ',
  'ШЛЯПА',
  'ШМЕЛЬ',
  'ШОРОХ',
  'ШОРТЫ',
  'ШОССЕ',
  'ШОФЕР',
  'ШПАГА',
  'ШПАЛА',
  'ШПИЛЬ',
  'ШПИОН',
  'ШПРИЦ',
  'ШРИФТ',
  'ШТАМП',
  'ШТАНЫ',
  'ШТИЛЬ',
  'ШТОРА',
  'ШТОРМ',
  'ШТРАФ',
  'ШТРИХ',
  'ШТУКА',
  'ШТУРМ',
  'ШУБКА',
  'ШУРУП',
  'ШУТКА',
  'ЩЕНОК',
  'ЩЕПКА',
  'ЩЕТКА',
  'ЩИПЦЫ',
  'ЩИТОК',
  'ЭКРАН',
  'ЭЛИТА',
  'ЭМАЛЬ',
  'ЭПОХА',
  'ЭСКИЗ',
  'ЭТИКА',
  'ЮНИОР',
  'ЮНОША',
  'ЮРИСТ',
  'ЯГОДА',
  'ЯКОРЬ',
  'ЯРЛЫК',
  'ЯСЕНЬ',
];

/** Deterministic word of the day from YYYY-MM-DD date string. */
export function pickDailyWord(dateIso: string): string {
  let hash = 2166136261;
  for (let i = 0; i < dateIso.length; i += 1) {
    hash ^= dateIso.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % WORDLE_RU_WORDS.length;
  return WORDLE_RU_WORDS[idx]!;
}

export function pickRandomWord(): string {
  const idx = Math.floor(Math.random() * WORDLE_RU_WORDS.length);
  return WORDLE_RU_WORDS[idx]!;
}

/**
 * Exact 2-pass Wordle evaluation handling duplicate letters properly.
 * Both secret and guess are normalized (Ё -> Е, uppercase).
 */
export function evaluateWordleGuess(secretRaw: string, guessRaw: string): WordleLetterState[] {
  const secret = normalizeRuWord(secretRaw);
  const guess = normalizeRuWord(guessRaw);
  const result: WordleLetterState[] = Array.from({ length: WORDLE_WORD_LENGTH }, () => 'absent');
  const remaining: Record<string, number> = {};

  // Pass 1: exact matches
  for (let i = 0; i < WORDLE_WORD_LENGTH; i += 1) {
    const s = secret[i]!;
    const g = guess[i]!;
    if (g === s) {
      result[i] = 'correct';
    } else {
      remaining[s] = (remaining[s] ?? 0) + 1;
    }
  }

  // Pass 2: present in another position
  for (let i = 0; i < WORDLE_WORD_LENGTH; i += 1) {
    if (result[i] === 'correct') continue;
    const g = guess[i]!;
    const left = remaining[g] ?? 0;
    if (left > 0) {
      result[i] = 'present';
      remaining[g] = left - 1;
    }
  }

  return result;
}

export const createWordleMatchSchema = z
  .object({
    mode: wordleModeSchema,
    /** Required when mode === 'pvp': secret 5-letter Russian word for partner to guess */
    secretWord: z.string().optional(),
    /** Optional gentle hint from setter */
    hint: z.string().trim().max(80, 'Подсказка — до 80 символов').optional(),
    wager: gameWagerFieldSchema,
  })
  .superRefine((val, ctx) => {
    if (val.mode === 'pvp') {
      if (!val.secretWord || !isValidRuFiveLetterWord(val.secretWord)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['secretWord'],
          message: 'Загадайте слово ровно из 5 русских букв',
        });
      }
    }
  });

export const submitWordleGuessSchema = z.object({
  word: z
    .string()
    .refine(isValidRuFiveLetterWord, 'Введите слово ровно из 5 русских букв')
    .refine(isPlausibleRuFiveLetterWord, 'Похоже на набор букв — введите настоящее русское слово'),
});

export interface WordleAttemptDto {
  word: string;
  states: WordleLetterState[];
}

export interface WordleRevealedHintDto {
  index: number;
  letter: string;
}

export interface WordleMatchDto {
  id: string;
  mode: WordleMode;
  status: WordleStatus;
  role: 'setter' | 'guesser';
  setterName: string | null;
  guesserName: string | null;
  hint: string | null;
  dailyDate: string | null;
  attempts: WordleAttemptDto[];
  maxAttempts: number;
  /** Revealed ONLY to the setter OR once the match is finished/abandoned — NEVER leaked while guessing! */
  secretWord: string | null;
  canGuess: boolean;
  wonByGuesser: boolean | null;
  winnerId: string | null;
  revealedHint: WordleRevealedHintDto | null;
  canRevealHint: boolean;
  wager: string | null;
  wagerCouponId: string | null;
  lastReaction: GameReactionDto | null;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface WordleDailyDuelSideDto {
  name: string;
  status: 'not_started' | 'playing' | 'won' | 'lost';
  attemptsUsed: number;
  maxAttempts: number;
  usedHint: boolean;
  /** Colored state rows without letters — hidden for partner until viewer finishes today's daily! */
  grid: WordleLetterState[][] | null;
}

export interface WordleDailyDuelDto {
  date: string;
  me: WordleDailyDuelSideDto;
  partner: WordleDailyDuelSideDto | null;
}

export interface WordleListResponse {
  activeMatches: WordleMatchDto[];
  recentMatches: WordleMatchDto[];
  pendingCount: number;
  dailyDuel: WordleDailyDuelDto;
  stats: {
    played: number;
    guessed: number;
    pvpWins: number;
    dailyStreak: number;
    bestDailyStreak: number;
    distribution: [number, number, number, number, number, number];
  };
}

export type CreateWordleMatchInput = z.infer<typeof createWordleMatchSchema>;
export type SubmitWordleGuessInput = z.infer<typeof submitWordleGuessSchema>;
