---
name: duo-manual
description: 系统使用手册工程——为 Web 系统（管理后台/商家后台/用户端）产出「真实操作截图 + 面向首次用户」的分篇章 HTML 使用手册与 PDF 汇总：功能清单盘点→总目录骨架→逐模块菜单驱动有头走查截图→写节→PDF。分批产出到全功能覆盖，发现的 BUG 当场立票。当用户要求做使用手册、操作文档、功能说明配截图、手册补章续做时使用。
metadata:
  version: "1.2.0"
---

# 系统使用手册工程（duo-manual）

为已上线的 Web 系统产出**可分发给真实用户**的使用手册：真实系统、真实操作、真实截图。核心方法论：**手册是全功能遍历走查的副产品**——逐模块截图走查天然是缺陷发现通道，发现的 BUG 当场立票。

`scripts/` 与 `assets/` 是从实战项目跑通的**照抄即用模板**：cookie-login.sh（会话登录）、jar-to-json.mjs（cookie 注入）、walk-shot.js（八种走查模式合集）、pdf-one.mjs + build-pdf.sh（PDF 管道）、assets/manual.css（文档样式全量）。使用时复制到工作区改「配置区」占位符（标注 `按项目替换`），不要凭记忆重写——细节都在模板里。

## 六条用户定规（硬约束，最高优先级，2026-12-26 拍板）

1. **BUG 立票**：走查中发现的功能缺陷当场立票进票据体系（复现路径+期望行为+截图路径，Status needs-triage），不当场修、不跳过；手册文字涉及处标注票号。先定性再立：**人工按正常路径操作同样异常才是真缺陷**，程序 fill 被日历组件归一之类的自动化兼容问题只改脚本姿势不立票。
2. **有头浏览器**：`headless: false` + 告知需求方将执行的操作——走查过程实时可见。
3. **菜单驱动带壳**：从菜单/链接逐步点进去，截图带完整后台壳（左侧菜单可见）。禁止 URL 直达——直连既让观看者懵，也会被依赖上下文的页面拦截（错误页截图作废重走）。
4. **面向首次用户**：读者假设第一次接触系统。每步从零讲（入口在哪→菜单叫什么→点哪个按钮→看到什么结果）；禁止行家省略话（「同操作骨架不重复截图」无效——每个功能独立完整交代）；术语即用即解释。
5. **表单填完整 + 选项逐个解释**：表单截图必须逐字段填真实值；下拉/单选/多选在文档里逐个说明各选项作用；能真提交就真提交（演示编号如 `manual-no-N`），截「提交后结果页」；提交后用 DB/API 独立核验落库值（脚本填充的日期易错）。
6. **超视口滚动分段截**：长表单/弹窗上、下段各一张（滚动到底补截）；长列表 fullPage 兜底。

**交付即打开**：HTML 产完直接用系统默认浏览器打开给需求方（Windows：`cmd.exe /c start "" "E:\...\x.html"`），不等要求。

## 目录与文件规范

```
<项目>/docs/user-manual/
├── index.html              总目录：篇章导航表 + 全功能清单表（每行：模块/内容/状态✅⏳）
├── <篇>-<端>.html          每篇章独立 HTML（merchant-pc / admin-pc / user-mobile / user-pc…）
├── assets/manual.css       公共样式（复制本 skill assets/，深浅色自适应勿改）
├── images/                 截图，篇章前缀：mp-（商家PC）/ ap-（平台PC）/ um-（用户手机）
├── pdf/                    build-pdf.sh 产物
└── build-pdf.sh            汇总管道（复制本 skill scripts/，改 DIR 与 DOCS 列表）
```

## 流程

### 0. 前置盘点（首次建骨架）

1. **功能清单三源合并**：①系统侧栏菜单页 grep（href 与 JS 路由表：`curl -b jar 首页 | grep -oE 'href="[^"]*"'`）；②后端控制器目录反推（`ls application/admin/controller/<模块>/`）；③前端 pages/路由清单（`ls pages/ pages/apps/`）。合并去重 → 按业务分组列清单。
2. **骨架落位**：按「目录与文件规范」建目录；index.html 写篇章导航 + 全功能清单表（全部 ⏳ 起步）；每个空篇章先建章头卡。
3. 章头卡固定内容：`h1 篇章名 + .sub 读者/端` + **本章覆盖模块表** + `.tip 登录入口说明`（首次用户第一步）。

### 1. 单模块七步流（循环到清单清零）

**① 探页面**：先 grep 列表页工具栏真实入口（`curl -b jar 列表URL | grep -oE '<a[^>]*>' | grep -E "添加|录入|新增"`）——编辑/新增页常依赖列表上下文，直连被拦；再逐 URL 探活 `curl -s -b jar -o /dev/null -w '%{http_code}'`。

**② 会话登录**（验证码后台）：
```bash
bash <skill>/scripts/cookie-login.sh http://<host> /index/login username <账号> password <密码> /path/admin-cookie.txt
```
失败时看响应 JSON code/msg；表单字段名先 `curl -s 登录页 | grep -oE '<input[^>]*name="[^"]*"'` 核对。

**③ 有头走查**：复制 `scripts/walk-shot.js` 到工作区，改配置区占位符，按**模式 A→H** 逐段启用（文件内每个模式有完整代码与注释，不重写）。要点全在模板内：iframe 三层定位（模式 B）、表单填完整（模式 C）、下拉等待（模式 D）、分组展开（模式 E）、滚动分段（模式 F）、手机视口（模式 G）、真提交核结果（模式 H）。

**④ 独立核验**：真提交后用 DB/API 核落库值（日期/金额字段脚本填充易错，必核）——`SELECT ... ORDER BY id DESC LIMIT 3` 对照截图内容。

**⑤ 写节**：每模块一个 `<div class="card">`，骨架固定：
```html
<h2>① 模块名</h2>
<p class="flow">第一步：登录后台 → 点左侧菜单「分组名」展开 → 点子菜单「功能名」</p>
<table><tr><th>字段</th><th>怎么填</th></tr><tr><td>店铺</td><td>输入关键字下拉点选——作用说明</td></tr></table>
<div class="shot"><img src="./images/mp-xx.png" alt=" "></div>
<div class="cap">▲ 图注：这张图里能看到什么</div>
<div class="tip">💡 规则/边界/常见坑</div>
```
写作纪律：每张图图注以「▲」开头并陈述图中可见事实；流程行用「第一步/第二步」编号；选择项逐个解释（定规⑤）；已知缺陷标注票号。

**⑥ 收尾联动**：index 状态 ⏳→✅ → `bash docs/user-manual/build-pdf.sh` → `git add docs/user-manual && commit && push` → 浏览器打开交付。

**⑦ BUG 立票**：走查中定性为真缺陷的，当场写票（见定规 1）。

### 2. PDF 管道

- `scripts/pdf-one.mjs`：`page.pdf({ printBackground: true, format: 'A4', margin: 12mm })`——file:// 相对路径图片直读，无需 base64 内嵌。
- `scripts/build-pdf.sh`：遍历篇章生成 pdf/。验证：PDF 二进制 grep `/Image` 对象数 + HTML 源 `img.naturalWidth>0` 计数（两者都核，防破图）。

### 3. 分批推进

全功能几十模块单会话吃不下——骨架先行 + 分批补章。每批取 index ⏳ 一组；跨会话交接必须带：已完成清单、剩余清单、截图通路（cookie 位置/凭据/浏览器路径）、演示数据现状、技术备忘（目标系统 iframe 结构等，见 lessons.md）。

## 禁区与红线

- 不改被测系统源码配合截图；本地验证需 dev 态 API/数据时只改**本地部署副本**（如 H5 产物 js 的 API 地址 sed），发布产物与源码零触碰，收尾还原。
- 截图脱敏：真实凭据/手机号/敏感数据不入册（演示账号+造数）。
- 手册文件不进系统发版清单（文档资产与代码发版分离）。
- 环境准备（演练栈/容器启动）遵循宿主项目 own 规则，本 skill 不代启动生产类环境。

## 经验索引（references/lessons.md，先读再写脚本）

| 何时读 | 读哪节 |
|---|---|
| 写走查脚本前（必读） | iframe 与组件 |
| 登录/cookie/有头环境 | 会话与凭据 |
| 设计演示数据 | 造数与形态 |
| 遇到疑似 BUG | BUG 立票 |
| 走查 uni-app / SPA 手机端 | 手机端（uni-app H5 / SPA）走查 |
