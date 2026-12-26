// cookie jar（curl 格式）→ playwright addCookies JSON。
// 用法：node jar-to-json.mjs <jar路径> [domain]  → stdout JSON 数组
// 或在走查脚本内 require 本文件导出的 jarJson()（见 walk-shot.js 模板）。
import fs from 'fs';
export function jarJson(p, domain = 'localhost') {
  const out = [];
  for (const line of fs.readFileSync(p, 'utf-8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;      // 跳过注释与 #HttpOnly_ 前缀行按需放宽
    const q = t.split('\t');
    if (q.length >= 7) out.push({ name: q[5], value: q[6], domain, path: q[2] || '/' });
  }
  return out;
}
if (process.argv[1] && process.argv[1].endsWith('jar-to-json.mjs')) {
  const [jar, domain] = process.argv.slice(2);
  console.log(JSON.stringify(jarJson(jar, domain || 'localhost')));
}
