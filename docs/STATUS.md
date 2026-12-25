# Состояние проекта (`tanyavanya.ru`)

## Сейчас

- **Production:** приложение `v1.30.0` обновлено до коммита `9790ea9` с ветки `arena/0e8131d0-budget`. Workflow `51725786470` завершился `success`: format/audit/build/lint/typecheck/test, Playwright E2E — `33/33` на iPhone 11, Android A55 и Desktop, deploy step прошёл. Отдельную health-проверку из песочницы не выполнял; CI deploy script проверяет публичный `/api/health`.
- **R7:** последний production-деплой включает предыдущую полировку `G-099` и завершённые `G-078` (§12.14) и `G-085` (§12.15): декомпозицию экранов Gomoku/Quiz/Battleship, lifecycle-хуки Battleship и согласованный контракт реванша. Для него локально прошли полные workspace checks; Vitest: shared `51/51`, API `112/112`, web `71/71`; целевой browser E2E ранее `11/11`, CI E2E `33/33`.
- **R7, локальный незакоммиченный срез UNO (`G-099`):** `UnoDeluxeGame.tsx` → `29` строк; стол разделён на композицию, зоны и модалки, replay/play/actions/effects/drag/settings вынесены в хуки. Лобби отображает `currentWinStreak`, `pendingTurnsCount` и возможность поймать «УНО!». Полные Vitest: shared `51/51`, web `75/75`, API `112/112`; workspace typecheck, web build, format, lint, bundle и CSP checks прошли. После финальной правки hook dependencies повторены web `75/75`, web typecheck, full ESLint (без предупреждений) и Prettier. Build выдал два неблокирующих Rollup warning из Zod. Изменения не закоммичены/не отправлены, поэтому CI/deploy и ручная проверка устройств для этого среза не подтверждены. Нет миграций; приложение остаётся `v1.30.0`; статусы реестра не менялись, сверка расхождений открыта.
- **Актуальная рабочая ветка:** `arena/0e8131d0-budget` (в `main` ничего не вливается; автодеплой работает с любой ветки `arena/**`).
- **Домен:** `https://tanyavanya.ru` (оба пользователя созданы, приложение проверено и работает на Samsung Galaxy A55 и iPhone 11; закрыто от поисковиков и ИИ-ботов через `robots.txt` + `X-Robots-Tag` + `404` на сканеры в Caddy).
- **Последняя production-сборка (`v1.30.0`, commit `9790ea9`):**
  - Начальный JS-бандл: **156,55 КБ gzip** (`index` 61,35 + `react` 80,77 + `query` 14,43; `<= 200 КБ` лимит; Zod не попал в клиентские ассеты — сборка проверяет это автоматически), CSS: **11,55 КБ gzip** (+ ленивый `UnoDeluxeGame` CSS **1,11 КБ gzip**), Service Worker (`sw.js`): **6,18 КБ gzip** (precache 75 файлов, **1637,92 KiB**, измерено свежим `pnpm build`).
  - Ленивые чанки: `AnalyticsPage` (Chart.js + мини-Wrapped) **65,32 КБ**, `UnoDeluxeGame` («УНО») **33,07 КБ**, `TogetherPage` (включая «Идеи для свиданий», свайпы и 47 пресетов) **23,14 КБ**, `BattleshipGame` **22,10 КБ**, `QuizGame` **19,11 КБ**, `BudgetPage` (Лимиты + Регулярные + Челленджи + Покупки) **13,27 КБ**, `MorePage` **7,78 КБ**, `ProfileSecurityPage` **7,64 КБ**, `GomokuGame` **9,00 КБ**, `GamesLobby` **6,75 КБ**, `GoalsPage` **5,94 КБ**, `FaqPage` **5,38 КБ**, `GamesStatsOverlay` **4,32 КБ**, `AccountsPage` **3,07 КБ**, `CategoriesPage` **2,60 КБ**, `GamesRouletteOverlay` **2,21 КБ**, `GameSummaryModal` **1,66 КБ**, `PartnerOnlineBadge` **1,56 КБ**, `CleanupBotMatchesButton` **1,18 КБ**, `GamesPage` **0,73 КБ** gzip.
  - Автотесты и качество production-сборки: **234/234 Vitest** (`@budget/shared` 51, `@budget/web` 71, `@budget/api` 112); `format:check`, `audit --prod`, `build`, `lint`, `typecheck`, CSP и bundle checks прошли. Workflow `51725786470` выполнил **33/33** браузерных сценария на трёх профилях и завершил deploy step успешно; все 51 JS-ассет без Zod runtime-маркеров.

### Реализованные модули

| Модуль                                                                                                                                                                                                                                                                                           | Статус | Ключевые файлы                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Аутентификация и защита (Argon2id, 30д cookie-сессия, Face ID / отпечаток через WebAuthn Passkeys — только на телефоне после привязки, на ПК всегда только Email и пароль; 4-значный PIN + App Lock с защитной шторкой, rate limit, активные устройства, CLI лимит 2 юзера, `noindex` / сканеры) | Готово | `apps/api/src/routes/{auth,security}.ts`, `apps/web/src/components/{AppLockScreen,SecurityAccessCard}.tsx`, `apps/web/src/lib/webauthn.ts`                                                                |
| Профиль, безопасность и компактная вкладка «Ещё» (`light`/`dark`/`system`/`amoled` без FOUC, haptics toggle, шторка Push, подэкран `/more/profile`)                                                                                                                                              | Готово | `apps/web/index.html`, `apps/web/src/store/preferences.ts`, `apps/web/src/pages/{MorePage,ProfileSecurityPage}.tsx`                                                                                       |
| Счета (общие и личные `1A`, архив, переводы)                                                                                                                                                                                                                                                     | Готово | `apps/api/src/routes/accounts.ts`, `apps/web/src/pages/AccountsPage.tsx`                                                                                                                                  |
| Категории (дефолты РФ + кастомные с Lucide-иконкой и цветом)                                                                                                                                                                                                                                     | Готово | `apps/api/src/routes/categories.ts`, `apps/web/src/pages/CategoriesPage.tsx`                                                                                                                              |
| Операции (расход/доход/перевод, пагинация 50, поиск с `ru_lower`, фильтры, быстрые шаблоны за 90 дней) и Обзор (прогноз месяца, дневной лимит, блок «Скоро к оплате»)                                                                                                                            | Готово | `apps/api/src/routes/{transactions,overview}.ts`, `apps/api/src/services/transactions.ts`, `apps/web/src/pages/{OverviewPage,TransactionsPage}.tsx`, `apps/web/src/components/TransactionFormOverlay.tsx` |
| Месячные бюджеты (прогноз и дневной лимит), Регулярные платежи и подписки (проведение в 1 тап), Челленджи месяца и «Хочу купить» (согласование покупок, прогресс `<80%` / `80–100%` / `>100%`)                                                                                                   | Готово | `apps/api/src/routes/{budgets,recurring,finance-plus}.ts`, `apps/web/src/pages/BudgetPage.tsx`, `apps/web/src/components/budget/`                                                                         |
| Цели накоплений (`2A`, взносы/снятия с автором, архив)                                                                                                                                                                                                                                           | Готово | `apps/api/src/routes/goals.ts`, `apps/web/src/pages/GoalsPage.tsx`                                                                                                                                        |
| Аналитика + «Итоги месяца · Мини-Wrapped» (ленивый Chart.js, топ-3 категории, активность пары, челленджи, счёт игр)                                                                                                                                                                              | Готово | `apps/api/src/routes/analytics.ts`, `apps/web/src/pages/AnalyticsPage.tsx`                                                                                                                                |
| Realtime `/api/ws` (presence, авто-реконнект после сна iOS, `invalidateQueries`)                                                                                                                                                                                                                 | Готово | `apps/api/src/realtime/hub.ts`, `apps/web/src/hooks/useRealtimeSync.ts`                                                                                                                                   |
| Каталог мини-игр (`GameModule`, `3A`, единое лобби `GamesLobby`, `/api/games/attention`, `/api/games/overview`) — 4 игры: «Морской бой 2.0», «УНО» (графический полноэкранный стол, свайпы, 3D-переворот, история ходов, предзарядка «УНО!»), «5 в ряд», «Викторина» (72 вопроса)                | Готово | `packages/shared/src/games/`, `apps/api/src/lib/game-routes.ts`, `apps/api/src/services/games/`, `apps/api/src/routes/{battleship,uno,gomoku,quiz,games-attention}.ts`, `apps/web/src/games/`             |
| «Мы вдвоём» — Волны 1–2 (Записка-плашка, Покупки с быстрыми чипами и авто-очисткой при записи в расходы, Даты, Вишлист с тайной бронью, Идеи + Рулетка, Купоны)                                                                                                                                  | Готово | `packages/shared/src/schemas/together.ts`, `apps/api/src/routes/together/`, `apps/web/src/pages/TogetherPage.tsx`, `apps/web/src/components/together/`                                                    |
| Нативные Web Push уведомления + авто-напоминания (VAPID, 5 категорий, дневные напоминания по важным датам за 7 дней/в день события и по регулярным платежам за 1 день/в день оплаты, дедупликация)                                                                                               | Готово | `apps/api/src/push/{service,reminders}.ts`, `apps/api/src/routes/push.ts`, `apps/web/src/sw.ts`, `apps/web/src/components/PushSettingsCard.tsx`                                                           |

### Миграции SQLite (Drizzle, 25 таблиц)

- `apps/api/drizzle/0000_core.sql` — `users`, `sessions`, `accounts`, `categories`, `transactions`.
- `apps/api/drizzle/0001_budgets_goals.sql` — `budgets`, `goals`, `goal_contributions`.
- `apps/api/drizzle/0002_games.sql` — `game_matches`.
- `apps/api/drizzle/0003_together.sql` — `fridge_notes`, `shopping_items`, `important_dates`.
- `apps/api/drizzle/0004_together_wave2.sql` — `wishlist_items`, `idea_items`, `idea_votes`, `coupons`.
- `apps/api/drizzle/0005_finance_wave3.sql` — `planned_purchases`, `planned_purchase_votes`, `monthly_challenges`.
- `apps/api/drizzle/0006_push.sql` — `push_subscriptions`, `push_preferences`.
- `apps/api/drizzle/0007_date_ideas.sql` — `place_type`, `budget_tier`, `done_at` в `idea_items`.
- `apps/api/drizzle/0008_security_passkeys_pin.sql` — `users.pin_hash` и таблица `webauthn_credentials`.
- `apps/api/drizzle/0009_recurring_and_reminders.sql` — `recurring_payments` и `reminder_deliveries`.
- `apps/api/drizzle/0010_cleanup_removed_games.sql` — очистка исторических партий удалённых игр (`wordle`, классическое `uno`).
- `apps/api/drizzle/0011_session_pin_attempts.sql` — колонка `sessions.pin_failed_attempts` (`DEFAULT 0`) для персистентного учёта неудачных попыток PIN.
- `apps/api/drizzle/0012_indexes.sql` — удаление избыточного `idx_budgets_month` и добавление 9 индексов (`budgets.category_id`, `transactions.user_id`, `game_matches`, `planned_purchases.category_id`, `monthly_challenges.category_id`, `recurring_payments`).
- `apps/api/drizzle/0013_quiz_custom_questions.sql` — таблица `quiz_custom_questions` и индекс `idx_quiz_custom_questions_created` для общего банка своих вопросов пары в «Викторине».
- `apps/api/drizzle/0014_games_indexes.sql` — удаление избыточного `idx_game_matches_players` и добавление частичного индекса `idx_game_matches_game_updated (game_id, updated_at) WHERE status != 'abandoned'`.

## Сервер и команды для владельца

- **VPS:** Ubuntu 26.04 LTS, Node `v22.24.0`, `pnpm 10.34.10`, Caddy `v2.11.9`, SSH-алиас `tanyavanya` (пользователь `deploy`, вход по ключу).
- **Постоянные директории на сервере (не затираются деплоем):**
  - `/opt/tanyavanya/data/budget.db` — основная БД (SQLite WAL).
  - `/opt/tanyavanya/backups/` — ежедневные бэкапы в `04:00` и перед деплоем (`sudo -n` через `deploy-tanyavanya`, 14 копий, `sqlite3 .backup` + `PRAGMA integrity_check` + `gzip -9`, права `budget:budget 640`).
  - `/opt/tanyavanya/.env` — переменные окружения (секреты не хранятся в Git).
  - `/opt/tanyavanya/releases/current` — симлинк на активный релиз.
- **Синхронизация конфигов (17.12.2026):** `/etc/caddy/Caddyfile`, `/opt/tanyavanya/backup.sh` и `/etc/sudoers.d/deploy-tanyavanya` соответствуют `infra/*`; в GitHub Actions Secrets задан `VPS_HOST_KEY` (подключение по `StrictHostKeyChecking yes` без fallback на `ssh-keyscan`).
- **Частые команды на VPS:**
  - Статус и логи сервиса: `sudo systemctl status tanyavanya` / `sudo journalctl -u tanyavanya -n 100 -f`
  - Ручной бэкап: `sudo -u budget /opt/tanyavanya/backup.sh && ls -lh /opt/tanyavanya/backups`
  - Создание пользователя (если нужно с нуля, максимум 2): `cd /opt/tanyavanya/releases/current && pnpm run user:create`
  - Первичная настройка чистого сервера описана в `infra/SERVER_SETUP.md`, восстановление из бэкапа — в `README.md`.

## Принятые решения заказчика (с причинами)

- **`1A` — Полная изоляция личных счетов:** личные счета и все операции по ним невидимы партнёру на уровне API и WS; переводы запрещены между личным и общим счётом, чтобы не возникало «пропадающих» денег в общем балансе.
- **`2A` — Цели как независимый трекер:** пополнение/снятие цели фиксирует историю с автором, но не трогает реальные балансы счетов — так проще вести накопления без привязки к конкретной карте.
- **`3A` — Модульная архитектура мини-игр (`GameModule`):** каталог и каждая игра подгружаются лениво и регистрируются через `apps/web/src/games/registry.ts`, чтобы новые игры не раздували основной бюджетный бандл.
- **`4` — Автодеплой через GitHub Actions (Вариант А) + работа строго в одной ветке без `main`:** вся работа ведётся только в рабочей ветке `arena/...`, **в `main` ничего не вливается и не выкатывается**. Пуш в `arena/**` запускает полный CI + Playwright E2E и при успехе автоматически обновляет `https://tanyavanya.ru`.
- **Без Docker на VPS:** один Node-процесс под `systemd` (`MemoryMax=600M`) + Caddy + SQLite WAL дают минимальное потребление RAM и предсказуемые бэкапы.

## Решено не делать (вне скоупа)

- Открытая регистрация и более 2 пользователей.
- Мультивалютность (только RUB в копейках).
- Банковский автоимпорт (СМС/OpenBanking).
- Экспорт операций в CSV (явно отклонено заказчиком).
- Офлайн-очередь записи операций (в офлайне работает shell + кэш, запись требует сети).

## Бэклог идей (ждёт решения заказчика)

- Новые мини-игры через модульный `GameModule` при желании (например, «Дурак» на графическом столе или «Шашки»).
