import { type IdeaBudgetTier, type IdeaPlaceType } from './together.js';

export interface DateIdeaPreset {
  id: string;
  title: string;
  note: string;
  placeType: IdeaPlaceType;
  budgetTier: IdeaBudgetTier;
}

export const DATE_IDEA_PRESETS: readonly DateIdeaPreset[] = [
  // --- Дома · Бесплатно ---
  {
    id: 'home-free-1',
    title: 'Вечер без телефонов при свечах',
    note: 'Убираем телефоны в другую комнату, включаем спокойный плейлист и просто болтаем',
    placeType: 'home',
    budgetTier: 'free',
  },
  {
    id: 'home-free-2',
    title: 'Киномарафон по любимой трилогии',
    note: 'Плед, подушки на полу и 2–3 фильма подряд в одном стиле',
    placeType: 'home',
    budgetTier: 'free',
  },
  {
    id: 'home-free-3',
    title: 'Домашний спа и массаж по очереди',
    note: 'Тёплый душ, крем/масло, по 20 минут массажа друг другу',
    placeType: 'home',
    budgetTier: 'free',
  },
  {
    id: 'home-free-4',
    title: 'Ностальгический вечер со старыми фото',
    note: 'Листаем архивы фото с начала отношений и вспоминаем смешные истории',
    placeType: 'home',
    budgetTier: 'free',
  },
  {
    id: 'home-free-5',
    title: 'Викторина друг про друга',
    note: 'Придумываем по 10 каверзных вопросов в нашей мини-игре и проверяем, кто лучше знает партнёра',
    placeType: 'home',
    budgetTier: 'free',
  },
  {
    id: 'home-free-6',
    title: 'Карта мечтаний на год вдвоём',
    note: 'Выписываем поездки, покупки и маленькие радости, которые хотим успеть за год',
    placeType: 'home',
    budgetTier: 'free',
  },
  {
    id: 'home-free-7',
    title: 'Танцы на кухне под наш плейлист',
    note: 'Каждый по очереди включает треки из юности и любимые медленные песни',
    placeType: 'home',
    budgetTier: 'free',
  },

  // --- Дома · Недорого ---
  {
    id: 'home-budget-1',
    title: 'Домашняя пицца с нуля',
    note: 'Делаем тесто и две половинки с разными начинками — чья окажется вкуснее',
    placeType: 'home',
    budgetTier: 'budget',
  },
  {
    id: 'home-budget-2',
    title: 'Слепая дегустация вкусностей',
    note: 'Покупаем 5–6 сыров, шоколадок или снеков и угадываем с закрытыми глазами',
    placeType: 'home',
    budgetTier: 'budget',
  },
  {
    id: 'home-budget-3',
    title: 'Ужин кухни новой страны',
    note: 'Выбираем случайную страну (Грузия, Италия, Азия, Мексика) и готовим блюдо + музыку в тему',
    placeType: 'home',
    budgetTier: 'budget',
  },
  {
    id: 'home-budget-4',
    title: 'Вечер настольных игр и вкусняшек',
    note: 'Карты, дуэльная настолка или турнир в «Морской бой» на желание',
    placeType: 'home',
    budgetTier: 'budget',
  },
  {
    id: 'home-budget-5',
    title: 'Кофейная или чайная церемония дома',
    note: 'Пробуем новый сорт чая или варим авторский раф/какао с зефирками',
    placeType: 'home',
    budgetTier: 'budget',
  },
  {
    id: 'home-budget-6',
    title: 'Совместная картина или пазл под кино',
    note: 'Собираем пазл или рисуем портреты друг друга с обменом холстами каждые 5 минут',
    placeType: 'home',
    budgetTier: 'budget',
  },
  {
    id: 'home-budget-7',
    title: 'Тематический кино-ужин',
    note: 'Еда прямо как в выбранном фильме (рамен под аниме, бургеры под комедию, круассаны под Париж)',
    placeType: 'home',
    budgetTier: 'budget',
  },
  {
    id: 'home-budget-8',
    title: 'Завтрак как в кофейне прямо в кровати',
    note: 'Панкейки или шакшука, свежесваренный кофе и никуда не спешить утром в выходной',
    placeType: 'home',
    budgetTier: 'budget',
  },

  // --- Дома · Особенное ---
  {
    id: 'home-special-1',
    title: 'Романтический ужин из трёх блюд дома',
    note: 'Красивая сервировка, нарядная одежда как в ресторане, закуска + основное + десерт',
    placeType: 'home',
    budgetTier: 'special',
  },
  {
    id: 'home-special-2',
    title: 'Домашний мини-бар с коктейлями',
    note: 'Покупаем ингредиенты для 2–3 новых коктейлей (или безалкогольных моктейлей) и готовим сами',
    placeType: 'home',
    budgetTier: 'special',
  },
  {
    id: 'home-special-3',
    title: 'Вечер с фондю или раклетом',
    note: 'Сырное или шоколадное фондю с фруктами, багетом и маршмеллоу',
    placeType: 'home',
    budgetTier: 'special',
  },

  // --- В городе · Бесплатно ---
  {
    id: 'city-free-1',
    title: 'Фотопрогулка по красивым улочкам',
    note: 'Ищем необычные ракурсы и делаем по 5 классных портретов друг друга',
    placeType: 'city',
    budgetTier: 'free',
  },
  {
    id: 'city-free-2',
    title: 'Прогулка по ночному городу',
    note: 'Выходим, когда зажигаются огни, идём новым маршрутом без навигатора',
    placeType: 'city',
    budgetTier: 'free',
  },
  {
    id: 'city-free-3',
    title: 'Книжный магазин с обменом выборами',
    note: 'Каждый выбирает книгу, которая описывает другого, и объясняет почему',
    placeType: 'city',
    budgetTier: 'free',
  },
  {
    id: 'city-free-4',
    title: 'Прогулка «Куда поведёт монетка»',
    note: 'На каждом перекрёстке подбрасываем монетку: орёл — направо, решка — налево',
    placeType: 'city',
    budgetTier: 'free',
  },
  {
    id: 'city-free-5',
    title: 'Посмотреть на закат с обзорной точки',
    note: 'Находим самую красивую набережную или мост и провожаем солнце',
    placeType: 'city',
    budgetTier: 'free',
  },

  // --- В городе · Недорого ---
  {
    id: 'city-budget-1',
    title: 'Рейд по новым кофейням',
    note: 'Заходим в 2 неизвестные кофейни и ставим оценки кофе и десертам',
    placeType: 'city',
    budgetTier: 'budget',
  },
  {
    id: 'city-budget-2',
    title: 'Поход в кино на последний ряд',
    note: 'Попкорн на двоих и обсуждение фильма по дороге домой',
    placeType: 'city',
    budgetTier: 'budget',
  },
  {
    id: 'city-budget-3',
    title: 'Стритфуд-прогулка по центру',
    note: 'Берём любимую уличную еду и горячие напитки и гуляем пешком',
    placeType: 'city',
    budgetTier: 'budget',
  },
  {
    id: 'city-budget-4',
    title: 'Выставка, музей или галерея',
    note: 'Выбираем необычную экспозицию и придумываем смешные названия картинам',
    placeType: 'city',
    budgetTier: 'budget',
  },
  {
    id: 'city-budget-5',
    title: 'Каток или ролики вдвоём',
    note: 'Катаемся за руки, а потом греемся какао или чаем',
    placeType: 'city',
    budgetTier: 'budget',
  },
  {
    id: 'city-budget-6',
    title: 'Боулинг, бильярд или игровые автоматы',
    note: 'Небольшой турнир на двоих, проигравший угощает мороженым',
    placeType: 'city',
    budgetTier: 'budget',
  },
  {
    id: 'city-budget-7',
    title: 'Завтрак в новой пекарне в выходной',
    note: 'Свежие круассаны и кофе не дома — отличный старт субботы',
    placeType: 'city',
    budgetTier: 'budget',
  },
  {
    id: 'city-budget-8',
    title: 'Свидание в антикафе или котокафе',
    note: 'Чай, настолки или котики — уютно и без суеты',
    placeType: 'city',
    budgetTier: 'budget',
  },

  // --- В городе · Особенное ---
  {
    id: 'city-special-1',
    title: 'Ужин в новом красивом ресторане',
    note: 'Одеваемся красиво, выбираем место, где ещё ни разу не были',
    placeType: 'city',
    budgetTier: 'special',
  },
  {
    id: 'city-special-2',
    title: 'Мастер-класс для двоих',
    note: 'Гончарная мастерская, рисование, кулинария или свечеварение на память',
    placeType: 'city',
    budgetTier: 'special',
  },
  {
    id: 'city-special-3',
    title: 'Театр, стендап или живой концерт',
    note: 'Яркие эмоции вечером и обсуждение за поздним десертом',
    placeType: 'city',
    budgetTier: 'special',
  },
  {
    id: 'city-special-4',
    title: 'Спа-комплекс, термы или баня вдвоём',
    note: 'Полная перезагрузка на несколько часов: сауны, бассейн и травяной чай',
    placeType: 'city',
    budgetTier: 'special',
  },
  {
    id: 'city-special-5',
    title: 'Квест-комната на двоих',
    note: 'Проверяем командную работу в приключении или детективе',
    placeType: 'city',
    budgetTier: 'special',
  },
  {
    id: 'city-special-6',
    title: 'Ночь в красивом отеле в своём городе',
    note: 'Мини-отпуск без перелётов: смена обстановки, завтрак и полный отдых',
    placeType: 'city',
    budgetTier: 'special',
  },

  // --- На природе · Бесплатно ---
  {
    id: 'nature-free-1',
    title: 'Пикник на закате с термосом',
    note: 'Плед, тёплый чай, бутерброды и красивый вид у воды или в парке',
    placeType: 'nature',
    budgetTier: 'free',
  },
  {
    id: 'nature-free-2',
    title: 'Поездка смотреть на звёзды за город',
    note: 'Отъехать от городских огней, взять пледы и считать падающие звёзды',
    placeType: 'nature',
    budgetTier: 'free',
  },
  {
    id: 'nature-free-3',
    title: 'Прогулка по экотропе или лесному парку',
    note: 'Свежий воздух, хруст листьев или снега и тишина вдвоём',
    placeType: 'nature',
    budgetTier: 'free',
  },
  {
    id: 'nature-free-4',
    title: 'Встретить рассвет вдвоём',
    note: 'Ранний подъём, термос кофе и ощущение, что весь мир принадлежит только вам',
    placeType: 'nature',
    budgetTier: 'free',
  },

  // --- На природе · Недорого ---
  {
    id: 'nature-budget-1',
    title: 'Велопрогулка или электросамокаты по парку',
    note: 'Красивый маршрут с остановкой на мороженое или лимонад',
    placeType: 'nature',
    budgetTier: 'budget',
  },
  {
    id: 'nature-budget-2',
    title: 'Прогулка на лодке, катамаране или сапах',
    note: 'Водная прогулка в тёплый день — романтично и весело',
    placeType: 'nature',
    budgetTier: 'budget',
  },
  {
    id: 'nature-budget-3',
    title: 'Поездка на озеро или в соседний красивый городок',
    note: 'Однодневное мини-путешествие с музыкой в дороге и обедом в местном кафе',
    placeType: 'nature',
    budgetTier: 'budget',
  },
  {
    id: 'nature-budget-4',
    title: 'Выезд на шашлыки или гриль вдвоём',
    note: 'Костёр, овощи на гриле, зефир на шпажках и свежий воздух',
    placeType: 'nature',
    budgetTier: 'budget',
  },

  // --- На природе · Особенное ---
  {
    id: 'nature-special-1',
    title: 'Выходные в уютном домике или глэмпинге',
    note: 'Домик в лесу с панорамным окном, камином или чаном под звёздами',
    placeType: 'nature',
    budgetTier: 'special',
  },
  {
    id: 'nature-special-2',
    title: 'Конная прогулка или катание на хаски',
    note: 'Необычный день на свежем воздухе, который точно запомнится надолго',
    placeType: 'nature',
    budgetTier: 'special',
  },
];
