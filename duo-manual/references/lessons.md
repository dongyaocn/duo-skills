# 经验索引（duo-manual）

条目格式：**现象 / 根因 / 对策**（一句话三元组）。新增条目追加到对应小节末尾。

## iframe 与组件

- **管理后台工具栏按钮在 iframe 里找不到**（2026-12-26 合同管理走查）/ FastAdmin 类后台的 addtabs 形态是 **iframe 三层嵌套**：外层壳页（`?ref=addtabs`，带侧栏菜单）→ 内层列表（`?addtabs=1`）→ 弹窗表单（`act=add&addtabs=1` 结尾）；`page.frames()` 按 URL 特征逐层匹配，用「结尾特征」而非前缀（外层与内层 URL 前缀相同）/ 点工具栏前先 `page.frames().find(f => f.url().includes('xxx?addtabs=1'))`，弹窗真身用 `f.url().includes('act=add') && f.url().includes('addtabs=1')`。
- **laydate 等日历组件程序 fill 后提交值被归一为当天**（同上实例）/ 日历组件监听交互事件，程序 fill 的值在组件初始化/提交时被覆盖 / 用 `frame.evaluate` 直接设 `el.value` + `dispatchEvent(new Event('input'/'change', {bubbles:true}))`；人工点日历不受影响，这不是系统 BUG，不立票。
- **selectpage/远程搜索下拉 fill 后候选为空**（anti_fake 生码表单实例）/ 远程搜索有防抖与请求延迟，fill 后立刻点选扑空 / fill 后 `waitForTimeout(2000)` 再点 `li:visible` 文本过滤候选；接口参数名先从页面 JS 源码 grep（常见 keyword vs search 之别）。
- **侧栏折叠分组的子项点击超时**（商家后台合同菜单实例）/ 父分组未展开时子项不可见不可点 / 先点父分组文本展开、`waitForTimeout(1200)`，再点子项；点击均带 `.catch(() => el.evaluate(e => e.click()))` JS 兜底。
- **textarea/隐藏字段 fill 超时**（合同备注实例）/ 字段不可见（折叠/被遮挡）时 locator.fill 等可见性超时 / 一律 `frame.evaluate` 设 value 兜底，选择器按真实 `name` 属性（先 curl 表单页 grep 全量字段名再写脚本）。
- **直连编辑/新增 URL 被错误页拦截**（合同 form 实例）/ 编辑类页面依赖列表页携带的上下文（店铺 id 等），直连被校验拦下 / 必须从列表工具栏按钮进（与定规③菜单驱动同源）——探页面时先探列表页工具栏的真实 href。
- **上传组件回填**：`input[type=file]` 用 `setInputFiles`，上传成功后文本框回填服务器路径，截图前等回填完成再截。

## 会话与凭据

- **后台登录有短信/图形验证码**（2026-12-26 实例）/ 表单提交走完整校验，AJAX 提交常绕过非核心校验 / `curl -c jar` 取 `__token__` → `curl -b jar -c jar -X POST` 带 `X-Requested-With: XMLHttpRequest` 登录 → cookie jar 转 JSON `context.addCookies` 注入浏览器；cookie 过期（会话间隔）重取即可，登录失败看响应 JSON 的 code/msg。
- **有头浏览器在 WSL 直接可用** / WSLg 支持直接开窗 / `chromium.launch({ executablePath, headless: false, args:['--no-sandbox'] })`，可执行文件路径显式指定本机已装版本（`~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`），库期望版本与已装版本错位时不迁移直接指路径。

## 造数与形态

- **演示数据设计多形态**（合同三态实例）/ 单一正例数据的列表/看板截图内容单薄，教学价值低 / 造数时有意覆盖边界态（如合同：生效远期 + 临期 30 天内 + 宽限期），让列表标签、倒计时、看板分布都有真实内容可截；演示编号用可识别规则（manual-no-N）便于清理与追溯。
- **本地验证 H5/App 页面打的是生产 API**（antifake 验真实例）/ 构建产物混编生产地址 / 只替换**本地部署副本** js 里的 API 地址（sed），发布产物与源码零触碰；收尾如需恢复，重拷原始产物。
- **附件类字段造最小样张**（认证/合同实例）/ 真实证书文件不好造，空跑又过不了必填校验 / 用 ffmpeg `color` 源造纯色 jpg，或复用既有截图副本改名（注意后端按扩展名/MIME 校验时造真格式）。

## BUG 立票

- **先定性再立票**（laydate 日期实例 vs 真缺陷）/ 走查中「程序操作不生效」常是自动化与组件交互的兼容问题，不是系统缺陷 / 判据：人工按正常路径操作是否同样异常——人工正常=自动化兼容问题（改脚本姿势，不立票）；人工也异常=真缺陷，立票（复现路径+期望行为+截图）。
- **立票素材随走查即时留**（合同走查实例）/ 事后补票找不到截图与现场 / 发现异常当下截现场图（哪怕定不了性），票里附「现象截图 + 操作步骤 + 期望 vs 实际」；手册节文字涉及处标注票号。
