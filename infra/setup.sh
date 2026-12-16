#!/usr/bin/env bash
# Idempotent setup script for TanyaVanya VPS (Ubuntu 26.04 LTS)
# Usage:
#   sudo bash infra/setup.sh              # Full server setup (safe: does NOT disable SSH passwords yet)
#   sudo bash infra/setup.sh --harden-ssh # Apply SSH hardening AFTER verifying key login as 'deploy'
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="/opt/tanyavanya"
DEPLOY_USER="deploy"
APP_USER="budget"
NODE_MAJOR="22"

log() {
  printf '\n[setup] %s\n' "$*"
}

die() {
  printf '\n[setup][ERROR] %s\n' "$*" >&2
  exit 1
}

require_root() {
  if [[ "${EUID}" -ne 0 ]]; then
    die "Run this script with sudo: sudo bash $0 $*"
  fi
}

harden_ssh() {
  log "Checking prerequisites for SSH hardening..."

  if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
    die "User '${DEPLOY_USER}' does not exist. Create '${DEPLOY_USER}' with an SSH key first."
  fi

  local auth_keys="/home/${DEPLOY_USER}/.ssh/authorized_keys"
  if [[ ! -s "$auth_keys" ]] || ! grep -qE '^(ssh-(ed25519|rsa)|ecdsa-sha2-|sk-ssh-)' "$auth_keys"; then
    die "No valid SSH public key found in ${auth_keys}. Aborting SSH hardening to avoid lockout."
  fi

  log "Writing /etc/ssh/sshd_config.d/00-hardening.conf..."
  mkdir -p /etc/ssh/sshd_config.d
  cat > /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
# Managed by tanyavanya infra/setup.sh
# Prefixed with 00- so it takes precedence over 50-cloud-init.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
ChallengeResponseAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
EOF
  chmod 644 /etc/ssh/sshd_config.d/00-hardening.conf

  log "Validating sshd configuration (sshd -t)..."
  if ! sshd -t; then
    rm -f /etc/ssh/sshd_config.d/00-hardening.conf
    die "sshd -t failed! Removed 00-hardening.conf to keep SSH accessible."
  fi

  log "Reloading SSH daemon..."
  if systemctl list-unit-files --type=service | grep -q '^ssh\.service'; then
    systemctl reload ssh || systemctl restart ssh
  elif systemctl list-unit-files --type=service | grep -q '^sshd\.service'; then
    systemctl reload sshd || systemctl restart sshd
  else
    die "Could not find ssh.service or sshd.service"
  fi

  log "SSH hardening applied successfully!"
  echo "IMPORTANT: Keep this terminal open and test 'ssh deploy@193.232.90.237' in a NEW window right now."
}

setup_base_packages() {
  log "Setting timezone to Europe/Moscow..."
  timedatectl set-timezone Europe/Moscow

  log "Updating apt packages and installing dependencies..."
  apt-get update
  apt-get upgrade -y
  apt-get install -y \
    curl \
    git \
    ufw \
    fail2ban \
    sqlite3 \
    rsync \
    unattended-upgrades \
    cron \
    build-essential \
    python3 \
    ca-certificates \
    gnupg \
    xz-utils \
    apt-transport-https
}

setup_users() {
  log "Ensuring users '${DEPLOY_USER}' and '${APP_USER}' exist..."

  if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
    useradd --create-home --shell /bin/bash --groups sudo "$DEPLOY_USER"
    log "Created user '${DEPLOY_USER}' (make sure to add your SSH public key to /home/${DEPLOY_USER}/.ssh/authorized_keys)."
  else
    usermod -aG sudo "$DEPLOY_USER"
  fi

  if ! id -u "$APP_USER" >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin --user-group "$APP_USER"
    log "Created system user '${APP_USER}'."
  fi

  # Allow 'deploy' to read group-readable backups (chmod 640) via scp without writing to data/
  usermod -aG "$APP_USER" "$DEPLOY_USER"
}

setup_swap_and_journald() {
  log "Configuring 2 GB swap and vm.swappiness=10..."

  if [[ ! -f /swapfile ]]; then
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
    chmod 600 /swapfile
    mkswap /swapfile
  fi

  if ! swapon --show=NAME --noheadings | grep -qx '/swapfile'; then
    swapon /swapfile
  fi

  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi

  cat > /etc/sysctl.d/99-tanyavanya-swap.conf <<'EOF'
vm.swappiness=10
EOF
  sysctl -p /etc/sysctl.d/99-tanyavanya-swap.conf >/dev/null

  log "Configuring journald max disk usage (100M)..."
  mkdir -p /etc/systemd/journald.conf.d
  cat > /etc/systemd/journald.conf.d/00-size-limit.conf <<'EOF'
[Journal]
SystemMaxUse=100M
EOF
  systemctl restart systemd-journald
}

setup_firewall() {
  log "Configuring UFW firewall (allowing OpenSSH BEFORE enabling)..."
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow OpenSSH
  ufw allow 22/tcp comment 'SSH'
  ufw allow 80/tcp comment 'HTTP'
  ufw allow 443/tcp comment 'HTTPS'
  ufw allow 443/udp comment 'HTTP/3 QUIC'
  ufw --force enable
}

setup_fail2ban_and_upgrades() {
  log "Configuring fail2ban for sshd (systemd journal backend)..."
  mkdir -p /etc/fail2ban/jail.d
  cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
backend = systemd
port = ssh
maxretry = 5
findtime = 10m
bantime = 1h
EOF
  systemctl enable --now fail2ban
  systemctl restart fail2ban

  log "Enabling unattended-upgrades for security updates..."
  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
  systemctl enable --now unattended-upgrades || true
  systemctl enable --now cron
}

install_nodejs() {
  log "Installing official Node.js ${NODE_MAJOR} LTS binary (independent of Ubuntu codename)..."

  local arch
  case "$(uname -m)" in
    x86_64)  arch="x64" ;;
    aarch64) arch="arm64" ;;
    *)       die "Unsupported CPU architecture: $(uname -m)" ;;
  esac

  local base_url="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  local tmp_dir
  tmp_dir="$(mktemp -d)"

  curl -fsSL "${base_url}/SHASUMS256.txt" -o "${tmp_dir}/SHASUMS256.txt"

  local line tarball expected_sha target_ver
  line="$(grep -E "node-v${NODE_MAJOR}\.[0-9]+\.[0-9]+-linux-${arch}\.tar\.xz$" "${tmp_dir}/SHASUMS256.txt" | head -n1)"
  if [[ -z "$line" ]]; then
    rm -rf "$tmp_dir"
    die "Could not find Node.js v${NODE_MAJOR} (${arch}) tarball in SHASUMS256.txt"
  fi

  expected_sha="$(awk '{print $1}' <<< "$line")"
  tarball="$(awk '{print $2}' <<< "$line")"
  target_ver="$(sed -E 's/^node-(v[0-9]+\.[0-9]+\.[0-9]+)-.*/\1/' <<< "$tarball")"

  local current_ver=""
  if [[ -x /usr/local/bin/node ]]; then
    current_ver="$(/usr/local/bin/node -v 2>/dev/null || true)"
  fi

  if [[ "$current_ver" != "$target_ver" ]]; then
    log "Downloading ${tarball}..."
    curl -fsSL "${base_url}/${tarball}" -o "${tmp_dir}/${tarball}"
    echo "${expected_sha}  ${tmp_dir}/${tarball}" | sha256sum -c -

    mkdir -p /usr/local/lib/nodejs
    tar -xJf "${tmp_dir}/${tarball}" -C /usr/local/lib/nodejs

    local extracted_dir="/usr/local/lib/nodejs/node-${target_ver}-linux-${arch}"
    ln -sfn "$extracted_dir" /usr/local/lib/nodejs/current

    for bin in node npm npx corepack; do
      ln -sfn "/usr/local/lib/nodejs/current/bin/${bin}" "/usr/local/bin/${bin}"
    done
    log "Installed Node.js ${target_ver}."
  else
    log "Node.js ${current_ver} is already installed."
  fi

  rm -rf "$tmp_dir"

  log "Enabling corepack & pnpm..."
  /usr/local/bin/corepack enable --install-directory /usr/local/bin
  /usr/local/bin/corepack prepare pnpm@10 --activate
}

install_caddy() {
  log "Installing Caddy..."

  if command -v caddy >/dev/null 2>&1; then
    log "Caddy is already installed: $(caddy version)"
    return 0
  fi

  # Official Cloudsmith repo uses 'debian any-version main', so it works on Ubuntu 26.04 LTS
  if curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
      | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg \
    && curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
      -o /etc/apt/sources.list.d/caddy-stable.list \
    && apt-get update \
    && apt-get install -y caddy; then
    log "Installed Caddy from official repository: $(caddy version)"
  else
    log "Official Caddy repo unavailable; falling back to Ubuntu repository..."
    rm -f /etc/apt/sources.list.d/caddy-stable.list
    apt-get update
    apt-get install -y caddy
  fi
}

setup_app_directories() {
  log "Creating application directories under ${APP_DIR}..."

  mkdir -p "${APP_DIR}/releases" "${APP_DIR}/data" "${APP_DIR}/backups"
  chown root:root "${APP_DIR}"
  chmod 755 "${APP_DIR}"

  chown "${DEPLOY_USER}:${DEPLOY_USER}" "${APP_DIR}/releases"
  chmod 755 "${APP_DIR}/releases"

  chown "${APP_USER}:${APP_USER}" "${APP_DIR}/data"
  chmod 700 "${APP_DIR}/data"

  chown "${APP_USER}:${APP_USER}" "${APP_DIR}/backups"
  chmod 750 "${APP_DIR}/backups"

  # Bootstrap initial placeholder web & api releases (idempotent: never overwrites deployed releases)
  if [[ ! -d "${APP_DIR}/releases/initial/web" ]]; then
    mkdir -p "${APP_DIR}/releases/initial/web"
    cat > "${APP_DIR}/releases/initial/web/index.html" <<'EOF'
<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <title>tanyavanya.ru</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      min-height: 100dvh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #f8fafc;
      color: #0f172a;
      padding: 24px;
      text-align: center;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #0f172a; color: #f1f5f9; }
      .card { background: #1e293b; border-color: #334155; }
    }
    .card {
      max-width: 420px;
      padding: 28px 24px;
      border-radius: 16px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
    }
    h1 { margin: 0 0 8px; font-size: 20px; font-weight: 600; }
    p { margin: 0; font-size: 15px; opacity: 0.78; line-height: 1.5; }
  </style>
</head>
<body>
  <main class="card">
    <h1>tanyavanya.ru</h1>
    <p>Сервер настроен и работает по HTTPS. Приложение будет развёрнуто на следующем этапе.</p>
  </main>
</body>
</html>
EOF
  fi

  if [[ ! -d "${APP_DIR}/releases/initial/api/dist" ]]; then
    mkdir -p "${APP_DIR}/releases/initial/api/dist"
    cat > "${APP_DIR}/releases/initial/api/dist/index.js" <<'EOF'
const http = require('node:http');

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.url === '/api/health' && req.method === 'GET') {
    res.writeHead(200);
    res.end(JSON.stringify({ status: 'ok', stage: 'bootstrap', time: new Date().toISOString() }));
    return;
  }
  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(port, host, () => {
  console.log(`[bootstrap-api] listening on http://${host}:${port}`);
});
EOF
  fi

  chown -R "${DEPLOY_USER}:${DEPLOY_USER}" "${APP_DIR}/releases/initial"
  chmod -R a+rX "${APP_DIR}/releases/initial"

  # Atomic release indirection:
  #   /opt/tanyavanya/web -> /opt/tanyavanya/releases/current/web
  #   /opt/tanyavanya/api -> /opt/tanyavanya/releases/current/api
  # This lets 'deploy' flip /opt/tanyavanya/releases/current atomically without write access to /opt/tanyavanya.
  if [[ ! -L "${APP_DIR}/releases/current" ]]; then
    ln -sfn "${APP_DIR}/releases/initial" "${APP_DIR}/releases/current"
    chown -h "${DEPLOY_USER}:${DEPLOY_USER}" "${APP_DIR}/releases/current"
  fi
  ln -sfn "${APP_DIR}/releases/current/web" "${APP_DIR}/web"
  ln -sfn "${APP_DIR}/releases/current/api" "${APP_DIR}/api"
  chown -h "${DEPLOY_USER}:${DEPLOY_USER}" "${APP_DIR}/web" "${APP_DIR}/api"

  # Root-owned migration helper executed as 'budget' by deploy.sh (no sudoers wildcards)
  cat > "${APP_DIR}/run-migrate.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
set -a
# shellcheck disable=SC1091
source /opt/tanyavanya/.env
set +a
MIGRATE_JS="/opt/tanyavanya/api/dist/db/migrate.js"
if [[ -f "$MIGRATE_JS" ]]; then
  exec /usr/local/bin/node "$MIGRATE_JS"
else
  echo "[migrate] No migrate.js found yet — skipping."
fi
EOF
  chown root:"${APP_USER}" "${APP_DIR}/run-migrate.sh"
  chmod 750 "${APP_DIR}/run-migrate.sh"

  if [[ ! -f "${APP_DIR}/.env" ]]; then
    cat > "${APP_DIR}/.env" <<'EOF'
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
DATABASE_PATH=/opt/tanyavanya/data/budget.db
APP_ORIGIN=https://tanyavanya.ru
SESSION_TTL_DAYS=30
EOF
    chown "${APP_USER}:${APP_USER}" "${APP_DIR}/.env"
    chmod 600 "${APP_DIR}/.env"
    log "Created ${APP_DIR}/.env (600, owner ${APP_USER})."
  fi
}

setup_backup_and_cron() {
  log "Installing backup.sh and daily cron job (04:00 Europe/Moscow) under '${APP_USER}'..."

  [[ -f "${SCRIPT_DIR}/backup.sh" ]] || die "Missing ${SCRIPT_DIR}/backup.sh"
  install -o root -g "${APP_USER}" -m 750 "${SCRIPT_DIR}/backup.sh" "${APP_DIR}/backup.sh"

  local cron_line="0 4 * * * /opt/tanyavanya/backup.sh >> /opt/tanyavanya/backups/backup.log 2>&1"
  local current_cron
  current_cron="$(crontab -u "${APP_USER}" -l 2>/dev/null || true)"
  if ! grep -Fq "/opt/tanyavanya/backup.sh" <<< "$current_cron"; then
    {
      [[ -n "$current_cron" ]] && printf '%s\n' "$current_cron"
      printf '%s\n' "$cron_line"
    } | crontab -u "${APP_USER}" -
  fi
}

setup_systemd_and_caddy() {
  log "Installing tanyavanya.service..."
  [[ -f "${SCRIPT_DIR}/tanyavanya.service" ]] || die "Missing ${SCRIPT_DIR}/tanyavanya.service"
  install -o root -g root -m 644 "${SCRIPT_DIR}/tanyavanya.service" /etc/systemd/system/tanyavanya.service

  systemctl daemon-reload
  systemctl enable tanyavanya
  systemctl restart tanyavanya

  log "Configuring minimal sudoers for '${DEPLOY_USER}' (deploy restarts only)..."
  local sudoers_tmp
  sudoers_tmp="$(mktemp)"
  cat > "$sudoers_tmp" <<EOF
${DEPLOY_USER} ALL=(root) NOPASSWD: /usr/bin/systemctl restart tanyavanya, /usr/bin/systemctl status tanyavanya, /usr/bin/systemctl is-active tanyavanya, /usr/bin/systemctl reload caddy
${DEPLOY_USER} ALL=(${APP_USER}) NOPASSWD: /opt/tanyavanya/run-migrate.sh, /opt/tanyavanya/backup.sh
EOF
  visudo -cf "$sudoers_tmp"
  install -o root -g root -m 440 "$sudoers_tmp" /etc/sudoers.d/deploy-tanyavanya
  rm -f "$sudoers_tmp"

  log "Installing Caddyfile and starting Caddy..."
  [[ -f "${SCRIPT_DIR}/Caddyfile" ]] || die "Missing ${SCRIPT_DIR}/Caddyfile"
  install -o root -g root -m 644 "${SCRIPT_DIR}/Caddyfile" /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile

  systemctl enable --now caddy
  systemctl reload caddy || systemctl restart caddy
}

main() {
  require_root "$@"

  if [[ "${1:-}" == "--harden-ssh" ]]; then
    harden_ssh
    exit 0
  fi

  if [[ -n "${1:-}" ]]; then
    die "Unknown argument: $1 (supported: --harden-ssh)"
  fi

  setup_base_packages
  setup_users
  setup_swap_and_journald
  setup_firewall
  setup_fail2ban_and_upgrades
  install_nodejs
  install_caddy
  setup_app_directories
  setup_backup_and_cron
  setup_systemd_and_caddy

  log "Base setup complete!"
  echo "Versions:"
  echo "  Node:  $(/usr/local/bin/node -v)"
  echo "  pnpm:  $(/usr/local/bin/pnpm -v)"
  echo "  Caddy: $(caddy version)"
  echo ""
  echo "NEXT STEP: Verify SSH key login as '${DEPLOY_USER}' in a SECOND terminal, then run:"
  echo "  sudo bash ${SCRIPT_DIR}/setup.sh --harden-ssh"
}

main "$@"
