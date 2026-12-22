#!/usr/bin/env bash
# 跑全部浏览器检查（test/*-check.mjs）。用法：在仓库根目录 bash test/run-browser.sh
# 需要：node、python3；首次会在 test/ 下装 playwright 和 jquery（test/node_modules 不进仓库）
# 已有浏览器时可设 PW_CHROME=/path/to/chrome，否则用 playwright 自带的 Chromium（npx playwright install chromium）
set -euo pipefail
cd "$(dirname "$0")/.."
node build.mjs >/dev/null
python3 tools/pack-reader.py
if [ ! -d test/node_modules/playwright ] || [ ! -d test/node_modules/jquery ]; then
  (cd test && [ -f package.json ] || npm init -y >/dev/null; npm i playwright@1.56 jquery@3 --no-audit --no-fund >/dev/null)
fi
cp test/node_modules/jquery/dist/jquery.min.js test/site/jquery.min.js
node test/fixtures/make-zsx-like.cjs > test/site/zsx.json
mkdir -p test/shots
python3 -c 'from http.server import SimpleHTTPRequestHandler as H, ThreadingHTTPServer
ThreadingHTTPServer.request_queue_size=128
H.extensions_map.update({".js":"application/javascript",".mjs":"application/javascript"})
ThreadingHTTPServer(("127.0.0.1",8765),H).serve_forever()' >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 1
run_check() {
  local f="$1" out
  if out=$(node "$f" 2>&1); then echo "✓ $f"; else echo "✗ $f"; echo "$out" | tail -20; return 1; fi
}
export -f run_check
fail=0
if [ "${TEST_JOBS:-1}" -gt 1 ]; then
  printf '%s\0' test/*-check.mjs | xargs -0 -n1 -P "$TEST_JOBS" bash -c 'run_check "$1"' _ || fail=1
else
  for f in test/*-check.mjs; do run_check "$f" || fail=1; done
fi
exit $fail
