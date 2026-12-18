#!/usr/bin/env bash
# 启动 TeleHelm（提词舵）生产服务（静态 + WebSocket 同端口）
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-3000}"
if [ -f .telehelm.pid ] && kill -0 "$(cat .telehelm.pid)" 2>/dev/null; then
  echo "already running: pid $(cat .telehelm.pid)"
  exit 0
fi
[ -d dist ] || npm run build
PORT="$PORT" nohup node server.js > /tmp/telehelm.log 2>&1 &
echo $! > .telehelm.pid
sleep 1
echo "started pid $(cat .telehelm.pid) -> http://localhost:$PORT"
