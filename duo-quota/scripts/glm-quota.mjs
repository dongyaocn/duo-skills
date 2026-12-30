#!/usr/bin/env node
/**
 * duo-quota —— GLM Coding Plan 多钥匙额度池
 *
 *   status  [--probe] [--per-key] [--json]   各钥匙：档位 / token 窗口 / 24h 用量 / 活体探测（--probe 才打真实请求）
 *   probe   [--refresh] [--json]             等价 status --probe；--refresh 忽略「已触顶未重置」缓存
 *   pick    [--apply] [--tool codex|claude] [--model M] [--refresh] [--json]
 *                                          按优先级逐钥匙活体探测，选中首个可用钥匙（codex 当前钥匙仍可用则沿用）；
 *                                          --apply 切换 codex 配置（--tool claude 改 settings.json/.zshrc，重启会话生效，须用户明确要求）
 *                                          全部不可用：退出码 2，并打印最早重置时间与建议的一次性定时参数
 *   switch  --to <label> [--tool codex|claude]   手动切到指定钥匙
 *   usage   [--days N=1] [--top K=8] [--json]  Claude Code 主线自身的 token 消耗（本地 transcript 统计，零远端请求；含主线 / 子代理均上下文两列）
 *   statusline [--install [--cron] | --uninstall [--cron] | --test]
 *                                          Claude Code 状态栏：模型 · 本会话上下文 · 本会话/全机今日消耗 · GLM 账号余量快照（零 token）
 *                                          --install 写 ~/.claude/settings.json 的 statusLine（command=bash statusline.sh，不依赖执行位；备份 *.duo-statusline.bak），--cron 再追加每 10 分钟刷快照的 crontab
 *   quota-snapshot.mjs / statusline.mjs / statusline.sh：状态栏三件套（见各文件头），入口仍是本命令
 *
 * 铁律：token 值永不输出（只输出 sha256 前 8 位指纹）；token 只存在于钥匙池文件与目标配置文件。
 *
 * 事实依据（2026-12-01 实测，4 把钥匙 / 2 个账号）：
 * - 服务端的「5 小时使用上限」按【钥匙】计：同账号下一把触顶、另一把可用——所以逐钥匙探测，不按账号去重。
 *   另有按周的「每周/每月使用上限」（实测重置时间在 5 天后），同样按钥匙执行。
 * - quota/limit 接口给的是账号级汇总，计量维度随套餐：团队 max 套餐 = CREDIT_LIMIT 额度点（带 usage/currentValue/remaining 绝对值），
 *   个人 max 套餐 = TOKENS_LIMIT（只有 percentage）；TIME_LIMIT 是 MCP 月度次数。全部维度原样带出；≥80% 标 ⚠，≥100% 标 ⛔。
 *   账号汇总 100% 时同账号仍可能有钥匙可用（按成员/钥匙分摊执行），可用性只认活体探测。
 * - 用量接口（model-usage）按账号聚合：两把钥匙 24h 用量完全一致 ⇒ 同一账号（status 据此提示账号归属）。
 * - 真正的事实源是活体探测：对 codex 实际使用的端点发一条极小请求，429 响应体里有「YYYY-MM-DD HH:mm:ss 后可继续使用」。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collectUsage, renderUsage } from './claude-usage.mjs';

const HOME = os.homedir();
const CFG = {
  keyring: process.env.DUO_QUOTA_KEYRING || path.join(HOME, '.config', 'duo', 'glm-keys.toml'),
  state: process.env.DUO_QUOTA_STATE || path.join(HOME, '.config', 'duo', 'quota-state.json'),
  codexConfig: process.env.DUO_QUOTA_CODEX_CONFIG || path.join(HOME, '.codex', 'config.toml'),
  claudeSettings: path.join(HOME, '.claude', 'settings.json'),
  zshrc: path.join(HOME, '.zshrc'),
  probeUrl: process.env.DUO_QUOTA_PROBE_URL || 'https://open.bigmodel.cn/api/v1/responses',
  usageBase: process.env.DUO_QUOTA_USAGE_BASE || 'https://open.bigmodel.cn',
};
const UNIT_NAME = { 3: '小时', 5: '月', 6: '周' }; // quota/limit 的 unit，按实测推断（3×5 = 5 小时窗口，6×1 = 周窗口，5×1 = 月窗口）
const LIMIT_NAME = { TOKENS_LIMIT: 'token', CREDIT_LIMIT: '额度点', TIME_LIMIT: 'MCP次数' }; // 计量维度随套餐：团队 max 套餐给 CREDIT_LIMIT 绝对值，个人 max 套餐给 TOKENS_LIMIT 百分比
const WARN_PCT = 80; // 账号额度百分比 ≥ 80% 标 ⚠，≥ 100% 标 ⛔
const DEFAULT_MODEL = 'glm-5.3-flash';

// 测试钩子：模拟无法靠事件循环自然排空的残留句柄；只给自动化测试用，正常命令不受影响。
if (process.env.DUO_QUOTA_TEST_LEAK_HANDLE === '1') setInterval(() => {}, 60_000);

// ---------- 参数 ----------
const argv = process.argv.slice(2);
const CMD = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'status';
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const JSON_OUT = flag('json');

// ---------- 输出与脱敏 ----------
const SECRETS = new Set();
const registerSecret = (t) => { if (t && String(t).length >= 16) SECRETS.add(String(t)); };
const scrub = (s) => { let r = String(s); for (const t of SECRETS) r = r.split(t).join('<redacted>'); return r; };
const out = (s = '') => process.stdout.write(scrub(s) + '\n');
// 诊断只写句柄类型名，让不可复现的挂住现场留下资源轮廓；不能把句柄对象序列化，避免泄出 token。
const debugExitSummary = () => {
  if (process.env.DUO_QUOTA_DEBUG_EXIT !== '1') return;
  const resources = [...new Set(process.getActiveResourcesInfo())].join(',');
  const handles = [...new Set(process._getActiveHandles().map((h) => h?.constructor?.name || typeof h))].join(',');
  process.stderr.write(`DUO_QUOTA_DEBUG_EXIT resources=${resources || 'none'}; handles=${handles || 'none'}\n`);
};
const finish = (code = 0) => {
  debugExitSummary();
  let exited = false;
  let fallback = null;
  const quit = () => { if (!exited) { clearTimeout(fallback); exited = true; process.exit(code); } };
  // stdout 回调失联时兜底不能 unref：否则事件循环自然排空、进程以 0 退出，目标失败退出码会丢失。
  fallback = setTimeout(quit, 300);
  process.stdout.write('', () => { clearTimeout(fallback); quit(); });
};
class Quit extends Error { constructor(code) { super('duo-quota-exit'); this.code = code; } }
const die = (msg, code = 1) => { out(`错误：${msg}`); throw new Quit(code); };
const fp = (t) => crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 8);
const fmtLocal = (iso) => iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(5, 19) : '—';
const fmtCount = (n) => typeof n !== 'number' ? '—' : n >= 1e8 ? `${(n / 1e8).toFixed(2)}亿` : n >= 1e4 ? `${(n / 1e4).toFixed(0)}万` : String(n);

// ---------- 钥匙池（TOML 子集）----------
function loadKeyring() {
  if (!fs.existsSync(CFG.keyring)) die(`钥匙池文件不存在：${CFG.keyring}。按 duo-quota SKILL.md 创建（目录 700、文件 600）`);
  const mode = fs.statSync(CFG.keyring).mode & 0o777;
  if (mode & 0o077) JSON_OUT ? process.stderr.write(`提示：钥匙池文件权限 ${mode.toString(8)}，建议 chmod 600 ${CFG.keyring}\n`) : out(`提示：钥匙池文件权限 ${mode.toString(8)}，建议 chmod 600 ${CFG.keyring}`); // --json 时提示走 stderr，保证 stdout 是纯 JSON
  const keys = []; let cur = null;
  for (const raw of fs.readFileSync(CFG.keyring, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line === '[[keys]]') { cur = {}; keys.push(cur); continue; }
    const m = line.match(/^([A-Za-z_]+)\s*=\s*(.*)$/);
    if (!m || !cur) continue;
    const [, k, rhs] = m;
    cur[k] = rhs.startsWith('"') ? (rhs.match(/^"([^"]*)"/) || [, ''])[1] : rhs.replace(/#.*$/, '').trim();
  }
  const valid = keys.filter((k) => k.label && k.token);
  const seen = new Set();
  for (const k of valid) {
    if (seen.has(k.label)) die(`钥匙池 label 重复：${k.label}`);
    seen.add(k.label);
    k.priority = Number(k.priority) || 99;
    k.account = k.account || k.label;
    k.fp = fp(k.token);
    registerSecret(k.token);
  }
  valid.sort((a, b) => a.priority - b.priority || a.label.localeCompare(b.label));
  if (!valid.length) die('钥匙池为空或格式错误（需要 [[keys]] 段且含 label 与 token）');
  return valid;
}
const accountsOf = (keys) => {
  const map = new Map();
  for (const k of keys) { if (!map.has(k.account)) map.set(k.account, []); map.get(k.account).push(k); }
  return [...map.entries()];
};

// ---------- 当前在用 ----------
function readCodex() {
  if (!fs.existsSync(CFG.codexConfig)) return { exists: false, text: '', token: null, model: null, baseUrl: null };
  const text = fs.readFileSync(CFG.codexConfig, 'utf8');
  const token = (text.match(/^experimental_bearer_token\s*=\s*"([^"]+)"/m) || [])[1] || null;
  registerSecret(token);
  return {
    exists: true, text, token,
    model: (text.match(/^model\s*=\s*"([^"]+)"/m) || [])[1] || null,
    baseUrl: (text.match(/^base_url\s*=\s*"([^"]+)"/m) || [])[1] || null,
  };
}
function writeCodexToken(newToken) {
  const c = readCodex();
  if (!c.exists) die(`codex 配置不存在：${CFG.codexConfig}`);
  if (!/^experimental_bearer_token\s*=/m.test(c.text)) die('codex 配置里没有 experimental_bearer_token 行（鉴权方式不同），不做改动');
  const backup = `${CFG.codexConfig}.duo-quota.bak`;
  fs.copyFileSync(CFG.codexConfig, backup);
  const next = c.text.replace(/(^experimental_bearer_token\s*=\s*")[^"]+(")/m, `$1${newToken}$2`);
  const tmp = `${CFG.codexConfig}.tmp-duo-quota`;
  fs.writeFileSync(tmp, next, { mode: fs.statSync(CFG.codexConfig).mode & 0o777 });
  fs.renameSync(tmp, CFG.codexConfig);
  return backup;
}
function readClaude() {
  const env = process.env.ANTHROPIC_AUTH_TOKEN || null;
  let settings = null;
  if (fs.existsSync(CFG.claudeSettings)) {
    try { settings = JSON.parse(fs.readFileSync(CFG.claudeSettings, 'utf8'))?.env?.ANTHROPIC_AUTH_TOKEN || null; } catch { settings = null; }
  }
  registerSecret(env); registerSecret(settings);
  return { env, settings };
}
function writeClaudeToken(newToken) {
  const changed = [];
  if (fs.existsSync(CFG.claudeSettings)) {
    let j; try { j = JSON.parse(fs.readFileSync(CFG.claudeSettings, 'utf8')); } catch { die('~/.claude/settings.json 不是合法 JSON，不做改动'); }
    if (j && typeof j === 'object') {
      j.env = j.env || {}; j.env.ANTHROPIC_AUTH_TOKEN = newToken;
      fs.copyFileSync(CFG.claudeSettings, `${CFG.claudeSettings}.duo-quota.bak`);
      fs.writeFileSync(CFG.claudeSettings, `${JSON.stringify(j, null, 2)}\n`);
      changed.push('~/.claude/settings.json');
    }
  }
  if (fs.existsSync(CFG.zshrc)) {
    const raw = fs.readFileSync(CFG.zshrc, 'utf8');
    if (raw.includes('ANTHROPIC_AUTH_TOKEN')) {
      const re = /(ANTHROPIC_AUTH_TOKEN\s*=\s*["']?)([^"'\s;]+)(["']?)/g;
      fs.copyFileSync(CFG.zshrc, `${CFG.zshrc}.duo-quota.bak`);
      fs.writeFileSync(CFG.zshrc, raw.replace(re, `$1${newToken}$3`));
      changed.push('~/.zshrc');
    }
  }
  return changed;
}

// ---------- 服务端 ----------
const networkReason = (e) => {
  const cause = e?.cause;
  return cause?.code ? String(cause.code) : cause?.message ? String(cause.message) : '无原因码';
};
const fetchErrorText = (e) => `${String(e?.message || e)}（${networkReason(e)}）`;
async function http(method, url, headers, body, timeoutMs = 30000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ac.signal });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { json = null; }
    return { http: res.status, text, json };
  } finally { clearTimeout(t); }
}
const parseReset = (message) => {
  const m = String(message || '').match(/(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  return m ? new Date(`${m[1]}T${m[2]}+08:00`).toISOString() : null; // 国内站返回北京时间
};
async function probe(token, model) {
  const checkedAt = new Date().toISOString();
  try {
    const r = await http('POST', CFG.probeUrl, { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, { model, input: '回复：OK', max_output_tokens: 16 });
    if (r.http === 200) return { status: 'ok', http: 200, code: null, message: null, resetAt: null, checkedAt };
    const err = (r.json && r.json.error) || {};
    const message = String(err.message ?? r.json?.msg ?? r.text.slice(0, 160));
    const resetAt = parseReset(message);
    let status = 'error';
    if (r.http === 429 && resetAt) status = /周/.test(message) ? 'capped-weekly' : 'capped';
    else if (r.http === 429) status = 'rate-limited';
    else if (r.http === 401 || r.http === 403) status = 'auth';
    return { status, http: r.http, code: err.code ?? r.json?.code ?? null, message, resetAt, checkedAt };
  } catch (e) { return { status: 'network', http: 0, code: networkReason(e), message: fetchErrorText(e), resetAt: null, checkedAt }; }
}
const usageHeaders = (token) => ({ Authorization: token, 'Accept-Language': 'en-US,en', 'Content-Type': 'application/json' });
async function quota(token) {
  // 账号级额度（按账号聚合，不是按钥匙）：计量维度随套餐——团队 max 给 CREDIT_LIMIT（额度点，带 usage/currentValue/remaining 绝对值），
  // 个人 max 给 TOKENS_LIMIT（只有 percentage）；TIME_LIMIT 是 MCP 月度次数。全部维度原样带出，不漏。
  try {
    const r = await http('GET', `${CFG.usageBase}/api/monitor/usage/quota/limit`, usageHeaders(token));
    const d = r.json?.data;
    if (!d) return { error: `HTTP ${r.http}` };
    const limits = d.limits || [];
    return {
      level: d.level ?? null,
      limits: limits.map((l) => {
        const current = l.currentValue ?? null; const usage = l.usage ?? null;
        const percentage = l.percentage ?? (usage && current != null ? Math.round((current / usage) * 100) : null);
        return {
          type: l.type, kind: LIMIT_NAME[l.type] ?? l.type, label: `${l.number}${UNIT_NAME[l.unit] ?? `unit${l.unit}`}`,
          percentage, usage, current, remaining: l.remaining ?? (usage != null && current != null ? usage - current : null),
          warn: percentage == null ? null : percentage >= 100 ? 'full' : percentage >= WARN_PCT ? 'warn' : 'ok',
          nextResetTime: l.nextResetTime ? new Date(l.nextResetTime).toISOString() : null,
        };
      }),
    };
  } catch (e) { return { error: fetchErrorText(e) }; }
}
const fmtAbs = (n) => typeof n !== 'number' ? '—' : n.toLocaleString('en-US'); // 额度点 / 次数等绝对值用千分位原样显示
const limitText = (l) => {
  const mark = l.warn === 'full' ? '⛔' : l.warn === 'warn' ? '⚠ ' : '  ';
  const pct = l.percentage == null ? '—' : `${l.percentage}%`;
  const abs = l.usage != null ? `（剩 ${fmtAbs(l.remaining)}/${fmtAbs(l.usage)}）` : '';
  return `${mark}${l.label}${l.kind} ${pct}${abs}${l.nextResetTime ? ` →${fmtLocal(l.nextResetTime)}` : ''}`;
};
async function usage24h(token) {
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00:00`;
  const end = new Date(); const start = new Date(end.getTime() - 24 * 3600 * 1000);
  try {
    const r = await http('GET', `${CFG.usageBase}/api/monitor/usage/model-usage?startTime=${encodeURIComponent(fmt(start))}&endTime=${encodeURIComponent(fmt(end))}`, usageHeaders(token));
    const t = r.json?.data?.totalUsage;
    if (!t) return { error: `HTTP ${r.http}` };
    // 分模型必须从逐小时数组重算；totalTokens 只是非 24h 周期的另一个口径，放进同一行会误导派工判断。
    const models = (r.json?.data?.modelDataList || [])
      .map((m) => ({ name: m.modelName, tokens: (m.tokensUsage || []).reduce((sum, value) => sum + Number(value || 0), 0) }))
      .filter((m) => m.tokens > 0)
      .sort((a, b) => b.tokens - a.tokens)
      .map((m) => `${m.name} ${fmtCount(m.tokens)}`);
    return { calls: t.totalModelCallCount, tokens: t.totalTokensUsage, models };
  } catch (e) { return { error: fetchErrorText(e) }; }
}

// ---------- 探测状态缓存（按钥匙指纹 + 模型）----------
function loadState() { try { return JSON.parse(fs.readFileSync(CFG.state, 'utf8')); } catch { return { version: 1, probes: {} }; } }
function saveState(s) { fs.mkdirSync(path.dirname(CFG.state), { recursive: true }); fs.writeFileSync(CFG.state, JSON.stringify(s, null, 2), { mode: 0o600 }); }
function cachedCapped(p) {
  // 命中规则：已触顶且未到重置时刻 → 复用（省请求）；可用/其他状态不缓存（上限随时可能触顶，总是重新探测）
  return p && (p.status === 'capped' || p.status === 'capped-weekly') && p.resetAt && Date.now() < Date.parse(p.resetAt) ? { ...p, fromCache: true } : null;
}
async function probePool(keys, model, { refresh }) {
  const state = loadState();
  const rows = [];
  for (const key of keys) {
    const id = `${key.fp}@${model}`;
    const p = refresh ? null : cachedCapped(state.probes[id]);
    const res = p || await probe(key.token, model);
    state.probes[id] = res;
    rows.push({ key, probe: res });
  }
  saveState(state);
  return rows;
}

// ---------- 账号级信息（quota / usage 按账号聚合，每个账号只查一次）----------
async function accountInfo(keys, { withUsage }) {
  const info = new Map();
  for (const [account, accKeys] of accountsOf(keys)) {
    const first = accKeys[0].token;
    info.set(account, { quota: await quota(first), usage24h: withUsage ? await usage24h(first) : null });
  }
  return info;
}
// 用量签名相同的账号疑为同一账号（用量接口按账号聚合）
function accountAliases(info) {
  const sig = new Map();
  for (const [account, i] of info) { if (i.usage24h && !i.usage24h.error && i.usage24h.tokens) { const s = `${i.usage24h.calls}|${i.usage24h.tokens}`; sig.set(s, [...(sig.get(s) || []), account]); } }
  return [...sig.values()].filter((a) => a.length > 1);
}

// ---------- 渲染 ----------
const labelOf = (keys, token) => (token ? (keys.find((k) => k.token === token)?.label ?? `未在池中(${fp(token)})`) : '未配置');
const PROBE_ZH = { ok: '可用', capped: '5h触顶', 'capped-weekly': '周触顶', 'rate-limited': '限流(无重置时刻)', auth: '鉴权失败', error: '错误', network: '网络失败' };
const probeText = (p) => !p ? '未探测' : `${PROBE_ZH[p.status] || p.status}${p.http ? ` HTTP ${p.http}` : ''}${p.resetAt ? `→重置 ${fmtLocal(p.resetAt)}` : ''}${p.fromCache ? '(缓存)' : ''}${p.status !== 'ok' && p.message ? ` «${String(p.message).slice(0, 48)}»` : ''}`;
function printStatus({ keys, codex, claude, model, rows, info, withProbe }) {
  out(`钥匙池 ${CFG.keyring}（${keys.length} 把 / ${accountsOf(keys).length} 账号）  探测模型 ${model}  codex 端点 ${codex.baseUrl ?? '—'}   ${new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(0, 16)}`);
  out(`在用：codex → ${labelOf(keys, codex.token)}${codex.token ? `(${fp(codex.token)})` : ''}   claude(env) → ${labelOf(keys, claude.env)}${claude.env ? `(${fp(claude.env)})` : ''}   claude(settings) → ${labelOf(keys, claude.settings)}${claude.settings ? `(${fp(claude.settings)})` : ''}`);
  out('');
  out(`优先  钥匙             指纹      在用             活体探测(按钥匙)`);
  const shown = new Set();
  for (const { key, probe } of rows) {
    const i = info.get(key.account) || {};
    const used = [key.token === codex.token ? 'codex' : '', key.token === claude.env ? 'claude:env' : '', key.token === claude.settings && key.token !== claude.env ? 'claude:settings' : ''].filter(Boolean).join('+');
    out(`${String(key.priority).padStart(2)}  ${key.label.padEnd(14)} ${key.fp.padEnd(9)} ${(used || '—').padEnd(16)} ${withProbe ? probeText(probe) : '未探测（加 --probe）'}`);
    if (!shown.has(key.account)) {
      shown.add(key.account);
      const q = i.quota || {};
      if (q.error) out(`     └ 账号 ${key.account}（${q.level ?? '—'}）额度获取失败：${q.error}`);
      else {
        out(`     └ 账号 ${key.account}（套餐 ${q.level ?? '—'}）额度（账号级汇总，按钥匙分摊执行）：${(q.limits || []).map(limitText).join('   ')}`);
      }
      const u = i.usage24h;
      if (u && !u.error && u.calls != null) out(`       24h 用量：${fmtCount(u.calls)} 次 / ${fmtCount(u.tokens)} tok${u.models?.length ? `（${u.models.slice(0, 4).join('，')}${u.models.length > 4 ? '…' : ''}）` : ''}`);
    }
  }
  for (const group of accountAliases(info)) out(`提示：账号标签 ${group.join(' / ')} 的 24h 用量完全一致 ⇒ 实为同一账号，请改成相同的 account 标签`);
  const full = [...info.values()].flatMap((i) => (i.quota?.limits || []).filter((l) => l.warn === 'full'));
  if (full.length) out(`⛔ 预警：有账号额度已 100%（${full.map((l) => `${l.label}${l.kind}`).join('、')}）——该账号下的钥匙随时可能被「每周/每月使用上限」拒绝，派工前必 pick --apply 逐钥匙确认`);
}
const cronSuggestion = (iso) => {
  const d = new Date(new Date(iso).getTime() + 2 * 60 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *（${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}，北京时间，重置后 2 分钟）`;
};
const toJson = ({ keys, codex, claude, model, rows, info }) => ({
  keyring: CFG.keyring, model,
  codex: { label: labelOf(keys, codex.token), fp: codex.token ? fp(codex.token) : null, baseUrl: codex.baseUrl },
  claude: { env: { label: labelOf(keys, claude.env), fp: claude.env ? fp(claude.env) : null }, settings: { label: labelOf(keys, claude.settings), fp: claude.settings ? fp(claude.settings) : null } },
  accounts: [...info.entries()].map(([account, i]) => ({ account, keys: keys.filter((k) => k.account === account).map((k) => k.label), quota: i.quota, usage24h: i.usage24h })),
  keys: rows.map(({ key, probe }) => ({ label: key.label, fp: key.fp, account: key.account, priority: key.priority, probe })),
  sameAccountHints: accountAliases(info),
});

// ---------- Claude Code 状态栏 ----------
const CRON_MARK = 'duo-quota: quota-snapshot';
async function statuslineCmd() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const script = path.join(here, 'statusline.sh');
  const statusCommand = `bash ${JSON.stringify(script)}`; // Claude Code 与重装副本都不应依赖 git 里没有的执行位
  const action = flag('install') ? 'install' : flag('uninstall') ? 'uninstall' : flag('test') ? 'test' : 'info';
  const cronLine = `3-59/10 * * * * bash ${JSON.stringify(script)} --refresh >/dev/null 2>&1 # ${CRON_MARK}`; // 避开 :00/:30 整点
  const cronList = () => { try { return execSync('crontab -l 2>/dev/null', { encoding: 'utf8' }); } catch { return ''; } };
  const cronWrite = (text) => execSync('crontab -', { input: text });
  const readSettings = () => { if (!fs.existsSync(CFG.claudeSettings)) die(`${CFG.claudeSettings} 不存在`); try { return JSON.parse(fs.readFileSync(CFG.claudeSettings, 'utf8')); } catch { die('~/.claude/settings.json 不是合法 JSON，不做改动'); } };
  const writeSettings = (j) => { const tmp = `${CFG.claudeSettings}.tmp-duo-statusline`; fs.writeFileSync(tmp, `${JSON.stringify(j, null, 2)}\n`); fs.renameSync(tmp, CFG.claudeSettings); }; // 只改 statusLine 键，其余原样回写；不打印文件内容
  const newestTranscript = () => {
    let best = null; const walk = (dir, depth) => { if (depth > 3) return; let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of ents) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, depth + 1); else if (e.name.endsWith('.jsonl')) { const m = fs.statSync(p).mtimeMs; if (!best || m > best.m) best = { p, m }; } } };
    walk(path.join(HOME, '.claude', 'projects'), 0); return best?.p || null;
  };
  if (action === 'test') { // 用本机最新 transcript 拼两份模拟 stdin：含 / 不含 context_window（后者走 transcript 尾部兜底）
    const tp = newestTranscript(); const cwd = process.cwd();
    const base = { session_id: tp ? path.basename(tp, '.jsonl') : 'test', transcript_path: tp, cwd, model: { id: 'glm', display_name: 'glm-5.4' }, workspace: { current_dir: cwd, project_dir: cwd }, version: 'test' };
    const cases = [
      ['模拟 stdin 含 context_window', { ...base, context_window: { context_window_size: 512000, used_percentage: 23.4, remaining_percentage: 76.6, current_usage: { input_tokens: 2000, cache_creation_input_tokens: 30000, cache_read_input_tokens: 88000, output_tokens: 1200 } }, prompt_cache: { hit_ratio: 0.91 } }],
      ['模拟 stdin 不含 context_window（transcript 尾部兜底）', base],
    ];
    const { render } = await import(new URL('./statusline.mjs', import.meta.url));
    process.env.COLUMNS = '200';
    for (const [title, payload] of cases) { out(`--- ${title} ---`); out(render(payload)); }
    return;
  }
  if (action === 'info') {
    const j = readSettings();
    out(`statusLine：${j.statusLine ? `command=${j.statusLine.command} padding=${j.statusLine.padding ?? 0}${j.statusLine.refreshInterval ? ` refreshInterval=${j.statusLine.refreshInterval}` : ''}` : '未配置（--install 安装）'}`);
    out(`crontab：${cronList().includes(CRON_MARK) ? '已有每 10 分钟刷快照' : '无（--install --cron 追加）'}`);
    const snap = process.env.DUO_QUOTA_SNAPSHOT || path.join(HOME, '.config', 'duo', 'quota-snapshot.json');
    if (fs.existsSync(snap)) { const s = JSON.parse(fs.readFileSync(snap, 'utf8')); out(`快照：${fmtLocal(s.at)}（${Math.round((Date.now() - Date.parse(s.at)) / 60000)} 分钟前，账号 ${s.quota?.accounts?.length ?? '?'} / 钥匙 ${s.quota?.keys?.length ?? '?'}）`); } else out('快照：尚无（状态栏首次运行或 crontab 会生成）');
    return;
  }
  if (action === 'install') {
    if (!fs.existsSync(script)) die(`缺少 ${script}`);
    fs.chmodSync(script, 0o755);
    const j = readSettings(); const prev = j.statusLine;
    const backup = `${CFG.claudeSettings}.duo-statusline.bak`;
    if (!fs.existsSync(backup)) { fs.copyFileSync(CFG.claudeSettings, backup); fs.chmodSync(backup, 0o600); } // 只在首次安装前备份一次，不覆盖更早的原始副本
    j.statusLine = { type: 'command', command: statusCommand, padding: 0, refreshInterval: 300 };
    writeSettings(j);
    out(`statusLine 已写入 ~/.claude/settings.json：command=${statusCommand} padding=0 refreshInterval=300（此前${prev ? `已有 statusLine：command=${prev.command}` : '无 statusLine'}；备份 ${path.basename(backup)}）`);
    if (flag('cron')) {
      const list = cronList();
      if (list.includes(CRON_MARK)) out(`crontab 已有刷快照行，跳过`);
      else { cronWrite(`${list}${list && !list.endsWith('\n') ? '\n' : ''}${cronLine}\n`); out(`crontab 已追加：${cronLine}`); }
    } else out(`crontab 未改动（加 --cron 自动追加这一行，每 10 分钟刷快照）：\n  ${cronLine}`);
    out('Claude Code 会自动重载 settings 并立即运行脚本；状态栏未出现时重启会话（workspace 未信任时状态栏保持空白）。');
    return;
  }
  // uninstall
  const j = readSettings();
  if (j.statusLine) { delete j.statusLine; writeSettings(j); out('已从 ~/.claude/settings.json 移除 statusLine'); } else out('statusLine 本就未配置');
  if (flag('cron')) { const list = cronList(); if (list.includes(CRON_MARK)) { cronWrite(`${list.split('\n').filter((l) => !l.includes(CRON_MARK)).join('\n').replace(/^\n+/, '')}`); out('已从 crontab 移除刷快照行'); } else out('crontab 无刷快照行'); }
}

// ---------- 命令 ----------
async function main() {
  if (CMD === 'help' || flag('help')) { out(fs.readFileSync(new URL('./USAGE.txt', import.meta.url), 'utf8')); return; }
  if (CMD === 'usage') { // Claude Code 主线自身消耗：本地 transcript 统计，零远端请求
    const r = collectUsage({ days: Number(opt('days')) || 1 });
    if (JSON_OUT) out(JSON.stringify(r, null, 2)); else out(renderUsage(r, { top: Number(opt('top')) || 8 }));
    return;
  }
  if (CMD === 'statusline') return await statuslineCmd();
  if (!['status', 'pick', 'switch', 'probe'].includes(CMD)) die(`未知命令 ${CMD}（status / pick / switch / usage / statusline）`);
  const keys = loadKeyring();
  const codex = readCodex();
  const claude = readClaude();
  const model = opt('model') || codex.model || DEFAULT_MODEL;
  const tool = opt('tool') || 'codex';
  const refresh = flag('refresh');

  if (CMD === 'status' || CMD === 'probe') {
    const withProbe = CMD === 'probe' || flag('probe');
    const info = await accountInfo(keys, { withUsage: !flag('no-usage') });
    const rows = withProbe ? await probePool(keys, model, { refresh }) : keys.map((key) => ({ key, probe: null }));
    if (JSON_OUT) out(JSON.stringify(toJson({ keys, codex, claude, model, rows, info }), null, 2));
    else printStatus({ keys, codex, claude, model, rows, info, withProbe });
    return;
  }

  if (CMD === 'pick') {
    const rows = await probePool(keys, model, { refresh });
    const okRows = rows.filter((r) => r.probe.status === 'ok');
    const chosenRow = okRows.find((r) => r.key.token === codex.token) || okRows[0] || null; // 当前钥匙仍可用则沿用，否则按优先级取首个可用
    const capped = rows.filter((r) => r.probe.resetAt);
    const others = rows.filter((r) => r.probe.status !== 'ok' && !r.probe.resetAt);
    const summary = rows.map((r) => `${r.key.label}(${r.key.account}): ${probeText(r.probe)}`);
    const result = { model, tool, apply: flag('apply'), chosen: null, action: null, earliestReset: null, cron: null, keys: rows.map((r) => ({ label: r.key.label, fp: r.key.fp, account: r.key.account, probe: r.probe })) };
    if (chosenRow) {
      const key = chosenRow.key;
      result.chosen = { label: key.label, fp: key.fp, account: key.account };
      if (flag('apply')) {
        if (tool === 'claude') {
          const changed = writeClaudeToken(key.token);
          result.action = `claude → ${key.label}：已写入 ${changed.join('、') || '（无改动）'}；重启 Claude Code 会话后生效（备份 *.duo-quota.bak）`;
        } else if (key.token === codex.token) {
          result.action = `codex 已在使用可用钥匙 ${key.label}(${key.fp})，无需改动`;
        } else {
          const backup = writeCodexToken(key.token);
          result.action = `已切换 codex → ${key.label}(${key.fp})；备份 ${path.basename(backup)}`;
        }
      } else result.action = `未应用（加 --apply 切换 codex → ${key.label}）`;
      if (JSON_OUT) out(JSON.stringify(result, null, 2));
      else { out(`探测结果（${model}）：`); summary.forEach((s) => out(`  - ${s}`)); out(`选中：${result.chosen.label} / 账号 ${result.chosen.account} / 指纹 ${result.chosen.fp}`); out(`动作：${result.action}`); }
      return;
    }
    const earliest = capped.map((r) => r.probe.resetAt).sort()[0] || null;
    result.earliestReset = earliest;
    result.cron = earliest ? cronSuggestion(earliest) : null;
    if (JSON_OUT) out(JSON.stringify(result, null, 2));
    else {
      out(`探测结果（${model}）：`); summary.forEach((s) => out(`  - ${s}`));
      if (earliest) { out(`全部钥匙不可用。最早重置：${fmtLocal(earliest)}（北京时间）；建议一次性定时参数：${result.cron}`); out('处置：保留 claimed / 日志 / 现场，按重置时刻排一次性定时重试；不伪造完成、不改工单状态。'); }
      else out('全部钥匙不可用且无重置时刻（限流/鉴权/网络），稍后 --refresh 重探；鉴权失败请核对钥匙池 token。');
      if (others.length) others.forEach((r) => out(`  ! ${r.key.label}: HTTP ${r.probe.http} ${r.probe.code ?? ''} ${String(r.probe.message || '').slice(0, 80)}`));
    }
    throw new Quit(2);
  }

  if (CMD === 'switch') {
    const to = opt('to');
    if (!to) die('switch 需要 --to <钥匙 label>');
    const key = keys.find((k) => k.label === to);
    if (!key) die(`钥匙池里没有 label="${to}"（可用：${keys.map((k) => k.label).join(' / ')}）`);
    let action;
    if (tool === 'claude') {
      const changed = writeClaudeToken(key.token);
      action = `claude → ${key.label}(${key.fp})：已写入 ${changed.join('、') || '（无改动）'}；重启 Claude Code 会话后生效（备份 *.duo-quota.bak）`;
    } else {
      action = key.token === codex.token ? `codex 已在使用 ${key.label}(${key.fp})，无需改动` : `codex → ${key.label}(${key.fp})；备份 ${path.basename(writeCodexToken(key.token))}`;
    }
    if (JSON_OUT) out(JSON.stringify({ tool, to: key.label, fp: key.fp, action }, null, 2)); else out(action);
  }
}

main().then(() => finish()).catch((e) => {
  if (e instanceof Quit) finish(e.code);
  else { out(`错误：${scrub(String(e?.stack || e))}`); finish(1); }
});
