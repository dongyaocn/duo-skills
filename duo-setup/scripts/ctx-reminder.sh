#!/usr/bin/env bash

# 读取 Claude Code UserPromptSubmit 事件，检查 transcript 末尾最近一次主调用的上下文规模。
# 达到 DUO_CTX_THRESHOLD（正整数 tokens，默认 350000）时向 stdout 输出一行提醒。
# 任何异常都静默处理：无输出、stderr 为空、exit 0。
# 红线：只读 transcript 末尾；不写文件、不联网，不回显 transcript、prompt、session_id 或 cwd。

exec 2>/dev/null

command -v python3 >/dev/null 2>&1 || exit 0

python3 -c '
import json
import os
import subprocess
import sys


def silent_exit():
    sys.exit(0)


try:
    event = json.load(sys.stdin)
    transcript_path = event.get("transcript_path")
    if not isinstance(transcript_path, str) or not transcript_path:
        silent_exit()

    tail = subprocess.Popen(
        ["tail", "-c", "4194304", "--", transcript_path],
        stdout=subprocess.PIPE,
        stdin=subprocess.DEVNULL,
    )
    output, _ = tail.communicate()
    lines = output.splitlines()
    if not lines:
        silent_exit()

    # tail 可能截断首行；仅当文件大于读取窗口（首行必被截断）时丢弃该行，
    # 文件不超过窗口时 tail 输出的是完整文件，首行是完整记录、不得误丢。
    drop_first = os.path.getsize(transcript_path) > 4194304
    searchable_lines = lines[1:] if drop_first else lines
    for raw_line in reversed(searchable_lines):
        try:
            row = json.loads(raw_line)
        except (UnicodeDecodeError, json.JSONDecodeError):
            continue

        if row.get("type") != "assistant":
            continue
        message = row.get("message")
        usage = message.get("usage") if isinstance(message, dict) else None
        if not isinstance(usage, dict):
            continue

        def token_count(name):
            value = usage.get(name, 0)
            return value if isinstance(value, (int, float)) and value >= 0 else 0

        creation_key = (
            "cache_creation_input_tokens"
            if "cache_creation_input_tokens" in usage
            else "cache_creation_tokens"
        )
        context = (
            token_count("input_tokens")
            + token_count("cache_read_input_tokens")
            + token_count(creation_key)
        )
        raw_threshold = os.environ.get("DUO_CTX_THRESHOLD", "350000")
        # isdecimal 而非 isdigit：'²'/'①' 等 isdigit 为 True 但 int() 抛错，会被外层 except 吞成「不提醒」而非回落缺省
        if not raw_threshold.isdecimal() or int(raw_threshold) <= 0:
            raw_threshold = "350000"
        threshold = int(raw_threshold)
        if context < threshold:
            silent_exit()

        context_wan = (context + 5000) // 10000
        whole_wan, remainder = divmod(threshold, 10000)
        threshold_wan = str(whole_wan) if remainder == 0 else f"{threshold / 10000:.1f}"
        print(
            f"[duo] 当前上下文约 {context_wan} 万，已达水位闸门（{threshold_wan} 万）："
            "请先 /duo-handoff 落交接文档，再开新会话进下一票；同票未收口的可先 /compact。"
        )
        break
except Exception:
    silent_exit()
'
