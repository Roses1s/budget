import { ChevronDown, HelpCircle, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { triggerHaptic } from '../lib/haptics';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

interface FaqGroup {
  title: string;
  items: FaqItem[];
}

const FAQ_GROUPS: readonly FaqGroup[] = [
  {
    title: 'Счета и приватность',
    items: [
      {
        id: 'shared-vs-personal',
        question: 'Чем общий счёт отличается от личного?',
        answer:
          'Общий счёт и все операции по нему видны обоим пользователям. Личный счёт, его баланс и все его операции видны строго только его владельцу — партнёр не видит ни названия счёта, ни сумм, ни операций в аналитике, бюджетах или челленджах.',
      },
      {
        id: 'transfers',
        question: 'Учитываются ли переводы между своими счетами как расходы?',
        answer:
          'Нет. Операция типа «Перевод» переносит деньги с одного счёта на другой и не искажает статистику доходов и расходов за месяц.',
      },
      {
        id: 'archive-account',
        question: 'Как скрыть старую карту, не удаляя историю операций?',
        answer:
          'Откройте «Счета», выберите нужный счёт и нажмите «В архив». История операций сохранится для аналитики, а сам счёт исчезнет из быстрого выбора.',
      },
    ],
  },
  {
    title: 'Операции и быстрый ввод',
    items: [
      {
        id: 'quick-add',
        question: 'Как быстрее всего записать трату?',
        answer:
          'На телефоне нажмите плавающую кнопку «+» внизу справа — можно сразу выбрать Расход, Доход или Перевод. На компьютере достаточно нажать клавишу N на клавиатуре (или «/» для быстрого поиска операций).',
      },
      {
        id: 'kopecks',
        question: 'Можно ли вводить копейки через запятую?',
        answer:
          'Да, поддерживаются и запятая (1234,50), и точка (1234.50). Все суммы хранятся на сервере в копейках без ошибок округления.',
      },
    ],
  },
  {
    title: 'Бюджет, челленджи и «Хочу купить»',
    items: [
      {
        id: 'budget-colors',
        question: 'Что означают цвета полоски лимитов в бюджете?',
        answer:
          'Зелёный — потрачено меньше 80% лимита, жёлтый — от 80% до 100%, красный — лимит превышен. Кнопка «С прошлого месяца» позволяет скопировать прошлые лимиты в 1 нажатие.',
      },
      {
        id: 'challenges',
        question: 'Как считаются Челленджи месяца?',
        answer:
          'Челленджи (лимит по категории, лимит всех расходов или цель экономии) автоматически считают прогресс по реальным операциям с общих счетов и обновляются в реальном времени. Личные счета в них не попадают.',
      },
      {
        id: 'planned-purchases',
        question: 'Как работает вкладка «Хочу купить»?',
        answer:
          'Вы добавляете планируемую покупку с ориентировочной ценой и заметкой. Каждый может проголосовать «За» или «Подумаем». Когда оба нажали «За», покупка получает статус «Согласовано вдвоём», а кнопками «В расходы» или «В цели» её можно перенести в операции или накопления в 1 тап.',
      },
      {
        id: 'recurring-payments',
        question: 'Как работают «Регулярные платежи» и прогноз месяца?',
        answer:
          'Во вкладке «Бюджет → Регулярные» можно сохранить ежемесячные платежи и подписки (аренда, интернет, ЖКХ, зарплата). За 5 дней до даты платёж появится на «Обзоре» в блоке «Скоро к оплате» — кнопка «Провести» запишет операцию, обновит баланс и сдвинет дату на следующий месяц. А строка прогноза на «Обзоре» и «Бюджете» подскажет безопасный дневной лимит и ожидаемый итог расходов к концу месяца.',
      },
      {
        id: 'quick-templates',
        question: 'Откуда берутся «Быстрые шаблоны» в форме операции?',
        answer:
          'Приложение автоматически находит ваши самые частые траты и поступления за последние 90 дней и показывает их чипами сверху формы создания операции. Один тап подставит тип, счёт, категорию и заметку — останется только ввести сумму.',
      },
    ],
  },
  {
    title: 'Цели и аналитика',
    items: [
      {
        id: 'goals',
        question: 'Списываются ли взносы в «Цели» с банковских счетов?',
        answer:
          'Нет, цели — это отдельный трекер накоплений. Вы можете пополнять цель и снимать с неё суммы с историей, кто и когда внёс вклад, не ломая балансы карт.',
      },
      {
        id: 'wrapped',
        question: 'Что показывает карточка «Итоги месяца» в Аналитике?',
        answer:
          'Она собирает сводку за любой выбранный месяц: сколько сэкономили, топ-3 категории расходов, кто сколько операций записал, самую крупную трату, результаты челленджей и счёт в мини-играх за этот месяц.',
      },
    ],
  },
  {
    title: 'Раздел «Мы вдвоём»',
    items: [
      {
        id: 'fridge-note',
        question: 'Как работают записки?',
        answer:
          'Напишите записку во вкладке «Вдвоём → Записка». Как только появится новая записка, сверху экрана высветится зелёная плашка с текстом. Её можно закрыть нажатием или свайпом (влево, вправо или вверх).',
      },
      {
        id: 'shopping-to-expense',
        question: 'Как перенести список покупок в расходы?',
        answer:
          'Отметьте купленные товары галочкой во вкладке «Покупки» и нажмите «Записать в расходы» — откроется форма расхода с уже заполненным комментарием, а после сохранения купленные позиции можно автоматически очистить из списка.',
      },
      {
        id: 'wishlist-secret',
        question: 'Видит ли партнёр, что я забронировал(а) подарок в Вишлисте?',
        answer:
          'Нет! Для владельца списка желаний статус брони скрыт даже на уровне сервера, чтобы не испортить сюрприз. Бронь видит только даритель.',
      },
      {
        id: 'ideas-coupons',
        question: 'Как работают «Идеи для свиданий», свайпы и Купоны?',
        answer:
          'В «Идеях» можно добавлять свои варианты или выбирать из 47 готовых пресетов с фильтром по бюджету и сезону, запускать режим «Свайпы вдвоём» (как только оба нажали «Хочу!» — сразу фиксируется совпадение «Мэтч!») или крутить Рулетку. «Купоны» — сертификаты друг другу; их можно подарить вручную или выиграть в «Партии на желание» в любой из четырёх мини-игр.',
      },
    ],
  },
  {
    title: 'Мини-игры, уведомления и аккаунт',
    items: [
      {
        id: 'mini-games',
        question: 'Какие мини-игры есть и замедляют ли они бюджет?',
        answer:
          'Доступны 4 игры: «Морской бой» (классика и Залп, перетаскивание кораблей), «УНО» (полноэкранный графический стол, веер карт со свайпом вверх, 3D-переворот, 3 темы стола, история ходов и предзарядка «УНО!»), «5 в ряд» (Гомоку 11×11 и 15×15) и викторина «Как хорошо ты меня знаешь» (72 вопроса и блиц на совпадение). В играх можно ставить «Желание» — победитель забирает настоящий купон в 1 тап. Каждая игра подгружается отдельно только при открытии.',
      },
      {
        id: 'web-push',
        question: 'Как включить push-уведомления и авто-напоминания?',
        answer:
          'Откройте раздел «Ещё → Push-уведомления» и нажмите «Включить» (на iPhone сначала установите приложение на экран «Домой»). Можно отдельно настраивать 5 категорий, а сервер дополнительно шлёт мягкие дневные напоминания (09:00–21:00 МСК) о важных датах (за 7 дней и в день события) и регулярных платежах (за 1 день и в день списания). Если приложение уже открыто на экране — дублирующие пуши не приходят.',
      },
      {
        id: 'pwa-install',
        question: 'Как установить «Бюджет» на экран телефона как приложение?',
        answer:
          'На Android нажмите кнопку «Установить приложение» в разделе «Ещё» (или меню браузера → «Установить»). На iPhone откройте сайт в Safari, нажмите кнопку «Поделиться» и выберите «На экран „Домой“».',
      },
      {
        id: 'account-security',
        question: 'Как настроить Face ID / PIN, сменить почту, пароль или выйти со всех устройств?',
        answer:
          'Откройте «Ещё» и нажмите на карточку своего профиля («Профиль и безопасность»). Там собраны привязка Face ID / отпечатка (настраивается и используется на телефоне — на компьютере вход всегда по Email и паролю) и 4-значный PIN, «Сменить почту» и «Сменить пароль» (оба автоматически разлогинят остальные устройства), «Активные устройства» (просмотр и завершение любой сессии) и «Выйти со всех устройств».',
      },
    ],
  },
];

export function FaqPage() {
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    'shared-vs-personal': true,
  });

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_GROUPS;
    return FAQ_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q),
      ),
    })).filter((group) => group.items.length > 0);
  }, [query]);

  const toggleItem = (id: string) => {
    triggerHaptic(6);
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <HelpCircle className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-lg font-semibold text-text">Частые вопросы (FAQ)</h1>
          <p className="text-xs text-text-muted">Коротко о всех возможностях приложения</p>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Поиск по вопросам..."
          aria-label="Поиск по FAQ"
          className="h-10 w-full rounded-xl border border-border bg-surface pl-10 pr-3.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent lg:text-sm"
        />
      </div>

      {filteredGroups.length === 0 ? (
        <div className="rounded-card border border-dashed border-border bg-surface/60 p-8 text-center text-sm text-text-muted">
          По запросу «{query}» ничего не найдено.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredGroups.map((group) => (
            <section
              key={group.title}
              className="overflow-hidden rounded-card border border-border bg-surface"
            >
              <h2 className="border-b border-border bg-surface-subtle/60 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                {group.title}
              </h2>
              <div className="divide-y divide-border">
                {group.items.map((item) => {
                  const isOpen = Boolean(query.trim()) || Boolean(openIds[item.id]);
                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleItem(item.id)}
                        className="no-select flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-medium text-text hover:bg-surface-subtle/50"
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-text-muted transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen ? (
                        <div className="px-4 pb-3.5 text-xs leading-relaxed text-text-secondary">
                          {item.answer}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export default FaqPage;
