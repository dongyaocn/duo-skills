#!/usr/bin/env node
/**
 * Claude Code 状态栏（duo-quota）：模型 · 本会话上下文 · 本会话 / 全机今日消耗 · GLM 账号余量快照 · 在用钥匙
 *
 *   由 ~/.claude/settings.json 的 statusLine.command（statusline.sh 包装）调起；stdin = Claude Code 的会话 JSON，输出一行（ANSI 颜色）。
 *   零 token、零远端请求：退出码必须为 0 且有输出，否则 Claude Code 会把状态栏置空。
 *
 * 数据来源：
 *   - 上下文：stdin context_window.{current_usage, context_window_size, used_percentage}（Claude Code ≥ 2.1.251）；
 *     老版本无此字段时读 transcript_path 尾部最近一条 assistant.usage 兜底（只读末尾 512KB，不整读）
 *   - 本会话 / 全机今日消耗：~/.config/duo/quota-snapshot.json 的 usage（cron 每 10 分钟刷新；快照过期时后台拉起一次刷新，本次仍用旧快照）
 *   - GLM 账号余量：快照 quota.accounts[].quota.limits（⚠ ≥80% / ⛔ ≥100%；账号级汇总、按钥匙分摊执行，可用性只认活体探测）
 *   - 在用钥匙：claude = 本进程 env ANTHROPIC_AUTH_TOKEN 的指纹对钥匙池（只出指纹）；codex = 快照 quota.codex
 *   - 会话缓存命中：stdin prompt_cache.hit_ratio（有则显示）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fmtCount } from './claude-usage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SNAP = process.env.DUO_QUOTA_SNAPSHOT || path.join(os.homedir(), '.config', 'duo', 'quota-snapshot.json');
const MAX_AGE_MS = 10 * 60 * 1000;
const C = { g: '\x1b[32m', y: '\x1b[33m', r: '\x1b[31m', c: '\x1b[36m', b: '\x1b[1m', dim: '\x1b[2m', e: '\x1b[0m' };
const col = (k, s) => `${C[k]}${s}${C.e}`;
const sep = col('dim', ' │ ');
const sha8 = (t) => crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 8);
const fmtK = (n) => (typeof n !== 'number' ? '—' : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
const fmtHM = (d) => new Date(d).toLocaleTimeString('sv-SE', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' });
const fmtReset = (iso) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(5, 16);
const SHORT = { 小时: 'h', 周: '周', 月: '月' };
const shortLabel = (label) => String(label).replace(/(\d+)(小时|周|月)/, (_, n, u) => `${n === '1' ? '' : n}${SHORT[u]}`);
const LIMIT_ORDER = { 小时: 0, 周: 1, 月: 2 }; // 5 小时窗 → 周窗 → 月窗
const limitOrder = (l) => LIMIT_ORDER[String(l.label).replace(/^\d+/, '')] ?? 9;

const readStdin = () => {
  if (process.stdin.isTTY) return {};
  try { const raw = fs.readFileSync(0, 'utf8'); return raw.trim() ? JSON.parse(raw) : {}; } catch { return {}; }
};

// 上下文占用：优先 stdin context_window；缺失时读 transcript 尾部最近一条 assistant.usage
function contextOf(input) {
  const cw = input.context_window && typeof input.context_window === 'object' ? input.context_window : {};
  let ctx = typeof cw.current_usage === 'number' ? cw.current_usage : cw.current_usage && typeof cw.current_usage === 'object'
    ? (cw.current_usage.input_tokens || 0) + (cw.current_usage.cache_creation_input_tokens || 0) + (cw.current_usage.cache_read_input_tokens || 0) : null;
  let win = typeof cw.context_window_size === 'number' ? cw.context_window_size : null;
  let usedPct = typeof cw.used_percentage === 'number' ? cw.used_percentage : null;
  const tp = input.transcript_path;
  if ((ctx == null || win == null) && tp && fs.existsSync(tp)) {
    try {
      const size = fs.statSync(tp).size; const len = Math.min(size, 512 * 1024);
      const fd = fs.openSync(tp, 'r'); const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, size - len); fs.closeSync(fd);
      const lines = buf.toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0 && ctx == null; i--) {
        const l = lines[i]; if (!l.includes('"assistant"') || !l.includes('"usage"')) continue;
        try { const u = JSON.parse(l)?.message?.usage; if (!u) continue; ctx = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0); } catch { /* 被截断的行 */ }
      }
    } catch { /* 读不到就不显示 */ }
  }
  if (win == null) win = Number(process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW) || 200000;
  const pct = usedPct != null ? Math.round(usedPct) : ctx != null && win ? Math.round((ctx / win) * 100) : null;
  return { ctx, win, pct };
}

function readSnapshot() {
  try { const data = JSON.parse(fs.readFileSync(SNAP, 'utf8')); return { data, ageMs: Date.now() - Date.parse(data.at) }; } catch { return { data: null, ageMs: Infinity }; }
}

// 快照过期 → 后台拉起一次刷新（detached 新进程组：状态栏脚本被 Claude Code 取消也不影响它；锁文件防重复）
function triggerRefresh() {
  try {
    const lock = `${SNAP}.lock`;
    if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs < 120_000) return;
    spawn(path.join(HERE, 'statusline.sh'), ['--refresh'], { detached: true, stdio: 'ignore', env: process.env }).unref();
  } catch { /* 刷新失败下次再试 */ }
}

const markKey = (k, snap) => {
  const p = k.probe;
  if (p?.status === 'ok') return `${k.label}✓`;
  if (p && (p.status === 'network' || p.status === 'error')) return col('y', `${k.label}?`); // 探测本身失败，不能断定钥匙状态
  if (p) return col('r', `${k.label}⛔`); // capped / capped-weekly / rate-limited / auth
  return snap.cachedCapped?.[k.fp] ? col('r', `${k.label}⛔`) : k.label;
};
const limitText = (l) => {
  const pct = l.percentage == null ? '—' : `${l.percentage}%`;
  if (l.warn === 'full') return `${col('r', `⛔${pct}`)}${l.nextResetTime ? col('dim', `→${fmtReset(l.nextResetTime)}`) : ''}`;
  if (l.warn === 'warn') return col('y', `⚠${pct}`);
  return pct;
};
function glmSegment(snap, envToken) {
  if (!snap?.quota) return col('y', 'GLM 快照未就绪');
  const q = snap.quota;
  const accounts = (q.accounts || []).map((a) => (a.quota?.error ? col('r', `${a.account} 额度获取失败`) : `${a.account} ${(a.quota?.limits || []).filter((l) => l.type !== 'TIME_LIMIT' || l.warn).sort((x, y) => limitOrder(x) - limitOrder(y)).map((l) => `${shortLabel(l.label)} ${limitText(l)}`).join(' ')}`));
  const fpEnv = envToken ? sha8(envToken) : null;
  const ck = fpEnv && (q.keys || []).find((k) => k.fp === fpEnv);
  const claude = ck ? markKey(ck, snap) : envToken ? `池外(${fpEnv})` : '未配置';
  const codex = q.codex?.label && q.codex.label !== '未配置' ? markKey(q.keys?.find((k) => k.fp === q.codex.fp) || { label: q.codex.label }, snap) : '未配置';
  return `GLM ${accounts.join(' · ')} · claude=${claude} codex=${codex}`;
}

function render(input) {
  const { data: snap, ageMs } = readSnapshot();
  if (!snap || ageMs > MAX_AGE_MS) triggerRefresh();
  const width = Number(process.env.COLUMNS) || 0;
  const compact = width > 0 && width < 150;
  const parts = [];
  parts.push(col('b', input.model?.display_name || input.model?.id || 'claude'));
  const dir = input.workspace?.current_dir || input.cwd;
  if (dir && !compact) parts.push(col('dim', `📁${path.basename(dir)}`));
  const cw = contextOf(input);
  if (cw.ctx != null || cw.pct != null) {
    const pct = cw.pct ?? 0; const color = pct >= 85 ? 'r' : pct >= 60 ? 'y' : 'g';
    const filled = Math.round(pct / 10); const bar = `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, 10 - filled))}`;
    parts.push(`${C[color]}ctx ${bar} ${pct}%${cw.ctx != null ? col('dim', ` ${fmtK(cw.ctx)}/${fmtK(cw.win)}`) : ''}${C.e}`);
  }
  const me = input.session_id && snap?.usage?.sessions?.find((s) => s.session === input.session_id);
  if (me) {
    const hit = typeof input.prompt_cache?.hit_ratio === 'number' ? ` 缓存${Math.round(input.prompt_cache.hit_ratio * 100)}%` : me.cacheHit ? ` 缓存${Math.round(me.cacheHit * 100)}%` : '';
    parts.push(`本会话 ${fmtCount(me.input)}入·${fmtCount(me.output)}出·${me.requests}次${col('dim', hit)}`);
  } else parts.push(col('dim', '本会话 —'));
  const today = snap?.usage?.today;
  if (today && !compact) parts.push(`全机今日 ${fmtCount(today.input)}入·${today.requests}次${today.mainInput < today.input ? col('dim', ` 主线${Math.round((today.mainInput / today.input) * 100)}%`) : ''}`);
  const rl = input.rate_limits;
  if (rl?.five_hour?.used_percentage != null) parts.push(`限流 5h ${Math.round(rl.five_hour.used_percentage)}%${rl.seven_day?.used_percentage != null ? ` 周${Math.round(rl.seven_day.used_percentage)}%` : ''}`);
  parts.push(glmSegment(snap, process.env.ANTHROPIC_AUTH_TOKEN));
  parts.push(ageMs < MAX_AGE_MS ? col('dim', `快照 ${fmtHM(snap.at)}`) : col('y', snap ? `快照 ${Math.round(ageMs / 60000)}分前·刷新中` : '快照生成中'));
  return parts.join(sep);
}

try {
  const line = render(readStdin());
  process.stdout.write(`${line}\n`);
} catch (e) {
  process.stdout.write(`${col('y', `[duo-quota] 状态栏脚本异常：${String(e?.message || e).slice(0, 80)}`)}\n`);
}
