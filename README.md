# Общий бюджет, «Мы вдвоём» и мини-игры (PWA)

Приватное PWA-приложение для двоих пользователей на одном домене `https://tanyavanya.ru` (последний подтверждённый production-релиз — **`v1.30.0`**; подготовлен релиз-кандидат **`v1.31.0`**).

## Возможности

- **Общий бюджет и Финансы+:**
  - Общие и полностью изолированные личные счета (переводы, архив, поиск с поддержкой кириллицы `ru_lower`, быстрые шаблоны за 90 дней, переходы из «Аналитики» и «Бюджета» прямо в отфильтрованные «Операции»).
  - Месячные бюджеты по категориям с прогнозом темпа трат и безопасным дневным лимитом (`≈ X ₽/день`), **регулярные платежи и подписки** (блок «Скоро к оплате» на «Обзоре» и проведение в 1 тап), челленджи месяца и согласование запланированных покупок («Хочу купить»).
  - Независимый трекер целей накоплений с историей взносов/снятий, ориентиром `≈ Y ₽/мес`, быстрыми чипами сумм и встроенным мини-калькулятором.
  - Ленивая аналитика (Chart.js) + «Итоги месяца · Мини-Wrapped» (топ-3 категории, активность пары, челленджи, счёт игр).
- **«Мы вдвоём» (`/together`):**
  - Записка на холодильник, общий список покупок (с быстрыми чипами и авто-очисткой при записи в расходы), важные даты, вишлист с тайной бронью (Zero-Spoiler), идеи для свиданий (свайпы, рулетка, 47 готовых пресетов) и купоны желаний.
- **Мини-игры для двоих (`/games` и «Вместе → Игры»):**
  - Единое лобби с блоком **«Ждут твоего хода»** и **общим счётом пары** (`GET /api/games/overview`: всё время, месяц, серия побед, мини-счёты по играм).
  - Общие модули для всех 4 игр: единый звук (`tv-games-sound`), индикатор партнёра онлайн, ставки на желание с выдачей купона, быстрые реакции и модалки итогов с реваншем в 1 тап.
  - **Морской бой 2.0:** поле 10×10, классика и «Залп», умный бот с пошаговым повтором, сворачиваемый лог выстрелов.
  - **УНО:** полноэкранный графический стол (`/games/uno-deluxe`), 108 карт, веер со свайпом вверх, 3D-переворот, 4 темы стола, классика и «Цепочка +2/+4», комбо-сброс, предзарядка «УНО!», сортировка руки и история ходов. Лобби показывает серию PvP-побед, партии с ожидающим ходом и возможность поймать «УНО!»; стол собран из отдельных UI-зон и controller hooks.
  - **5 в ряд (Гомоку):** поля **11×11** и **15×15**, бот (3 сложности), реванш со сменой первого хода и пошаговый разбор партии (`moveHistory`).
  - **Викторина о нас:** режим **«Вопросы о себе»** и слепой **«Блиц на совпадение»** (`sync`), банк из **72 вопросов в 4 категориях** (включая «Кто из нас…» с автоподстановкой имён).
- **Безопасность, Realtime, уведомления и профиль:**
  - Вход по **Face ID / отпечатку (WebAuthn Passkeys)** без ввода пароля + экран блокировки **App Lock** с **4-значным код-паролем (PIN, Argon2id, 5 попыток → сброс сессии)**, per-device таймером и защитной шторкой при сворачивании.
  - Компактная вкладка **«Ещё» (`/more`)** с сеткой разделов 2×2 на мобильном, шторкой Push-уведомлений и отдельным подэкраном **«Профиль и безопасность» (`/more/profile`)**.
  - WebSocket `/api/ws` (мгновенная синхронизация экранов, live-статус «в сети», авто-реконнект после сна iOS).
  - Нативные Web Push уведомления (VAPID, 5 категорий настроек, подавление пушей при открытом экране + автоматические дневные напоминания о важных датах и регулярных платежах).
  - 4 темы оформления (`light`, `dark`, `system`, `amoled`) без FOUC, тактильный отклик (`haptics`), а также закрытие домена от поисковиков и сканеров (`robots.txt` + `X-Robots-Tag` + `404` в Caddy).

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
packages/shared/   — деньги в копейках (integer), MSK-даты, парсер UA, темы, чистые константы/движки игр (без Zod в web-бандле) и Zod-схемы
apps/api/          — Fastify REST API (`routes/`, `routes/together/`, `services/`, `lib/game-routes.ts`), Argon2id + cookie-сессия 30д, /api/ws, Web Push, Drizzle-миграции
apps/web/          — адаптивный PWA (MobileShell <768px + DesktopShell ≥768px), бюджет, «Мы вдвоём», аналитика и мини-игры (lazy)
e2e/               — Playwright E2E-тесты (`auth-and-layout`, `finance`, `together`, `games`); CI-набор — 33/33 сценария на iPhone 11 WebKit, Android A55 Chromium и Desktop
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

Push в рабочую ветку `arena/**` (или `main`) запускает `.github/workflows/deploy.yml`, если среди изменений есть хотя бы один файл не в Markdown; push, меняющий только Markdown-файлы, workflow пропускает:

1. `pnpm format:check && pnpm audit --prod && pnpm build && pnpm lint && pnpm typecheck && pnpm test` (включая `[csp-check] OK`).
2. `pnpm test:e2e` — прогон Playwright E2E; подтверждённый CI-набор — `33/33` сценария на трёх профилях: WebKit iPhone 11, Chromium Android A55 и Desktop.
3. Стейджинг релиза на сервер (секрет `VPS_HOST_KEY` опционален — без него используется fallback на `ssh-keyscan`), нативная сборка prod-зависимостей на VPS, переключение `current` и прогон SQLite-миграций (`/opt/tanyavanya/run-migrate.sh`), перезапуск `tanyavanya.service`, проверка `/api/health` с автооткатом при сбое.

### Создание пользователей (максимум 2)

Публичной регистрации нет. Пользователи создаются только через CLI на сервере:

```bash
sudo -u budget bash -c 'set -a; source /opt/tanyavanya/.env; set +a; /usr/local/bin/node /opt/tanyavanya/releases/current/apps/api/dist/cli/create-user.js'
```

### Резервные копии SQLite и восстановление

Ежедневно в `04:00` cron запускает `/opt/tanyavanya/backup.sh` (подгружает `DATABASE_PATH` из `/opt/tanyavanya/.env`, делает `sqlite3 .backup` с `PRAGMA integrity_check` — консистентно для WAL-режима, сжимает `gzip -9`, хранит 14 последних копий в `/opt/tanyavanya/backups`; при отсутствии файла БД завершается с ошибкой, если не передан `--allow-missing`). Обычный `deploy.sh` не перезаписывает `/opt/tanyavanya/backup.sh` — при обновлении скрипта в репозитории обновите его на сервере вручную.

Для восстановления из бэкапа:

```bash
sudo systemctl stop tanyavanya
sudo -u budget bash -c 'rm -f /opt/tanyavanya/data/budget.db-wal /opt/tanyavanya/data/budget.db-shm && gzip -dc /opt/tanyavanya/backups/budget-YYYYMMDD-HHMMSS.sqlite.gz > /opt/tanyavanya/data/budget.db'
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
2. Переиспользуйте общие компоненты из `apps/web/src/games/shared/` (`sound.ts` и `playTone`, `useGamePolling.ts`, `PartnerOnlineBadge`, `GameWagerPicker`, `GameReactionBar`, `GameSummaryModal`). Поддержите открытие конкретной партии по `?match=<id>` (с fallback-запросом одиночной партии).
3. Зарегистрируйте объект `GameModule` в `apps/web/src/games/registry.ts` — игра автоматически появится в едином лобби `GamesLobby` (`/games` и «Вместе → Игры») и загрузится отдельным чанком, не влияя на стартовый бандл бюджета.
4. На бэкенде переиспользуйте таблицу `game_matches` (`game_id`, `state_json`), общий слой `apps/api/src/lib/game-routes.ts` (`reaction`, `claim-wager` → `201`, `rematch` со сбросом `wager: null`, `403`/`409`, пуши `/games/<id>?match=<matchId>`), хелперы `apps/api/src/lib/game-wager.ts`, каналы `/api/ws` (`entities: ['games']`) и добавьте игру в агрегатор `apps/api/src/routes/games-attention.ts` (`/api/games/attention` и `/api/games/overview`).
