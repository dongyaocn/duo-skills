#!/usr/bin/env node
//// 测试用例文档生成器（duo-test v1.2.2）
// 从 cases.md（markdown 表格，列序=规范字段序）渲染大厂排版规范的 HTML 测试用例文档。
// 用法见 references/test-case-doc.md 第五节。
import fs from 'node:fs';
import path from 'node:path';

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const casesPath = arg('cases');
const outPath = arg('out');
const title = arg('title', '测试用例');
const project = arg('project', '');
const version = arg('version', 'V1.0');
const author = arg('author', 'duo-test');
const orientation = arg('orientation', 'auto'); // auto：列数 ≥ 8 用 A4 横向；portrait / landscape 可强制

if (!casesPath || !outPath) {
  console.error('用法: gen-test-case-html.mjs --cases <cases.md> --out <out.html> [--title --project --version --author --orientation auto|portrait|landscape]');
  process.exit(2);
}
const raw = fs.readFileSync(casesPath, 'utf8');

// ── 解析 markdown 表格（跳过非表格行；支持多个表格合并；允许每行内含 <br> 换行）──
const rows = [];
for (const line of raw.split('\n')) {
  const t = line.trim();
  if (!t.startsWith('|')) continue;
  const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue; // 分隔行
  rows.push(cells);
}
if (rows.length < 2) { console.error('cases.md 无有效表格行'); process.exit(2); }

const EXPECT = rows[0].indexOf('预期结果');
if (EXPECT === -1) { console.error('表头缺「预期结果」列'); process.exit(2); }
const ID = rows[0].indexOf('用例编号');
const PRIO = rows[0].indexOf('优先级');
const EDGE = rows[0].indexOf('边界分类');

// ── 校验（编号格式 / 优先级 / 边界分类 / 预期空话）──
const errors = [];
const PRIO_SET = new Set(['P0', 'P1', 'P2', 'P3']);
const EDGE_SET = new Set(['等价类', '边界值', '异常流', '权限', '幂等', '并发', '—']);
const idRe = /^[A-Z][A-Z0-9]*-[A-Z0-9]+-\d{3}$/;
rows.slice(1).forEach((cells, idx) => {
  const line = idx + 2; // 表头占 1
  if (ID !== -1 && !idRe.test(cells[ID] || '')) errors.push(`第${line}行 用例编号格式不符 <模块>-<功能>-<三位序号>: ${cells[ID]}`);
  if (PRIO !== -1 && !PRIO_SET.has((cells[PRIO] || '').trim())) errors.push(`第${line}行 优先级须为 P0-P3: ${cells[PRIO]}`);
  if (EDGE !== -1) (cells[EDGE] || '').split(/[\/、+]/).forEach(tag => {
    const t = tag.trim();
    if (t && !EDGE_SET.has(t)) errors.push(`第${line}行 边界分类超出枚举: ${t}`);
  });
  const expect = (cells[EXPECT] || '');
  if (/正常|正确/.test(expect.replace(/不正常|不正确/g, ''))) errors.push(`第${line}行 预期结果含空话「正常/正确」——改为可验证读数`);
});
if (errors.length) {
  console.error('用例校验未通过：');
  errors.forEach(e => console.error('  ' + e));
  process.exit(1);
}

// ── HTML 转义与内联格式（cases 单元格支持 <br> 与 `code`）──
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}
const today = new Date().toISOString().slice(0, 10);
const header = rows[0];
const body = rows.slice(1);
const prioCell = i => (PRIO !== -1 && i === PRIO);
const edgeCell = i => (EDGE !== -1 && i === EDGE);

const statusOf = header.indexOf('测试结论') === -1 ? -1 : header.indexOf('测试结论');
function statusClass(v) {
  if (/通过/.test(v)) return 'st-pass';
  if (/失败/.test(v)) return 'st-fail';
  if (/阻塞/.test(v)) return 'st-block';
  return 'st-na';
}

// ── 明细表列宽与纸张方向（v1.2.2）──
// 用例明细表有 11 列：按自动布局排，最小宽度约是 A4 纵向版心的 2～3 倍，打印时整张表溢出页面。
// 做法：列数 ≥ 8 时整份文档用 A4 横向（页边距不变，--orientation 可强制）；明细表固定布局，列宽 = 下限 + 按平均内容量分配的剩余宽度。
const landscape = orientation === 'landscape' || (orientation === 'auto' && header.length >= 8);
const PAGE_W = landscape ? '29.7cm' : '21cm';
const REF_W = landscape ? 883 : 554; // 版心参考宽度（像素）：纸宽 − 3.17cm × 2
const EM = 14, PAD = 9;              // 五号字约 14px；明细表单元格左右内边距 4px × 2 + 边框（规范允许 4-6px，取小的给文字让位）
const CJK = /[⺀-鿿豈-﫿＀-￯　-〿]/;
const units = s => { let u = 0; for (const ch of String(s ?? '').replace(/<br\s*\/?>/gi, '').replace(/`/g, '')) u += CJK.test(ch) ? 1 : 0.55; return u; };
const vol = header.map((_, i) => body.length ? body.reduce((a, r) => a + units(r[i]), 0) / body.length : 0);
const minPx = header.map((h, i) => {
  let m = Math.max(Math.min(units(h), 2.4) * EM + PAD, 40); // 表头一行放得下两个字
  if (i === ID) { // 用例编号列：放到最后一个连字符为止放得下（编号在连字符后断行），免得被拦腰折断
    const stems = body.map(r => { const v = String(r[i] ?? '').trim(); const k = v.lastIndexOf('-'); return units(k > 0 ? v.slice(0, k + 1) : v); });
    m = Math.max(m, Math.min(Math.max(1, ...stems), 8) * EM + PAD);
  }
  return m;
});
const sumMin = minPx.reduce((a, b) => a + b, 0);
// 注水法：先按平均内容量分；分不到下限的列钉在下限，省下的宽度再按内容量分给其余列，直到没有列低于下限。
// 这样长内容的列（测试步骤、预期结果、实际结果）拿到大部分宽度，各行行数接近，行高最矮的那一列不再是瓶颈。
function alloc(total, vols, mins) {
  const w = mins.slice();
  let active = vols.map((_, i) => i), budget = total;
  if (sumMin >= total) return mins.map(m => m / total); // 下限加起来都超了版心：按下限等比压缩
  for (;;) {
    const sv = active.reduce((a, i) => a + vols[i], 0) || 1;
    const short = active.filter(i => budget * vols[i] / sv < mins[i]);
    if (!short.length) { active.forEach(i => { w[i] = budget * vols[i] / sv; }); break; }
    short.forEach(i => { w[i] = mins[i]; budget -= mins[i]; });
    active = active.filter(i => !short.includes(i));
    if (!active.length) break;
  }
  return w.map(x => x / total);
}
// 行高取决于该行里折行最多的那一格。只按平均内容量分，遇到「平均很短、个别行很长」的列（如前置条件）会把那一格挤成一字一行。
// 所以外面再套一层：按当前列宽估每行折行数，找出瓶颈列（与该行最多折行数并列的列）给它加权，重新分配；重复若干轮。
function estLines(text, px) {
  const em = Math.max((px - PAD) / EM, 1);
  return String(text ?? '').split(/<br\s*\/?>/gi).reduce((a, seg) => a + Math.max(1, Math.ceil(units(seg) / em)), 0);
}
let weight = vol.slice();
let widths = alloc(REF_W, weight, minPx);
for (let round = 0; round < 80; round++) {
  const blame = header.map(() => 0);
  body.forEach(r => {
    const lines = header.map((_, i) => estLines(r[i], widths[i] * REF_W));
    const top = Math.max(...lines);
    lines.forEach((l, i) => { if (l >= top - 0.5) blame[i] += 1; });
  });
  if (!blame.some(Boolean)) break;
  weight = weight.map((w, i) => w * (1 + 0.05 * blame[i]));
  widths = alloc(REF_W, weight, minPx);
}
const colgroup = `<colgroup>${widths.map(w => `<col style="width:${(w * 100).toFixed(2)}%">`).join('')}</colgroup>`;

const thead = `<thead><tr>${header.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>`;
const tbody = body.map(cells => {
  const tds = header.map((h, i) => {
    let cls = prioCell(i) ? ' class="prio"' : (edgeCell(i) ? ' class="edge"' : '');
    let v = esc(cells[i] ?? '');
    if (statusOf === i && v) cls = ` class="${statusClass(v)}"`;
    return `<td${cls}>${v}</td>`;
  }).join('');
  return `<tr>${tds}</tr>`;
}).join('\n');

const p0 = body.filter(r => PRIO !== -1 && (r[PRIO] || '').trim() === 'P0').length;
const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>${esc(project ? project + ' · ' : '')}${esc(title)}</title>
<style>
/* 大厂文档排版规范：黑体标题 / 宋体正文小四 / Times New Roman 西文 / 1.5 倍行距 / A4 页边距 2.54cm·3.17cm */
@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 2.54cm 3.17cm; }
* { box-sizing: border-box; }
body { margin: 0; background: #f0f0f0; color: #1a1a1a; font-family: "SimSun","宋体","Times New Roman",serif; font-size: 12pt; line-height: 1.5; }
.page { max-width: ${PAGE_W}; margin: 0 auto 24px; background: #fff; padding: 2.54cm 3.17cm; box-shadow: 0 1px 6px rgba(0,0,0,.12); }
.cover { text-align: center; padding-top: 4cm; }
.cover .doc-type { font-family: "SimHei","黑体",sans-serif; font-size: 14pt; letter-spacing: .5em; color: #444; }
.cover h1 { font-family: "SimHei","黑体",sans-serif; font-size: 26pt; margin: 24px 0 48px; font-weight: 700; }
.cover table { margin: 0 auto; border-collapse: collapse; font-size: 12pt; }
.cover table td { padding: 8px 16px; border-bottom: 1px solid #999; text-align: left; }
.cover table td:first-child { font-family: "SimHei","黑体",sans-serif; color: #444; }
h1 { font-family: "SimHei","黑体",sans-serif; font-size: 16pt; margin: 0 0 12pt; border-bottom: 2px solid #333; padding-bottom: 6pt; }
h2 { font-family: "SimHei","黑体",sans-serif; font-size: 14pt; margin: 18pt 0 8pt; }
p, li { text-align: justify; }
.meta { font-size: 10.5pt; color: #555; }
table.cases { width: 100%; border-collapse: collapse; font-size: 10.5pt; margin-top: 8pt; }
table.cases th { font-family: "SimHei","黑体",sans-serif; font-weight: 700; background: #f2f2f2; border: 1px solid #8c8c8c; padding: 5px 6px; white-space: nowrap; }
table.cases td { border: 1px solid #8c8c8c; padding: 5px 6px; vertical-align: top; }
/* 明细表（v1.2.2）：固定布局 + 按内容量分配列宽 + 长串可断行——列多时自动布局的最小宽度会远超版心，表格溢出页面 */
table.detail { table-layout: fixed; }
table.detail th, table.detail td { padding: 4px; }
table.detail th { white-space: normal; overflow-wrap: anywhere; }
table.detail td { overflow-wrap: anywhere; }
table.detail td code { white-space: normal; overflow-wrap: anywhere; }
tr { page-break-inside: avoid; }
thead { display: table-header-group; }
td.prio { text-align: center; font-family: "SimHei","黑体",sans-serif; }
td.edge, td.prio { white-space: nowrap; }
td.st-pass { color: #1c7c33; font-weight: 700; }
td.st-fail { color: #c0392b; font-weight: 700; }
td.st-block { color: #d48806; font-weight: 700; }
td.st-na { color: #888; }
td[class^="st-"] { white-space: nowrap; }
code { font-family: Consolas, "Courier New", monospace; font-size: 9pt; background: #f5f5f5; padding: 0 3px; border-radius: 2px; }
.summary { font-size: 10.5pt; background: #f7f7f7; border: 1px solid #d9d9d9; padding: 8px 12px; margin: 10pt 0; }
@media print { body { background: #fff; } .page { box-shadow: none; margin: 0; max-width: none; } }
</style>
</head>
<body>
<div class="page cover">
  <div class="doc-type">测试用例文档</div>
  <h1>${esc(title)}</h1>
  <table>
    <tr><td>项目名称</td><td>${esc(project || '—')}</td></tr>
    <tr><td>文档版本</td><td>${esc(version)}</td></tr>
    <tr><td>用例规模</td><td>共 ${body.length} 条（P0 ${p0} 条）</td></tr>
    <tr><td>编 写</td><td>${esc(author)}</td></tr>
    <tr><td>审 核</td><td></td></tr>
    <tr><td>批 准</td><td></td></tr>
    <tr><td>编 写 日 期</td><td>${today}</td></tr>
  </table>
</div>
<div class="page">
  <h1>一、修订记录</h1>
  <table class="cases">
    <thead><tr><th>版本</th><th>日期</th><th>修订内容</th><th>编写</th></tr></thead>
    <tbody><tr><td>${esc(version)}</td><td>${today}</td><td>首次发布（依据工单验收标准与简报任务单生成）</td><td>${esc(author)}</td></tr></tbody>
  </table>

  <h1>二、覆盖统计</h1>
  <div class="summary">
    用例总数 <b>${body.length}</b> 条 · P0 <b>${p0}</b> 条 · 优先级分布 ${header.indexOf('优先级') !== -1 ? ['P0','P1','P2','P3'].map(p => p + ':' + body.filter(r => (r[header.indexOf('优先级')] || '').trim() === p).length).join(' / ') : '—'} · 边界分类覆盖 ${header.indexOf('边界分类') !== -1 ? ['等价类','边界值','异常流','权限','幂等','并发'].map(t => t + ':' + body.filter(r => (r[header.indexOf('边界分类')] || '').indexOf(t) !== -1).length).join(' / ') : '—'}
  </div>

  <h1>三、测试用例明细</h1>
  <table class="cases detail">
${colgroup}
${thead}
<tbody>
${tbody}
</tbody>
  </table>
  <p class="meta" style="margin-top:12pt;">注：本档由 duo-test 依据工单验收标准与简报任务单生成；「实际结果 / 测试结论」两列由验收执行回填。需求追溯见「关联需求」列。</p>
</div>
</body>
</html>
`;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
console.log(`OK 已生成 ${outPath}（用例 ${body.length} 条 · P0 ${p0} · ${landscape ? 'A4 横向' : 'A4 纵向'}）`);
