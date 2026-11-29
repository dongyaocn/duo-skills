#!/usr/bin/env python3
"""duo-status usage report: reproducible token / stage / cost aggregates.

Usage:
  python3 usage-report.py [--project <slug>] [--root <dir>] [--sessions <prefix,...>]
                          [--since <time>] [--until <time>] [--scratch <dir>]
                          [--json <path>] | [--compare <a.json> <b.json>]

Data model and metric contract:
* Main-line transcripts are ``<root>/<slug>/<session>.jsonl``.  Side agent files are
  ``<root>/<slug>/<session>/subagents/agent-<agentId>.jsonl``; they never define
  main-line segment boundaries.
* A boundary is a free human input or a ``/duo-*`` slash command.  Meta reminders,
  task notifications, interrupts, cross-session messages, local command output, and
  tool results are not boundaries.  Segment zero starts at the beginning of a file.
* The first skill injection in a segment supplies its base stage.  With no injection,
  a very short continuation phrase (or another duo slash command) after a duo stage is
  labeled ``续:<previous stage>``; every other non-empty human input is out of stage.
* API calls are assistant rows with ``message.usage``, grouped and deduplicated by
  ``message.id`` (max streamed value separately for every usage component).  For one
  call, prompt context is the sum of ``input_tokens``, ``cache_read_input_tokens``,
  and ``cache_creation_input_tokens``.  Segment cost is that context plus
  ``output_tokens`` over all calls in the segment.
* Segment inherited context is the first call's prompt context.  Increment is each
  later prompt context minus inherited context, plus output.  Active minutes sum gaps
  under 30 minutes; wall minutes are first-to-last call gaps.
* Ticket cost segments are dispatch/review stages that write at least one unique
  ``issues/NN-*.md`` or ``briefs/NN-*.md`` ticket with Write/Edit.  Strict excludes
  continuation segments; loose includes them.  Cost includes linked side agents.
* Context fixed overhead is median segment-first context * calls / total prompt tokens.
  Reinjection counts the 2nd and later occurrence of a skill name in one session.
* Side-agent inline/actual uses swallowed unique tool-result bytes, the main line's
  token/KB rate (250 when unavailable), post-return calls retained in the same compact
  epoch, and receipt/notification/polling bytes carried by those calls.  Only aggregate
  ratios are emitted.
* Guardrails scan the given scratch tree for dated REJECT headings, codex logs (last
  ``tokens used`` value; any ``NN-codex*.log`` other than ``NN-codex.log`` means
  rework, without applying the report time window), and subjects in the current git log.
* Input without a timezone is Asia/Shanghai.  Time windows are [since, until).  Output
  is aggregate-only: no transcript prose, command text, tool result text, credentials,
  or paths other than the slug/session names needed to identify the selected range.
* Errors report a line number and field name only.  Bad JSON rows are skipped and
  counted.  The script is read-only except for an explicitly supplied ``--json`` file.
* ``--until`` early stopping assumes that transcript rows are appended in timestamp
  order.

Note: a project slug normally starts with ``-``.  On the command line, pass it as
``--project=-example-slug``; the equal-sign form avoids argparse treating it as an
unknown option.
"""

from __future__ import annotations

import argparse
import datetime as dt
import glob
import hashlib
import json
import os
import re
import statistics
import subprocess
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

TZ = dt.timezone(dt.timedelta(hours=8))
EPOCH = dt.datetime(1970, 1, 1, tzinfo=TZ)
CONTINUATION_WORDS = (
    "继续", "确认", "执行", "合并", "开始", "派工", "push", "部署", "提交", "好",
    "可以", "是", "否", "y", "yes", "ok", "重试", "下一步", "按", "照", "都", "全部",
)
STAGE_NAMES = {
    "duo-intake": "intake(需求整理)",
    "duo-dispatch": "dispatch(派工)",
    "duo-review": "review(验收)",
    "duo-summary": "summary(总结)",
    "duo-status": "status(看板)",
    "duo-setup": "setup(初始化)",
    "duo-handoff": "handoff",
}
BASE_KEYS = {
    "intake", "dispatch", "review", "summary", "status", "setup", "handoff",
}
SKILL_TITLE_RE = re.compile(r"^#.*[（(](duo-[A-Za-z0-9_-]+)[)）]", re.MULTILINE)
SKILL_DIR_RE = re.compile(r"^Base directory for this skill:\s*(\S+)", re.MULTILINE)
COMMAND_RE = re.compile(r"<command-name>([^<]{0,120})</command-name>")
TICKET_RE = re.compile(r"(?:issues|briefs)/(\d{2})-[^/\"\\]*\.md")
REJECT_RE = re.compile(r"— REJECT（Rejects:")
DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")
CODEX_NAME_RE = re.compile(r"^(\d{2})-codex.*\.log$")
CODEX_FIRST_RE = re.compile(r"^\d{2}-codex\.log$")
TOKENS_USED_RE = re.compile(r"^\s*tokens used\s*$", re.IGNORECASE)
TOKEN_NUMBER_RE = re.compile(r"^\s*([\d,]+)\s*$")
ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")
USAGE_COMPONENTS = (
    "input_tokens",
    "cache_read_input_tokens",
    "cache_creation_input_tokens",
    "output_tokens",
)


class UsageError(Exception):
    """A controlled command/data-selection error (never transcript content)."""


@dataclass
class Event:
    ln: int
    ts: Optional[dt.datetime]
    kind: str
    text: str = ""
    skill: str = ""
    bytes: int = 0
    tool: str = ""
    tool_id: str = ""
    tickets: Set[Tuple[str, int]] = field(default_factory=set)
    agent_id: str = ""
    agent_input_bytes: int = 0
    result_bytes: int = 0
    output_file: str = ""
    poll_bytes: int = 0


@dataclass
class Call:
    ln: int
    ts: Optional[dt.datetime]
    prompt: int = 0
    output: int = 0


@dataclass
class SessionData:
    path: str
    slug: str
    sid: str
    events: List[Event] = field(default_factory=list)
    calls: List[Call] = field(default_factory=list)
    compactions: List[int] = field(default_factory=list)
    bad_rows: int = 0
    call_map: Dict[str, Dict[str, Any]] = field(default_factory=dict)


@dataclass
class Segment:
    session: SessionData
    start_line: int
    end_line: int
    boundary: Optional[Event]
    calls: List[Call]
    skills: List[str]
    stage: str
    is_continuation: bool
    start_ctx: int
    prompt: int
    output: int
    active_min: float
    wall_min: float
    compactions: int
    tickets: Set[Tuple[str, int]]
    agent_results: List[Event]
    window_since: Optional[dt.datetime] = None

    @property
    def sid(self) -> str:
        return self.session.sid

    @property
    def base_stage(self) -> str:
        return self.stage[2:] if self.stage.startswith("续:") else self.stage

    @property
    def stage_key(self) -> str:
        return self.base_stage.split("(", 1)[0].split(":", 1)[-1]


def parse_time(value: str) -> dt.datetime:
    value = value.strip()
    normalized = value[:-1] + "+00:00" if value.endswith("Z") else value
    try:
        parsed = dt.datetime.fromisoformat(normalized)
    except ValueError:
        for pattern in ("%Y-%m-%d %H:%M", "%Y-%m-%d"):
            try:
                parsed = dt.datetime.strptime(value, pattern)
                break
            except ValueError:
                continue
        else:
            raise UsageError("invalid time (use YYYY-MM-DD, YYYY-MM-DD HH:MM, or ISO 8601)")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=TZ)
    return parsed.astimezone(TZ)


def row_time(row: Dict[str, Any]) -> Optional[dt.datetime]:
    raw = row.get("timestamp")
    if not isinstance(raw, str) or not raw:
        return None
    try:
        value = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
        parsed = dt.datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(TZ)
    except ValueError:
        return None


def texts_from_content(content: Any) -> List[str]:
    if isinstance(content, str):
        return [content]
    if not isinstance(content, list):
        return []
    return [
        str(block.get("text", ""))
        for block in content
        if isinstance(block, dict) and block.get("type") == "text"
    ]


def tool_result_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ""
    chunks: List[str] = []
    for block in content:
        if not isinstance(block, dict):
            continue
        if block.get("type") == "text":
            chunks.append(str(block.get("text", "")))
        elif block.get("type") == "tool_result":
            chunks.append(tool_result_text(block.get("content")))
    return "\n".join(chunks)


def utf8_size(value: Any) -> int:
    return len(value.encode("utf-8", errors="replace")) if isinstance(value, str) else 0


def skill_name(text: str) -> str:
    title = SKILL_TITLE_RE.search(text)
    if title:
        return title.group(1)
    directory = SKILL_DIR_RE.search(text)
    if directory:
        return os.path.basename(directory.group(1).rstrip("/"))
    return ""


def human_boundary_event(ln: int, ts: Optional[dt.datetime], text: str) -> Optional[Event]:
    stripped = text.lstrip()
    if stripped.startswith(("<task-notification>", "<system-reminder>", "<cross-session-message")):
        return None
    if stripped.startswith(("[Request interrupted", "<local-command-caveat>", "<local-command-stdout>")):
        return None
    if stripped.startswith("Another Claude session sent a message"):
        return None
    if stripped.startswith("[Image: original"):
        return None
    command = COMMAND_RE.search(text)
    if command:
        name = command.group(1).strip().lstrip("/")
        if name.startswith("duo-"):
            return Event(ln=ln, ts=ts, kind="human", text=text, skill=name)
        return None
    if stripped.startswith("This session is being continued from a previous conversation"):
        return None
    if stripped.startswith("Base directory for this skill:"):
        return None
    if text.strip():
        return Event(ln=ln, ts=ts, kind="human", text=text)
    return None


def is_short_continuation(event: Event) -> bool:
    if event.skill:
        return True
    text = event.text.strip()
    if text in CONTINUATION_WORDS:
        return True
    return len(text) <= 6 and any(word in text for word in CONTINUATION_WORDS)


def process_transcript(
    path: str,
    slug: str,
    sid: str,
    until: Optional[dt.datetime],
    side_agent: bool = False,
) -> SessionData:
    data = SessionData(path=path, slug=slug, sid=sid)
    seen_result_hashes: Set[str] = set()
    agent_id = ""
    agent_ids: Set[str] = set()
    agent_output_files: Dict[str, str] = {}
    last_agent_input_bytes = 0
    agent_input_sizes: Dict[str, int] = {}
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        for line_number, raw_line in enumerate(handle, 1):
            try:
                row = json.loads(raw_line)
            except (json.JSONDecodeError, ValueError):
                data.bad_rows += 1
                continue
            if not isinstance(row, dict):
                data.bad_rows += 1
                continue
            ts = row_time(row)
            if until is not None and ts is not None and ts >= until:
                break
            if not agent_id and isinstance(row.get("agentId"), str):
                agent_id = row["agentId"]
            row_type = str(row.get("type", ""))

            if row_type == "system" and row.get("subtype") == "compact_boundary":
                data.compactions.append(line_number)
                data.events.append(Event(ln=line_number, ts=ts, kind="compact"))
                continue

            if row_type == "user" and not row.get("isMeta"):
                content = (row.get("message") or {}).get("content")
                tool_use_result = row.get("toolUseResult")
                if isinstance(tool_use_result, dict):
                    returned_agent = str(tool_use_result.get("agentId") or "")
                    if returned_agent:
                        agent_ids.add(returned_agent)
                        receipt_id = ""
                        if isinstance(content, list):
                            receipt_id = next(
                                (
                                    str(block.get("tool_use_id", ""))
                                    for block in content
                                    if isinstance(block, dict) and block.get("type") == "tool_result"
                                ),
                                "",
                            )
                        input_bytes = agent_input_sizes.pop(receipt_id, last_agent_input_bytes)
                    output_file = str(tool_use_result.get("outputFile") or "")
                    if output_file:
                        agent_output_files[returned_agent] = output_file
                        data.events.append(
                            Event(
                                ln=line_number,
                                ts=ts,
                                kind="agent_result",
                                agent_id=returned_agent,
                                agent_input_bytes=input_bytes,
                                bytes=utf8_size(json.dumps(tool_use_result, ensure_ascii=False)),
                                output_file=output_file,
                            )
                        )
                texts = texts_from_content(content)
                for text in texts:
                    if text.lstrip().startswith("<task-notification>"):
                        matched_agent = next(
                            (candidate for candidate in agent_ids if candidate and candidate[:12] in text),
                            "",
                        )
                        if matched_agent:
                            data.events.append(
                                Event(
                                    ln=line_number,
                                    ts=ts,
                                    kind="task_notification",
                                    agent_id=matched_agent,
                                    bytes=utf8_size(text),
                                )
                            )
                    injection = SKILL_DIR_RE.search(text.lstrip())
                    if injection:
                        name = skill_name(text)
                        if name:
                            data.events.append(
                                Event(
                                    ln=line_number,
                                    ts=ts,
                                    kind="skill",
                                    text="",
                                    skill=name,
                                    bytes=utf8_size(text),
                                )
                            )
                        continue
                    boundary = human_boundary_event(line_number, ts, text)
                    if boundary is not None:
                        data.events.append(boundary)
                if side_agent:
                    for block in content if isinstance(content, list) else []:
                        if isinstance(block, dict) and block.get("type") == "tool_result":
                            text = tool_result_text(block.get("content"))
                            digest = hashlib.sha256(text.encode("utf-8", errors="replace")).hexdigest()
                            if text and digest not in seen_result_hashes:
                                seen_result_hashes.add(digest)
                                data.events.append(
                                    Event(ln=line_number, ts=ts, kind="tool_result", bytes=utf8_size(text))
                                )
                continue

            if row_type == "user" and row.get("isMeta"):
                # Meta skill-body rows are injection sources, but never boundaries.
                for text in texts_from_content((row.get("message") or {}).get("content")):
                    if SKILL_DIR_RE.search(text.lstrip()):
                        name = skill_name(text)
                        if name:
                            data.events.append(
                                Event(
                                    ln=line_number,
                                    ts=ts,
                                    kind="skill",
                                    text="",
                                    skill=name,
                                    bytes=utf8_size(text),
                                )
                            )
                continue

            if row_type != "assistant":
                continue
            message = row.get("message") or {}
            if message.get("model") == "<synthetic>":
                continue
            usage = message.get("usage")
            if isinstance(usage, dict) and "input_tokens" in usage:
                message_id = str(message.get("id") or f"noid-l{line_number}")
                grouped = data.call_map.setdefault(
                    message_id,
                    {
                        "ln": line_number,
                        "ts": ts,
                        "input_tokens": 0,
                        "cache_read_input_tokens": 0,
                        "cache_creation_input_tokens": 0,
                        "output": 0,
                    },
                )
                for component in USAGE_COMPONENTS[:3]:
                    grouped[component] = max(grouped[component], int(usage.get(component) or 0))
                grouped["output"] = max(grouped["output"], int(usage.get("output_tokens") or 0))

            for block in message.get("content") or []:
                if not isinstance(block, dict) or block.get("type") != "tool_use":
                    continue
                tool = str(block.get("name", ""))
                tool_id = str(block.get("id", ""))
                tool_input = block.get("input") or {}
                event = Event(ln=line_number, ts=ts, kind="tool_use", tool=tool, tool_id=tool_id)
                if tool in {"Write", "Edit"}:
                    blob = json.dumps(tool_input, ensure_ascii=False)
                    event.tickets = {
                        ("issues" if match.group(0).startswith("issues/") else "briefs", int(match.group(1)))
                        for match in TICKET_RE.finditer(blob)
                    }
                if tool == "Agent":
                    event.agent_input_bytes = len(
                        json.dumps(tool_input, ensure_ascii=False).encode("utf-8", errors="replace")
                    )
                    last_agent_input_bytes = event.agent_input_bytes
                    agent_input_sizes[tool_id] = event.agent_input_bytes
                elif tool in {"Read", "Bash", "Grep", "Glob"} and agent_ids:
                    poll_blob = json.dumps(tool_input, ensure_ascii=False)
                    matched_agent = ""
                    for candidate in agent_ids:
                        if (
                            candidate[:16] in poll_blob
                            or ("/tasks/" + candidate[:10]) in poll_blob
                            or (agent_output_files.get(candidate, "") and agent_output_files[candidate] in poll_blob)
                        ):
                            matched_agent = candidate
                            break
                    if matched_agent:
                        event.agent_id = matched_agent
                        event.poll_bytes = utf8_size(poll_blob)
                data.events.append(event)
                continue

    data.calls = [
        Call(
            ln=item["ln"],
            ts=item["ts"],
            prompt=item["input_tokens"]
            + item["cache_read_input_tokens"]
            + item["cache_creation_input_tokens"],
            output=item["output"],
        )
        for item in data.call_map.values()
    ]
    data.calls.sort(key=lambda call: call.ln)
    if not agent_id:
        match = re.search(r"agent-([A-Za-z0-9-]+)\.jsonl$", os.path.basename(path))
        agent_id = match.group(1) if match else ""
    if agent_id:
        # Kept on data via an Event-like marker is unnecessary; expose through a setdefault.
        setattr(data, "agent_id", agent_id)
    return data


def session_agent_id(data: SessionData) -> str:
    return str(getattr(data, "agent_id", ""))


def segment_stage(
    labels_so_far: List[Tuple[str, bool]],
    boundary: Optional[Event],
    skills: Sequence[str],
) -> Tuple[str, bool]:
    if skills:
        first = skills[0]
        mapped = STAGE_NAMES.get(first, "其它技能:" + first)
        remainder = [name for name in skills[1:] if name != first]
        if remainder:
            mapped += "+" + "+".join(remainder)
        return mapped, False
    if boundary is None:
        return "会话开头(无输入)", False
    previous = labels_so_far[-1] if labels_so_far else None
    previous_base = previous[0][2:] if previous and previous[0].startswith("续:") else (previous[0] if previous else "")
    previous_key = previous_base.split("(", 1)[0].split(":", 1)[-1]
    if (
        previous
        and not previous[0].startswith("其它技能:")
        and previous_key in BASE_KEYS
        and is_short_continuation(boundary)
    ):
        return "续:" + previous_base, True
    return "自由输入(阶段外)", False


def build_segments(data: SessionData, since: Optional[dt.datetime]) -> List[Segment]:
    calls = [
        call
        for call in data.calls
        if call.ts is None or ((since is None or call.ts >= since))
    ]
    if not calls:
        return []
    events = sorted(data.events, key=lambda event: event.ln)
    boundaries = [event for event in events if event.kind == "human"]
    starts = [0] + [event.ln for event in boundaries]
    segment_skills: Dict[int, List[str]] = defaultdict(list)
    segment_tickets: Dict[int, Set[Tuple[str, int]]] = defaultdict(set)
    segment_agents: Dict[int, List[Event]] = defaultdict(list)
    compact_times = {
        event.ln: event.ts
        for event in events
        if event.kind == "compact"
    }
    compact_lines = {
        line
        for line, timestamp in compact_times.items()
        if since is None or timestamp is None or timestamp >= since
    }

    def segment_index(line: int) -> int:
        index = 0
        for position, start in enumerate(starts):
            if start <= line:
                index = position
            else:
                break
        return index

    for event in events:
        index = segment_index(event.ln)
        if event.kind == "skill" and event.bytes > 0 and event.skill:
            if event.skill not in segment_skills[index]:
                segment_skills[index].append(event.skill)
        elif event.kind == "tool_use" and event.tickets and (since is None or event.ts is None or event.ts >= since):
            segment_tickets[index].update(event.tickets)
        elif event.kind == "agent_result" and (since is None or event.ts is None or event.ts >= since):
            segment_agents[index].append(event)

    segments: List[Segment] = []
    labels: List[Tuple[str, bool]] = []
    for index, start in enumerate(starts):
        end = starts[index + 1] if index + 1 < len(starts) else 10**12
        segment_calls = [call for call in calls if start <= call.ln < end]
        if not segment_calls:
            continue
        boundary = boundaries[index - 1] if index else None
        stage, continuation = segment_stage(labels, boundary, segment_skills.get(index, []))
        labels.append((stage, continuation))
        active = 0.0
        for previous, current in zip(segment_calls, segment_calls[1:]):
            if previous.ts is not None and current.ts is not None:
                gap = (current.ts - previous.ts).total_seconds()
                if 0 < gap < 1800:
                    active += gap
        first_ts, last_ts = segment_calls[0].ts, segment_calls[-1].ts
        wall = (last_ts - first_ts).total_seconds() / 60 if first_ts and last_ts else 0.0
        prompt = sum(call.prompt for call in segment_calls)
        output = sum(call.output for call in segment_calls)
        segments.append(
            Segment(
                session=data,
                start_line=start,
                end_line=end,
                boundary=boundary,
                calls=segment_calls,
                skills=list(segment_skills.get(index, [])),
                stage=stage,
                is_continuation=continuation,
                start_ctx=segment_calls[0].prompt,
                prompt=prompt,
                output=output,
                active_min=active / 60,
                wall_min=wall,
                compactions=sum(start <= line < end for line in compact_lines),
                tickets=set(segment_tickets.get(index, set())),
                agent_results=list(segment_agents.get(index, [])),
                window_since=since,
            )
        )
    return segments


def default_project_slug() -> str:
    return re.sub(r"[^A-Za-z0-9]", "-", os.path.abspath(os.getcwd()))


def list_main_files(
    root: str,
    project: Optional[str],
    prefixes: Sequence[str],
    project_is_default: bool = False,
) -> List[SessionData]:
    if not os.path.isdir(root):
        raise UsageError(f"transcript root not found: {root}")
    slugs = [project] if project else sorted(
        name for name in os.listdir(root) if os.path.isdir(os.path.join(root, name))
    )
    files: List[Tuple[str, str, str]] = []
    if project:
        slug_dir = os.path.join(root, project)
        if not os.path.isdir(slug_dir):
            if project_is_default and not prefixes:
                return []
            raise UsageError(f"project slug not found under root: {project}")
        for prefix in prefixes:
            matches = sorted(glob.glob(os.path.join(slug_dir, prefix + "*.jsonl")))
            if len(matches) != 1:
                label = "ambiguous" if len(matches) > 1 else "no match"
                details = ", ".join(os.path.basename(path) for path in matches) or "-"
                raise UsageError(f"session prefix {prefix}: {label} ({details})")
            path = matches[0]
            files.append((project, os.path.basename(path)[:-6], path))
    else:
        for prefix in prefixes:
            matches: List[Tuple[str, str]] = []
            for slug in slugs:
                for path in glob.glob(os.path.join(root, slug, prefix + "*.jsonl")):
                    matches.append((slug, path))
            if len(matches) != 1:
                label = "ambiguous" if len(matches) > 1 else "no match"
                details = "; ".join(slug + "/" + os.path.basename(path) for slug, path in matches) or "-"
                raise UsageError(f"session prefix {prefix}: {label} ({details})")
            slug, path = matches[0]
            files.append((slug, os.path.basename(path)[:-6], path))
    if not prefixes:
        for slug in slugs:
            for path in sorted(glob.glob(os.path.join(root, slug, "*.jsonl"))):
                files.append((slug, os.path.basename(path)[:-6], path))
    files.sort(key=lambda item: (item[2], item[1]))
    return [SessionData(path=path, slug=slug, sid=sid) for slug, sid, path in files]


def load_main_sessions(args: argparse.Namespace) -> Tuple[List[SessionData], List[Segment]]:
    placeholders = list_main_files(
        args.root,
        args.project,
        args.sessions,
        project_is_default=args.project_is_default,
    )
    loaded: List[SessionData] = []
    segments: List[Segment] = []
    for placeholder in placeholders:
        data = process_transcript(placeholder.path, placeholder.slug, placeholder.sid, args.until)
        loaded.append(data)
        segments.extend(build_segments(data, args.since))
    return loaded, segments


def load_side_agents(
    main_sessions: Sequence[SessionData],
    since: Optional[dt.datetime],
    until: Optional[dt.datetime],
) -> Dict[Tuple[str, str], List[SessionData]]:
    result: Dict[Tuple[str, str], List[SessionData]] = defaultdict(list)
    for main in main_sessions:
        session_dir = os.path.join(os.path.dirname(main.path), main.sid)
        paths = glob.glob(os.path.join(session_dir, "subagents", "agent-*.jsonl"))
        for path in sorted(set(paths)):
            sid = os.path.basename(path)[:-6]
            data = process_transcript(path, main.slug, sid, until, side_agent=True)
            if since is not None and data.calls:
                kept = [call for call in data.calls if call.ts is None or call.ts >= since]
                data.calls = kept
            result[(main.slug, main.sid)].append(data)
    return result


def polling_cost(
    segment: Segment,
    result_event: Event,
    rate: float,
) -> float:
    total = 0.0
    for event in segment.session.events:
        if (
            event.kind != "tool_use"
            or not event.poll_bytes
            or event.agent_id[:14] != result_event.agent_id[:14]
            or event.ln <= result_event.ln
        ):
            continue
        next_compact = min(
            [line for line in segment.session.compactions if line > event.ln] + [10**12]
        )
        carried = sum(
            1
            for call in segment.session.calls
            if event.ln < call.ln < next_compact
            and (call.ts is None or segment.window_since is None or call.ts >= segment.window_since)
        )
        total += rate * event.poll_bytes / 1024.0 * carried
    return total


def linked_side_agents(
    segment: Segment,
    side_map: Dict[Tuple[str, str], List[SessionData]],
    fallback_rate: float = 250.0,
) -> Tuple[float, int]:
    if not segment.agent_results:
        return 0.0, 0
    candidates = side_map.get((segment.session.slug, segment.session.sid), [])
    total_cost = 0.0
    count = 0
    for result_event in segment.agent_results:
        aid = result_event.agent_id
        next_compact = min(
            [line for line in segment.session.compactions if line > result_event.ln] + [10**12]
        )
        side = next(
            (item for item in candidates if session_agent_id(item)[:14] == aid[:14]),
            None,
        )
        if side is None:
            continue
        count += 1
        swallowed = sum(event.bytes for event in side.events if event.kind == "tool_result")
        rate = fallback_rate
        notification = next(
            (
                event
                for event in segment.session.events
                if event.kind == "task_notification" and event.agent_id[:14] == aid[:14] and event.ln > result_event.ln
            ),
            None,
        )
        notification_cost = 0.0
        if notification is not None:
            notification_compact = min(
                [line for line in segment.session.compactions if line > notification.ln] + [10**12]
            )
            notification_carried = sum(
                1
                for call in segment.session.calls
                if notification.ln < call.ln < notification_compact
                and (call.ts is None or segment.window_since is None or call.ts >= segment.window_since)
            )
            notification_cost = rate * notification.bytes / 1024.0 * notification_carried
        carried = sum(
            1
            for call in segment.session.calls
            if result_event.ln < call.ln < next_compact
            and (call.ts is None or segment.window_since is None or call.ts >= segment.window_since)
        )
        inline = rate * swallowed / 1024.0 * carried
        side_prompt = sum(call.prompt for call in side.calls)
        side_output = sum(call.output for call in side.calls)
        receipt_cost = rate * result_event.bytes / 1024.0 * carried
        agent_prompt_cost = rate * result_event.agent_input_bytes / 1024.0 * carried
        actual = (
            side_prompt
            + side_output
            + receipt_cost
            + agent_prompt_cost
            + notification_cost
            + polling_cost(segment, result_event, rate)
        )
        # Per-ticket "side-agent Σ" is the sub-agent's own prompt+output only
        # (issue §4.2 / reference B50); the full actual cost belongs to the ratio.
        total_cost += side_prompt + side_output
    return total_cost, count


def side_agent_context(
    main_sessions: Sequence[SessionData],
    segments: Sequence[Segment],
    side_map: Dict[Tuple[str, str], List[SessionData]],
) -> Dict[str, Any]:
    ratios: List[float] = []
    worthwhile = 0
    not_worthwhile = 0
    for segment in segments:
        if not segment.agent_results:
            continue
        for result_event in segment.agent_results:
            next_compact = min(
                [line for line in segment.session.compactions if line > result_event.ln] + [10**12]
            )
            side = next(
                (
                    item
                    for item in side_map.get((segment.session.slug, segment.session.sid), [])
                    if session_agent_id(item)[:14] == result_event.agent_id[:14]
                ),
                None,
            )
            if side is None:
                continue
            swallowed = sum(event.bytes for event in side.events if event.kind == "tool_result")
            rate = 250.0
            carried = sum(
                1
                for call in segment.session.calls
                if result_event.ln < call.ln < next_compact
                and (call.ts is None or segment.window_since is None or call.ts >= segment.window_since)
            )
            notification = next(
                (
                    event
                    for event in segment.session.events
                    if event.kind == "task_notification"
                    and event.agent_id[:14] == result_event.agent_id[:14]
                    and event.ln > result_event.ln
                ),
                None,
            )
            notification_cost = 0.0
            if notification is not None:
                notification_compact = min(
                    [line for line in segment.session.compactions if line > notification.ln] + [10**12]
                )
                notification_carried = sum(
                    1
                    for call in segment.session.calls
                    if notification.ln < call.ln < notification_compact
                    and (call.ts is None or segment.window_since is None or call.ts >= segment.window_since)
                )
                notification_cost = rate * notification.bytes / 1024.0 * notification_carried
            inline = rate * swallowed / 1024.0 * carried
            actual = (
                sum(call.prompt for call in side.calls)
                + sum(call.output for call in side.calls)
                + rate * result_event.bytes / 1024.0 * carried
                + notification_cost
                + polling_cost(segment, result_event, rate)
            )
            if actual <= 0:
                continue
            ratio = inline / actual
            ratios.append(ratio)
            if ratio > 1:
                worthwhile += 1
            else:
                not_worthwhile += 1
    _ = main_sessions
    return {
        "subagent_inline_actual_median": round(statistics.median(ratios), 2) if ratios else None,
        "subagent_worthwhile": worthwhile,
        "subagent_not_worthwhile": not_worthwhile,
    }


def aggregate_stages(segments: Sequence[Segment]) -> List[Dict[str, Any]]:
    grouped: Dict[str, Dict[str, Any]] = {}
    for segment in segments:
        row = grouped.setdefault(
            segment.base_stage,
            {
                "stage": segment.base_stage,
                "segments": 0,
                "continuations": 0,
                "calls": 0,
                "prompt_output": 0,
                "start_ctx": [],
                "compactions": 0,
            },
        )
        row["segments"] += 1
        row["continuations"] += int(segment.is_continuation)
        row["calls"] += len(segment.calls)
        row["prompt_output"] += segment.prompt + segment.output
        row["start_ctx"].append(segment.start_ctx)
        row["compactions"] += segment.compactions
    rows = list(grouped.values())
    for row in rows:
        row["median_start_ctx"] = statistics.median(row.pop("start_ctx"))
    rows.sort(key=lambda item: (-item["prompt_output"], item["stage"]))
    return rows


def per_ticket_costs(
    segments: Sequence[Segment], side_map: Dict[Tuple[str, str], List[SessionData]]
) -> Dict[str, Dict[str, Dict[str, Any]]]:
    values: Dict[str, Dict[str, List[Tuple[float, int]]]] = {
        "dispatch": {"strict": [], "loose": []},
        "review": {"strict": [], "loose": []},
    }
    for segment in segments:
        key = segment.stage_key
        if key not in ("dispatch", "review") or not segment.tickets:
            continue
        side_cost, _ = linked_side_agents(segment, side_map)
        ticket_count = len({number for _, number in segment.tickets})
        cost = (segment.prompt + segment.output + side_cost) / ticket_count
        values[key]["loose"].append((cost, ticket_count))
        if not segment.is_continuation:
            values[key]["strict"].append((cost, ticket_count))
    output: Dict[str, Dict[str, Dict[str, Any]]] = {}
    for stage, modes in values.items():
        output[stage] = {}
        for mode, pairs in modes.items():
            costs = [pair[0] for pair in pairs]
            output[stage][mode] = {
                "segments": len(pairs),
                "tickets": sum(pair[1] for pair in pairs),
                "mean": round(sum(costs) / len(costs)) if costs else None,
                "median": round(statistics.median(costs)) if costs else None,
            }
    return output


def context_metrics(
    segments: Sequence[Segment],
    side_map: Dict[Tuple[str, str], List[SessionData]],
    since: Optional[dt.datetime],
) -> Dict[str, Any]:
    all_calls = [call for segment in segments for call in segment.calls]
    contexts = [call.prompt for call in all_calls]
    compactions = sum(segment.compactions for segment in segments)
    reinjections = 0
    reinjection_bytes = 0
    session_by_id = {session.sid: session for session in (segment.session for segment in segments)}
    for session in sorted(session_by_id.values(), key=lambda item: item.sid):
        counts: Counter[str] = Counter()
        for event in session.events:
            if (
                event.kind == "skill"
                and event.skill
                and event.bytes > 0
                and (since is None or event.ts is None or event.ts >= since)
            ):
                counts[event.skill] += 1
                if counts[event.skill] > 1:
                    reinjections += 1
                    reinjection_bytes += event.bytes
    prompt = sum(call.prompt for call in all_calls)
    first_contexts = [segment.start_ctx for segment in segments]
    fixed_ratio = (
        statistics.median(first_contexts) * len(all_calls) / prompt if prompt and first_contexts else 0.0
    )
    result = {
        "median_ctx_per_call": round(statistics.median(contexts)) if contexts else 0,
        "compactions": compactions,
        "reinject_count": reinjections,
        "reinject_kb": round(reinjection_bytes / 1024.0, 1),
        "fixed_overhead_ratio": round(fixed_ratio, 4),
    }
    result.update(side_agent_context([], segments, side_map))
    return result


def codex_log_tokens(path: str) -> Optional[int]:
    pending = False
    checked = 0
    last: Optional[int] = None
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        for raw_line in handle:
            line = ANSI_RE.sub("", raw_line.rstrip("\r\n"))
            if pending:
                match = TOKEN_NUMBER_RE.match(line)
                if match:
                    last = int(match.group(1).replace(",", ""))
                    pending = False
                    continue
                checked += 1
                if checked >= 4:
                    pending = False
                continue
            if TOKENS_USED_RE.match(line):
                pending = True
                checked = 0
    return last


def guardrail_metrics(
    scratch: Optional[str], since: Optional[dt.datetime], until: Optional[dt.datetime]
) -> Tuple[Dict[str, Any], int]:
    reject_rounds = 0
    reject_skipped = 0
    codex_total = 0
    codex_rework = 0
    if scratch and os.path.isdir(scratch):
        for path in glob.glob(os.path.join(scratch, "*", "issues", "*.md")):
            try:
                with open(path, "r", encoding="utf-8", errors="replace") as handle:
                    for raw_line in handle:
                        if not REJECT_RE.search(raw_line):
                            continue
                        date = DATE_RE.search(raw_line)
                        if not date:
                            continue
                        try:
                            timestamp = parse_time(date.group(0))
                        except UsageError:
                            reject_skipped += 1
                            continue
                        if (since is None or timestamp >= since) and (until is None or timestamp < until):
                            reject_rounds += 1
            except OSError:
                continue
        for path in glob.glob(os.path.join(scratch, "*", "logs", "*codex*.log")):
            name = os.path.basename(path)
            match = CODEX_NAME_RE.match(name)
            tokens = codex_log_tokens(path) or 0
            codex_total += tokens
            if match and not CODEX_FIRST_RE.match(name):
                codex_rework += tokens
    since_text = (since or EPOCH).isoformat()
    until_text = (until or dt.datetime.now(TZ)).isoformat()
    rollbacks = 0
    try:
        process = subprocess.run(
            ["git", "log", "--since=" + since_text, "--until=" + until_text, "--pretty=%s"],
            check=False,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=5,
        )
        if process.returncode == 0:
            for subject in process.stdout.splitlines():
                lowered = subject.lower()
                if lowered.startswith("revert") or "回滚" in subject or "回退" in subject:
                    rollbacks += 1
    except (OSError, subprocess.SubprocessError):
        rollbacks = 0
    metrics = {
        "reject_rounds": reject_rounds,
        "codex_rework_ratio": round(codex_rework / codex_total, 4) if codex_total else 0.0,
        "rollbacks": rollbacks,
    }
    return metrics, reject_skipped


def format_wan(value: float) -> str:
    return f"{value / 10000.0:.1f}万"


def format_tokens(value: int) -> str:
    if abs(value) >= 100_000_000:
        return f"{value / 100_000_000:.2f}亿"
    if abs(value) >= 10000:
        return f"{value / 10000.0:.1f}万"
    return str(value)


def format_time(value: Optional[dt.datetime]) -> str:
    return value.strftime("%Y-%m-%d %H:%M %z").replace("+0800", "+08:00") if value else "-"


def render_markdown(payload: Dict[str, Any], bad_rows: int) -> str:
    reject_skipped = payload.get("params", {}).get("reject_skipped_dates", 0)
    lines: List[str] = ["## duo-status 用量报表", ""]
    params = payload["params"]
    lines.extend(
        [
            "### 范围",
            "",
            "| 字段 | 值 |",
            "|---|---|",
            f"| 会话 | {', '.join(params['sessions']) if params['sessions'] else params['project']} |",
            f"| 会话数 | {payload['range']['session_count']} |",
            f"| 时间窗 | {payload['range']['since']} ~ {payload['range']['until']} |",
            f"| 调用 | {payload['range']['calls']} |",
            "",
            "### 阶段成本",
            "",
            "| 阶段 | 段数 | 其中续段 | 调用 | Σ(提示+输出) | 段首 ctx 中位 | 段内压缩次数 |",
            "|---|---:|---:|---:|---:|---:|---:|",
        ]
    )
    for row in payload["stages"]:
        lines.append(
            "| {stage} | {segments} | {continuations} | {calls} | {tokens} | {ctx} | {compactions} |".format(
                stage=row["stage"],
                segments=row["segments"],
                continuations=row["continuations"],
                calls=row["calls"],
                tokens=format_wan(row["prompt_output"]),
                ctx=format_wan(row["median_start_ctx"]),
                compactions=row["compactions"],
            )
        )
    lines.append(
        "| 合计 | {segments} |  | {calls} | {tokens} |  | {compactions} |".format(
            segments=sum(row["segments"] for row in payload["stages"]),
            calls=payload["range"]["calls"],
            tokens=format_wan(sum(row["prompt_output"] for row in payload["stages"])),
            compactions=sum(row["compactions"] for row in payload["stages"]),
        )
    )
    lines.extend(["", "### 单票成本", "", "| 阶段 | 口径 | 段数 | 票数 | 均 | 中位 |", "|---|---|---:|---:|---:|---:|"])
    for stage in ("dispatch", "review"):
        for mode in ("strict", "loose"):
            row = payload["per_ticket"][stage][mode]
            lines.append(
                "| {stage} | {mode} | {segments} | {tickets} | {mean} | {median} |".format(
                    stage=stage,
                    mode=mode,
                    segments=row["segments"],
                    tickets=row["tickets"],
                    mean=format_wan(row["mean"]) if row["mean"] is not None else "-",
                    median=format_wan(row["median"]) if row["median"] is not None else "-",
                )
            )
    context = payload["context"]
    lines.extend(
        [
            "",
            "### 上下文",
            "",
            "| 指标 | 值 |",
            "|---|---:|",
            f"| 中位 ctx/次 | {format_wan(context['median_ctx_per_call'])} |",
            f"| 自动压缩次数 | {context['compactions']} |",
            f"| 压缩后重注入 | {context['reinject_count']} 次 / {context['reinject_kb']} KB |",
            f"| 固定开销占比 | {context['fixed_overhead_ratio'] * 100:.1f}% |",
        ]
    )
    median_ratio = context["subagent_inline_actual_median"]
    lines.append(f"| 子代理内联/实际比 | {median_ratio if median_ratio is not None else '-'} |")
    lines.append(
        f"| 子代理判断 | 划算 {context['subagent_worthwhile']} / 不划算 {context['subagent_not_worthwhile']} |"
    )
    guard = payload["guardrails"]
    lines.extend(
        [
            "",
            "### 护栏",
            "",
            "| 指标 | 值 |",
            "|---|---:|",
            f"| 验收打回轮数 | {guard['reject_rounds']} |",
            f"| codex 返工占比 | {guard['codex_rework_ratio'] * 100:.1f}% |",
            f"| 合并后回滚数 | {guard['rollbacks']} |",
            "",
            "> codex 日志取不到用量时按 0 计入占比的分母。跳过损坏行 "
            + str(bad_rows)
            + "；REJECT 小节日期无法解析跳过 "
            + str(reject_skipped)
            + " 条。子代理折算率固定 250 tokens/KB（未按主线拟合）；codex 返工占比不按时间窗过滤。",
        ]
    )
    return "\n".join(lines) + "\n"


def comparison_rows(before: Dict[str, Any], after: Dict[str, Any]) -> List[Dict[str, str]]:
    rows: List[Dict[str, str]] = []
    for stage in ("dispatch", "review"):
        for mode in ("strict", "loose"):
            old = before["per_ticket"][stage][mode]["median"]
            new = after["per_ticket"][stage][mode]["median"]
            rows.append(
                {
                    "metric": f"{stage} {mode} 单票中位",
                    "before": "-" if old is None else format_wan(old),
                    "after": "-" if new is None else format_wan(new),
                    "change": "-" if old is None or new is None else format_wan(new - old),
                }
            )
            old = before["per_ticket"][stage][mode]["mean"]
            new = after["per_ticket"][stage][mode]["mean"]
            rows.append(
                {
                    "metric": f"{stage} {mode} 单票均",
                    "before": "-" if old is None else format_wan(old),
                    "after": "-" if new is None else format_wan(new),
                    "change": "-" if old is None or new is None else format_wan(new - old),
                }
            )
    labels = {
        "reject_rounds": "打回轮数",
        "codex_rework_ratio": "codex 返工占比",
        "rollbacks": "回滚数",
    }
    for key, label in labels.items():
        old, new = before["guardrails"][key], after["guardrails"][key]
        if key == "codex_rework_ratio":
            rows.append(
                {
                    "metric": label,
                    "before": f"{old * 100:.1f}%",
                    "after": f"{new * 100:.1f}%",
                    "change": f"{(new - old) * 100:.1f}pp",
                }
            )
        else:
            rows.append({"metric": label, "before": str(old), "after": str(new), "change": f"{new - old:+d}"})
    return rows


def render_compare(before: Dict[str, Any], after: Dict[str, Any]) -> str:
    old_median_sum = sum(
        before["per_ticket"][stage]["strict"]["median"] or 0 for stage in ("dispatch", "review")
    )
    new_median_sum = sum(
        after["per_ticket"][stage]["strict"]["median"] or 0 for stage in ("dispatch", "review")
    )
    reduction = (old_median_sum - new_median_sum) / old_median_sum * 100 if old_median_sum else 0.0
    guard = any(after["guardrails"][key] > before["guardrails"][key] for key in before["guardrails"])
    lines = [
        "## usage 快照对照",
        "",
        "| 指标 | 前 | 后 | 变化 |",
        "|---|---:|---:|---:|",
    ]
    for row in comparison_rows(before, after):
        lines.append("| {metric} | {before} | {after} | {change} |".format_map(row))
    lines.append("")
    lines.append(f"达标：单票成本中位降幅 {reduction:.1f}%（目标 ≥35%）→ {'是' if reduction >= 35 else '否'}")
    guard_text = "未恶化" if not guard else "建议水位回退一档"
    reject_delta = after["guardrails"]["reject_rounds"] - before["guardrails"]["reject_rounds"]
    ratio_delta = after["guardrails"]["codex_rework_ratio"] - before["guardrails"]["codex_rework_ratio"]
    rollback_delta = after["guardrails"]["rollbacks"] - before["guardrails"]["rollbacks"]
    lines.append(
        f"护栏：打回轮数 {reject_delta:+d}、返工占比 {ratio_delta * 100:.1f}pp、回滚数 {rollback_delta:+d} → {guard_text}"
    )
    return "\n".join(lines) + "\n"


def build_payload(
    sessions: Sequence[SessionData],
    segments: Sequence[Segment],
    args: argparse.Namespace,
) -> Dict[str, Any]:
    calls = [call for segment in segments for call in segment.calls]
    timestamps = [call.ts for call in calls if call.ts is not None]
    stages = aggregate_stages(segments)
    for stage in stages:
        stage["prompt_output"] = int(stage["prompt_output"])
        stage["median_start_ctx"] = int(stage["median_start_ctx"])
    side_map = load_side_agents(sessions, args.since, args.until)
    guardrails, reject_skipped = guardrail_metrics(args.scratch, args.since, args.until)
    payload: Dict[str, Any] = {
        "range": {
            "session_count": len(sessions),
            "since": format_time(min(timestamps) if timestamps else args.since),
            "until": format_time(max(timestamps) if timestamps else args.until),
            "calls": len(calls),
        },
        "stages": stages,
        "per_ticket": per_ticket_costs(segments, side_map),
        "context": context_metrics(segments, side_map, args.since),
        "guardrails": guardrails,
        "generated_at": dt.datetime.now(TZ).isoformat(timespec="seconds"),
        "params": {
            "root": os.path.abspath(args.root),
            "project": args.project,
            "sessions": args.sessions,
            "since": format_time(args.since),
            "until": format_time(args.until),
            "scratch": os.path.abspath(args.scratch) if args.scratch else None,
            "reject_skipped_dates": reject_skipped,
        },
    }
    return payload


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Aggregate duo transcript usage; slugs beginning with '-' should use --project=<slug>.",
    )
    parser.add_argument("--project", help="project slug under root")
    parser.add_argument("--root", default="~/.claude/projects", help="transcript root (default: ~/.claude/projects)")
    parser.add_argument("--sessions", help="comma-separated session id prefixes")
    parser.add_argument("--since", help="window start; naive times are Asia/Shanghai")
    parser.add_argument("--until", help="window end, exclusive; naive times are Asia/Shanghai")
    parser.add_argument("--scratch", help=".scratch directory for guardrail metrics")
    parser.add_argument("--json", help="write the structured snapshot to this explicit path")
    parser.add_argument("--compare", nargs=2, metavar=("A_JSON", "B_JSON"), help="compare two snapshots")
    args = parser.parse_args(argv)
    project_is_default = args.project is None
    args.sessions = [item.strip() for item in args.sessions.split(",") if item.strip()] if args.sessions else []
    if args.compare and len(args.compare) != 2:
        parser.error("--compare requires exactly two JSON paths")
    if args.compare and any(
        [args.project, args.sessions, args.since, args.until, args.scratch, args.json]
    ):
        parser.error("--compare is mutually exclusive with snapshot options")
    if args.since:
        args.since = parse_time(args.since)
    if args.until:
        args.until = parse_time(args.until)
    if args.since and args.until and args.since >= args.until:
        parser.error("--since must be earlier than --until")
    args.root = os.path.expanduser(args.root)
    if not args.scratch:
        default_scratch = os.path.join(os.getcwd(), ".scratch")
        args.scratch = default_scratch if os.path.isdir(default_scratch) else None
    if not args.project:
        args.project = default_project_slug()
    if project_is_default and args.sessions:
        args.project = None
    args.project_is_default = project_is_default
    return args


def load_json_snapshot(path: str) -> Dict[str, Any]:
    with open(path, "r", encoding="utf-8") as handle:
        value = json.load(handle)
    required = {"range", "stages", "per_ticket", "context", "guardrails", "generated_at", "params"}
    if not isinstance(value, dict) or not required.issubset(value):
        raise UsageError("snapshot JSON is missing required top-level keys")
    return value


def main(argv: Optional[Sequence[str]] = None) -> int:
    try:
        args = parse_args(argv)
        if args.compare:
            before = load_json_snapshot(args.compare[0])
            after = load_json_snapshot(args.compare[1])
            sys.stdout.write(render_compare(before, after))
            return 0
        sessions, segments = load_main_sessions(args)
        if not segments or not any(call for segment in segments for call in segment.calls):
            print("范围内无 API 调用", file=sys.stderr)
            return 1
        payload = build_payload(sessions, segments, args)
        bad_rows = sum(session.bad_rows for session in sessions)
        markdown = render_markdown(payload, bad_rows)
        if args.json:
            with open(args.json, "w", encoding="utf-8", newline="\n") as handle:
                json.dump(payload, handle, ensure_ascii=False, indent=1)
                handle.write("\n")
        sys.stdout.write(markdown)
        return 0
    except UsageError as exc:
        print(f"usage error: {exc}", file=sys.stderr)
        return 2
    except ValueError as exc:
        print("usage error: invalid snapshot JSON", file=sys.stderr)
        return 2
    except OSError as exc:
        print(f"input/output error: {exc.strerror or exc.__class__.__name__}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
