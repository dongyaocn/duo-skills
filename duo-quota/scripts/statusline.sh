#!/usr/bin/env bash
# duo-quota 状态栏入口（Claude Code ~/.claude/settings.json 的 statusLine.command 指向这里）
#   无参      ：把 Claude Code 的 stdin 会话 JSON 透传给 statusline.mjs 渲染一行状态栏
#   --refresh ：刷新额度快照（crontab 每 10 分钟调用；状态栏发现快照过期时也会后台拉起一次）
# cron 与非登录 shell 的 PATH 里没有 nvm 的 node，这里显式定位；stdin 原样透传，不做任何解析。
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if ! command -v node >/dev/null 2>&1; then
  latest="$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -n 1 || true)"
  [ -n "$latest" ] && export PATH="$latest:$PATH"
fi
if [ "${1:-}" = "--refresh" ]; then
  exec node "$DIR/quota-snapshot.mjs" --max-age 540 --quiet
fi
exec node "$DIR/statusline.mjs"
