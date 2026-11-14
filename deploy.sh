#!/usr/bin/env bash
# 羽球局 Web 一键部署脚本（Linux）
#
# 前置条件：一台可原生 TCP 直连的 MySQL 8.0.16+（host:3306）。
#   HTTPS 端口转发域名只能转发 HTTP，不能承载 MySQL 协议。
#
# 用法（在 web/ 目录下执行）：
#   sudo bash deploy.sh              # 一键部署：装依赖 + 建库建表 + 构建 + 注册 systemd 服务并启动
#   SKIP_DB_CHECK=1 sudo bash deploy.sh   # 数据库暂不可用时跳过建库检查
#   bash deploy.sh status            # 查看运行状态
#   bash deploy.sh logs              # 跟踪日志
#   sudo bash deploy.sh stop         # 停止
#   sudo bash deploy.sh restart      # 重启
#   sudo bash deploy.sh uninstall    # 停止并移除 systemd 服务
set -euo pipefail

APP_NAME="badminton"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_USER="${SUDO_USER:-$(id -un)}"
APP_PORT="${PORT:-3000}"
SERVICE="/etc/systemd/system/${APP_NAME}.service"
DATA_DIR="${APP_DIR}/.data"
LOG_FILE="${DATA_DIR}/server.log"
PID_FILE="${DATA_DIR}/server.pid"

info() { echo -e "\033[32m[INFO]\033[0m $*"; }
warn() { echo -e "\033[33m[WARN]\033[0m $*"; }
die()  { echo -e "\033[31m[FAIL]\033[0m $*" >&2; exit 1; }

is_root()    { [ "$(id -u)" = 0 ]; }
has_systemd() { [ -d /run/systemd/system ]; }

# Next.js 16 要求 Node >= 20.9；数据层改用 mysql2，不再依赖 node:sqlite
node_ok() {
  command -v node >/dev/null 2>&1 || return 1
  node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit((a>20||(a===20&&b>=9))?0:1)" >/dev/null 2>&1
}

install_node() {
  command -v curl >/dev/null 2>&1 || die "缺少 curl，请先安装 curl"
  if command -v apt-get >/dev/null 2>&1; then
    curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
    apt-get install -y nodejs
  elif command -v dnf >/dev/null 2>&1; then
    curl -fsSL https://rpm.nodesource.com/setup_24.x | bash -
    dnf install -y nodejs
  elif command -v yum >/dev/null 2>&1; then
    curl -fsSL https://rpm.nodesource.com/setup_24.x | bash -
    yum install -y nodejs
  elif command -v apk >/dev/null 2>&1; then
    apk add --no-cache nodejs npm
  else
    die "未识别的包管理器，请手动安装 Node.js >= 20.9"
  fi
}

run_next() {
  (cd "$APP_DIR" && exec env PORT="$APP_PORT" node_modules/.bin/next start -H 0.0.0.0 -p "$APP_PORT" "$@")
}

install_systemd() {
  local group
  group="$(id -gn "$APP_USER")"
  chown -R "$APP_USER:$group" "$APP_DIR"
  cat > "$SERVICE" <<EOF
[Unit]
Description=Badminton Web (Next.js)
After=network.target

[Service]
Type=simple
User=$APP_USER
Group=$group
WorkingDirectory=$APP_DIR
Environment=PORT=$APP_PORT
Environment=NODE_ENV=production
# .env.local 由 next start 从 WorkingDirectory 自动加载（含 MYSQL_* 与 SMTP_*）
ExecStart=$APP_DIR/node_modules/.bin/next start -H 0.0.0.0 -p $APP_PORT
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now "$APP_NAME"
  info "systemd 服务 ${APP_NAME} 已注册并启动（开机自启）"
  info "查看日志: journalctl -u ${APP_NAME} -f"
}

nohup_start() {
  if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    warn "检测到已在运行（PID $(cat "$PID_FILE")），先停止"
    kill "$(cat "$PID_FILE")" 2>/dev/null || true
    sleep 2
  fi
  (cd "$APP_DIR" && PORT="$APP_PORT" nohup node_modules/.bin/next start -H 0.0.0.0 -p "$APP_PORT" >> "$LOG_FILE" 2>&1 & echo $! > "$PID_FILE")
  info "已用 nohup 后台启动，PID $(cat "$PID_FILE")，日志: $LOG_FILE"
}

do_stop() {
  if [ -f "$SERVICE" ] && is_root; then
    systemctl stop "$APP_NAME" && info "服务已停止"
  elif [ -f "$PID_FILE" ]; then
    kill "$(cat "$PID_FILE")" 2>/dev/null || true
    rm -f "$PID_FILE"
    info "进程已停止"
  else
    warn "未发现运行中的服务"
  fi
}

do_start() {
  mkdir -p "$DATA_DIR"
  if is_root && has_systemd && [ -f "$SERVICE" ]; then
    systemctl start "$APP_NAME"
  elif is_root && has_systemd; then
    deploy
    return
  else
    [ -x "$APP_DIR/node_modules/.bin/next" ] || die "尚未构建，请先执行: sudo bash deploy.sh"
    nohup_start
  fi
  finish
}

do_status() {
  if [ -f "$SERVICE" ] && is_root; then
    systemctl status "$APP_NAME" --no-pager || true
  elif [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    info "运行中，PID $(cat "$PID_FILE")"
  else
    warn "未运行"
  fi
}

do_logs() {
  # 只要有 systemd 单元就用 journalctl（普通用户一般也能读），不要因为非 root 就去 tail 一个不存在的文件
  if [ -f "$SERVICE" ]; then
    exec journalctl -u "$APP_NAME" -n 100 -f --no-pager
  fi
  if [ -f "$LOG_FILE" ]; then
    exec tail -n 100 -f "$LOG_FILE"
  fi
  warn "既没有 ${SERVICE}，也没有 ${LOG_FILE}。"
  warn "服务可能是在另一个终端直接 npm start / npm run dev 跑的，请切到那个窗口看输出。"
  warn "也可试：sudo journalctl -u ${APP_NAME} -n 80 --no-pager"
  warn "查进程：ps aux | grep -E 'next|node'"
  exit 1
}

do_uninstall() {
  if [ -f "$SERVICE" ]; then
    is_root || die "请 sudo 执行"
    systemctl disable --now "$APP_NAME" || true
    rm -f "$SERVICE"
    systemctl daemon-reload
    info "systemd 服务已移除"
  else
    do_stop
  fi
}

wait_http() {
  local i code
  for i in $(seq 1 20); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${APP_PORT}/" || true)"
    case "$code" in 2*|3*) return 0 ;; esac
    sleep 1
  done
  return 1
}

print_url() {
  local ip
  ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  echo
  info "部署完成！访问地址: http://${ip:-<服务器IP>}:${APP_PORT}"
  if command -v ufw >/dev/null 2>&1 && is_root && ufw status 2>/dev/null | grep -q "Status: active"; then
    ufw allow "${APP_PORT}/tcp" >/dev/null 2>&1 || true
    info "已通过 ufw 放行 ${APP_PORT} 端口"
  else
    warn "如无法访问，请确认云厂商安全组 / 防火墙已放行 ${APP_PORT} 端口"
  fi
}

finish() {
  sleep 2
  if wait_http; then
    info "服务已就绪（http://127.0.0.1:${APP_PORT} 响应正常）"
  else
    warn "15 秒内未检测到 HTTP 响应，请稍后手动检查"
    if [ -f "$SERVICE" ]; then warn "日志: journalctl -u ${APP_NAME} -n 50 --no-pager"; else warn "日志: tail -n 50 $LOG_FILE"; fi
  fi
  print_url
}

deploy() {
  cd "$APP_DIR"
  info "部署目录: $APP_DIR"
  info "运行用户: $APP_USER"

  if node_ok; then
    info "Node $(node -v) / npm $(npm -v)"
  else
    if is_root; then
      warn "缺少 Node.js（需要 >= 20.9），开始自动安装 Node 24..."
      install_node
    else
      die "缺少 Node.js（需要 >= 20.9）。请安装后重试，或用 sudo bash deploy.sh 自动安装"
    fi
  fi
  node_ok || die "Node.js 安装失败，请手动安装 Node >= 20.9 后重试"

  if [ ! -x node_modules/.bin/next ] || [ ! -d node_modules/next ]; then
    info "安装依赖（npm ci）..."
    if [ -f package-lock.json ]; then npm ci; else npm install; fi
  else
    info "依赖已存在，跳过安装（如需重装: rm -rf node_modules 后重跑）"
  fi

  if [ ! -f .env.local ]; then
    cp .env.example .env.local
    if command -v openssl >/dev/null 2>&1; then
      sed -i "s/^EMAIL_CODE_SECRET=.*/EMAIL_CODE_SECRET=$(openssl rand -hex 16)/" .env.local
    fi
    warn "已生成 .env.local（内含 MySQL 连接示例），请确认 MYSQL_HOST / MYSQL_PORT /"
    warn "MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE，并填入 SMTP_PASS 与 ADMIN_EMAILS："
    warn "  sudo vi ${APP_DIR}/.env.local"
  fi
  mkdir -p "$DATA_DIR"

  # 建库必须在 build 之前：Next.js 构建期可能预渲染读库的页面。
  if [ "${SKIP_DB_CHECK:-0}" != "1" ]; then
    info "初始化 MySQL 数据库与表结构（npm run db:init）..."
    if ! npm run db:init; then
      die "MySQL 初始化失败，请看上面 db:init 打印的具体错误。
  连不上：检查 .env.local 的 MYSQL_* —— 需要可原生 TCP 直连的地址（同机填 127.0.0.1），
          HTTPS 端口转发域名只转发 HTTP，不能承载 MySQL 协议。
  建表报错：确认 MySQL >= 8.0.16、mysql/schema.sql 是最新版（见上面失败的表名）。
  单独诊断：npm run db:check
  修好后重新运行本脚本；临时跳过检查：SKIP_DB_CHECK=1 sudo bash deploy.sh"
    fi
  else
    warn "已跳过 MySQL 检查（SKIP_DB_CHECK=1），应用启动时仍需要数据库可用"
  fi

  info "生产构建中（npm run build，首次约 1-3 分钟）..."
  npm run build

  if is_root && has_systemd; then
    install_systemd
  else
    warn "非 root 或无 systemd，改用 nohup 后台运行（不会开机自启）"
    [ -x node_modules/.bin/next ] || die "构建未完成"
    nohup_start
  fi
  finish
}

case "${1:-deploy}" in
  deploy|start-full) deploy ;;
  start)   do_start ;;
  stop)    do_stop ;;
  restart) do_stop; do_start ;;
  status)  do_status ;;
  logs)    do_logs ;;
  uninstall) do_uninstall ;;
  *) die "未知命令: $1（可用: deploy|start|stop|restart|status|logs|uninstall）" ;;
esac
