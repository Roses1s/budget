# Таня и Ваня — Общий бюджет, «Мы вдвоём» и мини-игры (PWA)

Приватное PWA-приложение для двоих пользователей на одном домене `https://tanyavanya.ru` (текущий релиз — **`v1.21.0`**).

## Возможности

- **Общий бюджет и Финансы+:**
  - Общие и полностью изолированные личные счета (переводы, архив, поиск с поддержкой кириллицы `ru_lower`, переходы из «Аналитики» и «Бюджета» прямо в отфильтрованные «Операции»).
  - Месячные бюджеты по категориям с расчётом дневного темпа (`≈ X ₽/день`), челленджи месяца и согласование запланированных покупок («Хочу купить»).
  - Независимый трекер целей накоплений с историей взносов/снятий, ориентиром `≈ Y ₽/мес`, быстрыми чипами сумм и встроенным мини-калькулятором.
  - Ленивая аналитика (Chart.js) + «Итоги месяца · Мини-Wrapped» (топ-3 категории, активность пары, челленджи, счёт игр).
- **«Мы вдвоём» (`/together`):**
  - Записка на холодильник, общий список покупок, важные даты, вишлист с тайной бронью (Zero-Spoiler), идеи для свиданий (свайпы, рулетка, 47 готовых пресетов) и купоны желаний.
- **Мини-игры для двоих (`/games` и «Вместе → Игры»):**
  - Единое лобби с блоком **«Ждут твоего хода»** и **общим счётом пары** (`GET /api/games/overview`: всё время, месяц, серия побед, мини-счёты по играм).
  - Общие модули для всех 5 игр: единый звук (`tv-games-sound`), индикатор партнёра онлайн, ставки на желание с выдачей купона, быстрые реакции и модалки итогов с реваншем в 1 тап.
  - **Морской бой 2.0:** поле 10×10, классика и «Залп», умный бот с пошаговым повтором, сворачиваемый лог выстрелов.
  - **УНО 2.0:** 108 карт, классика и «Цепочка +2/+4», комбо-сброс, честный «УНО!», сортировка руки по цвету/номиналу, история ходов.
  - **5 букв (Wordle):** PvP-загадывание, случайное слово и **«Слово дня · Дуэль»** (без спойлеров до завершения своей попытки), серия дней, гистограмма попыток 1..6, подсказка (1 буква), анимации `flip`/`shake`.
  - **5 в ряд (Гомоку):** поля **11×11** и **15×15**, бот (3 сложности), реванш со сменой первого хода и пошаговый разбор партии (`moveHistory`).
  - **Викторина о нас:** режим **«Вопросы о себе»** и слепой **«Блиц на совпадение»** (`sync`), банк из **72 вопросов в 4 категориях** (включая «Кто из нас…» с автоподстановкой имён).
- **Безопасность, Realtime и уведомления:**
  - Вход по **Face ID / отпечатку (WebAuthn Passkeys)** без ввода пароля + экран блокировки **App Lock** с **4-значным код-паролем (PIN, Argon2id, 5 попыток → сброс сессии)**, per-device таймером и защитной шторкой при сворачивании.
  - WebSocket `/api/ws` (мгновенная синхронизация экранов, live-статус «в сети», авто-реконнект после сна iOS).
  - Нативные Web Push уведомления (VAPID, 5 категорий настроек, подавление пушей, если экран уже открыт).
  - 4 темы оформления (`light`, `dark`, `system`, `amoled`) без FOUC и тактильный отклик (`haptics`).

## Архитектура

- **Single origin:** `https://tanyavanya.ru` (`www` → `301` редирект), без CORS.
- **Reverse proxy & Static SPA:** **Caddy** раздаёт `apps/web/dist` (с `Cache-Control: immutable` для `/assets/*` и `no-cache` для `/index.html`, `/sw.js`, `/manifest.webmanifest`), строгим CSP (inline-скрипт темы защищён SHA-256 хешем) и проксирует `/api/*` и `/api/ws` на `127.0.0.1:3000`.
- **Backend:** **Node 22 LTS + Fastify 5 + TypeScript + Zod + Drizzle ORM + SQLite (`better-sqlite3`, режим WAL) + нативный `ws` + `web-push`**.
- **Frontend:** **React 19 + TypeScript + Vite 6 + Tailwind CSS + Radix UI + TanStack Query + Zustand + `vite-plugin-pwa` + Chart.js (lazy) + Lucide**.
- **Деплой:** без Docker — `systemd` (`tanyavanya.service`, `MemoryMax=600M`) + атомарные релизы в `/opt/tanyavanya/releases` через GitHub Actions (`.github/workflows/deploy.yml` → `infra/deploy.sh`).

## Структура монорепозитория

```text
AGENTS.md          — обязательная инструкция и ловушки проекта для ИИ-агентов
docs/              — STATUS.md, HANDOVER.md, MASTER_PROMPT.md, CHANGELOG.md
packages/shared/   — деньги в копейках (integer), темы, Zod-схемы бюджета/«Мы вдвоём»/Push и движки всех 5 мини-игр
apps/api/          — Fastify REST API, аутентификация (Argon2id + cookie-сессия 30д), /api/ws, Web Push, Drizzle-миграции
apps/web/          — адаптивный PWA (MobileShell <768px + DesktopShell ≥768px), бюджет, «Мы вдвоём», аналитика и мини-игры (lazy)
e2e/               — Playwright E2E-тесты (iPhone 11 WebKit, Android Galaxy A55 Chromium, Desktop)
infra/             — Caddyfile, systemd unit, setup.sh, deploy.sh, backup.sh, SERVER_SETUP.md
scripts/           — генерация PWA-иконок и проверка CSP SHA-256 хеша
```

## Основные команды

```bash
pnpm install              # установка зависимостей
pnpm dev                  # запуск API (:3000) и Web (:5173) локально
pnpm build                # сборка shared + api + web + проверка CSP-хеша
pnpm lint                 # ESLint
pnpm typecheck            # TypeScript по всем пакетам
pnpm format               # автоформатирование Prettier
pnpm format:check         # проверка форматирования Prettier
pnpm test                 # Vitest (shared + web + api)
pnpm test:e2e             # Playwright E2E (после pnpm build и playwright install)
pnpm run user:create      # CLI создания пользователя (жёсткий лимит: не более 2 пользователей)
```

## Эксплуатация на VPS (`193.232.90.237`)

### Обновление (CI/CD)

Каждый `push` в рабочую ветку `arena/**` (или `main`) запускает `.github/workflows/deploy.yml`:

1. `pnpm build && pnpm lint && pnpm typecheck && pnpm test` (включая `[csp-check] OK`).
2. `pnpm test:e2e` — прогон Playwright в 3 профилях (WebKit iPhone 11 `414×896`, Chromium Android `412×915` + проверка `360px`/`390px`, Desktop `1280×720`).
3. Стейджинг релиза на сервер, нативная сборка prod-зависимостей на VPS, прогон SQLite-миграций (`/opt/tanyavanya/run-migrate.sh`), перезапуск `tanyavanya.service`, проверка `/api/health` с автооткатом при сбое.

### Создание пользователей (максимум 2)

Публичной регистрации нет. Пользователи создаются только через CLI на сервере:

```bash
sudo -u budget bash -c 'set -a; source /opt/tanyavanya/.env; set +a; /usr/local/bin/node /opt/tanyavanya/releases/current/apps/api/dist/cli/create-user.js'
```

### Резервные копии SQLite и восстановление

Ежедневно в `04:00` cron запускает `/opt/tanyavanya/backup.sh` (`sqlite3 .backup` — консистентно для WAL-режима, сжатие `gzip -9`, хранение 14 последних копий в `/opt/tanyavanya/backups`).

Для восстановления из бэкапа:

```bash
sudo systemctl stop tanyavanya
sudo -u budget bash -c 'rm -f /opt/tanyavanya/data/budget.sqlite-wal /opt/tanyavanya/data/budget.sqlite-shm && gzip -dc /opt/tanyavanya/backups/budget-YYYYMMDD-HHMMSS.sqlite.gz > /opt/tanyavanya/data/budget.sqlite'
sudo systemctl start tanyavanya
```

### Проверка состояния сервиса

```bash
sudo systemctl status tanyavanya
sudo journalctl -u tanyavanya -n 50 --no-pager
curl -s https://tanyavanya.ru/api/health
```

## Добавление новых мини-игр

Раздел игр модульный (`apps/web/src/games/`):

1. Создайте папку `apps/web/src/games/<game-id>/` с ленивым компонентом игры.
2. Переиспользуйте общие компоненты из `apps/web/src/games/shared/` (`sound.ts`, `PartnerOnlineBadge`, `GameWagerPicker`, `GameReactionBar`, `GameSummaryModal`).
3. Зарегистрируйте объект `GameModule` в `apps/web/src/games/registry.ts` — игра автоматически появится в едином лобби `GamesLobby` (`/games` и «Вместе → Игры») и загрузится отдельным чанком, не влияя на стартовый бандл бюджета.
4. На бэкенде переиспользуйте таблицу `game_matches` (`game_id`, `state_json`), хелперы `apps/api/src/lib/game-wager.ts`, каналы `/api/ws` (`entities: ['games']`) и добавьте игру в агрегатор `apps/api/src/routes/games-attention.ts` (`/api/games/attention` и `/api/games/overview`).
