# Таня и Ваня — Общий бюджет и мини-игры (PWA)

Приватное PWA-приложение для двоих пользователей на одном домене `https://tanyavanya.ru`.

## Архитектура

- **Single origin:** `https://tanyavanya.ru` (`www` → `301` редирект), без CORS.
- **Reverse proxy & Static SPA:** **Caddy** раздаёт `apps/web/dist` (с `Cache-Control: immutable` для `/assets/*` и `no-cache` для `/index.html`, `/sw.js`, `/manifest.webmanifest`), строгим CSP (inline-скрипт темы защищён SHA-256 хешем) и проксирует `/api/*` и `/api/ws` на `127.0.0.1:3000`.
- **Backend:** **Node 22 LTS + Fastify 5 + TypeScript + Zod + Drizzle ORM + SQLite (`better-sqlite3`, режим WAL) + нативный `ws`**.
- **Frontend:** **React 19 + TypeScript + Vite 6 + Tailwind CSS + Radix UI + TanStack Query + Zustand + `vite-plugin-pwa` + Chart.js (lazy) + Lucide**.
- **Деплой:** без Docker — `systemd` (`tanyavanya.service`, `MemoryMax=600M`) + атомарные релизы в `/opt/tanyavanya/releases` через GitHub Actions (`.github/workflows/deploy.yml` → `infra/deploy.sh`).

## Структура монорепозитория

```text
AGENTS.md          — обязательная инструкция и ловушки проекта для ИИ-агентов
docs/              — STATUS.md, HANDOVER.md, MASTER_PROMPT.md, CHANGELOG.md
packages/shared/   — деньги в копейках (integer), темы, Zod-схемы, движок и бот «Морского боя»
apps/api/          — Fastify REST API, аутентификация (Argon2id + cookie-сессия 30д), /api/ws, Drizzle-миграции
apps/web/          — адаптивный PWA (MobileShell <768px + DesktopShell ≥768px), бюджет, аналитика (lazy), мини-игры (lazy)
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
pnpm test                 # Vitest (shared + web + api)
pnpm test:e2e             # Playwright E2E (после pnpm build и playwright install)
pnpm run user:create      # CLI создания пользователя (жёсткий лимит: не более 2 пользователей)
```

## Эксплуатация на VPS (`193.232.90.237`)

### Обновление (CI/CD)

Каждый `push` в ветку `main` или `arena/b3cf3be5-budget` запускает `.github/workflows/deploy.yml`:

1. `pnpm build && pnpm lint && pnpm typecheck && pnpm test` (включая `[csp-check] OK`).
2. `pnpm test:e2e` — прогон Playwright в 3 профилях (WebKit iPhone 11 `414×896`, Chromium Android `412×915` + проверка `360px`/`390px`, Desktop `1280×720`).
3. Стейджинг релиза на сервер, нативная сборка prod-зависимостей на VPS, прогон SQLite-миграций (`/opt/tanyavanya/run-migrate.sh`), перезапуск `tanyavanya.service`, проверка `/api/health` с автооткатом при сбое.

### Создание пользователей (максимум 2)

Публичной регистрации нет. Пользователи создаются только через CLI на сервере:

```bash
sudo -u budget bash -c 'set -a; source /opt/tanyavanya/.env; set +a; /usr/local/bin/node /opt/tanyavanya/api/dist/cli/create-user.js'
```

### Резервные копии SQLite и восстановление

Ежедневно в `04:00` cron запускает `/opt/tanyavanya/backup.sh` (`sqlite3 .backup` — консистентно для WAL-режима, сжатие `gzip -9`, хранение 14 последних копий в `/opt/tanyavanya/backups`).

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
2. Зарегистрируйте объект `GameModule` в `apps/web/src/games/registry.ts` — новая игра автоматически появится в каталоге `/games` и загрузится отдельным чанком, не влияя на стартовый бандл бюджета.
3. На бэкенде можно переиспользовать таблицу `game_matches` (с фильтром по `game_id`) и общий `/api/ws` канал (`entities: ['games']`).
