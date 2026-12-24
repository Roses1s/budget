# Настройка сервера (`tanyavanya.ru`)

Инструкция рассчитана на **Windows (PowerShell)** и чистый VPS **Ubuntu 26.04 LTS** (`193.232.90.237`, 1 vCPU, 2 ГБ RAM, 10 ГБ NVMe).

> **Безопасность:** пароль `root` вы вводите только сами на Шаге 2. После Шага 5 вход под `root` и вход по паролю полностью отключаются — работа ведётся только под пользователем `deploy` по SSH-ключу.

---

## Почему Node.js ставится официальным бинарником (а не через NodeSource)

Сторонние apt-репозитории вроде NodeSource нередко добавляют поддержку новых LTS-релизов Ubuntu (включая 26.04) с задержкой. Поэтому `infra/setup.sh` скачивает официальный архив **Node.js 22 LTS** напрямую с `nodejs.org`, проверяет его контрольную сумму `SHA-256` и включает `corepack` (`pnpm`). Это не зависит от кодового имени Ubuntu и легко повторяется идемпотентно.

Для Caddy используется официальный репозиторий Cloudsmith (`debian any-version main`, независимый от версии Ubuntu) с автоматическим fallback на пакет Ubuntu.

---

## Шаг 0. Проверка DNS (локально в PowerShell)

Убедитесь, что обе A-записи указывают на `193.232.90.237` (это обязательно до запуска Caddy, иначе Let's Encrypt не выпустит сертификат):

```powershell
nslookup tanyavanya.ru
nslookup www.tanyavanya.ru
```

Ожидаемый адрес в обоих ответах: `193.232.90.237`.

---

## Шаг 1. Создание SSH-ключа на Windows (PowerShell)

Если у вас ещё нет отдельного ключа для этого сервера, создайте `ed25519`-ключ:

```powershell
mkdir "$env:USERPROFILE\.ssh" -Force | Out-Null
ssh-keygen -t ed25519 -C "tanyavanya-deploy" -f "$env:USERPROFILE\.ssh\tanyavanya_ed25519"
```

_(Можно задать passphrase для дополнительной защиты или оставить пустым, нажав Enter.)_

Выведите публичный ключ и скопируйте его целиком (строку вида `ssh-ed25519 AAAA... tanyavanya-deploy`):

```powershell
Get-Content "$env:USERPROFILE\.ssh\tanyavanya_ed25519.pub"
```

---

## Шаг 2. Первый вход под `root` и создание пользователя `deploy`

Подключитесь к серверу в **Окне №1 PowerShell** (введите пароль `root`, когда спросит):

```powershell
ssh root@193.232.90.237
```

На сервере выполните команды (подставьте **ваш публичный ключ** вместо `ВСТАВЬТЕ_СЮДА_ПУБЛИЧНЫЙ_КЛЮЧ`):

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
passwd deploy
```

> Задайте надёжный пароль для `deploy` — он нужен **только** для `sudo` на сервере (вход по SSH будет идти по ключу).

Добавьте ваш публичный SSH-ключ пользователю `deploy`:

```bash
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
cat <<'EOF' > /home/deploy/.ssh/authorized_keys
ВСТАВЬТЕ_СЮДА_ПУБЛИЧНЫЙ_КЛЮЧ
EOF
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
```

**Не закрывайте Окно №1 (`root`) до завершения Шага 3!**

---

## Шаг 3. Проверка входа по ключу во втором окне PowerShell

Откройте **Окно №2 PowerShell** на Windows. Добавьте удобный алиас `tanyavanya` в `~/.ssh/config`:

```powershell
@"

Host tanyavanya
    HostName 193.232.90.237
    User deploy
    IdentityFile ~/.ssh/tanyavanya_ed25519
    IdentitiesOnly yes
"@ | Add-Content -Path "$env:USERPROFILE\.ssh\config" -Encoding Ascii
```

Проверьте вход по ключу (пароль для SSH не должен спрашиваться):

```powershell
ssh tanyavanya
```

Внутри сессии проверьте `sudo` (введите пароль пользователя `deploy`, заданный на Шаге 2):

```bash
sudo whoami
```

Ожидаемый вывод: `root`. Только после этого можно закрыть **Окно №1 (`root`)**.

---

## Шаг 4. Копирование `infra/` и запуск `setup.sh`

В **новом окне PowerShell** из корня репозитория `budget` скопируйте каталог `infra` на сервер:

```powershell
scp -r .\infra tanyavanya:~/infra
```

Подключитесь к серверу (`ssh tanyavanya`) и запустите базовую настройку (`sed` на всякий случай убирает возможные Windows-переносы строк `CRLF`):

```bash
sed -i 's/\r$//' ~/infra/setup.sh ~/infra/backup.sh
sudo bash ~/infra/setup.sh
```

Скрипт идемпотентен (безопасно запускать повторно) и выполнит:

1. `apt update && upgrade`, часовой пояс `Europe/Moscow`, установку `curl git ufw fail2ban sqlite3 rsync unattended-upgrades cron build-essential python3`.
2. Создание системного пользователя `budget` (`nologin`) и добавление `deploy` в группу `budget` (для чтения бэкапов по `scp`).
3. Swap 2 ГБ (`/swapfile`), `vm.swappiness=10`, лимит `journald` 100 МБ.
4. UFW: открыты `22/tcp`, `80/tcp`, `443/tcp`, `443/udp` (`OpenSSH` разрешается до `ufw enable`).
5. `fail2ban` для `sshd` (backend `systemd`) и `unattended-upgrades`.
6. Node.js 22 LTS (официальный бинарник с проверкой SHA-256) + `corepack`/`pnpm`.
7. Caddy с автоматическим HTTPS, заголовками безопасности, CSP и редиректом `www` → основной домен.
8. Каталоги `/opt/tanyavanya/{web,api,data,backups}`, `/opt/tanyavanya/.env` (`600`, `budget`), `tanyavanya.service`, `backup.sh` и cron в 04:00 под `budget`.

---

## Шаг 5. Защита SSH (отключение `root` и паролей)

Убедитесь, что `ssh tanyavanya` работает по ключу, и выполните на сервере:

```bash
sudo bash ~/infra/setup.sh --harden-ssh
```

Скрипт проверит наличие ключа в `/home/deploy/.ssh/authorized_keys`, создаст `/etc/ssh/sshd_config.d/00-hardening.conf` (`PermitRootLogin no`, `PasswordAuthentication no`, `MaxAuthTries 3`), проверит конфиг командой `sshd -t` и только затем перезагрузит `ssh`.

**Не закрывая текущую сессию**, проверьте в новом окне PowerShell:

1. `ssh tanyavanya` — должно пустить по ключу.
2. `ssh root@193.232.90.237` — должно отказать (`Permission denied (publickey)`).

---

## Шаг 6. Финальная проверка

На сервере (`ssh tanyavanya`):

```bash
sudo ufw status
systemctl status tanyavanya caddy --no-pager
sudo fail2ban-client status sshd
sudo -u budget crontab -l
free -h
df -h
```

С локального ПК (PowerShell, через `curl.exe` — не PowerShell-алиас `curl`) или прямо с сервера (`curl`):

```bash
curl -I https://tanyavanya.ru
curl -I https://www.tanyavanya.ru
curl -s https://tanyavanya.ru/api/health
curl -s -i https://tanyavanya.ru/api/nonexistent
```

Критерии успеха:

- `https://tanyavanya.ru` возвращает `HTTP/2 200` (или `HTTP/3 200`) с заголовками `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`.
- `https://www.tanyavanya.ru` возвращает `301` на `https://tanyavanya.ru/`.
- `/api/health` возвращает `200` и JSON `{"status":"ok","stage":"bootstrap",...}` (на чистой заготовке до деплоя; после выкатки приложения — `{"status":"ok","version":"1.22.0","stage":"mvp"}`).
- `/api/nonexistent` возвращает `404` и JSON `{"error":"Not Found"}` (не HTML).
- `tanyavanya` и `caddy` в статусе `active (running)`, `swap` = `2.0Gi`, `ufw` = `active`.

---

## Скачивание бэкапов на Windows через `scp`

Бэкапы SQLite создаются ежедневно в **04:00 (Europe/Moscow)** в `/opt/tanyavanya/backups/` (хранятся 14 последних архивов `.sqlite.gz`).

Скачать все актуальные бэкапы на ПК (PowerShell):

```powershell
mkdir .\backups -Force | Out-Null
scp "tanyavanya:/opt/tanyavanya/backups/budget-*.sqlite.gz" .\backups\
```

Проверить работу `backup.sh` вручную на сервере (после создания БД при первом запуске/миграции):

```bash
sudo -u budget /opt/tanyavanya/backup.sh
ls -lh /opt/tanyavanya/backups/
```

---

## Деплой через GitHub Actions и ручной `deploy.sh`

Основной способ выкатки — автоматический деплой через `.github/workflows/deploy.yml` (секрет `VPS_SSH_KEY` обязателен; `VPS_HOST_KEY` опционален — если не задан, CI использует `ssh-keyscan`). `infra/deploy.sh` обновляет релизы API и статики SPA, переключает симлинк `/opt/tanyavanya/releases/current`, запускает `/opt/tanyavanya/run-migrate.sh` и перезапускает `tanyavanya.service`, но **не перезаписывает** `/etc/caddy/Caddyfile`, `/opt/tanyavanya/.env`, `/opt/tanyavanya/backup.sh` и `/etc/systemd/system/tanyavanya.service`.

При необходимости `infra/deploy.sh` можно запустить вручную из WSL2 (Ubuntu) или Git Bash (с установленными `rsync`, Node.js 22 и `pnpm`).
