/**
 * Схемы, подсчёт совпадений и банк из 72 вопросов (4 категории) для «Викторины о нас».
 * Поддерживает два режима: классический (`classic` — вопросы о себе)
 * и кооперативный слепой блиц (`sync` — «Насколько мы совпадаем», с автоподстановкой `{p1}`/`{p2}`).
 */
import { z } from 'zod';
import { gameWagerFieldSchema, type GameReactionDto } from './overview.js';

export const QUIZ_MIN_QUESTIONS = 3;
export const QUIZ_MAX_QUESTIONS = 7;

export const quizStatusSchema = z.enum(['playing', 'finished', 'abandoned']);
export type QuizStatus = z.infer<typeof quizStatusSchema>;

export const quizModeSchema = z.enum(['classic', 'sync']);
export type QuizMode = z.infer<typeof quizModeSchema>;

export const quizCategorySchema = z.enum(['everyday', 'romance', 'fun', 'who']);
export type QuizCategory = z.infer<typeof quizCategorySchema>;

export const QUIZ_CATEGORY_LABELS: Record<QuizCategory, string> = {
  everyday: 'Быт и привычки',
  romance: 'Романтика и планы',
  fun: 'Весёлое',
  who: 'Кто из нас…',
};

export interface QuizQuestionTemplate {
  id: string;
  category: QuizCategory;
  prompt: string;
  options: [string, string, string, string];
}

/** Replaces `{p1}` / `{p2}` placeholders in «Кто из нас…» templates with real partner names. */
export function resolveQuizTemplateOptions(
  options: readonly [string, string, string, string],
  p1Name: string,
  p2Name: string,
): [string, string, string, string] {
  return options.map((opt) => opt.replace(/\{p1\}/g, p1Name).replace(/\{p2\}/g, p2Name)) as [
    string,
    string,
    string,
    string,
  ];
}

/** 72 curated Russian question templates across 4 categories (18 per category). */
export const QUIZ_QUESTION_BANK: readonly QuizQuestionTemplate[] = [
  // === 1. EVERYDAY (18) ===
  {
    id: 'morning-drink',
    category: 'everyday',
    prompt: 'Мой идеальный утренний напиток?',
    options: ['Капучино / латте', 'Чёрный кофе', 'Чай', 'Вода или сок'],
  },
  {
    id: 'comfort-food',
    category: 'everyday',
    prompt: 'Какая еда гарантированно поднимет мне настроение?',
    options: ['Пицца или паста', 'Суши / роллы', 'Сладкий десерт', 'Домашний ужин'],
  },
  {
    id: 'chronotype',
    category: 'everyday',
    prompt: 'В выходные во сколько мне комфортнее всего просыпаться?',
    options: ['До 8 утра', 'С 8 до 10 утра', 'С 10 до 12 дня', 'После 12 дня'],
  },
  {
    id: 'dessert',
    category: 'everyday',
    prompt: 'Мой любимый десерт?',
    options: ['Чизкейк / торт', 'Мороженое', 'Шоколад / брауни', 'Фрукты или ягоды'],
  },
  {
    id: 'stress-relief',
    category: 'everyday',
    prompt: 'Что лучше всего помогает мне отдохнуть после тяжёлого дня?',
    options: ['Тишина и обнимашки', 'Вкусная еда', 'Прогулка на воздухе', 'Тёплый душ и сон'],
  },
  {
    id: 'shopping-habit',
    category: 'everyday',
    prompt: 'Как я обычно принимаю решение о крупной покупке?',
    options: [
      'Изучаю обзоры неделю',
      'Спрашиваю совет у партнёра',
      'Если влюбился(ась) — беру сразу',
      'Жду скидку или акцию',
    ],
  },
  {
    id: 'breakfast',
    category: 'everyday',
    prompt: 'Идеальный завтрак выходного дня?',
    options: ['Сырники или блинчики', 'Яичница / омлет', 'Круассан и кофе', 'Каша или тост'],
  },
  {
    id: 'weather',
    category: 'everyday',
    prompt: 'Какая погода мне нравится больше всего?',
    options: [
      'Тепло и солнце (+24°)',
      'Свежая прохлада (+16°)',
      'Уютный дождь, когда мы дома',
      'Снежная зима с солнцем',
    ],
  },
  {
    id: 'chores-ok',
    category: 'everyday',
    prompt: 'Какое домашнее дело даётся мне легче всего?',
    options: ['Готовка', 'Уборка и порядок', 'Поход за продуктами', 'Стирка и глажка'],
  },
  {
    id: 'phone-battery',
    category: 'everyday',
    prompt: 'На каком проценте батареи я обычно ставлю телефон на зарядку?',
    options: ['Ниже 5% — живу на грани', 'Около 15–20%', 'Когда ниже 50%', 'Всегда на зарядке'],
  },
  {
    id: 'sleep-temp',
    category: 'everyday',
    prompt: 'Как я люблю спать ночью?',
    options: [
      'С открытым окном под тёплым одеялом',
      'В тепле без сквозняков',
      'В полной темноте и тишине',
      'Под фоновый звук или сериал',
    ],
  },
  {
    id: 'tea-or-coffee-evening',
    category: 'everyday',
    prompt: 'Что я скорее выберу вечером дома?',
    options: [
      'Травяной или чёрный чай',
      'Какао / горячий шоколад',
      'Бокал вина или коктейль',
      'Прохладную воду / лимонад',
    ],
  },
  {
    id: 'workspace',
    category: 'everyday',
    prompt: 'Мой стиль порядка дома?',
    options: [
      'Всё строго по полочкам',
      'Творческий порядок',
      'Убираюсь рывками раз в неделю',
      'Минимализм — меньше вещей',
    ],
  },
  {
    id: 'grocery-snack',
    category: 'everyday',
    prompt: 'Что почти всегда случайно оказывается у меня в корзине в магазине?',
    options: ['Что-нибудь сладкое', 'Сыр или вкусный хлеб', 'Фрукты / ягоды', 'Чипсы или снеки'],
  },
  {
    id: 'commute-habit',
    category: 'everyday',
    prompt: 'Что я обычно делаю в дороге?',
    options: [
      'Слушаю музыку',
      'Слушаю подкаст / аудиокнигу',
      'Листаю ленту или читаю',
      'Просто смотрю в окно',
    ],
  },
  {
    id: 'cooking-style',
    category: 'everyday',
    prompt: 'Как я отношусь к рецептам на кухне?',
    options: [
      'Строго по граммам',
      'Импровизирую на глаз',
      'Люблю быстрые рецепты до 20 минут',
      'Предпочитаю доставку или ресторан',
    ],
  },
  {
    id: 'alarm-clock',
    category: 'everyday',
    prompt: 'Мои отношения с будильником утром?',
    options: [
      'Встаю с первого звонка',
      'Откладываю 2–3 раза',
      'Ставлю 5 будильников подряд',
      'Просыпаюсь раньше будильника',
    ],
  },
  {
    id: 'home-comfort',
    category: 'everyday',
    prompt: 'Без какой мелочи дома не ощущается уют?',
    options: [
      'Тёплый свет и гирлянды',
      'Мягкий плед и подушки',
      'Вкусные ароматы / свечи',
      'Любимая музыка на фоне',
    ],
  },

  // === 2. ROMANCE & PLANS (18) ===
  {
    id: 'ideal-friday',
    category: 'romance',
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
    category: 'romance',
    prompt: 'Отпуск моей мечты прямо сейчас?',
    options: ['Море и пляж', 'Горы и природа', 'Новый красивый город', 'Уютный домик за городом'],
  },
  {
    id: 'gift-style',
    category: 'romance',
    prompt: 'Какой подарок порадует меня сильнее всего?',
    options: [
      'Совместное впечатление',
      'Полезная вещь для дома/хобби',
      'Сюрприз из вишлиста',
      'Спонтанный милый знак внимания',
    ],
  },
  {
    id: 'love-language',
    category: 'romance',
    prompt: 'Что для меня важнее всего в проявлении заботы?',
    options: [
      'Объятия и нежность',
      'Время, проведённое вдвоём',
      'Помощь в делах и поддержка',
      'Тёплые слова и комплименты',
    ],
  },
  {
    id: 'ideal-date',
    category: 'romance',
    prompt: 'Какое свидание точно попадёт в самое сердце?',
    options: [
      'Пикник на закате',
      'Новый необычный ресторан',
      'Мастер-класс вдвоём',
      'Спонтанная поездка за город',
    ],
  },
  {
    id: 'dream-home',
    category: 'romance',
    prompt: 'Какой дом мечты мы выберем через несколько лет?',
    options: [
      'Светлая квартира в центре',
      'Загородный дом с террасой',
      'Квартира с панорамным видом',
      'Уютный лофт с большой кухней',
    ],
  },
  {
    id: 'travel-pace',
    category: 'romance',
    prompt: 'Какой ритм путешествий мне ближе?',
    options: [
      'Увидеть всё по максимуму',
      'Неспешно: кофе, прогулки, релакс',
      '50/50: экскурсии и отдых',
      'Спонтанно без чёткого плана',
    ],
  },
  {
    id: 'couple-tradition',
    category: 'romance',
    prompt: 'Какую традицию вдвоём мне хотелось бы завести или сохранить навсегда?',
    options: [
      'Воскресные долгие завтраки',
      'Киновечер каждую пятницу',
      'Поездка раз в сезон',
      'Письма друг другу на годовщину',
    ],
  },
  {
    id: 'surprise-reaction',
    category: 'romance',
    prompt: 'Как я отношусь к сюрпризам?',
    options: [
      'Обожаю, если всё держится в секрете',
      'Люблю сюрпризы, но с лёгким намёком',
      'Предпочитаю планировать вместе',
      'Главное — эмоции, а не масштаб',
    ],
  },
  {
    id: 'anniversary-plan',
    category: 'romance',
    prompt: 'Как идеально отметить важную дату вдвоём?',
    options: [
      'Уехать на выходные в мини-отпуск',
      'Красивый ужин при свечах',
      'Повторить наше любимое свидание',
      'Устроить уютный день без телефонов',
    ],
  },
  {
    id: 'pet-choice',
    category: 'romance',
    prompt: 'Если заводить питомца (или ещё одного), кого выберу?',
    options: ['Котика', 'Собаку', 'Рыбок / черепаху', 'Пока без питомцев'],
  },
  {
    id: 'season',
    category: 'romance',
    prompt: 'Моё любимое время года для прогулок вдвоём?',
    options: ['Весна', 'Лето', 'Осень', 'Зима'],
  },
  {
    id: 'morning-together',
    category: 'romance',
    prompt: 'Идеальное совместное утро выходного?',
    options: [
      'Долго валяться и болтать',
      'Кофе в постель и завтрак',
      'Ранний выезд на природу',
      'Сходить на завтрак в любимое кафе',
    ],
  },
  {
    id: 'photo-style',
    category: 'romance',
    prompt: 'Какие совместные фото мне нравятся больше всего?',
    options: [
      'Живые и смешные моменты',
      'Красивые кадры из путешествий',
      'Уютные домашние селфи',
      'Эстетичная фотосессия',
    ],
  },
  {
    id: 'weekend-escape',
    category: 'romance',
    prompt: 'Если завтра внезапно освободятся 3 дня — куда едем?',
    options: [
      'В СПА-отель за город',
      'В другой красивый город',
      'В горы или к озеру',
      'Остаёмся дома и отключаем дела',
    ],
  },
  {
    id: 'evening-talk',
    category: 'romance',
    prompt: 'О чём я больше всего люблю болтать с тобой вечером?',
    options: [
      'О планах и мечтах',
      'Обсуждать, как прошёл день',
      'Философствовать обо всём подряд',
      'Смеяться и вспоминать истории',
    ],
  },
  {
    id: 'shared-hobby',
    category: 'romance',
    prompt: 'Какое общее хобби нам бы круто подошло?',
    options: [
      'Готовить сложные блюда',
      'Настольные или консольные игры',
      'Спорт / танцы / прогулки',
      'Фотография или путешествия',
    ],
  },
  {
    id: 'future-goal',
    category: 'romance',
    prompt: 'Какую большую цель хочется закрыть в ближайшие пару лет?',
    options: [
      'Путешествие мечты',
      'Собственное уютное жильё / ремонт',
      'Финансовая подушка и спокойствие',
      'Машина или крупный апгрейд жизни',
    ],
  },

  // === 3. FUN & UNEXPECTED (18) ===
  {
    id: 'movie-genre',
    category: 'fun',
    prompt: 'Какой жанр кино я выберу чаще всего?',
    options: ['Комедия', 'Триллер / детектив', 'Фантастика / фэнтези', 'Драма или романтика'],
  },
  {
    id: 'superpower',
    category: 'fun',
    prompt: 'Какую суперспособность я бы выбрал(а)?',
    options: ['Телепортация', 'Остановка времени', 'Чтение мыслей', 'Свободно знать все языки'],
  },
  {
    id: 'music-mood',
    category: 'fun',
    prompt: 'Что чаще всего играет в моих наушниках?',
    options: ['Поп / хиты', 'Рок / инди', 'Электроника / lo-fi', 'Подкасты или тишина'],
  },
  {
    id: 'lottery-first',
    category: 'fun',
    prompt: 'Выиграли миллион — на что потратим первые 100 тысяч прямо сегодня?',
    options: [
      'Билеты на самолёт на ближайший рейс',
      'Шикарный ужин и подарки друг другу',
      'Техника / обновки для дома',
      'Сразу отложим под процент',
    ],
  },
  {
    id: 'zombie-role',
    category: 'fun',
    prompt: 'Если начнётся зомби-апокалипсис, какая у меня роль в команде?',
    options: [
      'Стратег и план побега',
      'Добытчик еды и припасов',
      'Поддерживаю боевой дух шутками',
      'Сделаю вид, что я зомби',
    ],
  },
  {
    id: 'time-machine',
    category: 'fun',
    prompt: 'Есть один билет на машину времени — куда лечу?',
    options: [
      'На 100 лет в будущее',
      'В детство на один денёк',
      'В эпоху рыцарей / прошлого',
      'В момент нашего знакомства',
    ],
  },
  {
    id: 'boardgame-vibe',
    category: 'fun',
    prompt: 'Мой стиль в настолках и мини-играх?',
    options: [
      'Просчитываю ходы наперёд',
      'Играю ради веселья и хаоса',
      'Люблю кооператив, а не соперничество',
      'Азартно борюсь до последнего',
    ],
  },
  {
    id: 'karaoke-choice',
    category: 'fun',
    prompt: 'Что я спою в караоке, если придётся выйти к микрофону?',
    options: [
      'Хит 2000-х, который знают все',
      'Душевную рок-балладу',
      'Спою только дуэтом с тобой',
      'Буду подпевать из зала',
    ],
  },
  {
    id: 'desert-island',
    category: 'fun',
    prompt: 'На необитаемый остров можно взять только одну вещь (кроме друг друга):',
    options: [
      'Бесконечный запас вкусной еды',
      'Гамак и тёплый плед',
      'Колонку с любимой музыкой',
      'Набор для постройки домика',
    ],
  },
  {
    id: 'instant-skill',
    category: 'fun',
    prompt: 'Какой навык я бы мгновенно «скачал(а)» в мозг?',
    options: [
      'Готовить как шеф-повар',
      'Играть на музыкальном инструменте',
      'Свободно говорить на 5 языках',
      'Водить самолёт или яхту',
    ],
  },
  {
    id: 'fictional-world',
    category: 'fun',
    prompt: 'В какой вымышленной вселенной я бы пожил(а) недельку?',
    options: [
      'Мир Гарри Поттера',
      'Средиземье (Властелин колец)',
      'Космос будущего / Киберпанк',
      'Уютный мир мультфильмов Миядзаки',
    ],
  },
  {
    id: 'guilty-pleasure',
    category: 'fun',
    prompt: 'Моё маленькое «тайное удовольствие»?',
    options: [
      'Есть сладкое поздно вечером',
      'Пересматривать старые любимые шоу',
      'Залипать в короткие видео перед сном',
      'Спонтанный онлайн-шопинг',
    ],
  },
  {
    id: 'animal-spirit',
    category: 'fun',
    prompt: 'Какое животное лучше всего описывает мой характер?',
    options: [
      'Кот — уютный и независимый',
      'Собака — верный и энергичный',
      'Сова — спокойный и наблюдательный',
      'Лиса — хитрый и находчивый',
    ],
  },
  {
    id: 'pizza-topping',
    category: 'fun',
    prompt: 'Отношение к пицце с ананасами?',
    options: [
      'Обожаю, это вкусно!',
      'Нормально, могу съесть',
      'Лучше классика: пепперони / 4 сыра',
      'Категорически нет!',
    ],
  },
  {
    id: 'social-battery',
    category: 'fun',
    prompt: 'Через сколько часов шумной вечеринки я захочу домой?',
    options: [
      'Через час уже пора',
      'После 2–3 часов в самый раз',
      'Могу гулять до ночи',
      'Зависит от компании и еды',
    ],
  },
  {
    id: 'phone-emoji',
    category: 'fun',
    prompt: 'Какой тип реакций я чаще всего отправляю в переписке?',
    options: [
      'Сердечки и милые стикеры',
      'Смеющиеся смайлы / мемы',
      'Короткие «ок / супер»',
      'Голосовые или кружочки',
    ],
  },
  {
    id: 'cafe-choice',
    category: 'fun',
    prompt: 'Как я выбираю блюдо в новом ресторане?',
    options: [
      'Долго изучаю всё меню целиком',
      'Беру проверенную классику',
      'Пробую самое необычное блюдо',
      'Заказываю разное, чтобы делиться',
    ],
  },
  {
    id: 'movie-snack',
    category: 'fun',
    prompt: 'Лучший перекус под фильм?',
    options: [
      'Попкорн (сладкий или сырный)',
      'Пицца / роллы',
      'Фрукты, сыр и вкусняшки',
      'Чай со сладким',
    ],
  },

  // === 4. WHO OF US (18 — great for Sync Blitz!) ===
  {
    id: 'who-late',
    category: 'who',
    prompt: 'Кто из нас чаще собирается в последнюю минуту?',
    options: ['{p1}', '{p2}', 'Оба одинаково', 'Никто — мы пунктуальные!'],
  },
  {
    id: 'who-movie',
    category: 'who',
    prompt: 'Кто дольше выбирает фильм на вечер?',
    options: ['{p1}', '{p2}', 'Выбираем вместе по часу', 'Всегда находим быстро'],
  },
  {
    id: 'who-cook',
    category: 'who',
    prompt: 'Кто вкуснее готовит импровизированный ужин?',
    options: ['{p1}', '{p2}', 'Идеальный дуэт на кухне', 'Лучше всех — доставка'],
  },
  {
    id: 'who-sleep',
    category: 'who',
    prompt: 'Кто первым засыпает под сериал?',
    options: ['{p1}', '{p2}', 'Вырубаемся синхронно', 'Досматриваем до титров'],
  },
  {
    id: 'who-shop',
    category: 'who',
    prompt: 'Кто чаще совершает спонтанные покупки?',
    options: ['{p1}', '{p2}', 'Оба любим порадовать себя', 'Мы оба супер-экономные'],
  },
  {
    id: 'who-plan',
    category: 'who',
    prompt: 'Кто главный организатор путешествий и маршрутов?',
    options: ['{p1}', '{p2}', 'Планируем пополам', 'Едем полностью спонтанно'],
  },
  {
    id: 'who-joke',
    category: 'who',
    prompt: 'Кто чаще смешит и разряжает обстановку?',
    options: ['{p1}', '{p2}', 'Смеёмся друг с другом 24/7', 'У нас поровну шуток'],
  },
  {
    id: 'who-blanket',
    category: 'who',
    prompt: 'Кто ночью чаще перетягивает одеяло на себя?',
    options: ['{p1}', '{p2}', 'Борьба идёт всю ночь', 'У нас всё по-честному'],
  },
  {
    id: 'who-sorry',
    category: 'who',
    prompt: 'Кто быстрее мирится первым после мелкого спора?',
    options: ['{p1}', '{p2}', 'По очереди', 'Мы вообще редко спорим'],
  },
  {
    id: 'who-photo',
    category: 'who',
    prompt: 'Кто делает больше совместных фото и видео?',
    options: ['{p1}', '{p2}', 'Оба фоткаем всё подряд', 'Вечно забываем сфоткаться'],
  },
  {
    id: 'who-sweet',
    category: 'who',
    prompt: 'Кто быстрее съедает вкусняшки из холодильника?',
    options: ['{p1}', '{p2}', 'Исчезают подозрительно быстро у обоих', 'У нас всё лежит неделями'],
  },
  {
    id: 'who-navigator',
    category: 'who',
    prompt: 'Кто лучше ориентируется в новом городе?',
    options: ['{p1}', '{p2}', 'Оба отлично', 'Нас спасает только навигатор'],
  },
  {
    id: 'who-games',
    category: 'who',
    prompt: 'Кто более азартный в мини-играх?',
    options: ['{p1}', '{p2}', 'Оба играем на победу!', 'Играем на чилле'],
  },
  {
    id: 'who-morning',
    category: 'who',
    prompt: 'Кто бодрее по утрам?',
    options: ['{p1}', '{p2}', 'Оба — совы', 'Оба — жаворонки'],
  },
  {
    id: 'who-romantic',
    category: 'who',
    prompt: 'Кто главный романтик в нашей паре?',
    options: ['{p1}', '{p2}', 'Оба романтики', 'По настроению'],
  },
  {
    id: 'who-stubborn',
    category: 'who',
    prompt: 'Кто более упрямый, если уверен в своей правоте?',
    options: ['{p1}', '{p2}', 'Два упрямца — это сила', 'Оба легко идём на компромисс'],
  },
  {
    id: 'who-pack',
    category: 'who',
    prompt: 'Кто берёт в поездку больше вещей «на всякий случай»?',
    options: ['{p1}', '{p2}', 'Оба пакуем полдома', 'Путешествуем налегке'],
  },
  {
    id: 'who-chat',
    category: 'who',
    prompt: 'Кто чаще присылает мемы и ссылки в течение дня?',
    options: ['{p1}', '{p2}', 'Постоянный обмен мемами', 'Обсуждаем всё вечером дома'],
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
    message: 'Выберите вариант ответа',
    path: ['correctIndex'],
  });

export const createQuizMatchSchema = z.object({
  mode: quizModeSchema.optional().default('classic'),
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

export function getQuizVerdict(percent: number, mode: QuizMode = 'classic'): string {
  if (mode === 'sync') {
    if (percent === 100) return 'Полная синхронизация! Вы мыслите абсолютно в унисон!';
    if (percent >= 80) return 'Потрясающее совпадение — вы на одной волне!';
    if (percent >= 60) return 'Классный баланс: много общего и чуть-чуть перчинки';
    if (percent >= 40) return 'Противоположности притягиваются — есть что обсудить!';
    return 'У каждого свой уникальный взгляд — отличный повод посмеяться вместе!';
  }
  if (percent === 100) return 'Телепатия 100%! Идеальное попадание!';
  if (percent >= 80) return 'Знаете друг друга потрясающе хорошо!';
  if (percent >= 60) return 'Отличный результат — почти в точку!';
  if (percent >= 40) return 'Есть повод поболтать за чаем и узнать пару секретов';
  return 'Сколько ещё интересного предстоит узнать друг о друге!';
}

export interface QuizQuestionDto {
  prompt: string;
  options: string[];
  /** Hidden (null) from partner until match is finished — zero spoilers! In sync mode = author's own answer. */
  correctIndex: number | null;
  partnerAnswerIndex: number | null;
}

export interface QuizMatchDto {
  id: string;
  mode: QuizMode;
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
