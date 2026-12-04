#!/usr/bin/env bash
# duo-test 取证会话启动器（高级测试工程师 · codex 执行者）
# 起一个 codex 独立会话执行取证任务书。默认完全离线；本机网络与浏览器都是显式开关。
# 用法与边界见 ../references/executor-runtime.md。
#   run-verifier.sh --prompt <任务书> --last <最后回复文件> [--card <摘要卡文件>] [--add-dir <证据目录>]... [开关]
#   run-verifier.sh flags [开关]        只打印启动参数（一行一个），供派工启动命令复用
#   run-verifier.sh trust --check       只读核对工作目录是否已被 codex 信任
set -uo pipefail

HOME_DIR=${DUO_TEST_HOME:-$HOME/duo-worktrees/.verifier-home}
CFG=${CODEX_HOME:-$HOME/.codex}/config.toml
SELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
DIE() { printf '停止：%s\n' "$*" >&2; exit 2; }

DIR=$HOME_DIR PROMPT= LAST= CARD= LOG= LABEL=verifier TIMEOUT=1800
LOCAL=0 DB=0 BROWSER=0 WIDE=0 MODE=run
ADDS=()
[ $# -gt 0 ] || { sed -n '4,6p' "${BASH_SOURCE[0]}"; exit 2; }
[ "$1" = flags ] && { MODE=flags; shift; }
if [ "$1" = trust ]; then
  MODE=trust; shift
  [ "${1:-}" = --check ] || DIE 'trust 只支持 --check'
  shift
fi

while [ $# -gt 0 ]; do
  case "$1" in
    --dir|--prompt|--last|--card|--log|--label|--timeout|--add-dir)
      [ $# -ge 2 ] || DIE "$1 缺少值"
      case "$1" in
        --dir) DIR=$2 ;; --prompt) PROMPT=$2 ;; --last) LAST=$2 ;; --card) CARD=$2 ;;
        --log) LOG=$2 ;; --label) LABEL=$2 ;; --timeout) TIMEOUT=$2 ;; --add-dir) ADDS+=("$2") ;;
      esac; shift 2 ;;
    --local-network) LOCAL=1; shift ;;
    --db-docker) DB=1; shift ;;
    --browser) BROWSER=1; shift ;;
    --wide-network) WIDE=1; shift ;;
    -h|--help) sed -n '4,6p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) DIE "未知参数 $1" ;;
  esac
done

# 网络三档：默认离线；--local-network 只放行本机（受控代理）；--wide-network 全开。
net_flags() {
  if (( WIDE )); then
    printf '%s\n' -c sandbox_workspace_write.network_access=true
  elif (( LOCAL )); then
    printf '%s\n' -c sandbox_workspace_write.network_access=true \
      -c features.network_proxy.enabled=true \
      -c 'features.network_proxy.domains={"localhost"="allow","127.0.0.1"="allow"}'
    (( DB )) && printf '%s\n' -c features.network_proxy.dangerously_allow_all_unix_sockets=true
  fi
  return 0
}
# 浏览器工具服务：由 codex 自己启动并预批（approve）。可用 DUO_TEST_BROWSER_MCP_TOML 整体替换成别的 MCP 服务内联表。
browser_flags() {
  (( BROWSER )) || return 0
  printf '%s\n' -c "${DUO_TEST_BROWSER_MCP_TOML:-mcp_servers.chrome-devtools={ command = \"npx\", args = [\"-y\", \"chrome-devtools-mcp@latest\", \"--isolated=true\"], default_tools_approval_mode = \"approve\", startup_timeout_sec = 60, tool_timeout_sec = 120 }}"
  return 0
}
is_trusted() { [ -f "$CFG" ] && grep -q -F -x "[projects.\"$DIR\"]" "$CFG"; }
fp() { if [ -f "$CFG" ]; then sha256sum "$CFG" | cut -c1-12; else echo 无配置文件; fi; }

(( DB && ! LOCAL && ! WIDE )) && DIE '--db-docker 要和 --local-network 一起给'
(( WIDE && LOCAL )) && DIE '--wide-network 与 --local-network 二选一'

case "$MODE" in
  flags) { net_flags; browser_flags; } | sed '/^$/d'; exit 0 ;;
  trust)
    if is_trusted; then
      echo "已信任：$CFG 第 $(grep -n -F -x "[projects.\"$DIR\"]" "$CFG" | head -n 1 | cut -d: -f1) 行有 [projects.\"$DIR\"]"
    else
      echo "未信任：$CFG 里没有 [projects.\"$DIR\"]"
    fi; exit 0 ;;
esac

[ -n "$LAST" ] && [ -n "$LOG" ] || DIE '--last 与 --log 必填'
[ -f "$PROMPT" ] || DIE "任务书不存在：$PROMPT"
[ -f "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
command -v codex >/dev/null 2>&1 || DIE '找不到 codex 命令'
case "$TIMEOUT" in ''|*[!0-9]*) DIE '--timeout 要是整数秒' ;; esac

mkdir -p "$DIR" "$(dirname "$LAST")" "$(dirname "$LOG")"
abs() { local d; d=$(cd "$(dirname "$1")" && pwd) && printf '%s/%s\n' "$d" "$(basename "$1")"; }
LAST=$(abs "$LAST"); LOG=$(abs "$LOG"); [ -n "$CARD" ] && CARD=$(abs "$CARD")
A=()
for d in ${ADDS[@]+"${ADDS[@]}"}; do mkdir -p "$d"; A+=(--add-dir "$(cd "$d" && pwd)"); done

TRUST=()
if (( BROWSER )); then
  if ! is_trusted && [ "${DUO_TEST_TRUST_CONFIRMED:-0}" != 1 ]; then
    DIE "--browser 需要 codex 信任工作目录 $DIR：首次启动会往 $CFG 追加一条信任记录（[projects.\"$DIR\"] trust_level = \"trusted\"）。
    请先向用户说明并取得同意，再设 DUO_TEST_TRUST_CONFIRMED=1 启动。只读核对：run-verifier.sh trust --check"
  fi
  TRUST=(--trust)
fi

NET=(); while IFS= read -r l; do NET+=("$l"); done < <(net_flags)
MCP=(); while IFS= read -r l; do MCP+=("$l"); done < <(browser_flags)
BEFORE=$(fp)
: > "$LOG"
T0=$SECONDS
( cd "$DIR" && timeout "$TIMEOUT" codex exec --ephemeral --skip-git-repo-check -s workspace-write \
    ${TRUST[@]+"${TRUST[@]}"} ${NET[@]+"${NET[@]}"} ${MCP[@]+"${MCP[@]}"} ${A[@]+"${A[@]}"} \
    -o "$LAST" "$(cat "$PROMPT")" < /dev/null >> "$LOG" 2>&1 )
CODE=$?
SIZE=0; [ -f "$LAST" ] && SIZE=$(wc -c < "$LAST")
AFTER=$(fp)
NOTE=''; [ "$BEFORE" != "$AFTER" ] && NOTE='（变了：带 --browser 时是预期的一次性信任记录，其余情况须排查）'
printf '取证会话[%s]结束：退出码 %s；最后回复 %s 字节；耗时 %ss；工作目录 %s\n' "$LABEL" "$CODE" "$SIZE" "$((SECONDS - T0))" "$DIR"
printf '  日志 %s\n  基础配置指纹 前/后 %s / %s%s\n' "$LOG" "$BEFORE" "$AFTER" "$NOTE"
[ "$CODE" = 124 ] && printf '  超时：保留现场，按未完成处理\n'
# 完成信号 = 本脚本退出。退出码 0、最后回复非空、摘要卡自检通过，三者齐备才算「已交付」；124 超时；其余为异常。
STATE=0
[ "$CODE" -eq 0 ] && [ "$SIZE" -gt 0 ] || STATE=1
if [ -n "$CARD" ]; then
  if [ -f "$CARD" ]; then
    "$SELF_DIR/card-check.sh" "$CARD"; CC=$?
    printf '  摘要卡结论行: %s\n' "$(grep -m 1 '^取证结论=' "$CARD" || echo '（没有）')"
  else
    echo "摘要卡不存在：$CARD（任务书要求执行者把摘要卡写到这个路径）"; CC=1
  fi
  [ "$CC" -eq 0 ] || STATE=1
fi
exit "$STATE"
