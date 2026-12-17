# Эстафета — незакрытая задача

На текущий момент **незакрытых задач нет** — все 3 этапа согласованного плана прокачки раздела мини-игр (Волны 1 и 2: `v1.24.0`, `v1.25.0`, `v1.26.0`) полностью выполнены, проверены и задеплоены.

## Последняя завершённая работа

- **Релиз:** `v1.26.0` на ветке `arena/0e8131d0-budget` (база: `174265f5e267ae3df6113c35f1385fd2d00434aa` из `arena/b3cf3be5-budget`).
- **Мини-игры, Волна 2Б (`v1.26.0`, миграция `0013_quiz_custom_questions.sql`):**
  - Викторина: подбор без повторов (`usedPrompts` + `pickFreshQuizTemplates`), идемпотентный реванш `POST /api/games/quiz/matches/:id/rematch` со сбросом `wager: null`, кнопка «Блиц: Кто из нас?» (`sync` + 5 свежих `who`), банк «Наши вопросы» (`GET/POST/DELETE /api/games/quiz/custom-questions`, лимит 100, дубли `409`, удаление только своих `403`).
  - Морской бой: скорость бота `1×`/`2×` (`localStorage`), 3 пресета расстановки («По краям», «Углы», «Центр»), анимация попадания/потопления (`prefers-reduced-motion`), перевод выбора желания на `GameWagerPicker`.
  - 5 в ряд: масштаб доски `1×`/`1.5×` для `15×15` с плавной прокруткой и 3 темы доски («Классика», «Дерево», AMOLED «Ночь» `#000000`). Итого **172/172 Vitest**.
- **Мини-игры, Волна 2А (`v1.25.0`):** своя короткая фраза в реакциях (до 80 символов) во всех 4 играх (`GameReactionBar` + поповер УНО), индикатор «За этим столом» через WS `view` (`partnerMatchKey`), умные live-тосты по полному списку `pendingItems` (глушат только текущий открытый матч/лобби), скрытие `FridgeNoteBanner` во всех открытых партиях, CSS-конфетти `VictoryConfetti` (`prefers-reduced-motion`) и личный счёт `HeadToHeadBadge` в `GameSummaryModal` и `BattleshipSummaryModal`, единые склонения (`format.ts`), `POST /api/games/:slug/bot-matches/cleanup` + `CleanupBotMatchesButton` в УНО, Морском бое и «5 в ряд». Итого **169/169 Vitest**.
- **Мини-игры, Волна 1 (`v1.24.0`):** `waitingItems` + `unclaimedPrizes` + `wager` в `GET /api/games/attention`, `POST /api/games/:slug/matches/:id/nudge` (cooldown 3 ч в `stateJson.lastNudgeAt` без изменения `updatedAt`, тихие часы `21:00–09:00 МСК`), `GET /api/games/history` (лента 20 с фильтрами, Кубок месяца, рекорды, 12 достижений), обновлённый `GamesLobby` и ленивые `GamesStatsOverlay` / `GamesRouletteOverlay`. Итого **164/164 Vitest**.
- **УНО (`v1.23.0`):** выполнены 10 улучшений (Блоки A и B, без изменений БД/API): скрытие `FridgeNoteBanner` за открытым столом УНО, `useHistoryDismiss` + `Escape` для колеса/правил/поповеров стола, сохранение `sortMode` в `localStorage`, склонение счётчиков карт (`formatCardCount`) и уточнение правил комбо (`0–9`), кнопка «Сказать «УНО!»» в колесе выбора цвета при 1 остающейся карте, переключение итогового цвета комбо на полоске комбо, «умный» первый тап по неподходящей цифровой карте (подбор стартовой пары без автоброска), скорость бота `1×`/`2×` в меню `⋮` (`localStorage`), AMOLED-тема стола «Ночь» (`#000000`), скрытие кнопки «На весь экран» без `fullscreenEnabled` и в PWA `standalone` (`isStandalonePwa`). Итого **159/159 Vitest**.
- **УНО (`v1.22.1`):** добавлена компактная полоска-подсказка комбо с кнопкой `+ Все (N)` и индикатором итогового цвета над панелью руки; в режиме `stack` разрешено класть `+4` поверх `+2` (обратно `+2` на `+4` запрещено), уточнена подсказка на столе, добавлены unit/API-тесты (`156/156` Vitest).
- **Завершён полный 8-батчевый цикл рефакторинга и hardening (`v1.21.2`–`v1.22.0`):** см. `docs/CHANGELOG.md` и актуальное состояние в `docs/STATUS.md`.
- **Синхронизация VPS и GitHub Secrets (17.12.2026):** обновлены `/etc/caddy/Caddyfile` (`root:root 644`, заголовки на `www`-редирект, `caddy validate` + `reload`), `/opt/tanyavanya/backup.sh` (`root:budget 750`, чтение `.env` + `PRAGMA integrity_check`), выровнены права `/opt/tanyavanya/backups/` (`750`) и всех архивов + `backup.log` (`budget:budget 640`), добавлен `/opt/tanyavanya/backup.sh` в `/etc/sudoers.d/deploy-tanyavanya` (`root:root 440`, проверен `sudo -n` после `sudo -k`), добавлен секрет `VPS_HOST_KEY` в GitHub Actions (проверен перезапуском workflow `#77`, run `50052749974`, без fallback на `ssh-keyscan`). Резервные копии `.bak.*` оставлены рядом (`/etc/caddy/`, `/opt/tanyavanya/`) и в `~/vps-bak/` (для `sudoers`).

## Постоянные соглашения заказчика (не менять без запроса)

1. В `infra/deploy.sh` `/opt/tanyavanya/run-migrate.sh` запускается строго **после** переключения симлинка `current`; отказ `sudo -n` на `backup.sh` логируется предупреждением и не роняет деплой.
2. В `.github/workflows/deploy.yml` секрет `VPS_HOST_KEY` строго опционален (fallback на `ssh-keyscan`).
3. Пользователь `deploy` на VPS остаётся в группе `sudo`.
4. Логика `tv-biometric-configured-v1`, `residentKey: 'preferred'` и удаление passkey (`DELETE /api/auth/passkeys/:id`) без повторного ввода пароля сохраняются без изменений.
5. Желание на кону (`wager`) при реванше сбрасывается в `null` единообразно во всех играх.
