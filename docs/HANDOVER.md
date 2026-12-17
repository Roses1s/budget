# Эстафета — незакрытая задача

Открытых незавершённых задач нет.

## Последняя завершённая работа

- **Релиз:** `v1.22.0` на ветке `arena/0e8131d0-budget` (база: `174265f5e267ae3df6113c35f1385fd2d00434aa` из `arena/b3cf3be5-budget`).
- **Завершён полный 8-батчевый цикл рефакторинга и hardening (`v1.21.2`–`v1.22.0`):** см. `docs/CHANGELOG.md` и актуальное состояние в `docs/STATUS.md`.
- **Опциональные ручные действия на VPS (не выполняются автоматически через `deploy.sh`):**
  - При желании обновить `/opt/tanyavanya/backup.sh` из `infra/backup.sh` (чтение `.env`, проверка `integrity_check`, ненулевой exit при отсутствии БД) и выдать `deploy` право `sudo -n` на него в `/etc/sudoers.d/deploy-tanyavanya` (или задать секрет `VPS_HOST_KEY` в GitHub Actions вместо fallback на `ssh-keyscan`).
  - При желании синхронизировать `/etc/caddy/Caddyfile` с `infra/Caddyfile` (добавлены заголовки `HSTS`, `X-Robots-Tag`, `-Server` на `www`-редирект).

## Постоянные соглашения заказчика (не менять без запроса)

1. В `infra/deploy.sh` `/opt/tanyavanya/run-migrate.sh` запускается строго **после** переключения симлинка `current`; отказ `sudo -n` на `backup.sh` логируется предупреждением и не роняет деплой.
2. В `.github/workflows/deploy.yml` секрет `VPS_HOST_KEY` строго опционален (fallback на `ssh-keyscan`).
3. Пользователь `deploy` на VPS остаётся в группе `sudo`.
4. Логика `tv-biometric-configured-v1`, `residentKey: 'preferred'` и удаление passkey (`DELETE /api/auth/passkeys/:id`) без повторного ввода пароля сохраняются без изменений.
5. Желание на кону (`wager`) при реванше сбрасывается в `null` единообразно во всех играх.
