# AGENTS.md — правила для ИИ-агента («Таня и Ваня» — бюджет и мини-игры)

Этот файл — главная точка входа для любого нового агента, который подключается к репозиторию `Roses1s/budget`.

## 1. Порядок чтения в начале сессии

1. `AGENTS.md` (этот файл) — правила, стек, проверки и ловушки.
2. `docs/STATUS.md` — текущая версия, состояние сервера, принятые решения (`1A`, `2A`, `3A`, `4`) и бэклог.
3. `docs/HANDOVER.md` — незакрытая задача из прошлой сессии (если есть).
4. `README.md` — команды разработки, бэкапы, инструкция добавления новых мини-игр через `GameModule`.
5. Только нужные файлы кода по задаче — не тратьте контекст на чтение всего репозитория.

## 2. Проект в пяти строках

- **Что это:** приватное PWA-приложение на русском языке для **ровно 2 пользователей** (совместный семейный бюджет + модульные мини-игры) на едином домене `https://tanyavanya.ru` (single origin, без CORS).
- **Стек:** `pnpm` monorepo — `packages/shared` (TS, Zod, копейки, движок игр), `apps/api` (Node 22 LTS, Fastify 5, Drizzle ORM, `better-sqlite3` WAL, нативный `ws`, `@node-rs/argon2`), `apps/web` (React 19, Vite 6, Tailwind 3.4, Radix UI, TanStack Query, Zustand, `vite-plugin-pwa`, Chart.js lazy, Lucide), `e2e/` (Playwright).
- **Целевые устройства:** Samsung Galaxy A55 (Android 14/15, `360–412 px`, Chrome WebAPK / Samsung Internet), iPhone 11 (iOS 16.4+, `414×896`, Safari standalone PWA), Desktop (`≥1280×720`).
- **Инфраструктура:** VPS без Docker — **Caddy** (TLS + CSP + static SPA + reverse proxy `/api/*` и `/api/ws`), `systemd` (`tanyavanya.service`, `MemoryMax=600M`), атомарные релизы `/opt/tanyavanya/releases` через GitHub Actions.
- **Деплой (Вариант А):** пуш в `main` или любую ветку `arena/**` автоматически запускает CI (`format:check + audit --prod + build + lint + typecheck + Vitest + CSP check + Playwright E2E на 3 профилях`) и при 100% успехе выкатывает релиз на `https://tanyavanya.ru`.

## 3. Обязательные правила проекта

### Дизайн, UI и мобильный UX

- **Стиль:** спокойный минимализм (вдохновлён Zenmoney, без копирования чужих логотипов/текстов/ассетов), **строго без эмодзи** в интерфейсе — только иконки `lucide-react`.
- **Шрифты:** самохостинг Inter (`apps/web/public/fonts/*.woff2`, Cyrillic+Latin) — не подключать Google Fonts и внешние CDN.
- **Темы:** `light` / `dark` / `system` / `amoled` (в AMOLED фон строго `#000000`), переключение без FOUC через inline-скрипт в `apps/web/index.html`.
- **Две адаптивные оболочки:** `MobileShell` (`<768px` — нижняя навигация, крупная кнопка «+», bottom sheets, поддержка кнопки «Назад» на Android через `useHistoryDismiss`) и `DesktopShell` (`≥768px` — сайдбар, таблицы, модальные окна, хоткеи `N`, `/`, `Esc`).
- **Защита от багов iOS/Android:**
  - Никакого `100vh` — только `100dvh` / `min-h-dvh`.
  - Все `<input>`, `<select>`, `<textarea>` на мобильных — строго `font-size >= 16px` (иначе iOS Safari делает автозум при фокусе).
  - Учитывать `safe-area-inset-*` (`viewport-fit=cover`).
  - Проверять отсутствие горизонтального переполнения на `360`, `390`, `414 px`.
- **Вес бандла:** начальный JS должен оставаться **`<= 200 КБ gzip`**, а **`zod` не должен попадать в `apps/web/dist/assets/*.js`** (в `packages/shared` чистые константы/хелперы/движки отделены от Zod-схем, `sideEffects: false`). Тяжёлые модули (аналитика с Chart.js, каталог и каждая мини-игра) — только через `React.lazy`.

### Деньги, даты и доменные правила

- **Деньги:** строго **RUB в целых копейках (`integer`)** в БД, API и расчётах (`@budget/shared/money.ts`). Никакого `float` для сумм; в UI — формат `ru-RU`, `tabular-nums`, ввод с поддержкой запятой (`1234,50`).
- **Время:** `Europe/Moscow`, неделя начинается с понедельника.
- **Лимит пользователей:** жёстко **максимум 2 аккаунта** (`apps/api/src/services/users.ts`, CLI `pnpm run user:create`). Открытой регистрации нет и быть не должно.
- **Личные счета (`1A`):** личный счёт (`isPersonal: true`) и операции по нему полностью скрыты от партнёра во всех эндпоинтах (счета, операции, обзор, бюджеты, аналитика, WebSocket). Переводы разрешены только `общий ↔ общий` или `личный ↔ личный` одного владельца.
- **Цели (`2A`):** независимый трекер накоплений — взносы в цели не изменяют балансы счетов.
- **Мини-игры (`3A`):** любая новая игра подключается как `GameModule` в `apps/web/src/games/registry.ts` (lazy-компонент) и должна быть server-authoritative. В играх со скрытой информацией («Морской бой») непотопленные позиции соперника **никогда** не попадают в REST-ответы и WS-фреймы — это защищено автотестом.
- **Realtime (`/api/ws`):** все мутации должны учитывать живую синхронизацию с партнёром и переподключение после сна iOS (`visibilitychange`/`pageshow` + heartbeat + `invalidateQueries`).

### Работа с Git и ветками (строгое правило заказчика)

- **Ветка `main` не трогается:** запрещены любые действия с `main` (merge, push, PR).
- **Работа ведётся только в текущей рабочей ветке** (`arena/...`): все коммиты и `git push origin <текущая-ветка>` идут только в неё; деплой на `https://tanyavanya.ru` запускается автоматически по пушу в `arena/**` (переключать сервер вручную не нужно).
- **Запрещено:** создавать новые ветки, переименовывать текущую, делать `push --force`, `rebase`, `reset --hard` по опубликованной истории, править старые ветки `arena/*`, коммитить секреты/`.env`.
- **Смена рабочей ветки в новом чате:** если новая сессия подтянула код из предыдущей ветки `arena/*` (`git merge --ff-only`), в конце задачи обновите имя актуальной рабочей ветки в `docs/STATUS.md` и строке «Ветка с кодом» в `docs/MASTER_PROMPT.md` и сообщите заказчику новое имя ветки.

### Коммуникация и формат отчёта заказчику

- Работайте поэтапно, отвечайте кратко и по делу на русском языке: **что сделано → как проверить → что дальше**.
- После **любого UI-изменения** давайте заказчику **два отдельных чек-листа проверки**:
  1. **Samsung Galaxy A55** (Android / Chrome WebAPK или Samsung Internet);
  2. **iPhone 11** (iOS Safari Standalone PWA).
- Не просите у заказчика пароли/токены в чате и не коммитьте секреты или `.env` в Git.

## 4. Главные ловушки репозитория (прочитайте до правок!)

1. **CSP SHA-256 хеш inline-скрипта темы:**
   - В `apps/web/index.html` есть inline-скрипт ранней инициализации темы. Его точный SHA-256 хеш прописан в `infra/Caddyfile`.
   - Скрипт `scripts/check-csp-hash.mjs` запускается автоматически внутри `pnpm build` и уронит сборку, если скрипт изменён без обновления хеша в `infra/Caddyfile`.
   - Если правили `infra/Caddyfile`, помните: на VPS Caddy нужно обновить/перезагрузить (обычный `infra/deploy.sh` обновляет только релиз API + статики SPA, не перезаписывая системный `/etc/caddy/Caddyfile`).
2. **`@node-rs/argon2` и ESM (`const enum`):**
   - Не импортируйте `Algorithm.Argon2id` (TS `const enum` ломается в runtime ESM) — используйте числовой литерал `algorithm: 2` (см. `apps/api/src/lib/crypto.ts`).
3. **Поиск по кириллице в SQLite:**
   - Встроенный `LOWER()` в SQLite не приводит кириллицу к нижнему регистру. В `apps/api/src/db/index.ts` зарегистрирована функция `ru_lower` — используйте её для регистронезависимого поиска.
4. **Миграции БД (Drizzle SQLite):**
   - Новые миграции кладутся в `apps/api/drizzle/` + обновляется `apps/api/drizzle/meta/_journal.json`.
   - На VPS миграции применяются автоматически при деплое через `/opt/tanyavanya/run-migrate.sh` — **строго после** переключения симлинка `current` (скрипт запускает `/opt/tanyavanya/api/dist/db/migrate.js` через `current`) и до перезапуска `tanyavanya.service`.
5. **Новый workspace-пакет и `infra/deploy.sh`:**
   - При деплое `infra/deploy.sh` собирает временный staging-workspace и запускает `pnpm --filter @budget/api... install --prod --frozen-lockfile`.
   - Если добавляете новый пакет в `pnpm-workspace.yaml`, обязательно добавьте копирование его `package.json` в `infra/deploy.sh`, иначе `--frozen-lockfile` упадёт на сервере.
6. **Playwright E2E в песочнице vs CI:**
   - В песочнице Arena нет браузеров Playwright и нет доступа к `playwright.azureedge.net` — E2E-тесты гоняются в GitHub Actions CI (`ubuntu-latest`) до деплоя на VPS.
   - В тестах Playwright **не используйте `waitForLoadState('networkidle')`** (живой `/api/ws` и фоновые запросы могут повесить его до таймаута) — ждите видимость конкретных элементов (`expect(page.locator('main')).toBeVisible()`).
   - `gh run view --log-failed` в песочнице не работает (хост логов вне allowlist), зато **`gh api repos/Roses1s/budget/check-runs/<JOB_ID>/annotations`** работает через `api.github.com` и показывает точные ошибки Playwright благодаря `github`-репортеру в `e2e/playwright.config.ts`.
   - `gh workflow run` может вернуть `403` с токеном песочницы — CI запускается обычным `git push origin <текущая-ветка>`.
7. **Изменения только в `*.md` не запускают CI:**
   - В `.github/workflows/deploy.yml` стоит `paths-ignore: ['**.md']`, чтобы правки документации не гоняли лишний деплой.
8. **Ветка сессии:**
   - Работайте строго на текущей ветке сессии (`git push origin <текущая-ветка>`). Не переключайтесь на другие ветки и не переименовывайте текущую.

## 5. Проверки перед словом «готово»

Перед коммитом и отчётом заказчику выполните:

```bash
pnpm format
pnpm build          # включает проверку CSP-хеша и сборку shared/api/web
pnpm lint
pnpm typecheck
pnpm test           # Vitest: shared + web + api
pnpm format:check
```

После `git push` дождитесь завершения GitHub Actions (`gh run list --limit 2` и `gh api repos/Roses1s/budget/actions/runs/<RUN_ID>/jobs`) и убедитесь, что прошли:

- сборка, линт, typecheck, Vitest, CSP check;
- Playwright E2E (`iphone-11`, `android-a55`, `desktop`);
- деплой на VPS (`https://tanyavanya.ru`).

## 6. Если задача не закрыта до конца или сессия завершается

Перед окончанием работы обязательно обновите:

- `docs/STATUS.md` — актуальная рабочая ветка, версия, миграции, принятые решения или бэклог;
- `docs/MASTER_PROMPT.md` — строку «Ветка с кодом», если рабочая ветка сменилась;
- `docs/CHANGELOG.md` — при любом значимом изменении функциональности;
- `docs/HANDOVER.md` — запишите, на чём остановились, какие файлы затронуты и что делать следующим шагом (если всё закрыто — оставьте «Открытых незавершённых задач нет»).
