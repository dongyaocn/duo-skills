#!/usr/bin/env bash
# duo-dispatch 通道无关的「启动实施方」脚本（v1.5.18 新增）
#
# 把派工第 6 步的「启动实施」收敛到一个入口，各工作线的派工脚本只换 --impl。
#
# 用法：
#   bash dispatch-runner.sh --impl codex|mcode \
#        --worktree <实施 worktree 目录> --log <日志文件> \
#        --last-message <last-message 文件> --prompt <提示词> \
#        [--report-dir <完成报告所在目录>] [--model <provider/model>] [--effort <档位>] \
#        [--timeout <时长，例如 2h>] [--max-steps <步数>] \
#        [--permission full] [--prompt-mode coding]
#
# 行为约定：
#   1. stdout/stderr 裸重定向到 --log，不接任何管道（管道会把退出码盖成 0）。
#   2. 退出码原样透传给调用方（调用方不要在本脚本外再包管道）。
#   3. 额外写 <日志>.result.json：mcode 通道为 exec.result 结构化结果，
#      codex 通道为 {impl, exit_code} 摘要。
#   4. 共享 .git 的写权限由脚本自己算（读 worktree 的 .git 与 git rev-parse），
#      调用方不需要传 --add-dir 也不会踩子模块仓的 bind 源不存在的坑。

set -uo pipefail

IMPL=""; WORKTREE=""; LOG=""; LM=""; PROMPT=""
REPORT_DIR=""; MODEL=""; TIMEOUT=""; MAX_STEPS=""; EFFORT=""
PERMISSION="full"; PROMPT_MODE="coding"

usage() {
  echo "用法: $0 --impl codex|mcode --worktree <目录> --log <日志> --last-message <文件> --prompt <提示词> [--report-dir <目录>] [--model <provider/model>] [--effort <档位>] [--timeout <时长>] [--max-steps <步数>] [--permission full] [--prompt-mode coding]" >&2
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --impl) IMPL="${2:-}"; shift 2;;
    --worktree) WORKTREE="${2:-}"; shift 2;;
    --log) LOG="${2:-}"; shift 2;;
    --last-message) LM="${2:-}"; shift 2;;
    --prompt) PROMPT="${2:-}"; shift 2;;
    --report-dir) REPORT_DIR="${2:-}"; shift 2;;
    --model) MODEL="${2:-}"; shift 2;;
    --timeout) TIMEOUT="${2:-}"; shift 2;;
    --max-steps) MAX_STEPS="${2:-}"; shift 2;;
    --effort) EFFORT="${2:-}"; shift 2;;
    --permission) PERMISSION="${2:-}"; shift 2;;
    --prompt-mode) PROMPT_MODE="${2:-}"; shift 2;;
    -h|--help) usage;;
    *) echo "未知参数: $1" >&2; usage;;
  esac
done

[ -n "$IMPL" ] && [ -n "$WORKTREE" ] && [ -n "$LOG" ] && [ -n "$LM" ] && [ -n "$PROMPT" ] || usage
[ -d "$WORKTREE" ] || { echo "FAIL worktree 不存在: $WORKTREE" >&2; exit 2; }
command -v "$IMPL" >/dev/null 2>&1 || { echo "FAIL 找不到实施方二进制: $IMPL" >&2; exit 2; }
mkdir -p "$(dirname "$LOG")" "$(dirname "$LM")"

case "$IMPL" in
  codex)
    # 共享 .git 与 worktree 元数据目录：用 git 自己问，不靠调用方手拼路径。
    # 子模块仓：git-dir 指向 主仓/.git/modules/<子模块>/worktrees/<名>，
    #          common-dir 指向 主仓/.git/modules/<子模块>，两者都补 --add-dir。
    COMMON=$(git -C "$WORKTREE" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)
    WTDIR=$(git -C "$WORKTREE" rev-parse --path-format=absolute --git-dir 2>/dev/null || true)
    CMD=(codex exec -s workspace-write)
    [ -n "$COMMON" ] && [ -d "$COMMON" ] && CMD+=(--add-dir "$COMMON")
    [ -n "$WTDIR" ] && [ -d "$WTDIR" ] && CMD+=(--add-dir "$WTDIR")
    case "$COMMON" in
      */.git/modules/*) PARENTGIT="${COMMON%%/.git/modules/*}/.git"; [ -d "$PARENTGIT" ] && CMD+=(--add-dir "$PARENTGIT");;
    esac
    [ -n "$REPORT_DIR" ] && [ -d "$REPORT_DIR" ] && CMD+=(--add-dir "$REPORT_DIR")
    CMD+=(-o "$LM" "$PROMPT")
    cd "$WORKTREE" || exit 2
    "${CMD[@]}" < /dev/null > "$LOG" 2>&1
    RC=$?
    ;;
  mcode)
    # mcode 没有工作区沙箱，共享 .git 天然可写，不需要 --add-dir。
    # headless 不支持 ask；smart 遇需人工确认会直接失败，派工场景用 full。
    CMD=(mcode exec --cwd "$WORKTREE" --permission "$PERMISSION" --prompt-mode "$PROMPT_MODE" --output-format json)
    [ -n "$MODEL" ] && CMD+=(--model "$MODEL")
    [ -n "$EFFORT" ] && CMD+=(--effort "$EFFORT")
    [ -n "$TIMEOUT" ] && CMD+=(--timeout "$TIMEOUT")
    [ -n "$MAX_STEPS" ] && CMD+=(--max-steps "$MAX_STEPS")
    CMD+=(-o "$LM" "$PROMPT")
    cd "$WORKTREE" || exit 2
    "${CMD[@]}" > "$LOG" 2>&1
    RC=$?
    ;;
  *)
    echo "FAIL 不支持的实施方: $IMPL（只认 codex / mcode）" >&2
    exit 2
    ;;
esac

# 结果摘要（离线解析文件，不经管道）：mcode 的 stdout 是一行 exec.result JSON。
if command -v python3 >/dev/null 2>&1; then
  python3 - "$LOG" "$LOG.result.json" "$IMPL" "$RC" <<'PY' 2>/dev/null || true
import json, sys
src, dst, impl, rc = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
best = None
try:
    for line in open(src, encoding='utf-8', errors='replace'):
        line = line.strip()
        if not line.startswith('{'):
            continue
        try:
            obj = json.loads(line)
        except Exception:
            continue
        if isinstance(obj, dict) and obj.get('type') == 'exec.result':
            best = obj
except Exception:
    best = None
summary = {'impl': impl, 'exit_code': rc}
if best:
    summary['status'] = best.get('status')
    summary['session_id'] = best.get('sessionId')
    summary['run_id'] = best.get('runId')
    summary['usage'] = best.get('usage')
    summary['duration_ms'] = best.get('durationMs')
    summary['model'] = best.get('model')
    summary['output'] = (best.get('output') or '')[:4000]
try:
    json.dump(summary, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
except Exception:
    pass
PY
fi

exit $RC