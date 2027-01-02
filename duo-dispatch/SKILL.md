---
name: duo-dispatch
description: 接收工单号并把 ready-for-agent 工单派给 codex 或 mcode 实施；含历史 reject 反馈时自动携反馈重派同一分支与 worktree
metadata:
  version: "1.6.5"
---

# 派工给 Codex / MCode 实施（duo-dispatch）

按工单号派一张已就绪工单：读票、写自包含简报、登记 claimed、建立或复用隔离 worktree、后台启动实施方（**codex** 或 **mcode** 两个通道），并以三源证据判定完成。**退出码不是完成依据。**

**机器前提**：WSL 发行版名与 node 加载方式（`. ~/.nvm/nvm.sh`）以宿主机器约定为准；文中 `Ubuntu-26.04` 为本机示例。

## 路径约定

- 编排方从当前项目根推导 `<主仓库WSL路径>`：Windows 项目根 `E:\x\y` 对应 WSL `/mnt/e/x/y`；示例 `E:\projects\my-app` 对应 `/mnt/e/projects/my-app`。
- `<仓库短名>` 是主仓库根目录名；worktree 使用 `~/duo-worktrees/<仓库短名>/<feature>-<NN>`，避免跨仓库同名碰撞。
- `<worktree目录名>` 是 `~/duo-worktrees/<仓库短名>/` 下一级目录名，即 `<feature>-<NN>`；可用第 6 步 `<worktree>` 路径的基名确认。

## 输入

- `<NN>`：两位工单号；可搭配 `<feature>` 指明工单目录，未给时从当前 feature 目录识别。
- `<实施方>`（可选，默认 `codex`）：实施通道，见下节。

## 实施方通道（`<实施方>`）

派工有 **codex** 与 **mcode** 两个实施通道：同一套流程、同一套三源核对，只有第 6 步的启动命令不同。

| 通道 | 二进制 | 额度来源 | 适用 |
|---|---|---|---|
| `codex`（默认） | `codex exec` | 上游 GLM 钥匙（5 小时 / 每周窗口，触顶即 429） | 沿用既有工单的既定通道；需要沙箱隔离时 |
| `mcode` | `mcode exec` | MiniMax 托管账号（**与 GLM 窗口无关**） | 需要与 GLM 额度解耦；codex 侧 429 频发而本票不能等；并行开两路实施 |

选通道的判据：

1. **默认 `codex`**——不特别说明时沿用 codex，不擅自改变既有工单的通道。
2. **改用 `mcode` 的三种情形**：① 上游 GLM 钥匙 5 小时窗口吃紧、codex 启动即 429，而本票不能等重置；② 要并行开两路实施（两通道分属两套额度，可各跑一路）；③ 本票简报要求实施方按仓库根 `AGENTS.md` 行事（mcode 启动即读 `AGENTS.md` 作为项目约定）。
3. **同一张票不中途换通道**：换通道＝换实施方会话。已提交的半成品仍在同一 worktree、同一分支上，换通道续跑时提示词必须写明「工作区已有上次通道的改动，先 `git status` 核对后在其基础上续做」。
4. **额度预检只对 codex 通道做**（`duo-quota pick --apply` 管的是 codex 所配的 GLM 钥匙）；mcode 通道不走这把钥匙，预检跳过，改用「启动后看退出码与日志」的常规判定。
5. **换通道不改工单契约**：DoD、分支名、报告路径、四要素、三源核对全部照旧；工单 Comments 记一笔「换通道：codex → mcode，原因 <额度/并行>」。

两个通道的能力差异（**第 6 步写命令时照此表**）：

| 能力 | codex | mcode |
|---|---|---|
| 沙箱 | `-s workspace-write` + `--add-dir` 逐个授权目录 | **无工作区沙箱**（只有权限确认策略），因此**不需要 `--add-dir`** |
| 共享 `.git` 写权限 | 靠 `--add-dir <主仓>/.git` 与 `--add-dir <主仓>/.git/worktrees/<名>` 显式授予 | 实测可直接写（无沙箱即无授权边界） |
| 权限模式 | 沙箱固定 | `--permission full`（headless 不支持 `ask`；`smart`=Auto 遇需人工确认的操作会**直接失败**而不是等待） |
| last-message | `-o <文件>`（已知收尾阶段写失败的真实故障） | `-o, --output-last-message <文件>`，**成功后才原子写** |
| stdin | 会读 stdin，**必须 `< /dev/null`**，否则后台任务挂死 | 不读 stdin（除非显式 `--input -`），无需兜底 |
| 退出码 | 0 成功；非 0 需查日志 | 0 成功 / 2 参数 / 3 配置 / 4 任务失败 / 6 超时 / 7 步数上限 / 130 中断 |
| 机器可读结果 | 无 | `--output-format json` 给 `status`（succeeded / failed / timeout / cancelled / limit_exceeded）+ `usage` + `sessionId` |
| 续跑 | `codex exec resume` | `mcode exec --session <id>` 或 `--continue` |

## 流程（顺序执行，失败即停）

### 1. 读工单

1. 定位 `.scratch/<feature>/issues/NN-*.md`；命中数不唯一或文件不存在时终止。
2. 校验工单头包含 `Status: ready-for-agent`；不满足时终止，并说明当前状态与原因。
3. 提取目标、范围、逐条验收、依赖与禁止事项，作为简报素材。
4. 检查 `## Comments` 是否含 `— REJECT（Rejects:`（与 duo-review 4b.1 同契约）。若为重派，解析累计 `Rejects: M`；状态与 reject 反馈小节计数矛盾、反馈小节缺失或无法定位时停止，不启动实施。

### 2. 生成简报

写之前按「经验索引」读「简报内容与契约」「验收方代跑命令块」「演练脚本与造数」三节。

1. 创建 `.scratch/<feature>/briefs/NN-brief.md`。
2. 简报必须自包含，至少写清：目标、范围、逐条验收标准、仓库工程约定摘要、禁区、DoD。
3. 若第 1 步识别到 reject 历史，在简报主体后附加 `## 历史反馈` 节：按时间顺序原样收录每一条 `### ... — REJECT（Rejects: ...）` 小节的标题与正文，不缩写、不改写、不省略任何修复要求；并在 DoD 中明确要求“修复全部历史反馈所列问题”。
4. DoD 必须包含：在 `duo/<feature>/<NN>` 提交，实施提交信息用 conventional commits 描述改动本身，禁止使用“置 done”等验收方归档措辞；完成报告写 `.scratch/<feature>/reports/NN-report.md`；报告含改动清单、自检证据（含必跑测试命令与结果）、偏离说明、已知遗留问题（无则写“无”）；不得纳入 `.duo-*` 运行产物（提交前 `git rm --cached --ignore-unmatch .duo-*`）；不修改无关文件；禁止 push、merge、rebase。
5. **脱敏铁律**：简报不含生产 SSH、数据库、密钥相关路径与凭据；需要环境细节时只给抽象约定或让实施方做本地预检。
6. 抽查完整简报（含历史反馈）后继续；发现敏感串立即删除后再继续。
7. **列表分页契约**：涉及会增长列表的票（枚举、权限点等天然有界列表豁免，须写明上限依据；diff 仅触及的存量未分页列表在简报「已知遗留」留档，不强制随票修），简报须逐字引用后端实现写明接口分页参数名与默认页大小（单次返回 ≤30），要求造 31 条以上做断言，并把取证标准写入验收节——四条断言（接口带分页参数且单次返回 ≤30、页面渲染行数 ≤30、分页控件或「加载更多」入口可见、第 2 页与第 1 页不重叠）与两张截图（第 1 页含分页控件、第 2 页），造数与清理对称。
8. **子代理阈值与回传格式**：写简报前的素材调研优先内联（`grep` 定位、读指定行段）；仅当主线上下文 ≥30 万且派工后同一压缩段内预计调用很多（如需通读多份长日志、跨仓盘点）时才派取证/调研子代理；实施一律交实施方（`codex` 或 `mcode`，见「实施方通道」节）。子代理回传格式统一为「结论落盘 + 定位回传」：完整结论写 `.scratch/<feature>/tmp/<名>.md`，回传只含结论要点、文件路径与行号，不贴原文。
9. **列表检索区契约**：涉及列表页、检索区、或「先选批次 / 先选模板」这类挑选业务对象的下拉的票，简报必须把下面各项定死并写进验收节（缺端点的先补后端缺口票，不得让前端一次拉全量再前端过滤）：
    - 「列 → 是否检索 → 控件 → 数据来源 → 单选 / 多选 → 排序理由」表：检索项按列的业务重要程度排序，用户最常用的查找字段排第一；禁止以 ID 作检索条件（父级范围随选择器隐式携带的不算）；
    - 每个下拉是否可检索（Element Plus `filterable`）；固定小枚举的豁免须写明上限依据；
    - 选项会增长的下拉写明远程检索端点——路径、关键字参数名、条数上限（≤30）、最小输入字数、防抖毫秒、空关键字时的默认候选来源；
    - 同字段多选的结论：支持则写请求参数形态与后端 IN 条件，不支持则写理由；
    - 交互要求：回车触发查询、查询 / 重置按钮齐全、重置与条件变化后回到第 1 页、已选值可清空；
    - 取证标准：每个检索区「默认态」「下拉检索中（已输入关键字）」两张截图，支持多选的再加「已选若干」一张，附关键字请求的参数原文。
10. **编码填写契约**：涉及让用户填写业务编码（编码 / 代号 / 标识）的表单的票，简报必须写明：新建时的自动生成规则（前缀 / 日期 / 序号，或派生方式，给出可手算的示例）、用户可改、编辑不覆盖已保存的编码、唯一键与查重文案（形如「<对象>编码已存在：<编码>」）、库层唯一索引、并发撞键转成同一句文案、前端即时查重端点（如有）、被拒后表单不关并把焦点放回编码框。取证标准：「新建打开时的自动生成编码」「重复编码被拒（表单仍打开）」两张截图。
11. **交互连贯度契约**：涉及页面 / 弹窗 / 菜单的票，简报必须按「用户任务线」写清，而不是只列字段：
    - 每个页面的任务线：从哪个菜单进入 → 查找 → 新建 / 编辑 → 保存后发生什么（弹窗关闭、列表自动刷新并能看到结果、成功提示）→ 怎么回到列表 → 删除 / 归档的确认文案（写明后果）；凡是在成功之后还要用户再做一个无意义动作的设计，一律不要；
    - 按钮排列与命名：主操作、次操作、危险操作各放在哪（照项目既有惯例并写明惯例是什么），同一个动作在列表、弹窗、详情页里叫同一个名字，操作列超过四个动作的收进「更多」；当前状态下无法执行的动作隐藏或禁用并说明原因，不留「可见可点但没反应」的按钮；
    - 菜单排列与命名：同级菜单的顺序（按业务流程或使用频次）与名称表——菜单名、页面标题、面包屑、页签四处一致；
    - 反馈约定：进行中有 loading、成功有提示、失败说人话且表单不关、焦点回到出错字段；空列表给出下一步指引；
    - 状态约定：从详情页返回后筛选条件与页码是否保留（二选一写明），切换页面不带走上一页的筛选条件；
    - 取证标准：任务线走查记录表（动作 / 预期 / 实际）+「菜单整体」「保存后回到列表看到结果」两张截图。
12. **页面职责契约**：涉及页面 / 路由 / 菜单的票，简报必须给每个页面填一行「页面 → 业务（一句话）→ 角色 → 数据来源（接口）→ 从登录起几次点击」，并守住四条：
    - 常用操作项与配置项两次点击内可达（一级导航 → 页面，侧栏分组标题不算点击）；简报发现常用项在三层以上菜单或页面内的子页面里，先写进「需编排方确认」并提出菜单调整方案，不要照着旧结构搬；
    - 列表页只放检索、表格、分页、行操作；图表、统计卡、详情面板各立页面；
    - 一个页面只做一类业务——需要两个业务的，在简报里拆成两个页面（必要时回退给编排方拆票），不在一个页面上并置两个业务区块；
    - 一个页面只服务一类角色，不按角色切换整块内容、不混放两类角色的数据；两类角色的功能是两个页面、两张票。

    取证标准：每个页面一行的职责表 + 菜单层级截图。
14. **全局组件与局部组件**：界面票的简报必须写明「哪些组件是全局组件」——全局注册表的位置（如 `src/types/components.d.ts` 的 `GlobalComponents`、`app.component(...)` 注册处）+ 本票会用到的局部组件清单（路径 + 组件名，逐个写「需要 import」）。项目规范里的「全局组件禁止 import」只对注册表里的全局组件成立，别让实施方把局部组件也当成全局的。
15. **闸门规则清单**：能写成正则的硬要求（某组件必须 import、某个状态量每个触发点都有写入、某个旧写法归零……）同时写进闸门规则清单——一行一条「路径 :: 期望（`>=N` 或 `=N`）:: 正则」，落 `.scratch/<feature>/tmp/NN-web-gate.txt`（编排方自检脚本不送进实施 worktree），把闸门命令连同清单路径写进简报；改简报同步改清单。格式见「静态闸门」节与 `scripts/web-gate.example.txt`。
16. **工单粒度上限**：写简报时估一下规模——预计改动超过约 800 行、或硬要求超过约 12 条、或含独立的状态机逻辑 → 不派，退回 `/duo-intake` 拆票（与 duo-intake 拆单粒度同一口径）；「3 个页面 + 2 个组件 + 状态机」一张票派完的规模不再出现（plan-044 工单11 实例）。
17. **交付前逐条自审**：简报固定带一节「交付前逐条自审」（首次派工与携反馈重派都带，节内文字见 §6「派工提示词模板」），DoD 要求完成报告含「逐条自审」小节与静态闸门输出。
13. **文案用语契约**：涉及界面的票，简报必须附「文案对照表」——该票会出现的每一句用户可见文案（菜单名、页面标题、面包屑、页签、按钮、表头、表单 label、占位、提示、确认框、空态、成功与报错文案，含后端返回的）一行一条：位置 / 程序化说法 / 业务说法。口径以项目术语表 / 术语词典与需求方的业务说法为准（例：本模块「新建批次」应叫「发起研判」）；拿不准的条目写进「需编排方确认」而不是让实施方现编；同一概念全表只有一个叫法。取证标准：文案核对表（位置 / 现文案 / 对照表文案 / 判定）。

### 3. 登记 claimed

1. 把工单 `Status:` 置为 `claimed`。
2. 同一行附派工时间与分支名；首次派工写 `claimed（YYYY-MM-DD HH:mm 派工，分支 duo/<feature>/<NN>）`，重派写 `claimed（YYYY-MM-DD HH:mm 重派，分支 duo/<feature>/<NN>；Rejects: M）`。
3. 不改工单其他内容；重派时不得删除或重写 `## Comments`。

### 4. 建/复用 worktree

首次派工在 WSL 侧执行增删；Windows 侧不可见 WSL 路径，不得用 Windows shell 操作 worktree 目录。

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c '. ~/.nvm/nvm.sh && git -C <主仓库WSL路径> worktree add ~/duo-worktrees/<仓库短名>/<feature>-<NN> -b duo/<feature>/<NN>'
```

分支已存在或路径已存在时停在该步，先报告冲突，不清理或复用旧现场。

重派时不得执行 `worktree add`：校验 `~/duo-worktrees/<仓库短名>/<feature>-<NN>` 已存在、其检出分支恰为 `duo/<feature>/<NN>`，且工作区除 `.duo-*` 运行产物外无未预期改动。现场缺失、分支不一致或存在未预期改动时停在该步，保留工单 `ready-for-agent` 与 Rejects 计数，报告现场状态等待人工裁决；不新建、不清理、不覆盖交付现场。

### 5. 送简报

把简报拷入 worktree 根 `.duo-brief.md`；该文件不提交，仅供本次会话读取。

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c 'cp <主仓库WSL路径>/.scratch/<feature>/briefs/NN-brief.md ~/duo-worktrees/<仓库短名>/<feature>-<NN>/.duo-brief.md'
```

### 6. 启动实施

启动前读「实施方与 Codex 沙箱」节。

**额度预检（启动前必做）**：上游 GLM 钥匙的「5 小时 / 每周使用上限」按【钥匙】计，codex 所配钥匙触顶时启动即 429 退出，而额度接口的百分比是另一口径不能当依据。执行 `node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs pick --apply`：逐钥匙活体探测并自动把 codex 切到首个可用钥匙（当前钥匙可用则不动，输出只含指纹不含 token）。退出码 0 才继续启动；退出码 2 = 全部钥匙不可用，按其打印的最早重置时刻用一次性定时（非 :00/:30）重试，期间保留 claimed / 日志 / 现场，不伪造进度。详见 duo-quota。

先创建日志文件；首次派工用 `.scratch/<feature>/logs/NN-codex.log` 与 `.duo-last-message.txt`，重派用 `NN-codex-r<M+1>.log` 与 `.duo-last-message-r<M+1>.txt` 区分历史现场。再按工单 01 定案契约原样使用以下模板；`<worktree>`、`<last-message文件>`、`<指令>`、`<日志>` 按本次派工替换：

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c '. ~/.nvm/nvm.sh && cd <worktree> && codex exec -s workspace-write --add-dir <主仓库WSL路径>/.git --add-dir <主仓库WSL路径>/.git/worktrees/<worktree目录名> -o <last-message文件> "<指令>" < /dev/null > <日志> 2>&1'
```

`codex exec` 必须带两条 `--add-dir`（完成报告落在另一仓时三条）：

1. `--add-dir <主仓库WSL路径>/.git`：授予共享主仓库 `.git` 可写权限；worktree 工作区在 WSL 本地 fs，而共享 `.git` 在主仓库。
2. `--add-dir <主仓库WSL路径>/.git/worktrees/<worktree目录名>`：授予共享 `.git` 内本 worktree 元数据目录可写权限。实测只有第一条时，普通 `git add/commit` 仍会在 `.git/worktrees/<名>/` 创建锁文件时被拒绝；两条齐备后才能正常提交。
3. `--add-dir <报告所在仓WSL路径>/.scratch`：仅当 DoD 要求的完成报告路径不在实施仓（如实施仓是后端、报告按工单体系落 App 仓 `.scratch/<feature>/reports/`）时追加；缺了它 codex 写报告 Read-only 退而写 `/tmp`，验收方须以 `/tmp` 产物核对纯增量后代落盘并在工单 Comments 注明。

**实施会话需要连本机库 / 接口时**（简报写明「本票测试需要连库」才开，没写就不开；且仅限用户已授权 codex 访问本机网络的机器）：在启动命令的 `codex exec …` 后追加「只放行本机」的网络参数——`duo-test/scripts/run-verifier.sh flags --local-network --db-docker` 会打印出来（一行一个），原样抄进启动脚本。不要用全有全无的 `network_access=true` 单独开（外网也通）。参数含义与边界见 `duo-test/references/executor-runtime.md`。

本次提示词必须是：

```text
阅读 .duo-brief.md 并执行其中全部指令，完成后按简报 DoD 提交到当前分支
```

推荐替换后的形态：

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c '. ~/.nvm/nvm.sh && cd ~/duo-worktrees/<仓库短名>/<feature>-<NN> && codex exec -s workspace-write --add-dir <主仓库WSL路径>/.git --add-dir <主仓库WSL路径>/.git/worktrees/<feature>-<NN> -o ~/duo-worktrees/<仓库短名>/<feature>-<NN>/.duo-last-message.txt "阅读 .duo-brief.md 并执行其中全部指令，完成后按简报 DoD 提交到当前分支" < /dev/null > <主仓库WSL路径>/.scratch/<feature>/logs/NN-codex.log 2>&1'
```

示例：`<主仓库WSL路径>`=`/mnt/e/projects/my-app`、`<仓库短名>`=`my-app`。

**mcode 通道的启动模板**（`<实施方>` = `mcode` 时用这一段，替换上面 codex 那一段）：

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c '. ~/.nvm/nvm.sh && cd <worktree> && mcode exec --cwd <worktree> --permission full --prompt-mode coding --model minimax/MiniMax-M4 --output-format json -o <last-message文件> "<指令>" > <日志> 2>&1'
```

与 codex 模板的硬差异（照抄会踩坑的四处）：

1. **不加 `--add-dir`**：mcode 没有工作区沙箱，共享 `.git` 与 worktree 元数据目录天然可写。2026-12-28 隔离仓库实测：worktree 内 `git commit` 成功落到共享 `.git/worktrees/<名>`，分支指针随之前移（`git worktree list` 可见）。
2. **`--permission full` 而非 `smart`**：headless 没有人工确认界面，`--permission ask` 直接被拒；`smart`（=TUI Auto）遇到需升级确认的操作会**以运行时错误结束**而不是等待——派工要的是无人值守跑完，故用 `full`，风险由「隔离 worktree + 简报禁区 + 静态闸门 + 验收双轴」四道闸承担。
3. **`--prompt-mode coding`**：选编程任务系统指令（默认 `tui` 是终端通用指令）。
4. **不加 `< /dev/null`**：mcode 不读 stdin（除非显式 `--input -`）；但 **stdout/stderr 仍必须裸重定向到日志、不接管道**。

`--output-format json` 让 stdout 是一行 `exec.result` JSON，含 `status` / `usage` / `durationMs` / `model` / `sessionId` / `runId`；`sessionId` 是续跑抓手（`mcode exec --session <id> --cwd <worktree> "<续跑提示>"`）。诊断信息走 stderr，同进日志。

**推荐：用通道无关的启动器脚本**（v1.6.0 新增）。把「启动实施」这一段收敛到技能自带的脚本，各工作线的派工脚本只换 `--impl`：

```bash
bash <技能目录>/duo-dispatch/scripts/dispatch-runner.sh \
  --impl mcode \
  --worktree <worktree> \
  --log <日志> \
  --last-message <last-message文件> \
  --prompt "阅读 .duo-brief.md 并执行其中全部指令，完成后按简报 DoD 提交到当前分支"
```

`--impl codex` 时脚本按 §6 模板自行补齐 `--add-dir`——用 `git rev-parse --git-common-dir` 与 `--git-dir` 向 git 问真实路径（子模块仓的 worktree gitdir 在 `主仓/.git/modules/<子模块>/worktrees/<名>`，非子模块仓在 `主仓/.git/worktrees/<名>`），不再由调用方手拼，也就不会踩「bwrap 对不存在的 bind 源整体降级」的坑。脚本自己管裸重定向与退出码透传，并另写 `<日志>.result.json`（mcode 通道为 `exec.result` 结构化结果，codex 通道为 `{impl, exit_code}` 摘要）。调用方不要在脚本外再包管道，否则会盖掉退出码。

**mcode 通道的模型与档位**：`--model <provider/model>` 只覆盖本次运行，`--effort <档位>` 只覆盖本次思考强度（档位须是所选模型支持的，否则启动前即以非零退出码报错）。本机 `~/.minimax/config.yaml` 已配置的模型：

| 模型 id | 上下文 | 输出 | 思考档位 | 建议用途 |
|---|---|---|---|---|
| `minimax/MiniMax-M4` | 400K（可选 1M，标 higher usage） | 128K | low / medium / high / xhigh / max / default | **编码派工首选**——reasoning + tool_call 均开，复杂票更稳 |
| `minimax/MiniMax-M3.1-Flash` | 400K（可选 1M） | 128K | 同上 | 默认模型；额度更省，适合窄修复与机械改动 |
| `minimax/MiniMax-M3` | 400K | 128K | 同上 | 旧版兜底 |
| `minimax/DeepSeek-Flash` | 400K | 128K | 同上 | 备用 |

派工默认给 `minimax/MiniMax-M4`；窄修复轮次可降到 Flash 省额度。**换模型只改本次运行，不写回会话**——续跑（`--session` / `--continue`）时若不指定 `--model`，沿用会话原有模型。

**人工介入时的权限模式速查**（派工途中需要 TUI 接手时）：TUI 用 `Alt+M` 循环切换 Ask / Auto / Full access，或 `/permission ask|auto|full` 与 `/permission status`；Headless 用 `--permission smart|full|off`（`smart` = TUI 的 Auto，`ask` 在 headless 直接被拒）。TUI 里要用到工作区外的目录（如共享 `.git`）时用 `/add-dir <path>` 增加可读写目录——这是 codex `--add-dir` 在 mcode 侧的对应物。

**派工提示词模板 · 「交付前逐条自审」节（v1.5.0，首次派工与携反馈重派都带）**：提示词仍是上面一句；自审要求写进简报，固定一节，实施方照做。简报里原文如下（尖括号处按本票替换）：

```text
### 交付前逐条自审

- 写代码之前，先把本简报每条硬要求（含「历史反馈」各条）的修改计划列出来：改哪个文件、怎么改。
- 提交之前逐条自审：对简报硬要求与历史反馈逐条在源码里找落点，把「文件:行 + 该行原文」写进完成报告的「逐条自审」小节；任何一条找不到落点，先改代码再往下写。
- 自检结论只能来自你实际运行的命令输出；没有运行过的不要写成「已验证」，量测、计数类结论附上可复跑的命令。
- 验收前会先跑零 token 静态闸门，过不了直接打回。你提交前自己先跑，输出原样贴进报告（退出码必须是 0）：

  node <技能目录>/duo-dispatch/scripts/web-gate.mjs --worktree "$PWD" --base <基线提交> --rules <规则清单路径>
```

完成检测（§7）与验收（duo-review）时核对：报告的「逐条自审」小节逐条有「文件:行 + 原文」，闸门输出块在报告里且结论行是 PASS；缺任一样按未完成 / 不通过处理。

长任务后台运行的正确姿势（2026-11-23 Windows 宿主实例）：**不要在 `bash -c` 引号内加 ` &`**——wsl.exe 返回即 WSL 会话结束，后台任务被杀（日志文件不创建、无产物，且 `pgrep -fc "codex exec"` 会匹配到残留 bash 造成"在跑"假象）。应使用 Claude Bash 工具的 `run_in_background=true` 启动整条 wsl.exe 命令（引号内不加 `&`），由工具后台化并保活 wsl.exe；启动后 30 秒内核验真实二进制进程（`ps aux | grep "codex exec" | grep -v grep`）与日志文件已创建且有内容。启动后记录基线提交、日志路径与 `-o` 路径。

**执行铁律**：

1. `< /dev/null` 必须存在；Codex 会读 stdin，缺省会让后台任务挂死。
2. stdout/stderr 必须裸重定向到日志；禁止任何管道（`tail`、`grep`、`tee` 等）。
3. 重定向必须位于 `bash -c` 引号内；`< /dev/null`、`> 日志`、`2>&1` 都不得写在 Windows 侧执行段。

**读取规范**：启动与核验命令含多行或引号嵌套时先落盘脚本再执行；后台任务输出只看 `tail -n` 与 `grep -c`，不整读 codex 日志。

### 7. 完成检测

等待任务结束或到达工单约定的超时后，逐项核对三源：

1. `-o` 指定的 last-message 文件存在。
2. worktree 分支 diff 非空（以派工前记录的基线提交为对比起点）。
3. worktree 内 `.scratch/<feature>/reports/NN-report.md` 存在，并含改动清单、自检证据、偏离说明、已知遗留问题四要素。

三项齐备才可进入验收；缺任何一项都视为未完成。退出码、last-message 中的自述成功、“报告说已完成”，都不能单独作为完成依据。

**mcode 通道的补充读数**：启动器另写 `<日志>.result.json`，内含 `exec.result` 的 `status` / `usage` / `durationMs` / `sessionId`。用法：`status` 必须是 `succeeded`（`failed` / `timeout` / `cancelled` / `limit_exceeded` 一律按未完成处理）；`usage.totalTokens` 用于记额度消耗；`sessionId` 留给续跑。**它同样不能单独作为完成依据**——与退出码、last-message 自述同级，只是多一条可交叉印证的读数。

**三源核对的读取规范**：last-message 直接读（≤1KB）；分支改动用 `git diff --stat`，需要细看再 `git log --format=%s -n 5`；报告四要素用 `grep -c` 逐项计数；codex 日志只在 last-message 缺失时 `tail -n 30`，不得为确认完成而整读。

**盲写交付冒烟门禁（2026-12-01 实例）**：交付物含实施方沙箱无法执行的脚本（禁 docker / localhost / 解释器）时，三源齐备后**先原样跑到第 1 个产物落盘**（如两遍式 diff 的 `MODE=baseline` 到首个快照）；首败则把真实报错原文作为续跑提示回传同一 worktree（「继续执行 .duo-brief.md：编排方冒烟报错如下 <原文>，修复后按 DoD 追加提交」，禁止 amend），最多 2 轮，每次结果记工单 Comments「编排方冒烟」不计 Rejects；能出产物后才进 `/duo-review`。

**已知环境故障（2026-11-24 实例，连续两轮复现）**：codex exec 退出阶段写 `-o` last-message 文件报 `No such file or directory`（疑似实施方按 DoD「.duo-* 不入库」清理 untracked 文件所致），任务以退出码 1 结束但实施完备。处置：`-o` 文件缺失而其余两项齐备时，**以日志文件末尾 stdout 中的 codex 最终完成自述作为 last-message 等价证据**（日志裸重定向含全部输出），在验收归档中如实注明该现场备注；不得仅因 `-o` 缺失判未完成，也不得据此忽略其余两项的实质核验。

## 静态闸门（零 token：验收前、实施方提交前都跑）

脚本 `scripts/web-gate.mjs`（node ≥18，零依赖；现为 Vue + Element Plus 前端项目版，其它前端栈时组件来源一项自然为空、只用规则与卫生两样）。闸门不过直接打回，不起取证会话、不进四步验收——把闸门输出原文贴进打回反馈。

```bash
node <技能目录>/duo-dispatch/scripts/web-gate.mjs --worktree <仓库目录> --base <基线提交> [--rules <规则文件>] [--paths a.vue,b.vue] [--allow A,B]
```

退出码：0 通过；1 不通过（逐条列出失败点）；2 用法或环境错误。不给 `--paths` 时只查「<基线> → 工作区」之间改动到的 `.vue` 文件；`--allow` 列出不当作组件解析的名字。**退出码看脚本本身，不接管道**（`脚本 | tail` 会把退出码盖成 0）。

查三样：

1. **组件来源**：改动到的 `.vue` 里，模板用到的每个组件都要有来源——本文件 `import` / 本文件定义 / 全局组件注册表（`components.d.ts` 的 `GlobalComponents`、`app.component(...)`）/ Element Plus（`El` 前缀）/ 图标包。由来：模板里用了没 import 的组件，编译、lint、vite transform 全过，浏览器里整块不渲染，两个审查轴与 20 条离线断言都没发现（plan-044 工单11 round 1，2026-12-04）。
2. **规则清单**：`--rules <文件>`，一行一条「路径 :: 期望 :: 正则」，期望写 `>=N` 或 `=N`（文件里该正则的命中数）。把简报里能脚本化的硬要求列进来（某组件必须 import、某个状态量每个触发点都有写入、某个旧写法归零），**改简报同步改清单**；清单放编排方的 `.scratch/<feature>/tmp/`，不送进实施 worktree。示例见 `scripts/web-gate.example.txt`。
3. **卫生**：`git diff --check <基线>`；新增行里的 `console.log` / `debugger`。

规则有误报时以人工判读为准，并把该规则从清单里去掉；闸门只拦「能写成脚本」的硬要求，替不了真浏览器冒烟与双轴审查。

## 故障与边界

- **启动失败**：保留工单 claimed、日志与已建现场，报告失败点、命令、日志路径和可见错误；停在该步，不伪造完成报告。
- **启动即 429（上游额度）**：日志出现 `exceeded retry limit, last status: 429` 且首条请求即失败 = codex 所配钥匙触顶，不是实施失败。处置：日志改名 `NN-codex-attempt<N>-429.log` 留档 → `duo-quota pick --apply` 切钥匙 → **同一 worktree、同一分支**重新启动（提示词不变；worktree 已有半成品改动时改用续跑口径「继续执行 .duo-brief.md，先 git status 查看已有改动，接着未提交改动继续完成并按 DoD 提交」）；全部钥匙不可用时按最早重置时刻排一次性定时重试。每次尝试时刻与根因记进工单 Comments，不改 Status、不计 Rejects。
- **重派现场缺失或不洁**：保留工单 `ready-for-agent` 与 Rejects 计数，保留分支、worktree、历史简报与日志；报告缺失/冲突项，不重建现场、不删除历史反馈。
- **超时**：按约定停止等待并报告超时、已流逝时长、日志/last-message/diff/报告当前状态；不猜测成功，不删除现场，等人工裁决。
- **空 diff**：报告三源核对结果与 last-message 摘要，判定未完成；不补写报告、不改动实施产物、不进入验收。
- **报告缺失或四要素不齐**：按未完成处理；可把事实状态写回工单 Comments，但不把 Status 改为 done。
- **mcode 通道启动即失败**：退出码 2 = 参数错、3 = 配置错、4 = 任务失败、6 = 超时、7 = 步数上限、130 = 被中断。处置按 `<日志>.result.json` 的 `status` 分诊：`limit_exceeded` 放宽 `--max-steps` 同 worktree 同分支续跑；`timeout` 加 `--timeout` 续跑；配置错（3）先 `mcode --version` 与 `mcode exec --help` 核参数名，不动工单 Status、不计 Rejects。
- **mcode 通道权限相关失败**：headless 不支持 `ask`；`--permission smart` 遇到需人工确认的操作会直接报错而非等待——派工场景一律用 `--permission full`。若日志出现「需要 TUI 或 ACP」的运行时错误（Session 里有待处理问卷或权限请求），改用 `mcode exec --session <id> --cwd <worktree> "<续跑提示>"` 前先在 TUI 里处理掉，不要在 headless 里反复重试。
- **mcode 通道登录态失效**：报配置错（退出码 3）或鉴权失败时，先让用户在自己的终端跑 `mcode login`；派工方不代持凭据、不把 key 写进简报或日志。

## 经验索引（条目在 `references/lessons.md`，按步骤只读对应小节）

读取命令——把节名换掉即可，只打印该小节（技能目录即调用时给出的 Base directory）。模式直接写在规则里、不引用 `$0`：技能带参调用时 `$数字` 会被入参整体替换，写 `$0==s` 的老写法照抄即错。

```bash
awk '/^## 简报内容与契约$/{f=1;print;next} f && /^## /{exit} f' <技能目录>/references/lessons.md
```

| 何时读 | 读哪一节 |
|---|---|
| 写简报（§2）之前 | 简报内容与契约 |
| 写「列表检索区契约」「编码填写契约」「交互连贯度契约」「页面职责契约」「文案用语契约」时 | 简报内容与契约 |
| 写「全局组件与局部组件」「闸门规则清单」「交付前逐条自审」节、跑静态闸门时 | 简报内容与契约 |
| 写「验收方代跑命令块」时 | 验收方代跑命令块 |
| 写演练脚本参考实现与 fixture 说明时 | 演练脚本与造数 |
| §6 启动实施前后 | 实施方与 Codex 沙箱 |
| 派工前选通道、mcode 通道启动前后、换通道续跑 | 实施方通道：mcode 与 codex |
| 写「环境教训」节时 | 环境与部署 |
| 连派多票、登记与提交时 | 并行与流水线 |

## 收口联动（v1.0.1）

派工启动（codex 后台跑起、claimed 登记提交）后，**主动执行 `/duo-summary`** 给出当前流水线全景（在实施/待派/阻塞链），多票连派合并一次总结；与验收节点总结同理，不待用户敲命令。

- **每票换会话**：验收收口后的换会话规则见 duo-review 收口联动节。派工启动后等待实施期间，主线只做低上下文占用的整理类工作；不在同一会话里连做「验收 A → 派工 B → 验收 B → 派工 C」多轮。
- **能不能换会话（必答）**：收口时给用户的摘要最后，按 duo-brief「能不能换会话」给一行明确结论（`现在可以 clear` / `先别 clear：等 …`）。
