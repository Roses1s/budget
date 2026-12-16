import { z } from 'zod';
import { gameWagerFieldSchema, type GameReactionDto } from './overview.js';

export const QUIZ_MIN_QUESTIONS = 3;
export const QUIZ_MAX_QUESTIONS = 7;

export const quizStatusSchema = z.enum(['playing', 'finished', 'abandoned']);
export type QuizStatus = z.infer<typeof quizStatusSchema>;

export interface QuizQuestionTemplate {
  id: string;
  prompt: string;
  options: [string, string, string, string];
}

/** 24 warm, lighthearted question templates for a couple to assemble rounds in 1 tap. */
export const QUIZ_QUESTION_BANK: readonly QuizQuestionTemplate[] = [
  {
    id: 'morning-drink',
    prompt: 'Мой идеальный утренний напиток?',
    options: ['Капучино / латте', 'Чёрный кофе', 'Чай', 'Вода или сок'],
  },
  {
    id: 'ideal-friday',
    prompt: 'Как я больше всего люблю проводить вечер пятницы?',
    options: [
      'Кино и вкусная еда дома',
      'Ужин в уютном ресторане',
      'Прогулка по городу',
      'Настолки или видеоигры',
    ],
  },
  {
    id: 'vacation-vibe',
    prompt: 'Отпуск моей мечты прямо сейчас?',
    options: ['Море и пляж', 'Горы и природа', 'Новый красивый город', 'Уютный домик за городом'],
  },
  {
    id: 'comfort-food',
    prompt: 'Какая еда гарантированно поднимет мне настроение?',
    options: ['Пицца или паста', 'Суши / роллы', 'Сладкий десерт', 'Домашний ужин'],
  },
  {
    id: 'movie-genre',
    prompt: 'Какой жанр кино я выберу чаще всего?',
    options: ['Комедия', 'Триллер / детектив', 'Фантастика / фэнтези', 'Драма или романтика'],
  },
  {
    id: 'season',
    prompt: 'Моё любимое время года?',
    options: ['Весна', 'Лето', 'Осень', 'Зима'],
  },
  {
    id: 'chronotype',
    prompt: 'В выходные во сколько мне комфортнее всего просыпаться?',
    options: ['До 8 утра', 'С 8 до 10 утра', 'С 10 до 12 дня', 'После 12 дня'],
  },
  {
    id: 'superpower',
    prompt: 'Какую суперспособность я бы выбрал(а)?',
    options: ['Телепортация', 'Остановка времени', 'Чтение мыслей', 'Свободно знать все языки'],
  },
  {
    id: 'gift-style',
    prompt: 'Какой подарок порадует меня сильнее всего?',
    options: [
      'Совместное впечатление',
      'Полезная вещь для дома/хобби',
      'Сюрприз из вишлиста',
      'Спонтанный милый знак внимания',
    ],
  },
  {
    id: 'pet-choice',
    prompt: 'Если заводить питомца (или ещё одного), кого выберу?',
    options: ['Котика', 'Собаку', 'Рыбок / черепаху', 'Пока без питомцев'],
  },
  {
    id: 'dessert',
    prompt: 'Мой любимый десерт?',
    options: ['Чизкейк / торт', 'Мороженое', 'Шоколад / брауни', 'Фрукты или ягоды'],
  },
  {
    id: 'stress-relief',
    prompt: 'Что лучше всего помогает мне отдохнуть после тяжёлого дня?',
    options: ['Тишина и обнимашки', 'Вкусная еда', 'Прогулка на воздухе', 'Тёплый душ и сон'],
  },
  {
    id: 'shopping-habit',
    prompt: 'Как я обычно принимаю решение о крупной покупке?',
    options: [
      'Изучаю обзоры неделю',
      'Спрашиваю совет у партнёра',
      'Если влюбился(ась) — беру сразу',
      'Жду скидку или акцию',
    ],
  },
  {
    id: 'music-mood',
    prompt: 'Что чаще всего играет в моих наушниках?',
    options: ['Поп / хиты', 'Рок / инди', 'Электроника / lo-fi', 'Подкасты или тишина'],
  },
  {
    id: 'breakfast',
    prompt: 'Идеальный завтрак выходного дня?',
    options: ['Сырники или блинчики', 'Яичница / омлет', 'Круассан и кофе', 'Каша или тост'],
  },
  {
    id: 'weather',
    prompt: 'Какая погода мне нравится больше всего?',
    options: [
      'Тепло и солнце (+24°)',
      'Свежая прохлада (+16°)',
      'Уютный дождь, когда мы дома',
      'Снежная зима с солнцем',
    ],
  },
  {
    id: 'love-language',
    prompt: 'Что для меня важнее всего в проявлении заботы?',
    options: [
      'Время вдвоём без телефонов',
      'Помощь в бытовых делах',
      'Тёплые слова и комплименты',
      'Объятия и прикосновения',
    ],
  },
  {
    id: 'cooking-role',
    prompt: 'Моя любимая роль на кухне?',
    options: [
      'Главный шеф-повар',
      'Помощник на нарезке',
      'Главный дегустатор',
      'Заказать доставку',
    ],
  },
  {
    id: 'transport',
    prompt: 'На чём я люблю путешествовать больше всего?',
    options: ['Самолёт', 'Машина с музыкой', 'Поезд', 'Пешком по новым улицам'],
  },
  {
    id: 'hobby-dream',
    prompt: 'Какое новое хобби я бы с радостью попробовал(а) вдвоём?',
    options: [
      'Кулинарный мастер-класс',
      'Танцы или спорт',
      'Керамика / рисование',
      'Фотография или путешествия',
    ],
  },
  {
    id: 'color-vibe',
    prompt: 'Какой оттенок в одежде и интерьере мне ближе?',
    options: [
      'Спокойный бежевый / белый',
      'Глубокий синий / зелёный',
      'Чёрный / графит',
      'Яркие акценты',
    ],
  },
  {
    id: 'phone-battery',
    prompt: 'На каком проценте батареи я обычно ставлю телефон на зарядку?',
    options: ['Заранее, на 40–50%', 'Когда около 20%', 'На последних 5%', 'Когда уже выключился'],
  },
  {
    id: 'alarm-style',
    prompt: 'Как я встаю по будильнику?',
    options: [
      'Сразу с первого звонка',
      'Ещё 5 минуточек (раза три)',
      'Ставлю 5 будильников подряд',
      'Просыпаюсь раньше будильника',
    ],
  },
  {
    id: 'home-dream',
    prompt: 'Что обязательно должно быть в нашем идеальном доме?',
    options: [
      'Уютная большая кухня',
      'Красивый вид из окна / балкон',
      'Огромный мягкий диван',
      'Отдельная зона для хобби и отдыха',
    ],
  },
];

export const quizQuestionInputSchema = z
  .object({
    prompt: z.string().trim().min(3, 'Минимум 3 символа').max(140, 'До 140 символов'),
    options: z
      .array(z.string().trim().min(1, 'Заполните вариант').max(70, 'До 70 символов'))
      .min(2)
      .max(4),
    correctIndex: z.number().int().min(0).max(3),
  })
  .refine((q) => q.correctIndex < q.options.length, {
    message: 'Выберите правильный вариант ответа',
    path: ['correctIndex'],
  });

export const createQuizMatchSchema = z.object({
  title: z.string().trim().min(1).max(60).optional(),
  wager: gameWagerFieldSchema,
  questions: z
    .array(quizQuestionInputSchema)
    .min(QUIZ_MIN_QUESTIONS, `Минимум ${QUIZ_MIN_QUESTIONS} вопроса`)
    .max(QUIZ_MAX_QUESTIONS, `Максимум ${QUIZ_MAX_QUESTIONS} вопросов`),
});

export const submitQuizAnswersSchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)).min(QUIZ_MIN_QUESTIONS).max(QUIZ_MAX_QUESTIONS),
});

export function scoreQuizAttempt(
  correctIndices: readonly number[],
  answers: readonly number[],
): {
  correctCount: number;
  totalCount: number;
  percent: number;
  guesserWon: boolean;
} {
  const totalCount = correctIndices.length;
  let correctCount = 0;
  for (let i = 0; i < totalCount; i += 1) {
    if (answers[i] === correctIndices[i]) {
      correctCount += 1;
    }
  }
  const percent = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  return {
    correctCount,
    totalCount,
    percent,
    guesserWon: percent >= 60,
  };
}

export function getQuizVerdict(percent: number): string {
  if (percent === 100) return 'Телепатия 100%! Идеальное попадание!';
  if (percent >= 80) return 'Знаете друг друга потрясающе хорошо!';
  if (percent >= 60) return 'Отличный результат — почти в точку!';
  if (percent >= 40) return 'Есть повод поболтать за чаем и узнать пару секретов';
  return 'Сколько ещё интересного предстоит узнать друг о друге!';
}

export interface QuizQuestionDto {
  prompt: string;
  options: string[];
  /** Hidden (null) from guesser until match is finished — zero spoilers! */
  correctIndex: number | null;
  partnerAnswerIndex: number | null;
}

export interface QuizMatchDto {
  id: string;
  title: string;
  status: QuizStatus;
  role: 'author' | 'guesser';
  authorName: string | null;
  guesserName: string | null;
  questions: QuizQuestionDto[];
  canSubmit: boolean;
  correctCount: number | null;
  totalCount: number;
  percent: number | null;
  verdict: string | null;
  winnerId: string | null;
  wager: string | null;
  wagerCouponId: string | null;
  lastReaction: GameReactionDto | null;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface QuizListResponse {
  activeMatches: QuizMatchDto[];
  recentMatches: QuizMatchDto[];
  pendingCount: number;
  stats: {
    completed: number;
    avgPercent: number;
  };
}

export type CreateQuizMatchInput = z.infer<typeof createQuizMatchSchema>;
export type SubmitQuizAnswersInput = z.infer<typeof submitQuizAnswersSchema>;
