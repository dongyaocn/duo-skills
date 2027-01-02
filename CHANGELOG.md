## 1.18.46（2027-01-02）

- duo-review 1.5.26：lessons 记两条（cycle-auto-launch 工单05 r2 合入实例）——「沙箱 GIT_DIR 临时副本提交后原 worktree 的 index 停在旧中间态，git status 显示假 MM」（判真实差异用 git diff HEAD；提交前显式 add 全部涉改文件刷新 index）；「浮层面板 teleport 到 body 后 row.locator 作用域错」（r1 关闭态恒假的姊妹坑——r2 修掉挂载时机后又接力出作用域错；断言与点击统一 page.locator 顶层级；失败快照里元素在 DOM 但超时=作用域错，不在 DOM=挂载时机错）。

## 1.18.45（2027-01-02）

- duo-dispatch 1.6.5：lessons 记三条（exam invite-assessment-code 工单01 三轮验收实例）——「docker exec 容器内 mysql 客户端严禁带宿主机映射端口」（宿主映射 3360 ≠ 容器内 3306，容器语境走默认 socket）；「bash 数组拼 SQL IN 必须先 IFS=, CSV 化」（`${arr[*]}` 空格展开 → ERROR 1064）；「反馈/简报里的连接参数必须注明执行语境」（r1 反馈宿主机视角未注明，实施方带进容器语境致 r2 打回，Rejects 烧在验收方措辞上）。

## 1.18.44（2027-01-02）

- duo-dispatch：lessons 记两条（hsd mbo-filing-givescore-gate 工单01 验收实例）——「静态闸门规则与『零改动』红线条款自相矛盾，实施方被迫改名过闸」（`=N` 计次把变量引用数进去，基线 6 次对规则 2 次；写规则前先 grep -c 数基线、只锁 key 语义点）；「web-gate.mjs 硬性要求 package.json，后端仓闸门用法错误退出」（后端仓走手工等价：规则 grep -c + diff --check + 调试残留扫描）。

## 1.18.43（2027-01-02）

- duo-review 1.5.25：lessons 记两条（cycle-auto-launch 工单04 round 2 验收实例）——「『后端会兜住 X』类推理必须单独核写路径，读路径判空不是写路径防线」（三方静态推理全错、实跑即炸 create 500）；「DOM 定位符源码有属性≠运行时存在」（reka-ui data-slot 未落渲染 DOM，验收代修连栽两次，代修三要件补第④条运行时验证）。
## 1.18.42（2026-12-31）

- duo-quota 1.4.0 → 1.4.1：修复退出兜底的失败退出码语义、补齐 24h 口径文档与 `usage` 离线测试。
  - `finish()` 删除退出兜底 `unref()`：stdout 回调失联且无其它活跃句柄时，事件循环不能再自然排空成 exit 0；正常路径仍由回调先清 timer 再立即退出。
  - stdout 回调被吞的兜底用例改跑失败命令，并断言非 0 退出码，使“兜底失败”不再被成功命令的期望值掩盖。
  - `USAGE.txt` 写清 24h 用量按账号聚合、分模型窗口取逐小时求和，以及团队全零不展示分模型括号。
  - 新增 `usage` 子命令离线夹具用例：固定 transcript 断言汇总输出、零远端请求、退出码 0 且退出时间有界。

## 1.18.41（2026-12-30）

- duo-quota 1.3.0 → 1.4.0：24h 用量分模型改窗口口径、子命令确定性退出、状态栏不依赖执行位。
  - `status` / `status --json` 合计仍取窗口合计；分模型改从 `modelDataList[].tokensUsage` 逐小时求和，不再混入未确认周期数，团队全零时不展示分模型括号。
  - 网络错误带 `error.cause` 原因码；子命令输出 flush 后显式退出，另有 300ms 不 ref 兜底，并提供残留句柄与退出诊断钩子。
  - 状态栏安装命令、cron 与后台刷新不依赖执行位；入口判定兼容符号链接，启动失败降级渲染，未安装环境可 `--test` 自检。
  - 新增零依赖离线测试以真实子进程隔离 `HOME`，覆盖用量夹具、确定性退出、退出码 1/2、网络原因码、`spawn error` 与符号链接入口。

## 1.18.40（2026-12-30）

- duo-review 1.5.24：lessons 记「表单提交型入口的端到端造数须核注册依赖与状态机前置」（hsd-exam 03 票实例）——visit-password 需已注册用户、start 恢复分支优先于未开始闸门，造数清单要覆盖入口链路全部前置，测「新答被拦」的受邀行须无进行中答卷。

## 1.18.39（2026-12-30）

- duo-dispatch 1.6.4：lessons 记「dispatch-runner 未给主仓 .scratch 授权，跨仓报告 fallback 到 worktree 根」——启动器对报告路径不在实施仓的票应自动补第三条 --add-dir；已发生时验收方合并增量小节回主仓并注记。
- duo-review 1.5.23：lessons 记两条——「生产镜像库测试前先补未部署 feature 的 changelog 差量」（镜像 schema=生产已部署态≠本地代码所需态，导入后 mvn liquibase:update 补差量）；「WSLg 下 playwright 驱动 Electron 真机客户端四件套」（--no-sandbox/--disable-gpu、VITE_DEV_SERVER_URL 切本地后端、XDG_CONFIG_HOME 避单实例锁、VSCODE_DEBUG=1 防插件拉起）。
# 更新日志

skills-cli 更新识别说明：`npx skills update dongyaocn/duo-skills -g` 按全局锁 `~/.agents/.skill-lock.json` 条目的 `source + ref` 拉远端最新提交，比对技能目录内容哈希识别更新（不读 git tag，也不读 `metadata.version`）；套件级 tag（`vX.Y.Z`）与顶节版本一致，供人读版本 / `git describe --tags` / `-b vX.Y.Z` 钉装，`metadata.version` 供 `/duo-sync status` 核对安装副本；识别不到更新见 duo-sync 的排查表。


## 1.18.38（2026-12-30）

- 经验回灌 1 条（exam assessment-scheduled-start 工单 02 round 2 验收实例，references-only，不动 SKILL.md）：duo-review「前端与视觉验证」——SPA 创建成功态是组件内存态（`v-if="createdInvite"`），路由返回即重挂载丢失，「成功页上的按钮」冒烟先 grep v-if 确认存活边界，回归场景一律独立全新流程脚本跑，不在内存态存续假设上叠步骤（实例：goBack 后点「继续创建」30s 超时，FAIL 系脚本路径假设非实施缺陷）。

## 1.18.37（2026-12-30）

- 经验回灌 3 条（exam assessment-scheduled-start 工单 01 验收实例，references-only，不动 SKILL.md）：① duo-review「后端框架与数据库」——本地库无 databasechangelog 时全量 liquibase:update 必卡死，单文件模式是唯一合规通路；② duo-dispatch「简报内容与契约」——「实体链加字段」必须点名 MyBatis 显式列清单（漏列=查询回显恒 null）；③ duo-dispatch「演练脚本与造数」——断言三对齐（验收节逐条映射 / Long→String 序列化 / BusinessLogicException 外层 code=业务码）。

## 1.18.36（2026-12-29）

- duo-review 1.5.21 → **1.5.22**：经验回灌 2 条进「演练脚本与断言」节（hr-ai-assistant 工单 10 round 2 验收实例——① `bash <(git show 分支:文件)` 进程替换让脚本 BASH_SOURCE 解析到 /dev/fd，仓内相对路径脚本验证必须落盘真实仓布局，险些把跑法假象误判为交付缺陷；② 编排方代跑退出码接管道取到 tail 的 0，同会话刚引用过规则仍重犯）。
- duo-dispatch 1.6.2 → **1.6.3**：经验回灌 1 条进「简报内容与契约」节（同票 round 1 实例——「交付前逐条自审」对象须含范围交付物清单，实施方只审技术硬要求漏交 2 条交付物且未申报偏离，Rejects 白耗一轮；模板固定加「范围清单逐条在 diff 找落点，交付不了当轮申报」）。

## 1.18.35（2026-12-28）

- duo-review 1.5.20 → **1.5.21**：经验回灌 2 条（ExamSystem 招聘线工单 03 第 2 轮验收实例——本轮裁决 ACCEPT，快进合入 `feature/recruitment` @ `8d37166c`）。
  - **「审查与判读」**：**走查代理报的「第三方内部报错」不能直接算实施方缺陷，先按工单验收标准写明的口径独立复测**——本例走查报「展开下拉 / 表格重排时 1～8 条 ResizeObserver loop completed with undelivered notifications」，页面代码 `ResizeObserver|requestAnimationFrame|tableReady` grep 0 命中；但工单验收标准写的是「四种进入方式各 3 次、window error 计数全 0」，口径是**进入方式**不是任意交互瞬间。编排方用同一份 02b `probe-ro.js` 复跑四路各 3 次共 15 次 → RO 报错 0 / 控制台 0 错 0 警告，另加 5 个下拉逐个展开、页签切换、7 次视口变化仍为 0，**走查那条复现不出来** → 判环境噪声（窗口被遮挡 / 失焦触发重排），记【不修留档】+ 建议另开票，不计实施方缺陷。不可复现 ≠ 缺陷，也不等于免责。
  - **「前端与视觉验证」**：**浏览器断言脚本在视口覆盖后必须留稳定窗口，否则出假 FAIL**——同一份列宽断言脚本、同一份代码先 PASS 后 FAIL（表头 `scrollWidth 1080 > clientWidth 1062`、行内 4 个按钮整体右移 18px、末按钮「结束招聘」right=1320 越过表格可见右边界 1318，一度准备据此打回）；根因是脚本先 `Page.navigate` 再 `Emulation.setDeviceMetricsOverride`、**只等 800ms** 就取数，落在「Windows 纵向滚动条出现 / 消失（18px）带动表格重排列宽」的重排完成前，量到「重排前宽 1080 + 重排后容器宽 1062」的混合态。稳定窗口改 **3000ms** 后连续 3 轮 × 3 次取样 `scrollWidth === clientWidth`、按钮坐标完全一致、`verdict: PASS`。**验收方自己的探针也会出假阳性**：断言失败先做「同脚本连续 3 次 + 前后两拍读数是否自洽」的复现实验再判实施方；假失败样本要留档并在报告写明根因。

## 1.18.34（2026-12-28）

- duo-dispatch 1.6.1 → **1.6.2**、duo-review 1.5.19 → **1.5.20**：经验回灌 5 条（ExamSystem 招聘线工单 03 首张 mcode 票的验收打回实例）。
  - **duo-dispatch**（`references/lessons.md` 的「实施方通道：mcode 与 codex」节）：① **mcode 的日志在收尾前一直是空的，进度只能看 git**——`--output-format json` 只在进程退出时落一行 `exec.result`，整跑 35 分钟日志 0 字节，别把「日志没长」当卡死，进度看 worktree 改动 / 提交数 / 新增 `.duo-*` 产物；② **打回重派：派工脚本前置校验要求工单是 `claimed`**，reject 路径必须「写回反馈置 ready-for-agent → 重新置 claimed → 派工 → 提交 claimed 登记」，否则重派会以「FAIL 工单状态不是 claimed」退出码 2 挂掉。
  - **duo-review**（`references/lessons.md` 的「前端与视觉验证」节）：① **布局类硬要求（1366 宽不出横向滚动条）静态闸门一条都查不出来**——本例 252 条规则全过、双轴阻塞 0、运行时自检 33 条全一致，照样横向溢出 94px、「暂停招聘」被裁；这类要求必须配「解析列宽算合计 vs 容器预算」的脚本 + 一条浏览器断言；② **列宽 / 尺寸类要求要写死可测的量**（容器可用宽、元素所需宽、合计上限），写「照设计稿比例」判不了通过，且设计稿本身可能偏小；③ **实施方把「未验证项需要真浏览器」如实写进已知遗留是正确披露**，既不据此免责、也不当通过依据——验收方直接排进自己的取证清单。

## 1.18.33（2026-12-28）

- duo-dispatch 1.6.0 → 1.6.1：§2 第 8 条「实施一律交 codex」改为「实施一律交实施方（`codex` 或 `mcode`，见「实施方通道」节）」——1.18.32 新增 mcode 通道后这处旧口径会误导编排方以为实施只有一条路。

## 1.18.32（2026-12-28）

- duo-dispatch 1.5.17 → **1.6.0**：**新增 mcode 实施通道**——派工不再只有 codex 一个实施方，新增 `<实施方>` 参数（`codex` 默认 / `mcode`），同一套流程、同一套三源核对，只有第 6 步的启动命令不同。SKILL.md 新增「实施方通道」节（选通道的 5 条判据 + 两通道能力差异对照表：沙箱 / 共享 `.git` 写权限 / 权限模式 / last-message 写入语义 / stdin / 退出码 / 机器可读结果 / 续跑入口）与 mcode 启动模板的 4 处硬差异（**不加 `--add-dir`**、`--permission full` 而非 smart、`--prompt-mode coding`、不必 `< /dev/null`）；§7 补「mcode 补充读数」（`<日志>.result.json` 的 `status`/`usage`/`sessionId`，**与退出码、last-message 自述同级，不能单独作为完成依据**），「故障与边界」补 4 条 mcode 专属分诊（退出码 2/3/4/6/7/130、权限失败、登录态失效、`--session` 续跑），经验索引表加「实施方通道：mcode 与 codex」一行。附模型档位表（`minimax/MiniMax-M4` 为编码派工首选、`M3.1-Flash` 省额度）与人工接手时的权限模式速查（TUI `Alt+M` 切 Ask/Auto/Full、`/add-dir <path>` 对应 codex 的 `--add-dir`）。
- 新增 `duo-dispatch/scripts/dispatch-runner.sh`：**通道无关的「启动实施方」入口**，把第 6 步从各工作线的派工脚本里收敛出来。`--impl codex|mcode` 切换通道；codex 通道用 `git rev-parse --git-common-dir` 与 `--git-dir` 向 git 问真实路径自行补 `--add-dir`（子模块仓 gitdir 在 `主仓/.git/modules/<子模块>/worktrees/<名>`、非子模块仓在 `主仓/.git/worktrees/<名>`），不再由调用方手拼路径，避免「bwrap 对不存在的 bind 源整体降级」；mcode 通道不加 `--add-dir`；两通道都自行管裸重定向（不接管道）与退出码透传，额外写 `<日志>.result.json`（mcode 为 `exec.result` 结构化结果、codex 为 `{impl, exit_code}` 摘要）。
- duo-dispatch lessons 新增小节「实施方通道：mcode 与 codex」共 9 条：mcode 不需要 `--add-dir`（2026-12-28 隔离仓库实测：worktree 内 `git commit` 成功落到共享 `.git/worktrees/<名>`，分支指针随之前移）、headless 必须 `--permission full`（`ask` 被拒、`smart` 遇需人工确认会直接失败而非等待）、mcode 不读 stdin、mcode 的 `-o` 成功后才原子写（比 codex 的已知写失败故障稳）、结构化结果补一条交叉读数、换通道＝换实施方会话但共享 worktree、**mcode 通道与 GLM 额度解耦**（codex 的 GLM 钥匙按【钥匙】计 5 小时 / 每周窗口，触顶即 429；mcode 走 MiniMax 托管账号）、模型与档位按票选、mcode 的 TUI 权限切换与派工无关但人工接手时要用。
- 起因：用户 2026-12-28 问「能把 mcode 也作为派发任务的一个渠道吗」——当时 GLM 5 小时窗口把两个 Claude 会话与多路 codex 一起打断（团队两把要到次日 08:41 才重置），需要一条与 GLM 额度无关的实施通道。落地前先在隔离仓库做冒烟（`< /dev/null`、worktree 提交落共享 `.git`、退出码与 `-o` 均正常，探针已清理），再改技能。工单 `03`（职位管理列表，ready-for-agent）作为首个真派工试点。

## 1.18.31（2026-12-28）

- duo-brief 1.1.0 → 1.1.1：新增「能不能换会话（每次汇报必答）」一节——每次汇报四张卡片之后单独一行、用肯定句回答现在能不能 clear 重启会话（`现在可以 clear` / `先别 clear：等 <哪件事> 结束（约 N 分钟），它一回报我就说可以`），不写「建议视情况」「随时可以」这类让用户自己猜的措辞；判定只看「现在重启会话会打断什么」：本会话派出的子代理、`run_in_background` 托管任务、Monitor 布防、进行中的浏览器取证有任何一项在跑 → 先别 clear；只有 `setsid nohup` 起的 codex / 排队 / 监视脚本与已落盘的文档证据 → 可以 clear，前提是交接文档与记忆已更新到当前状态并写清新会话从哪接；用户要马上 clear 时照实说会损失什么，由用户决定。输出前自检 +1、完整示例补结尾行、description 同步。用户 2026-12-28 定规（ExamSystem），起因：用户问「我现在可以clear不」——以往汇报从不回答这一点；用户原话「以后汇报的时候明确告诉我现在是否可以clear重启session」「写入到duo套件中」。
- duo-summary 1.3.3 → 1.3.4：输出结构 ②「接下来自动做什么」下加一条——「下一步」的最后，按 duo-brief「能不能换会话」的判定给一行明确结论（`现在可以 clear` / `先别 clear：等 …`）。
- duo-review 1.5.18 → 1.5.19、duo-dispatch 1.5.16 → 1.5.17：「收口联动」节各加「能不能换会话（必答）」一条——收口时给用户的摘要最后，按 duo-brief「能不能换会话」给一行明确结论。
- duo-handoff 1.2.1 → 1.2.2：交接文档开头「一句话」里写明交接后能不能立即重启会话——哪些在飞任务会被重启打断（要先收掉或等它结束）、哪些不受影响；票间更新的「在飞任务」一项补「重启会不会打断它」；交接确认收尾同步报一句。
- 经验回灌（ExamSystem eval-batch-lifecycle 12-26～12-28 验收 / 派工 / 取证现场；候选 25 条，去重合并后落 20 条新条目 + 并入既有 1 条）：duo-review lessons +11——「审查与判读」6 条（编排方反馈清单不完整导致的阻塞定责编排方、收敛规则写死「阻塞」判据、改判如实写会话读数、改写报告后核自引用、输入为实施方落盘文件的块做等价复跑、拼主张清单的函数拿真实审查卡做单测），「Git、worktree 与合入」2 条（派生脚本自检覆盖合并后才走得到的路径、登记脚本通配排除自身 `.out`），「环境与工具」3 条（多会话 `/tmp` 残留只记录不判 FAIL、闸门规则清单传绝对路径、经验库先列标题再读命中条）；duo-dispatch lessons +6 并并入 1 条——「简报内容与契约」3 条（import 闸门按全部 import 含静态导入写、失败输出限量、lint 闸门拿基线读数对照），「实施方与 Codex 沙箱」2 条（续跑简报带全完成报告硬规则、监视脚本识别串对齐启动器 `-o` 路径），「并行与流水线」1 条（个人钥匙 1 codex + 1 子代理、并行子代理烧 5 小时窗口），「codex 启动即 429」条追加 `duo-quota status --probe` 分诊额度触顶 / 并发限流；duo-test 1.4.0 → 1.4.1：lessons +3——「报告输出块复跑」1 条（别票测试照该票简报的 `-Dtest`），「在线取证」2 条（zsh 的 `[` 不支持 `>` 比较使 until 永不退出、H5 取证走 `publish --platform h5` + `http.server`），并给 5 条漏掉 `- ` 前缀的旧条目补上前缀；duo-review / duo-dispatch lessons 头部「读取方式」加「先列条目标题再读命中条」。候选 A13「把 import 闸门脚本收进套件」与 A6「duo-review 裁决节与 lessons 对齐成文」两项属能力 / 流程正文改动，本次未做。

## 1.18.30（2026-12-27）

- duo-manual 1.1.0 → 1.2.0：lessons 新增「手机端（uni-app H5 / SPA）走查」一节（4 条：dispatchEvent 不触发 @tap 须真实点击、swiper 多 tab 隐藏副本须可见性过滤、原生 picker 弹层不稳改页面内 fetch POST 同名 API、SPA 全载打断 evaluate 用 waitForFunction）；「会话与凭据」追加支付/二级密码不猜第二口令按算法本地重置；「造数与形态」追加 4 条（Redis List 库存模型本地必灌、MySQL enum 与数字比较按 1-based 索引解释、本地库缺表查源仓 init 脚本、卡包权益类多条件与的可用判定）；「BUG 立票」追加 2 条（前端静默下接口 500 伪装成缺数据的定性方法、敏感字段泄露顺带立票并核生产同构）。源自 app.snsxny.com 篇章三手机端四模块实战（2026-12-27，首页导航/商品下单/订单售后/礼品卡全链闭环验证）；SKILL.md 经验索引表同步加行。

## 1.18.29（2026-12-26）

- **duo-manual 1.1.0 新增 skill**：系统使用手册工程——三篇章（管理后台/商家后台/用户端）× PC/手机端，真实操作截图 + 面向首次用户，分批产出到全功能覆盖。固化六条用户定规（BUG 立票/有头浏览器/菜单驱动带壳/面向首次用户/表单填完整选项解释/超视口滚动分段截）+ 照抄即用模板五件（cookie-login.sh AJAX 登录取 cookie、jar-to-json.mjs 注入、walk-shot.js 八种走查模式含 iframe 三层定位与日期组件 JS 设值、pdf-one.mjs+build-pdf.sh PDF 管道、manual.css 深浅色样式）+ lessons.md 四节经验（iframe 与组件/会话与凭据/造数与形态/BUG 立票）。源自 app.snsxny.com 全站手册工程实战（2026-12-25~26，防伪认证/合同管理两批产出验证）。

## 1.18.28（2026-12-25）

- duo-test 1.3.0 → 1.4.0：新增「页面验收用 Windows 侧的 Chrome」（用户 2026-12-25 定规：WSL 里起的浏览器窗口用户看不到，页面验收一律改用 Windows 侧的 Chrome）。新增 `scripts/win-chrome.ps1`（Windows 侧启动器：独立配置目录 + 调试端口，幂等，可提前台 / 结束）、`scripts/win-chrome.sh`（WSL 侧入口 `ensure / front / drive / stop`）、`scripts/win-chrome-cdp.mjs`（零依赖调试协议驱动：`evaluate / realClick / clickText / shot`，页面不可见时以退出码 3 交回）、`references/windows-chrome.md`（做法、坑、并行约定、与 chrome-devtools MCP 的关系）；SKILL.md 加对应一节，分工表 / 流程 / 铁律 / 经验索引同步；在线取证任务书模板补「浏览器」与「可见性」两条；lessons「浏览器走查」回灌 5 条（窗口被盖住时真实点击到不了页面、`Page.bringToFront` 提不动被盖住的窗口、9222 被旧端口转发规则占用、Windows 程序吃掉管道输入、登录脚本的函数形态）。三个脚本已在 Windows 宿主机上实测：起 / 复用 / 只读 / 登录 / 读菜单 / 截图 / 提前台 / 结束。README 技能表 duo-test 一行同步。 (feat(duo-manual): 1.1.0 新增手册工程skill——六条定规+五件模板+四节经验,实战验证)

## 1.18.27（2026-12-25）

- duo-review lessons 三条回灌（anti-fake-organic-cert 工单09 双轴/冒烟实测）：①界面票首屏数据源断链——页面路由与接口 URL 共用一个变量（reservedListUrl=index.html），接口演练 47/0 全绿拦不住 UI 恒空态，演练直打接口 ≠ UI 数据链路通，简报固定加「首屏请求 URL ↔ 契约接口 URL」对照行硬要求；②Vue toast 写入三件套缺一即静默——`Common.toast(vm)` 写 vm.toast/toastType 前提是 data 预声明 + 模板容器 + CSS 成链，写入点存在 ≠ 可渲染，审查四点成链 grep；③「不含」断言禁用正向 assert_contains——实现正确时必失败、泄漏时反而通过，负向写反向 helper（逗号定界防子串误判），连带信封键表勿混行级键、算式锚与 fixture 注释同源。duo-review 1.5.17 → 1.5.18。

## 1.18.26（2026-12-25）

- 补登记：anti-fake-organic-cert 工单10/11 八条 lessons 已随 1.18.25 提交（bc3bd97）入库，但该提交的 CHANGELOG 节与提交说明只覆盖同卷入的 hr-ai-assistant 工单07/08 两条，此处补账（lessons-only，lessons 正文已在 references，不动 SKILL.md 版本）。八条明细——duo-dispatch/references/lessons.md 三条：①TP5.0 后端票的简报环境教训必须含「一维关联数组 where」形态铁律（工单10 冒烟 r2 实测）；②给 writeMap/路由映射表形态前先核基类的 action 规范化（strtolower，同票双轴 NB-1 实例）；③时间窗口类冻结口径必须单一定义，跨接口同源断言按同一口径导出（工单11 双轴 NB-1 实例）。duo-review/references/lessons.md 五条：④演练脚本断言层三坑一次性体检（`VAR=$(全局函数)` 子 shell 赋值消亡等，工单10 冒烟 r1/r4 实例）；⑤演练打本地域名时 worktree 新 action 404，且 TP5.0「先实例化控制器后校验 action」会让门禁 deny 掩盖 404（工单10 冒烟 r2 实例）；⑥本地演练栈容器 WSL/docker 重启后 Exited(255) 不自启；⑦codex exec「patch 文本不落盘」的零交付形态与续跑纠正（工单11 r1 实例）；⑧演练锚定断言的 JOIN 左表变量必须在码造数段实际造行，同一锚定变量的多个期望必须同一算式导出（工单11 冒烟 r3→r4 实例）。

## 1.18.25（2026-12-24）

- duo-dispatch lessons 一条回灌（hr-ai-assistant 工单08 r1 实测）：票面固定用例引用的种子数据派工前必须回源核对存在性——「市场部张伟」引用的部门在种子六部门中不存在，断言任何实现都不可能命中，缺口拖到验收冒烟才暴露，只能编排方补迁移适配（涟漪 6 用例返工）。duo-dispatch 1.5.15 → 1.5.16。
- duo-review lessons 一条回灌（同票合并后事故）：镜像内路径深度与宿主布局不同，import 期 `Path.parents[N]` 会 IndexError——宿主布局 pytest/TestClient 全绿踩不到容器启动路径；「找仓根」路径一律逐级向上搜索 + is_file 守卫；报告申报「可启动」类结论验收侧要求容器实跑 startup 证据。duo-review 1.5.16 → 1.5.17。

## 1.18.24（2026-12-24）

- duo-brief 1.0.0 → 1.1.0：进度简报改为「先大白话、后卡片」——输出结构最前面加必写的一节「这段在干的活是什么」（3～6 句大白话：给谁解决什么问题、做完以后能看到什么 / 能做什么），四张卡片不变；每条的句式由「工单 NN 功能名（…）」改为「功能名（…；工单 NN）」，功能名做主语、工单号退到括号里当索引；流程黑话（claimed、三源核对、基线、闸门等）能不写就不写，必须写时后面跟一句人话解释；输出前自检加两条（开场单独可读、遮住工单号仍看得懂）；示例同步改写。用户 2026-12-24 定规（ExamSystem），起因：收尾汇报以「工单 03 已派工」开头、通篇内部术语；用户原话「别整什么工单1工单2这种，给人看着很迷糊」「第一步先描述下正在干活的内容是个啥，大白话那种」。
- README 技能表里 duo-brief 一行同步。

## 1.18.23（2026-12-23）

- duo-test 1.3.0：新增「核心思想」节（用户定规最高优先级）——①全量点击走查：页面上每个可交互元素逐一点击，禁止按「同类已验」跳过（19 票实拍漏点进度卡维度切换，其回显错位缺陷由双轴代码审查兜住而非实拍）；②反馈数据三面核：每次点击同时核「请求参数→返回数据→页面渲染」，只验一面算漏（王玉案例：请求与数据都对、橙柱残留全公司工资，用户肉眼发现）；③空集与边界角色必测：数据齐全的测试账号掩盖残留类缺陷，无考核关系/无工资记录账号单独实拍空态。
- duo-review 1.5.16：④视觉验证节头加「全量交互走查铁律」引用块（同上三条，验收执行侧硬约束）。

## 1.18.22（2026-12-23）

- duo-dispatch 1.5.15：lessons「实施方与 Codex 沙箱」子模块 add-dir 条目合并二次遭遇增量（hsd 工单14 r2 实证）：同一错误路径两种表现形态都有记录（沙箱降级全只读进程存活 / bwrap 启动即败零实施），勿把进程存活当正常；修正路径重派即成功，环境故障不计 Rejects 不改工单 Status。

## 1.18.21（2026-12-22）

- duo-dispatch 1.5.14：lessons 两条新增——①「实施方与 Codex 沙箱」：子模块仓 worktree 的 --add-dir 元数据路径别照模板给（gitdir 实际在 主仓/.git/modules/<子模块名>/worktrees/，给不存在的 主仓/.git/worktrees/<名> 会 bwrap bind mount 失败、沙箱降级 .git 全只读；启动前 cat worktree/.git 取真实 gitdir，启动核验加 Failed to write/Can't bind mount 计数=0）；②「简报内容与契约」：角色/scope 翻转类改造简报必须列全受 scope 值影响的下游分支清单（工单06 r1 实例：集团 HR 翻 general 后五块「general=全库无过滤」既有模式致跨集团数据暴露，"其余块不受影响"全称断言须有逐分支核实记录）

## 1.18.20（2026-12-22）

- duo-dispatch 1.5.13：lessons「简报内容与契约」新增——简报闸门/自检命令块必须派工前干跑验证，非 Node 仓（老系统 HTML）预置 NODE_OPTIONS preload shim 形态过 web-gate package.json 前置检查（工单05 r1 实例：裸命令 exit 2，实施方自寻 shim、验收方亲核+独立复跑才采信）
- duo-review 1.5.15：lessons「前端与视觉验证」新增——本地测试域名 docker 挂载主检出时，worktree 交付的 UI 票在线取证只能合并后进行；验收时序=静态双轴全过→ff 合入→本地域名实拍→全过置 done（工单05 实例：v3 挂载主检出，先拍后合不可行）

## 1.18.18（2026-12-20）

- duo-review 1.5.14：lessons「审查与判读」新增——验收反馈清单「其余 N 个已一致」类排除性断言必须逐项实证后才能写（工单05 审查卡漏列 sheet4 致重派后仍漏、多耗一轮）；发现漏报时代修补漏+归档定责验收侧，不计 Rejects
- duo-dispatch 1.5.12：lessons「简报内容与契约」新增两条——①简报转写 spec 口径与字面（sheet 名/在职口径类）必须回源逐字对照，业务域字段先 DESC 实证（工单02/05 三处简报缺陷均验收期才发现）；②PHP 继承链新增同名常量必须核父类可见性（子类 private 弱化父类 public 即类加载 Fatal，php -l 不报，真服务冒烟才暴露）
## 1.18.19（2026-12-21）

- （节号让位：1.18.18 已被同日另一会话的年度绩效回灌占用，本节由 1.18.18 升号重发）
- duo-review lessons 一条回灌（hr-ai-assistant 工单04 实测）：纯算法票的实施方测试全绿≠边界正确——真实语料恰好全落在安全区间时 pytest 假绿，chunker 对 451~500 字原子段落必产超限块；验收先自造对抗输入集（边界值/超长单元素/混合长度）跑红例再裁决，修复轮做同例红→绿闭环并固化回归用例。duo-review 1.5.13 → 1.5.14。

## 1.18.17（2026-12-19）

- duo-review lessons 两条回灌（hr-ai-assistant 工单06 验收实测）：①冒烟 override 的环境修补必须在合入前回写主 compose——override 里多出的每一项（extra_hosts/环境变量/端口）逐项判断主 compose 是否也需要，合入 auth 后恢复主栈才暴露 host.docker.internal 不解析、登录必挂；主栈恢复后按合入后代码做一次真链路冒烟把关。②冒烟/在线取证截图当场落 `.scratch/<feature>/tmp/<NN>-verify/` 票据过程资产区，不落会话临时目录——12-17 冒烟截图存 `duo-assets/screens/` 跨会话即失，④ 只能整套重取证。duo-review 1.5.12 → 1.5.13。

## 1.18.16（2026-12-19）

- duo-dispatch lessons 四条回灌（anti-fake-organic-cert 工单04/05 实测）：①盲写脚本登录取 token 前必须实证响应形状（FastAdmin 实际是 `data.userinfo.token`，pyget 缺失键返回 `"ERR"` 串穿透守卫）；②脚本 pre-run 清理不得复用带 EXIT-trap 副作用的 cleanup（`rm -rf $TMPDIR` 开跑即删临时目录）；③简报容错条款的取证映射逐子句列负例，驱动字段非法单列（05 round 1 实证缺口）；④报告改动清单「只改 X 与 Y」是概括措辞不是清单，三源核对以 `git diff --name-only` 为准（05 r2 报告首句 2 文件 vs diff 3 文件）。duo-dispatch 1.5.10 → 1.5.11。
- duo-review lessons 三条回灌（同域工单实例）：①FastAdmin api 模块 token 三通道（header/param/cookie 均可鉴权，token 取自真实登录响应；api User 控制器无 index action 不是有效探针）；②容错类验收的负例集必须覆盖「驱动字段本身非法」不只是字段缺失（05 round 1 编排方自认取证指令缺口）；③feature 级 tmp 资产在 `.scratch/<feature>/tmp/` 不是主仓根 `tmp/`——找票据资产先查 feature tmp 再下「已丢」结论（05 r2 验收差点误判闸门清单已丢）。duo-review 1.5.11 → 1.5.12。

## 1.18.15（2026-12-16）

- duo-dispatch lessons 九条回灌（anti-fake-organic-cert 工单03/06/07 三票实测）：①PHP use 导入与类声明同名 fatal——新建控制器 use 本票模型类一律 `as` 别名；②index 模块新控制器 `merchantRoutePerm` 映射是必挂载点；③挂载/还原清单按 git diff 全量机械生成（补 03 r3 编排方冒烟只挂修复文件致 403 假失败的反例）；④FastAdmin 筛选表单 selectpage 需显式初始化；⑤admin 菜单有 Redis 缓存键 `snsxny_cache___menu__`，菜单 SQL 后须 DEL；⑥新控制器权限「双挂载」同票完成（merchantRoutePerm + PERMS_ALL 白名单）；⑦TP5 think-template `{$var|func}` 无 isset 保护，注入变量必须逐个 assign；⑧控制器驼峰三口径一致（类名↔URL 下划线↔视图目录↔js 端点串）；⑨业务异常类零覆写 `think\Exception` final 方法（data 走构造直写 protected 属性）。duo-dispatch 1.5.9 → 1.5.10。
- duo-review lessons 两条回灌（工单01/03 实例）：php-app 容器 CLI 探针三连坑（namespace 块式声明块外禁有代码、stub `Env::get` 须 parse_ini_file 读 .env、PDO `host=localhost` 走 unix socket 须显式容器名）；「在线取证放 round 2」让静态全绿掩护三个首跑即爆缺陷——真服务冒烟不隔轮（r1 交付即跑 php -l + 登录直达页 + 主链路 AJAX）。duo-review 1.5.10 → 1.5.11。
- CHANGELOG 节序修正：1.18.13 节移至 1.18.14 之后（新节在上口径）。

## 1.18.14（2026-12-15）

- duo-dispatch lessons 两条回灌（merchant-contract 工单12 验收实测）：演练脚本自调用清理段 `"$0"` 直调在无执行位 checkout（git 100644）下 permission denied 被吞 → 清理断言恒假 FAIL，对策 `bash "$0"` 不依赖执行位；闸门/冒烟 grep ERE pattern 的 `\$var` 被当行尾锚恒 0 命中，对策 `.` 通配或 `grep -F`。duo-dispatch 1.5.8 → 1.5.9。

## 1.18.13（2026-12-14）

- duo-review lessons「前端与视觉验证」新增 2 条（merchant-contract 工单11 三轮浏览器回归实证，2026-12-14）——①iframe 销毁后 `window.top` 活引用变 null（Chromium detach 行为），落点类顶层操作必须回调首行捕获引用：closetaps 先关自身 → iframe detach → 后续 `top.window.$()` 静默中断（异常被吞、pageerror=0），修 url 口径与顺序都白修，关自身按 contentWindow 身份定位、激活用菜单锚直接 click（Backend.api.addtabs 主路径对带 .active 的菜单 li 触发 dblclick 是 no-op）；②FastAdmin addtabs 裸拼面（title span 裸拼 + `a[url='{url}']` 属性选择器），首个动态 title/url 调用方必须五实体转义（&<>"'，`.text().html()` 技巧不转义引号）+ URL 补 %27/%22（encodeURIComponent 不编码引号，单引号击穿选择器=死按钮）。
- duo-dispatch lessons「简报内容与契约」新增 1 条：动态数据进框架 API 裸拼面的转义要求必须随条款写进简报——「tab 标题带 {动态字段}」类条款不提转义，实施忠实执行即把商户可控串送进裸拼面，验收判阻塞定责编排方（3 轮浏览器回归代价）；「组合形态推演」要覆盖「动态值 × 框架裸拼面」象限。
- duo-dispatch lessons「环境与部署」新增 1 条：web-gate --base 传短号在 execFileSync 环境下解析失败（同 worktree 手动 git 却成功），一律传完整 SHA（rev-parse HEAD 取全串），短号失败换全串重跑即过。

## 1.18.12（2026-12-13）

- duo-ui 1.1.0：基准线「表单」类新增 2 条（merchant-contract 工单08 用户实测驱动，2026-12-13）——①弹层内首元素与层标题间安全间距 ≥12px 不贴 title（贴住被误读为上方还有未显示内容）；②大表单（分节/字段多）用独立页不用弹层，弹层只装轻量表单（用户拍板「大表单用单独的页面」）；反模式清单新增 2 条（弹层首个表单控件贴标题零间距、大表单塞进弹层）。
- duo-review lessons「前端与视觉验证」新增 1 条：双层弹窗与贴标题是用户一上手就否的形态缺陷，走查直达按钮必点必数层——btn-dialog iframe 装列表页+目标页 act 自动弹层组合成双层嵌套弹窗且内层被压缩，三源审查+离线取证全绿但用户一点就否；「组合后形态」类缺陷审查员静态看不出，靠真人走一步兜底。
- duo-dispatch lessons「简报内容与契约」新增 1 条：写按钮/入口形态协议前先推演「目标页收到参数后做什么」的组合形态——弹层套弹层=两层+小面积，大表单简报一律写独立页形态，拿不准组合形态时写「整页跳转」兜底。

## 1.18.11（2026-12-13）

- duo-review 1.5.10：lessons 3 条（merchant-contract 工单07 验收实例，2026-12-13）——①FastAdmin/Layer 弹层容器别用 .hidden class 隐藏：bootstrap 3 `.hidden{display:none!important}` 压过 layer.js 的 inline show，弹层壳在内容空白（编号已回填进不可见输入框），node --check/静态闸门/双轴全过只有真浏览器 isVisible() 断言暴露，隐藏容器一律 inline `style="display:none"`；②FastAdmin 菜单父不能挂 ismenu=0 的权限根（「B2B2C商城」wanlshop 根 ismenu=0），子菜单成孤儿被树丢弃，「根组存在」≠「可作菜单父」，v_pid 锚同域既有 ismenu=1 顶级菜单 pid（兜底 0），菜单缓存真身在 Redis 键 `snsxny_cache___menu__` 只清 runtime 无效，留档风险条目要复查未覆盖变体；③tests/lib/mysql_tcp.py 对 UPDATE 写语句超时（SELECT 稳定），写语句走 `docker exec mysql-db` 容器内直连（容器 env 引用凭据防回显；变量名 MYSQL_USER 非 MYSQL_USERNAME，用错时空展开会把口令拼进报错）。

## 1.18.10（2026-12-13）

- duo-dispatch 1.5.8：lessons 1 条（merchant-contract 工单09 验收实例，2026-12-13）——方向性 UI 条件简报给期望表达式字面，不给语义描述：简报写「`rows.length < total` 时下一页可用」语义正确，实施方把同条件反向塞进 `:disabled`（服务端分页非末页恒真→按钮永久禁用，31 条场景 UI 翻页全断），双轴审查+在线取证双源实锤后才代修一行收口 / 对策：disabled/enabled、正/反向类 UI 条件简报直接给期望表达式字面（如 `:disabled="page >= pages || listLoading"`）——语义描述（「X 时可用」）会被方向相反地实现，且给字面后闸门规则可锚同一字面做静态断言。

## 1.18.9（2026-12-13）

- duo-review 1.5.9：lessons 1 条（merchant-contract 工单06 验收实例，2026-12-13）——wsl.exe 内联 bash -c 的 `$PWD` 在 cd 后不可信，闸门静默查错目录：`wsl.exe -- bash -c 'cd <worktree> && node web-gate.mjs --worktree "$PWD" ...'` 中 `$PWD` 展开仍为调用方 cwd（/mnt/e 主仓），闸门在主仓跑出「检查 0 个 .vue」FAIL（带 --rules）或 0 规则假 PASS（不带）；对策：多命令序列一律落 .sh 脚本再 `wsl.exe bash <脚本>`，脚本内 cd 后的 `$PWD` 才可信——「检查 0 个 .vue」是查错目录的直接信号，先核 worktree= 回显再看规则结论。
- duo-dispatch 1.5.7：lessons 1 条（同实例）——闸门规则清单定稿前对同文件正则集做子串冲突空跑：同文件「作废」=0 与「已作废」≥1 字面互斥，实施方为两面满足把标签写成 `'已'+'作'+'废'` 拼接串（规则游戏的产物），闸门双 PASS 但业务语义被扭曲，同缺陷在另一会话直书未迁就、表现随机，定责在规则清单而非实施；对策：定稿前空跑检查任一 =0 规则正则是否为另一 ≥N 规则正则的子串（lookbehind/词边界豁免或合并规则），diff 见相邻字符串拼接信号按编排方规则缺陷定责，修复规则后要求还原直书再收口，该轮不计 Rejects。

## 1.18.8（2026-12-13）

- duo-review 1.5.8：lessons 2 条（merchant-contract 工单05 验收实例，2026-12-13）——①TP5.0 `(clone $query)->count()` 丢绑定参数报 PDO 2031：clone 只浅拷贝 Query，Builder 内部 `$query` 引用仍指原对象，绑定值绑到原对象、clone 体 getBind() 空 → SQL 留命名占位符无值可绑（空表 count 不崩、带条件首次执行才崩，隐蔽性强）；对策：count 与列表各自独立建链，验收 grep `clone $query` 逐处过目、容器内手工同款 SQL 直连复现是铁证。②多轮失败报错文案相同 ≠ 同根因：三轮脚本缺陷链 1054「Unknown column 'normal' in 'field list'」文案完全相同（漏列→列值错位→变量拆解错位），MySQL 对 VALUES 元组裸标识符同样报 field list 文案；对策：连续同文案报错先取最小同款 SQL 容器直连手工执行作对照，别顺着文案猜。
- duo-dispatch 1.5.6：lessons 1 条（同实例）——api 模块票简报必须写死 URL 多级形态与响应包装形态：实施方把 URL 写成 `merchant/contract/*`（少 `wanlshop/` 前缀单级解析 404）、`return json()` 裸形态（违反 uniapp 拦截器 `res.code === 1` 契约，成功响应当失败处理），门禁 2 轮全断在脚本侧、业务断言 0 覆盖下两处合规缺口险些合入；对策：简报契约节给同模块在产先例作锚（URL 引 pages/merchant/*.vue 真实调用形态、响应引 Api 基类 `$this->success()` 包装），并要求演练断言按包装形态写——断言形态即第三重契约锚点。

## 1.18.7（2026-12-13）

- duo-review 1.5.7：lessons 1 条（merchant-contract 工单03/10 验收实例，2026-12-12 同日两次撞同坑）——挂载式冒烟（cp worktree 文件进主仓跑演练→trap 还原）的还原函数只 `git checkout --` 已跟踪文件，分支「新增」文件在主仓是未跟踪残留删不掉，恰为 ff 合并要写入的路径时 `would be overwritten by merge` 中止；对策：还原函数对挂载清单里 `--diff-filter=A` 的新增文件逐个 rm + 还原后断言 status 净，合并被挡时 md5 对比残留与分支头一致再移除、不一致即停。

## 1.18.6（2026-12-12）

- duo-review 1.5.6：lessons 4 条（merchant-contract 工单04 验收实例 + 02/04 演练实例）——①校验类改动的演练必须含「按前端源码真实构造的载荷」正例 + 校验字段缺失负例钉子（合成载荷显式带 shop_id 掩盖了硬校验断真实端，30/0 全绿但线上合法结算全拒）；②同前缀演练并行互踩，工单简报写明互斥约束；③演练脚本 MYSQL_TCP_PY 类共享路径变量必须 export，否则子进程清理静默空转；④FastAdmin 插件 Redis 配置副本（addons/*/config.php）独立于应用配置，容器内 host 用服务名，失败谱「负例绿、成功路径全空」先查它。顺带清理 lessons 里残留的 `>>>>>>> Stashed changes` 冲突标记。
- duo-dispatch 1.5.5：lessons 2 条——①并行组票分叉合入形态定例：rebase 后 ff 线性合入（用户 2026-12-12 拍板），共享 tests/lib 两侧验收代修先 diff 同步再 rebase，合并后 Comments 记新旧号映射；②web-gate 对纯 PHP 后端票不适用，手动等价三件套（php -l stdin 逐文件 + 红线计数 grep + 调试残留 grep），代修后复跑取最终值归档。

## 1.18.5（2026-12-12）

- duo-dispatch 1.5.4：lessons 新增——单时间戳表的模型简报必须提示「置空 updateTime」（merchant-contract 工单01 实例：Notice 模型按通用惯例声明 updatetime 字段而表无此列，autoWriteTimestamp 下 create() 写入 Unknown column，首个写入方才炸；简报环境教训节加「`$updateTime=''` 参照 MoneyLog 惯例」，验收侧逐个核对 updateTime 声明与表列一致）。

## 1.18.4（2026-12-11）

- duo-review：lessons 补两条——三环境三库三密码（走查登录先确认环境账号口径，禁止跨环境混查混用凭据）；功能走查账号必须用真实使用角色（高管账号无功能权限码，v-permission 移除按钮会误判）

## 1.18.3（2026-12-09）

- duo-test 1.2.0 → 1.2.1：新增「本地演练账号的口令」一节（用户 2026-12-07 定规，ExamSystem）——本地演练用的账号遇到口令错误，不猜第二个口令，统一重置为项目约定的本地演练口令；只限本地 / 开发库，生产与共享环境一律不适用（口令错误就停下来问用户）。写明判定（只认明确的口令类错误）、重置办法（优先应用自己的重置途径；没有管理员重置接口时，在本地库照抄参照账号的口令密文，前提是同口令同密文）、重置之后重写登录脚本并在摘要卡登记、新建演练账号直接用约定口令、不要做的事。约定值与命令模板记在项目记忆，技能只记跨项目的规则与做法。
- duo-test 经验索引「启动与环境」补一条：登录脚本里的口令与库里的对不上、取证只能停下来等口令（多张票的「平台方视角」因此留档未验）→ 本地演练账号口令错误统一重置，不猜。
- duo-test 1.2.1 → 1.2.2：测试用例文档生成器修「表格飘出 A4」——用例明细表改固定布局、列宽按内容量分配（表头下限 + 平均内容量）、长串可断行；列数 ≥ 8 时整份文档按 A4 横向排版（页边距不变，`--orientation` 可强制）。起因：ExamSystem kb-hot-score-fix 工单 01 的测试用例文档 11 列按自动布局排宽约 1529px，是 A4 纵向版心（554px）的 2.8 倍，打印时表格溢出页面。`references/test-case-doc.md` 排版规范补「纸张方向」一行与版面复核一条。

## 1.18.2（2026-12-09）

- duo-review 1.5.3 → 1.5.4（lessons 回灌 2 条）：审查与判读节——模板新增分支插进既有 v-if/v-else-if 链会让前置分支吞掉后续节点（基线无条件气泡被改成 v-else 后收到的买家消息内容整体不可达，静态审查/编排方亲核/在线 DOM 计数三源互证）；环境与工具节——同钥匙 codex 并发上限实证（4 会话并发即 429，活体探测单发可用具误导性，批量取证 ≤3 并发、重试串行排队，pick --apply 只看配额对并发限流无效）。
- duo-dispatch 1.5.2 → 1.5.3（lessons 回灌 1 条）：简报内容与契约节——web-gate 组件来源轴对 uni-app 等带内置组件栈的仓会误报（scroll-view 经 PascalCase 归一查无注册表，--allow 豁免前先核 diff 确为基线存量）。
- 回灌来源：app.snsxny.com seat-workbench-v2 票09/10 验收实战（2026-12-09）。

## 1.18.1（2026-12-09）

- duo-dispatch：lessons 回灌——弹窗类简报的参考实现模板 footer 全部按钮都要带 data-testid（hsd-xinhuo mbo-relaunch-apply-dialog 工单01 实例：只给主按钮写 testid，Standards 轴按仓库全按钮必填规范报顺带修，验收代修收口；对策：编排方写弹窗参考实现时 footer 每个按钮逐个写 testid 并同步闸门清单）

## 1.18.0（2026-12-06）

- **新增 duo-brief 1.0.0**（套件 19 → 20 件；用户 12-06 定：进度汇报改卡片式）：向用户汇报进度的卡片式简报——四张卡片（完成的 / 进行中的 / 拍板的 / 下一步准备做的），每条带工单号 + 功能名 + 详细功能介绍（做什么 / 给谁用 / 接哪些接口；功能介绍从工单标题与正文现取，不凭记忆写——只报工单号等于没报），控制台 markdown 不落文件；触发：用户问进度、说「继续」「按推荐」后的回报、子代理或后台任务回报后、每个工作段落结束、`/duo-brief [feature]`。附只读取数脚本 `scripts/brief-source.sh`（工单号 | 标题 | Status 行原文，零 token）。与 duo-summary（关键节点后的复盘分析）、duo-status（看板）、duo-report（归档日报）分工明确。
- duo-summary 1.3.2 → 1.3.3：加入口指针——向用户同步进度局面（四张卡片）用 duo-brief，本技能负责复盘分析。
- duo-handoff 1.2.0 → 1.2.1：相邻 skill 分工清单补登 duo-brief 一行。
- **README 套件构成表补登**：加 duo-brief 一行，与仓库实际目录对齐（20 件）。

## 1.17.4（2026-12-06）

- duo-dispatch 1.5.0 → 1.5.1（lessons 回灌 2 条）：简报内容与契约节——web-gate 规则清单路径必须写 worktree 根相对全路径（PHP 后端票漏 `xinhuo-boot/` 子目录前缀致 existsSync false 计数恒 0 误报 FAIL，差点据此打回正确交付）；web-gate 硬校验 package.json（PHP 后端仓临时 `echo '{}' > package.json` 跑完即删；`--paths` 必须显式列 PHP 改动文件——不给时默认只查 .vue，规则清单随 files 集合落空）。
- duo-review 1.5.2 → 1.5.3（lessons 回灌 1 条）：演练脚本与断言节——assess:auto-finish 造态口径（考核全 state=3 时即使 --force 也「没有满足条件的考核」直接跳过；主表 jx_assess 主键列是 ID 不是 R_assessID；过期判定用 jx_assessKPI.endTime；事务内造态且 Artisan::call 必须 try/catch 包住再 rollback——TypeError 冒泡会终止脚本致 rollback 不执行库脏；rollback 后独立连接核对恢复）。
- 回灌来源：hsd-xinhuo assess-auto-finish-recalc 工单07 验收实战（2026-12-05）。

## 1.17.3（2026-12-05）

- duo-review 1.5.1 → 1.5.2（lessons 回灌 3 条）：演练与环境节——临时容器以 root 写过 worktree 后 `git worktree remove --force` 删不动（root 残留 runtime 日志致半清态，`find -user root` 预检 + `rm -rf` 兜底双确认）；环境与工具节——wsl.exe 内联命令引号地狱新形态（`wsl.exe` 按 Windows argv 规则吃掉 `\$` 反斜杠，裸 `$var` 进 heredoc 被展开，内联 python 片段传递必败，含 `$`/`\` 的替换一律脚本文件化）；流程与判读节——启动器限流特征 grep 假阳性（codex 把启动器脚本内容回显进 log 致特征串命中误判失败，特征匹配只扫 log 末尾 N 行 + 「rc=0 + 摘要卡非空」优先）。
- 回灌来源：app.snsxny.com chat-im/21 验收实战（2026-12-05）。

## 1.17.2（2026-12-05）

- duo-sync 1.2.0 → 1.2.1：CHANGELOG 加节规则补顺序前置——加节前必先 fetch 并以远端顶节为准取节号（节号 = max(本地, 远端) +0.0.1）。实例：双机并发下本地按旧顶节 +0.0.1 加节，与另一台机器已发布的同号节撞车，stash pop 冲突后升节让位重排（1.16.5 → 1.17.1）。
- 回灌来源：hsd-xinhuo 工单05 经验回灌推送撞号实战（2026-12-05）。

## 1.17.1（2026-12-05）

- duo-review 1.5.0 → 1.5.1（lessons 回灌 2 条）：演练脚本与断言节——沙箱无解释器的语法类交付编排方冒烟必跑 php -l（stdin），grep/diff --check 抓不到结构括号缺失（实例：删死方法连带删相邻方法结束括号，自检全绿但 ParseError，门禁续跑补救；php -l 输出按文件逐条看，只 grep 计数会埋掉 3 个里的 1 个失败）；环境与工具节——提交信息禁 AI 字样的 grep 黑名单会把规范文件名 CLAUDE.md 误报，命中先查历史先例区分「改动对象提及」与「署名声明」。
- 回灌来源：hsd-xinhuo assess-auto-finish-recalc 工单05 验收实战（2026-12-05）。


## 1.17.0（2026-12-04）

- **流水线降耗提效**（PLAN-045，用户 12-04 晚同意）：2026-12-04 盘点近 8 天——额度点大部分折在编排方主线（GLM-5.4，折成额度点约占 65%～96%），codex（Flash）每个 token 便宜一个数量级以上；主线 9,987 次响应、平均上下文 29 万 token；plan-044 已完成 20 张工单无一次通过、平均打回 3.9 轮。套件侧落六件技能（新能力节按 minor 升版）：
- **duo-review 1.4.13 → 1.5.0**：四步验收开头新增「主线成本闸门」五条——①认清谁在烧（附实测数字）；②验收前看水位：到 18 万或已压缩过一次先 `/duo-handoff` 换会话，每票换会话；③主线只读 ≤40 行摘要卡、不读大文件不操作浏览器，审查主张的核实交 codex 核实会话，确需亲核合并成一次读取（300 行以内）；④先跑零 token 静态闸门，不过直接打回不起取证会话；⑤启动器串行跑完「闸门 → 离线取证 → 双轴审查 → 主张核实」只收一次通知，识别限流特征（`Too Many Requests` / `exceeded retry limit` / `usage limit`）并重跑。验收映射补两条硬条件：界面票必须有一次真浏览器渲染冒烟（②第 1 条、④第 6 条），脚本类工单第一轮必须真服务冒烟（③第 5 条）。连带统一口径：铁律 7 的双轴审查改为「两个独立上下文（子代理或 codex 独立会话）」；收口联动的「水位闸门」由 35 万目标值改为 18 万硬规则。`references/lessons.md` 审查与判读节 +5 条（transform 冒烟不等于挂载冒烟、状态机断言要核每个写入点、审查主张的核实不在主线逐条读源码、审查会话被限流打断不等于完成、自检结论只能来自实际运行输出；plan-044 工单11 round 1）。
- **duo-dispatch 1.4.11 → 1.5.0**：§6 派工提示词模板新增「交付前逐条自审」节（首次派工与携反馈重派都带：写代码前先列每条硬要求的修改计划；提交前对硬要求与历史反馈逐条在源码找落点，把「文件:行 + 原文」写进报告「逐条自审」小节；自检结论只能来自实际运行的命令输出；提交前自跑静态闸门并把输出原样贴进报告）。新增「静态闸门」节（零 token，验收前与实施方提交前都跑：组件来源 / 规则清单「路径 :: 期望 :: 正则」/ 卫生，不过直接打回）；通用版脚本收进 `scripts/web-gate.mjs` 与示例 `scripts/web-gate.example.txt`（取自 plan-044 的 `p44_web_gate.mjs` / `p44_web_gate_11.txt`，只改头部注释与用法串里的脚本名，逻辑未动）。简报规范 +4 条（全局组件与局部组件、闸门规则清单、工单粒度上限、交付前逐条自审）；经验索引 +1 行。`references/lessons.md` 简报内容与契约节 +3 条（简报要点名哪些组件是全局的、反馈条目要带闸门规则、重派提示词写明自检结论只来自实际运行输出并贴闸门输出）。
- **duo-test 1.1.1 → 1.2.0**：新增任务类型「主张核实」（离线 codex 独立会话：输入审查卡的主张清单，逐条判定属实 / 不属实 / 部分属实并贴源码原文与行号；核实卡每条一行，末行 `取证结论=属实 N 条 / 不属实 M 条 / 部分属实 K 条 / 未核实 J 条`，编排方只读核实卡、抽查引文；任务书模板见 `references/prompt-templates.md` 第 5 节，分工表 +1 行）。新增「在线取证的四条规矩」：登录脚本不进口令上下文（生成器写脚本到工作区根内、不入库的位置，子代理用 `evaluate_script` 的 `filePath` 执行，用完即删）；造数自检必须含「能从菜单进入」；证据文件落盘后扫一遍令牌；紧凑走查会话的范围模板。`references/lessons.md` +3 条（启动与环境 1：同一把钥匙上审查会话与主线并发会被限流；在线取证 2：入口权限先于版面、网络工具回显令牌）。
- **duo-quota 1.2.2 → 1.3.0**：「监听主线」写入 12-04 实测（近 8 天盘点数字；额度点归因——GLM-5.4 约 4～6 千 token 折 1 点、Flash 每个 token 便宜一个数量级以上、一个 5 小时窗约够主线走 700～1000 步），「少烧的架构规则」升为硬规则（水位 18 万、每票换会话、索引只留钩子、关零调用插件、推理档位 high、重活下放）。`scripts/glm-quota.mjs usage`（`claude-usage.mjs`）按日表与会话表新增「主线均上下文K」「子代理均上下文K」两列（该侧输入 ÷ 该侧请求数），`USAGE.txt` 同步。「常见陷阱与对策」+4 条（额度点主要折在 GLM-5.4、看额度点不看 token 流水；用量接口 model-usage 对较早日期段不可靠；codex 日志 tokens used 不含大头；主线推理档位可能是模型默认的 max，设置键 `effortLevel` / `maxEffortLevel`）。
- **duo-handoff 1.1.0 → 1.2.0**：触发时机 +1（主线上下文到 18 万、或已经压缩过一次）；票间更新小节 +1 行「主线水位」（四件事 → 五件事）。
- **duo-intake 1.3.0 → 1.4.0**：拆单粒度上限与 duo-dispatch 同口径（预计改动超过约 800 行、或硬要求超过约 12 条、或含独立的状态机逻辑 → 拆票，状态机单独成票）；拆分摘要表加「预估规模」一列。

## 1.16.4（2026-12-04）

- 经验回灌（plan-044 工单 22、35 收官，2026-12-04 上午至下午实战，共 24 条）：`duo-review/references/lessons.md` 15 条——审查与判读 6 条（行号核对带语义断言且并列段逐段展开、核对输出自己带出凭据、预检放行参数盖过简报明文要求、「未复跑：没有产出文件」先查命令、只改报告的轮次用期望定稿逐字比对、卫生检查看被忽略的运行产物），演练脚本与断言 1 条（mvn 计时行不可能逐字复现），Git、worktree 与合入 3 条（受控变基前列全每个提交碰过的文件、变基中途的分支名看 `rebase-merge/head-name`、合入脚本断言对象分清本轮增量与合并带），环境与工具 4 条（`pipefail` 下 `grep -q` / `head` 的 SIGPIPE 与闸门脚本不接管道、写死的绝对路径整体替换、代理国外线路断时单条命令直连、主线被工具层限流卡住），流程与归档 1 条（`status.showUntrackedFiles=no` 下白名单分两步）；`duo-dispatch/references/lessons.md` 5 条（简报内容与契约：核对命令与小节骨架由编排方给、引用前轮规则原文照抄、核对输出块放全报告最后、凭据扫描命令用 `grep -P`、干跑落盘路径别写死轮次号）；`duo-test/references/lessons.md` 4 条——报告输出块复跑 3 条（没有产出文件先查命令、审查会话会动实施方落盘文件、期望定稿当验收判据）、启动与环境 1 条（主线被限流卡住时的恢复顺序）。
- duo-review 1.4.12 → 1.4.13、duo-dispatch 1.4.10 → 1.4.11、duo-test 1.1.0 → 1.1.1（仅经验回灌，规则正文未动）。

## 1.16.3（2026-12-04）

- duo-review 1.4.11 → 1.4.12（lessons 回灌 1 条）：审查与判读节——Standards 字面核对被「阈值字面量存在」误导、条件条款（「满足 X 才 Y」）的行为级核对由 Spec 轴推演 X 不成立分支兜住，两轴矛盾读实际代码定案。
- 回灌来源：hsd-xinhuo assess-auto-finish-recalc 工单02 验收实战（2026-12-04）。

## 1.16.2（2026-12-04）

- duo-review 1.4.10 → 1.4.11（lessons 回灌 2 条）：审查与判读节 1 条——验收判读只 grep 前几行漏掉「未到达完成行」的崩溃，FAIL 优先假设 + rc 显式回显；演练脚本与断言节 1 条——断关联夹具假值被外键拦截（ERROR 1452）且 mysql 批处理静默停、夹具无效态产出假成功，改指真实主表行 + 每步 SELECT 验证 + 重放定性。
- 回灌来源：hsd-xinhuo assess-auto-finish-recalc 工单01 验收实战（2026-12-04）。

## 1.16.1（2026-12-04）

- duo-review 1.4.9 → 1.4.10（lessons 回灌 3 条）：环境与工具节 1 条——zsh 不对字符串变量分词，`$DC …` 执行 docker-compose 长命令 rc=127、报错文本恰是命令全文（改用 shell 函数 `dc() { … "$@"; }` 封装）；Git、worktree 与合入节 2 条——子模块仓的 worktree 只挂在该子模块仓下、主仓 `worktree list` 看不到，第 7 步清理须在该子模块仓执行；完成报告经 `--add-dir` 落在主仓 `.scratch/`、实施 worktree 内没有，报告核对不拼 worktree 路径。
- 回灌来源：hsd-xinhuo assess-auto-finish-recalc 工单04 验收（老系统子模块 xinhuoyihao，2026-12-04）。

## 1.16.0（2026-12-04）

- **duo-test 1.0.0 → 1.1.0（测试用例文档交付——大厂 QA 规范）**：新增交付物「测试用例文档」——任务单条目即用例源数据，按字段规范补齐（用例编号 `<模块>-<功能>-<三位序号>` / 优先级 P0-P3 / 前置条件 / 测试步骤 / 输入数据 / 预期结果 / 边界分类六枚举 / 关联需求 / 实际结果 / 测试结论），验收执行回填后由新增 `scripts/gen-test-case-html.mjs` 渲染大厂排版规范 HTML（封面 / 修订记录 / 覆盖统计 / 用例明细；黑体标题 / 宋体正文小四 / Times New Roman 西文 / 1.5 倍行距 / A4 页边距 2.54cm·3.17cm，固定浅色打印版式；.docx 交付经 Word 另存或 office-mcp 转换）。新增 `references/test-case-doc.md`：字段逐列定义、覆盖基线六条（正例+无效等价类+权限负例、上限恰值两侧、状态门禁两态、资金对账、端到端走查、清理对称复核）、排版规范表、生成与校验；生成器内置校验（编号格式 / 优先级与边界枚举 / 预期结果「正常 / 正确」空话零容忍，命中报错退出行号——编排方样例「total 正确」即被抓出实测）。铁律新增「测试用例文档是入库资产」。
- duo-dispatch 1.4.9 → 1.4.10（lessons 回灌 4 条）：演练脚本与造数节 3 条——INSERT 自验 `ROW_COUNT()` 跨连接恒 -1（改唯一键 COUNT 回查）；点击后即时 isVisible/count 断言对 Vue 异步渲染必假失败（改 `locator.waitFor` 等待式）；CSV 夹具尾随换行被 PhpSpreadsheet reader 读成空数据行（末行不带尾换行 + contains 宽松口径兜底）。环境与部署节 1 条——fastadmin 项目容器 CLI 直 require `vendor/autoload.php` 必 Fatal（模板断言走 python3 zipfile / 导入夹具走 CSV，代跑块先实测再落笔）。
- duo-review 1.4.8 → 1.4.9（lessons 回灌 1 条）：演练脚本与断言节——取证管道「长跑脚本 | grep | head」SIGPIPE 杀掉脚本吞掉 cleanup（一律先落盘再 grep；孤儿按前缀清点归零后才跑下一套件）。
- 回灌来源：pc-merchant-trace 工单04 / 07 并行派工与冒烟三轮实战（2026-12-04）。

## 1.15.0（2026-12-04）

- **新增 `duo-test` 1.0.0（高级测试工程师——验收取证执行）**：把 duo-review 四步验收的取证执行交出去，不占编排方主线上下文。离线取证（复跑报告输出块、回查行号、契约对照、审清理语句、造负例跑干跑）交 codex 独立会话；在线取证（实跑、库快照比对、接口实测、浏览器走查）交全新上下文的子代理；编排方只读 ≤40 行摘要卡并裁决。带三个脚本：`run-verifier.sh`（取证会话启动器，网络三档——默认离线 / 只放行本机 / 全开，另可开浏览器工具）、`rerun-report-blocks.py`（报告输出块独立复跑，输出路径硬隔离，写不到实施方的落盘文件；一个块都没识别到按错误退出）、`card-check.sh`（摘要卡自检：行数、结论行、凭据形态）。codex 连本机库与浏览器的开法、边界与实测事实见 `duo-test/references/executor-runtime.md`（codex-cli 0.170.0：只放行本机靠受控网络代理，外网被拦；浏览器工具要求工作目录被 codex 信任，首次会往 `~/.codex/config.toml` 写一条信任记录，启动器要求先取得用户同意）。
- duo-review 1.4.7 → 1.4.8：四步验收开头加「取证可外包，裁决不外包」——取证执行可按 `/duo-test` 交出去；四步、三源核对、四要素、「退出码不算依据」不因外包而省略。
- duo-dispatch 1.4.8 → 1.4.9：启动命令一节加「实施会话需要连本机库 / 接口时」的开关说明——只放行本机的网络参数由 `duo-test/scripts/run-verifier.sh flags` 给出，简报没写就不开。
- 经验回灌（plan-044，2026-12-03 上午至下午实战，共 13 条）：`duo-test/references/lessons.md` 7 条——启动与环境 3 条（选钥匙偶发 124、审查子代理撞 5 小时上限时双轴审查改交 codex 两个独立会话、只放行本机档下标准库 urllib 能调通本机接口），报告输出块复跑 4 条（生成命令写在散文里致复跑工具全部找不到、核对口径太浅的假阳性、固定落盘路径的并行冲突、口令环境变量字面量漏报）；`duo-review/references/lessons.md` 3 条（简报里的否定性事实要回源、空集合被拼成 `IN ()`、受控变基后归一提交信息）；`duo-dispatch/references/lessons.md` 3 条（否定性事实必须附 grep、输出块形态三条写全、试算断言别跑整个启动脚本）。`duo-test/scripts/card-check.sh` 新增规则「口令环境变量字面量」（给口令类环境变量赋字符串字面量、读取时带字符串默认值两种形态）。
- 经验回灌（续，plan-044，2026-12-03 晚至 12-04 凌晨实战，共 24 条）：`duo-test/references/lessons.md` 11 条（在线取证：批模式转义与 `HEX()` 读值、假警告的两类根因、验证日志含口令、子代理被额度打断时服务还挂着、真服务冒烟放第一轮、临时副本探针；既有回归必须原样跑、任务书子期望写错的分辨、子代理写不了摘要卡、启动器 flock 启动锁、循环拼落盘路径隔离不了）；`duo-review/references/lessons.md` 10 条（审查与判读：报告自述回代码核实、跨企业断言写「按不存在拒绝」、登记脚本先 `bash -x`、任务书模板加指纹闸、新拍板与 spec 口径相撞、单测矩阵「数据归属 × 调用者」、只看前缀的断言、先定稿后重跑的判别法、追加小节四要素、探针补丁原文交实施方）；`duo-dispatch/references/lessons.md` 3 条（简报内容与契约：`HEX()` 只对文本列并附真库对照值、干跑假环境按真语义写并加启动自检、靠参数绕不过别人模块内部的过滤）。
- `README.md` 技能表加 `duo-test` 一行。

## 1.14.6（2026-12-04）

- duo-dispatch 1.4.7 → 1.4.8（本地模型接 codex 试水 + 工单03 监视经验回灌）：`references/lessons.md` 实施方与 Codex 沙箱节新增 5 条——codex 0.170 启动即预建空 `-o` 文件（完成信号=非空+进程退出）；session 重启连带杀后台 codex 的同 worktree 恢复口径（r2/r3 实证）；codex 0.170 移除 `wire_api="chat"` 只认 `"responses"`（配 provider 前先核服务端有无 `/v1/responses`）；profile 文件化（`--profile X` 读 `~/.codex/X.config.toml`，legacy `[profiles.x]` 表拒载）；model_providers 校验全局毒化（任一 provider 非法 → 所有 codex 调用含默认通路启动即 rc=1，动过 config.toml 后派工前必跑最小探针）。
- duo-review 1.4.6 → 1.4.7（同日回灌）：`references/lessons.md` 环境与工具节新增 1 条——`-o` 预建空文件使「文件存在」不构成三源核对通过信号，以「非空+进程退出+分支 diff 非空」三条件齐为准。

## 1.14.5（2026-12-03）

- duo-review 1.4.5 → 1.4.6（2026-12-03，pc-merchant-trace 工单03 经验回灌）：`references/lessons.md` 新增 7 条——审查与判读节 2 条（文件上传项 accept 词表须与后端镜像、镜头显式断言 accept 字符串——`setInputFiles` 绕过 accept 故冒烟不暴露；「报错给输入框加 X 类」只做红字文案不做 class 绑定 = 死样式，契约里每个加类 / 加属性要求配 class 计数或属性值断言）；演练脚本与断言节 1 条（「第 2 页与第 1 页不重叠」采集两页 id 集合做交集而非边界样本代理，退出码契约 `failed ? 1 : 0`）；前端与视觉验证节 2 条（编排方探针必须复制冒烟 fixture 的开关拨动三段式 快照 → 置位 → finally 还原；键盘走查 Tab 序列里 `type=date` 多站与切步焦点落 body 都是 Chrome 行为，记 INFO 不记硬 FAIL）；Git、worktree 与合入节 1 条（合并前主仓 run-all 会用旧版既有测试脚本撞新页面假红，ff 合并后必重跑作权威记录）；流程与归档节 1 条（验收代修触及交付文件集之外的文件须同轮回写报告改动清单与偏离说明）。
- duo-dispatch 1.4.6 → 1.4.7（同日回灌）：`references/lessons.md` 新增 3 条（简报内容与契约节）——文件上传契约列后端 accept 词表 → 前端映射表并要求镜头断言 accept；弹层 / 向导类简报写死「弹层状态机三件」：切步焦点移入新步骤首字段、提交中禁止关闭并复位 submitting、写动作成功后回读 best-effort（否则回读失败显示为失败诱导重复提交）；契约里每个「加类 / 加属性」要求配可断言形态（testid / class 计数 / 属性值）。

## 1.14.4（2026-12-02）

- duo-quota 1.2.1 → 1.2.2（状态栏 🔑 段：在用钥匙后直接列出所在账号的 `5h x%·周 x%`，需求方要求「正在使用的 key 的 5h x% / 周 x% 列出来」）：百分比是账号级窗口口径（额度接口按账号聚合、上限按钥匙执行），挂钥匙后只为定位「这把钥匙吃的是哪个账号的窗口」，≥80% ⚠ 黄、100% ⛔ 红；「账号 …」附注段只列没有在用钥匙的账号，不再重复；**账号下有多把钥匙时前缀「账号合计」**（需求方反馈「团队-A 数据不对，实际 5h 3% / 周 28%」后实测：`quota/limit` 对同账号每把钥匙返回完全相同的合计，`model-usage` / `tool-usage` 同样只有账号合计、模型接口不带 rate-limit 响应头——控制台按钥匙拆分的数字接口不提供，多钥匙账号的百分比不是在用钥匙自己的窗口）；头注释 / USAGE / SKILL.md 状态栏节同步。（2026-12-01）
- duo-review 1.4.4 → 1.4.5（2026-12-02，pc-merchant-trace 工单02 经验回灌）：`references/lessons.md` 新增 11 条——演练脚本节 5 条（SKIP 条件化姿势以 XHR 头重取 JSON 判定、代跑「干净环境」别 unset 掉需账号套件改子 shell 喂入、内联 `trap` 含 `'"'"'` 吞还原语句改函数式 trap、挂载清单按 `git diff --name-only` 全量取防漏挂混跑旧版、curl `-F` 成对数组 `--` 分隔与 `"'"` 拼接两类脚本自伤）；后端框架节 2 条（TP5.0 `(clone $query)->count()` 丢 where 绑定→2031、非 XHR 下 index 模块 `error()` 返回 HTML 提示页）；前端视觉节 1 条（`v-cloak` 只在 Vue 挂载后移除，占位壳不挂 Vue 整块不可见，HTTP 200 ≠ 可见）；环境工具节 1 条（WSL 内再经 `wsl.exe` 内联 `~`/`$VAR=` 赋值失效，`git -C ""` 静默落到 cwd 的另一个仓，Bash 工具已在目标发行版时直接绝对路径跑）；流程归档节 2 条（三轮编排方冒烟 103/92→204/11→213/1 不计 Rejects 正式验收一次过；简报自写口径的 Standards 阻塞按编排方缺陷传导留档移交不 reject）。
- duo-dispatch 1.4.5 → 1.4.6（同日回灌）：`references/lessons.md` 新增 11 条——简报内容与契约节 3 条（订正条款自写派生口径须回源既有实现、占位壳照抄页头范式逐属性问「谁来摘掉它」、造数/清理口径先对真实行取证）；验收方代跑命令块节 2 条（挂载清单按 diff 全量生成、「干净环境」保留需账号套件的喂入方式）；演练脚本与造数节 5 条（简报给请求助手模板并声明 GET 不得带 data 位、fixture 硬编码主键「预检 + 变量化」双保险、分页缺省按「每个参数独立缺省」写并配单参镜头、非 XHR `error()` 返回 HTML、内联 trap 吞还原语句）；实施方与 Codex 沙箱节 1 条（三段反馈回传同 worktree 的冒烟范式实证，Rejects 零消耗）。

## 1.14.3（2026-12-01）

- duo-quota 1.2.0 → 1.2.1（状态栏改版，需求方反馈「账号周 100% 看成团队挂了」「分段不明显看着迷糊」）：🔑 段改为三层**以钥匙为准**——在用钥匙 `claude:` / `codex:` → 其余触顶钥匙（⛔ + 窗口 + 重置时刻）→ 账号级 ⚠/⛔ 暗色附注；账号额度按账号聚合、上限按钥匙执行，账号 100% ≠ 该账号下每把钥匙都被拒；分隔符暗灰改青色 ` │ `，段名精简（本会话→会话、全机今日→今日、快照 HH:MM→⏱HH:MM），紧凑模式 <150 列去掉目录 / 今日 / 账号预警；`quota-snapshot.mjs` 的探测缓存只带当前钥匙池指纹（旧标签陈旧条目不再入快照）；陷阱节新增「账号级百分比当头条会误导」+ `warn` 取值 `ok|warn|full` 过滤写法；SKILL.md 状态栏节重写读法。

## 1.14.2（2026-12-01）

- duo-dispatch 1.4.4 → 1.4.5（经验回灌，pc-merchant-trace 工单01 r2 验收 ACCEPT）：§6 启动模板新增第三条 `--add-dir <报告所在仓>/.scratch`（完成报告落在另一仓时必加，缺了 codex 写报告退而写 `/tmp`，模板说明与 lessons 同步）；lessons 四条——盲写接口脚本简报必给「五条事实」（`--data-urlencode "$@"` 多对 KV 只第一对生效 / 拒绝镜头不用 `curl -f` / bool 不包 `str()` / create 载荷必填资料集合形态 / enum 字符串写入）；编排方镜头修正不得写死 fixture id 而不要求运行时预检（预检放首个造态 UPDATE 之前、正反两路单元实测）；「派工完成即冒烟」实证有效与冒烟反馈文件三段写法（现象 / 原因 / 已实证修法）；报告路径在另一仓时的 add-dir 处置与「报告代落盘」注明。
- duo-review 1.4.3 → 1.4.4（经验回灌，同源）：§2③ 新增第 3 条「失败谱比对必须连各套件断言总数一起比，总数漂移先查 fixture 消耗是否回补」；lessons 三条——Standards 轴对演练脚本的「阻塞」先核 fixture 归属 / 拒绝路径由哪道闸兜住 / 简报是否点名写死三点，成立即定性 spec 缺陷传导走验收代修不走 reject；失败谱比对连断言总数 + 用额度流水 `before→after` 序列定位消费（回补须用户授权）；纯抽取/迁移类票的源码锚点必然漂移，验收代修重指向并随归档提交。

## 1.14.1（2026-12-01）

- duo-review 1.4.2 → 1.4.3（经验回灌，pc-merchant-trace 工单01 r1 验收）：零变更重构禁归一业务返回键为无类型占位（占位携带 JSON 类型、审查 grep 新增强转行）；拒绝镜头 40107 先核 `PERMS_ALL` 白名单与 fixture 类型再下「账号无权限」结论；盲写脚本进正式验收前先编排方冒烟（0 快照不占 Rejects）；`mysql -N` 的 `NULL` 字面值与批量 DELETE 前逐表核键列；读 CLAUDE.md / README 类文档前同样 grep 凭据形态只出行号。
- duo-dispatch 1.4.3 → 1.4.4（经验回灌，同源）：§7 新增「盲写交付冒烟门禁」（三源齐备先跑到第 1 个产物落盘，首败报错原文回传续跑最多 2 轮）；简报对盲写脚本逐项给可实证事实（键列名 / `NULL` 形态 / 入参形态 / 权限白名单 / 上链判定列 / 各镜头实际首败文案）；派工前用 fixture 账号把每个镜头先打一遍看码；两遍式 diff 脚本八条硬约束清单。

## 1.14.0（2026-12-01）

- `duo-quota` 1.2.0：**Claude Code 状态栏常驻监听（零 token）**——新增 `statusline --install [--cron] | --uninstall [--cron] | --test` 子命令与三件套脚本：`statusline.sh`（入口，定位 nvm 的 node，stdin 透传）→ `statusline.mjs`（渲染一行：模型 · 📁目录 · 上下文条 `ctx ███░░ 26% 135k/512k`（stdin `context_window.*`，老版本读 transcript 尾部兜底，≥60% 黄 ≥85% 红）· 本会话今日输入/输出/请求数与缓存命中 · 全机今日消耗与主线占比 · GLM 账号余量 ⚠⛔（5h → 周 → 月排序，⛔ 带重置时刻）· 在用钥匙 `claude=`/`codex=`（按 env 指纹对钥匙池，只出指纹）· 快照时刻）→ `quota-snapshot.mjs`（快照 = `status --json` + 探测缓存 + 今日 transcript 统计，`~/.config/duo/quota-snapshot.json` 600 原子写，`--max-age` 幂等 + 锁防并发）。刷新双保险：crontab `3-59/10`（避开整点）+ 状态栏发现快照 >10 分钟时后台 detached 拉起一次。安装只写 `statusLine` 键（`padding:0, refreshInterval:300`，首次安装前备份 `settings.json.duo-statusline.bak` 600，其余键原样回写、不打印内容）；`COLUMNS<150` 自动紧凑；渲染 try/catch 兜底保证退出码 0（非 0 Claude Code 会把状态栏置空）。stdin 契约按官方文档核实（`context_window` 顶层对象、`prompt_cache.hit_ratio`、保存 settings 即自动重载）。
- `duo-quota` 脚本修复：`--json` 模式下钥匙池权限提示改走 stderr（此前混进 stdout，快照 `JSON.parse` 必炸）。
- SKILL.md 新增「Claude Code 状态栏（常驻监听，零 token）」节（读法、刷新机制、安装改动面）与陷阱 2 条；USAGE.txt 同步；README `duo-quota` 行同步。
- 来源：snsxny 项目 pc-merchant-trace 主线会话——用户问「主线架构师最费 token，怎么监听余量」，拍板方案 A（状态栏 + 定时快照）。

## 1.13.0（2026-12-01）

- `duo-quota` 1.1.0：**账号额度全维度**——`quota()` 原样带出 `limits[]` 全部 `type`（团队 max 套餐的 `CREDIT_LIMIT` 额度点带 usage/currentValue/remaining 绝对值、个人 max 的 `TOKENS_LIMIT` 百分比、`TIME_LIMIT` MCP 月度次数），status 按账号一行显示「百分比 + 剩余/配额 + 重置时刻」，≥80% ⚠、≥100% ⛔ 并输出预警（首版只认 TOKENS_LIMIT，漏掉了团队账号周额度点已 140,041/140,000 = 100% 这条真正的计量）；**新增 `usage` 子命令**（`scripts/claude-usage.mjs`）：扫本地 `~/.claude/projects/**/*.jsonl`（含子代理），按 message.id 去重，汇总日 / 模型 / 会话的输入总量、缓存命中率、主线:子代理占比——回答「主线架构师烧了多少」而零远端请求。SKILL.md 新增「监听主线（Claude Code 自身）的消耗」三层口径（账号余量 / 本地 usage / 少烧的架构规则）、实测推断 shell env 钥匙优先于 settings.json env、陷阱 3 条。
- README `duo-quota` 行同步。

## 1.12.0（2026-12-01）

- **新增 `duo-quota` 1.0.0**：GLM Coding Plan 多钥匙额度池 skill——`status --probe` 逐钥匙活体探测（对 codex 实际端点发极小请求，重置时刻取自 429 响应体，区分「5 小时」与「每周/每月」触顶）、`pick --apply` 按优先级自动把 codex 切到首个可用钥匙（当前钥匙可用则沿用，备份 `config.toml.duo-quota.bak`）、`switch --to` 手动切换、全部不可用退出码 2 并给出最早重置时刻与一次性定时参数；钥匙池 `~/.config/duo/glm-keys.toml`（600）永不入 git，输出只含 sha256 前 8 位指纹。实测固化事实：5 小时 / 每周使用上限按【钥匙】计（同账号下一把触顶、另一把可用），额度接口百分比为账号级另一口径不可当可用依据，用量接口按账号聚合可用于校验标签归属。
- `duo-dispatch` 1.4.3：§6 启动前新增「额度预检」（`pick --apply`，退出码 2 排定时重试）；「故障与边界」新增「启动即 429（上游额度）」处置（日志改名留档、切钥匙后同一 worktree 重启或续跑、Comments 记录不计 Rejects）；lessons 新增「codex 启动即 429 ≠ 账号额度耗尽，上限按钥匙计」（pc-merchant-trace 工单01 四次 429 实例）。
- README 技能表增 `duo-quota` 行（18 件套）。

## 1.11.0（2026-12-01）

- **新增 `duo-debug` 1.0.0**：线上报障与缺陷的结构化诊断 skill——复现→三面取证（页面/接口/日志，三面必须对上）→根因定位到行（缺列跑全量门禁、常驻进程查连接寿命与加载时机、渲染类先看数据形态）→分级一次拍板（A 热修直接改 / B 入票 `/duo-intake` / C 只留档）→修复（守卫 + 源头、优雅重载、同类全仓审计）→验证（进程级 ≠ 功能级，汇报分开说）→脱敏档案 + pitfalls 回灌。铁律：生产只读取证、生产动作逐项会话内授权、不在一个问题上卡死。
- `duo-debug/references/lessons.md` 回灌 21 条（snsxny 项目 2026-11-30 / 12-01 热修实战）：「复现与取证」4 条（回显机制先分清、日志 UTC、接口复刻抄前端姿势、三面对不上就是没找到）；「根因定位」6 条（单条异常消息体整页崩、缺列只补一列、常驻进程连接寿命、info 日志被过滤、样式缺陷找共同组件、子进程加载时机）；「修复与部署」6 条（守卫 + 源头、部署脚本中止不重跑、回退点 tag 语义、WSL `/tmp` 清空、补丁 blob 提取、H5 产物目录名）；「验证与汇报」4 条（进程级 ≠ 功能级、换代 Broken pipe 无害、无参「未知参数」非故障、一次问完分级）；「归档与回灌」1 条（四列表 + runbook + 回退点）。
- README 技能表增 `duo-debug` 行（17 件套）。
- 来源：snsxny 项目 2026-12-01 热修批次（六项报障诊断 + 生产部署 + 1.4.3 发版）。

## 1.10.2（2026-12-01）

- **duo-review 1.4.1 → 1.4.2**：`references/lessons.md` 回灌 6 条（hsd-xinhuo 项目 feature `achi-wages-export-idcard` 工单01 验收）——「演练脚本与断言」2 条（首跑 exit 1 + 0 字节日志手工同形态复现、静态审查抓不到运行期语义缺陷）；「后端框架与数据库」1 条（PsySH `--execute` 只接受裸语句且异常走 stdout）；「Git、worktree 与合入」2 条（子模块指针漂移先列区间再登记、worktree 未挂载用 cp 挂载 + md5 等价取证）；「环境与工具」1 条（提交信息 AI 字样黑名单含 codex）。
- **duo-dispatch 1.4.1 → 1.4.2**：`references/lessons.md` 回灌 2 条——「简报内容与契约」：tinker 片段样板须可照抄且无 `<?php`、验收方首跑冒烟写进 DoD；「验收方代跑命令块」：API 生成的服务端产物清理条款写明按 download_url 对称删除。
- 本版仅回灌经验，无流程变更；两份 SKILL.md 除 version 行外未改。
- 来源：hsd-xinhuo 项目 feature `achi-wages-export-idcard` 工单01（绩效工资导出已审核月身份证为空修复）验收 round 1 ACCEPT。

## 1.10.1（2026-12-01）

plan-044-eval-wiring 工单 08（研判批次列表、发起研判、进度催办，四轮）、27、29、10 与派工登记环节的验收经验回灌。

- **duo-review 1.4.0 → 1.4.1**：`references/lessons.md` 回灌 28 条——「审查与判读」5 条；「演练脚本与断言」7 条；「前端与视觉验证」7 条；「Git、worktree 与合入」4 条；「环境与工具」3 条；「流程与归档」2 条。重点是：带状态标签的长名称必须实测并把单元格写法定死、有固定列时算被盖住的区间、Vue「一个地址一个实例」的三个推论、干跑假实现对照真实控制器、干跑必须跑到真实清理段、审查原文入库前扫敏感串、登记命令链必须 `set -e`、模型服务两种 429 的区分。
- **duo-dispatch 1.4.0 → 1.4.1**：`references/lessons.md` 回灌 11 条——「简报内容与契约」9 条；「并行与流水线」2 条。重点是：写页面简报前先核对布局的实例与页签机制、列宽给实测数字并连单元格写法、改了既有端点契约的票要列出受影响的既有回归脚本并授权最小适配、两路 codex 并行时不再叠加子代理。

## 1.10.0（2026-11-30）

界面基线五件套：把用户 2026-11-30 对界面验收的五条要求沉淀为硬检查点，贯穿审查、验收、简报、拆单四处。它们与「列表分页基线（30 条红线）」同构：由本次改动**新增或重做**的界面违反即阻塞，只触及、原样保留的存量留档并建议另开票。

- **duo-code-review 1.1.0 → 1.2.0**：smell 基线与列表分页基线之后新增五个固定基线，全文贴进 Standards 子代理提示，并在两轴简报里各加一句核对要求——
  - **列表检索区基线（检索区六条）**：禁止以 ID 作检索条件；检索项按列的业务重要程度排序；下拉必须可检索（`filterable`，固定小枚举 ≤10 可豁免并注明上限）；选项会增长就用远程检索（输入后才请求、≤30 条、防抖，不拉全量前端过滤）；同字段多选必须有结论（支持则写参数形态，不支持写理由）；交互完整（回车查询、查询 / 重置、重置与条件变化回第 1 页、可清空、显示业务名称）。
  - **编码填写基线（编码三条）**：新建时编码按规则自动生成、用户可改、编辑不覆盖；后端按唯一键查重并给可读文案、库层唯一索引兜底、并发撞键转同一句文案、前端即时查重与被拒后表单不关；生成规则与既有校验一致。
  - **交互连贯度基线（交互八条）**：操作连贯（保存后关窗、列表自动刷新、能看到结果，不做无意义的一步）；没有死按钮（无法执行的动作隐藏或禁用并说明原因）；按钮的排列与命名符合惯例且全局一致（危险操作远离主操作、确认框说后果、操作列超过四个收进「更多」）；菜单的排列与命名讲得通（按业务流程或频次、四处名称一致）；表单填写顺手；反馈及时说人话；空态与无权限；状态不丢也不串。
  - **页面职责基线（页面四条）**：常用操作项与配置项两次点击内可达，不进多级子页；列表页不与图表 / 统计卡 / 详情面板同页；一个页面只做一类业务；一个页面只服务一类角色、不混放两类角色的数据。
  - **文案用语基线（文案五条）**：用业务动作不用数据操作（「发起研判」对，「新建批次」错）；不露实现词汇（ID / 编码 / 实例 / 记录 / 参数 / 英文状态值）；说人话说后果；一个概念一个叫法（以术语表为准）；文案对照表先行。
- **duo-review 1.3.5 → 1.4.0**：② 勾验新增四个套件必验项（列表检索区、编码填写、交互连贯度、页面职责）与一个文案用语必验项，均写明浏览器取证动作（逐个下拉输入关键字、看关键字请求参数、逐个按钮点一遍、从首页数点击数、逐屏朗读文案）；④ 视觉验证补齐截图要求（检索区默认态与检索中、多选已选、自动生成编码、重复被拒、菜单整体、保存后回到列表）与任务线走查记录表；reject 判据新增第 7 条。
- **duo-dispatch 1.3.4 → 1.4.0**：简报规范新增四份契约——列表检索区契约（「列 → 是否检索 → 控件 → 数据来源 → 单选 / 多选 → 排序理由」表与远程检索端点明细）、编码填写契约（生成规则示例、唯一键、查重文案）、交互连贯度契约（任务线、按钮状态与处理函数前置条件对齐、菜单命名表）、页面职责契约（每个页面一行「业务 / 角色 / 数据来源 / 几次点击」）——以及文案用语契约（文案对照表）。
- **duo-intake 1.2.0 → 1.3.0**：澄清问题清单新增界面必问的五类（检索区、编码、操作连贯度、页面职责、文案口径）；spec 的 Testing Decisions 与工单模板新增「界面类必含项」，缺远程检索端点或唯一索引的先立后端缺口票。
- **修正**：`duo-review`、`duo-dispatch`「经验索引」的小节读取命令原写作 `awk -v s="…" '$0==s{…}'`，技能带参调用时 `$0` 被入参整体替换，照抄即错；改为把模式直接写进规则、不引用 `$0` 的写法（`awk '/^## 节名$/{f=1;print;next} f && /^## /{exit} f'`），并加注原因。
- **经验回灌**：`duo-review/references/lessons.md` +14 条（审查与判读 5、演练脚本与断言 5、后端框架与数据库 1、环境与工具 3）、`duo-dispatch/references/lessons.md` +7 条（简报内容与契约 6、实施方与 Codex 沙箱 1）。来源：hsd_exam 项目 feature `plan-044-eval-wiring` 工单 02、03、07 的验收——MyBatis-Plus 全局 `insert-strategy: ignored` 下新加 NOT NULL 列必须显式赋值（读码审查与 mock 单测都看不到）、账号级会话被直接改库污染、负例请求体写错层级变成正例、codex 会话被 429 限流中断后在原 worktree 续跑、`performance` 资源缓冲区占满导致误判「没发请求」等。

## 1.9.6（2026-11-30）

- **duo-review**：`references/lessons.md` 回灌 2 条（cycle-auto-launch 工单01/02 验收）——「审查与判读」：权限码/路由类惯例对照须先验全链再代修（路由 meta.auth→码→活端点三链+同构样本）；「环境与工具」：代跑环境三坑（PA_MYSQL_PORT 类端口缺省值、pnpm verify-deps 非交互失败以 `--config.verify-deps-before-run=false` 绕过、重启服务与 e2e 严格串行）。
- **duo-dispatch**：`references/lessons.md` 回灌 1 条——「简报内容与契约」：归一化「置 null」措辞须逐字段对照 DDL（NOT NULL 列写落默认值；涉及 DDL 约束/更新策略的交付物必加实库验证条目，mock 测不到 SQL 层）。

## 1.9.5（2026-11-30）

- **duo-review 1.3.4 → 1.3.5**：`references/lessons.md` 回灌 52 条——「审查与判读」节 9 条、「演练脚本与断言」节 18 条、「后端框架与数据库」节 3 条、「Git、worktree 与合入」节 1 条、「环境与工具」节 7 条、「流程与归档」节 14 条。要点：Sa-Token 无 token-prefix 时 "Bearer " 前缀头值即失配 401；Long 全局序列化为 string 后计数断言要 int() 化；匿名审计脱敏置空 userId 撞上平台「未登录不记日志」；骨架 DDL 缺陷到首个真实写入方才炸、代理 Mapper 单测测不出；负例变异是空操作；多项断言写成元组是恒真断言；带管理员 token 的脚本永远测不出鉴权缺口；鉴权补注解类工单的在线证据要两遍（未登录全拦截 + 无权限码账号逐端点 403）；测试脚本用 SQL 改权限时要想到底下的权限缓存；`pgrep -f` 自匹配与通配杀进程误伤；`-Dspring-boot.run.jvmArguments` 被模块 pom 写死的参数覆盖；客户端超时后服务端请求还会跑完并晚写库；「外部程序不可用则降级」类需求用验收桩把每条分支都实跑；验收方代修也要红绿对照与独立双轴审查；新写或改口径的验收脚本先对基线跑出「恰好失败在新增断言」的红；并行多票 rebase 成链后在链尾提交上做一次全量回归。
- **duo-dispatch 1.3.3 → 1.3.4**：`references/lessons.md` 回灌 24 条（其中 2 条原写在 `duo-intake/SKILL.md` 的活文档里——横切约定必须含鉴权、匿名/安全类需求的对齐通道拆单时穷举——按现行结构一并归入本文件）——「简报内容与契约」节 15 条、「演练脚本与造数」节 5 条、「实施方与 Codex 沙箱」节 3 条、「环境与部署」节 1 条。要点：简报里的每个事实性断言都要带核对动作；每条测试期望值都要能用同一页的定值规则手算出来；简报写死鉴权注解并要求验收脚本带一次不带 token 的调用；验收映射逐条指到断言；否定句写成可执行口径、否定断言配前置断言；「不重新渲染」这类定值要连带写出可见后果；「重新生成 / 另存一版」类定值先查存储的键规则（同名是否覆盖）；清理外部存储里的测试对象先只读预检、凭据按段内特征键定位；沙箱 workaround 不得进分支；实施方跑不了的脚本把离线自检与清理约束写进 DoD。
- 来源：hsd_exam 项目 feature `plan-043-eval-backend`（综合研判后端真实现）工单 02~11 的验收。本机 2026-11-26 ~ 11-30 的 12 个回灌提交当时追加在两份 SKILL.md 的活文档末尾、未推送；套件 1.8.0 起活文档外移到 `references/lessons.md`，本版按新结构迁入对应小节，条目原文未改。12 个原提交（已并入本提交）：
  - dfa6933 docs(lessons): 简报期望值要能代回规则手算/派生文件名先查存储键规则/外部存储清理先预检且凭据按段内特征键定位；验收侧5条(runpy加载期间别跑依赖它的脚本/并行票链尾一次全量回归/改口径先跑出恰好失败的红/鉴权两遍未登录+无权限码/SQL改权限要删缓存)
  - 7af723f docs(lessons): 探针副本逐缺陷打补丁/实跑响应对照契约/@SpringBootTest写库改基线/验收桩跑降级分支/jvmArguments被pom覆盖/超时晚写库/代修红绿对照/复验脚本先跑红基线/回归站内信残留/否定句拆已有定论子情形/代修也要双轴审查/就绪日志名；简报侧7条(否定句写成可执行口径/否定断言前置断言/关联造数请求体/离线自检三件套/重派简报形态/清理复核退出条件/定值写出可见后果)
  - 94b6eca docs(lessons): 恒真元组断言/先到先得逻辑的脏数据排序/pgrep 自匹配/审查收敛规则
  - b611b14 docs(lessons): 导出清理结论回源存储类型(测试产物进OSS)/接手实施的新增用例期望也要验算
  - df0fe8f docs(lessons): 契约口径修订后同步验收脚本旧断言/代跑未跑通脚本前定基线跑后核残留/实施方跑不了的在线脚本清理段约束写进简报
  - 26b2adb docs(lessons): 沙箱workaround禁入分支/既有用例逐类列清单/示例数字回源计数单位/多实体并存场景/精度条款配反例；实施方脚本先冒烟/核对脚本最小夹具/门禁证据防状态污染/计算器直调探针
  - 738be20 docs(lessons): 接手实施后的计数回源重取/验收清单口径逐条指到断言/修复提交也要复审/诊断未命中先查口径/证据按字符截断+简报验收映射
  - a6e704d docs(lessons): 拆单横切约定须含鉴权并写成可执行验收项；匿名类需求的对齐通道拆单时穷举定方案
  - 032a996 docs(lessons): 注解式鉴权下无token扫描必做/负向探针无法判定单列/审计行标记IP定位+等异步落库/urllib不绕过本地代理/接手实施的独立审查与留档三态闭环
  - cf3a654 docs(lessons): 落库修复须在线实证/全局组件行尾噪声掩盖回归/清权限产物致启动崩溃(duo-review)+简报事实性断言须核对+全局组件三条硬约束(duo-dispatch)
  - 75614d2 docs(lessons): 验收方六类陷阱——审计脱敏撞跳过逻辑/骨架列宽与伪唯一键/负例空操作/grep漏注解续行/环境还原按表核数/匿名表时间戳等值键(plan-043-eval-backend/05 r1)
  - ce58eb2 docs(lessons): Sa-Token无token-prefix时Bearer前缀头值失配401+Long序列化string断言int化(plan-043-eval-backend/02)
- 本版仅回灌经验，无流程变更；两份 SKILL.md 除 version 行外未改。

## 1.9.4（2026-11-29）

- **duo-review 1.3.3 → 1.3.4**：`references/lessons.md` 回灌 2 条——「前端与视觉验证」节：prepend/插入类改动的「锚定不跳」断言须按元素身份测（滚动到位后同步测原首条基线，加载后按 id/索引定位同一元素；重新 querySelector 首条会取到 prepend 后的新元素；「操作后仍保留」类断言须在认领/打开等复位动作之后重新翻页再做）；「审查与判读」节：「贴近底部才自动滚动」类判定要审测量时机与施加时机是否同点（请求时测、响应时施加 = 竞态窗口；条件须在响应回调内、DOM 更新前重测；验收用 `page.route` 扣住响应构造确定性竞态断言）。
- **duo-dispatch 1.3.2 → 1.3.3**：`references/lessons.md` 回灌 1 条——「简报内容与契约」节：交互契约里「条件触发」类规则须写明判定时机（异步后的 UI 副作用在响应回调内、DOM 更新前判定），验收节配套竞态断言而非只写静态等待。
- 来源：seat-workbench-v2 工单08（PC 会话历史分页：`before_id` 游标 + 轮询按 id 合并）验收——视觉探针 r1 两处假 FAIL 定性为探针设计错位；Spec 轴发现轮询贴近底部判定时序竞态，验收代修 `a69c5066`（后端 develop）。本版仅回灌经验，无流程变更；两份 SKILL.md 除 version 行外未改。

## 1.9.3（2026-11-29）

- **duo-review 1.3.2 → 1.3.3**：`references/lessons.md` 回灌 3 条——「审查与判读」节：票面根因假设须可证伪（按假设修复后仍 XX 且零异常日志即排除异常路径，别在 try/catch 上再叠 try/catch；临时 `[diag]` 时间线回显中间量后还原；责任在编排方如实写进 Comments）；「后端框架与数据库」节：TP5.0 `model()` 是进程级单例，长驻 worker 内第二次 `save()` 退化成 UPDATE 首行（`Loader.php:443` / `Model.php:1189–1206`，php-fpm 无感、BusinessWorker 必现）——常驻进程内写入一律 `Model::create()` / `new` 实例，回归断言让同一 worker 触发 ≥2 次；「环境与工具」节：优雅重载后「worker 首次 OK、再次 XX」是进程级状态残留的典型指纹，SIGUSR1 不断外部 WS 可作最小重启面。
- **duo-dispatch 1.3.1 → 1.3.2**：`references/lessons.md` 回灌 1 条——「简报内容与契约」节：工单「定位」节的根因假设须写成可证伪命题并给判别步骤，涉及常驻进程的简报写明写库姿势（`Model::create()` / `new`，禁 `model()->save()`）与同 worker ≥2 次触发的回归要求。
- 补记（随本版一并发布，来自 performance-appraisal 工单01/03 的两条派工侧经验，提交 `f3cb484` 未单独记节）：「简报构建/自检命令须兼容 codex 沙箱（interop 被挡时实施方自行找等效通路并申报）」「子模块仓票的主仓真源交付物路径须写主仓绝对路径并配套沙箱授权」。
- 来源：test-suite-triage 工单09（坐席离线回池 pooled 系统消息间歇不入库）验收——票面假设被实跑证伪，真实根因为 `model()` 单例退化，验收代修 `Chat::create`（后端 develop `e1448e78`）。本版仅回灌经验，无流程变更；两份 SKILL.md 除 version 行外未改。

## 1.9.2（2026-11-29）

- **duo-review 1.3.1 → 1.3.2**：`references/lessons.md` 回灌 2 条——「审查与判读」节：历史/列表类查询「正序 + limit」截掉的是最新数据（商家端会话接待热修实例：`createtime asc + limit(500)` 在会话累计 728 行后新发消息无回显；取最新窗口一律 `desc + limit` 后反转或游标分页，回归断言在 >N 行会话上取证）；「演练脚本与断言」节：演练账号与用户手动测试账号共用一对会互相污染（每轮写入约 16 行既触发截断又混进用户测试会话；演练用专用买家账号或演练后清理，简报写明写入的账号对）。
- 来源：seat-workbench-v2 用户报障「会话接待发不出去消息 / 聊天界面无回显」取证与热修（后端 develop `7b46e6ab`）。本版仅回灌经验，无流程变更；duo-review SKILL.md 除 version 行外未改。

## 1.9.1（2026-11-29）

- **duo-dispatch 1.3.0 → 1.3.1**：`references/lessons.md`「简报内容与契约」节回灌 1 条（test-suite-triage 工单08 验收实例）——简报里既有助手函数的返回形态必须以源码为准（`mysqlExec` 不 return，简报凭记忆写「返回 Buffer」，实施方照抄后新增断言 3 轮全红，验收代修）。
- **duo-review 1.3.0 → 1.3.1**：`references/lessons.md` 回灌 2 条——「演练脚本与断言」节：bash `IFS=$'\t' read` 首字段为空被吞、字段左移（工单08 回收脚本实例；改 `CONCAT_WS('|')` + `IFS='|' read`，mock 沙箱覆盖空集路径）；「环境与工具」节：验收代跑 CHAT 出现新 XX（M1 / P4 / D8 补投）先查店主外部客户端再定性回归（工单05 第 7 点复核实例；商家后台 PC 页面以店主身份实时置读并参与会话认领）。
- 来源：test-suite-triage 工单 08（额度流水回收脚本）验收 round 1 accept、工单 05（夹具五类清理）验收第 7 点复核 PASS。本版仅回灌经验，无流程变更；两份 SKILL.md 除 version 行外未改。

## 1.9.0（2026-11-29）

来源：duo-token-opt 工单 02 accept（7ba6b97）。四份 SKILL.md 新增行为规则节、duo-review 新增脚本——均为新增能力 → minor。

- **duo-review 1.2.0 → 1.3.0**
  - 铁律新增第 7 条「质量硬约束」：四步验收、三源核对、完成报告四要素、「退出码不算依据」不得因上下文压缩或换会话跳过；双轴审查保留双子代理形态；只允许去掉重复取证与冗余回传（截图单通道、子代理结论落盘 + 定位回传）。
  - §2③ 新增第 4 条「读取规范（省 token 不省步骤）」：长命令 / heredoc / 多行脚本先落盘再执行；后台任务输出只 `tail -n` / `grep`；提交历史 `git log --oneline -n`、改动概览 `git diff --stat`；测试输出先落盘再用 `scripts/test-summary` 聚合。
  - 收口联动新增「每票换会话（默认）」与「水位闸门」（首波 35 万，试跑 ≥5 票且护栏不恶化后收到 25 万）。
  - 新增 `scripts/test-summary.sh`：把演练 / 测试日志聚合成「汇总行 + 失败明细」（明细至多 20 行、每行截断 200 字符、含 `SKIP` 的行不计失败；退出码 0 / 1 / 2），替代逐段 tail / grep。
- **duo-dispatch 1.2.0 → 1.3.0**
  - §2 新增第 8 条「子代理阈值与回传格式」：素材调研优先内联，主线上下文 ≥30 万且预计调用很多时才派取证子代理；实施一律交 codex；回传统一「结论落盘 + 定位回传」。
  - §6 新增「读取规范」（多行命令先落盘脚本再执行；后台输出只看 `tail -n` / `grep -c`，不整读 codex 日志）。
  - §7 新增「三源核对的读取规范」（last-message 直接读；分支改动 `git diff --stat`；报告四要素 `grep -c`；codex 日志只在 last-message 缺失时 `tail -n 30`，不得为确认完成而整读）。
  - 收口联动新增「每票换会话」。
- **duo-handoff 1.0.1 → 1.1.0**：触发时机新增第 4 条「每张票验收收口后（票间交接模式）」；新增「票间交接模式（每票换会话时用）」节——不重写六节，在当日最新交接文档末尾追加 `## 票间更新 YYYY-MM-DD HH:mm`，不超过 15 行，只写刚收口的票 / 在飞任务 / 下一张票与续接命令 / 待用户配合事项。
- **duo-intake 1.1.0 → 1.2.0**：§1 新增第 5 条「续段护栏」（续段累计 ≥10 轮提示落盘后 `/compact` 或开新会话，不在高上下文下继续拆单）；边界新增「调研类子代理阈值」。

注入体量：duo-review/SKILL.md 19,292 → 21,033 B（上限 23,500）；duo-dispatch/SKILL.md 11,368 → 12,585 B（上限 15,000）。四份 SKILL.md 均只增不改（删除行仅旧 version 行）。
- **经验回灌（工单 02 验收 + test-suite-triage 工单 05 执行）**：duo-review `references/lessons.md` +3 条（shell 脚本边界三测；数据类工单 dry-run + 单事务 + 事务内断言；报告自比对数字实测核对），duo-dispatch `references/lessons.md` +3 条（简报脚本引用带扩展名与安装后路径；自检脚本放主项目 tmp/ 不进 worktree；实施方逐行 spawn 通病）。版本已含在本节 minor 升版内。

## 1.8.0（2026-11-29）
- **duo-review 升 1.2.0**：活文档外移——「常见陷阱与对策」节与「收口联动」节下的 108 条经验条目搬到 `references/lessons.md`（7 节：审查与判读 / 演练脚本与断言 / 后端框架与数据库 / 前端与视觉验证 / Git、worktree 与合入 / 环境与工具 / 流程与归档），SKILL.md 只留「经验索引」（awk 读取命令 + 何时读表）与 5 条步骤内一行指引，§10 回灌锚改指向 `references/lessons.md` 并连 `references/` 目录同步安装副本；条目逐字守恒（仅 2 处节名/路径机械替换），注入体量 70,804 B → 19,292 B。
- **duo-dispatch 升 1.2.0**：同构外移 60 条到 `references/lessons.md`（6 节：简报内容与契约 / 验收方代跑命令块 / 演练脚本与造数 / 实施方与 Codex 沙箱 / 环境与部署 / 并行与流水线），SKILL.md 留经验索引与 2 条步骤内指引（2 处节名/路径机械替换）；注入体量 39,520 B → 11,368 B。
- 来源：duo-token-opt 工单 01（活文档外移）验收 round 1 accept（duo-skills `47dde0a`）。新增「经验索引 + references/lessons.md 按节读取」形态 → minor。

## 1.7.0（2026-11-29）
- **duo-setup 升 1.1.0**：新增 `scripts/ctx-reminder.sh` 上下文水位提醒 hook 脚本与 SKILL.md 说明（duo-token-opt 工单06）；阈值解析改 `isdecimal` 并按文件大小决定是否丢弃 tail 首行（验收代修）。注册方式见 SKILL.md，注册动作须用户授权。
- **duo-status 升 1.1.0**：新增 `usage` 用量报表子命令（`scripts/usage-report.py`，duo-token-opt 工单03）——按 B 切段法复算阶段成本、单票成本、上下文与护栏四组指标；`--compare a.json b.json` 前后对照并判定「单票成本中位降幅 ≥35%」「护栏是否恶化」。只读、仅输出聚合数字、不回显 transcript 原文；在冻结切片上单票成本四项与取证数字逐位一致。
- **duo-review 升 1.1.8**：活文档回灌 11 条（test-suite-triage 工单04/06/07/09 + duo-token-opt 工单03 验收实例）——入库型断言用 `MAX(id)` 水位线且取数失败不回落 0、服务端 catch 日志级别、Workerman 独立脚本 `Timer::init()`、手册命令成功态实测、文档相对链接基准、合并与 worktree 清理分两步、简报参考数字口径范围、**Spec 公式争议用变体对照量化**、**验收代修三要件**、codex 日志 `tokens used` 粗 grep 误计、并行会话同仓迭代 main。
- **duo-dispatch 升 1.1.5**：活文档回灌 11 条（同上实例）——fixture 基线脚本实算、自测覆盖每项验收数字并提供触发关键路径的样本、口径写伪码、路径/行形态以样本实测为准、代跑读数给可原样执行命令、期望数字与断言高数自洽并预写翻红处置、表格列取自登记数组、工单范围守恒检查、**相近名目各列枚举项并标「不得复用」**、**「公式冻结」须列排除项**、简报命令与夹具布局实测一致。
- 来源：duo-token-opt 工单 03（usage 报表脚本）验收 round 2 accept、工单 06（ctx-reminder hook）accept；test-suite-triage 工单 04/07 验收与 09 取证。新增能力节 → minor。

## 1.6.7（2026-11-29）
- **duo-review 升 1.1.7**：活文档回灌 2 条（performance-appraisal form-align 工单02 验收实例）——封装组件 data-testid 经 $attrs fallthrough 双落点（包裹 DIV + 内部原生控件），Playwright strict 二义超时，断言选择器须限定标签名 / 前端子仓实施票视觉验证走「实施 worktree 自建 dev server」通路（pnpm install --prefer-offline 约 12s 即可自起，收尾 pgrep 补杀 vite 孤儿，不动常驻 demo 现场）。
- 来源：form-align 工单02（前端 maxlength 批量补齐 25 文件 69 处）验收 round 1 accept 的视觉取证两坑；本版仅回灌经验，无流程变更。

## 1.6.6（2026-11-29）
- **duo-review 升 1.1.6**：活文档回灌 2 条（test-suite-triage 工单06 验收实例）——新增回归单测的区分力要用基线实跑证明（变异检查：修复文件换回基线版跑新测试必须出现红，红的集合写进报告留档）/ 改共享库类前先列全部调用点，据此定最小重启面（避免不必要地重启常驻进程、断开外部连接持有者）。
- 来源：票 D 工单06（服务端：坐席断线后会话实时回待接池，修复 `WanlChat::bind` 恒返回 false）验收 round 1 accept 的双轴审查与变异检查；本版仅回灌经验，无流程变更。

## 1.6.5（2026-11-28）
- **duo-review 升 1.1.5**：活文档回灌 1 条（test-suite-triage 票A 验收实例，两天内第二次失手）——读含内置凭据的脚本前先定位口令行号，跳过或经脱敏管道再读；失手后当轮如实报告并提请轮换口令。
- 来源：票 A 验收期编排方读演练脚本数据库封装段未走脱敏打印，本地测试库口令回显进会话记录（未进入任何工单 / 简报 / 报告 / 提交）；本版仅回灌经验，无流程变更。

## 1.6.4（2026-11-28）
- **duo-dispatch 升 1.1.4**：活文档回灌 5 条（王者御品 test-suite-triage 工单01–03 简报实例）——简报 DoD 逐字带上目标仓强制的提交约定 / 简报的自检命令、验收计数、契约代码块定稿前由编排方干跑 / 「从未跑到的测试段」不硬承诺数字、依赖残留计数的夹具前提写算式 / 加固类票预写「下游存量失败按归属裁决」并预留承接票 / 演练断言姿势补三条（相等型断言空值守卫、近秒级事件不用时间窗计数、错误输出先脱敏）。
- **duo-review 升 1.1.4**：活文档回灌 6 条（test-suite-triage 工单01/02 验收实例）——以库方法返回值判成败前先确认其确有 `return` / 时序断言成批间歇失败先看 `docker stats` / 负向验证先拿到被测分支执行的证据 / 每次代修后重跑静态红线检查 / 跑器取数前盘点全部套件汇总行字面 / 验收期「基线对照跑」产生的残留要记账。
- 来源：票 A 三张（测试套件存量失败分流：01 汇总行与失败原因、02 聊天演练加固、03 BASE / INCR 断言加固）验收 round 1 全部 accept 的简报缺陷、验收代修与归档期自检；本版仅回灌经验，无流程变更。

## 1.6.3（2026-11-28）
- **duo-dispatch 升 1.1.3**：活文档回灌 2 条（王者御品 pc-merchant-manage 10 简报实例）——简报冻结的类名先对目标页面全局 CSS 查冲突，状态类名避开 UI 框架保留词 / 参考实现的等待条件必须覆盖每条断言所依赖的接口。
- **duo-review 升 1.1.3**：活文档回灌 4 条（工单10 验收与分流取证实例）——视觉态断言要同时核盒模型（计算色抓不到全局类串扰）/ 定位命中规则用 CDP `CSS.getMatchedStylesForNode` / 「重跑就好」的间歇失败补确定性等待后在最终提交上全量重跑 / PHPUnit 扫描根含 `vendor/` 用 `<testsuite>` 直系 `<exclude>` 排除（「写法不生效」先排除路径解析因素）。
- 来源：工单 10（PC 店主卡「已购名额」改「剩余额度」）验收 round 1 accept 的两处验收代修（责任在编排方简报）；本版仅回灌经验，无流程变更。

## 1.6.2（2026-11-27）
- **duo-dispatch 升 1.1.2**：活文档回灌 3 条（王者御品 pc-merchant-manage 08 / 09 简报实例）——「验收方代跑」命令块照抄该脚本的既有成功跑法（含全部环境变量前缀）/ 简报参考实现派工前并读 duo-review 活文档的截图、等待类教训 / 断言辅助函数签名附正反例。
- **duo-review 升 1.1.2**：活文档回灌 4 条（工单09 验收与分流取证实例）——内滚布局整页图临时拉高视口再拍（`shotTall()`）/ 含内置凭据的演练脚本禁 `bash -x`，排查凭据泄漏只报形态不报取值 / Playwright 库与本机浏览器版本漂移（launch 显式 `executablePath`，MCP 缺版本时降级本地脚本、不擅自安装）/ 取证脚本判据对齐真实使用方式与统计口径（渲染自检须配负例）。
- 来源：工单 09（PC 员工管理列表服务端分页）验收 round 1 accept 的编排方简报缺陷、验收代修与归档期自检失误；本版仅回灌经验，无流程变更。

## 1.6.1（2026-11-27）
- **duo-dispatch 升 1.1.1**：活文档回灌 1 条（duo-skills-paging-tag 工单02 验收实例）——简报转写 spec 条款须逐分句覆盖，限定语（适用面 / 豁免与留档 / 例外分句）不得省略；转写后对边界输入反向空走，消灭「按字面无法取证又无 reject 判据」的死区。
- **duo-review 升 1.1.1**：活文档回灌 1 条（同上）——双轴审查查出简报转写缺陷时先定责任归属：实施忠实复现简报 = 编排方缺陷，走验收代修 + 回写 spec 订正，不走 reject；两轴增量复核回执后再裁决。
- 来源：工单 02（列表分页必验落四个技能）验收 round 1——初轮双轴阻塞 1 条经代修 `8d7ea1a` 解除后 accept，随 v1.6.0 发版；本版仅回灌经验，无流程变更。

## 1.6.0（2026-11-27）
- **duo-intake 升 1.1.0**：spec 结构与工单模板新增**列表分页必验**——改动含会增长列表的工单，验收标准必含四条断言与两张截图。
- **duo-dispatch 升 1.1.0**：简报规范新增**列表分页契约**（逐字引用后端分页参数名与默认页大小、造 31 条以上断言、取证标准写入验收节）；活文档追加存量未分页列表的识别与留档对策。
- **duo-code-review 升 1.1.0**：smell 基线之后新增固定基线**列表分页基线（30 条红线）**（硬检查点，非判断题）；Standards / Spec 子代理 brief 各增一句。
- **duo-review 升 1.1.0**：勾验新增**套件必验项**（列表分页必验，未执行即 FAIL）；视觉验证要求「第 1 页 + 分页控件」「第 2 页」两张截图；reject 判据增至 6 条；§10 回灌动作改走 `/duo-sync push`。

## 1.5.1（2026-11-27）
- **duo-review 升 1.0.14**：活文档回灌 1 条（duo-skills-paging-tag 工单01 验收实例）——文档里的可复制命令块也是交付物：bash + 交互式 zsh 实跑，负例 / 正例 / 基准漂移三场景，对照命令坐实命中数。
- **duo-dispatch 升 1.0.6**：活文档回灌 2 条（同上）——简报指定文本与自检命令必须互洽（定稿前对理想产物空跑自检）；流程类需求写进简报前按序空走一遍（输入输出推演表、判据写实际输出形态）。
- 来源：工单 01（duo-sync 版本发布纪律）验收 round 1 的编排方简报缺陷与命令块实测缺陷；本版是新 push 流程首次用于回灌发版。

## 1.5.0（2026-11-27）
- **duo-sync 升 1.2.0**：push 流程新增**版本硬校验**（commit 之前：改了 SKILL.md 未升 `metadata.version` 即停止并列出文件）与**套件级 tag**（push 成功后按 CHANGELOG 顶节版本打附注 tag 并推送；tag 已存在须先升版本）；status 增「最新 tag 与顶节版本对比、远端 tag 同步」巡检；pull 刷新后报出 tag；新增「`npx skills update` 识别不到更新」排查表（五类原因）。
- **README**：安装节补更新识别机制与排查表（与 duo-sync 同口径）；套件构成表 duo-sync 行补「套件 tag」。
- **机制说明修订**：duo-sync / README / 本文件顶部说明统一为 skills CLI 实证口径——按锁条目内容哈希识别更新，不读 git tag 与 `metadata.version`；此前「按 main 最新提交拉取覆盖」的表述作废。
- **发布形态**：本版发布套件级 tag `v1.5.0`，并回补 `v1.4.2`（→ `226ccee`）。

## 1.4.3（2026-11-27）
- **duo-review 升 1.0.13**：活文档回灌 6 条（王者御品 pc-merchant-manage 工单05 验收实例）——额度 / 限额类列先核数据源语义（余量制）/ 截图瞬时悬浮元素先查布局公共组件（`Layer.load(0)`）/ 员工态 Forbidden toast 是布局既有行为 / 按钮禁用态取样式实值不凭观感 / `fullPage` 拍不到内滚区下半部 / 报告分项计数从日志统计。
- **duo-dispatch 升 1.0.5**：回灌 7 条简报侧教训（05 简报实例）——数据语义逐字引用数据源 / 选择器派工前 grep 实证 / 简报自洽扫描（镜头表 ↔ 页面规格）/ 展示格式写死 / 易变字段不写成常量 / 残留阻断条款与边界态镜头 / 报告附镜头逐行自证表。
- **发布形态**：自本版起回灌 push 后同步打附注 tag（`v1.4.3`，tag 号 = 节版本号）并推送——用户要求：版本 tag 便于更新识别与版本核对；此前各版本未打 tag。

## 1.4.2（2026-11-27）
- **duo-review 升 1.0.12**：活文档回灌 10 条（王者御品 pc-merchant-manage 工单03 验收实例）——`:class` 绑接口原值撞 Bootstrap 工具类 / 可见性断言禁用 innerText / 工单截图项逐条补拍 / 验收后全量 run-all 改写共享 fixture 须重取基线 / A/B 基线对照法 / MySQL 保留字列名 / HTML 报告图片禁 lazy / Vue 2 点击后等目标态再读 DOM / 名字核对覆盖嵌套属性 / 镜头间状态收口。
- **duo-dispatch 升 1.0.4**：回灌 5 条简报侧教训（05 派工实例）——简报契约派工前逐项实证 / 造态与清理动作的额度副作用写进镜头与清理段 / 员工视角镜头先核权限点可授予 / fixture 基线每票重取 / 参考片段与文字口径一致。

## 1.4.1（2026-11-26）
- **duo-handoff 升 1.0.1（用户反馈修正）**：交接文档落点从 OS 临时目录改为**本项目 `.scratch/handoffs/`** 随 git 管理可追索——临时目录会被系统定期清理，历史交接无法追索（用户定则）；脱敏从建议升为红线（入库即 git 历史永久留痕）；历史交接按日期堆叠成会话史，写新交接前先核对上一份的待办清况。临时目录仅作项目不可写时的降级并标注时效。

## 1.4.0（2026-11-26）
- **新增 duo-handoff（16 件套）**：会话交接——重启 session/清上下文/换机前固化流水线局面。三段式：①交接前收尾（运行态 TaskStop+重启方法留档、临时造态清理确认、双仓 git 快照、异常产物查明形态标注授权要求）；②六节文档落 OS 临时目录不入工作区（主线状态路径引用/环境运行态时点/待办优先级/分支安全约束/suggested skills/memory 索引）；③硬规则（路径引用不复制防双源漂移、凭据 cookie PII 脱敏、git 状态以当轮命令输出为准）。与 memory 分工：durable 事实走 memory，session 局面走 handoff。首战：王者御品 11-26 全线收官交接（双后台管道收尾+cookie 事故文件 `""` 查明+六节文档）。
- **README 套件构成表补全**：补登 1.1.0 起交付但表漏登的 duo-sync、1.2.0 的 duo-summary，加 duo-handoff——套件全景 16 件与仓库实际目录对齐。

## 1.3.6（2026-11-24）
- **duo-review 升 1.0.11**：活文档回灌 2 条（chat-im/11 + entry-reorg/01 联合视觉实例）——①uni H5 视觉脚本 hash 直改导航被静默弹回（与路由状态脱 sync，无错无 toast）→ 页面导航一律 `uni.navigateTo` API，工作台类页面先冷进"我的"页等 refresh 落 setMerchant；②HBuilderX dev 多端口 200 ≠ 新 bundle → 浏览器探测前先服务端 JS grep 特征串直判，清旧实例按端口杀监听进程（cli 需 IDE 活着，匹配名勿用 'cli' 防误杀 CefClientSubProcess）。

## 1.2.2（2026-11-24）
- **duo-dispatch 升 1.0.3**：回灌 3 条简报侧教训（merchant-app-chat 工单01 实例）——同秒消息下"列表预览"断言不可稳定（GROUP BY 取行任意，预览断言只做结构）；越权用例"第三者"必须真无关方（坐席按工作台设计可读本店会话）；共享测试店铺回绑的连环雷（fixture 归属变更须全仓 grep 受影响演练，漂移 3 天 A/B 才归因）。

## 1.2.1（2026-11-20）
- **duo-review 升 1.0.2**：活文档回灌 12 条——前端验收 5 条（视觉验证全量不走样 / 「URL 不动·正文空白」即缺陷信号 / 静态证据不可替代渲染 / defineOptions 组件名对齐 KeepAlive cache / setup 抛错毒化全站 router + 漏检自认）+ 框架陷阱 3 条（EP 2.13.2 多级表头 v-for 子列 #header slot 被 patchFlag 白名单静默丢弃 → 一律 :label；structuredClone 遇 Pinia reactive Proxy 必抛 DataCloneError → JSON 序列化克隆；Fantastic-admin Transition 布局页面模板根禁止 HTML 注释——params 互切全站空白且零报错）+ 流程纪律 4 条（活文档当轮回灌不攒账——安装副本会被覆盖，本地教训不 push 即丢；控制台错误与可处理警告纳入 FAIL 判据——零 error + 零可处理 warn；「全屏页」禁 position:fixed 遮盖 layout；控件语义与原表填报口径对齐——原表 -1 对应控件调低得分）。来源：exam_web 综合研判工单03 round 2 打回与 round 3 人工修复（用户连环指正 12 项闭环）。

## 1.2.0（2026-11-20）
- **新增 duo-summary**：阶段总结——验收/打回/派工等关键节点后主动输出一屏式复盘五段（成果/流水线/风险/数据/下一步）；与 duo-status（被动看板）、duo-report（正式归档）分工明确；空窗期一句话带过不硬凑
- **duo-review / duo-dispatch 升 1.0.1**：尾部新增"收口联动"——流程走完主动跑 duo-summary，不待用户敲命令（"主动总结"的落地机制）

## 1.1.0（2026-11-20）
- **新增 duo-sync**：duo-skills 套件自身的多机迭代升级——status 三方版本巡检 / pull 拉远端刷新本机安装副本 / push 提交回灌（先 fetch 防分叉、rebase 线性、lessons 冲突双保留）；semver 纪律（回灌 patch / 新 skill minor / 破坏性 major）

## 1.0.0（2026-11-20）
- 首个正式版：13 件套（intake/reschedule/setup/dispatch/review/code-review/status/report/portfolio/adr/debt/design/ui）
- 经 merchant-subaccount feature 全程实战（12 工单、631 断言管线、4 轮打回闭环）
- 内置：HTML 验收报告 + 经验回灌自优化 + 并行拆分三层模型 + 受控 rebase + codex exec 探活 onboarding + 基准线审查 + 五风格日报 + 陷阱库 20+ 条

## 1.3.5（2026-11-24）
- **duo-review 升 1.0.10**：活文档回灌 2 条（工单08 round 1 打回实例）——①全局组件 slot 契约用前查源码（PageHeader 无 #actions，未知具名 slot 被静默丢弃，静态全绿按钮消失；工具区按钮视觉验收逐个断言真实渲染）；②Vue Router 同层级同形态动态段冲突（:batchId 与 :talkId 先注册者通吃 /talks/new，编辑路由不可达零警告；多类子路由动态段前加静态前缀段，路由验收逐条实测导航落点）。

## 1.3.4（2026-11-23）
- **duo-review 升 1.0.9**：活文档回灌 1 条（工单05 验收漏检返工实例）——统一形态类需求拆单须枚举全部呈现面（「PC 统一矩阵」漏了渲染实例页，工作台≠唯一呈现点，拆单前 grep 全部呈现组件逐一入范围）；EP `.el-card` 自带 overflow:hidden 捕获卡头 sticky（1.0.8 布局捕获的嵌套形态）——卡片流吸顶须解锁卡片 overflow:visible；滚动检测窗口要算滚动容器 padding。

## 1.3.3（2026-11-23）
- **duo-review 升 1.0.8**：活文档回灌 1 条——Fantastic-admin 布局 `.main` overflow:hidden 捕获页内 sticky（sticky 相对最近 overflow 非 visible 祖先吸附而该容器自身不滚，真实滚动在 window → 页内吸顶永不触发；02 票起任务头吸顶潜伏失效被 06 票验收抓出）；对策：吸顶页自建滚动上下文（根容器 100vh+overflow-y:auto），滚动类交互验收必须实测 getBoundingClientRect 而非静态查样式。来源：exam_web 综合研判工单06 round 1 打回（H5 卡头吸顶不生效根因诊断）。
## 1.3.2（2026-11-21）
- **duo-summary 升 1.3.2**（用户追加反馈）——拍板项硬规则：问题一句+2-4 个可行方案（每方案一行：做法+代价/风险）+推荐标记；不允许只给"干不干"的单一问句；被否方案也要列出并写明为何不推荐。

## 1.3.1（2026-11-21）
- **duo-summary 升 1.3.1**（用户追加反馈）——全篇硬规则：任何位置提到工单号必须紧跟一句话业务说明（"商家删媒体报错修复（09）"），不允许光秃秃编号；流水线表工单列改为"编号+一句话"。

## 1.3.0（2026-11-21）
- **duo-summary 升 1.3.0**（用户拍板：汇报方式整改）——输出结构改为**硬性"先答三问"**：①刚完成了什么（业务语言，工单号/提交号只作坐标括注）②接下来自动做什么（没有就写无在飞任务）③需要你配合什么（拍板项必须在此区、每项带推荐选项）；实施细节（验收轮次/冲突合入手法/断言号）降入明细区或指向 HTML 报告，禁止在三问区堆砌。边界新增：拍板项不得埋在明细里让用户自己找。

## 1.2.7（2026-11-21）
- **duo-review 升 1.0.7**（陷阱库 +1，工单11/15 双案同根）：TP5 `input()` 无后缀默认 `type='s'`——数组入参必抛 `variable type error: array` 500；读任何可能为数组的参数必须显式 `/a`，"没写后缀"恰恰是最严的字符串强转。

## 1.2.6（2026-11-21）
- **duo-review 升 1.0.6**（陷阱库 +2，工单13/14 r1 实例）：① 测试套件动态化改造必须自造 fixture 前提——隐式依赖预置数据的断言族在"店铺无此数据"时空转（空参数被当空集放行返回成功=假绿灯）；② INSERT...SELECT 从悬空源复制静默 0 行——种子 SQL 必须末尾自验计数或改显式 VALUES。

## 1.2.5（2026-11-21）
- **duo-review 升 1.0.5**（陷阱库 +1，工单11 r2 合入实例）：受控 rebase 冲突块无脑 ours+theirs 拼接会复活"新版已替换删除"的旧行——`bash -n` 查不出、`set -u` 运行时才炸（脚本死在清理段、run-all 计数 0/0）；对策：并集按语义取舍（替换型取新版），解后必核结果摘要行完整打印，run-all 0/0 计数即中途夭折信号。

## 1.2.4（2026-11-21）
- **duo-review 升 1.0.4**（陷阱库 +2，工单11/12 验收实例）：① TP5 `post('x/a')` 无条件 `(array)` 包裹标量，json_decode 兼容分支成死代码——旧客户端 JSON 字符串姿势静默变业务拒绝；`/a` 类修复必须先取原值判类型，验收跑旧姿势正例 + A/B 基线对照；② `git checkout <branch> -- <path>` 会写入 index，后续 `checkout -- <path>` 假还原、staged 残留挡 ff 合并——临时挂载一律 `cp`，中招后 `reset HEAD` + `checkout --` 双步还原。

## 1.2.3（2026-11-20）
- **duo-portfolio 升 1.0.1**：html 模式行为升级（用户拍板）——①产物从 `temp/` 临时目录改为 **`.scratch/portfolio/portfolio-<日期>.html` 随 git 提交管理**，每次查看都归档，作为进度复盘的时序依据；②生成后自动经 Windows 侧 Chrome 打开（HKCU `App Paths\chrome.exe` 定位）；③进度视图 Feature 名必须带**中文描述**列（首票标题/spec 一句话概括业务语义）。附首份归档示例 `duo-portfolio/examples/portfolio-2026-11-20.html`（app.snsxny.com 全量 11 feature · 83 票快照）。

## 1.2.2（2026-11-20）
- **duo-dispatch 升 1.0.2 + duo-review 升 1.0.3**：trace-media 工单03 验收回灌 8 条——实施侧 4 条（演练造态必填列与字段长度前置核对 / 断言数据源的分页偏移 / 演练清理对称性——API 造态级联产物一并清 / Vue 单文件"零运行验证"通病——模板标签配对扫描入 DoD）+ 验收侧 4 条（FastAdmin operate formatter 依赖 this.table 须 .call(this) / HBuilderX cli launch web --project 静默 fallback——标记热更验服务归属 / 主仓干净 checkout 可能不可编译——rsync 补齐未提交运行依赖且排除 pages/ / vue 模板与事件绑定缺陷只有真实编译或点击才暴露——四步之④必做最小实证）。附：a873858 首推漏版本纪律，本节补记（教训：回灌 push 前过 duo-sync 纪律清单）。
