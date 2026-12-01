#!/usr/bin/env bash
# ulife.vip 邮局后台（/admin/mailboxes）服务器一次性开通脚本。
# 在腾讯云服务器上以 ubuntu 身份执行一次（deploy.sh 之前），幂等：重复跑安全。
# 需要：MariaDB root（sudo mysql）、Dovecot 配置写权限。
# 生成的两个密码只写入服务器 .env 与 Dovecot 主用户文件，脚本不打印它们。
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${PROJECT_ROOT}/.env"
MASTER_USERS_FILE=/etc/dovecot/master-users
MAIL_CNF=/etc/mysql/mariadb.conf.d/99-mail.cnf

echo "=== [1/6] 检查 .env ==="
if [ ! -f "${ENV_FILE}" ]; then
  echo "ERROR: ${ENV_FILE} 不存在，先按 .env.example 配好再跑本脚本" >&2
  exit 1
fi

echo "=== [2/6] mailserver.accounts 加 Muse 注册标识列 ==="
sudo mysql <<'SQL'
ALTER TABLE mailserver.accounts
  ADD COLUMN IF NOT EXISTS muse_registered TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS muse_registered_at DATETIME NULL;
SQL
echo "标识列已就绪"

echo "=== [3/6] 建专用数据库用户 xblog_mail（只限列 + 只限 Docker 网段） ==="
# 密码生成后直接写进 .env（不回显）；已存在则复用 .env 里已有的
DB_PASS="$(grep -E '^ULIFE_MAIL_DB_PASSWORD=' "${ENV_FILE}" | cut -d= -f2- || true)"
if [ -z "${DB_PASS}" ]; then
  DB_PASS="$(openssl rand -base64 24 | tr -d '\n')"
  if grep -q '^ULIFE_MAIL_DB_PASSWORD=' "${ENV_FILE}"; then
    sed -i "s|^ULIFE_MAIL_DB_PASSWORD=.*|ULIFE_MAIL_DB_PASSWORD=${DB_PASS}|" "${ENV_FILE}"
  else
    printf '\nULIFE_MAIL_DB_PASSWORD=%s\n' "${DB_PASS}" >> "${ENV_FILE}"
  fi
  echo "已生成 ULIFE_MAIL_DB_PASSWORD 并写入 .env"
else
  echo "复用 .env 中已有的 ULIFE_MAIL_DB_PASSWORD"
fi
sudo mysql <<SQL
CREATE USER IF NOT EXISTS 'xblog_mail'@'172.%.%.%' IDENTIFIED BY '${DB_PASS}';
GRANT SELECT (email, local_part, domain, quota_mb, active, created_at, muse_registered, muse_registered_at),
      UPDATE (muse_registered, muse_registered_at)
  ON mailserver.accounts TO 'xblog_mail'@'172.%.%.%';
FLUSH PRIVILEGES;
SQL
echo "xblog_mail 授权完成（无密码列权限）"

echo "=== [4/6] MariaDB 监听改为 0.0.0.0（仅供 Docker 网段访问，3306 不经过云防火墙） ==="
if grep -q '^bind-address' "${MAIL_CNF}" 2>/dev/null; then
  sudo sed -i 's|^bind-address.*|bind-address = 0.0.0.0|' "${MAIL_CNF}"
else
  echo 'bind-address = 0.0.0.0' | sudo tee -a "${MAIL_CNF}" >/dev/null
fi
sudo systemctl restart mariadb
sleep 2
sudo systemctl is-active --quiet mariadb
echo "MariaDB 已重启并监听："
sudo ss -tln | grep 3306

echo "=== [5/6] Dovecot 主用户（收件查看用，不碰单邮箱密码） ==="
MASTER_PASS="$(grep -E '^ULIFE_MAIL_MASTER_PASSWORD=' "${ENV_FILE}" | cut -d= -f2- || true)"
if [ -z "${MASTER_PASS}" ]; then
  MASTER_PASS="$(openssl rand -base64 24 | tr -d '\n')"
  if grep -q '^ULIFE_MAIL_MASTER_PASSWORD=' "${ENV_FILE}"; then
    sed -i "s|^ULIFE_MAIL_MASTER_PASSWORD=.*|ULIFE_MAIL_MASTER_PASSWORD=${MASTER_PASS}|" "${ENV_FILE}"
  else
    printf '\nULIFE_MAIL_MASTER_PASSWORD=%s\n' "${MASTER_PASS}" >> "${ENV_FILE}"
  fi
  echo "已生成 ULIFE_MAIL_MASTER_PASSWORD 并写入 .env"
else
  echo "复用 .env 中已有的 ULIFE_MAIL_MASTER_PASSWORD"
fi
# 主用户哈希写入 Dovecot passwd-file（0600，仅 root/dovecot 可读）；
# 用 openssl passwd 经 stdin 生成哈希，避免密码出现在进程参数里
MASTER_HASH="$(printf '%s' "${MASTER_PASS}" | openssl passwd -6 -stdin)"
echo "master:${MASTER_HASH}" | sudo tee "${MASTER_USERS_FILE}" >/dev/null
# 0640 而非 0600：Dovecot 鉴权进程以 dovecot 用户运行，须经组读权限读此文件；
# 0600 会导致 master 登录报 Permission denied（2026-12-01 线上实测）。
sudo chmod 0640 "${MASTER_USERS_FILE}"
sudo chown root:dovecot "${MASTER_USERS_FILE}" 2>/dev/null || sudo chown root:root "${MASTER_USERS_FILE}"
# auth_master_user_separator + master passdb（只在未配置时追加）
AUTH_CONF=/etc/dovecot/conf.d/10-auth.conf
if ! grep -q '^auth_master_user_separator' "${AUTH_CONF}"; then
  echo 'auth_master_user_separator = *' | sudo tee -a "${AUTH_CONF}" >/dev/null
fi
if ! grep -q 'master-users' "${AUTH_CONF}"; then
  sudo tee -a "${AUTH_CONF}" >/dev/null <<'EOF'

# ulife 邮局后台主用户：master 密码登录任意邮箱（用户名形如 new@ulife.vip*master）
passdb {
  driver = passwd-file
  args = /etc/dovecot/master-users
  master = yes
}
EOF
fi
sudo doveadm reload
echo "Dovecot 主用户已配置并重载"

echo "=== [6/6] 补全 .env 其余变量并验证邮局仍正常 ==="
for kv in 'ULIFE_MAIL_DB_HOST=host.docker.internal' 'ULIFE_MAIL_DB_PORT=3306' 'ULIFE_MAIL_DB_USER=xblog_mail' 'ULIFE_MAIL_DB_NAME=mailserver' 'ULIFE_MAIL_IMAP_HOST=host.docker.internal' 'ULIFE_MAIL_IMAP_PORT=993' 'ULIFE_MAIL_MASTER_USER=master'; do
  key="${kv%%=*}"
  if ! grep -q "^${key}=" "${ENV_FILE}"; then
    printf '%s\n' "${kv}" >> "${ENV_FILE}"
  fi
done
sudo systemctl is-active --quiet postfix dovecot
echo "postfix/dovecot 均 active；本地投递自测："
echo "ulife 后台开通自测 $(date '+%F %T')" | sendmail -f postmaster@ulife.vip new@ulife.vip
sleep 2
sudo doveadm search -u new@ulife.vip mailbox INBOX ALL 2>/dev/null | head -n 3
echo "=== setup-ulife-mailboxes 完成 ==="
echo "下一步：推送 feature/ulife-mailboxes-admin 到 main 触发 Drone 部署，或跑 bash deploy/deploy.sh"
