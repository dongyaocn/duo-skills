#!/usr/bin/env node
/**
 * claude-usage —— 从 Claude Code 本地 transcript 统计主线会话的 token 消耗（零远端请求、零 token 成本）
 *
 *   node claude-usage.mjs [--days N=1] [--top K=8] [--json]
 *
 * 数据源：~/.claude/projects/<项目>/<会话>.jsonl（含子代理 sidechain 记录），每行一条消息，assistant 行带
 *         message.usage { input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens }
 * 口径：① 按 message.id 去重——流式输出同一条消息会按内容块写多行、usage 重复；② 输入总量 = 三项输入之和；
 *      ③ 时间戳按 Asia/Shanghai 归日；④ isSidechain=true 的行计入「子代理」，其余计入「主线」；⑤ 只扫 mtime 在窗口内的文件；
 *      ⑥ 均上下文（v1.3.0）= 该侧输入 ÷ 该侧请求数，即每次请求平均带多少上下文（主线 / 子代理各一列）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TZ = 'Asia/Shanghai';
const dayKey = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: TZ });
export const fmtCount = (n) => typeof n !== 'number' ? '—' : n >= 1e8 ? `${(n / 1e8).toFixed(2)}亿` : n >= 1e4 ? `${(n / 1e4).toFixed(0)}万` : String(n);

function* walk(dir, depth) {
  if (depth > 3) return;
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p, depth + 1);
    else if (e.isFile() && e.name.endsWith('.jsonl')) yield p;
  }
}

export function collectUsage({ projectsDir = path.join(os.homedir(), '.claude', 'projects'), days = 1, now = new Date() } = {}) {
  const cutoffMs = Date.parse(`${dayKey(new Date(now.getTime() - (days - 1) * 86400000).toISOString())}T00:00:00+08:00`);
  const seen = new Set(); const sessions = new Map(); const byDay = new Map(); const byModel = new Map();
  let files = 0; let messages = 0; let dupLines = 0;
  if (!fs.existsSync(projectsDir)) return { files, messages, sessions: [], days: [], models: [] };
  const bump = (agg, e, input, output, side) => {
    agg.requests++; agg.input += input; agg.output += output;
    agg.cacheRead += e.message.usage.cache_read_input_tokens || 0; agg.cacheCreate += e.message.usage.cache_creation_input_tokens || 0; agg.inputUncached += e.message.usage.input_tokens || 0;
    if (side) { agg.sideRequests++; agg.sideInput += input; agg.sideOutput += output; } else { agg.mainRequests++; agg.mainInput += input; agg.mainOutput += output; }
  };
  const newAgg = () => ({ requests: 0, input: 0, output: 0, cacheRead: 0, cacheCreate: 0, inputUncached: 0, sideRequests: 0, sideInput: 0, sideOutput: 0, mainRequests: 0, mainInput: 0, mainOutput: 0 });
  for (const file of walk(projectsDir, 0)) {
    let st; try { st = fs.statSync(file); } catch { continue; }
    if (st.mtimeMs < cutoffMs) continue;
    files++;
    const rel = path.relative(projectsDir, file);
    const projName = rel.split(path.sep)[0].replace(/^-/, '').replace(/-/g, '/');
    let text; try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const line of text.split('\n')) {
      if (!line) continue;
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e?.type !== 'assistant' || !e?.message?.usage) continue;
      const id = e.message.id || e.requestId;
      if (id) { if (seen.has(id)) { dupLines++; continue; } seen.add(id); }
      const ts = Date.parse(e.timestamp); if (Number.isNaN(ts) || ts < cutoffMs) continue;
      messages++;
      const u = e.message.usage;
      const input = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      const output = u.output_tokens || 0; const side = !!e.isSidechain; const model = e.message.model || '?';
      const sid = e.sessionId || path.basename(file, '.jsonl');
      const day = dayKey(e.timestamp);
      let s = sessions.get(sid);
      if (!s) { s = { ...newAgg(), session: sid, project: projName, file: rel, models: new Set(), last: '' }; sessions.set(sid, s); }
      s.last = e.timestamp; s.models.add(model);
      bump(s, e, input, output, side);
      if (!byDay.has(day)) byDay.set(day, { ...newAgg(), day });
      bump(byDay.get(day), e, input, output, side);
      if (!byModel.has(model)) byModel.set(model, { ...newAgg(), model });
      bump(byModel.get(model), e, input, output, side);
    }
  }
  const finish = (a) => ({ ...a, models: a.models ? [...a.models] : undefined, cacheHit: a.input ? a.cacheRead / a.input : 0 });
  return {
    files, messages, dupLines, days,
    sessions: [...sessions.values()].map(finish).sort((a, b) => b.input - a.input),
    byDay: [...byDay.values()].map(finish).sort((a, b) => a.day.localeCompare(b.day)),
    byModel: [...byModel.values()].map(finish).sort((a, b) => b.input - a.input),
  };
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const avgK = (sum, n) => (n ? `${Math.round(sum / n / 1000)}K` : '—'); // 均上下文：该侧输入 ÷ 该侧请求数
const hm = (iso) => iso ? new Date(iso).toLocaleTimeString('sv-SE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—';
export function renderUsage(r, { top = 8 } = {}) {
  const L = [];
  const tot = r.byDay.reduce((a, d) => ({ requests: a.requests + d.requests, input: a.input + d.input, output: a.output + d.output, cacheRead: a.cacheRead + d.cacheRead, mainInput: a.mainInput + d.mainInput, sideInput: a.sideInput + d.sideInput, mainRequests: a.mainRequests + d.mainRequests, sideRequests: a.sideRequests + d.sideRequests }), { requests: 0, input: 0, output: 0, cacheRead: 0, mainInput: 0, sideInput: 0, mainRequests: 0, sideRequests: 0 });
  L.push(`Claude Code 本地消耗（近 ${r.days} 天 · ${r.files} 个 transcript 文件 · ${r.messages} 条消息，去重掉 ${r.dupLines} 行流式重复）`);
  L.push('');
  L.push('日期        请求    输入总量     缓存命中   输出        主线输入     子代理输入   主线均上下文K  子代理均上下文K');
  for (const d of r.byDay) L.push(`${d.day}   ${String(d.requests).padStart(5)}   ${fmtCount(d.input).padStart(8)}    ${pct(d.cacheHit).padStart(6)}   ${fmtCount(d.output).padStart(8)}   ${fmtCount(d.mainInput).padStart(8)}     ${fmtCount(d.sideInput).padStart(8)}   ${avgK(d.mainInput, d.mainRequests).padStart(12)}  ${avgK(d.sideInput, d.sideRequests).padStart(12)}`);
  if (r.byDay.length > 1) L.push(`${'合计'.padEnd(10)}  ${String(tot.requests).padStart(5)}   ${fmtCount(tot.input).padStart(8)}    ${pct(tot.cacheRead / (tot.input || 1)).padStart(6)}   ${fmtCount(tot.output).padStart(8)}   ${fmtCount(tot.mainInput).padStart(8)}     ${fmtCount(tot.sideInput).padStart(8)}   ${avgK(tot.mainInput, tot.mainRequests).padStart(12)}  ${avgK(tot.sideInput, tot.sideRequests).padStart(12)}`);
  L.push('');
  L.push(`按模型：${r.byModel.map((m) => `${m.model} 请求 ${m.requests} / 输入 ${fmtCount(m.input)} / 输出 ${fmtCount(m.output)}`).join('；') || '—'}`);
  L.push('');
  L.push(`会话 Top ${top}（按输入总量；缓存命中 = cache_read / 输入总量；均上下文 = 该侧输入 / 该侧请求数）`);
  L.push('输入总量   输出      请求   缓存命中  主线:子代理   主线均上下文K  子代理均上下文K   项目 / 会话（最后活动）');
  for (const s of r.sessions.slice(0, top)) L.push(`${fmtCount(s.input).padStart(8)}  ${fmtCount(s.output).padStart(8)}  ${String(s.requests).padStart(5)}   ${pct(s.cacheHit).padStart(6)}   ${fmtCount(s.mainInput).padStart(7)}:${fmtCount(s.sideInput).padEnd(7)}   ${avgK(s.mainInput, s.mainRequests).padStart(12)}  ${avgK(s.sideInput, s.sideRequests).padStart(12)}   ${s.project} / ${s.session.slice(0, 8)}（${hm(s.last)}）`);
  return L.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? Number(argv[i + 1]) : d; };
  const r = collectUsage({ days: opt('days', 1) });
  if (argv.includes('--json')) console.log(JSON.stringify(r, null, 2)); else console.log(renderUsage(r, { top: opt('top', 8) }));
}
