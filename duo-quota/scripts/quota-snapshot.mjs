#!/usr/bin/env node
/**
 * quota-snapshot —— 生成「GLM 账号余量 + 主线今日消耗」的本地快照，供 Claude Code 状态栏（statusline.mjs）零成本读取
 *
 *   node quota-snapshot.mjs [--max-age 540] [--probe] [--stdout] [--quiet]
 *
 * 组成（全部已脱敏，快照只含 sha256 前 8 位指纹，不含 token）：
 *   - glm-quota.mjs status --json：账号额度（全部维度）、24h 用量、codex / claude 在用钥匙（--probe 才逐钥匙活体探测）
 *   - quota-state.json 里「已触顶且未到重置时刻」的探测缓存（不发请求）
 *   - claude-usage.mjs collectUsage：今日全机 Claude Code transcript 消耗（零远端请求）
 * 落盘 ~/.config/duo/quota-snapshot.json（600，tmp + rename 原子写），锁文件防并发；
 * --max-age N：已有快照在 N 秒内则跳过（cron 与状态栏自刷新共用，幂等）。
 * 调用方：crontab 每 10 分钟 `bash statusline.sh --refresh`；状态栏发现快照过期时用当前 Node 显式拉起一次。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { collectUsage, fmtCount } from './claude-usage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOME = os.homedir();
const SNAP = process.env.DUO_QUOTA_SNAPSHOT || path.join(HOME, '.config', 'duo', 'quota-snapshot.json');
const STATE = process.env.DUO_QUOTA_STATE || path.join(HOME, '.config', 'duo', 'quota-state.json');
const LOCK = `${SNAP}.lock`;
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const log = (s) => { if (!flag('quiet')) process.stderr.write(`${s}\n`); }; // 摘要走 stderr，--stdout 时 stdout 只有 JSON
const fmtLocal = (d) => new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(5, 16);
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// 幂等：--max-age 内已有快照 → 不刷新
const maxAgeSec = Number(opt('max-age', 0));
if (maxAgeSec > 0 && fs.existsSync(SNAP)) {
  try {
    const prev = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
    if (prev?.at && Date.now() - Date.parse(prev.at) < maxAgeSec * 1000) { log(`快照 ${fmtLocal(prev.at)} 仍在 ${maxAgeSec}s 内，跳过`); process.exit(0); }
  } catch { /* 损坏的快照直接重刷 */ }
}
// 锁：另一刷新在跑（pid 存活且锁未超 2 分钟）则退出
fs.mkdirSync(path.dirname(SNAP), { recursive: true, mode: 0o700 });
if (fs.existsSync(LOCK)) {
  try {
    const p = Number(fs.readFileSync(LOCK, 'utf8'));
    if (p && p !== process.pid && pidAlive(p) && Date.now() - fs.statSync(LOCK).mtimeMs < 120_000) { log('另一刷新在跑，跳过'); process.exit(0); }
  } catch { /* 坏锁视为陈旧，覆盖 */ }
}
fs.writeFileSync(LOCK, String(process.pid), { mode: 0o600 });
process.on('exit', () => { try { if (fs.readFileSync(LOCK, 'utf8').trim() === String(process.pid)) fs.unlinkSync(LOCK); } catch { /* 已被他人接管 */ } });

async function main() {
  const t0 = Date.now();
  const args = [path.join(HERE, 'glm-quota.mjs'), 'status', '--json', ...(flag('probe') ? ['--probe'] : [])];
  const quota = JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
  // 已触顶未重置的缓存（指纹 → 状态），让状态栏不发请求也能标 ⛔
  let cachedCapped = {};
  try {
    const fps = new Set((quota.keys || []).map((k) => k.fp)); // 只带当前钥匙池里的指纹，旧标签 / 已删钥匙的陈旧缓存不入快照
    for (const [id, p] of Object.entries(JSON.parse(fs.readFileSync(STATE, 'utf8')).probes || {})) {
      const fp = id.split('@')[0];
      if (fps.has(fp) && p && (p.status === 'capped' || p.status === 'capped-weekly') && p.resetAt && Date.now() < Date.parse(p.resetAt)) cachedCapped[fp] = { status: p.status, resetAt: p.resetAt };
    }
  } catch { /* 无缓存文件 */ }
  const u = collectUsage({ days: 1 });
  const today = u.byDay[u.byDay.length - 1] || null;
  const snap = {
    version: 1, at: new Date().toISOString(), ms: Date.now() - t0, probed: flag('probe'),
    quota, cachedCapped,
    usage: {
      days: 1, today,
      byModel: u.byModel.map(({ model, requests, input, output }) => ({ model, requests, input, output })),
      sessions: u.sessions.slice(0, 60).map(({ session, project, requests, input, output, mainInput, sideInput, cacheHit, last }) => ({ session, project, requests, input, output, mainInput, sideInput, cacheHit, last })),
    },
  };
  if (flag('stdout')) { process.stdout.write(`${JSON.stringify(snap, null, 2)}\n`); return; }
  const tmp = `${SNAP}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(snap), { mode: 0o600 });
  fs.renameSync(tmp, SNAP);
  log(`快照已更新 ${fmtLocal(snap.at)}（${snap.ms}ms${snap.probed ? '，含活体探测' : ''}）：账号 ${quota.accounts.length} · 钥匙 ${quota.keys.length} · 今日全机 ${fmtCount(today?.input)} 入 / ${today?.requests ?? 0} 次`);
}
main().catch((e) => { process.stderr.write(`快照失败：${String(e?.message || e).slice(0, 200)}\n`); process.exit(1); });
