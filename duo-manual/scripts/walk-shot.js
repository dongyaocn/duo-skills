// 菜单驱动有头走查截图模板（duo-manual 核心）。本文件是从实战跑通的「模式合集」：
// 每个模块复制本文件改「配置区」与「走查步骤区」。运行前确认 ~/.cache/ms-playwright 下已装 chromium。
// 依赖：目标项目任意目录 npm i playwright@1.49（或复用已有安装）+ 本机 chromium 可执行路径。
// ┌─────────────────────────── 配置区（按项目替换）───────────────────────────┐
const { chromium } = require('playwright');
const fs = require('fs');
const EXE = '/home/<user>/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome'; // find ~/.cache/ms-playwright -name chrome
const BASE = 'http://localhost:8071';                    // 目标系统地址
const OUT = '/path/to/docs/user-manual/images';          // 截图输出（篇章前缀命名）
const JAR = '/path/to/cookie-jar.txt';                   // cookie-login.sh 产物
const VIEW = { width: 1366, height: 800 };               // PC 视口；手机端用 390x844+isMobile
const HEADLESS = false;                                  // 定规②：有头，需求方实时观看
// └───────────────────────────────────────────────────────────────────────────┘
function jarJson(p, domain = 'localhost') {
  const out = [];
  for (const line of fs.readFileSync(p, 'utf-8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const q = t.split('\t');
    if (q.length >= 7) out.push({ name: q[5], value: q[6], domain, path: q[2] || '/' });
  }
  return out;
}
const log = s => console.log('▶', s);
const shot = async (page, name, full) => { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: !!full }); console.log(`✓ ${name}`); };

(async () => {
  const b = await chromium.launch({ executablePath: EXE, headless: HEADLESS, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: VIEW });
  await ctx.addCookies(jarJson(JAR));
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept().catch(() => {}));

  // ═══ 模式 A：菜单驱动进入（定规③——禁止 URL 直达）═══
  // 先 goto 系统首页（有壳），再点侧栏菜单项。FastAdmin addtabs 形态按 href 属性定位：
  log('打开系统首页（带壳）…');
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  // await page.locator('a[href*="目标/路径?ref=addtabs"]').first().click();   // admin 类
  // await page.locator('text=菜单名').first().click();                        // 文本定位（父分组先展开，见模式 E）

  // ═══ 模式 B：iframe 多层定位（FastAdmin addtabs 三层：壳→列表→弹窗）═══
  // 外层壳 f.url() 含 '?ref=addtabs'；内层列表含 '?addtabs=1'；弹窗真身 'act=add' 且含 'addtabs=1'。
  // const listFrame = page.frames().find(f => f.url().includes('目标页?addtabs=1'));
  // await listFrame.locator('a[href*="form?act=add"]').first().click();       // 列表工具栏按钮
  // await page.waitForTimeout(2500);
  // const form = page.frames().find(f => f.url().includes('act=add') && f.url().includes('addtabs=1'));

  // ═══ 模式 C：表单填完整（定规⑤）——文本 fill、防不可见用 evaluate 兜底 ═══
  // await form.locator('input[name="row[x]"]').fill('值');
  // await form.evaluate(() => {
  //   const set = (sel, v) => { const el = document.querySelector(sel); if (!el) return;
  //     el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  //   set('input[name="row[start_date]"]', '2027-01-01');   // laydate 日历组件必须此法（fill 会被归一为当天）
  //   set('textarea[name="row[remark]"]', '备注');
  // });
  // 文件上传：await form.locator('input[type="file"]').first().setInputFiles('/path/sample.jpg');

  // ═══ 模式 D：下拉（selectpage/远程搜索）——fill 后等远程返回再点候选 ═══
  // await form.locator('input[placeholder*="检索"]').click();
  // await form.locator('input[placeholder*="检索"]').fill('关键字');
  // await page.waitForTimeout(2200);                                        // 远程搜索防抖+请求
  // const cand = form.locator('li:visible').filter({ hasText: '候选文本' }).first();
  // if (await cand.count()) await cand.click().catch(() => cand.evaluate(e => e.click()));

  // ═══ 模式 E：侧栏折叠分组——先展开父分组再点子项 ═══
  // const sub = page.locator('a[href*="目标子页"]').first();
  // if (!(await sub.isVisible().catch(() => false))) {
  //   const parent = page.locator('text=父分组名').first();
  //   await parent.click().catch(() => parent.evaluate(e => e.click()));
  //   await page.waitForTimeout(1200);
  // }
  // await sub.click().catch(() => sub.evaluate(e => e.click()));

  // ═══ 模式 F：滚动分段截图（定规⑥——超视口表单上/下段各一张）═══
  // await page.screenshot({ path: `${OUT}/x-top.png` });                    // 上段
  // await form.evaluate(() => {                                             // 弹窗内滚动到底
  //   for (const sel of ['.layui-layer-content', '.tab-pane', 'form']) {
  //     const el = document.querySelector(sel);
  //     if (el && el.scrollHeight > el.clientHeight) { el.scrollTop = el.scrollHeight; return; }
  //   }
  //   (document.scrollingElement || document.body).scrollTop = 99999;
  // });
  // await page.waitForTimeout(500);
  // await page.screenshot({ path: `${OUT}/x-bottom.png` });                 // 下段

  // ═══ 模式 G：手机端视口（普通用户 App/H5）═══
  // const mctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  // const mp = await mctx.newPage();
  // await mp.goto(`${BASE}/h5/#/页面路由?参数=x`, { waitUntil: 'networkidle' });
  // await mp.waitForTimeout(3500);                                          // SPA 渲染+接口返回
  // await mp.screenshot({ path: `${OUT}/um-xx.png` });

  // ═══ 模式 H：真提交后核结果（定规⑤）═══
  // const submit = form.locator('button[type="submit"]').first();
  // await submit.evaluate(e => e.click()).catch(() => submit.click());      // 提交按钮常被遮挡，JS 直点兜底
  // await page.waitForTimeout(3500);
  // await page.screenshot({ path: `${OUT}/x-after-submit.png` });           // 提交后结果页
  // 另用 DB/API 独立验证落库值正确（日期等字段脚本填充易错，必须核）。

  await b.close();
})().catch(e => { console.error('FAIL:', e.message.slice(0, 220)); process.exit(1); });
