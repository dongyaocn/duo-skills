#!/usr/bin/env bash
# win-chrome.sh —— 从 WSL 起用 Windows 侧的 Chrome 做页面验收：窗口开在用户的 Windows 桌面上，用户看得到（2026-12-25 用户定规）。
# WSL 里起的浏览器窗口（含 chrome-devtools MCP 自己起的那个）用户在 Windows 桌面上看不到，不要再用它做页面验收。
# 用法（bash win-chrome.sh <子命令> …）：
#   ensure [-p 端口] [-u 地址]        调试实例不在跑就起一个；给了地址就在它里面开一个页签；随后从 WSL 验证调试端口可达
#   front  [-p 端口]                  把该实例的窗口提到前台——页面被别的窗口盖住时，真实鼠标的按下 / 松开到不了页面
#   stop   [-p 端口]                  只结束这个端口的调试实例（不碰用户平时用的 Chrome）
#   drive  [-p 端口] [-m 地址前缀] [-u 地址] [--front] [--no-front] <步骤脚本文件|->
#                                     经调试协议在该实例里执行步骤脚本（写法见 win-chrome-cdp.mjs 文件头）
# 默认端口 9334。两个会话并行演示时各用自己的端口（9335、9336……），配置目录按端口区分，免得互相抢前台。
# 不要用 9222：不少机器上它被旧的端口转发规则占着，Chrome 抢不到只会静默退到 IPv6 回环，现象是连接超时。
# 依赖：Windows 侧装了 Chrome；WSL 与 Windows 的 127.0.0.1 互通（WSL 镜像网络模式；NAT 模式要自行确认）；drive 需要 Node ≥ 22。
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PS1_SRC="$HERE/win-chrome.ps1"
CDP="$HERE/win-chrome-cdp.mjs"
CMD="${1:-}"
[ -n "$CMD" ] || { sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 2; }
case "$CMD" in -h|--help) sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;; esac
shift

PORT=9334
URL=''
MATCH=''
STEP=''
WANT_FRONT=auto   # drive：auto = 页面不可见时自动提到前台再试一次；--front / --no-front 强制开 / 关
while [ $# -gt 0 ]; do
  case "$1" in
    -p|--port) PORT="$2"; shift 2 ;;
    -u|--url) URL="$2"; shift 2 ;;
    -m|--match) MATCH="$2"; shift 2 ;;
    --front) WANT_FRONT=on; shift ;;
    --no-front) WANT_FRONT=off; shift ;;
    -) STEP="-"; shift ;;
    -h|--help) sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "win-chrome.sh：不认识的参数 $1" >&2; exit 2 ;;
    *) STEP="$1"; shift ;;
  esac
done

# ---- Windows 侧脚本：每次同步到 Windows 临时目录再执行（WSL 路径经 \\wsl.localhost 执行不稳）----；Windows 侧程序一律接空输入，免得把管道里传给步骤脚本的内容吃掉
win_temp() { (cd /mnt/c && cmd.exe /c 'echo %TEMP%' </dev/null 2>/dev/null | tr -d '\r'); }
WT="$(win_temp)"
[ -n "$WT" ] || { echo "win-chrome.sh：取不到 Windows 临时目录（cmd.exe 没有响应？）" >&2; exit 2; }
WT_U="$(wslpath -u "$WT" 2>/dev/null)"
[ -d "$WT_U" ] || { echo "win-chrome.sh：Windows 临时目录从 WSL 侧访问不到：$WT" >&2; exit 2; }
PS1_U="$WT_U/duo-win-chrome.ps1"
PS1_W="$WT\\duo-win-chrome.ps1"
if ! cmp -s "$PS1_SRC" "$PS1_U" 2>/dev/null; then cp "$PS1_SRC" "$PS1_U" || { echo "win-chrome.sh：拷贝 win-chrome.ps1 到 $PS1_W 失败" >&2; exit 2; }; fi

run_ps() { (cd /mnt/c && powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PS1_W" "$@" </dev/null 2>&1 | tr -d '\r' | grep -v -E '^#< CLIXML|^<Objs|^$'); }
port_ok() { curl -s -m 2 "http://127.0.0.1:$PORT/json/version" 2>/dev/null | grep -q '"Browser"'; }

case "$CMD" in
  ensure)
    OUT="$(run_ps -Port "$PORT" -Url "$URL")"
    echo "$OUT" | cut -c1-240
    echo "$OUT" | grep -q -E '^(STARTED|OPENED|RUNNING)\|' || { echo "win-chrome.sh：Windows 侧启动失败（端口 $PORT）" >&2; exit 1; }
    n=0
    until port_ok; do
      n=$((n + 1)); [ "$n" -ge 20 ] && break; sleep 1
    done
    if port_ok; then
      echo "WIN_CHROME_READY port=$PORT cdp=http://127.0.0.1:$PORT"
      exit 0
    fi
    echo "win-chrome.sh：Chrome 进程起来了，但 WSL 侧连不上 127.0.0.1:$PORT。排查：① 该端口是否被 Windows 上的端口转发规则占着（netsh interface portproxy show all；9222 常中招）→ 换端口；② WSL 是否镜像网络模式（NAT 模式下两边的 127.0.0.1 不互通）" >&2
    exit 1
    ;;
  front)
    OUT="$(run_ps -Port "$PORT" -Front)"
    echo "$OUT" | cut -c1-240
    echo "$OUT" | grep -q -E '^FRONT\|' && exit 0
    exit 1
    ;;
  stop)
    OUT="$(run_ps -Port "$PORT" -Stop)"
    echo "$OUT" | cut -c1-240
    echo "$OUT" | grep -q -E '^(STOPPED|NOT_RUNNING)\|' && exit 0
    exit 1
    ;;
  drive)
    [ -n "$STEP" ] || { echo "win-chrome.sh drive：缺步骤脚本文件（或 - 表示从标准输入读）" >&2; exit 2; }
    [ -f "$CDP" ] || { echo "win-chrome.sh：找不到 $CDP" >&2; exit 2; }
    port_ok || { echo "win-chrome.sh：端口 $PORT 上没有可达的调试 Chrome，先跑 ensure" >&2; exit 2; }
    DRIVE_ARGS=(--port "$PORT")
    [ -n "$MATCH" ] && DRIVE_ARGS+=(--match "$MATCH")
    [ -n "$URL" ] && DRIVE_ARGS+=(--url "$URL")
    node "$CDP" "${DRIVE_ARGS[@]}" "$STEP"
    rc=$?
    if [ "$rc" -eq 3 ] && [ "$WANT_FRONT" != off ]; then
      echo "win-chrome.sh：页面不可见（窗口被盖住），把窗口提到前台后重试一次" >&2
      bash "${BASH_SOURCE[0]}" front -p "$PORT" >&2
      sleep 1
      node "$CDP" "${DRIVE_ARGS[@]}" "$STEP"
      rc=$?
    fi
    exit "$rc"
    ;;
  *)
    echo "win-chrome.sh：不认识的子命令 $CMD" >&2; exit 2
    ;;
esac
