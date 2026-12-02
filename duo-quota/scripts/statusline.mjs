#!/usr/bin/env node
/**
 * Claude Code 状态栏（duo-quota）：模型 · 目录 · 上下文 · 会话 / 今日消耗 · 🔑 GLM 钥匙 · 快照时刻
 *
 *   由 ~/.claude/settings.json 的 statusLine.command（bash statusline.sh 包装）调起；stdin = Claude Code 的会话 JSON，输出一行（ANSI 颜色）。
 *   零 token、零远端请求：退出码必须为 0 且有输出，否则 Claude Code 会把状态栏置空。
 *
 * 版式（青色「 │ 」分段，一眼可分；COLUMNS < 150 自动紧凑，去掉目录 / 今日 / 账号预警段）：
 *   模型 │ 📁目录 │ ctx 进度条 │ 会话消耗 │ 今日消耗 │ 🔑在用钥匙 │ ⛔触顶钥匙 │ 账号预警 │ ⏱快照时刻
 *   🔑 段三层，以钥匙为准、账号为辅：
 *     ① 在用钥匙：claude（本进程 env 钥匙指纹对钥匙池）· codex（快照 quota.codex）——有探测 / 缓存证据才打 ✓ / ⛔；
 *        钥匙后跟所在账号的 5 小时 / 周 窗口百分比（需求方 2026-12-01 要求：在用钥匙直接列出 5h x% / 周 x%）；
 *        账号下有多把钥匙时前缀「账号合计」——接口数字是同账号全部钥匙的合计，按钥匙拆分接口不提供
 *     ② 其余已触顶钥匙：⛔ + 哪个窗口 + 重置时刻（只列触顶的，健康的不占位）
 *     ③ 账号级 ⚠/⛔：暗色附注，只列没有在用钥匙的账号。额度接口按账号聚合、上限按钥匙执行——「账号周 100%」≠ 该账号下每把钥匙都被拒，
 *        可用性以 ①② 的钥匙状态为准（活体探测是唯一事实源，百分比不可当依据）
 *
 * 数据来源：
 *   - 上下文：stdin context_window.{current_usage, context_window_size, used_percentage}（Claude Code ≥ 2.1.251）；
 *     老版本无此字段时读 transcript_path 尾部最近一条 assistant.usage 兜底（只读末尾 512KB，不整读）
 *   - 会话 / 今日消耗：~/.config/duo/quota-snapshot.json 的 usage（cron 每 10 分钟刷新；快照过期时后台拉起一次刷新，本次仍用旧快照）
 *   - 🔑 钥匙：快照 quota.keys[].probe（快照带 --probe 时才有；cron 刷新不带）或 cachedCapped（quota-state.json 里「已触顶且未到重置时刻」的缓存，
 *     由 status / pick --probe 写入）；指纹 = sha256 前 8 位，token 永不出进程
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
const TZ = 'Asia/Shanghai';
const C = { g: '\x1b[32m', y: '\x1b[33m', r: '\x1b[31m', c: '\x1b[36m', b: '\x1b[1m', dim: '\x1b[2m', e: '\x1b[0m' };
const col = (k, s) => `${C[k]}${s}${C.e}`;
const sep = col('c', ' │ ');
const sha8 = (t) => crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 8);
const fmtK = (n) => (typeof n !== 'number' ? '—' : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
const fmtHM = (d) => new Date(d).toLocaleTimeString('sv-SE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dayOf = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: TZ });
// 重置时刻：当天只给 HH:MM，跨天给 MM-DD HH:MM
const fmtReset = (iso) => (dayOf(iso) === dayOf(Date.now()) ? fmtHM(iso) : new Date(iso).toLocaleString('sv-SE', { timeZone: TZ }).slice(5, 16));
const SHORT = { 小时: 'h', 周: '周', 月: '月' };
const shortLabel = (label) => String(label).replace(/(\d+)(小时|周|月)/, (_, n, u) => `${n === '1' ? '' : n}${SHORT[u]}`);
const LIMIT_ORDER = { 小时: 0, 周: 1, 月: 2 }; // 5 小时窗 → 周窗 → 月窗
const limitOrder = (l) => LIMIT_ORDER[String(l.label).replace(/^\d+/, '')] ?? 9;
const CAP_STATUSES = ['capped', 'capped-weekly', 'rate-limited', 'auth'];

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
    // 可执行文件本身拉不起来（ENOENT/EACCES）时 error 事件无监听会抛到进程级；快照脚本缺失只让子进程非零退出，不影响渲染。
    const child = spawn(process.execPath, [path.join(HERE, 'quota-snapshot.mjs'), '--max-age', '540', '--quiet'], { detached: true, stdio: 'ignore', env: process.env });
    child.on('error', () => { /* 渲染优先：下次发现快照过期再试 */ });
    child.unref();
  } catch { /* 刷新失败下次再试 */ }
}

// 钥匙触顶证据：优先快照内的探测结果，其次 cachedCapped 缓存（已触顶且未到重置时刻）；无证据返回 null
const capOf = (k, snap) => (k.probe && CAP_STATUSES.includes(k.probe.status) ? k.probe : snap.cachedCapped?.[k.fp] || null);
const capText = (p) => (p.status === 'capped-weekly' ? `周→${fmtReset(p.resetAt)}` : p.status === 'capped' ? `5h→${fmtReset(p.resetAt)}` : p.status === 'auth' ? '鉴权失败' : '限流');
const keyMark = (k, snap) => {
  const c = capOf(k, snap);
  if (c) return col('r', `${k.label}⛔${capText(c)}`);
  const p = k.probe;
  if (p?.status === 'ok') return col('g', `${k.label}✓`);
  if (p && (p.status === 'network' || p.status === 'error')) return col('y', `${k.label}?`); // 探测本身失败，不能断定钥匙状态
  return k.label;
};
// 在用钥匙所在账号的 5 小时 / 周 窗口百分比。额度接口只有账号级口径（按账号聚合、上限按钥匙执行），
// 挂在钥匙后只为定位「这把钥匙吃的是哪个账号的窗口」；⛔/⚠ 是账号窗口的预警，钥匙本身能否用仍看 ✓/⛔ 探测标记。
function windowPct(q, k) {
  const lim = ((q.accounts || []).find((x) => x.account === k.account)?.quota?.limits) || [];
  const fmt = (l) => (l ? col(l.warn === 'full' ? 'r' : l.warn === 'warn' ? 'y' : 'dim', `${l.warn === 'full' ? '⛔' : l.warn === 'warn' ? '⚠' : ''}${l.percentage}%`) : col('dim', '—'));
  const h = lim.find((l) => /小时/.test(l.label || ''));
  const w = lim.find((l) => /周/.test(l.label || ''));
  // 账号下有多把钥匙时，接口数字是该账号全部钥匙的合计（同账号每把钥匙查到的完全相同，按钥匙拆分接口不提供），
  // 不是这把钥匙自己的窗口——加「账号合计」前缀，免得把别的钥匙烧掉的额度算到在用钥匙头上。
  const multi = (q.keys || []).filter((x) => x.account === k.account).length > 1;
  return h || w ? ` ${multi ? '账号合计' : ''}5h${fmt(h)}·周${fmt(w)}` : '';
}
function glmSegment(snap, envToken, compact) {
  if (!snap?.quota) return col('y', '🔑 快照未就绪');
  const q = snap.quota; const keys = q.keys || [];
  const byFp = (fp) => (fp ? keys.find((k) => k.fp === fp) : null);
  const fpEnv = envToken ? sha8(envToken) : null;
  const ck = byFp(fpEnv); const xk = byFp(q.codex?.fp);
  const inUse = (k) => `${keyMark(k, snap)}${windowPct(q, k)}`;
  const claude = ck ? inUse(ck) : envToken ? `池外(${fpEnv})` : col('dim', '未配置');
  const codex = q.codex?.fp && q.codex.label !== '未配置' ? (xk ? inUse(xk) : `池外(${q.codex.fp})`) : col('dim', '未配置');
  const parts = [`🔑claude:${claude} codex:${codex}`];
  const used = new Set([fpEnv, q.codex?.fp].filter(Boolean));
  const capped = keys.filter((k) => !used.has(k.fp)).map((k) => [k, capOf(k, snap)]).filter(([, c]) => c).map(([k, c]) => `${k.label}⛔${capText(c)}`);
  if (capped.length) parts.push(col('r', capped.join(' ')));
  if (!compact) {
    // 账号级预警只列没有在用钥匙的账号（在用钥匙的窗口百分比已挂在钥匙后，不重复）
    const shown = new Set([ck, xk].filter(Boolean).map((k) => k.account));
    const warn = []; const failed = [];
    for (const a of q.accounts || []) {
      if (a.quota?.error) { failed.push(a.account); continue; }
      if (shown.has(a.account)) continue;
      for (const l of (a.quota?.limits || []).filter((x) => x.warn === 'warn' || x.warn === 'full').sort((x, y) => limitOrder(x) - limitOrder(y))) warn.push(`${a.account} ${shortLabel(l.label)}${l.warn === 'full' ? '⛔' : '⚠'}${l.percentage}%`);
    }
    if (warn.length) parts.push(col('dim', `账号 ${warn.join(' ')}`));
    if (failed.length) parts.push(col('r', `账号额度获取失败:${failed.join(',')}`));
  }
  return parts.join(sep);
}

export function render(input) {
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
    parts.push(`会话 ${fmtCount(me.input)}入·${fmtCount(me.output)}出·${me.requests}次${col('dim', hit)}`);
  } else parts.push(col('dim', '会话 —'));
  const today = snap?.usage?.today;
  if (today && !compact) parts.push(`今日 ${fmtCount(today.input)}入·${today.requests}次${today.mainInput < today.input ? col('dim', ` 主线${Math.round((today.mainInput / today.input) * 100)}%`) : ''}`);
  const rl = input.rate_limits;
  if (rl?.five_hour?.used_percentage != null) parts.push(`限流 5h ${Math.round(rl.five_hour.used_percentage)}%${rl.seven_day?.used_percentage != null ? ` 周${Math.round(rl.seven_day.used_percentage)}%` : ''}`);
  parts.push(glmSegment(snap, process.env.ANTHROPIC_AUTH_TOKEN, compact));
  parts.push(ageMs < MAX_AGE_MS ? col('dim', `⏱${fmtHM(snap.at)}`) : col('y', snap ? `⏱${Math.round(ageMs / 60000)}分前·刷新中` : '⏱快照生成中'));
  return parts.join(sep);
}

// 符号链接安装时 argv[1] 是逻辑路径，ESM 的 import.meta.url 是真实路径；两侧都收敛到真实路径才不会静默不渲染。
const isEntry = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); }
  catch { return false; }
})();
if (isEntry) {
  try {
    const line = render(readStdin());
    process.stdout.write(`${line}\n`);
  } catch (e) {
    process.stdout.write(`${col('y', `[duo-quota] 状态栏脚本异常：${String(e?.message || e).slice(0, 80)}`)}\n`);
  }
}
