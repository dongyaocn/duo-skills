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
- **支付/二级密码忘了不猜第二个口令**（余额支付实例）/ 试错有风控锁定（错误计数+锁定时长），连猜会锁死且脏化演示数据 / 读源码确认加密算法（如 `md5(md5(pwd)+salt)`），本地库 UPDATE 重置为项目约定口令并清错误计数与锁定字段（注意锁定列可能是 int 时间戳不是 datetime）。

## 手机端（uni-app H5 / SPA）走查

- **dispatchEvent 不触发 uni-app 的 @tap**（2026-12-27 实例）/ uni-app H5 把 @tap 编译为运行时 tap 合成（touchstart/touchend 序列判定），孤立合成 click/TouchEvent 不满足合成条件，且按组件而异——tabbar 内部直听 click 用 dispatchEvent 反而生效，极隐蔽 / 一律 Playwright 真实点击（`locator.click()` / `mouse.click(x,y)` 走完整输入管线）；绑定在 `uni-swiper-item` 等非常规元素上时用 `locator('uni-swiper-item').filter({hasText:…}).click()` 精确命中；dispatchEvent 只作「元素被遮挡」的最后兜底且须验证真生效。
- **swiper 多 tab 列表的隐藏副本在 DOM 里**（订单五态页实例）/ 订单页等用 swiper 装多个 tab 的列表，隐藏 tab 的同文案元素也在 DOM，`text=` 的 first()/last() 会命中隐藏副本——点开错误详情页（id 对不上）或误判「按钮不存在」/ 过滤条件用 `getBoundingClientRect().height > 0` + y 坐标窗口（视口内）取可见者再坐标点击；`offsetParent` 在 swiper/特殊容器内不可靠。
- **uni-app h5 原生 picker 弹层自动化不稳**（售后申请三 picker 实例）/ 滚轮选择器的 tap 合成+弹层时序让脚本点击成功率极低，逐个试错浪费轮次 / 沿用「表单自动化不触发→直接 POST 同名 API」先例：从申请页 URL hash 参数解析业务键，在 `page.evaluate` 内 `fetch` POST 提交（带 token header 与 X-Requested-With）；表单结构页照常截图，结果页走 UI 导航补截。
- **SPA 全页 goto 会打断进行中的 evaluate**（订单链实例）/ hash 路由本不刷新页面，但 `goto('#/xxx')` 触发 SPA 全载重初始化，撞上正在跑的 evaluate 报 Execution context destroyed / 登录态内切页优先真实点击 tab/入口按钮；goto 后的目标元素等待用 `waitForFunction`（导航容忍）而非轮询 evaluate。

## 造数与形态

- **演示数据设计多形态**（合同三态实例）/ 单一正例数据的列表/看板截图内容单薄，教学价值低 / 造数时有意覆盖边界态（如合同：生效远期 + 临期 30 天内 + 宽限期），让列表标签、倒计时、看板分布都有真实内容可截；演示编号用可识别规则（manual-no-N）便于清理与追溯。
- **本地验证 H5/App 页面打的是生产 API**（antifake 验真实例）/ 构建产物混编生产地址 / 只替换**本地部署副本** js 里的 API 地址（sed），发布产物与源码零触碰；收尾如需恢复，重拷原始产物。
- **附件类字段造最小样张**（认证/合同实例）/ 真实证书文件不好造，空跑又过不了必填校验 / 用 ffmpeg `color` 源造纯色 jpg，或复用既有截图副本改名（注意后端按扩展名/MIME 校验时造真格式）。
- **电商下单链的库存走 Redis List，本地必灌**（Wanlshop 2026-12-27 实例）/ 下单结算库存校验是 `llen goods_{goodsId}_{skuId}` / 扣减 `rpop`，本地库商品数据齐全而 Redis 从未灌 List → 结算接口 500「系统繁忙」/ 按在售 SKU 从 DB stock 批量 RPUSH 灌足库存，随后清 runtime 缓存；结算类报错先 curl 接口看 500 栈，再动 UI。
- **MySQL enum 列与数字比较按 1-based 索引解释**（默认地址实例）/ `SET enum_col=1` 实际写入第 1 个枚举值、`WHERE enum_col=1` 匹配索引=1（值 '0'）的行——「UPDATE 没生效」「查询结果反直觉」的经典静默坑 / enum 列一律带引号字面量（``SET `default`='1'``）；保留字列名（default 等）另需反引号。
- **本地库缺表先查源仓 init/建库脚本**（giftcard_order 实例）/ 本地建库漏跑部分 DDL，业务链路整段不可用且症状只是「接口 500 或页面永远加载中」，易误判为代码 BUG / 从源仓 `docker/mysql/init`（或 schema-diff 门禁脚本）找 DDL 补建本地表，并把缺表差异回灌门禁清单。
- **卡包/权益类「可用」判定常是多条件与**（礼品卡 available 实例）/ 主列表接口有数据而计数/筛选显示 0，判定藏在「未回收 AND 未过期 AND 已兑换量<可兑换库存」之类的多条件里，缺一即静默排除 / 从接口源码读出完整判定链，按条件逐个补演示数据（本例是礼品卡没配可兑换商品行导致 skuTotal=0）。

## BUG 立票

- **先定性再立票**（laydate 日期实例 vs 真缺陷）/ 走查中「程序操作不生效」常是自动化与组件交互的兼容问题，不是系统缺陷 / 判据：人工按正常路径操作是否同样异常——人工正常=自动化兼容问题（改脚本姿势，不立票）；人工也异常=真缺陷，立票（复现路径+期望行为+截图）。
- **立票素材随走查即时留**（合同走查实例）/ 事后补票找不到截图与现场 / 发现异常当下截现场图（哪怕定不了性），票里附「现象截图 + 操作步骤 + 期望 vs 实际」；手册节文字涉及处标注票号。
- **「前端静默」下的接口 500 会伪装成缺数据**（结算页合计 0.00 实例）/ 前端 success 回调吞掉 500 与业务错误，页面呈现「数据空 / 请先配置」，走查者易误判为配置问题白折腾 / UI 疑似缺数据时先抓真实响应（`waitForRequest/Response` 看状态码与 body），500 环境根因（Redis 断连/缺表）与业务 error 分开定性——环境根因不立票，代码缺陷（如参数类型 TypeError 无防御）立票。
- **敏感字段泄露在登录响应里顺带立票**（pay_password hash 实例）/ 走查打通链路时会 curl 登录接口，响应可能夹带敏感哈希/PII——业务无关但安全相关 / 立票附「响应字段清单 + 算法源码行 + 生产同构核验（SSH 只读 grep）」，归入热修清单候选；实名证件号若已是脱敏形态则不算。
