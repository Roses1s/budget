# Эстафета — незакрытая задача

Открытых незавершённых задач нет.

## Последняя завершённая работа

- **Релиз:** `v1.23.0` на ветке `arena/0e8131d0-budget` (база: `174265f5e267ae3df6113c35f1385fd2d00434aa` из `arena/b3cf3be5-budget`).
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
