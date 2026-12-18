#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ -f .telehelm.pid ]; then
  pid=$(cat .telehelm.pid)
  kill "$pid" 2>/dev/null && echo "stopped $pid" || echo "not running"
  rm -f .telehelm.pid
else
  pkill -f "node server.js" && echo "stopped by pkill" || echo "not running"
fi
