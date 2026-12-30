---
name: duo-quota
description: GLM Coding Plan 多钥匙额度池——逐钥匙活体探测「5 小时 / 每周使用上限」、按优先级自动把 codex 切到可用钥匙（pick --apply）、账号全部额度维度剩余量与重置时刻（⚠⛔ 预警）、主线 Claude Code 自身 token 消耗的本地 transcript 统计（usage）、Claude Code 状态栏常驻显示「本会话上下文 · 今日消耗 · GLM 在用钥匙及其账号 5h/周 窗口百分比 / 触顶钥匙」（statusline --install，零 token）、全部触顶时给最早重置时刻与一次性定时参数；token 只出 sha256 指纹永不回显。当 codex 启动即 429 / 额度触顶 / 要查看或切换 GLM 钥匙 / 问主线烧了多少 token / 想在状态栏盯住余量时使用，派工前由 duo-dispatch 自动调用。
metadata:
  version: "1.4.1"
---

# GLM 多钥匙额度池（duo-quota）

把「codex 启动即 429」从人工猜额度变成一条命令：**逐钥匙活体探测 → 自动切到可用钥匙 → 全部触顶时给出最早重置时刻与定时参数**。核心脚本 `scripts/glm-quota.mjs`（零依赖，node ≥18），用法全文见 `scripts/USAGE.txt`。

```bash
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs status --probe      # 看全部钥匙：逐钥匙活体探测 + 每账号全部额度维度（剩余量/重置时刻/⚠⛔）
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs pick   --apply      # 派工前：探测 + 自动切 codex（退出码 2 = 全部不可用）
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs switch --to <label> # 手动切到指定钥匙
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs usage [--days 3]    # 主线 Claude Code 自己烧了多少：本地 transcript 统计（零远端请求；含主线 / 子代理均上下文）
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs statusline --install --cron  # 一次性：装 Claude Code 状态栏（上下文 · 今日消耗 · GLM 钥匙状态）+ 每 10 分钟刷快照
```

## 输入

- `<status|pick|switch|usage|statusline>`：缺省 `status`；参数与退出码以 `scripts/USAGE.txt` 为准（`--json` 供编排方机读，`--refresh` 忽略「已触顶未重置」缓存）。

## 钥匙池文件（首次必建，永不入 git）

`~/.config/duo/glm-keys.toml`——目录 700、文件 600；每把钥匙一段，`account` 填**真实账号**（同账号多把钥匙填相同值，脚本按用量接口实测提示错配）：

```toml
# ⚠ 含凭据：chmod 600，永不入 git，永不 cat/echo/贴入任何输出
[[keys]]
label = "团队-A"            # 唯一标识，switch --to 用它
account = "team"            # 真实账号标签（同账号多把钥匙填相同值）
token = "<钥匙>"            # 只在这里与目标配置文件中出现
priority = 1                # 数字小者优先
note = "备注"

[[keys]]
label = "个人"
account = "personal"
token = "<钥匙>"
priority = 2
```

```bash
mkdir -p -m 700 ~/.config/duo && chmod 600 ~/.config/duo/glm-keys.toml
```

## 三处鉴权位置（脚本只改这些，切换前备份 `*.duo-quota.bak`）

| 端 | 位置 | 说明 |
|---|---|---|
| codex | `~/.codex/config.toml` 的 `experimental_bearer_token` 行 | `pick --apply` / `switch` 的缺省目标；`model` 与 `base_url` 同文件 |
| Claude Code | `~/.claude/settings.json` → `env.ANTHROPIC_AUTH_TOKEN` | `--tool claude` 才改；**重启会话才生效，须用户明确要求** |
| Claude Code | `~/.zshrc` 的 `ANTHROPIC_AUTH_TOKEN=` 行 | 同上 |

## 事实依据（2026-12-01 四钥匙两账号实测，设计围绕这些事实）

1. **上限按【钥匙】执行，不按账号**：同账号下一把钥匙触顶、另一把照常 200。所以**逐钥匙探测，禁止按 account 去重**——早期按账号去重的版本探到第一把可用就停，codex 却继续用着触顶的那把，第四次启动仍 429。
2. **活体探测是唯一事实源**：对 codex 实际使用的端点（`base_url` + `/responses`）发一条 `max_output_tokens: 16` 的极小请求；200 = 可用，429 响应体含「已达到 5 小时使用上限，YYYY-MM-DD HH:mm:ss 后可继续使用」或「每周/每月使用上限」——**重置时刻只在 429 响应体里**。
3. **额度接口给账号级汇总，计量维度随套餐**：`GET /api/monitor/usage/quota/limit` 的 `limits[]` 有三种 `type`——团队 max 套餐是 `CREDIT_LIMIT`（额度点，带 `usage / currentValue / remaining` 绝对值，5 小时窗 + 周窗），个人 max 套餐是 `TOKENS_LIMIT`（只有 `percentage`，5 小时窗 + 周窗），`TIME_LIMIT` 是 MCP 月度次数。status 全部维度原样带出，≥80% 标 ⚠、≥100% 标 ⛔。**账号汇总 100% 时同账号仍可能有钥匙可用**（按成员/钥匙分摊执行，实测：团队账号周额度点 140,041/140,000 已满，团队-A 照常 200 而同账号另一把被「每周/每月使用上限」拒绝）——百分比是预警信号，可用性仍只认活体探测。
4. **用量接口按账号聚合，分模型认 `modelDataList[].tokensUsage`**：`GET /api/monitor/usage/model-usage?startTime&endTime` 对同账号的钥匙返回完全一致的调用数 / token 数——status 据此提示「标签错配」；`totalUsage.*` 与 `modelDataList[].tokensUsage` 的逐小时求和都是 24 小时窗口，请求头是 `Authorization: <raw token>`（无 Bearer 前缀）。`modelDataList[].totalTokens` / `modelSummaryList[].totalTokens` 不是 24 小时口径，不能和窗口合计放同一行。
5. **上限形态**：按钥匙的「5 小时使用上限」与「每周/每月使用上限」并存，周上限的重置时刻可能在数天后；全部不可用时 `pick` 退出码 2 并打印最早重置时刻与 `M H D Mon *` 一次性定时参数（重置后 2 分钟，避开 :00/:30）。

## 监听主线（Claude Code 自身）的消耗

主线架构师会话是最大的 token 消耗源，更是额度点的大头（2026-12-01 实测：本机当日 1.55 亿输入 token，主线一个会话占 6309 万，缓存命中 97%——成本 ≈ 上下文体积 × 轮数）。2026-12-04 盘点（近 8 天，本地 transcript）：17,762 次响应、输入 37.3 亿 token（缓存命中 98.4%）；主线 ：子代理输入 = 29.0 亿 ：8.4 亿，主线每次请求平均带 29 万 token 上下文、子代理 10.7 万；最大的一个会话跑 2.5 天、5,331 次响应、压缩 21 次；4 个会话占约九成输入；触顶报错 71 次（64 次五小时上限、7 次周上限）。GLM 侧查不到「这一把钥匙还剩多少」（额度接口只有账号汇总），所以分三层：

1. **账号余量**：`status` 看每个账号全部维度的剩余量与重置时刻（⛔/⚠ 标记）；派工前 `pick --apply` 逐钥匙确认。Claude Code 实际走哪把钥匙——实测推断：`~/.claude/settings.json` 的钥匙已周触顶（5.4 与 flash 均 429）而本会话照常运行 ⇒ 生效的是 `~/.zshrc` 的 env 值（shell env 优先，settings.json 的 `env` 同名键不覆盖）；要看会话真正在用哪把，以 `status` 的「claude(env)」列为准。
2. **主线已烧多少**：`usage [--days N]` 扫本地 transcript（`~/.claude/projects/**/*.jsonl`，含子代理），按 message.id 去重后汇总到日 / 模型 / 会话，给出输入总量、缓存命中率、主线:子代理占比，以及「主线均上下文K」「子代理均上下文K」两列（v1.3.0：每次请求平均带多少上下文 = 该侧输入 ÷ 该侧请求数；主线这一列是水位与每步成本的直接读数，目标从 29 万降到 15 万以内）——零远端请求、零 token。缓存命中率低或主线占比接近 100% 就是「上下文太肥、重活没下放」的信号。
   **额度点归因（2026-12-04 实测）**：把当天两个额度窗口的额度点消耗与逐小时用量联立反推——GLM-5.4 约 4～6 千 token 折 1 点，Flash 每个 token 便宜一个数量级以上；账号流水上 codex（Flash）占 87% 的 token，折成额度点却是主线（GLM-5.4）约占 65%～96%（约九成）；一个 5 小时窗约够主线走 700～1000 步（官方折算公式未公开，由当天两个额度窗口反推）。判断「谁烧的」看额度点，不看 token 流水。
3. **少烧的架构规则（硬规则，2026-12-04 用户同意；比监听更根本）**：
   - **水位 18 万**：主线上下文到 18 万、或已经压缩过一次 → 先 `/duo-handoff` 交接，换新会话再干活（duo-review「主线成本闸门」；水位用状态栏 `ctx` 条盯）；
   - **每票换会话**：每张工单收口后换会话（duo-review / duo-dispatch 收口联动）；
   - **索引只留钩子**：MEMORY.md 索引每条只留一句钩子，超长条目的内容迁入各自记忆文件按需读——索引每次请求都在上下文里；
   - **关零调用插件**：按本地 transcript 统计各 MCP / 插件的调用次数，统计期内零调用的从主线停用（插件清单每次请求都占上下文；保留哪些按项目定，可逆）；
   - **推理档位 high**：主线推理档位 max → high（用户级 `~/.claude/settings.json` 的 `effortLevel` 是默认档、`maxEffortLevel` 是上限）；裁决类步骤允许临时调高，写进交接文档；
   - **重活下放**：通读长日志 / 跨仓盘点一律派子代理，回传只要「结论落盘 + 定位回传」；验收、审查主张的核实交 codex 独立会话，在线取证交全新上下文的子代理，主线只读 ≤40 行摘要卡、不读大文件、不操作浏览器。

## Claude Code 状态栏（常驻监听，零 token）

`statusline --install --cron` 一次性安装后，Claude Code 底部常驻一行，每条消息后自动刷新：

```text
glm-5.4 │ 📁app │ ctx ███░░░░░░░ 26% 135k/512k │ 会话 7049万入·46万出·626次 缓存97% │ 今日 1.62亿入·1366次 主线99% │ 🔑claude:个人 5h35%·周7% codex:团队-A 账号合计5h0%·周⛔100% │ 团队-B⛔5h→23:16 个人-2⛔周→12-06 22:08 │ ⏱21:08
```

- **版式**：青色 ` │ ` 分段，顺序固定——模型 · 📁目录 · `ctx` 进度条 · 会话消耗 · 今日消耗 · 🔑钥匙（在用钥匙 + 账号窗口百分比）· ⛔触顶钥匙 · 账号预警（仅无在用钥匙的账号）· ⏱快照时刻；一眼看两处就够：`ctx` 条（主线水位）与 🔑 段（钥匙谁在用、窗口烧到哪、谁被卡）。
- **🔑 段三层，以钥匙为准、账号为辅**：① `claude:` / `codex:` = 当前在用的钥匙（claude 按本进程 env 钥匙指纹对钥匙池，codex 取快照 `quota.codex`），`✓` 来自带 `--probe` 的快照、`⛔` 来自探测缓存；**钥匙后紧跟所在账号的 `5h x%·周 x%`**（需求方 2026-12-01 要求直接列出）——这是账号级窗口百分比，挂在钥匙后只为定位「这把钥匙吃的是哪个账号的窗口」，≥80% 标 ⚠ 黄、100% 标 ⛔ 红；**账号下有多把钥匙时前缀「账号合计」**：`quota/limit` 对同账号的每把钥匙返回完全相同的合计（2026-12-01 实测：团队账号两把钥匙都是 5h 0/28,000、周 140,041/140,000），控制台按钥匙拆分的数字接口不提供（`model-usage` / `tool-usage` 同样只有账号合计、模型接口也不带 rate-limit 响应头），所以多钥匙账号的百分比**不是这把钥匙自己的窗口**，别把别的钥匙烧掉的额度算到在用钥匙头上；② 其余**已触顶**的钥匙单列一段（红字 + 哪个窗口 + 重置时刻，当天只给 `HH:MM`），健康的不占位；③ 「账号 …」是账号级 ⚠/⛔ 暗色附注，**只列没有在用钥匙的账号**（在用钥匙的已挂在 ①）——**额度接口按账号聚合、上限按钥匙执行**，账号周 100% ≠ 该账号下每把钥匙都被拒（实例：同一账号下周额度点 140,041/140,000，一把钥匙被拒、另一把仍 200，于是 `codex:团队-A 账号合计5h0%·周⛔100%` 时 codex 照常可用），可用性只看 ①② 的 ✓/⛔。
- **数据来源全部本地**：上下文取自 Claude Code 传给脚本的 stdin（`context_window.*`，老版本无此字段时读 transcript 尾部兜底）；会话 / 今日消耗与 GLM 钥匙状态取自快照 `~/.config/duo/quota-snapshot.json`（`quota-snapshot.mjs` = `status --json` + 探测缓存（只带当前钥匙池指纹）+ 今日 transcript 统计，不含 token）。
- **刷新机制双保险**：crontab `3-59/10` 每 10 分钟刷快照（不带 `--probe`，零远端请求；✓/⛔ 靠 `status --probe` / `pick --apply` 写下的探测缓存，派工前 pick 一次即刷新）；状态栏发现快照超过 10 分钟也会后台拉起一次刷新（detached，不受状态栏脚本被取消影响；锁文件防并发），所以没装 cron 的机器也能用，只是首次渲染先显示「⏱快照生成中」。
- **读法**：`ctx` 条 ≥60% 黄、≥85% 红（分母取 Claude Code 的 `context_window_size`）；`主线99%` = 全机今日输入里主线会话占比，接近 100% 说明重活没下放；在用钥匙后面**没有标记** = 快照里没有它的探测证据（既没探到可用也没缓存触顶），不是异常。
- **安装只改两处**：`~/.claude/settings.json` 新增 `statusLine` 键（`command=bash <安装副本>/statusline.sh`，不依赖 x 位；首次安装前备份 `settings.json.duo-statusline.bak`，600；其余键原样回写、不打印内容）与 crontab 追加一行（同样 `bash` 调入口、带 `# duo-quota: quota-snapshot` 标记，`--uninstall --cron` 对称移除）。Claude Code 保存 settings 即自动重载，无需重启；workspace 未信任时状态栏保持空白。
- **刷新也不依赖执行位**：状态栏发现快照过期时用当前 Node 显式跑 `quota-snapshot.mjs`，后台仍是 detached 新进程组；子进程启动失败挂上 `error` 监听后只跳过，本次继续用旧快照 / 首次显示「⏱快照生成中」。
- 脚本必须退出码 0 且有输出，否则 Claude Code 把状态栏置空——渲染逻辑整体 try/catch 兜底为一行黄字；`COLUMNS` < 150 自动紧凑（去掉目录 / 今日 / 账号预警段）。

## 与 duo-dispatch 联动

- **派工前**：`pick --apply` 作额度预检，退出码 0 才启动 codex；退出码 2 则按打印的重置时刻排一次性定时重试，期间保留 claimed / 日志 / 现场。
- **运行中 429**：codex 日志出现 `exceeded retry limit, last status: 429` → 日志改名 `NN-codex-attempt<N>-429.log` 留档 → `pick --apply` 换钥匙 → **同一 worktree、同一分支**重新启动；worktree 已有半成品改动时用续跑提示词「继续执行 .duo-brief.md，先 git status 查看已有改动，接着未提交改动继续完成并按 DoD 提交」。不新建 worktree、不改 Status、不计 Rejects；每次尝试时刻与根因记进工单 Comments。
- **启动前防双实例**：`pgrep -fc "codex exec"` 会把 `bash -c` 包装进程算进去产生假阳性，以 `ps -eo pid,etime,args | grep "codex exec" | grep -v grep` 看到 `@openai/codex` 真实二进制为准；启动 30–45 秒后核验「真实进程在 + 日志在增长 + `grep -c "Too Many Requests"` 为 0」（日志里裸出现的数字 429 多半是 `cat -n` 转储的行号，以 `Too Many Requests` / `^ERROR` 计数为准）。

## 铁律

- token 值只存在于钥匙池文件与目标配置文件；**任何输出、提交、工单、简报、报告、记忆只允许 sha256 前 8 位指纹**（脚本 `scrub` 兜底）。
- 钥匙池文件永不入 git（本仓为公开仓）；SKILL.md / CHANGELOG / 提交信息只写路径与形态。
- `--tool claude` 的切换改的是 Claude Code 自身配置且需重启会话生效，**须用户明确要求**，不作为自动联动的一部分。
- 全部钥匙不可用时不伪造进度：退出码 2，保留现场，排定时重试。
- 探测缓存只缓存「已触顶且未到重置时刻」的结果；可用状态每次重探（上限随时可能触顶）。

## 常见陷阱与对策（活文档——每轮回灌在此追加）

- **按账号去重探测导致换钥匙无效**（pc-merchant-trace 工单01 实例）/ 钥匙池 `account` 标签按需求方口述填写，实测两把「团队」钥匙并不在同一账号，去重后探到的是另一把钥匙 / 上限按钥匙计，探测与选择都以钥匙（指纹）为单位；`account` 只用于用量 / 档位的展示分组与错配提示。
- **额度百分比与 429 对不上** / 接口 5 小时窗口 8% 却 429「已达到 5 小时使用上限」，重置时刻也不是窗口的 nextResetTime / 两套口径；可用性只认活体探测，百分比只在 status 作参考列。
- **只认 `TOKENS_LIMIT` 会漏掉真正的计量维度**（2026-12-01 实例）/ 首版 `quota()` 只过滤 TOKENS_LIMIT，团队 max 账号显示「无 token 窗口」，实际它的周额度点 `CREDIT_LIMIT` 已 140,041/140,000 = 100%——这正是同账号一把钥匙被「每周/每月使用上限」拒绝的原因 / `limits[]` 全部 `type` 原样带出，有 `usage/currentValue/remaining` 的显示绝对值，没有的才只显示百分比。
- **钥匙池文件头注释里的 `[[keys]]` 字样会被正则当成段首** / 临时诊断脚本用 `matchAll(/\[\[keys\]\]([\s\S]*?)/)` 切段，第一段是注释到首个真段之间的空内容，`token` 为 undefined 直接炸 crypto / 正式脚本按行解析并跳过 `#` 行不受影响；临时脚本切段后必须 `.filter(k => k.token)`。
- **zsh glob 中断整行** / 诊断命令末尾带 `~/.codex/config.toml.*` 之类无匹配 glob 时 zsh 报 `no matches found` 并中止整行，后面的 echo 被吞 / 诊断脚本用 bash 或去掉 glob。
- **`--json` 模式下提示文案混进 stdout 会让下游 `JSON.parse` 炸** / 钥匙池权限提示原来走 `out()` 进 stdout，`quota-snapshot.mjs` 一碰到「提示：钥匙池文件权限」就解析失败 / `--json` 时一切提示走 stderr，stdout 只许是纯 JSON。
- **状态栏 stdin 契约以官方文档为准，不信记忆** / 2.1.278 的 `context_window` 是顶层对象（`current_usage` 可能是数字也可能是 usage 对象），`prompt_cache.hit_ratio` 可直取；脚本退出码非 0 或无输出 Claude Code 直接把状态栏置空，且新更新触发时会取消仍在跑的脚本 / 渲染整体 try/catch 兜底为一行黄字；后台刷新必须 `detached` 新进程组，否则随状态栏脚本一起被取消。
- **状态栏把账号级百分比当头条会误导**（2026-12-01 需求方实例）/ 首版 🔑 段先列「账号 周⛔100%」，读成「团队账号挂了」，实测是同账号下自己那把个人钥匙被周上限拒绝、同账号的团队钥匙仍 200 / 状态栏以钥匙状态为主（在用钥匙 → 触顶钥匙 → 账号附注），账号级只留 ⚠/⛔ 并注明「按账号聚合、按钥匙执行」；快照 `limits[].warn` 取值是 `ok|warn|full`，过滤必须写 `=== 'warn' || === 'full'`（真值过滤会把 0% 也列出来）。
- **24h 用量合计和分模型对不上**（2026-12-02 现场实例）/ `totalUsage` 是 24 小时窗口合计，`modelSummaryList[].totalTokens` 与 `modelDataList[].totalTokens` 是另一个未确认周期（个人账号两口径相差 1.96 亿；团队窗口全 0 但这些字段却有数） / 分模型一律从 `modelDataList[].tokensUsage` 逐小时求和再降序展示；团队全零时不画分模型括号，`modelSummaryList.totalTokens` 不作 24 小时数字展示。
- **`fetch failed` 看不出原因、偶发打印完不退出**（2026-12-02 现场实例）/ 底层连接失败只透出 TypeError 顶层消息；进程当时还有失败现场、不可复现的残留句柄，且 stdout 回调不能当作唯一退出依据 / 网络错误取 `error.cause.code`（没有 code 取 `cause.message`，再没有写「无原因码」）；输出等 stdout 回调确认 flush 后显式退出，另挂 300ms 不 ref 兜底；`DUO_QUOTA_DEBUG_EXIT=1` 只在 stderr 打句柄类型名（不含 token）。
- **执行位丢失让状态栏整条消失**（2026-12-02 现场实例）/ git 里 `statusline.sh` 是 `100644`，skills 命令行重装/更新会抹掉安装时临时 chmod 的 x 位；直接 spawn 入口的异步 `error` 事件没监听，渲染进程崩溃，Claude Code 按约定把状态栏置空 / `statusLine.command` 与 crontab 都用 `bash <入口>`，状态栏后台刷新用当前 Node 直接跑快照脚本并监听 `error`；入口 shell 仍保留 nvm 定位和 stdin 透传，但 x 位不是契约。
- **额度点主要折在 GLM-5.4，token 流水会指错「谁烧的」**（2026-12-04 盘点实例）/ 账号流水上 codex（Flash）占 87% 的 token，按 token 量判断会得出「codex 是大头」；把当天两个额度窗口的额度点消耗与逐小时用量联立，GLM-5.4 约 4～6 千 token 折 1 点、Flash 每个 token 便宜一个数量级以上，折成额度点主线约占 65%～96% / 判断「谁烧的」看额度点不看 token 流水；省额度先给主线瘦身（水位 18 万、每票换会话、重活交 codex），不是先压 codex。
- **用量接口 model-usage 对较早日期段返回不可靠**（同上）/ 分模型合计对不上总数、过去两天的两行数字相同 / 只信近 24 小时与 `quota/limit` 的窗口值；跨天的用量分析用本地 transcript（`usage`），不拿远端用量接口拼。
- **codex 日志末尾的 tokens used 不含大头**（plan-044 工单11 round 1 实例）/ 24 次会话日志里的 tokens used 合计 357 万，账号侧 Flash 近 24 小时用量却是 3.68 亿 / 估 codex 消耗看账号用量接口的近 24 小时值，日志里的数字只当下限参考。
- **主线的推理档位可能是模型默认的 max**（2026-12-04 实例）/ 没设档位时按模型默认跑；盘点里主线的输出思考约 65%、工具入参约 34%、写给用户的正文约 1% / 设置键是 `effortLevel`（默认档）与 `maxEffortLevel`（上限），在用户级 `~/.claude/settings.json`；主线默认 high，裁决类步骤允许临时调高并写进交接文档。
