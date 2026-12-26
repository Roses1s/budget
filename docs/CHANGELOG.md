# История версий

## `v1.31.0` (production; commit `42f853f`, workflow `51971479248` — success) — Финализация R7 и очистка lifecycle UNO (без миграции БД)

- **Disposition ревью:** R7 завершён по `25` из `28` пунктов с evidence; `G-047`, `G-056` и `G-064` оставлены в документированном ограниченном объёме. `G-099` закрыт после проверки исходного scope и декомпозиции; сводная сверка и обоснования — `docs/reviews/games-review-v1.27.0.md` §12.17.
- **UNO match lifecycle:** общий `resetUnoMatchUiState` теперь сбрасывает transient UI при открытии, закрытии и смене матча; `showSummary` остаётся во владении table-lifecycle hook. `useUnoHandInteractions` очищает устаревшие ID выбранных карт и снимает недоступный pre-armed UNO. Добавлены unit/regression tests; controller уменьшен до `698` строк без искусственного лимита на размер.
- **Версия/данные:** `apps/api/package.json` задаёт `1.31.0`; `API_VERSION` берётся из package manifest. SQL-миграций нет; migration legacy `budget:uno-deluxe:*` → `tv-uno-*` с сохранением настроек подтверждена предыдущими R7 тестами.
- **Проверки:** локально Vitest `248/248` (`shared 51`, `API 112`, `web 85`), все пять workspace TypeScript checks, ESLint, Prettier, web production build, bundle check (`51` JS assets без Zod runtime markers), CSP hash и E2E static-path test (`1/1`) прошли. Workflow `51971479248` для `42f853f` завершился `success`: quality/build/test, Playwright E2E на трёх профилях и deploy step прошли. Локально browser E2E не запускался из-за отсутствия браузерных бинарников.
- **Production / приёмка:** deploy script проверяет локальный health и публичный `https://tanyavanya.ru/api/health`; deploy step workflow прошёл. Отдельный запрос из sandbox и чтение JSON-ответа не выполнялись. Пользователь после deploy `v1.31.0` сообщил, что приложение работает на Samsung Galaxy A55 и iPhone 11; ручная приёмка отмечена как пройденная.

## `v1.30.0` (предыдущий production-релиз) — Мини-игры, батч `R5`: UNO, боты и устойчивость движков (без миграции БД)

- **Движки и контракты (`G-016`–`G-020`):** исправлен расчёт цветового бонуса hard-бота УНО после сброса комбо; генератор флота Battleship переиспользует forbidden-cell set на префикс флота; общие схемы ставок/DTO реакций сведены к одному контракту; бот Gomoku получил внедряемый RNG и корректный `null` на полной доске; API УНО принимает только `cardIds` без legacy `cardId`.
- **Replay и игровые гонки УНО (`G-086`–`G-091`, `G-093`):** API отдаёт безопасный pre-bot snapshot и счётчик колоды на каждом bot step; UI воспроизводит переходы без спойлеров, синхронизирует задержку полётов на скорости `2×`, позволяет пропустить реплей и пропускает его в скрытой вкладке. PvP-события проигрываются по всем новым event-ам, async-действия защищены от смены матча, таймерный реестр очищает актуальные ресурсы, drag использует pointer ID и отдельный слой, flight cleanup больше не вызывает ложный landing.
- **A11y, ошибки, компактная вёрстка и эффекты (`G-095`–`G-098`):** ошибки claim-wager/rematch видны; Radix Dialog добавляет focus management и scroll lock, стол блокирует фон и ловит Tab; reduced-motion отключает декоративные импульсы; поповеры не меняют layout, рука не клиппит выбранные карты, подписи нейтральны; Canvas memoized, ограничен по частицам/кольцам и очищается в скрытой вкладке, двойные конфетти и лишние GPU-слои удалены.
- **Тесты и проверка:** добавлено `+3` регрессионных теста; итого **209/209 Vitest** (`@budget/shared` 48, `@budget/web` 57, `@budget/api` 104). `typecheck`, `format:check`, `lint`, `build` проходят; миграций БД нет. Пользователь подтвердил успешную ручную проверку Safari iOS/Android, `prefers-reduced-motion`, скорости `2×` и `max-height: 700px`. Playwright E2E для `R5` заблокированы отсутствующими WebKit/Chromium-бинарниками; последний успешный прогон — `12/12` на `v1.27.0`.
- **R7, промежуточный деплой в рамках `v1.30.0` (`G-078`, `G-085`; commit `9790ea9`):** Gomoku/Quiz выделены в представления и хуки, унифицированы серверные правила реванша; `BattleshipGame.tsx` сокращён с `1 650` до `403` строк, выделены lobby/active views и хуки marks/replay. `BattleshipSummaryModal` оставлена специализированной; сверка переноса на общий компонент записана в §12.15. Новых миграций в этом срезе нет, номер версии не менялся, поскольку R7 продолжается. Локально прошли `234/234` Vitest (`shared 51`, `web 71`, `API 112`) и workspace checks; workflow `51725786470` прошёл все проверки, Playwright `33/33` на трёх профилях и deploy. Ручные проверки Samsung Galaxy A55 и iPhone 11 оставлены отдельными чек-листами; устройства физически не проверялись.
- **R7, промежуточный деплой UNO (`G-099`; commit `0f6b139`, workflow `51731270107`; версия остаётся `v1.30.0`, без миграции БД):** `UnoDeluxeGame.tsx` уменьшен с `3 260` до `29` строк; стол собран из header/зон/модалок, а replay, card play, игровые действия и эффекты выделены в controller/hooks. Лобби выводит `currentWinStreak`, `pendingTurnsCount` и подсказку о возможности поймать «УНО!». Добавлен регрессионный тест. Vitest: shared `51/51`, web `75/75`, API `112/112`; workspace typecheck, build, lint, format, bundle и CSP прошли. CI workflow завершился `success`, Playwright — `33/33` на iPhone 11/Android A55/Desktop, deploy step — success. Build выдал два неблокирующих Rollup предупреждения на pure-аннотации в Zod. Ручная физическая проверка устройств после этого деплоя отдельно не выполнялась; независимую production health-проверку из sandbox не проводил. `G-099` и статусы реестра не объявлялись завершёнными/не менялись.
- **R7, UNO follow-up (`G-099`; commit `a5c03dc`, workflow `51734294883`; версия остаётся `v1.30.0`, без миграции БД):** `useUnoDeluxeTableLifecycle.ts` и `useUnoHandInteractions.ts` выделены в hooks, controller сокращён с `1 095` до `835` строк; UI-индикаторы lobby из `0f6b139` сохранены. Добавлен hook regression для сортировки руки, цветовых счётчиков и доступных карт комбо. Локально web Vitest — `76/76`, обе web TS-конфигурации, full ESLint без предупреждений, Prettier, web build, bundle (`51` JS-ассет без Zod-маркеров) и CSP checks прошли. Workflow `51734294883` завершился `success`: quality/build/test, E2E `33/33` и deploy step прошли. Пользователь после деплоя вручную проверил приложение на Samsung Galaxy A55 и iPhone 11 — всё работает. Build содержит два неблокирующих Rollup warning на pure-аннотации в Zod. `G-099` и статусы реестра не менялись.

## `v1.29.1` — Мини-игры, батч `R4`: фронтенд, устойчивость, звук и Морской бой (без миграции БД)

- **Типизация, навигация и оверлеи (`G-006`, `G-061`, `G-066`, `G-082`):** `GameModule.id` теперь строго `GameSlug` без web-кастов; глобальные `/` и `n` не перехватываются на `/games/*`; итоговые модалки переведены на Radix Dialog/focus trap; переходы из верхнего оверлея в игру, историю или купоны сначала корректно закрывают его.
- **Ошибки и async-действия (`G-014`, `G-067`, `G-073`, `G-074`, `G-075`, `G-079`, `G-080`):** реакции/фразы не очищаются до успешной отправки, ошибки не проглатываются; добавлены видимые retry/error-состояния лобби и прямых ссылок на матчи; ID матчей кодируются в URL; Викторина поддерживает 2–4 варианта без фиктивных ответов, подтверждает замену изменённого черновика и удаление вопроса, отображает шаблоны с именами игроков и ошибки банка.
- **Уведомления, аудио и хранилище (`G-062`, `G-068`, `G-083`):** live-тосты ходов только для PvP, таймер хода приостанавливается пока поверх него показан купон; при offline WS включается редкий polling attention, а close code `4408` прекращает reconnect ping-pong. Общий WebAudio проверяет `AudioContext.state`, безопасно ограничивает параметры и очищает старые ключи звука; добавлена очистка устаревших `tv-bs-marks-*`.
- **Морской бой (`G-079`, `G-081`, `G-082`):** отключена лишняя инвалидация списка матчей на каждом ходе и polling списка во время активной партии; клики по уже выстреленным клеткам блокируются (кроме пропуска реплея бота); расстановка сохраняется только после ответа сервера, управление недоступно во время отправки флота, таймеры реплея защищены от смены матча/unmount; улучшены журнал выстрелов и тексты сдачи.
- **Тесты:** добавлено `+4` регрессионных теста; итого **206/206 Vitest** (`@budget/shared` 46, `@budget/web` 56, `@budget/api` 104). Полные `format:check`, `build`, `lint`, `typecheck`, `test` проходят; в web-бандле `0` утечек `zod`.

## `v1.29.0` — Мини-игры, батч `R3`: статистика, `sync`-режим, БД и производительность API (миграция `0014`)

- **БД, производительность и `nudge` (`G-001`, `G-002`, `G-029`, `G-030`, `G-031`, `G-051`):**
  - **Миграция `apps/api/drizzle/0014_games_indexes.sql` (`G-002`):** по результатам `EXPLAIN QUERY PLAN` (на заполненной таблице с `ANALYZE`) удалён `idx_game_matches_players` (`bot cleanup` перешёл на `idx_game_matches_game_status`), добавлен частичный индекс `idx_game_matches_game_updated (game_id, updated_at) WHERE status != 'abandoned'` (убирает `TEMP B-TREE` в `GET /matches` всех 4 игр); `idx_game_matches_status_updated` сохранён, т.к. используется в `GET /api/games/attention` для незабранных призов. Обновлены `schema.ts`, `_journal.json` и `security.test.ts`.
  - **Исключение `abandoned` и меньше парсинга (`apps/api/src/lib/game-routes.ts`, `routes/{battleship,uno,gomoku,quiz}.ts`, `G-001`, `G-051`):** `loadUserGameMatches` фильтрует `ne(status, 'abandoned')` и переиспользован в `battleship.ts` и `uno.ts`. В `gomoku.ts` статистика считается по колонкам без `JSON.parse` старых партий (DTO только для последних 12). В `quiz.ts` `usedPrompts` собирает до 30 не-отменённых партий (`nonAbandonedSeen`), а `stateJson` парсится ровно 1 раз на строку (контракт `MatchDto[]` сохранён).
  - **Облегчённый `GET /api/games/overview` (`apps/api/src/routes/games-attention.ts`, `G-031`):** `state_json` вычитывается только для `quiz` через `CASE WHEN game_id = 'quiz' THEN state_json ELSE NULL END`.
  - **Кэш `Intl.DateTimeFormat` (`packages/shared/src/date.ts`, `G-030`):** 3 форматтера (`currentMoscowMonth`/`Date`/`Hour`) кэшируются лениво без top-level side effects.
  - **Честный `POST /nudge` (`apps/api/src/push/service.ts`, `routes/games-attention.ts`, `packages/shared/src/games/overview.ts`, `GamesLobby.tsx`, `G-029`):** добавлен `PushService.getUserDeliveryBlockReason`; при `partner_muted` или `no_subscription` возвращается `{ ok: true, sent: false, reason }` без сжигания 3-часового cooldown (добавлены пояснения в `GamesLobby`).
- **Статистика, `sync`-режим и аналитика (`G-028`, `G-034`, `G-038`, `G-039`, `G-052`, `G-059`):**
  - **Общие хелперы и `id` tie-breaker (`apps/api/src/services/games/lobby-stats.ts`, `G-028`, `G-034`):** вынесены `compareMatchesByFinishedAsc`/`Desc`, `resolvePvpOutcome`, `applyOutcomeToCounters`, `resolveCompetitiveLeader`, `computeCurrentPvpStreak`; в `GameMonthlyCupDto` `leader` допускает `null` для чисто `sync`-месяцев; `currentMoscowDate(...).slice(0, 7)` заменён на `currentMoscowMonth`.
  - **УНО и Морской бой (`services/games/{uno,battleship}.ts`, `packages/shared/src/games/uno.ts`, `G-038`, `G-039`):** `currentWinStreak` в УНО строго PvP-only; в `UnoMatchSummaryDto` добавлен `canCatchOpponentUno` и учтён в `pendingTurnsCount`. В Морском бое `bestAccuracyPercent` и `fastestWinMoves` ограничены PvP с `hits >= 20` (в унисон с `sniper`), а `pvpCurrentStreak` возвращается только при `count >= 2`.
  - **Гомоку и Викторина (`packages/shared/src/games/{gomoku,quiz}.ts`, `routes/{gomoku,quiz}.ts`, `G-052`):** `QuizListResponse.stats.completed`/`avgPercent` переведены на `classic`, добавлены `syncCompleted`/`syncAvgPercent`; `GomokuListResponse.stats` дополнен раздельными `pvpPlayed`/`pvpLosses`/`pvpDraws`/`pvpCurrentStreak` и `botWins`/`botLosses`/`botDraws`.
  - **`wrapped.games` (`packages/shared/src/schemas/analytics.ts`, `routes/analytics.ts`, `AnalyticsPage.tsx`, `G-059`):** строго PvP текущего пользователя (бот-матчи партнёра не утекают, `botWins: 0`), `COALESCE(finished_at, updated_at)`, фильтр `GAME_SLUGS`, tie-breaker `winsByUser` по `userId`, добавлены `draws` и `syncFinished` (чисто `sync`-месяцы больше не выводят `0 · 0`).
- **UI лобби, статистики, Гомоку и Викторины (`G-065`, `G-069`, `G-076`):**
  - **`sync`-only состояния (`GamesLobby.tsx`, `GamesStatsOverlay.tsx`, `G-065`):** вместо `0:0`, «Нет партий `0:0`» и «Ничья `0:0`» показывается количество блицев.
  - **Надёжность и пагинация (`GamesStatsOverlay.tsx`, `GamesLobby.tsx`, `packages/shared/src/games/overview.ts`, `G-069`):** `formatUnlockDate` использует `currentMoscowDate`; при ошибке вкладки не скрываются и добавлена кнопка «Повторить»; при смене фильтра (`isFetching && isPlaceholderData`) список приглушается (`opacity-60`); добавлена кнопка «Показать ещё» по `20` (до `200`) через `limit` в `gamesHistoryQuerySchema`; в `GamesLobby` интервал `60_000` мс работает только при непустых списках и видимой вкладке.
  - **Гомоку и Викторина (`GomokuGame.tsx`, `QuizGame.tsx`, `GameSummaryModal.tsx`, `G-076`):** раздельные счётчики в шапках; звук финала через `lastPlayedFinishIdRef` играет 1 раз (включая завершение соперником), для `sync` с `0%` звучит `'draw'`; в Гомоку сбрасывается `prevSelectedIdRef` после `CleanupBotMatchesButton` и очищаются `errorText`/`pendingCell` при клике по `recentMatches`; в Викторине уточнены кнопка «Отправить ответы», метрика «Результат» в `classic`, `isPvp={false}` и `outcome: 'sync'` (добавлен в `GameSummaryModal`) для блица, сброс `errorText` в `recentMatches`.
- **Тесты (`security.test.ts`, `games-lobby.test.ts`, `uno.test.ts`, `battleship.test.ts`, `games-wave4.test.ts`):** добавлено `+5` регрессионных тестов и проверка миграции `0014`. Итого **202/202 Vitest** (`@budget/shared` 46, `@budget/web` 52, `@budget/api` 104).

## `v1.28.0` — Мини-игры, батч `R2`: целостность, rate-limit, валидация и push (без миграций БД)

- **Валидация и типизация (`G-005`, `G-008`, `G-015`, `G-021`):**
  - **`validateFleetPlacement` (`packages/shared/src/games/battleship-engine.ts`, `G-015`):** добавлены runtime-проверки на массив, `null`/объект, непустой `id` (`<= 32`), `orientation === 'h' | 'v'` и целочисленные `x`/`y`/`length` для защиты от битого `localStorage`.
  - **Схемы Викторины (`packages/shared/src/games/quiz.ts`, `G-021`):** пустой/пробельный `title` преобразуется в `undefined`; запрещены дубли вариантов ответа (в раунде и в `createQuizCustomQuestionSchema`) и дубли `prompt` внутри одного раунда через `normalizeQuizPrompt`; запрещён непустой `wager` в режиме `sync`.
  - **Параметры и Drizzle `enum` (`apps/api/src/lib/game-routes.ts`, `apps/api/src/db/schema.ts`, `G-005`, `G-008`):** `gameIdParamSchema` ограничен `.max(128)`; на `game_matches` и `quiz_custom_questions.category` добавлены TS-уровневые Drizzle `enum` (без тяжёлой SQL-миграции пересоздания таблиц), убраны ставшие лишними `as`-касты.
- **Конкурентность, rate-limit и целостность API (`G-003`, `G-004`, `G-032`, `G-037`, `G-041`, `G-043`, `G-049`):**
  - **Per-user rate-limit (`apps/api/src/lib/game-routes.ts`, `apps/api/src/app.ts`, `routes/{battleship,uno,gomoku,quiz,games-attention}.ts`, `G-004`):** на все `POST`/`DELETE` игровые маршруты подключён `LoginRateLimiter` (`120/мин` на мутации, `30/мин` на создание/реванш/кастомные вопросы, `30/мин` на реакции; при отказе `create`/`reactions` слот `mutations` освобождается). При превышении возвращается `429` с `Retry-After` и `retryAfterSeconds`.
  - **Транзакции Викторины (`apps/api/src/routes/quiz.ts`, `G-003`):** `POST /matches`, `POST /custom-questions` и `DELETE /custom-questions/:id` обёрнуты в `db.transaction`.
  - **Лимит 1 активного PvP и `wager: null` на реванше (`apps/api/src/lib/game-routes.ts`, `apps/api/src/routes/gomoku.ts`, `G-032`, `G-049`):** в `executeGameRematch` добавлены проверка `assertNoActivePvpMatch` (после идемпотентной проверки `rematchMatchId`) и runtime-гарантия `wager: null`; в «5 в ряд» `POST /matches` (PvP) теперь ограничивает `<= 1` активный PvP-матч (в «Викторине» несколько активных PvP оставлены разрешёнными).
  - **УНО и Морской бой (`apps/api/src/services/games/{uno,battleship}.ts`, `apps/api/src/routes/uno.ts`, `UnoDeluxeGame.tsx`, `G-037`, `G-041`, `G-043`):** в `executeUnoBotTurns` введён монотонный счётчик `nextEventTs()`; при победе бота `finishedAt === updatedAt`; сдача после добора играбельной 8-й карты (`moveCount === 0 && drawnCardId !== null`) засчитывается как `finished` (ставка сохраняется, подпись в UI синхронизирована); `insertNewUnoMatch` проверяет `partnerId` при `pvp` (`400`), `uno /rematch` использует fallback `requireGamePartnerId`, `parseUnoState` нормализует дефолты; `toBattleshipSummaryDto` учитывает `wagerClaimed || wagerCouponId`.
- **Push-уведомления и клиентская надёжность (`G-042`, `G-053`, `G-058`, `G-063`):**
  - **Анти-спойлер и теги (`apps/api/src/routes/{uno,battleship,gomoku,quiz}.ts`, `G-042`, `G-053`):** убраны спойлеры победителя в `uno POST /play` и точного счёта в `quiz POST /submit` (`classic` и `sync`); в invite-push Викторины добавлено упоминание `wager`; добавлены `tagSuffix: 'uno'` (`POST /uno`) и `tagSuffix: 'finish'` (финальные `shot`, `play`, `move`, `submit`).
  - **Честный `POST /nudge` при активном партнёре (`apps/api/src/routes/games-attention.ts`, `packages/shared/src/games/overview.ts`, `GamesLobby.tsx`, `G-058`):** если партнёр активно смотрит приложение, возвращается `{ ok: true, sent: false, reason: 'partner_online' }` без отправки push и без сжигания 3-часового cooldown (в `429` по cooldown добавлен `retryAfterSeconds`).
  - **Фронтенд и SW (`ErrorBoundary.tsx`, `GamesPage.tsx`, `lib/api.ts`, `sw.ts`, `G-063`):** добавлен локальный `ErrorBoundary` вокруг игр (с `resetKey`, `inline` и «Попробовать снова»); кнопка «Все мини-игры» на `desktop` ведёт на `/games`; `ApiError` сохраняет `retryAfterSeconds` из JSON или заголовка `Retry-After`; `sw.ts` передаёт `renotify: true` при наличии `tag`.
- **Тесты (`battleship.test.ts`, `wave4-games.test.ts`, `api.test.ts`, `games-wave4.test.ts`, `uno.test.ts`, `games-lobby.test.ts`, `push.test.ts`):** добавлено `+8` регрессионных тестов. Итого **197/197 Vitest** (`@budget/shared` 46, `@budget/web` 52, `@budget/api` 99).

## `v1.27.1` — Мини-игры, батч `R1`: безопасность, изоляция данных и `abandoned`-потоки (без миграций БД)

- **Безопасность и целостность API (`G-026`, `G-027`, `G-033`, `G-040`, `G-048`, `G-050`, `G-060`):**
  - **Скрытие ответов в отменённой Викторине (`apps/api/src/routes/quiz.ts`, `G-048`):** `toQuizDto` раскрывает `correctIndex` отгадывающему только при `status === 'finished'` (для автора ответы остаются видны; при `abandoned` в `classic` и `sync` больше не утекают).
  - **Защита от битого `stateJson` (`apps/api/src/lib/game-wager.ts`, `apps/api/src/routes/games-attention.ts`, `G-026`, `G-033`):** `parseGameStateJson` отклоняет JSON-массивы (`Array.isArray`), а `POST /api/games/:slug/matches/:id/nudge` переведён с silent-fallback `parseRawGameState` на `parseGameStateJson` (возвращает `500` без перезаписи `stateJson` и без отправки push).
  - **Cooldown push-реакций по отправителю (`apps/api/src/lib/game-routes.ts`, `G-027`):** `createReactionPushCooldown` разделяет счётчики по `${matchId}:${userId}` и вытесняет сначала просроченные, затем самые старые записи (лимит 200) вместо полного `clear()` — ответная реакция партнёра больше не глушится, а флуд не сбрасывает чужой cooldown.
  - **Строгая проверка участника в УНО, Викторине и «5 в ряд» (`apps/api/src/services/games/uno.ts`, `apps/api/src/routes/{quiz,gomoku}.ts`, `G-040`, `G-050`):** `summarizeUnoMatch`, `toQuizDto` и `toGomokuDto` переведены на `assertGameParticipant`; в `POST /quiz/matches/:id/rematch` поиск `rematchMatchId` фильтруется по `gameId = 'quiz'` и проверяет `getGameRole(existing, userId)`; в `POST /gomoku/matches/:id/rematch` для PvP при `player2Id === null` используется `requireGamePartnerId(tx, prevRow.player1Id)`.
  - **Серверная проверка WS `view` (`apps/api/src/realtime/hub.ts`, `G-060`):** `resolveVisibleMatchKey` проверяет `matchKey` по таблице `game_matches` — `partnerMatchKey` транслируется только для существующих PvP-матчей, в которых участвует пользователь; бот-матчи, чужие и несуществующие ключи очищают `partnerMatchKey` до `null` без раскрытия ID бота (локальное подавление тостов и `FridgeNoteBanner` в `App.tsx` сохранено).
- **Изоляция клиента и `abandoned`-состояния UI (`G-057`, `G-072`, `G-094`):**
  - **Очистка приватных ключей Морского боя (`apps/web/src/games/shared/storageKeys.ts`, `apps/web/src/games/battleship/{BattleshipSetup,BattleshipGame}.tsx`, `apps/web/src/hooks/useAuth.ts`, `G-057`):** вынесен лёгкий модуль `storageKeys.ts` без зависимостей (не тянет чанк игры в стартовый бандл); `clearPrivateGameStorage()` удаляет `tv-battleship-last-fleet` и `tv-bs-marks-*` при выходе, смене пользователя, входе из пустого кэша и `401` на `/api/auth/me`, не затрагивая `tv-biometric-configured-v1` и UI-настройки.
  - **Отмена партий в «5 в ряд» и «Викторине» (`apps/web/src/games/{gomoku,quiz}/{hooks.ts,GomokuGame.tsx,QuizGame.tsx}`, `G-072`):** при `status === 'abandoned'` прямой кэш матча удаляется (`removeQueries`), параметр `?match=` сбрасывается (`setSelectedId(null)`), при прямом открытии отменённой партии отображаются статус «Партия отменена» / бейдж «Отменён» и скрывается `GameReactionBar`; в «Викторине» подсветка ответов автора ограничена `role === 'author' && status === 'playing'`, уточнён текст подтверждения отмены, убраны мёртвые ветки `abandoned` в `recentMatches`.
  - **Отмена, ошибки и лобби УНО (`apps/web/src/games/uno-deluxe/{hooks.ts,UnoDeluxeGame.tsx,UnoDeluxeLobby.tsx}`, `G-094`):** при `status === 'abandoned'` кэш удаляется и `handleSurrender` закрывает стол; при прямом открытии отменённого матча показывается статус «Партия отменена» и кнопки «Реванш» / «В лобби»; ошибка загрузки стола различает `403`/`404` («Партия не найдена») и сетевые/серверные ошибки («Повторить»); в лобби добавлены состояния загрузки и ошибки с кнопкой «Повторить».
- **Документация и тесты (`docs/reviews/games-review-v1.27.0.md`, `apps/web/src/hooks/useAuth.test.ts`, `apps/api/src/__tests__/{games-lobby,games-wave4,push,realtime-hub,uno}.test.ts`):** добавлен полный отчёт 12-шагового ревью мини-игр (`104` находки, план `R1`–`R7`, решение сохранить внешний slug `uno-deluxe`) и `+8` регрессионных тестов (плюс обновлён тест `partnerMatchKey` в `realtime-hub.test.ts`). Итого **189/189 Vitest** (`@budget/shared` 44, `@budget/web` 51, `@budget/api` 94).

## `v1.27.0` — Аудит и полировка мини-игр (без миграций БД)

- **Исправления логики и целостности (shared + API):**
  - **Сохранение `updatedAt` при неигровых действиях (`apps/api/src/lib/game-routes.ts`, `apps/api/src/routes/uno.ts`):** `executeGameReaction`, `executeClaimGameWager`, `executeGameRematch` (для старого матча) и `POST /uno-deluxe/matches/:id/uno` (`declare`/`catch`) больше не перезаписывают `updatedAt`. Исправлены ложные live-тосты «Ваш ход», преждевременный сброс 3-часового cooldown напоминаний (`POST /nudge`), обнуление таймера ожидания и всплытие старых матчей.
  - **Сдача в «5 в ряд» и транзакции `abandon` (`apps/api/src/routes/{gomoku,quiz}.ts`, `GomokuGame.tsx`):** `POST /abandon` в «5 в ряд» и «Викторине» обёрнуты в `db.transaction` (устранена гонка с `/move` и `/submit`). В «5 в ряд» при `moveCount > 0` сдача засчитывает `status: 'finished'` и победу сопернику (`winnerRole`, `winnerSymbol`), при `moveCount === 0` — `abandoned` без победителя; кнопка и диалог подтверждения в UI различают «Отменить» и «Сдаться».
  - **Бот «5 в ряд» (`packages/shared/src/games/gomoku-engine.ts`):** немедленная победа (`attack >= 100_000`) на сложности `hard` теперь всегда приоритетнее блокировки угрозы соперника.
  - **Защита УНО (`apps/api/src/services/games/uno.ts`):** повторный `POST /uno` (`declare`) возвращает `409 «УНО!» уже объявлено`; при розыгрыше только что добранной чёрной карты ботом добавлен fallback `pickBestColorForHand`.
  - **Кооперативный блиц Викторины `sync` (`packages/shared/src/games/overview.ts`, `apps/api/src/routes/games-attention.ts`, `apps/api/src/services/games/lobby-stats.ts`, `GamesStatsOverlay.tsx`, `QuizGame.tsx`):** `sync`-матчи получили отдельный `outcome: 'sync'` (бейдж «Совпадение»), не засчитываются в ничьи (`draws`), не сбрасывают `currentStreak`/`bestStreak` (при сохранении в общем числе партий `total`), а в `QuizGame` после ответа проигрывается позитивный звук вместо `'lose'`.
  - **Точность достижений (`apps/api/src/services/games/lobby-stats.ts`):** `sniper` теперь требует полностью потопленный флот (`hits >= 20`, защита от сдачи после 1 попадания); `uno_master` при разблокировке через поимку атрибутируется игроку, который реально поймал соперника (`state.stats.{p1,p2}.unoCatches`).
  - **Без обрезки статистики и с сортировкой по `finishedAt` (`routes/{battleship,uno,gomoku,quiz}.ts`, `services/games/{battleship,uno}.ts`):** сняты искусственные `.limit(100)` / `.limit(50)` в `GET /matches` (с фильтрацией `status !== 'abandoned'`); `recentMatches` и серии побед сортируются по `finishedAt ?? updatedAt DESC`.
- **Единый контракт API, кэш и UI:**
  - **Реакции, сдача и реванши:** в `executeGameReaction` запрещены реакции для `abandoned` (`409`, для `finished` в PvP оставлены разрешёнными); `requirePvp: true` и push-уведомления с cooldown 15 с включены единообразно во всех 4 играх. При реальной сдаче/отмене в PvP все 4 игры отправляют push партнёру; `battleship /surrender` больше не шлёт `broadcastGameSync` повторно для уже завершённого матча; `uno /rematch` разрешён после `abandoned` (`allowAbandoned: true`); в invite-push «5 в ряд» добавлен текст `wager`, а в «УНО» — `truncatePushText(..., 60)` и `requireGamePartnerId` внутри транзакции; в `battleship /fleet` стартовый `shotsLeftInTurn` учитывает `row.turnPlayer`.
  - **Очистка бот-матчей и валидация (`apps/api/src/routes/games-attention.ts`, `gomoku.ts`, `quiz.ts`, `CleanupBotMatchesButton.tsx`, `ConfirmDialog.tsx`):** `POST /bot-matches/cleanup` проставляет `finishedAt`; `abandoned` матчи исключены из `recentMatches` в «5 в ряд» и «Викторине» (и из оптимистичного кэша `apply*MatchToCache`). В `GET /attention` добавлен `.limit(200)` для `wonPvpRows`, параметры `POST /nudge` и `/bot-matches/cleanup` валидируются через `zod`. В `ConfirmDialog` добавлен проп `error` и вывод ошибки в `CleanupBotMatchesButton`.
  - **Инвалидация кэша (`apps/web/src/games/*/hooks.ts`):** `useClaim*WagerMutation` инвалидирует `['games', 'attention']` и `['games', 'history']`; завершение/сдача матча — `['games', 'history']`.
  - **Таймеры УНО и модалки итогов (`UnoDeluxeGame.tsx`, `useUnoTimers.ts`, `BattleshipGame.tsx`, `GomokuGame.tsx`, `QuizGame.tsx`):** баббл реакции и отложенное открытие итогов в УНО переведены на именованные таймеры (`reactionBubble`, `summary`) со сбросом при смене `matchId` (фоновый refetch больше не вешает баббл навсегда). Модалка итогов с конфетти во всех 4 играх открывается автоматически только при живом переходе в `finished`, а не при открытии старой партии из истории.
  - **Навигация, присутствие и мелочи UX:** редирект `/games/uno` → `/games/uno-deluxe` в `GamesPage.tsx` сохраняет `search` (`?match=`); `isGameTurnToastSuppressed` подавляет live-тост и на `/together?tab=games`; в `QuizGame` и `GomokuGame` убран автовыбор старой завершённой партии поверх чистого входа, а автовыбранный активный матч синхронизируется с `?match=` (`replace: true`) для скрытия `FridgeNoteBanner` и WS-присутствия; в `QuizGame` при закрытии конструктора сбрасывается `rematchSourceId`; в `BattleshipGame` карандашные метки `tv-bs-marks-*` удаляются из `localStorage` после завершения/отмены матча; рулетка `GamesRouletteOverlay` передаёт выбранное желание через `?wager=` во все 4 игры; `quiz.ts` в `sync`-пуше пишет «совпали в X из Y»; `pluralizeRu`, `GAME_SLUGS` и `GAME_SHORT_TITLES` вынесены в `@budget/shared` (`overview-constants.ts`, без `zod`).
- **Тесты (`wave4-games.test.ts`, `games-lobby.test.ts`, `useAppLiveToasts.test.ts`):** добавлено 9 новых тестов (приоритет победы бота Гомоку `hard`, `pluralizeRu`, сохранение `updatedAt` и cooldown `nudge`, дубль `UNO declare` `409`, `gomoku /abandon` до/после хода и `cleanup` `finishedAt`, запрет реакций на бот/отменённые и разрешение на `finished` PvP, `uno /rematch` после `abandoned`, `quiz sync` и серии, `sniper` 20 попаданий и `uno_master` по реальному поймавшему, отсутствие обрезки статистики `50+`/`100+`, подавление тоста на `/together?tab=games`). Итого **181/181 Vitest**.

## `v1.26.0` — Мини-игры, Волна 2Б: апгрейд Викторины, Морского боя и 5 в ряд (миграция `0013`)

- **Миграция и БД (`apps/api/drizzle/0013_quiz_custom_questions.sql`, `apps/api/drizzle/meta/_journal.json`, `apps/api/src/db/schema.ts`):**
  - Добавлена таблица `quiz_custom_questions` (`id`, `author_id`, `category`, `prompt`, `options_json`, `created_at`) и индекс `idx_quiz_custom_questions_created` (всего 25 таблиц).
- **Викторина (`packages/shared/src/games/{quiz,quiz-helpers}.ts`, `apps/api/src/routes/quiz.ts`, `apps/web/src/games/quiz/{hooks,QuizGame}.tsx`):**
  - **Без повторов:** `GET /api/games/quiz/matches` возвращает `usedPrompts` из последних 30 незаброшенных матчей; `pickFreshQuizTemplates` отдаёт приоритет ещё не встречавшимся вопросам и автоматически начинает новый круг, когда все исчерпаны. В конструкторе показан счётчик свежих вопросов в выбранной теме.
  - **Реванш в 1 тап:** добавлен идемпотентный `POST /api/games/quiz/matches/:id/rematch` (сохраняет `rematchMatchId` и **всегда сбрасывает `wager` в `null`**). Если партнёр уже создал реванш, кнопка «К реваншу» открывает его мгновенно; иначе открывает конструктор со свежими 5 вопросами и без желания на кону.
  - **«Блиц: Кто из нас?»:** кнопка в шапке в 1 тап открывает конструктор в режиме `sync` с 5 свежими вопросами из категории `who` и заголовком «Блиц: Кто из нас?».
  - **Банк «Наши вопросы»:** эндпоинты `GET/POST/DELETE /api/games/quiz/custom-questions` (лимит `100` шт., защита от дублей `409`, удаление только своих вопросов `403`). В конструкторе — вкладка **«Наши вопросы (N)»** с добавлением «+ В раунд» / удалением и кнопка закладки на каждой карточке вопроса.
- **Морской бой (`packages/shared/src/games/battleship-engine.ts`, `apps/web/src/games/battleship/{BattleshipSetup,BattleshipBoard,BattleshipGame}.tsx`, `apps/web/src/styles/base.css`):**
  - **3 пресета расстановки:** к «По краям» (`generateEdgeFleet`) добавлены **«Углы»** (`generateCornerFleet`) и **«Центр»** (`generateCenterFleet`) через общий helper `generatePreferredFleet` с гарантированной валидностью флота.
  - **Скорость бота `1×` / `2×`:** кнопка в верхней панели активной партии против бота (`localStorage` `tv-battleship-bot-speed`; интервал `340 → 150 мс`).
  - **Анимация попадания и потопления:** `.animate-hit-ring` на последнем попадании/потоплении и `.animate-ship-sink` на только что потопленных кораблях (отключаются при `prefers-reduced-motion: reduce`).
  - **Единый `GameWagerPicker`:** блок выбора желания на кону переведён на общий компонент (`GameReactionBar` уже перенесён в `v1.25.0`).
- **5 в ряд (`apps/web/src/games/gomoku/GomokuGame.tsx`):**
  - **Масштаб `1×` / `1.5×` для `15×15`:** кнопка `1×`/`1.5×` (`localStorage` `tv-gomoku-zoom`) с плавной прокруткой (`scroll-smooth`, `overscroll-contain`).
  - **3 темы доски:** «Классика», «Дерево» и AMOLED **«Ночь»** (`#000000`), с сохранением в `localStorage` (`tv-gomoku-theme`).
- **Тесты (`battleship.test.ts`, `wave4-games.test.ts`, `games-lobby.test.ts`):** добавлены тесты на пресеты `generateCornerFleet`/`generateCenterFleet`, `pickFreshQuizTemplates` (приоритет свежих + цикл), CRUD «Наши вопросы» (дубль `409`, чужое удаление `403`), `usedPrompts` и идемпотентный реванш викторины со сбросом `wager: null`. Итого **172/172 Vitest**.

## `v1.25.0` — Мини-игры, Волна 2А: живое общение и единый лоск (без миграций БД)

- **Своя короткая фраза в реакциях во всех 4 играх (до 80 символов):**
  - В `packages/shared/src/games/{overview-constants,overview}.ts` добавлена константа `GAME_REACTION_MAX_LENGTH = 80` и расширена `gameReactionInputSchema` (`60 → 80`). `unoReactionSchema` и `sendReactionSchema` переведены с жёсткого `z.enum` на единую `gameReactionInputSchema`.
  - В `GameReactionBar` (используется в «5 в ряд», «Викторине» и теперь в «Морском бое») и в поповере быстрых фраз `UnoDeluxeGame` добавлена компактная строка ввода своей фразы (`maxLength={80}`, `text-base lg:text-xs` без автозума на iOS) с кнопкой отправки `Send`.
- **Индикатор «Сейчас за этим столом» через `/api/ws`:**
  - Расширен протокол `packages/shared/src/schemas/realtime.ts`: клиент шлёт `{ type: 'view', matchKey: string | null }`, сервер отдаёт `partnerMatchKey` в `connected` и `presence`.
  - В `RealtimeHub` (`apps/api/src/realtime/hub.ts`) добавлена строгая валидация формата `gameId:matchId` (невалидные ключи игнорируются); при сворачивании вкладки (`visibility: false`) `partnerMatchKey` автоматически сбрасывается.
  - В `useRealtimeSync` и `App.tsx` передаётся текущий открытый `activeMatchKey` (`/games/:slug?match=:id`); `PartnerOnlineBadge` («Морской бой», «5 в ряд», «Викторина») показывает акцентный бейдж **«… за этим столом»**, а в `UnoDeluxeGame` рядом с именем соперника появляется компактная метка **`за столом`** и пульсирующая золотая точка на аватаре.
- **Умные live-тосты (`apps/web/src/hooks/useAppLiveToasts.ts`, `App.tsx`):**
  - Переведён на отслеживание полного списка `pendingItems` (по ключу `gameId:matchId → updatedAt`). Тост о ходе партнёра подавляется только на `/games`, в лобби той же игры и внутри **конкретно этого** открытого матча — ход партнёра в другой партии теперь показывается поверх текущей игры (например, пока играете в УНО с ботом, придёт тост о ходе в «Морской бой»).
- **Единые мелочи и визуал:**
  - `FridgeNoteBanner` в `App.tsx` теперь скрывается во всех открытых партиях (`/games/:slug?match=...`), а не только в УНО.
  - В `styles/base.css` добавлена лёгкая CSS-анимация `.animate-confetti-piece` (полностью скрывается при `prefers-reduced-motion: reduce`), а в `GameSummaryModal` и `BattleshipSummaryModal` — салют `VictoryConfetti` при победе и компактный бейдж личного счёта `HeadToHeadBadge` (**«Счёт: Вы X : Y Партнёр»** из кэша `['games', 'overview']`, только для PvP).
  - Добавлены единые склонения (`apps/web/src/games/shared/format.ts`: `pluralizeRu`, `formatMovesCount`, `formatShotsCount`); исправлены несклоняемые `ходов` в `BattleshipGame` и `UnoDeluxeGame`. Проверены все диалоги и поповеры игр (`useHistoryDismiss` + `Escape`).
  - Добавлен эндпоинт `POST /api/games/:slug/bot-matches/cleanup` (переводит в `abandoned` только незавершённые `setup`/`playing` партии с ботом текущего пользователя; PvP, завершённые и чужие бот-партии не затрагиваются) и переиспользуемая кнопка `CleanupBotMatchesButton` с подтверждением `ConfirmDialog` в лобби УНО, Морского боя и «5 в ряд» (в «5 в ряд» также очищается `?match=`, если была открыта удалённая партия с ботом).
- **Тесты (`realtime-hub.test.ts`, `games-lobby.test.ts`, `format.test.ts`):** добавлены тесты на WS `view`/`partnerMatchKey` (валидация, скрытие вкладки, сброс), кастомные реакции до 80 символов и отклонение 81 символа в УНО и Морском бое, очистку бот-партий без затрагивания PvP/завершённых/чужих, русские склонения и `isGameTurnToastSuppressed`. Итого **169/169 Vitest**.

## `v1.24.0` — Мини-игры, Волна 1: живое лобби и мета-игра (без миграций БД)

- **API и типы (`packages/shared/src/games/{attention,overview,overview-constants}.ts`, `apps/api/src/services/games/lobby-stats.ts`, `apps/api/src/routes/games-attention.ts`, `apps/api/src/app.ts`):**
  - `GET /api/games/attention` дополнен: `wager` в `pendingItems`, список `waitingItems` (активные PvP-партии, где сейчас ход партнёра, с `lastNudgeAt` / `nextNudgeAt`) и список `unclaimedPrizes` (выигранные PvP-партии на желание с ещё незабранным купоном).
  - Добавлен единый эндпоинт `POST /api/games/:slug/matches/:id/nudge` — мягкий push партнёру (_«… ждёт твой ход в …»_) с cooldown **3 часа** в `stateJson.lastNudgeAt` (переживает перезапуск сервера, не сбрасывает `updatedAt` и автоматически сбрасывается после нового хода) и проверкой тихих часов **21:00–09:00 МСК** (без сжигания cooldown; при не настроенном VAPID возвращает `reason: 'push_disabled'`).
  - Добавлен `GET /api/games/history` (`?game=...&wagerOnly=1`) — лента последних 20 завершённых PvP-партий (с короткой сводкой по каждой игре), архив **Кубка месяца**, рекорды пары (лучшая серия, купоны, партии на желание, средний `%` совпадений в блице, лидеры по каждой игре) и **12 достижений пары** с прогрессом и датой открытия.
- **Лобби и ленивые оверлеи (`apps/web/src/games/shared/{GamesLobby,GamesStatsOverlay,GamesRouletteOverlay}.tsx`, `apps/web/src/lib/date.ts`):**
  - Добавлены блоки **«Незабранные призы»** (забор купона в 1 тап через существующий `claim-wager` со ссылкой в купоны) и **«Ждёте партнёра»** (кнопка **«Напомнить»** и обратный отсчёт до следующей отправки).
  - В **«Ждут твоего хода»** показаны желание на кону и относительное время (`formatRelativeAgo`), убран скрытый обрез на 4 строки (кнопка **«Показать все (N)»**).
  - Карточка **«Общий счёт»** и кнопка **«Статистика»** открывают ленивую шторку `GamesStatsOverlay` (3,89 КБ gzip) с вкладками _«История»_, _«Кубок»_ и _«Награды»_.
  - Кнопка **«Рулетка»** открывает ленивую шторку `GamesRouletteOverlay` (2,11 КБ gzip) со случайным выбором игры, опцией **«+ случайное желание»** (с копированием в буфер) и переходом в выбранную игру (уважается `prefers-reduced-motion`).
- **Тесты (`apps/api/src/__tests__/games-lobby.test.ts`, `apps/web/src/lib/date.test.ts`):** добавлены интеграционные и unit-тесты на `waitingItems`/`unclaimedPrizes`, `nudge` (свой ход `409`, тихие часы, `push_disabled`, доставка push, сохранение `updatedAt`, cooldown `429` и сброс после нового хода), фильтры истории, Кубок месяца, рекорды и достижения, а также `formatRelativeAgo`/`formatDurationShort`. Итого **164/164 Vitest**.

## `v1.23.0` — УНО: 10 улучшений удобства и полировки (без изменений БД и API)

- **Полировка (Блок A):**
  - `apps/web/src/App.tsx`: `FridgeNoteBanner` скрывается, пока открыт активный стол УНО (`/games/uno-deluxe?match=...`), и возвращается сразу после выхода в лобби или на другой экран.
  - `UnoDeluxeColorWheel.tsx`, `UnoDeluxeRulesModal.tsx`, `UnoDeluxeGame.tsx`: к колесу выбора цвета, правилам и поповерам стола (история ходов, быстрые фразы, меню `⋮`) подключены `useHistoryDismiss` (кнопка/жест «Назад» на Android) и клавиша `Escape` на ПК; переходы из меню `⋮` к правилам/итогам/сдаче выполняются через `dismiss(...)` без лишних записей в истории браузера.
  - `utils.ts`, `UnoDeluxeGame.tsx`: режим сортировки руки (`color` / `value`) сохраняется в `localStorage` (`budget:uno-deluxe:sort-mode`).
  - `utils.ts`, `UnoDeluxeGame.tsx`, `UnoDeluxeRulesModal.tsx`: добавлено корректное склонение счётчиков карт (`formatCardCount`: `1 карта`/`1 карту`, `2 карты`, `4 карты`, `5 карт`, `11–14 карт`, `21 карту`, `22 карты`) в счётчике соперника, подсказках штрафа и `aria-label` колоды; в правилах уточнено, что комбо работают только с цифровыми картами `0–9` (убрано неточное _«или два «+2»»_).
  - `UnoDeluxeColorWheel.tsx`, `UnoDeluxeGame.tsx`: когда после сброса `Wild` / `+4` остаётся ровно 1 карта, прямо под колесом выбора цвета отображается компактный переключатель **«Сказать «УНО!»»** (синхронизирован с `preArmedUno`).
- **Комфорт игры (Блок B):**
  - `utils.ts`, `UnoDeluxeGame.tsx`: на полоске комбо добавлена кнопка смены итогового цвета (**«Сменить цвет»** / **«Цвет»** рядом с **`+ Все (N)`**), циклически переставляющая карты по стабильному порядку `AURA_COLORS` среди всех валидных итоговых цветов (сохраняя первую карту подходящей к столу); кнопка скрыта, если допустим только один итоговый цвет (`getComboColorVariants`, `cycleComboFinalColor`).
  - `utils.ts`, `UnoDeluxeGame.tsx`: «умный» первый тап по неподходящей цифровой карте (`resolveSmartComboStart`) — если в руке есть подходящая цифра того же номинала (например, тап по `синей 2` на `красной 7` при наличии `красной 2`), автоматически выделяется пара `красная 2 → синяя 2` без мгновенного броска.
  - `utils.ts`, `UnoDeluxeGame.tsx`: в меню `⋮` для партий с ботом добавлен переключатель **«Скорость бота»** (`1×` / `2×`), сохраняемый в `localStorage` (`budget:uno-deluxe:bot-speed`); ускоряет вдвое паузы и полёты карт бота (`scaleBotDelay`, чтение через `botSpeedRef` без перезапуска текущего шага).
  - `utils.ts`: добавлена 4-я тема стола — AMOLED **«Ночь»** (`amoled`, чистый `#000000` с мягким свечением активного цвета).
  - `lib/pwaInstall.ts`, `hooks/usePwaInstall.ts`, `UnoDeluxeGame.tsx`: выделен общий хелпер `isStandalonePwa()`; кнопка «На весь экран» в УНО скрывается при `document.fullscreenEnabled === false` или при запуске в установленном PWA (`standalone`).
- **Тесты (`apps/web/src/games/uno-deluxe/utils.test.ts`):** добавлены unit-тесты на AMOLED-тему `amoled`, `localStorage` для `sortMode` и `botSpeed`, `scaleBotDelay`, склонение `formatCardCount`, цикл итоговых цветов комбо (в т.ч. 3+ карты и дубли) и `resolveSmartComboStart`. Итого **159/159 Vitest** (0 `zod` в web-бандле, 0 `eslint-disable`, 0 эмодзи).

## `v1.22.1` — УНО: подсказка комбо и «`+4` поверх `+2`»

- **Подсказка и быстрый сбор комбо (`apps/web/src/games/uno-deluxe/UnoDeluxeGame.tsx`):**
  - При выборе цифровой карты, у которой в руке есть ещё дубли того же номинала, над панелью руки отдельной компактной строкой (не тесня `По цвету` и счётчик карт на `360–414 px`) отображается подсказка (`Есть ещё N «X» для комбо`) и кнопка **`+ Все (M)`**. Кнопка добавляет дубли в выделение (без мгновенного броска), чтобы игрок видел итоговый цвет последней карты и мог предварительно нажать **«Сказать УНО!»**.
  - Когда выбрано 2+ карты, на полоске отображается итоговый цвет комбо (`Комбо (M) · цвет: ...`), а на кнопке **`Кинуть комбо (M)`** — цветная точка этого цвета.
- **Цепочка «`+4` на `+2`» (`packages/shared/src/games/uno-engine.ts`, `UnoDeluxeGame.tsx`):**
  - В режиме **«Цепочка +2/+4» (`stack`)** при активном штрафе `draw2` теперь разрешено перебивать не только `+2`, но и **`+4`** (с выбором нового цвета; штраф суммируется, например `+2 → +4 = +6`). Обратно `+2` поверх `+4` по-прежнему запрещено; режим **«Классика»** без изменений.
  - Боты (`easy` и `hard`) автоматически экономят `+4`, если на руках есть `+2`, и перебивают `+4`, если `+2` нет.
  - Уточнена подсказка на столе при активном штрафе: для `+2` — _«Перебейте +2 или +4, либо заберите N карт»_, для `+4` — _«Перебейте +4 или заберите N карт»_.
- **Тесты (`packages/shared/src/games/uno.test.ts`, `apps/api/src/__tests__/uno.test.ts`):** обновлены проверки `canPlayUnoCard` и `chooseUnoBotDecision` (экономия `+4` при наличии `+2`, эскалация до `+4` без `+2`), добавлен интеграционный API-тест цепочки `+2 → +4 = +6` (с требованием `chosenColor`, сменой цвета, запретом `+2` поверх `+4` и добором 6 карт). Итого **156/156 Vitest**.

## `v1.22.0` — Завершение цикла рефакторинга, Батч 8 (P2: чистка, тесты, документация)

Завершён полный 8-батчевый цикл код-ревью, hardening и рефакторинга (`v1.21.2`–`v1.22.0`).

- **Клиентские улучшения P2 (`apps/web/src/`):**
  - `lib/api.ts`: таймаут `timeoutMs` теперь работает и при переданном внешнем `AbortSignal` (композитный `AbortController`, совместимый с iOS Safari 16+; уже отменённый сигнал не стартует `fetch`; внешний abort пробрасывает `AbortError`, а не `ApiError(408)`; слушатель очищается в `finally`).
  - `hooks/useVisualViewport.ts`: обновление состояния только при фактическом изменении `keyboardInset`/`visibleHeight` (убраны лишние ререндеры при `scroll`/`resize` и `active === false`).
  - `hooks/useLayoutMode.ts`: удалена недостижимая ветка `isCoarse && width < 900` и лишний `matchMedia('(pointer: coarse)')`/`resize`-слушатель; выделена чистая функция `resolveLayoutMode(width)`.
  - `hooks/useAuth.ts` и `hooks/useSecurity.ts`: выделен общий хелпер `applyAuthenticatedSession(queryClient, data)` для `useLoginMutation` и `usePasskeyLoginMutation` (удаляет кэш прочих ключей без дублирующего повторного `GET /api/auth/me` сразу после входа); добавлен `encodeURIComponent(id)` в URL переименования/удаления passkey.
  - `layouts/DesktopShell.tsx`: поле поиска синхронизируется с `?q=` при навигации/сбросе; горячие клавиши `/` и `n`/`т` игнорируются при открытом модальном окне (`[aria-modal="true"]`).
  - `layouts/MobileShell.tsx` и `App.tsx`: проп `gamesBadgeCount` переименован в `togetherBadgeCount`, уточнён `aria-label` (отражает и ходы в играх, и активированные купоны).
  - `components/together/DateSwipeOverlay.tsx`: последний эмодзи в UI (`Хочу ❤️`) заменён на иконку `Heart` из `lucide-react` (теперь **0 эмодзи** в интерфейсе).
  - `pages/TransactionsPage.tsx`: синхронизация `urlQ` переведена на функциональные апдейтеры, удалён последний `eslint-disable` в репозитории.
- **Конфигурация (`eslint.config.js`, `infra/Caddyfile`, `.env.example`):**
  - В `eslint.config.js` `globals.browser` убран из `apps/api/src/**/*.ts` и `packages/shared/src/**/*.ts` (оставлен только `globals.node`; в `e2e/` сохранены оба).
  - В `infra/Caddyfile` на блок редиректа `www.tanyavanya.ru` добавлены `Strict-Transport-Security`, `X-Robots-Tag "noindex, nofollow"` и `-Server` (основной блок `tanyavanya.ru` и CSP-хеш без изменений).
  - В `.env.example` добавлены закомментированные опциональные переменные `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- **Расширение тестов (+15 Vitest, 12/12 Playwright E2E):**
  - `apps/web`: добавлены `lib/api.test.ts` (6 тестов), `hooks/useLayoutMode.test.ts` (3 теста), `games/uno-deluxe/utils.test.ts` (3 теста).
  - `apps/api`: добавлен `src/__tests__/overview-and-filters.test.ts` (3 теста: изоляция `GET /api/overview` `1A` и запрет перевода `общий → личный`, поиск кириллицы через `ru_lower`, `/api/health` + JSON `404` + приватность `GET /api/games/gomoku/matches/:id`).
  - `e2e/tests/`: монолитный `app.spec.ts` разделён на `helpers.ts`, `auth-and-layout.spec.ts`, `finance.spec.ts`, `together.spec.ts` (плюс проверка редактирования идеи) и `games.spec.ts` (плюс модалка правил УНО и сохранение `?match=` в «5 в ряд» после `reload()` и в «Викторине») — **12/12** тестов на 3 профилях.
- **Документация:** синхронизированы `README.md`, `infra/SERVER_SETUP.md`, `AGENTS.md`, `docs/MASTER_PROMPT.md`, `docs/STATUS.md`, `docs/CHANGELOG.md`; `docs/HANDOVER.md` очищен.

## `v1.21.8` — Рефакторинг, Батч 7 (P1: архитектура Web)

- **Общие утилиты и устранение дублирования (`apps/web/src/`):**
  - Единый `playTone` (`PlayToneOptions`) экспортирован из `games/shared/sound.ts` и переиспользован в `games/battleship/sound.ts` и `games/uno-deluxe/sound.ts`.
  - `hooks/usePwaInstall.ts` переиспользует `isIosDevice` из `lib/push.ts` (`lib/webauthn.ts` оставлен без изменений).
  - `clearSessionLocalState(queryClient)` экспортирован из `hooks/useAuth.ts` и заменил 3 копии очистки локального состояния (`useLogoutMutation`, `useLogoutAllMutation`, `AppLockScreen.forceLogoutLocal`; флаг `tv-biometric-configured-v1` по-прежнему не затрагивается).
  - В `hooks/useTogether.ts` вынесена фабрика `useTogetherMutation` (17/18 мутаций); в `useUpdateShoppingItemMutation` сохранены оптимистичные `onMutate`/`onError`.
- **Хуки `App.tsx`, `gomoku` и `quiz` + единые ссылки `?match=`:**
  - Из `App.tsx` (618 → 466 строк) вынесены `hooks/useAppLockLifecycle.ts` (с сохранением синхронизации `setConfiguredBiometricOnDevice(passkeyCount > 0)` и защитной шторки на `visibilitychange`/`pagehide`/`pageshow`) и `hooks/useAppLiveToasts.ts` (со сбросом `prevPendingKeyRef`/`prevCouponKeyRef` и активных тостов при смене/выходе пользователя).
  - Созданы `games/gomoku/hooks.ts` и `games/quiz/hooks.ts` (единый `useGamePolling`, кэш-апдейтеры и fallback-запрос одиночного матча `use*MatchQuery(id, enabled)` для диплинков вне последних 12 партий). `GomokuGame.tsx` и `QuizGame.tsx` переведены на `useSearchParams` (`?match=`, `replace: true`).
  - Ссылки на активную партию в `games/shared/GamesLobby.tsx` и тосте хода в `App.tsx` унифицированы до `/games/${gameId}?match=${matchId}` для всех 4 игр.
- **Декомпозиция `TogetherPage` и `IdeasSection`:**
  - `pages/TogetherPage.tsx` (1070 → 184 строки): 3 вкладки Волны 1 вынесены в `components/together/{FridgeNotesSection,ShoppingSection,ImportantDatesSection}.tsx` (в стиле существующих `WishlistSection`, `IdeasSection`, `CouponsSection`). Сохранены оба экспорта, пропсы и бейджи вкладок (`Покупки`, `Купоны`, `Игры`).
  - `components/together/IdeasSection.tsx` (1086 → 710 строк): вынесены `IdeasRouletteCard.tsx` (сброс таймеров и результата при смене категории через `key={category}`) и `IdeaForms.tsx` (`IdeaAddForm` и `IdeaEditOverlay`).
- **Бережная декомпозиция `UnoDeluxeGame.tsx` (3198 → 2508 строк) без изменения механики свайпов и FLIP-анимаций:**
  - Вынесены `games/uno-deluxe/{utils.ts,UnoDeluxeLobby.tsx,UnoDeluxeRulesModal.tsx,UnoDeluxeHistoryPopover.tsx,useUnoTimers.ts}`.
  - `createUnoTimerRegistry` / `useUnoTimers` заменил 7 отдельных таймеров и закрыл 4 ранее неочищаемых `setTimeout` (drag/snap-back) и 3 вложенных неотменяемых `requestAnimationFrame` (`shake`, `drawnHighlight`, `deckShuffle`) с гарантированной отменой при размонтировании (и поддержкой StrictMode).
- **Тесты и сборка:** добавлены 4 unit-теста `games/uno-deluxe/useUnoTimers.test.ts` — итого **140/140 Vitest** (`@budget/shared` 41, `@budget/web` 26, `@budget/api` 73); `0 zod` в `apps/web/dist/assets/*.js`; начальный JS **153,79 КБ gzip** (`<= 200 КБ`); CSP-хеш без изменений.

## `v1.21.7` — Рефакторинг, Батч 6 (P1: архитектура API)

- **Общие Zod-free хелперы дат (`packages/shared/src/date.ts`):**
  - 7 функций (`currentMoscowMonth`, `currentMoscowDate`, `currentMoscowHour`, `getMonthTimestampRange`, `getMonthDateRange`, `shiftMonth`, `lastNMonths`) вынесены в `packages/shared` без импорта `zod` (`zod` по-прежнему 0 байт в `apps/web/dist`).
  - `apps/api/src/lib/date.ts` реэкспортирует их; `apps/web/src/lib/date.ts` делегирует `todayIso`, `currentMonthIso`, `shiftMonthIso` и `monthDateRange` в `@budget/shared`.
- **Единый слой игровых маршрутов (`apps/api/src/lib/game-routes.ts`, `services/users.ts`, `lib/game-wager.ts`):**
  - В `services/users.ts` добавлены `PublicUser` и `loadPublicUsersMap(db)` (выборка только публичных полей без `passwordHash`/`pinHash`); `toGameReactionDto` сужен до `Map<string, { name: string }>`. Переиспользовано во всех 4 играх, `games-attention.ts` (вместе с `getPartner`) и `routes/together/shared.ts`.
  - В `lib/game-routes.ts` собраны `GAME_META`, `GameRouteDeps`, `gameIdParamSchema`, `loadGameMatch`, `assertGameParticipant`, `loadParticipantGameMatch`, `loadUserGameMatches`, `requireGamePartnerId`, `assertNoActivePvpMatch`, `broadcastGameSync`, `notifyGamePartner`, `createReactionPushCooldown`, а также единые транзакционные обработчики `executeGameReaction`, `executeClaimGameWager` и `executeGameRematch`.
  - **Унифицированные контракты всех 4 игр:**
    - Доступ постороннего к матчу: единый HTTP `403` (раньше `battleship` возвращал `404`).
    - `POST .../claim-wager`: единый HTTP `201`, `generateId('cpn')`, push-категория `notesAndCoupons`, `url: '/together?tab=coupons'`, `tag: coupon:${couponId}` (раньше `gomoku`/`quiz` возвращали `200`).
    - `POST .../rematch`: по утверждённому правилу **желание на кону (`wager`) всегда сбрасывается в `null` во всех играх** (исправлено в `gomoku`, где раньше оно переносилось); вызов `rematch`/`claim-wager` для незавершённого матча единообразно возвращает `409` (в `gomoku` было `400`). В `gomoku` сохранена смена первого хода (`p1`/`p2`) и `allowAbandoned: true`; в `battleship` сохранён `allowAbandoned: true`; в `uno-deluxe` — `allowAbandoned: false`.
    - Push URLs унифицированы до `/games/${slug}?match=${id}`; в `battleship` сохранён формат реакции в БД (`{ shooter, text, ts }`), 15-секундный cooldown (лимит 200 записей) и флаг `wagerClaimed: true`.
- **Вынос доменных сервисов и удаление лишних опций:**
  - `apps/api/src/services/games/battleship.ts` — состояние, DTO, Zero-Leak санитайзер, `buildBattleshipListResponse`, `insertNewBattleshipMatch(tx, ...)`, `applyBattleshipShot`. `routes/battleship.ts` сокращён до тонких маршрутов (реэкспортирует `sanitizeBattleshipStateForUser`).
  - `apps/api/src/services/games/uno.ts` — состояние, Zero-Card-Leak санитайзер, `buildUnoListResponse`, `insertNewUnoMatch(tx, ...)`, `applyPlayCards`, `executeUnoBotTurns`, `applyUnoDraw`, `applyUnoPass`, `applyUnoCall`, `maybeRunUnoBotAfterHuman`. Из `routes/uno.ts` (1711 → 575 строк) удалён неиспользуемый `UnoRouteVariantOptions` — зафиксированы параметры `'uno-deluxe'` / `'/api/games/uno-deluxe'` / `'УНО'` / `previousTopLimit: 4`, зависимости приведены к `GameRouteDeps` (опциональный `push?`).
- **Разделение `together` и `transactions` (`apps/api/src/routes/together/*`, `services/transactions.ts`, `routes/overview.ts`, `app.ts`):**
  - Монолит `routes/together.ts` (998 строк) разделён на `routes/together/{shared,core,wishlist,ideas,coupons,index}.ts` с сохранением Zero-Spoiler-поведения `wishlist/:id/reserve` (без `broadcastSync` и обновления `updatedAt`), дедупликации идей и 10-секундного cooldown push для идей свиданий.
  - Из `routes/transactions.ts` (839 → 406 строк) вынесены `services/transactions.ts` (валидация 1A, атомарные дельты балансов и единый маппер `mapTransactionRowToDto` вместо 3 копий) и `routes/overview.ts` (`GET /api/overview`).
  - В `app.ts` подключены `registerOverviewRoutes`, `registerTogetherRoutes` из `./routes/together/index.js` и `registerUnoRoutes` без третьего аргумента.
- **Тесты:** добавлены 5 новых тестов (`packages/shared/src/date.test.ts` — 4, `push.test.ts` — `quiz` `claim-wager` `201` + категория `notesAndCoupons`), обновлены/расширены проверки в `games-wave4.test.ts` (`claim-wager` `201`, `rematch.wager === null`, `409` на реванш активного матча) и `battleship.test.ts` (сброс `wager` в `null` на реванше после отменённого матча) — итого **136/136 Vitest**.

## `v1.21.6` — Рефакторинг, Батч 5 (P1: Auth/Security, БД, Realtime, CI/деплой)

- **Прямая передача слота в `Argon2ConcurrencyLimiter` (`apps/api/src/lib/crypto.ts`):**
  - В `run()` при завершении задачи и непустой очереди активный слот передаётся ожидающей задаче напрямую (без синхронного декремента `active` до пробуждения микротаска), поэтому синхронный вызов в зазоре больше не может вклиниться без очереди и превысить `maxConcurrent`.
- **Унификация `auth.ts` и `security.ts` (`apps/api/src/lib/auth-helpers.ts`, `services/users.ts`, `push/service.ts`):**
  - Выделены общие хелперы `assertCurrentPassword`, `assertRateLimitAllowed`, `reserveRateLimitOrThrow`, `extractIpKey`, `extractUserAgent`; дубль `getPartner` перенесён в `services/users.ts` с узкой выборкой `{ id, name, avatarColor }` (без хешей пароля и PIN).
  - Неверный `currentPassword` на всех 5 защищённых паролем эндпоинтах (`/api/profile/password`, `/api/profile/email`, `POST/DELETE /api/auth/pin`, `POST /api/auth/passkeys/register/options`) теперь единообразно возвращает HTTP `400` (код `401` оставлен строго для неавторизованных/истёкших сессий и ошибок входа/PIN/passkey).
  - Все `429`-ответы в `security.ts` и `auth.ts` (включая `passkeys/login/options`, `passkeys/login/verify`, `passkeys/unlock/verify`, `passkeys/register/options`, `pin/verify`) теперь всегда возвращают и заголовок `Retry-After`, и поле `retryAfterSeconds` в JSON через общий `HttpError`. В `POST /api/auth/pin`, `DELETE /api/auth/pin` и `POST /api/auth/passkeys/register/options` добавлена предварительная проверка лимита до валидации тела.
  - Удаление `push_subscriptions` перенесено внутрь той же `db.transaction`, что и удаление `sessions` (`logout`, `logout-all`, `DELETE /api/auth/sessions/:id`, `profile/password`, `profile/email`, `PIN_LOCKOUT`), а `removePushSubscriptionsForUser` переведён с `SELECT` + цикла `DELETE` на один SQL-запрос (включая осиротевшие записи с `session_id IS NULL`).
  - По утверждённым правилам сохранены без изменений `tv-biometric-configured-v1`, `residentKey: 'preferred'` и удаление passkey (`DELETE /api/auth/passkeys/:id`) без повторного ввода пароля.
- **Единый UA-парсер (`packages/shared/src/device.ts`):**
  - 3 копии парсера User-Agent (`security.ts`, `push/service.ts`, `ProfileSecurityPage.tsx`) объединены в `parseDeviceFromUserAgent` / `parseDeviceLabelFromUa` без зависимости от `zod` (`zod` по-прежнему 0 байт в `apps/web/dist`).
- **Схема БД и миграция `0012_indexes.sql` (`apps/api/src/db/schema.ts`, `apps/api/drizzle/0012_indexes.sql`):**
  - Убраны дублирующие inline `.unique()` у `pushSubscriptions.endpoint` и `webauthnCredentials.credentialId` (оставлены именованные `uq_*` индексы), типизирован `recurringPayments.type` (`'expense' | 'income'`), обновлён комментарий `gameMatches.mode`.
  - Удалён избыточный `idx_budgets_month` (полный префикс `uq_budgets_month_category`) и добавлены 9 недостающих индексов (`IF NOT EXISTS`): `idx_budgets_category_id`, `idx_transactions_user_id`, `idx_game_matches_status_updated`, `idx_game_matches_status_mode_finished`, `idx_game_matches_status_finished`, `idx_planned_purchases_category_id`, `idx_monthly_challenges_category_id`, `idx_recurring_payments_active_due`, `idx_recurring_payments_category`.
- **Укрепление `RealtimeHub` (`apps/api/src/realtime/hub.ts`):**
  - Нецелевые `Upgrade`-запросы (`pathname !== '/api/ws'`) больше не оставляют висячий TCP-сокет — закрываются с `404 Not Found`; не-WebSocket `Upgrade` на `/api/ws` получает `426 Upgrade Required`.
  - Добавлены настраиваемые лимиты подключений (`maxConnectionsPerUser = 8` с вытеснением самого старого сокета кодом `4408`, чтобы зависшие мобильные вкладки не блокировали вход, и `maxTotalConnections = 20` с ответом `503`), плюс защита от переполнения буфера (`256 КБ`) и `try/catch` вокруг `ws.send`/`ping`.
  - `isOtherUserOnline` учитывает флаг `visible`, переключение `visibility` и удаление мёртвых клиентов в heartbeat рассылают обновлённый `presence`.
- **Деплой и CI (`infra/deploy.sh`, `.github/workflows/deploy.yml`):**
  - В `deploy.sh` добавлена автоматическая очистка неполного/упавшего каталога релиза (и до переключения `current` через `trap`, и внутри `rollback` с проверкой оживления откатанного релиза), `--max-time` в локальных и публичных health-check и 6 повторов проверки `https://tanyavanya.ru/api/health`. Порядок `run-migrate.sh` строго **после** `ln -sfn` и предупреждение при отказе `sudo`/`sudo-rs` на `backup.sh` сохранены.
  - В `deploy.yml` добавлены `pnpm format:check` и `pnpm audit --prod`; добавлена поддержка строго опционального секрета `VPS_HOST_KEY` (с `StrictHostKeyChecking yes` и fallback на `ssh-keyscan`, если секрет не задан).
- **Тесты:** добавлены 9 тестов (`packages/shared/src/device.test.ts` — 5, `apps/api/src/__tests__/realtime-hub.test.ts` — 3, `security.test.ts` — 1 на slot-handoff, `0012_indexes` и очистку detached push-подписок) — итого **131/131 Vitest**.

## `v1.21.5` — Рефакторинг, Батч 4 (P1: логика API, SQL, синхронизация и кэш)

- **Исправление 2 багов бота «УНО» (`apps/api/src/routes/uno.ts`, `executeBotTurns`):**
  - При доборе и мгновенной игре карты (`canPlayDrawn`) в `chooseUnoBotDecision` теперь передаётся полная рука бота `state.p2Hand` вместо `[drawnCard]` — после добора `wild`/`wild4` бот выбирает цвет с учётом оставшихся карт, а не случайно.
  - Если серия ходов бота (например, длинная цепочка `Skip`/`Reverse` в 1v1) достигает предохранителя `safety = 14`, добавлен явный `pass`-шаг и возврат хода игроку (`turn = 'p1'`), чтобы партия никогда не зависала.
- **Регулярные платежи, архив и защита от двойного списания (`packages/shared/src/schemas/recurring.ts`, `apps/api/src/routes/recurring.ts`, `RecurringSection.tsx`, `OverviewPage.tsx`):**
  - `validateAccountAndCategory` теперь проверяет `cat.isArchived` (нельзя создать платёж или переключить его на архивную категорию/счёт), но в `PATCH` разрешает редактировать и ставить на паузу (`isActive: false`) уже существующий платёж с заархивированным счётом или категорией; при попытке реактивировать (`isActive: true`) такой платёж возвращается `400`.
  - `POST /api/recurring/:id/pay` перенесён целиком в `db.transaction` (чтение платежа, проверка архивного счёта и категории, создание операции, обновление баланса и `nextDueDate`). Добавлена двухуровневая защита от двойного тапа и гонки между двумя устройствами: 10-секундное окно дедупликации по `lastPaidAt` (`409`) и опциональное поле `expectedNextDueDate` (`409` при устаревшей дате; передаётся с `RecurringSection` и `OverviewPage`).
- **Бюджеты, цели, шаблоны, голосование и оптимизация запросов:**
  - `budgets.ts`: `POST /api/budgets/copy-previous` и флаг `hasPreviousBudgets` в `GET /api/budgets` пропускают архивные (и нерасходные) категории.
  - `goals.ts`: `GET /api/goals` фильтрует `loadGoalContributions` по списку возвращённых `goalIds` (`inArray`, с ранним выходом при пустом списке); `DELETE /api/goals/:goalId/contributions/:contributionId` теперь запрещает изменять архивную цель (`400`), как и `POST`.
  - `transactions.ts`: `GET /api/transactions/quick-templates` вычисляет 90-дневную границу через `currentMoscowDate` (`Europe/Moscow`) вместо UTC `toISOString().slice(0, 10)`.
  - `finance-plus.ts`: `POST /api/purchases/:id/vote` обёрнут целиком в `db.transaction` (исключена гонка между голосом и автопереключением статуса `discussing` ↔ `approved`).
  - `analytics.ts`: 3 перекрывающихся SQL-запроса по `transactions` (текущий месяц, прошлый месяц, 6-месячная динамика) объединены в 1 запрос динамики, из которого выводятся `monthIncome`/`monthExpense` и `prevMonthIncome`/`prevMonthExpense`.
  - `games-attention.ts`: `GET /api/games/overview` запрашивает только 5 колонок (`gameId`, `player1Id`, `winnerRole`, `finishedAt`, `updatedAt`) без загрузки тяжёлого `stateJson` для всех завершённых партий; в обоих эндпоинтах из `users` выбираются только `{ id, name }`.
- **WebSocket-инвалидации, `onlyUserId`, кэш TanStack Query и единый поллинг игр:**
  - Сервер: в `transactions.ts` (`POST`/`PATCH`/`DELETE`) и `recurring.ts` (`/pay`) добавлен `'challenges'` для общих счетов; в `accounts.ts` `PATCH` добавлен `'recurring'`; в `categories.ts` `PATCH` добавлены `'challenges'`, `'purchases'`, `'recurring'`; в `auth.ts` приватные правки профиля (`theme`/`hapticsEnabled`) и `POST /api/profile/email` отправляются строго с `onlyUserId`, а смена `name`/`avatarColor` дополнительно инвалидирует `together`, `games`, `analytics`, `purchases`, `recurring`; в `gomoku.ts` и `uno.ts` добавлен `onlyUserId` для бот-матчей; в `uno.ts` (`play`/`draw`/`pass`/`surrender`) и `battleship.ts` (`shot`/`surrender`) добавлен `'analytics'` при завершении матча.
  - Клиент: обновлены `onSuccess`/`onError` инвалидации в `useBudgetData.ts` (`updateAccount`, `updateCategory`, `deleteCategory`, `payRecurring`), `useAuth.ts` (`updateProfile` — без лишних refetch при смене темы/вибрации), `battleship/hooks.ts`, `uno-deluxe/hooks.ts`, `GomokuGame.tsx` и `QuizGame.tsx` (`['games', 'overview']`, `['analytics']`, обновление старого матча после реванша).
  - Добавлен единый хук `apps/web/src/games/shared/useGamePolling.ts` (и чистая функция `resolveGamePollInterval`), подключённый во всех 4 играх (включая «УНО», где раньше fallback-поллинга не было): частый поллинг (3,5–5 с) при отключённом WebSocket и щадящий (8–10 с) при подключённом WS только в ожидании хода партнёра.
- **Тесты:** добавлены 3 unit-теста `useGamePolling.test.ts` и 4 API-теста (2 бага бота УНО + `onlyUserId`/`analytics`; `recurring` архив + double-tap + `challenges`; `budgets`/`goals` архив; `quick-templates` МСК + `analytics` 3→1 + `purchases/vote` + `games/overview` без `stateJson` + WS-скоупинг профиля/транзакций/гомоку) — итого **122/122 Vitest**.

## `v1.21.4` — Рефакторинг, Батч 3 (P1: оптимизация клиентского бандла)

- **Исключение `zod` из клиентской сборки (`packages/shared`):**
  - В 9 модулях, экспортирующих одновременно Zod-схемы и чистые константы/хелперы/движки для веба, чистый код вынесен в отдельные файлы без импорта `zod` (с сохранением всех прежних реэкспортов `export *` для обратной совместимости): `theme-constants.ts`, `schemas/{recurring,finance-plus,together}-helpers.ts`, `games/{overview-constants,quiz-helpers,battleship-engine,gomoku-engine,uno-engine}.ts`.
  - В собранном `apps/web/dist/assets/*.js` полностью исчез `zod` (0 байт во всех чанках, включая ленивые); начальный JS уменьшился с **181,39 КБ** до **153,35 КБ gzip** (−28,04 КБ gzip / −96,29 КБ raw), precache Service Worker — с **1621,83 KiB** до **1522,74 KiB**.
- **Разделение чанков React (`apps/web/vite.config.ts`):**
  - В `manualChunks.react` добавлен `'react-dom/client'` (React 19), благодаря чему `react-dom-client` и `scheduler` переехали из `index` в отдельный долгокэшируемый vendor-чанк `react` (`80,77 КБ gzip`), а основной чанк приложения `index` уменьшился с `151,29 КБ` до **`58,15 КБ gzip`** (исчезло предупреждение Rollup `>500 КБ`).
- **Ленивый CSS «УНО» и чистка стилей/зависимостей:**
  - Все 14 `@keyframes uno-*`, 14 классов `.animate-uno-*`, компактные медиаправила `.uno-deluxe-compact-*` (`max-height: 700px`) и `prefers-reduced-motion` перенесены из `apps/web/src/styles/base.css` в `apps/web/src/games/uno-deluxe/uno-deluxe.css` (импортируется из ленивого `UnoDeluxeGame.tsx`). Стартовый CSS уменьшился с **11,73 КБ** до **10,75 КБ gzip** (+ `1,03 КБ gzip` при открытии УНО).
  - Из `apps/web/src/styles/tokens.css` удалены 9 неиспользуемых CSS-переменных (`--ship-*` и `--paper-grid-bg`) во всех трёх темах (осталось 35/35 используемых).
  - Из `apps/web/package.json` и `pnpm-lock.yaml` удалена неиспользуемая dev-зависимость `@fontsource-variable/inter` (шрифт `Inter` подключается локально из `apps/web/public/fonts/*.woff2`).

## `v1.21.3` — Рефакторинг, Батч 2 (P1: мобильная стабильность iOS/Android и синхронизация)

- **Мобильный UX (iPhone 11 iOS Safari/PWA и Samsung Galaxy A55 Android Chrome/PWA):**
  - Исправлен каскад `.safe-pt`/`.safe-pb`/`.safe-px` (`base.css` переведён на `calc(var(--safe-*-extra, 0px) + env(...))`, включая `@media (max-height: 700px)` `.uno-deluxe-compact-header`): базовые отступы больше не обнуляются на Android/десктопе в `LoginPage`, `AppLockScreen`, `App` (офлайн-экран) и `UnoDeluxeGame`.
  - В `LoginPage` и `AppLockScreen` добавлен вертикальный скролл `.scroll-pane` без обрезания верха в альбомной ориентации; `AppLockScreen` при `401` (истекшая сессия, не `INVALID_PIN`) сразу вызывает `forceLogoutLocal()`.
  - Все 10 полей ввода с `text-sm`/`text-xs` (`SecurityAccessCard`, `QuizGame`, `GameWagerPicker`, `FaqPage`) переведены на `text-base lg:text-sm` / `text-base lg:text-xs` — исключён авто-зум iOS Safari на мобильных экранах (и в альбомной ориентации).
  - Добавлена анимация `.animate-pop-in` (без `translate(-50%)`) для flex-центрированных модалок `BattleshipSummaryModal` и `RulesModal` в `UnoDeluxeGame` (убран скачок при открытии).
  - `getSharedAudioContext()` (`games/shared/sound.ts`) теперь обрабатывает состояние `'interrupted'` (после звонка/Siri/фона на iOS) и пересоздаёт `'closed'`-контекст; `playDeluxeSound()` (`games/uno-deluxe/sound.ts`) обёрнут в `try/catch` с привязкой кэша шумового буфера к экземпляру контекста.
  - Вынесен модульный LIFO-стек `lib/historyOverlayStack.ts` для `useHistoryDismiss` (+ перенесён `QuickAddFab`): одно нажатие «Назад» на Android закрывает только верхнюю шторку/модалку, а асинхронный `history.back()` не закрывает свежеоткрытый оверлей.
  - Вынесен лёгкий ранний захват `beforeinstallprompt` (`lib/pwaInstall.ts`, вызывается в `main.tsx`), чтобы Android Chrome не терял событие установки до открытия вкладки «Ещё».
- **WebSocket, обновления и Web Push:**
  - `usePushAutoSync` сбрасывает `syncedEndpointRef` при `!enabled`, чтобы подписка перерегистрировалась после выхода и повторного входа без перезагрузки страницы.
  - `apps/api/src/push/reminders.ts`: напоминания помечаются в `reminder_deliveries` только при `sent === true` (при временном сбое push-шлюза напоминание повторится на следующем тике); полная выгрузка `reminder_deliveries` заменена точечным поиском по `PRIMARY KEY`.
  - `useRealtimeSync`: добавлены `['categories']` и `AUTH_ME_KEY` в массовую инвалидацию при пробуждении; общий 2-секундный throttle между `handleWakeUp` и `onopen`; убран дубль `GET /api/health` при реконнекте (`checkForAppUpdate({ skipHealth: true })` + проверка `navigator.serviceWorker?.controller` в `appUpdate.ts`); при повторяющихся обрывах `1006` онлайн перепроверяется `AUTH_ME_KEY`; зомби-сокет на iOS при таймауте `pong` отвязывается и переподключается сразу.
- **Тесты:** добавлены 4 unit-теста `historyOverlayStack.test.ts` и 1 тест ретрая напоминания в `recurring-reminders.test.ts` (итого **115/115 Vitest**).

## `v1.21.2` — Рефакторинг, Батч 1 (P0: PIN/Argon2id, бэкапы, защита регулярных платежей)

- **Защита PIN, пароля и памяти от параллельных атак (`crypto.ts`, `rate-limit.ts`, `errors.ts`, `auth.ts`, `security.ts`, `app.ts`, миграция `0011_session_pin_attempts.sql`):**
  - Добавлен ограниченный семафор `Argon2ConcurrencyLimiter` (`maxConcurrent = 4`, `maxQueued = 4`, пик ~76 MiB при `MemoryMax=600M`); лишние параллельные запросы получают `429` с `Retry-After`. В `getDummyPasswordHash()` сброс кэша при ошибке, чтобы отклонённый промис не залипал.
  - В `LoginRateLimiter` добавлен синхронный `consume()` с возвратом слота `release()`: `POST /api/auth/login`, `/api/profile/password`, `/api/profile/email` и `assertCurrentPassword` резервируют попытку _до_ `await verifyPassword`, исключая обход лимита параллельным залпом.
  - Счётчик неудачных попыток PIN перенесён из памяти в `sessions.pin_failed_attempts` (миграция `0011_session_pin_attempts.sql`, переживает рестарт), инкрементируется атомарно _до_ `await verifyPassword`, дополнен per-session in-flight блокировкой (`429` на одновременный запрос) и межсессионным лимитером `userPinRateLimiter` (10 попыток / 15 мин на пользователя, сбрасывается при успешном PIN, смене/удалении PIN и входе по паролю/Passkey).
- **Надёжность бэкапов (`infra/backup.sh`, `infra/deploy.sh`):**
  - `infra/backup.sh` автоматически подгружает `DATABASE_PATH` из `ENV_FILE` (по умолчанию `/opt/tanyavanya/.env`), возвращает код `1`, если файл БД не найден, и поддерживает явный флаг `--allow-missing` для первичной инициализации.
  - `infra/deploy.sh` больше не глушит вывод pre-deploy `backup.sh`: при отсутствии права `NOPASSWD` в `sudoers` выводит понятное предупреждение без остановки деплоя, а при реальном сбое самого `backup.sh` прерывает деплой и удаляет незапущенный релиз до переключения `current`.
- **Защита регулярных платежей от тихого `ON DELETE CASCADE` (`accounts.ts`, `categories.ts`):**
  - `DELETE /api/accounts/:id` и `DELETE /api/categories/:id` выполняют проверки в `db.transaction` и возвращают `409 Conflict`, если к счёту/категории привязаны регулярные платежи (в том числе приостановленные).
  - При удалении категории, на которую ссылаются планируемые покупки (`ON DELETE SET NULL`), в `broadcastSync` дополнительно включается `'purchases'`.
- **Тесты:** добавлены 3 теста (`security.test.ts`, `recurring-reminders.test.ts`) на конкурентный залп PIN/логина, персистентность счётчика PIN, межсессионный лимит, `Argon2ConcurrencyLimiter` и защиту от удаления счёта/категории с регулярными платежами (итого **110/110 Vitest**).

## `v1.21.1+` — Регулярные платежи, авто-напоминания, единое «УНО», компактное «Ещё» и умный вход по биометрии

- **Умный вход по биометрии (`LoginPage.tsx`, `webauthn.ts`, `App.tsx`, `AppLockScreen.tsx`, `SecurityAccessCard.tsx`, `security.ts`):**
  - На компьютерах и ноутбуках экран входа всегда показывает только `Email` и `Пароль` (без кнопки «Войти по Face ID / отпечатку», без фонового запроса Conditional UI и с обычным `autoComplete="username"`).
  - На телефонах и сенсорных планшетах кнопка входа по Face ID / отпечатку показывается только после реальной привязки биометрии (локальный флаг `tv-biometric-configured-v1`, синхронизируемый с `user.passkeyCount` и самоочищающийся при коде `PASSKEY_NOT_FOUND` от API).
  - В `AppLockScreen` и «Профиль и безопасность» на компьютере скрыта привязка и кнопка отпечатка (при этом список уже привязанных ключей телефона и их удаление остаются доступными); добавлены 4 unit-теста (`webauthn.test.ts`), проверка API и E2E (итого **107/107 Vitest**, **6/6 E2E**).
- **Компактная вкладка «Ещё» (`/more`) и подэкран «Профиль и безопасность» (`/more/profile`):**
  - Вкладка «Ещё» сжата до ~1 экрана телефона: кликабельная карточка профиля со статусом защиты (`Биометрия · PIN · N устр.`), сетка разделов финансов 2×2 на мобильном, объединённая карточка «Настройки» (тема, тактильный отклик — скрыт на iOS/устройствах без вибрации, строка Push со статусом и шторкой `AdaptiveOverlay`, ссылка на FAQ) и компактный футер статуса API и обновлений.
  - Профиль, Passkeys, PIN, смена почты/пароля, активные устройства и выход вынесены на отдельный подэкран `/more/profile` (`ProfileSecurityPage.tsx`), чтобы исключить вложенные шторки поверх шторок на iOS Safari.
- **Оптимизация каталога мини-игр (остались 4 игры):**
  - Полностью удалены «5 букв» (`wordle`) и классическое «УНО» (`uno`), включая маршруты, UI, неиспользуемые CSS-анимации и исторические партии в БД (миграция `0010_cleanup_removed_games.sql`).
  - Графический стол `uno-deluxe` переименован в интерфейсе в просто **«УНО»** (с сохранением технического slug `/games/uno-deluxe` и текущих партий, плюс редирект `/games/uno` → `/games/uno-deluxe`), добавлен `ConfirmDialog` на «Сдаться / Отменить партию» и экран возврата в лобби при открытии удалённой партии.
- **Регулярные платежи, темп месяца, покупки и напоминания (миграция `0009_recurring_and_reminders.sql`):**
  - Добавлены регулярные платежи и подписки («Бюджет → Регулярные», блок «Скоро к оплате» на «Обзоре», проведение в 1 тап), быстрые шаблоны операций за 90 дней, прогноз расходов до конца месяца, быстрые чипы и авто-очистка списка покупок при записи в расходы.
  - Добавлены автоматические дневные Web Push напоминания (09:00–21:00 МСК) о важных датах и регулярных платежах с дедупликацией (`reminder_deliveries`).
  - Домен `tanyavanya.ru` закрыт от поисковиков и сканеров (`robots.txt`, `X-Robots-Tag`, `404` в Caddy), GitHub Actions переведены на Node 24.

## `v1.21.1` — Аудит безопасности, надёжности, транзакционности и UX (Batch 1 + Batch 2)

- **Безопасность и сессии (`apps/api/src/routes/{security,auth}.ts`, `app.ts`, `SecurityAccessCard.tsx`):**
  - Привязка нового Passkey теперь требует подтверждения текущим паролем от аккаунта (`POST /api/auth/passkeys/register/options` + модалка в настройках).
  - Разделены пулы одноразовых WebAuthn challenge (`authChallenges` и `loginChallenges` по 100 записей), добавлен `passkeyLoginOptionsLimiter` (20 req / 5 мин на IP), `passkeyUnlockLimiter` (10 ошибок / 5 мин на сессию), общий `globalLoginRateLimiter` и единый `profilePasswordRateLimiter` across смены пароля/почты, PIN и Passkey.
  - При `PIN_LOCKOUT` и смене пароля/почты автоматически отзываются Web Push подписки и разрываются WebSocket-соединения сброшенных сессий; карта `pinFailedAttempts` ограничена по размеру.
- **App Lock, биометрия и сеть на фронтенде (`App.tsx`, `LoginPage.tsx`, `AppLockScreen.tsx`, `store/appLock.ts`, `lib/{webauthn,queryRetry}.ts`):**
  - Защитная шторка `privacyCurtain` рендерится поверх дерева (`fixed inset-0 z-[100]`) без размонтирования открытых форм; добавлены `pagehide`/`pageshow` для iOS Safari и защита от самоблокировки во время системного окна Face ID / отпечатка (`activeWebAuthnCount`).
  - Фоновая синхронизация (WS, Push, бейджи игр и купонов, manifest shortcuts) поставлена на паузу, пока активен экран App Lock.
  - Включён настоящий Passkey Conditional UI (`loginWithPasskey(true)` с корректной отменой церемонии); при сетевой ошибке `/api/auth/me` вместо `LoginPage` показывается экран «Нет связи с сервером» с кнопкой «Повторить»; 4xx ошибки (кроме `408`) больше не ретраятся в `QueryClient`.
- **Транзакционность, финансы и мини-игры (`uno.ts`, `battleship.ts`, `gomoku.ts`, `transactions.ts`, `goals.ts`, `budgets.ts`, `finance-plus.ts`, `together.ts`, `games/shared/sound.ts`):**
  - Все мутирующие ходы в УНО и `rematch` в УНО / Морском бое / Гомоку переведены в `db.transaction`; добавлен защищённый `parseGameStateJson` во всех 5 играх и дедуплицирована `pickCouponIconForWager`.
  - Единый `AudioContext` для всех 5 мини-игр (защита от лимита iOS Safari).
  - Запрещены новые операции/взносы/бюджеты/челленджи/покупки по архивным счетам, целям и категориям (с сохранением редактирования исторических записей); экранированы `%`, `_`, `\` в `LIKE`-поиске; `coupons/:id/fulfill` требует `status === 'redeemed'`.
- **Инфраструктура и тесты (`infra/{backup,deploy,setup}.sh`, `tanyavanya.service`, `e2e/tests/app.spec.ts`):**
  - Добавлены `PRAGMA integrity_check` в `backup.sh`, опциональный pre-deploy бэкап в `deploy.sh`/`setup.sh` и убран `/opt/tanyavanya/backups` из `ReadWritePaths` сервиса.
  - Расширен набор автотестов до **96 Vitest** (56 API + 29 shared + 11 web) и стабилизирован E2E-сценарий `/more` с проверкой карточки безопасности.

## `v1.21.0` — Вход по биометрии (Face ID / Отпечаток) и 4-значному код-паролю (App Lock)

- **Беспарольный вход через WebAuthn / Passkeys (`apps/api/src/routes/security.ts`, `LoginPage.tsx`):**
  - Поддержка **Face ID / Touch ID (iPhone)** и **отпечатка пальца (Android)** для входа прямо на экране `/login` (кнопка «Войти по Face ID / отпечатку» + системная автоподстановка `username webauthn`).
  - Криптографическая проверка подписи на сервере (`@simplewebauthn/server`), одноразовые challenge (TTL 5 мин), поддержка синхронизируемых Passkeys (iCloud Keychain / Google Password Manager) и управление ключами устройств (привязка, переименование, удаление).
  - Клиентская библиотека `@simplewebauthn/browser` подгружается динамически по требованию, не раздувая стартовый бандл.
- **4-значный код-пароль (PIN) и экран блокировки App Lock (`AppLockScreen.tsx`, `SecurityAccessCard.tsx`):**
  - Хранение PIN на сервере в виде Argon2id-хэша; **5 неверных попыток подряд автоматически сбрасывают текущую сессию** (`PIN_LOCKOUT`), а при отсутствии сети показывается понятное сообщение без потери сессии.
  - Банковский экран блокировки с крупной цифровой клавиатурой, кнопкой Face ID / отпечатка, поддержкой физической клавиатуры и **защитной шторкой при сворачивании**, чтобы балансы не светились в списке недавних приложений.
  - Per-device настройки в «Ещё → Вход по биометрии и код-паролю»: таймер блокировки (`Выкл` / `Сразу` / `1 мин` / `5 мин`), автопредложение биометрии и кнопка «Проверить сейчас».
- **Миграция SQLite (`0008_security_passkeys_pin.sql`):** колонка `users.pin_hash` и таблица `webauthn_credentials`.

## `v1.20.0` — Прокачка мини-игр (Волна B): глубокие фичи для всех 5 игр

- **5 в ряд (Гомоку):**
  - Выбор размера поля: **11×11** (быстрая партия, особенно удобна на телефоне) или **15×15** (классика); реванш сохраняет выбранный размер.
  - Запись истории ходов (`moveHistory`) и **пошаговый разбор партии** (`|<`, `<`, `Ход K/N`, `>`, `>|`) после завершения игры.
- **5 букв (Вордли):**
  - Карточка **«Слово дня · Дуэль»** (1 попытка в день по Москве на общее слово дня, цветная мини-сетка партнёра раскрывается **без спойлеров** только после завершения собственной попытки).
  - **Серия дней** (текущая и рекорд) + **гистограмма попыток (1..6)**.
  - **Подсказка (1 буква)** раз за партию в режимах «Слово дня» и «Случайное слово» (`POST /api/games/wordle/matches/:id/hint`), плавные анимации переворота плиток (`flip`) и покачивания строки (`shake`), мягкая проверка правдоподобности русских 5-буквенных слов.
- **Викторина о нас:**
  - Новый режим — **слепой блиц «Насколько мы совпадаем»** (`mode: 'sync'`): оба отвечают вслепую, затем раскрывается % совпадений и наглядное сравнение ответов по каждому вопросу.
  - Банк вопросов расширен в 3 раза (**72 вопроса в 4 категориях**: «Быт», «Романтика», «Весёлые», «Кто из нас…» с автоподстановкой имён Тани и Вани).
- **Морской бой:** сворачиваемый **«Лог выстрелов»** прямо под игровыми полями (последние 10 ваших выстрелов и 10 выстрелов соперника).
- **УНО:** переключатель сортировки карт на руке (**«По цвету» ↔ «По номиналу»**) и выделенная плашка последнего хода соперника.

## `v1.19.0` — Прокачка мини-игр (Волна A): единое лобби, счёт пары, ставки-купоны, реакции, звуки и итоги

- **Единое лобби мини-игр (`GamesLobby.tsx`, `GET /api/games/overview`):**
  - Вверху лобби (и в `/games`, и в «Вместе → Игры») появился блок **«Ждут твоего хода»** с мгновенным переходом в активную партию в 1 тап.
  - Добавлена карточка **«Общий счёт пары»** по всем 5 PvP-играм (за всё время, за текущий месяц, серия побед и мини-счёт на карточке каждой игры).
- **Общие модули для всех 5 игр (`apps/web/src/games/shared/`):**
  - **Единый переключатель звука** (`tv-games-sound`) на все 5 игр + звуковые эффекты для «5 в ряд», «5 букв» и «Викторины».
  - **Живой индикатор партнёра онлайн (`PartnerOnlineBadge`)** внутри активных PvP-партий во всех 5 играх.
  - **Ставки на желание + конвертация в купон** (`GameWagerPicker`, `/claim-wager`) добавлены в PvP-режимы «5 в ряд», «5 букв» и «Викторины» (в дополнение к Морскому бою и УНО).
  - **Быстрые реакции в PvP** (`GameReactionBar`, `/reaction`) и **модалка итогов с реваншем в 1 тап** (`GameSummaryModal`, автосмена первого хода в реванше «5 в ряд») добавлены в «5 в ряд», «5 букв» и «Викторину».

## `v1.18.0` — Шапка УНО и статус партнёра, переходы в операции, защита сдачи в играх и расчёт темпа

- **Мобильная шапка (`MobileShell.tsx`):**
  - Исправлен заголовок маршрута `/games/uno` — теперь в шапке отображается «УНО» вместо «Бюджет».
  - Добавлен живой индикатор присутствия партнёра **«{Имя} в сети»** (через WebSocket presence).
- **Переход из «Аналитики» и «Бюджета» прямо в «Операции» (`TransactionsPage.tsx`, `AnalyticsPage.tsx`, `BudgetPage.tsx`):**
  - «Операции» теперь читают фильтры из URL (`?categoryId=&month=&from=&to=&type=`) и на мобильном показывают компактную плашку активного фильтра с кнопкой сброса в 1 тап.
  - В «Аналитике» нажатие на любую категорию (в структуре расходов/доходов и в Топ-3 «Итогов месяца») открывает список операций именно за выбранный месяц по этой категории.
  - На каждой карточке лимита в «Бюджете» появилась кнопка **«Операции»** (рядом с редактированием лимита).
- **Защита от случайной сдачи в мини-играх (`GomokuGame.tsx`, `WordleGame.tsx`, `QuizGame.tsx`):**
  - Кнопки «Сдаться / Завершить / Отменить» в «5 в ряд», «5 букв» и «Викторине» теперь защищены окном подтверждения `ConfirmDialog` (как в «Морском бое» и «УНО»).
- **Расчёт темпа в «Бюджете» и «Целях» + быстрые чипы взноса (`BudgetPage.tsx`, `GoalsPage.tsx`, `GoalContributionOverlay.tsx`):**
  - В «Бюджете» для текущего месяца при положительном остатке показывается дневной темп **«≈ X ₽/день»** до конца месяца.
  - В «Целях» при заданном сроке (`deadline`) показывается ориентир **«≈ Y ₽/мес»**, а в окне пополнения цели появились чипы быстрых сумм (**`+1 000 ₽`**, **`+5 000 ₽`**, **`+10 000 ₽`**, **`До цели`**) и мини-калькулятор `+`/`−`.

## `v1.17.0` — Полировка, итоги операций, мини-калькулятор, подсказки на Главной и ускорение старта

- **Исправления в «Мы вдвоём → Игры» и актуальный FAQ (`TogetherPage.tsx`, `App.tsx`, `FaqPage.tsx`):**
  - Исправлен баг с бейджем «Ваш ход» во вкладке «Мы вдвоём → Игры»: убран хардкод «Морского боя», каждая из 5 игр получает собственный точный счётчик из `/api/games/attention`.
  - Убрана устаревшая заглушка «Скоро новые игры», а клик по всплывающему тосту хода в УНО теперь открывает прямо нужную партию (`/games/uno?match=...`).
  - Раздел FAQ обновлён под все 5 мини-игр (включая УНО 2.0 и «Партию на желание → Купоны»), свайпы/пресеты в «Идеях для свиданий» и Web Push уведомления.
- **Итоги по выборке и суммы за день в «Операциях» (`apps/api/src/routes/transactions.ts`, `TransactionsPage.tsx`):**
  - `GET /api/transactions` возвращает `summary: { income, expense, net }`, рассчитанный в SQL по **всей** отфильтрованной выборке с соблюдением приватности личных счетов.
  - Над списком отображается компактная строка **«Найдено N · Доходы / Расходы / Итог»**, а в шапке каждого дня в мобильном списке — сумма расходов/доходов за день.
- **Мини-калькулятор чека и повтор операций (`packages/shared/src/money.ts`, `TransactionFormOverlay.tsx`):**
  - В поле суммы поддерживается сложение и вычитание (`350+420`, `1200,50-150`) строго в целых копейках + удобные кнопки **`+`** и **`−`** прямо рядом с полем (цифровая клавиатура на iPhone/Android остаётся быстрой).
  - При открытии любой сохранённой операции появилась кнопка **«Повторить сегодня»** — в 1 тап создаёт новую операцию с теми же данными и сегодняшней датой.
- **Живые мини-подсказки на Главной (`apps/api/src/routes/transactions.ts`, `OverviewPage.tsx`):**
  - `GET /api/overview` возвращает `budgetSummary` за месяц (`0` лишних запросов): если лимиты заданы, на Главной отображается компактная полоска общего прогресса бюджета со ссылкой в «Бюджет».
  - Напоминание о ближайшей «Важной дате» (в пределах 14 дней — годовщина, день рождения, поездка) из уже закэшированного `useTogetherQuery`.
- **Ускорение старта PWA и E2E (`App.tsx`, `e2e/tests/app.spec.ts`):**
  - Второстепенные экраны (`BudgetPage`, `GoalsPage`, `AccountsPage`, `CategoriesPage`, `MorePage`) переведены на `lazy()` — стартовый JS-бандл снизился с **194,11 КБ** до **172,47 КБ gzip** (`−21,64 КБ`), пропало предупреждение Rollup о чанке `>500 КБ`.
  - В Playwright E2E добавлена проверка УНО 2.0 (старт партии с ботом и мобильная вёрстка `360px / 414px` без горизонтального скролла).

## `v1.16.0` — «УНО 2.0»: мульти-сброс цифр, честное «УНО!», веер карт и живой стол

- **Мульти-сброс одинаковых цифр `0–9` любых цветов (`packages/shared/src/games/uno.ts`, `apps/api/src/routes/uno.ts`, `UnoGame.tsx`):**
  - Игрок может сбросить сразу 2–4+ карт с одинаковой цифрой (`0–9`, одного или разных цветов) за один ход, если 1-я карта подходит к сбросу и на столе нет штрафа `+2/+4`. Активным становится цвет **последней** карты в пачке!
  - На телефоне: 1-й тап выбирает карту, одинаковые цифры подсвечиваются значком `+` и собираются в пачку с порядковыми номерами (`1`, `2`, `3`); повторный тап по одной не-wild карте сразу кладёт её, а для пачки появляется кнопка «Положить N карты». `bot_hard` также играет комбо-пачки цифр.
- **Честная механика «УНО!» и поимка (`UnoGame.tsx`, `games-attention.ts`):**
  - Переключатель «Кричать „УНО!“» больше не включается автоматически — когда после хода остаётся 1 карта (даже после комбо-сброса), кнопка пульсирует и требует осознанного нажатия.
  - В `/api/games/attention` добавлено уведомление о возможности поймать соперника на «УНО!» (+2), даже если сейчас формально его ход.
- **Мобильный UX и физика стола (`UnoGame.tsx`, `UnoCard.tsx`, `base.css`):**
  - **Компактный веер руки:** при `6+` картах карты перекрываются (`-space-x-4`), чтобы на экране `360–414px` помещалось 8–10 карт сразу; выбранные карты чисто поднимаются поверх соседей (`z-30`).
  - **Мини-превью вытянутой карты (`drawnCardId`) + автопрокрутка:** вытянутая карта показывается прямо внутри панели «Сыграть сейчас / Оставить и пас» и плавно подсвечивается в руке с бейджем `NEW`.
  - **Синхронизированный реплей бота без спойлеров:** рука игрока замораживается на момент своего хода, а штрафные карты (`+2`/`+4`/`catch`) появляются точно на том шаге реплея (~650 мс), когда бот их выкладывает (`humanPenaltyCount`), с безопасным завершением при сворачивании (`visibilitychange`).
  - **Физические стопки и анимация броска:** колода и сброс получили объёмные нижние слои (под сбросом видны 1–2 предыдущие карты `previousTopCards` без нарушения Zero-Card-Leak) + плавная анимация приземления карты `.animate-card-drop`.
  - **История комбо соперника и справка `?`:** под столом сразу видны все подряд ходы соперника с вашего последнего хода + раскрываемая «История ходов» и кнопка `?` с краткими правилами 1 на 1.

## `v1.15.0` — Новая мини-игра «УНО» (108 карт, «Цепочка +2/+4», «УНО!», бот и «На желание»)

- **Движок и правила УНО (`packages/shared/src/games/uno.ts`, `uno.test.ts`):**
  - Полная стандартная колода из 108 карт, гарантированно честная стартовая цветная цифра `0–9`, автоматическая перетасовка сброса при исчерпании колоды и защита от пустых стопок.
  - Два режима правил в лобби: **Классика** и **Цепочка +2/+4** (`+2` бьётся любым `+2`, `+4` бьётся `+4` с накоплением штрафа).
  - Официальное правило для двоих: **«Реверс ⇄»** работает как **«Пропуск ⊘»** (дополнительный ход).
  - Два уровня бота (**лёгкий** — иногда забывает крикнуть «УНО!», чтобы его можно было поймать на `+2`; **сложный** — бережёт чёрные карты, бьёт спецкартами на финише и чаще ловит на «УНО!»).
- **Серверная часть и Zero-Card-Leak (`apps/api/src/routes/uno.ts`, `games-attention.ts`, `uno.test.ts`):**
  - Строгая серверная санитизация: колода, закрытый сброс и карты соперника никогда не утекают в сетевые ответы.
  - Состояние вытянутой карты (`drawnCardId`) сохраняется на сервере (выбор «Сыграть сейчас или пас» не теряется при сворачивании телефона).
  - Механика **«УНО!»** и **«Поймать (+2)»**, быстрые реплики в PvP, атомарный лимит **1 активной PvP-партии** (`409 Conflict`, боты без ограничений), **«Партия на желание» → 1 тап «Забрать купон»** в «Мы вдвоём» → «Купоны», единый бейдж «Ваш ход» (`/api/games/attention`), WebSocket и Web Push без спойлеров карт.
- **Мобильный стол и интерфейс (`apps/web/src/games/uno/`):**
  - Векторные карты с контрастными цветами для светлой, тёмной и AMOLED-тем, атмосферная подсветка стола в активном цвете, сортировка руки по цветам и защита от случайного сброса (1-й тап выбирает карту + панель «Положить» / 4-цветный пикер + переключатель «Крикну УНО!»; 2-й тап кладёт карту мгновенно).
  - Пошаговый реплей комбо-ходов бота (~650 мс на шаг), опциональные Web Audio звуки, центральная модалка итогов боя со статистикой и получением купона. Ленивый чанк (`12,62 КБ gzip`), **+0 Б** к стартовому JS-бандлу.

## `v1.14.0` — «Морской бой»: единая тетрадная сетка, Drag & Drop, «Партия на желание» и итоги боя

- **Единая тетрадная сетка `11×11` (`apps/web/src/games/battleship/BattleshipBoard.tsx`):**
  - Подписи `А–К`, `1–10` и игровое поле `10×10` теперь живут в одной общей равноклеточной сетке `11×11` без смещения между осями и полем, с продолжением всех горизонтальных линий в правое поле за красной вертикальной линией.
  - Внизу тетрадного листа при игре на желание выводится аккуратная подпись синей ручкой _«На кону: …»_.
- **Перетаскивание кораблей пальцем (`В`, `BattleshipBoard.tsx`, `BattleshipSetup.tsx`):**
  - На экране расстановки добавлен Pointer Events Drag & Drop (`touch-action: none`, `setPointerCapture`) с сохранением точки хвата, мягким прилипанием к краям поля (`К`/`10`), полупрозрачным силуэтом исходного корабля, живой подсветкой валидной/невалидной позиции и тактильной отдачей при смене клетки.
  - Короткий тап (`< 6px`) по-прежнему выделяет корабль, а повторный тап поворачивает его на месте.
- **«Партия на желание» со связкой с «Купонами» (`Г`, `packages/shared/src/games/battleship.ts`, `apps/api/src/routes/battleship.ts`, `BattleshipGame.tsx`):**
  - При создании PvP-партии можно указать желание (до 80 символов) или выбрать из 5 быстрых пресетов («Кофе в постель», «Массаж 20 минут», «Выбор фильма на вечер», «Ужин без готовки», «Десерт на выбор»). Желание приходит в push-приглашении партнёру и видно до подтверждения флота.
  - Новый эндпоинт `POST /api/games/battleship/matches/:id/claim-wager`: победитель в 1 тап нажимает **«Забрать купон»**, что создаёт настоящий купон в «Мы вдвоём» → «Купоны» (`fromUserId: проигравший`, `toUserId: победитель`, авто-подбор иконки, WS-синхронизация и push партнёру). Защищено от повторного забора (`409`), от запроса проигравшим (`403`) и от отменённых партий (`409`).
- **Центральная модалка итогов боя (`Ж`, `apps/web/src/games/battleship/BattleshipSummaryModal.tsx`):**
  - По окончании партии (после завершения реплея бота) и при открытии просмотренной впервые завершённой партии по центру экрана над затемнённым фоном открывается сводка: победа/поражение, ставка и кнопка «Забрать купон» / «Открыть купоны», сравнительная таблица «Вы vs Соперник» (точность `%` и попадания/выстрелы без учёта авто-точек вокруг потопленных, лучшая серия попаданий, потоплено кораблей), бейдж «Первым(ой) потопил(а) 4-палубный», кнопки «Посмотреть поля» и «Реванш».
  - Закрывается по фону, `Esc` и кнопке «Назад» (`useHistoryDismiss`); повторно открывается кнопкой «Итоги» в шапке.
- **Лимит на 1 активную PvP-партию (`apps/api/src/routes/battleship.ts`, `BattleshipGame.tsx`, `BattleshipSetup.tsx`):**
  - Сервер атомарно (в SQLite-транзакции) ограничивает количество одновременных активных партий 1 на 1 одной штукой (`409 Conflict` при попытке создать вторую или реванш при другой активной PvP-партии); матчи с ботами не ограничены.
  - В лобби при активной PvP-партии показывается карточка «Уже идёт партия вдвоём» → «Продолжить партию», а на экране расстановки добавлена кнопка «Отменить партию».

## `v1.13.0` — «Морской бой» на тетрадном листке в клетку

- **Тетрадный листок в клетку (`apps/web/src/games/battleship/BattleshipBoard.tsx`, `apps/web/src/styles/tokens.css`):**
  - Игровое поле (большое поле боя, мини-поле «Мой флот» и экран расстановки) оформлено как школьный листок в клетку с непрерывной сеткой `10×10` (`gap = 0`), чёткой 2px чернильной рамкой, подписями `А–К` / `1–10` синей ручкой и классической вертикальной красной линией полей.
  - Адаптация под все 3 темы (`2Б`): в светлой теме — тёплый белый тетрадный лист с голубой клеткой; в тёмной и AMOLED — мягкий тёмно-синий / графитовый «чертёжный блокнот» со светло-голубыми чернилами без ослепления ночью.
- **Корабли, нарисованные ручкой (`apps/web/src/games/battleship/ShipSvg.tsx`):** диагональная штриховка синей шариковой ручкой с двойным контуром по клеткам для живых кораблей, жёлтая подсветка при выборе на расстановке и красная перекрёстная штриховка с ручными крестиками `✕` при потоплении.
- **Обводка потопленного корабля такими же точками (`BattleshipBoard.tsx`, `BattleshipGame.tsx`):**
  - Промахи и автоматическая обводка вокруг потопленного корабля (`auto: true`) теперь рисуются абсолютно одинаковой чёткой чернильной точкой (`●`) на чистой клетке без серой заливки.
  - Последний выстрел подсвечивается мягким жёлтым «маркером», ручные «Пометки» отображаются полым кружком (`○`) и автоматически очищаются в клетках, закрытых точками после потопления корабля.

## `v1.12.0` — Уведомление о выходе обновления PWA

- **Управляемое обновление Service Worker (`apps/web/vite.config.ts`, `apps/web/src/sw.ts`):** `vite-plugin-pwa` переведён в режим `registerType: 'prompt'` с ручной нативной регистрацией (`updateViaCache: 'none'`) без дополнительных зависимостей и без двойной регистрации. Новый SW скачивает свежий кэш в фоне, ждёт команды `SKIP_WAITING` и активируется атомарно по нажатию «Обновить» (без конфликта старых и новых чанков и с сохранением всех push-подписок).
- **Быстрое обнаружение + страховка (`apps/web/src/lib/appUpdate.ts`, `apps/web/src/hooks/useRealtimeSync.ts`):**
  - Двойная детекция: по состоянию `waiting` у Service Worker и по сравнению вшитой версии `__APP_VERSION__` (из `apps/api/package.json`) с `/api/health`.
  - 3 триггера проверки: мгновенно при реконнекте WebSocket после перезапуска сервера при деплое, при возврате в приложение (`visibilitychange` / `focus` / `online`, троттлинг 45 с) и раз в 15 минут.
  - Защита от зависания на iOS Safari (таймаут-страховка 1,5 с при ожидании `controllerchange`) и защита от зацикливания через `sessionStorage`.
- **Интерфейс (`apps/web/src/components/UpdateBanner.tsx`, `apps/web/src/App.tsx`, `apps/web/src/components/ErrorBoundary.tsx`, `apps/web/src/pages/MorePage.tsx`):**
  - Минималистичная верхняя плашка «Доступно обновление» + кнопка «Обновить» + `×` в едином верхнем стеке уведомлений (с `safe-area-inset-top`, без перекрытия записки и игровых тостов, работает и на экране входа). Скрытие по `×` прячет только текущий релиз и снова покажет плашку при выходе следующего.
  - `ErrorBoundary` также активирует ожидающий SW перед перезагрузкой при ошибке устаревшего чанка.
  - В разделе «Ещё» → «Статус системы» отображается версия приложения и кнопка «Проверить обновления» / «Обновить приложение».

## `v1.11.0` — «Идеи для свиданий» (свайпы вдвоём, банк идей, фильтры и push)

- **Категория «Свидания» (`apps/web/src/components/together/IdeasSection.tsx`, `packages/shared/src/schemas/together.ts`):** добавлена первой и открывается по умолчанию в разделе «Мы вдвоём» → «Идеи» (рядом с «Фильмы», «Места», «Выходные»). Поддерживаются фильтры сценария (`Где`: Дома / В городе / На природе; `Бюджет`: Бесплатно / Недорого / Особенное), которые одновременно фильтруют список, «Рулетку свиданий» и генератор «Подкинь».
- **Двойной режим — свайпы и банк идей (`DateSwipeOverlay.tsx`, `DatePresetsOverlay.tsx`, `packages/shared/src/schemas/date-presets.ts`):**
  - **«Посвайпать вдвоём»:** колода карточек с 2 источниками («Наш список» с неоценёнными идеями, где скрыты автор и голос партнёра для интриги, и «Каталог» из 47 готовых идей на русском), умным выбором вкладки по умолчанию, плавным жестом свайпа с блокировкой вертикального скролла (`|dx| >= |dy|`), кнопками «Не сегодня» / «Хочу!», отменой последнего свайпа (`Undo`) и мгновенным тостом «Оба хотят! ✨» при совпадении.
  - **«Подкинь» + «Каталог»:** быстрая случайная карточка из каталога прямо в списке и полный каталог пресетов с фильтрами и добавлением в 1 тап.
  - **Редактирование, история и быстрый расход:** добавлены редактирование идей через `AdaptiveOverlay`, фиксация даты `doneAt` в архиве «Уже сходили» (миграция `0007_date_ideas.sql`) и кнопка «Расход» для мгновенного перехода в форму операции с заполненным названием свидания.
- **Умная дедупликация и Push-уведомления (`apps/api/src/routes/together.ts`):**
  - Если оба партнёра параллельно добавили одинаковую идею (без учёта регистра/пробелов), дубль не создаётся — голос автоматически ставится на существующую карточку с мгновенным совпадением «Оба хотят! ✨».
  - Push партнёру при добавлении новой идеи для свидания (`tag: idea:new:date`, кулдаун 10 с от спама) и при каждом совпадении (`tag: idea:match:<id>`) с диплинком сразу на `/together?tab=ideas&cat=date`.

## `v1.10.1` — Push-уведомления на быстрые фразы в «Морском бое»

- **Быстрые фразы PvP (`apps/api/src/routes/battleship.ts`):** все быстрые фразы в PvP-партии «Морского боя» теперь отправляют push-уведомление партнёру (`Морской бой` — `Имя: «Фраза»`, категория «Игры»), если у партнёра свёрнуто приложение или заблокирован экран.
- **Защита от спама:** общий `tag` (`game:battleship:reaction:<id>`) заменяет старое уведомление новым в шторке, а 15-секундный кулдаун на матч не даёт заспамить пушами при частых нажатиях (внутри игры фраза по-прежнему обновляется мгновенно).

## `v1.10.0` — Нативные Web Push уведомления (VAPID) для PWA

- **База данных (`apps/api/drizzle/0006_push.sql`, `apps/api/src/db/schema.ts`):** добавлены таблицы `push_subscriptions` (мульти-устройства с привязкой к сессии) и `push_preferences` (5 настраиваемых категорий: `games`, `notesAndCoupons`, `sharedTransactions`, `approvals`, `shopping`).
- **Бэкенд Web Push (`apps/api/src/push/service.ts`, `apps/api/src/routes/push.ts`, `apps/api/src/cli/generate-vapid.ts`):**
  - Эндпоинты `GET /api/push/state`, `POST /api/push/subscriptions`, `DELETE /api/push/subscriptions`, `PATCH /api/push/preferences`, `POST /api/push/test` (с защитой от спама).
  - Строгая SSRF-валидация `endpoint` (только `https://`, без приватных/локальных хостов), таймаут 10 с, автоочистка устаревших подписок (`404`/`410 Gone`) и удаление подписок при `logout` / отзыве сессии.
  - Умное подавление лишних пушей через WebSocket (`visibilitychange`): если партнёр прямо сейчас смотрит в открытое приложение, пуш не отправляется.
  - Информативный формат для общих операций (`Таня · −1 450 ₽ · Продукты`, без комментариев), строгие инварианты приватности (`Decision 1A` для личных счетов, `Zero-Spoiler` для вишлиста, без спойлеров в играх).
- **PWA Service Worker и интерфейс (`apps/web/src/sw.ts`, `apps/web/vite.config.ts`, `apps/web/src/components/PushSettingsCard.tsx`, `apps/web/public/icons/badge-96.png`):**
  - Переход `vite-plugin-pwa` на `injectManifest` с сохранением Workbox precache + SPA `NavigationRoute` (исключая `/api/*`), монохромной иконкой `badge-96.png` для Android, обязательным `showNotification` на каждый push (требование Apple APNs) и плавной навигацией `PUSH_NAVIGATE` по клику.
  - В разделе «Ещё» добавлена карточка «Push-уведомления»: подключение/отключение устройства, iOS-подсказка по установке на экран «Домой», кнопка «Тестовый пуш», 5 переключателей категорий и список подключённых устройств.

## `v1.9.0` — Выбор конкретной карты / счёта на главной странице

- **Селектор счёта в карточке баланса (`apps/web/src/pages/OverviewPage.tsx`):** заголовок карточки баланса стал кликабельным (`Общий баланс ▾` / `Название счёта ▾`) и открывает адаптивную шторку/модалку со списком «Общий баланс» и всех активных общих и личных счетов (с иконками, типом и актуальным остатком по каждой карте), плюс кнопка быстрого возврата «Все счета».
- **Фильтрация всего «Обзора» по выбранному счёту (`GET /api/overview?accountId=...`):** при выборе карты на главной обновляются баланс карточки, доходы и расходы за месяц именно по ней и список «Последние операции» (включая входящие и исходящие переводы), а кнопка добавления операции (`+` / «+ Операция») сразу подставляет выбранную карту.
- **Запоминание выбора (`apps/web/src/store/preferences.ts`):** выбранная карта сохраняется в `localStorage`, сбрасывается при выходе и автоматически откатывается к «Общему балансу», если счёт был удалён или перенесён в архив (с сохранением строгой приватности `1A` для личных счетов).

## `v1.8.2` — Исправления по итогам глубокого код-ревью

- **Мгновенное отключение WebSocket при отзыве сессии (`apps/api/src/realtime/hub.ts`, `apps/api/src/routes/auth.ts`, `apps/web/src/hooks/useRealtimeSync.ts`):** `RealtimeHub` отслеживает `sessionId` каждого подключения и закрывает сокет кодом `4401` при выходе, отзыве устройства, смене пароля или почты; клиент на `4401` сразу обновляет auth-кэш без бесконечных реконнектов.
- **Безопасность и зависимости (`apps/api/package.json`, `packages/shared/package.json`, `apps/api/src/app.ts`, `apps/api/src/lib/rate-limit.ts`):** обновлены `drizzle-orm` (`^0.45.4`) и `zod` (`^4.6.7`) — `pnpm audit --prod` чистый (0 уязвимостей); `trustProxy` сужен до `'loopback'`; в `LoginRateLimiter` добавлен жёсткий лимит ключей (`maxKeys = 5000`) против распределённого перебора; в `@budget/shared` включён `"sideEffects": false` для лучшего tree-shaking.
- **Форма операций (`apps/web/src/components/TransactionFormOverlay.tsx`):** исправлен сброс введённых полей при фоновых WS/focus обновлениях кэша; добавлена корректная поддержка редактирования старых операций с архивными счетами и категориями (с пометкой «архив»).
- **Целостность данных на бэкенде (`apps/api/src/routes/{transactions,categories,finance-plus,together}.ts`):** запрещена привязка партнёра к операции на личном счёте (`400`); `DELETE /api/categories/:id` теперь проверяет использование категории в бюджетах и челленджах (`409` вместо каскадного удаления лимитов); `PATCH /api/challenges/:id` и `PATCH /api/purchases/:id` валидируют `categoryId` (`400` вместо `500`); в `GET /api/together` добавлены безопасные лимиты на исторические завершённые записи (все активные элементы всегда отдаются полностью).
- **Устойчивость фронтенда (`apps/web/src/components/ErrorBoundary.tsx`, `apps/web/src/App.tsx`, `apps/web/src/components/FridgeNoteBanner.tsx`):** добавлен `ErrorBoundary` с автоперезагрузкой при устаревшем lazy-чанке после деплоя; зелёная записка и тосты игр/купонов объединены в единый вертикальный стек без перекрытия; мемоизирован фильтр купонов в `App.tsx`.

## `v1.8.1` — Защита мини-игр от подвисания ходов

- **Таймаут запросов (`apps/web/src/lib/api.ts`):** добавлен `AbortController` с таймаутом 12 секунд и понятными сообщениями при обрыве мобильной сети — мутация хода больше не может зависнуть бесконечно и заблокировать игровое поле.
- **Синхронизация после реконнекта WebSocket (`apps/web/src/hooks/useRealtimeSync.ts`):** при переподключении сокета автоматически инвалидируется кэш игр и данных, чтобы не терялись ходы партнёра, сделанные во время кратковременного обрыва связи.
- **Умный fallback-опрос (polling) + кнопка обновления:** в «Морском бое», «5 в ряд», «5 букв» и Викторине, пока игрок ждёт партнёра в PvP (или если WS временно оффлайн), состояние автоматически подтягивается каждые 3,5–4 секунды (только при открытой вкладке) + добавлена кнопка «Обновить».
- **Мгновенный отклик и надёжный реплей бота:** в «5 в ряд», «5 букв» и Викторине кэш доски обновляется сразу из ответа мутации (`setQueryData`) без ожидания повторного `GET`; в «Морском бое» добавлен спиннер отправки выстрела, кнопка «Пропустить» для ответного залпа бота, автосброс анимации при выходе из фона, починены пометки во время хода соперника и убран лишний запрос при клике по уже простреленной клетке; при сетевой ошибке ход автоматически ресинхронизируется с сервером.
- **Атомарность ходов на сервере (`apps/api/src/routes/{battleship,gomoku,wordle,quiz}.ts`):** ходы в «5 в ряд», «5 букв» и Викторине обёрнуты в SQLite-транзакции (`db.transaction`), а в «Морском бое» усилена защита цикла бота, чтобы ход никогда не мог остаться у бота.

## `v1.8.0` — Усиление защиты (Уровень 1 «Тихая броня»)

- **Умный rate-limit и защита от утечки email по времени:** попытки входа теперь ограничиваются одновременно по IP (5/15 мин), по конкретному email (5/15 мин — защита от перебора с разных IP) и глобально (20/15 мин); для несуществующих email выполняется фиктивная проверка Argon2id; добавлен лимит попыток ввода пароля при смене почты/пароля (5/15 мин), а смена почты теперь автоматически разлогинивает остальные устройства.
- **Строгая проверка `Origin` в production:** все изменяющие запросы (`POST`/`PUT`/`PATCH`/`DELETE`) и WebSocket `/api/ws` проверяют `Origin` на соответствие `APP_ORIGIN` (иначе `403`).
- **Запрет индексации поисковиками:** добавлен `robots.txt` (`Disallow: /`), `<meta name="robots" content="noindex, nofollow" />` и заголовок `X-Robots-Tag: noindex, nofollow` на API и в `infra/Caddyfile`.
- **Список активных устройств (`GET /api/auth/sessions`, `DELETE /api/auth/sessions/:id`):** в разделе «Ещё» появился блок «Активные устройства» с отображением устройства/браузера, времени последней активности, пометкой «Это устройство» и кнопкой завершения любой другой сессии.

## `v1.7.1` — Убран блок «Вдвоём» с главного экрана («Обзор»)

- С главного экрана «Обзор» (`OverviewPage.tsx`) полностью удалён виджет «Вдвоём» (`TogetherOverviewWidget.tsx`). Раздел «Вдвоём» по-прежнему доступен через отдельную вкладку нижней навигации / бокового меню, а записки на холодильник показываются плавающей зелёной плашкой сверху.

## `v1.7.0` — Смена почты, FAQ, зелёная плашка записки, чистый логин и брендинг «Бюджет»

- **Смена почты (`POST /api/profile/email`):** в разделе «Ещё / Профиль» появилась форма смены email с подтверждением текущим паролем и проверкой уникальности.
- **Раздел FAQ (`/faq`):** страница частых вопросов с поиском и аккордеоном по всем функциям приложения (ссылка в «Ещё» и в боковом меню на ПК).
- **Записка на холодильник:** убрана с экрана «Обзор»; вместо этого при появлении новой записки сверху отображается зелёная плашка с текстом (`FridgeNoteBanner`), которую можно закрыть нажатием или свайпом (влево/вправо/вверх).
- **Минималистичная страница входа (`/login`):** убрана вся лишняя информация, оставлены только поля авторизации и кнопка входа.
- **Название и иконка:** приложение переименовано просто в **«Бюджет»** (`index.html`, PWA-манифест, сайдбар), а все иконки PWA и `favicon.svg` обновлены на минималистичный кошелёк (`scripts/generate-icons.mjs`).

## `v1.6.0` — Новые мини-игры для двоих (Волна 4): «5 букв», «5 в ряд» и Викторина

- Все 3 новые игры работают через модульный `GameModule` (`React.lazy` чанки, без увеличения стартового JS) и существующую таблицу `game_matches` (без миграции БД), с единым live-бейджем и уведомлением `GET /api/games/attention` для всех 4 игр.
- **«5 букв» (`/games/wordle`):** Wordle на русском — загадывайте 5-буквенные слова партнёру (с опциональной подсказкой и строгой защитой от утечки слова до финала), играйте в «Слово дня» или случайные слова из словаря (370+ слов) с экранной и физической русской клавиатурой.
- **«5 в ряд» (`/games/gomoku`):** Гомоку 15×15 онлайн друг с другом или против умного бота (лёгкий / средний / сложный), подсветка последнего хода и победной пятёрки, удобный режим подтверждения хода в 2 тапа для телефона.
- **Викторина «Насколько хорошо ты меня знаешь» (`/games/quiz`):** конструктор раунда из 3–7 вопросов с готовым банком из 24 вопросов для пары, строгая защита от спойлеров ответов до сдачи, экран результатов с вердиктом и разбором каждого вопроса.

## `v1.5.0` — Совместные фин-фишки (Волна 3): «Хочу купить», Челленджи месяца и Итоги месяца (мини-Wrapped)

- Добавлена миграция `0005_finance_wave3.sql` (`planned_purchases`, `planned_purchase_votes`, `monthly_challenges`) и API `/api/challenges*`, `/api/purchases*`.
- **«Хочу купить» (вкладка на `/budget`):** совместное обсуждение планируемых покупок, голосование «За / Подумаем», автоматический статус «Согласовано вдвоём», перевод в расходы с автоподстановкой суммы и категории, перенос в «Цели накоплений» в 1 клик.
- **Челленджи месяца (вкладка на `/budget`):** лимит по категории, лимит общих расходов или цель экономии за месяц с 4 быстрыми шаблонами и живым автопрогрессом строго по общим счетам (с полным соблюдением приватности `1A`).
- **Итоги месяца · Мини-Wrapped (на `/analytics`):** карточка итогов за любой выбранный месяц — топ-3 категории расходов, сколько сэкономили, кто сколько операций записал, самая крупная трата, статус челленджей и счёт пары в мини-играх за этот месяц.

## `v1.4.0` — Раздел «Мы вдвоём» (Волна 2): Вишлист с тайной бронью, Идеи + Рулетка и Купоны желаний

- Добавлена миграция `0004_together_wave2.sql` (`wishlist_items`, `idea_items`, `idea_votes`, `coupons`) и эндпоинты `/api/together/{wishlist,ideas,coupons}*`.
- **Вишлист друг для друга (Zero-Spoiler Guarantee):** у каждого свой список желаний с примерной ценой, безопасной ссылкой (`http/https`) и заметкой; партнёр может тайно нажать **«Беру на себя»** — бронь **никогда** не отдаётся владельцу списка в API и не шлёт ему WS-событие.
- **Копилка идей + Рулетка («Фильмы», «Места», «Выходные»):** совместное голосование «Хочу / Не сегодня», подсветка **«Совпадение · оба хотят!»** и анимированная кнопка **«Выбрать случайно»** (по всем вариантам или только по совпадениям).
- **Купоны желаний:** личный банк купонов (6 быстрых пресетов + свои варианты), активация получателем, мгновенный live-тост и бейдж дарителю «Купон ждёт исполнения», отметка «Исполнено».

## `v1.3.0` — Раздел «Мы вдвоём» (Волна 1): Записка на холодильник, Список покупок и Важные даты

- Добавлена миграция `0003_together.sql` (`fridge_notes`, `shopping_items`, `important_dates`) и REST + WebSocket (`together`) синхронизация `/api/together*`.
- **Записка на холодильник:** публикация короткого сообщения партнёру (до 300 символов), реакция-сердечко в 1 тап, история прошлых записок.
- **Общий список покупок в реальном времени:** быстрый ввод с опциональным количеством, оптимистичное вычёркивание в магазине, очистка купленного и кнопка **«Записать в расходы»** (открывает форму расхода с категорией «Продукты» и списком товаров в комментарии).
- **Важные даты и счётчики:** счётчик «Сколько дней вместе» с обратным отсчётом до следующей годовщины + события с обратным отсчётом и ежегодным повторением.
- **Компактный виджет на «Обзоре»:** показывает актуальную записку (с сердечком и быстрым редактированием), ближайшую дату и счётчик некупленных покупок; умеет сворачиваться.
- **Навигация:** 4-я вкладка нижней панели на телефоне стала **«Вдвоём»** (`/together` — внутри Записка, Покупки, Даты и Игры с бейджем активного хода); на компьютере добавлен пункт «Вдвоём» в боковое меню.

## `v1.2.2` — Главный экран: убран блок «Счета»

- С главного экрана («Обзор», `/`) удалена карточка списка счетов; на экране остались показатели баланса/доходов/расходов и карточка «Последние операции» на всю ширину.
- Раздел «Счета» (`/accounts`) по-прежнему доступен через меню «Ещё» на телефоне и боковую панель на компьютере.

## `v1.2.1` — «Морской бой»: реалистичные SVG-корабли, чёткая обводка потопленных и спокойные вкладки

- Отключено принудительное переключение вкладок «Соперник / Мой флот» на мобильном при смене хода; вместо резкого прыжка на вкладке «Соперник» появляется спокойная точка-индикатор вашего хода.
- Добавлены реалистичные векторные модели всех 4 классов кораблей (`ShipSvg.tsx`: 4-палубный линкор, 3-палубный крейсер, 2-палубный эсминец, 1-палубный катер, вид сверху) с точным совпадением по сетке 10×10, поддержкой горизонтальной/вертикальной ориентации и всех 4 тем.
- Вокруг каждого уничтоженного корабля добавлена отчётливая двойная контрастная обводка и более чёткие точки ореола авто-промаха.

## `v1.2.0` — «Морской бой 2.0» (мобильный UX, расстановка, PvP, доска, сложный бот и «Залп»)

- **Геймплей на мобильных:** трекер оставшихся кораблей по размерам (`4×1, 3×2, 2×3, 1×4`), мини-карта «Мой флот» прямо под полем соперника, пошаговая анимация серии выстрелов бота + синтезированные WebAudio-звуки (с переключателем вкл/выкл).
- **Расстановка флота:** выделение корабля на доске с поворотом прямо на месте (и умным сдвигом от края), перенос тапом по свободной клетке, пресеты «Случайно», «По краям» и «Прошлая».
- **PvP-опыт:** бейдж активных ходов на вкладке «Игры» в мобильной и десктопной навигации + всплывающий тост «Ваш ход в Морском бое — Перейти», реванш в 1 клик (`POST /rematch`), быстрые текстовые фразы (`POST /reaction`), расширенная статистика пары (счёт, серия побед, лучшая точность %, быстрая победа).
- **Визуальная полировка:** визуально связные корпуса многопалубных кораблей, координаты (`А1`–`К10`) в тексте и ленте последних выстрелов, локальные пометки («Карандаш») на поле соперника.
- **Сложность и режимы:** добавлен вероятностный бот «Сложный» (`bot_hard`, тепловая карта плотности без утечки координат) и режим «Залповый огонь» (`salvo` — количество выстрелов за ход равно числу живых кораблей).

## `v1.1.0` — Мобильная плавающая кнопка «+» (FAB Speed Dial)

- В `MobileShell` центральная кнопка «+» заменена на кораллово-красную круглую плавающую кнопку `QuickAddFab` справа снизу над навигацией.
- По нажатию кнопка поворачивается в «×», фон мягко затемняется и раскрывается speed-dial меню из 3 пунктов (`Перевод`, `Доход`, `Расход`), каждый открывает форму сразу на выбранной вкладке.
- Поддерживаются все 4 темы (`light`/`dark`/`system`/`amoled`), тактильный отклик, закрытие кнопкой/жестом «Назад» на Android через History API и автоматическое скрытие на экранах мини-игр (`/games*`).
- Нижняя панель навигации стала просторнее — 5 равных вкладок (`Обзор`, `Операции`, `Бюджет`, `Игры`, `Ещё`).
- Обновлены Playwright E2E-тесты для проверки раскрытия speed-dial меню и выбора «Расход» на iPhone 11 WebKit и Android Galaxy A55 Chromium.

## `v1.0.0` — Этап 6: финализация, E2E и эксплуатация

- Добавлен пакет `e2e/` (`@budget/e2e`): Playwright E2E-тесты на 3 профилях (`iphone-11` WebKit `414×896`, `android-a55` Chromium `412×915` + проверки переполнения `360/390/414 px`, `desktop` Chromium `1280×720`) с автономным стендом `e2e/start-e2e-server.mjs`.
- Playwright E2E встроен обязательным гейтом в `.github/workflows/deploy.yml` перед деплоем на VPS; триггер CI расширен до `main` и `arena/**` (Вариант А).
- Проведён финальный аудит PWA, безопасности, бандла (`162,25 КБ gzip`), мобильного UX и WAL-бэкапов (`infra/backup.sh`).
- Подготовлена эксплуатационная документация (`README.md`) и система передачи контекста агентам (`AGENTS.md`, `docs/{STATUS,HANDOVER,MASTER_PROMPT,CHANGELOG}.md`).

## `v0.4.0` — Этап 5: модульные мини-игры и «Морской бой»

- Введена модульная архитектура `GameModule` (`apps/web/src/games/{types,registry}.ts`, ленивая загрузка).
- Добавлена миграция `0002_games.sql` (`game_matches`).
- Реализован server-authoritative «Морской бой» 10×10: валидация расстановки, бот `easy` и `medium` (шахматный поиск + добивание), онлайн PvP по `/api/ws`, сохранение партии при сворачивании iPhone.
- Добавлены unit- и интеграционные тесты, включая автоматическую проверку нулевой утечки координат непотопленных кораблей соперника.

## `v0.3.0` — Этап 4: бюджеты, цели, аналитика и Realtime WebSocket

- Добавлена миграция `0001_budgets_goals.sql` (`budgets`, `goals`, `goal_contributions`).
- Реализованы месячные бюджеты с индикацией `<80%` / `80–100%` / `>100%`.
- Реализованы независимые цели накоплений (`2A`) с историей пополнений/снятий и автором.
- Добавлена ленивая страница аналитики (`Chart.js`: доходы vs расходы, структура по категориям, 6-месячная динамика).
- Реализован `RealtimeHub` на `/api/ws` (presence, события мутаций, устойчивый реконнект после сна iOS).

## `v0.2.x` — Этапы 2–3: ядро Backend и UI бюджета

- Миграция `0000_core.sql` (`users`, `sessions`, `accounts`, `categories`, `transactions`), кастомная SQLite-функция `ru_lower`.
- Аутентификация на `@node-rs/argon2`, 30-дневные cookie-сессии (в БД хранится SHA-256 хеш), rate limit `5/15 мин`, CLI `pnpm run user:create` с лимитом 2 пользователя.
- Полный CRUD счетов (общие и личные `1A`), категорий (дефолты РФ + кастомные), операций (с атомарным пересчётом балансов и переводами) и обзора.
- Адаптивные оболочки `MobileShell` (нижняя навигация, bottom sheets, Android Back) и `DesktopShell` (сайдбар, таблицы, модальные окна, хоткеи).

## `v0.1.0` — Этапы 0, S, 1: архитектура, VPS, каркас PWA и CI/CD

- Зафиксированы архитектурные решения (`1A`, `2A`, `3A`, `4`).
- Подготовлен VPS (Ubuntu, Caddy + TLS + строгий CSP с SHA-256 хешем, `systemd`, `infra/backup.sh`, `infra/setup.sh`, `infra/deploy.sh`, GitHub Actions).
- Собран монорепозиторий `pnpm`, self-hosted Inter woff2, PWA-иконки, темы `light`/`dark`/`system`/`amoled` без FOUC и `scripts/check-csp-hash.mjs`.
