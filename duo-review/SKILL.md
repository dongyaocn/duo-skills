---
name: duo-review
description: 接收工单号并对已派工分支做四步验收，accept 则合并置 done；reject 则写回分级反馈并携反馈自动重派，Rejects 满 2 升级人工
metadata:
  version: "1.1.8"
---

# 验收 Codex 交付（duo-review）

按工单号对已派工交付做结构化验收：先核状态与现场，再按四步取证、三源交叉印证，全部通过才走 accept 合并归档；判定 reject 时写回分级反馈并自动重派。**报告自述、退出码和 last-message 不是通过依据。**

**机器前提**：WSL 发行版名与 node 加载方式（`. ~/.nvm/nvm.sh`）以宿主机器约定为准；文中 `Ubuntu-26.04` 为本机示例。

## 路径约定

- 编排方从当前项目根推导 `<主仓库WSL路径>`：Windows 项目根 `E:\x\y` 对应 WSL `/mnt/e/x/y`；示例 `E:\projects\my-app` 对应 `/mnt/e/projects/my-app`。
- `<仓库短名>` 是主仓库根目录名；实施与清理使用 `~/duo-worktrees/<仓库短名>/<feature>-<NN>`。历史无仓库维度的 worktree 不迁移、不改名。

## 输入

- `<NN>`：两位工单号；可搭配 `<feature>` 指明工单目录，未给时从当前 feature 目录识别。

## 铁律

1. 只验收 `Status: claimed` 且登记了实施分支的工单；状态缺失、已是 `done`、分支缺失或歧义时终止。
2. 四步验收每步都要留下可复查证据；无证据视同未通过。
3. `git diff`、完成报告、工单验收标准三源必须互相印证；矛盾即必须 reject。
4. accept 只允许 `git merge --ff-only`；不能快进合并时停止报告，不擅自产生 merge commit。
5. 不修改实施产物来“补证据”，不伪造审查、测试、UI 或裁决结论。
6. reject 后按累计 Rejects 计数执行：低于 2 次自动携反馈重派；达到 2 次置 `ready-for-human` 并停止重派，不得发起第三次自动派工。

## 流程（顺序执行，失败即停）

### 1. 定位与前置校验

1. 定位 `.scratch/<feature>/issues/NN-*.md`；命中数不唯一或文件不存在时终止。
2. 校验工单头为 `Status: claimed`，并从同一行提取 `分支 duo/<feature>/<NN>`。若状态不是 claimed，先终止；`Status: done` 说明本票已验收，不重复裁决。
3. 校验本地分支存在、唯一且与登记名一致；记录分支头提交号。
4. 计算并记录基线提交：`git merge-base HEAD duo/<feature>/<NN>`。后续分支审查范围固定为 `<基线提交>..duo/<feature>/<NN>`。
5. 用 `git diff --stat <基线提交>..duo/<feature>/<NN>` 确认 diff 非空；空 diff 视为未完成，停止验收。
6. 确认实施 worktree 内 `.scratch/<feature>/reports/NN-report.md` 存在，且含改动清单、自检证据、偏离说明、已知遗留问题四要素。实施 worktree 已清理或无法访问时，改读合并后主工作区同路径；两处都不存在即停止。

### 2. 四步验收

#### ① 双轴审查

1. 调用本仓库 `/duo-code-review` skill 审查 `<基线提交>..duo/<feature>/<NN>`，明确要求覆盖两轴：Standards（仓库规范、安全红线、明显缺陷）与 Spec（是否符合工单目标、范围、禁区与 DoD）。
2. 要求报告给出结论、阻塞/非阻塞分级、文件与行级证据；保存结论要点，accept 时归档到工单 Comments。
3. `duo-code-review` 不可用时，按同等双轴人工审查，并在裁决摘要明确写“duo-code-review skill 不可用，已人工双轴”。

#### ② 勾验工单验收标准

1. 提取工单 `## 验收` 或等价节中的每条 checkbox，建立逐条验收表。
2. 对每条标注 PASS/FAIL，并附证据：diff 位置、审查报告节、命令输出路径或摘要、快照路径。证据必须指向真实交付物，不能只引用完成报告自述。
3. 任一条无法证实即 FAIL；不整段合并判定。
4. **套件必验项（列表分页必验，30 条红线）**：改动含会增长列表（表数据 / 流水 / 订单 / 消息 / 日志等会随业务累积的集合）时，不论工单验收标准是否写了分页断言，一律逐条取证——造数 31 条以上且清理对称；断言四条：接口带分页参数且单次返回 ≤30、页面渲染行数 ≤30、分页控件或「加载更多」入口可见、第 2 页与第 1 页不重叠。未执行即 FAIL，标准缺口回写工单 Comments；diff 触及但在本票之前已存在的未分页列表不据此 FAIL，按第 4 节 reject 第 6 条写进【不修留档】并建议另开票。枚举、权限点、省市区等天然有界列表可豁免，须核对工单范围或代码注释写明上限依据，未注明按未豁免处理。

#### ③ 实跑测试与自检

1. 从工单、简报和完成报告中核对声明的测试/自检命令；三者不一致时，以工单和简报为裁决依据，先澄清差异。
2. 在实施 worktree 实跑；实施 worktree 不可用时，先恢复可验证环境：重建实施 worktree，或在主工作区用临时路径检出实施分支后实跑。仍无法建立可运行环境时停在现场，等待人工裁决。记录每条命令、退出码和关键输出。
3. 工单声明无测试命令时，注明豁免理由，并核对是否有可用的最小静态检查或文本核对。

#### ④ 视觉验证

1. 改动涉及用户可见 UI 时，按项目视觉验证约定执行；本项目使用 MCP 快照并把证据存 `temp/`，记录快照路径与关键界面结论。
2. 非 UI 改动写一句豁免说明，例如“纯 skill 文案改动，无 UI 路径”。
3. 列表类改动中含会增长列表的，须有「第 1 页 + 分页控件」「第 2 页」两张截图（造数 31 条以上后拍摄），缺任一张即视觉步骤未完成；天然有界列表豁免与存量留档口径同 ② 第 4 条。

### 3. 三源核对

1. 交叉核对 git diff、完成报告与工单验收标准：改动清单是否覆盖且只覆盖简报范围，报告声明是否有 diff、审查、测试或 UI 证据支撑。
2. 核对禁区与偏离说明：越出简报范围必须有简报允许的偏离说明；否则按越界处理。
3. 完成报告与 diff 矛盾、报告缺失四要素（改动清单/自检证据/偏离说明/已知遗留问题）、或证据指向不存在的产物时，必须 reject。
4. 实施分支跟踪了 `.duo-*` 运行产物时，必须 reject。

### 4. 裁决

出现任一情形即必须 reject：

1. 任一工单验收标准无证据。
2. 双轴审查发现阻塞性问题，包括安全问题、红线违反或明显缺陷。
3. 改动越出简报范围且无偏离说明。
4. 完成报告与 git diff 矛盾。
5. 实施分支跟踪了 `.duo-*` 运行产物。
6. diff 新增会增长列表未分页（套件必验项，阻塞级）；触及的存量未分页列表写进【不修留档】并建议另开票，不据此 reject。

四步验收与三源核对全部通过才裁决 accept；出现上述任一 reject 判据时，立即执行 Reject 路径，不停在口头打回，也不让用户充当两引擎间的反馈中转。

## Reject 路径（裁决 reject 后顺序执行）

### 4b. 写回反馈、计数与升级

1. 先解析累计 `Rejects: M`：优先读工单 `Status:`，再统计 `## Comments` 中匹配 `— REJECT（Rejects:` 的小节（与 duo-dispatch §1.4 同契约）；两者矛盾时不写回，停止并报告冲突。当前次为 `N = M + 1`，写回后累计数为 `Rejects: N`。
2. 在工单 `## Comments` 末尾追加小节，标题必须是 `### YYYY-MM-DD HH:mm 验收 round N — REJECT（Rejects: N）`。正文按四类分级逐项列出真实判定证据、问题、期望行为和修复要求；某类无内容时写“无”：
   - `【硬违规】`：违反红线、验收标准、安全规范或存在阻塞性缺陷。
   - `【未申报扩展】`：越出简报范围且偏离说明未申报。
   - `【顺带修】`：非阻塞但本次必须修复的缺陷或一致性改进。
   - `【不修留档】`：不要求本次修复的风险、重复或后续跟进事项，写明保留理由。
3. 小节结尾必须写一句：`修复后报告追加【补充：打回与修复（round N+1）】小节；git add -A（.claude 用 -f）追加提交，禁止 push。`
4. 把工单 `Status:` 置为分级状态：`N < 2` 时置 `ready-for-agent（YYYY-MM-DD HH:mm 验收打回，Rejects: N；反馈见 ## Comments）`；`N = 2` 时置 `ready-for-human（Rejects: 2，升级人工裁决；两次打回原因见 Comments）`。除该行和第 2 目新增小节外，不重写工单历史。
5. 反馈与 Status 写回后，先在主仓库只登记工单文件并提交，建议信息：`chore(<feature>): 工单NN 验收打回 round N（Rejects: N）`；不 push。提交失败时立即停止，不重派、不输出升级结论，保留已写回的反馈、Status、Rejects 计数、分支、worktree 与现场，报告失败点和日志路径；不伪造结果。
6. 提交成功且 `Rejects: N < 2` 时保留实施分支与 `~/duo-worktrees/<仓库短名>/<feature>-<NN>`，确认其仍指向登记分支且无未预期改动，然后直接调用 `/duo-dispatch <NN>` 重派同一工单；重派必须复用该 worktree 与分支，不新建、不清理。重派启动失败时保留反馈提交、Status、Rejects 计数、分支、worktree 与日志，报告失败点，不伪造重派。
7. 提交成功且 `Rejects: N` 达到 2 时不再重派：保留实施分支、worktree、简报、报告与全部日志，并向用户输出升级说明——两次打回原因各一句摘要，以及分支名、worktree 路径、日志路径；后续处置等待用户裁决。

## Accept 路径（全部通过后顺序执行）

### 5. 快进合并

1. 确认当前工作分支正确、工作区无会阻碍合并的未提交改动；必要时先让用户处理，不吞并无关文件。
2. 在主仓库当前工作分支执行 `git merge --ff-only duo/<feature>/<NN>`。
3. 合并失败、产生冲突或 Git 拒绝快进时立即停止；保留分支、worktree 与现场，报告两个分支的当前位置，等待人工裁决。
4. 合并成功后记录新的 HEAD 提交号。

### 6. 工单置 done 并归档

1. 把工单 `Status:` 置为一行 done 摘要：`done（YYYY-MM-DD HH:mm 验收 accept，round N，提交 <合并后HEAD短提交号>；审查/标准/测试/UI 四项通过）`。`N` 从 1 开始；存在 reject 历史时取下一轮次。除这一行外不改工单原有内容。
2. 在工单 `## Comments` 末尾追加：

```markdown
### YYYY-MM-DD 验收 round N — ACCEPT

- 双轴审查：<结论要点、阻塞项数量、非阻塞项处置>
- 验收标准：逐条 PASS；关键证据为 <diff/报告/输出位置摘要>
- 测试与自检：<真实命令与结果；无测试命令时写豁免理由>
- 视觉验证：<快照路径与结论；非 UI 改动写豁免说明>
```

3. Comments 只追加验收小节，不重写既有历史。

### 7. 清理 worktree

在 WSL 侧执行清理；Windows 侧不可见 WSL 路径，不得用 Windows shell 删除 worktree：

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c 'git -C ~/duo-worktrees/<仓库短名>/<feature>-<NN> status --short && git -C <主仓库WSL路径> worktree remove --force ~/duo-worktrees/<仓库短名>/<feature>-<NN>'
```

`--force` 用于丢弃 `.duo-brief.md`、`.duo-last-message*` 等不提交的运行产物。清理仅限 `.duo-*` 运行产物；调用 `/duo-review` 即视为对该清理的概括授权；出现未预期改动仍应停止并请示。清理前若出现未预期的源码改动或未提交交付物，停止清理并报告现场。

### 8. 提交工单状态变更

1. 在主仓库只登记工单文件：`git add .scratch/<feature>/issues/NN-*.md`。
2. 提交状态与裁决归档，建议信息：`chore(<feature>): 工单NN 置 done——验收通过合并(<合并后HEAD短提交号>)`。
3. 不 push；运行产物与无关文件不登记。

### 9. HTML 验收报告与控制台摘要（accept 与 reject 终态均产出）

1. **HTML 验收报告**写 `.scratch/<feature>/reports/NN-review.html`（单文件、深浅色自适应、无外部依赖；reject 报告名 `NN-review-reject-r<N>.html` 区分轮次），结构五区：
   - **结论头**：工单号+标题、ACCEPT（绿）/REJECT（红）徽章、round 数、裁决时间、分支与合并提交（或打回反馈在工单的锚点）；
   - **任务卡**：工单目标一句摘要、实施仓库与提交（多仓分列）、派工/打回/重派时间线；
   - **四步验收状态卡**：双轴审查/勾验标准/实跑测试/视觉验证，各带 PASS·FAIL 徽章与一句结论；
   - **测试明细表**：每套演练一行（名称、命令或来源、PASS/FAIL 计数、关键输出摘录）；`php -l`/`bash -n` 等静态检查与豁免项（注明豁免理由）也入表；
   - **截图画廊**（视觉步骤有产物时）：入选报告的截图从 `temp/` 归档到 `.scratch/<feature>/reports/images/`，文件名 `<NN>-<屏名>.png`（工单号前缀防混），HTML 以同目录相对路径 `./images/<NN>-*.png` 引用并标注屏名与断言点；`temp/` 保持过程工作区语义（诊断图/中间产物不入库）。
   报告数据必须来自本轮真实取证（工单 Comments、演练输出、截图文件），不虚构数字；reject 报告的测试明细如实反映 FAIL 项与分级反馈。
2. **控制台摘要卡**：裁决终了在会话输出一张 markdown 摘要（用户在 TUI 一眼看清），固定字段：工单号+标题、结论徽章、round/Rejects 计数、四步验收四格（✓/✗）、测试计数行（如 `S9 213/213 · 增量 99/99 · 基线 139/139 · 视觉 18/18`）、合并提交（或反馈落点）、HTML 报告路径、下一步（accept→下一张票；reject→重派中/升级人工）。
3. **报告与截图纳入 git**：`NN-review*.html` 与 `reports/images/<NN>-*.png` 归档截图随工单状态变更一并 `git add` 提交（验收证据持久化，用户明确要求管理）；控制台摘要卡即席输出不留文件。提交信息沿用第 8 步格式，可在正文注一句"附验收报告 HTML 与 N 张截图"。

## 登记与幂等

1. 重复收到同一 `/duo-review NN` 请求时，先重读工单 Status。
2. `Status: done` 时终止并指出已有验收结论、合并提交或工单归档位置，不重复合并、重写 Comments 或再次清理。
3. `Status:` 不是 claimed 且不是 done 时，报告当前状态与原因后终止。

## 故障与边界

- **merge 冲突或不能 ff**：停在快进合并步，保留实施分支、worktree 与完整四步证据，报告冲突文件和两侧提交位置；不改代码、不产生 merge commit、不置 done。
- **测试跑不起来**：停在实跑步，保留原始报错、命令、退出码与环境状态；不把环境问题解释为测试通过，不进入合并。
- **合并后发现测试失败**：不置 done，先在工单登记事故，再报告用户裁决；回退、reset 等敏感操作必须由用户明确确认，本 skill 不得自行 reset。
- **视觉验证环境不可用**：停在视觉验证步，保留尝试记录与现有现场，请用户裁决或提供可用环境；不用截图缺席替代结论。
- **证据或现场丢失**：以能复核的证据为准；不能复核时按对应步骤失败处理，报告缺失项，不回填猜测。
- **reject 计数或反馈冲突**：停止写回与重派，保留现有状态和现场，报告状态行、Comments 小节与计数的冲突。
- **重派启动失败**：保留 `ready-for-agent`、Rejects 计数、分支、worktree、反馈提交与日志；报告启动命令、失败点和日志路径，不伪造重派，不删除现场。

### 10. 经验回灌与工具自优化（每次验收终态执行）

验收（accept 或 reject）归档后，评估本轮是否有**可回灌经验**，有则完善 duo 套件并自动推送 GitHub——这是 duo 工具的自优化机制，用户明确要求持续执行。

**回灌判定**（满足其一才入库，单次业务 bug 不入，避免噪音）：

1. **环境类陷阱**：会在其他机器/项目复现的坑（数据库特性、框架版本行为、容器缓存、shell 转义等）；
2. **流程缺陷**：duo 套件自身规则的漏洞（如"验收方资产适配未随归档提交"类事故）；
3. **实施方反复犯的错**：写进简报规范可预防的 codex 通病（如断言函数姿势、报告入库）。

**执行动作**（判定为"有"时）：

1. 编辑 duo-skills 仓库（`E:\uniappProjects\duo-skills\`，跨机器时以 `~/duo-skills` 或用户告知的路径为准）对应 skill 的"常见陷阱与对策"节——验收侧问题进 `duo-review/SKILL.md`，派工/简报侧进 `duo-dispatch/SKILL.md`；每条一句话三元组：**现象 / 根因 / 对策**；
2. 同步回本机用户级：`cp` 改动后的 SKILL.md 到 `~/.claude/skills/<同名目录>/`；
3. 自动提交推送走 `/duo-sync push "docs(lessons): <一句话经验>"`（用户已授权 duo-skills 仓库的自动化管理）——duo-sync push 内含版本硬校验（改了 SKILL.md 未升 `metadata.version` 即停止并列出文件）、CHANGELOG 加节、fetch 防分叉、push、套件级 tag、刷新安装副本；duo-sync 不可用时才退回裸 `git add 明确路径 && git commit && git push origin main`，且退回时必须手动补齐升版本、CHANGELOG 加节、打套件 tag 三件事。

push 失败（网络/权限）不阻塞验收结论，报告失败并保留改动待下次一并推送。判定为"无"则跳过本步，不留噪音记录。

## 常见陷阱与对策（活文档——每轮回灌在此追加）

- **worktree 缺 node_modules 时 codex 自述「测试通过」是假的**（sm-weekly-slot-rework 工单02 实例）/ git worktree 不含 ignored 目录，node 依赖项目的新 worktree 无 node_modules——WSL 内 sqlite3 等原生模块跨 /mnt/e symlink 解析 `Cannot find module 'bindings'` 失败，测试以退出码 0 崩溃结束（尾部对象 dump+Node 版本号是信号），codex 仍自述「全部通过」 / 验收实跑先确认依赖可用：主仓有依赖时用 **Windows 侧 cp 挂载法**（备份主仓同名文件→从 worktree cat 覆盖→Windows node 跑→还原，不碰 index）；「尾部不是预期断言输出」即当红灯追，不信退出码。
- **Spec 轴审查要区分「实施忠实」与「spec 正确」**（wechat-draftbox-sync 工单02 实例）/ 双轴 Spec 审查发现缺陷时先判责任归属：实施忠实复现了 spec 的口径缺陷（决策函数未按 source 区分→本地 txt 行被同步覆盖丢正文），错在编排方 / 反馈小节如实写明「spec 缺陷传导至实施，责任在编排方」，同时把修复口径写死进反馈（如「toUpdate 落库前只执行 source='wechat_draft' 行」），避免实施方自行猜方向；spec 侧的契约语义修订（01 决策模块）在归档备注中留账。
- **reject 终态的 HTML 报告勿漏**（wechat-draftbox-sync 工单02 实例）/ §9 说「accept 与 reject 终态均产出」，但携反馈重派节奏下 reject 报告易被跳过直接进 dispatch / reject 当轮即产出 `NN-review-reject-r<N>.html`（简版亦可），数据从工单 Comments 分级小节取，与 accept 版互补成完整时间线。
- **TP5.0 模板无 `|raw` 过滤器** / 视图写 `{$var|raw}` 即编译 fatal / admin 视图一律裸 `{$var}` 输出（php -l 查不出模板函数，视觉步骤才暴露）。
- **MySQL enum 裸数字 UPDATE 陷阱** / `SET enum_col=1` 的 1 被解释为枚举索引（enum('0','1')：'' =0,'0'=1,'1'=2）而非字符串值 / 演练脚本造态一律字符串形式 `SET col='1'`。
- **迁移显式 COLLATE 炸跨表 JOIN** / 新表显式 `COLLATE utf8mb4_unicode_ci` 与库默认 `0900_ai_ci` 不一致，JOIN 报 ERROR 1267 / 建表不指定 COLLATE，继承库默认。
- **opcache 与 TP5 模板缓存不失效** / 主工作区切分支后旧行为诡异混跑（新旧行为交替出现是典型信号）/ `docker restart php-app` + 清 `runtime/temp` 编译产物，验收代跑前必做。
- **演练脚本断言四姿势** / 实施方脚本通病 / ① pyget 路径含 `['data']` 层；② contains 四参语义（id/描述/子串/响应）；③ 造态 INSERT 显式全部必填列（无默认值列被 `2>/dev/null` 吞成假失败）；④ admin 模块不走无 session 的 curl 直打。
- **归档铁律：验收方资产适配必须随归档提交回主线** / 打回侧线里的演练载荷适配若只在侧线提交，归档 checkout 实施分支头时被丢弃 → 后续全量假性回退 / 归档提交必须包含验收方对演练脚本的一切修改。
- **wsl.exe 内联命令引号地狱** / 嵌套引号/管道/反引号被外层 shell 拆坏（cut/sed 报 no such file、zsh no matches found）/ 含复杂语法的 WSL 命令一律写脚本文件到 /mnt/e 再 `wsl.exe bash <脚本>`。
- **验收方代修尺度** / 小缺陷（字符级修复）走 reject 流程会让 Rejects 满 2 升级人工，代价不成比例 / 字符级小改代修入实施分支 + 工单 Comments 如实记录"验收代修"；结构性缺陷才 reject。
- **并行组合入协议**：同组并行票按依赖序逐票 ff 合入；后票 merge-base 被前票合入推走、ff-only 失败时，执行**受控 rebase**——在实施 worktree 内 `git rebase <主分支>` 逐冲突解决（只取双方意图的并集，不改业务语义），复跑该票关键断言全绿后重走第 5 步合入；冲突涉及业务语义取舍或 rebase 超过 5 个文件时停下请示用户。rebase 仅限编排方为合入执行，不违反对实施方的禁令。
- **TP5 try 块内 error() 被 catch(\Exception) 吞** / `$this->error()` 抛 HttpResponseException（extends Exception），写在 `try{...}catch(\Exception)` 内的 error 会被吞成兜底文案（getMessage 恒空串）/ gate 校验类的 error 一律放 try **外**，或 catch 链首加 `catch (\think\exception\HttpResponseException $e) { throw $e; }` 放行（pitfalls #47 惯例）——审查时对"try 内含 error"的模式逐处过目（工单10 实例：chainRecord 门禁提示全变"上链失败："）。
- **统计卡与列表数据一致性断言（用户方法论，必设防线）** / 管理端"统计数字（服务端渲染）与列表行数（ajax）"两套数据源在列名/过滤条件错时会静默分叉（实例：join 列名写错→列表接口 500→UI 空态，统计卡正常，页面呈现"待审 2 但列表空"）/ 验收必设断言：**列表接口 code=1 且行数 == 统计口径 SQL 计数**；视觉步骤看到"统计与列表对不上"直接判 FAIL，不得以"页面结构达成"放过。接口数据与 UI 渲染数据对不上=重要测试标志。
- **演练须覆盖 admin 表格真实接口** / SQL 直查/超管模拟验不出接口层 500（列名错误在 join 里）/ admin 表格类功能至少一条走"登录态 curl docs/records 接口断言 code+行数"（AJAX 登录通路稳定，cookie jar 复用）。
- **`git checkout -- .` 全量还原误伤工作区私改** / 目标本只还原个别文件，却把 stash pop 回来的本地环境配置一并抹掉（五件套险丢）/ 还原**逐一指定路径** `git checkout -- <path>`；stash pop 后记录其 hash（输出里有），误删可 `git stash apply <hash>` 从未 gc 的对象救回——工单10 实战救回成功。
- **测试管线跑器优先（CI 对标基石）** / 逐套手跑费时且易漏 / 实跑步骤优先 `bash tests/run-all.sh`（full 五套件约 35s，产出 JSON 报告 `tests/reports/run-*.json`）；变更面明确时加 `--affected <paths>`（smoke）。**全量成本已低于 1 分钟的门禁必须全量跑**，"全量很贵"的直觉先实测再信。JSON 报告是 duo-portfolio 趋势分析的数据源，验收归档时在测试明细注明报告路径。
- **工单置态后必须 grep 验证** / python str.replace 落空时不报错，"打印成功"具有欺骗性（工单10 实例：claimed/done 两次置态均落空，Status 停留在旧态，duo-status 首跑才抓出）/ 每次 Status 行写回后立即 `grep "^Status:" <工单>` 复述实值；批量置态脚本同理，落空即停。
- **视觉验证是全量步骤不是取样**（Vue/前端向，工单03 exam_web 实例）/ 只走列表页、预览页"点不进去"就绕过 → round 1 漏检 preview 整页空白，round 2 才暴露多打一轮 / 每条新路由必须导航 + 每个入口按钮真实点击 + URL 断言；reject 判据已齐也不得提前收口；未走到的页面清单显式列在反馈里。
- **「点击后 URL 不动 / 正文空白」本身就是缺陷信号** / 不是走查障碍而是 setup 抛错/路由挂起的直接症状（工单03：preview setup TypeError + 导航毒化）/ 当场追根因，禁止绕过。
- **静态证据不可替代渲染** / lint 全绿 + file:line 审查通过 ≠ 页面能渲染——EP 表头白名单静默丢列这类缺陷只有视觉步骤能抓（工单03：四级表头只剩类级 7 列，lint 零错误）/ 凡 UI 改动必跑视觉步骤，无豁免。
- **新页必须 `defineOptions({ name })` 匹配路由 cache include**（Fantastic-admin KeepAlive）/ 组件名失配缓存失效，控制台「该页面组件未设置组件名」警告即 FAIL 项（工单03 三页全漏）/ 双轴审查加检查点：新路由页 grep 组件名 vs cache 数组。
- **一条路由 setup 抛错毒化全站 router** / 未捕获错误经导航扩散，其他页面点击也空白（工单03 用户实测）/ 视觉走查收尾必须回点 2-3 个既有页面验证导航健康；验收方漏检要自认（round 1 漏检致 round 2 打回不怪实施方），责任归属写进报告。
- **EP 2.13.2 多级表头白名单陷阱** / v-for 嵌套 el-table-column 带 `<template #header>` 编译为 patchFlag=1024（DYNAMIC_SLOTS），被 `ElTableColumn.render()` 的 `patchFlag !== 1024` 过滤**静默丢弃**——列不渲染不注册无警告（render 内 try/catch 吞错）/ 嵌套列一律 `:label` prop，不用 #header slot；官方 demo 全静态列所以不触发。
- **structuredClone 禁对 Pinia 响应式数据** / `ref(数组).value` 是深层 reactive Proxy，`structuredClone(Proxy)` 必抛 `DataCloneError: could not be cloned`（工单03：复制新版本按钮从 round 1 起点击即崩，前两轮没点到该入口）/ store 内深拷贝纯 JSON 形态数据用 `JSON.parse(JSON.stringify(...))`，或 toRaw 后确认无深层代理。
- **活文档教训当轮回灌源仓库，不攒账** / 安装副本 `~/.claude/skills/duo-*` 会被 skills add / 手动同步**整体覆盖**，本地追加不 push 到 duo-skills 源 = 必丢（工单03 实证：5 条追加教训被覆盖，靠工单 Comments 记录才重建）/ 活文档追加后当轮执行 `/duo-sync push`。
- **控制台错误与可处理警告纳入 FAIL 判据**（用户指令 2026-11-20） / 验收方只按 error 类型过滤+检查时机偏差，漏掉用户实测到的 5 个 unhandledrejection（fetch 返回 HTML 兜底页按 JSON 解析炸）/ 视觉走查收尾必须全量记录 console：error + warn + unhandledrejection；能定位根因的警告当轮修复（如 EP el-radio `label`→`value` 弃用警告），环境噪声（框架资源预加载、无后端时接口报错）显式列进报告并区分责任归属——「零 error」口径不够，目标是**零 error + 零可处理 warn**。
- **「全屏页」禁用 position:fixed 遮盖 layout**（工单03 三连指正） / fixed inset:0 z-index 壳把页面盖在整站 layout 之上（侧栏菜单高亮却被遮住），PageHeader/PageMain 永远进不了主区——先调 flex/样式都只是表象 / 全屏演示页也按常规路由页渲染（workbench 先例），「退出全屏」改「返回列表」语义。
- **业务语义以原表口径核对，控件语义与填报口径对齐**（工单03 用户指正） / 原表填 -1（扣分）、页面控件正数（扣分值）→ 同一动作两种符号=歧义；控件应直接表达得分（默认满分、往下调即扣分、[0,满分]），必要时加提示条说明与原表的对应关系 / 审查时对「控件值含义 vs 业务口径」逐项过目。
- **Fantastic-admin Transition 布局：页面组件模板根禁止 HTML 注释**（工单03 血泪） / layout 用 `<Transition mode="out-in"><KeepAlive><component :key="route.fullPath">`，页面模板根若为 `注释 + 元素`，params 互切（同路由销毁重建）时离场动画定位失败→新组件永不挂载→`.main` 整区空白，且**零错误零警告**（HMR 风暴会加剧并掩盖复现条件）/ 页面模板根必须是纯单元素，说明写进 script 注释或文件头注释区；同类「hash 变了路由对但视图空」先查根节点形态，再用主仓既有 params 路由（如 organization/detail）互切做站点级对照排除。
- **Fantastic-admin 布局 `.main` overflow:hidden 捕获页内 sticky**（工单06 round 1 实测） / 页面内 sticky 吸顶（表头/卡头/吸底）全部失效——sticky 相对最近 overflow 非 visible 祖先吸附，layout 的 `div.main` 是 overflow:hidden 且随内容撑高自身永不滚动，而真实滚动发生在 window（实测滚动 1500px 时任务头 rect.top=-1400，02 票交付起就潜伏失效） / 需页内吸顶的页面自建滚动上下文：根容器 `height:100vh（或 100dvh）+ overflow-y:auto`，使组件成为最近滚动祖先，既有 sticky 链全部复活、window 滚动条收敛；视觉验收对「滚动吸顶类」交互必须实测滚动断言 getBoundingClientRect，静态查 position:sticky 样式挂上≠生效。
- **统一形态类需求拆单须枚举全部呈现面 + sticky 捕获嵌套形态**（工单05 返工实例） / 「PC 统一矩阵」只拆了填答工作台、漏了模板渲染实例页——同一业务形态散布多页时拆单前 grep 全部呈现点（组件/页面）逐一入范围；EP `.el-card` 自带 `overflow:hidden` 会把卡头 sticky 捕获在本卡内永不触发（1.0.8 布局捕获的嵌套形态）——卡片流吸顶须解锁卡片 overflow:visible 再 sticky header，滚动检测窗口记得算滚动容器 padding / 拆单漏页与检测盲区双教训同源：验收按「用户可达的每个呈现面」清点。
- **全局组件 slot 契约用前查源码**（工单08 r1 实例） / PageHeader 仅支持 #title/#content/default 三个 slot，实施方自造 #actions 放工具按钮——Vue 对未知具名 slot 静默丢弃零警告，三页「新建/统计」入口全部消失而 lint/eslint/tsc 全绿 / 使用全局组件非默认 slot 前先读组件源码 slot 定义；视觉验收对「工具区按钮」逐个确认真实渲染（querySelectorAll button 断言），静态绿≠运行时在。
- **Vue Router 同层级同形态动态段冲突**（工单08 r1 实例） / `talks/:batchId` 与 `talks/:talkId` 同层同形态，按注册序先匹配者通吃——`/talks/new` 落进列表页（batchId='new'），编辑路由彻底不可达且无任何警告 / 同一资源下多类子路由时，动态段前必须加静态前缀段区分（如 `talks/edit/new`、`talks/edit/:talkId`）；路由验收逐条实测导航落点（URL+组件特征断言），不能只看路由表注册成功。

- **`:class` 绑接口原值撞 Bootstrap 工具类**（pc-merchant-manage 工单03 r1 实例） / 停用员工胶囊把 status 原值 `hidden` 直接当 class，撞 Bootstrap 3 `.hidden{display:none!important}` 整列不渲染，双轴审查与前三轮视觉均漏检 / `:class` 一律经显式映射输出自定义 class；审查时逐处 grep 绑定表达式里的接口原值（status / source / type）。
- **可见性断言禁用 innerText / textContent**（同上） / display:none 元素的 innerText / textContent 照样有值，胶囊断言假通过 / 可见性一律 `isVisible()` 或 computed display + `offsetParent`；简报镜头表写死。
- **工单验收截图项须逐条对清单补拍**（同上） / 缺陷不在脚本镜头里，按工单「列表态含停用态」补拍才暴露 / 视觉步骤拿工单验收项逐条对截图清单，缺的当场补拍，脚本 PASS 不能代替。
- **验收后全量 run-all 改写共享 fixture**（03 验收实例） / CHAT 演练每轮解绑重建「演练坐席」产生含「演练」字样的额度流水，INCR 演练清理段 `DELETE … WHERE reason LIKE '%演练%'` 无店铺过滤把历史累积 90 行一并删掉（159→69，坐席 staff id 173→233）/ 验收后跑过全量 run-all 即重取 fixture 基线再派下一票；清理段 DELETE 必须带店铺 / 前缀过滤。
- **A/B 基线对照法判定零回归**（同上） / 全量 8 套件红时分不清本票回归还是存量失败 / 把改动文件临时还原为合入前版本（`git show <rev>:<path> > <path>`，不碰 index）跑 B 侧，与 A 侧失败谱逐套件比对——同谱即零回归，存量归因修复另开票。
- **MySQL 保留字列名**（03 / 05 取证实例） / 流水表 `before` / `after` 是保留字，裸写报 1064 且被 `2>/dev/null` 吞成假失败，mysql 批处理遇错即停后续语句全不执行 / SQL 一律反引号；调试期 stderr 不吞，先 `SHOW COLUMNS` 核列名再查。
- **HTML 报告图片禁用 `loading="lazy"`**（03 归档实例） / file:// 下视口外图片不加载，playwright 自检 10 图全 broken / 报告 img 不加 lazy；自检按 naturalWidth 逐图核。
- **Vue 2 点击后须等目标态再读 DOM**（03 实例） / 响应式更新非同步，点击后立即读 DOM 读到旧值 / 读 DOM 前 `waitForFunction` / `waitForSelector`；等响应用 `Promise.all([waitForResponse, click])`。
- **名字双向核对要覆盖嵌套属性**（03 r1 实例） / 实施方自述「双向核对」只核顶层标识符，`pageData.quotaUrl` vs 归一键 `quota_url` 错配运行期才暴露（链接静默失效）/ 简报静态自检要求对接口数据的属性访问（含 `a.b`）逐字对照契约字段，两方向空差。
- **镜头间状态收口**（03 r1 实例） / 镜头 08 点「知道了」后弹层未关，遮罩拦截镜头 09 真实点击 / 每镜头结束前关闭弹层 / toast，简报镜头表写明。

- **额度 / 限额类列先核数据源语义，不凭列名推断是总量还是余量**（pc-merchant-manage 工单05 验收实例） / `fa_wanlshop_shop_config.*_quota` 存的是**剩余量**，简报按总量写成「总量 = quota、余量 = quota − used」，实施方忠实复现、脚本断言照错口径写；验收方照简报代修时又把购买成功卡余量多减一次已用（`53fe4191` 误修，`7d2b812f` 改回）/ 写「总量 / 余量 / 剩余」类规格前先读写入点源码注释（`QuotaService`「余量制」）与手机端同功能实现（`center.vue`），拿一组已知基线算一遍对照页面（quota 65 / 已用 18 → 应显 已用 18 / 总量 83 / 余量 65）；验收代修前先自证口径，简报不是准绳——Spec 轴审查把「数据源语义」列为一等检查项。
- **截图里的瞬时悬浮元素先查布局级公共组件，再判页面缺陷**（工单05 实例） / 卡片墙截图标题尾部出现橙色双圆点，一度当页面缺陷排查——实为商家后台布局 IM 组件每次 `Fast.api.ajax` 固定调 `Layer.load(0)`（`.layui-layer-loading`，60×24 双圆 gif，1440×900 下居中 690,438），每页加载都有、约 1 秒后消失 / 判别法：MutationObserver 抓 `layui-layer-loading` 出现时刻 + 包一层 `$.ajax` 记调用栈，与 XHR 一一对应即可定性；截图脚本取证前等加载层 detached（`waitForSelector('.layui-layer-loading', { state: 'detached' })`）再拍；既有行为非本票引入则留档不修。
- **员工态每页弹红色「Forbidden」是布局既有行为，先定责任归属再判 FAIL**（工单05 实例） / 仅授页面权限（`quota.read`）的一次性员工进任何商家后台页都弹 Toastr error——布局 IM 组件请求 `chat/lists` 需 `chat.seat`，无权限即 403 JSON → `Toastr.error(xhr.statusText)`，与本票页面无关 / 换员工 fixture 走查时把控制台 error / toast 与网络请求逐条对号（看发起 URL）；本票页面自身请求全部 200 即可区分，属布局 / 既有页的记「不修留档 + 建议另开票」，属本票的才判 FAIL。
- **按钮「禁用态」别凭截图观感判，取样式实值 + 真实点击**（工单05 实例） / 截图里「上一页」灰、「下一页」绿像禁用态写反，实为 `:hover`——鼠标刚点完停在「下一页」上；启用态文字 `#546062` / 边框 `#d7dddd`，禁用态是 `opacity: .55` / 显隐 / 禁用类断言一律取 computed style（`opacity` / `pointer-events` / `disabled` 属性）+ 真实点击验证行为，截图观感只作辅助；hover 态取证先把鼠标移开（`page.mouse.move(0, 0)`）再拍。
- **`fullPage: true` 拍不到内滚区下半部**（工单05 实例） / FastAdmin 布局在内容区内滚动，整页截图仍是 1440×900，流水表 / 长列表下半部根本不在图里——「整页截图」名不副实 / 长列表镜头一律先 `scrollIntoViewIfNeeded()` 再补拍，并断言目标行 `isVisible()` + `boundingBox` 落在视口内；截图后逐张读图定性，不以「文件已生成」当证据。
- **报告与工单里的分项计数一律从日志统计，不凭记忆写**（工单05 归档实例） / HTML 报告「断言覆盖」段与工单 Comments 的分镜头计数凭印象手写，三处写错（镜头 01 写 14 实为 23、漏记店主登录与镜头 00 共 10 条、清理复核写 13 实为 14），与「PASS 167」总数对不上才发现 / 归档前用日志按断言前缀精确统计（`grep -c '^<前缀>'`）回填，各镜头之和必须等于总数，报告里保留统计口径。

## 收口联动（v1.0.1）

验收流程走完（ACCEPT 合入或 REJECT 打回登记毕）后，**主动执行 `/duo-summary`** 输出阶段总结（工单动作链/关键数字/打回原因/下一步解锁序），不待用户追问。多票连验时以工作段落为粒度合并一次。
- **FastAdmin operate formatter 依赖 this.table**（trace-media 工单05 实例） / 自定义 operate 包装函数普通调用时 this=undefined，读 dragsort_url 炸 → 渲染中断卡 loading（页面级白屏症状）/ 包装处必须 `.call(this)`；审查 admin view/js 的 formatter 包装逐处过目。
- **HBuilderX cli launch web 的 --project 静默 fallback**（工单03 实例） / --project 传未导入项目的绝对路径时不报错，fallback 编译已导入的同名/主项目——端口递增、服务起的却是旧代码，视觉验证全盘失效 / 先 `project close` 其他项目再 launch（或传项目名），并做"标记热更"验证服务归属：往目标文件塞临时标记串，探针读 DOM 确认标记在再取证。
- **验收 worktree 基点必须复核为主线最新**（工单03 实例,初判曾误报） / EnterWorktree/新建 worktree 默认基于"当前 HEAD"——主仓若处 detached 老点（本案 9795349,落后主线十余提交）,检出即缺一堆后来入库的文件,首编白屏,易误判为"主仓有未提交依赖" / 建 worktree 后立即 `git log --oneline -1` 与主线最新比对,落后即以正确基点重建;确认缺文件时先 `git ls-files` 核其在库状态再下"未提交"结论;rsync 补齐是兜底而非根治（须排除 pages/ 保实施代码）。
- **vue 模板与事件绑定缺陷只有真实编译/点击才暴露**（工单03 r1 实例） / 双轴静态审查与 node --check 均验不出"view 未闭合/方法未定义"，交付方自述不可信 / 四步之④视觉步骤必做最小实证：页面可编译（无 Failed to compile overlay）+ 主入口可点击（无 handler undefined）；对 vue 票可先用零依赖标签配对扫描快速筛模板结构。
- **TP5 对 AJAX 的 GET 走 json_encode 分支**（工单08 S13-40 实例） / GET 带 X-Requested-With 头时 TP5 把整页 HTML json_encode 成字符串返回（引号转义+`\n` 字面量），页面内 __token__/表单正则提取全落空 / 脚本取登录页/含表单页一律裸 GET（不带 XHR/Accept 头），XHR 头只给真正期望 JSON 的接口。
- **PHP json_encode 默认转义 `/` 为 `\/`**（工单06 S13B-33 实例） / 原始响应字节里 `/uploads/x` 是 `\/uploads\/x`，contains 按字面 `/uploads` 匹配必 missing / 对原始响应做子串断言时按转义形匹配，或先经 python json.loads 归一再断言。
- **子模块场景 accept 须先合子模块层再合主仓层**（weight-mode 工单01 实例） / duo-review 的 ff-only 只做了主仓层合并（报告+子模块指针），backend 子模块层 duo/ 分支上的业务提交未合入子模块 main——worktree --force 清理时子模块独立 git clone 全部丢失 / accept 路径第 5 步改为：先 `git -C <子模块路径> merge --ff-only duo/<feature>/<NN>` 合入子模块，再在主仓做 ff-only 合入指针+报告；简报 DoD 也须加"子模块层提交后、主仓层提交前，在子模块目录 git push origin duo/<feature>/<NN>（防清理丢失）"。
- **TP5 `post('name/a')` 会杀死字符串入参**（工单11 r1 实例） / `typeCast 'a'` 对任意标量无条件 `(array)` 包裹（Request.php:1141-1143），表单传的 JSON 字符串 `'[["x"]]'` 变 `[0=>'["x"]']`，控制器里 `is_string($raw)` 恒假——json_decode 兼容分支成死代码，旧客户端姿势静默变业务拒绝（实测净增 4 条断言回归）/ `/a` 修"表单数组 500"类工单时必须先取原值判类型：字符串先 json_decode、已是数组直接过滤；验收必跑旧姿势正例 + A/B 基线对照；"保留 XX 兼容"未经实测不得写进报告。
- **`git checkout <branch> -- <path>` 写 index，后续 `checkout -- <path>` 是假还原**（工单11/12 验收实例） / 挂载实施版文件做实跑若用 `git checkout branch -- path`，该文件同时进 index；跑完 `git checkout -- path` 只从 index 还原＝没还原，staged 残留随后挡 ff 合并（merge Aborting）/ 临时挂载一律 `cp` 工作区文件（不碰 index）；已中招则 `git reset HEAD <path>` + `git checkout -- <path>` 双步还原。
- **受控 rebase 拼接式并集会复活被删除的旧行**（工单11 r2 合入实例） / 冲突块无脑 ours+theirs 拼接,对"新版整段替换旧版"型改动(r2 循环清理替代 r1 两行直删)会把旧行复活——`bash -n` 语法通过仍藏雷(`set -u` 下 unbound 运行时才炸,脚本死在清理段、run-all 计数 0/0);验收方定向 grep 捞 OK 行还会漏看"摘要行没打印" / 并集解冲突按语义取舍(替换型取新版,扩展型才拼接);解后必核**结果摘要行完整打印**(如 `== S13 结果：PASS=n FAIL=m`),grep 消息只统计已见摘要的运行;run-all 0/0 计数=脚本中途夭折的直接信号,当场追因。
- **测试套件动态化改造必须自造 fixture 前提**（工单13 r1 实例） / 把硬编码店铺改成动态后，原隐式依赖"该店铺有预置数据"（商品/证件/额度）的断言族会空转——空参数（`goods_ids[]=`）被控制器当空集放行返回成功，断言 actual=1 假成功（实测 9 断言空转，有机门禁整族失效）/ 动态化清单里每个"取自店铺的数据"都要问"这店铺没有这数据怎么办"——预置不可假设的（商品等）一律运行时 INSERT fixture+对称清理；空值参数的"成功"要当红灯看。
- **INSERT...SELECT 从可能不存在的源复制会静默 0 行**（工单14 r1 实例） / 复制源是"原挂主"这类悬空引用时 SELECT 为空、INSERT 0 行不报错，后续全链空转（实测：auth 复制 0 行→merchant 上下文空→两套件 15/101、43/141） / 种子 SQL 凡 INSERT...SELECT 必须末尾自验计数（SELECT COUNT 断言，非 1 即败），或直接显式 VALUES 种子；验收方对"复制/迁移类种子"先查源行存在性再跑。
- **TP5 `input()` 无后缀默认 `type='s'`，数组入参必炸**（工单11/15 双案同根） / `post('name')` 不带 `/a` 时框架按字符串强转（Request.php:1017 默认 `$type='s'`），数组/表单数组输入直接 `variable type error：array` 500（Request.php:1162）——"没写后缀"不等于"原样返回"，恰恰是最严的转换 / 读任何可能为数组的参数（ids/permissions/files 等）一律显式 `/a`；审查时对无后缀的 `post('…')` 逐处过目问"这参数会不会是数组"。
- **接口演练断言必须复刻前端真实传参姿势**（工单 mbo-score 01 实例） / batchQuickScoreResult 验收断言按直觉传 `params=[{...}]` JSON 字符串返回假成功（`get('params')` 得到字符串，foreach 告警空转循环零次、无写库、state=true）/ 断言前先看前端调用源码的参数序列化方式（Qs.stringify 产生 `params[0][assess_id]=…` 数组格式），照抄姿势再断言；"假成功"要对照写库副作用甄别（data 只回显入参=没执行）。
- **headless 下 el-table fixed 列按钮 innerText 为空**（hsd mbo-score 03 实例） / 断言按钮文案用 innerText 恒空串、误判按钮无文本（fixed="right" 列的独立表格副本视觉隐藏，innerText 遵循可见性）/ DOM 断言一律用 textContent / outerHTML，按钮存在性用 offsetParent+data-testid 双验。
- **合成 el.click() 在 el-table fixed 列副本上产生作用域伪影**（hsd 工单01 实例） / JS 合成点击（querySelector().click() / evaluate）点 el-table fixed="right" 列按钮时，Vue 闭包作用域解析异常——handler 收到的 row 为 undefined，请求打 `undefined` 主键、console 报 Invalid prop + Uncaught（无 .catch 时），极易误判为前端传参缺陷 / 行为类断言一律用真实输入事件（CDP click 工具/Playwright click），合成 click 只用于"按钮存在性"断言；遇"请求参数 undefined"先换真实点击复测再定性，console error 栈含 pptr:evaluate 即伪影铁证。
- **uni H5 视觉脚本 hash 直改导航被静默弹回**（chat-im/11 + entry-reorg/01 联测实例） / `page.goto(url#hash)` 同文档改 hash 与 uni H5 路由状态脱 sync——目标页不渲染、无报错无 toast、URL 静默回 tab 页；工作台类页面另有 onLoad 守卫读 `store.user.merchant`，冷启动 store 未复水（user/check 仅 chat 页分发，user 页靠 refresh API 落 setMerchant）必判"无店铺"弹回 / 页面导航一律 `page.evaluate(u => uni.navigateTo({url: u}), path)`；进工作台前先冷进"我的"页等 refresh 落库再导航。
- **HBuilderX dev 多端口 200 ≠ 新 bundle**（同上实例） / 旧实例残留与静态残留服务都答 200，浏览器探测分不清"旧 bundle"还是"页面没渲染"，白跑三轮 / 浏览器探测前先服务端直判：抓 index.html 引用的 JS grep 本次特征串；清旧实例=按端口杀监听进程，但 cli 调用需 IDE 活着（先 `cli open`），杀进程匹配名勿用 'cli'（PowerShell -match 大小写不敏感，误杀 CefClientSubProcess 搞挂 IDE）。
- **Laravel 连接 prefix 机制的双前缀陷阱**（hsd annual-performance-fixes 工单03 实例） / 迁移 Schema::create 与模型 $table 硬编码连接前缀（如 `achi_`）→ 物理表建成 `achi_achi_*` 双前缀；模型与迁移一致地错向时"接口绿"（建表查询同指一张错名表），但断言脚本 raw SQL 按冻结名直查即"断言红"，全链割裂 / 验收先 grep config/database.php 的 `prefix` 与既有迁移表名惯例对照；惯例为逻辑名+prefix 机制时，迁移/模型/脚本三方口径逐一核对（脚本 raw SQL 必须物理名全称）；reject 反馈把三方修复口径一次写死防二次打回
- **断言结果数值异常先反推组合再定性**（同上工单01 实例） / 场景A断言实际 90.00 vs 预期 88.67，反推 90×N 唯一整数解 {88,100}/2 → 造数挂的真实 KTI 行 calcType=4 被存量转换逻辑按总分值制转 100——非实施缺陷而是造数与存量行为不匹配 / 断言失败先 tinker 反射打印中间态（monthlyData 逐点 conv 值）定位失真点，区分"实施缺陷 / 造数适配 / 存量口径"三中取一；存量口径失配校准预期值并留档业务疑点，不打回实施方
- **验收方多副本 cp 同步纪律**（同上工单01 实例） / worktree 权威版 cp 到执行副本（容器挂载主工作区）后，代修又发生在权威版，重跑时忘重新 cp → 跑的是旧副本，旧守卫假失败白耗一轮 / 权威版每次改动后、重跑前必 cp 同步并在同一条命令链里完成（`bash -n 权威版 && cp 权威版 执行副本 && bash 执行副本`），杜绝跨命令遗忘
- **代修/热更后浏览器缓存旧 chunk 假性复现已修缺陷**（plan-041-ui/10 实例） / 代修一字修复重编译后点击入口仍走旧行为——静态服务+content-hash bundle 下页面实例还挂着旧 chunk，不看网络面板会误判"修复无效"再返工 / 复测代修效果前必须 `navigate_page ignoreCache: true` 硬重载（或新开 page），并以 dist 产物 grep 特征串先确认服务侧已更新，再验浏览器行为。
- **uni-drag-cell 合成事件拖拽需先长按 350ms**（plan-041-ui/10 实例） / 直接 dispatch touchstart+touchmove 不动——组件内置 `longPressDuration=350`，短按拖不动且无任何报错 / 合成触摸序列异步执行：touchstart 后 `await sleep(450)` 再逐点 touchmove+touchend；mcp drag 工具对该组件无效。
- **uni-app x H5 storage 注入必须用 {type,data} 类型信封**（plan-042-mobile-eval-suite/01 实例）/ localStorage 裸写 JSON 数组/字符串被 uni.getStorageSync 读回时类型不符，`as string[]` 得到垃圾值——perms 注入静默失效（页面表现同无权限，无任何报错）；且假 token 会触发 401→拦截器清空登录态，注入前须真实登录 / 对策：注入值包装为 `{"type":"object","data":[...]}`（观察 uni 真实写入格式确认 type 字符串），先真实账号登录再改 perms 键后 reload；window.uni 在 vapor H5 是空壳（setStorageSync 不是函数），注入只能走 localStorage。
- **MySQL JSON 列读回规范化致字符串断言假阴**（plan-043-eval-backend/01 实例）/ 断言脚本对 JSON 列（schema_json/score_config 类）存入/读回做严格 == 比较必失败——MySQL 8 JSON 二进制存储按键长+字节序重排对象成员、读回文本化带 `": "` 空格（实测存入 177 字符 vs 读回 199，语义等价字面不等）/ 对 JSON 列读回的断言一律 json.loads 后语义比较（脚本封装 json_equiv 助手）；后端"原样透传"验收口径=语义透传非字节透传；数组顺序保留不受影响，前端 parse 后取键无感。
- **文档里的可复制命令块也是交付物**（duo-skills-paging-tag 工单01 实例） / SKILL.md 新增的版本硬校验命令块静态阅读无碍，实跑才暴露三处：以 `origin/main` 为基准，本地落后远端时上游版本行反向进 diff 假通过（实测命中 2 行）；正则 `^[+-][[:space:]]+version:` 被正文缩进示例行冒充；行尾 `#` 注释在交互式 zsh 下 `parse error` / 凡交付物含「给用户复制的命令块」，验收逐字复制实跑：bash + 交互式 zsh（`zsh -f -i`）各一遍，场景至少含「应拦截」负例 + 「应通过」正例 + 「基准漂移」（本地落后 / 分叉，用临时裸仓作 origin 真推一个提交再 fetch）；对「旧写法会假通过」的判断用对照命令坐实命中数，不以推演下结论；合入前在真实仓库对最终 diff 复跑一次。
- **列表验收只看「有数据」不看「数据会涨」**（duo-skills-paging-tag / pc-merchant-manage 实例） / PC 员工管理列表接口全量取数、页面全量渲染，交付与验收都只断言「行数 = 现有员工数」——列表会随业务累积却没有任何分页 / 改动含会增长列表时按套件必验项取证：造 31 条以上，断言接口带分页参数且单次返回 ≤30、页面渲染行数 ≤30、分页控件或「加载更多」入口可见、第 2 页与第 1 页不重叠，并留「第 1 页 + 分页控件」「第 2 页」两张截图；存量未分页列表写进【不修留档】并建议另开票。
- **双轴审查查出简报转写缺陷：定责编排方 → 验收代修 + 回写 spec，不走 reject**（duo-skills-paging-tag 工单02 实例） / Standards 轴判「列表类改动须有两张截图」适用面过宽为阻塞、Spec 轴判基线漏「允许隐藏控件」分句，根因都在编排方简报而非实施——走 reject 只会让实施方拿同一份简报再错一次，Rejects 满 2 还要升级人工 / 先定责任归属：实施忠实复现简报口径 = 编排方缺陷，按「验收方代修尺度」在实施分支追加提交（工单 Comments 如实记录行号与责任），spec 对应条款追加订正备注（审查员顺带发现的边界口径差也一并订正，如 ≤30 与「不足 30」在恰 30 条处差一条，取按页语义），请两轴对增量复核回执后再裁决；派工侧预防对策见 duo-dispatch 同日条目。
- **内滚布局要「整页含底部控件」的图：临时拉高视口再拍，不用 fullPage**（pc-merchant-manage 工单09 验收代修实例） / 分页控件在内容区滚动容器底部，`fullPage: true` 仍只得 1440×900 视口图，靶行与控件不在图里；按固定像素值拉高也不可靠（行高估算偏差）/ 截图前按内容容器 `scrollHeight` 加各滚动祖先 `scrollTop` 现算高度，`setViewportSize` 临时拉高、拍完恢复（`shotTall()`），并断言目标元素 `boundingBox` 落在新视口内；只看局部仍用「先 `scrollIntoViewIfNeeded()` 再补拍」。
- **含内置凭据的演练脚本禁用 `bash -x` 诊断跑；排查凭据泄漏只报形态不报取值**（pc-merchant-manage 分流取证实例） / `bash -x tests/xxx.sh > x.out` 把脚本内置的库口令随 xtrace 逐行回显进输出文件（三份诊断文件各 3 / 61 / 12 行带凭据，普通跑法的输出 0 行），诊断产物成了明文凭据落盘；复盘时用无边界、忽略大小写的 `pwd[a-z_]*` 做词形统计，又把口令取值的片段咬进了工具输出 / 诊断只用 `bash -n` 与脚本自带的 verbose 开关；已产生的输出文件仅留本机、不入库不外传，处置须授权；排查泄漏只输出行号 / 长度 / 类别（掩码、哈希、明文），关键词统计加词边界（`\bpassword\b`），不用 `-o` 打印命中内容。
- **Playwright 库期望的浏览器版本与本机已装版本漂移**（同上实例） / 库升级或换机后 `chromium.launch()` 报 `Executable doesn't exist`，Playwright MCP 报 `Browser "chrome-for-testing" is not installed`——期望版本号与 `~/.cache/ms-playwright/` 已装版本不一致 / 本地脚本 launch 显式带 `executablePath` 指向已装版本目录；MCP 缺期望版本时不擅自 `playwright install`（下载安装属需授权动作），降级为本地脚本做渲染检查，报告如实注明「MCP 不可用，已用本地脚本」。
- **取证脚本的判据要对齐真实使用方式与统计口径**（工单09 验收实例） / 三次假结论同源：①报告渲染自检先逐图 `scrollIntoViewIfNeeded()` 再判 `naturalWidth`——恰好替 `loading="lazy"` 触发了加载，5 图「全 PASS」，而用户 file:// 直开不滚动时首屏外图是破的（既有教训 v1.4.2 因此再犯）；②同仓三个脚本三种植入格式（`PASS <n> <名>` / `PASS | <名>` / `OK` `XX` `WARN` 前缀），凭印象写正则两次空匹配；③run-all 摘要行是「通过/总数」、JSON 是「通过/失败」，对照列因此全「否」/ 自检复刻用户的打开方式（不滚动、不强加载）并配一条负例（带 lazy 的样例应 FAIL）；统计先抽 3 行样本对格式再写正则，`grep -c` 得 0 先当「正则错」；两源对照前归一到同一口径。
- **视觉态断言要同时核盒模型，计算色抓不到全局类串扰**（工单10 验收实例） / 告急态 `color` 断言 PASS，徽标却被页面全局 `.alert` 挤歪（内边距 15px、高 16 → 48px），靠读图才发现 / 断言只盯颜色；类名撞全局规则时颜色可以完全正确而盒模型已变 / 视觉态断言至少加一条盒模型断言（padding / 高度 / `offsetTop` 与另一态一致），验收代修 `3e1f1c22` 补「内边距 = 0px 0px」；读图发现「样式怪但断言绿」先怀疑全局类名冲突。
- **定位「哪条规则改了我的样式」用 CDP 取节点命中规则，不靠遍历 `document.styleSheets`**（同上实例） / 在页面里枚举 `document.styleSheets` 找不到 `.alert` 的来源，一度无法定性是哪张表在作怪 / FastAdmin 商家后台的 bootstrap.css 经 RequireJS 按需注入，初始枚举拿不到这张表 / Playwright 下 `page.context().newCDPSession(page)` 后 `CSS.enable` + `CSS.getMatchedStylesForNode`，直接拿到节点命中的全部规则（含来源表与行号）。
- **「重跑就好」的间歇失败不得靠重跑收口，补确定性等待后在最终提交上全量重跑**（同上实例） / 首跑三处告警断言 FAIL，再跑又全绿；根因是等待条件不充分（见 duo-dispatch 同轮条目）/ 只重跑失败的那一套，会留下「其余套件跑在旧提交上」的证据缺口 / 验收方遇到间歇失败必须复现根因、补等待；代修提交后在最终 HEAD 把全部套件重跑取证，报告如实写验收代修与责任归属。
- **PHPUnit 扫描根含 `vendor/` 时用 `<testsuite>` 直系子元素 `<exclude>` 排除；「某写法不生效」先排除路径解析因素**（pc-merchant-manage 分流取证实例） / `phpunit.xml` 用 `<directory suffix="Test.php">.</directory>` 把 `vendor/` 内自带测试扫进套件，PHP 静默 Fatal（rc=255、stdout 空），`run.sh` 只回显 `tail -4` 看不到原因 / 排查时临时配置换了目录、相对路径的 exclude 失配，一度误判「PHPUnit 9.6 的 `<exclude>` 不生效」；复测（配置留在原目录）两种写法均生效，放进 `<directory>` 内部才是非法配置（rc=2）/ `<exclude><directory>vendor</directory></exclude>` 或 `<exclude>vendor</exclude>` 作 `<testsuite>` 直系子元素，实测 `OK (11 tests, 27 assertions)`；探针配置尽量与原配置同目录（相对路径语义一致）或全用绝对路径；PHP 静默 Fatal 看 stderr / 容器 error log，别只 tail stdout。
- **以库方法的返回值判成败前，先跳进被调方确认它真的有 `return`**（test-suite-triage 工单02 实例）/ `WanlChat::bind()` 用 `GatewayClient::bindUid()` 的返回值判成败，而该客户端方法无 `return`（恒 null）→ 判失败提前返回 → 会话从不写入 → 断连回池钩子读不到 uid，网关日志 814/814 行 `session_uid=none`，缺陷自引入起潜伏 4 天、没有任何测试抓到 / 审查时对 `if (!$x->m())`、`$res = $x->m(); if (!$res)` 逐处进被调方看返回语句；无返回值的调用只能按「抛不抛异常」判成败；此类服务端缺陷验收期只取证（日志行数、引入提交、最小复现），修复另开票经用户确认，不在脚本票里顺手改。
- **时序类断言成批间歇失败，先看 `docker stats` 再判回归**（同上实例）/ S/P 段 6 条「smoke 帧」断言一轮全败、下一轮部分通过，根因是 chat-server 容器 CPU≈99%（queue 监听热循环），与脚本改动无关；逐条 debug 会白烧半天 / 实跑步前记录各容器 CPU 与负载并写进报告；满核环境下的时序类失败按环境因素归因留档（附 CPU 证据与「同一提交两轮结果」），不计入本票回归；环境成因挂到环境票，脚本票不为它加延时。
- **负向验证先拿到「被测分支确实执行」的证据**（test-suite-triage 工单01/02 实例）/ 验证「SQL 失败时脚本带原因优雅退出」，注入的故障若同时让更早的步骤挂掉，看起来「按预期失败」其实没走到被测分支，证据无效 / 负向用例必须对上三件事：被测分支的专用输出（错误文案 / 清理日志行）、退出码、与正向轮的差异只来自注入的故障；拿不到专用输出即判「未验证」，不得写 PASS。
- **每次验收代修后重跑静态红线检查，归档数字取最终提交上的值**（test-suite-triage 工单02 实例）/ 代修新增的脱敏正则与注释带了口令关键词字面，口令红线检查（新增行含赋值形态的计数）由 0 变 2——初版报告差一点照旧写 0 / 每个代修提交后重跑：`git diff <基线> | grep '^+' | grep -ciE …`（只报计数）、库名命中、`php -l` / `bash -n`、回归红线计数；代修自身的打码正则与注释用「--键=值」通配写法，不含检查关键词字面。
- **跑器从输出取数前，先盘点全部套件汇总行的字面**（同上实例）/ 12 个套件四种汇总行字面（`== 结果：PASS= FAIL= ==` / `== S13 结果：… ==` / `S15汇总: …` / CHAT 的 `== 结果摘要 ==` + 独立一行），`grep -oE "PASS=[0-9]+" | tail -1` 恰好对全部套件成立，但同一姿势解析 `SKIP=` 会漏掉「正常路径无 SKIP 段」的套件 / 改跑器或写取数命令前 `grep -nE 'PASS='` 盘点字面清单写进票里；取数按「末次同时含 `PASS=` 与 `FAIL=` 的行」整体解析、缺段当 0；报告里的计数一律从日志末行取。
- **验收期的「基线对照跑」也是一次会产生残留的执行**（同上实例）/ 为分辨「13 条 FAIL 是存量还是回归」直跑了基线版演练，它在 D8 中断处留下 1 行标记消息（只增不减的残留），票 C 开票时记的 91 与现场 95 对不上，还得回头解释 / 对照优先用只读手段（历史日志、`git show` 静态比对）；必须实跑时跑前记各残留计数、跑后对账，并在承接票 Comments 写明「验收对照跑 +N」；带自清逻辑的新版不能替旧版还账。
- **读含内置凭据的脚本前先定位口令行号，跳过或经脱敏管道再读**（test-suite-triage 票A 验收实例，两天内第二次失手）/ 验收方用 `Read` / `sed -n` 读 `chat-drill.cjs` 的数据库封装段核逻辑，没走脱敏打印，`mysqlExec` 回退行里的本地测试库口令原样进入会话记录（上一次是盘点时用无边界正则配 `-o` 打印命中内容）；两次都不是写进文件，而是回显进会话 / 凡目标文件可能含内置凭据（演练脚本顶部连接命令、`mysql -p`、`PASSWORD=`、`mysqlExec` 段）：先 `grep -n` 只取行号（`cut -d: -f1`），读取范围避开这些行；避不开时经脱敏管道输出（`sed -E` 把连接参数值替换为 `***`）再进会话；失手后当轮如实报告（哪份文件、哪类凭据、进了哪些输出），并提请轮换口令。
- **新增回归单测的区分力要用基线实跑证明，不能停在推理**（test-suite-triage 工单06 实例）/ 修 bug 票带 6 条新单测，Spec 轴子代理只靠推演断言「基线版会让 #1/#2/#6 变红」；编排方把修复文件临时换回基线版（`cp`，不碰 index）再跑新测试，实测 `Tests: 17, Failures: 3` 且恰为这三条，另 3 条在基线上假绿 / 凡「修复 + 回归用例」票，验收加一步变异检查：修复文件换回基线版跑新测试必须出现红，红的集合写进报告「留档」；全绿即测试无回归价值，按验收标准无证据处理。
- **改共享库类前先列全部调用点，据此定最小重启面**（同上实例）/ `WanlChat::bind()` 既可能被 API 侧（php-fpm）也可能被常驻进程（chat-server）调用，若默认「改了聊天库就重启 chat 容器」会断开外部连接持有者；`grep -rn -- '->bind('` 列出调用点全在 api / index / admin 控制器、服务端进程侧零调用，验证只需 `docker restart php-app` + 清 `runtime/temp` / 涉及被多进程加载的库类，简报与验收命令块都先写「调用点清单 → 受影响进程 → 最小重启面」；能不碰常驻进程就不碰，必须重启时走用户确认时机。
- **自定义封装组件的 data-testid 会经 $attrs fallthrough 双落点**（performance-appraisal form-align 工单02 验收实例）/ FaTextarea 等透传型封装组件（未声明 props 经 `v-bind="$attrs"` 下传）把 `data-testid` 同时落在包裹 DIV 与内部原生控件上——`querySelector` 取文档序第一个命中（DIV），Playwright strict 模式对多命中直接超时报二义，报错 aka 列表里其实已给出真身快照 / 断言选择器限定标签：`textarea[data-testid=...]` / `input[data-testid=...]`；遇「waiting for locator 超时但报错 aka 显示元素就在 DOM」先怀疑 testid 双落点，报错快照本身就是可用证据。
- **前端子仓实施票的视觉验证走「实施 worktree 自建 dev server」通路**（同上实例）/ 常驻 demo/dev worktree 正跑别的分支（如 deploy 线），切它的分支污染现场；worktree 缺 node_modules 曾被视为拦路虎 / 实施工单 worktree 内 `pnpm install --prefer-offline`（pnpm workspace 有全局 store 缓存时约 12s）+ `pnpm exec vite --port <空闲端口>` 即可自起 dev，验证完 TaskStop 后 **pgrep 补杀 `vite --port` 孤儿**（TaskStop 只杀 pnpm 不杀 vite 子进程）；build 同一 worktree 代跑（install 就位后 36s 量级）——不依赖、不动用常驻现场。
- **入库型断言用动作前 `MAX(id)` 水位线，不用时间窗计数；取数失败不得回落 0**（test-suite-triage 工单07 实例）/ 「窗口内行数 > 1」在上一动作的行落在同一窗口时必假阳（基线 OK 实为窗口重叠，改判据后转真阳性）；简报原写法取数失败回落 0，`id > 0` 会把历史行全算成新增（验收代修）/ 断言改「动作前取目标表 `MAX(id)`，动作后 `id > 水位线` 且满足状态条件的行数 ≥ 1」；水位线取数失败返回 `NaN` 判无新增。
- **服务端 catch 日志须用配置允许的级别**（test-suite-triage 09 取证实例）/ `Log::record(..., 'info')` 被 `log.level = ['debug','error','sql']` 过滤——catch 块等于静默吞异常，worker 内故障零痕迹（容器内 ptrace/strace 不可用时无法事后取证）/ catch 日志一律 `'error'` 级并带 `get_class($e)` + `file:line` + 业务键；审查时对「catch + 低级别日志」逐处过目。
- **Workerman 3.5.22 独立脚本用 `Timer` 须显式 `\Workerman\Lib\Timer::init()`**（工单06 变异检查实例）/ CLI 探针里 `Timer::add` 回调永不触发且无报错（独立脚本未加载 worker 事件循环初始化）/ 容器内复刻 worker 定时逻辑的探针先 `Timer::init()`，或改用 `pcntl_alarm`/SIGALRM 回调。
- **手册类交付的验证命令须在「成功态」下实测可达**（test-suite-triage 工单04 r1 实例）/ 手册写 `docker top … | grep wanlshop-order` 预期命中，成功态下 WorkerMan 已把进程标题改写成 `WorkerMan: worker process`，照抄必 0 命中；`docker exec php-app command -v ffmpeg` 直接传 shell 内建报 OCI executable not found / 验收按手册命令块原样代跑一遍，以成功态实测输出为准；内建命令须经 `sh -c`。
- **README/文档相对链接以文件自身目录为基准核对**（工单04 r2 Standards 实例）/ `tests/README.md` 内写 `(tests/ENV-RECOVERY.md)`，渲染解析成 `tests/tests/…` 断链而 markdown 源看不出 / 文档类交付的每个相对链接用 `ls <文档目录>/<链接目标>` 实测一遍。
- **合并与 worktree 清理分两步，ff 失败先核 main**（并行票合入实例）/ 合入前清理 worktree 会在 ff 失败时丢掉可复跑现场；`git merge --ff-only` 报非快进时先 `git merge-base` 对比 main 是否被前票推走 / 顺序固定：受控 rebase（实施 worktree 内）→ 复跑关键断言 → ff → 再清 worktree；main 领先时禁用 `worktree remove`。
- **简报参考数字的口径范围须与验收命令一致**（duo-token-opt 工单03 r2 实例）/ 简报写「子代理可关联 34（±10%）」，来源是全语料 B 报表（含 4 个不在冻结切片内的会话共 8 个子代理），而验收命令 `--sessions <13 个>` 只覆盖 26 个——实施正确却被参考数字判偏 / 写进简报的每个参考数字旁标注取数命令与范围（会话集/时间窗/口径），验收代跑用同一命令复核；范围不符时先修简报再派。
- **Spec 轴公式/口径类争议用「变体对照」量化裁定**（duo-token-opt 工单03 r2 实例）/ Spec 子代理指「单票分子多算回执/通知/轮询，恐超 +5%」，实跑却在容差内——无法凭读数判定是噪声还是口径 / 把争议项改成 spec 口径的 /tmp 副本（一行 sed，不动 worktree）跑同一冻结切片：与参考逐位一致即坐实偏差 100% 来自此项（本例 +3.1% → 0.0%），再决定代修 / 公式类争议一律跑变体，用「哪一项解释了偏差」代替「在不在容差内」。
- **验收代修三要件**（duo-token-opt 工单03 r2 / test-suite-triage 工单04 r2 实例）/ 代修不是「顺手改」：须同时满足 ① 正确形态无歧义（spec 原文 + 参考实现双证）② 改动为表达式级 ③ 代修后可逐位验证（输出与参考对齐或读数不变）/ 三要件缺一走 reject；满足则代修入实施分支 + Comments 如实记录代修前后读数——两张一行修复打回会让 Rejects 推到 2 升级人工，不成比例。
- **codex 日志 `tokens used` 粗 grep 会把被写入的脚本源码里的同名字串算进去**（duo-token-opt 工单03 r2 实例）/ `grep -c 'tokens used'` 得 54 块、以为「取首非末」可观测；按被审脚本的真实正则 `^\s*tokens used\s*$`（去 ANSI）每份恰 1 处，零观测差 / 审查子代理报「多块可观测」时先用被审脚本自己的正则复核，再决定代修还是留档。
- **并行会话同仓迭代 main：accept 前 fetch 并核对 main 改动面与本票文件集合**（duo-token-opt 工单03 r2 实例）/ 验收期间 main 被另一会话推进 2 个提交（duo-setup 回灌），直接 ff 必失败 / `git diff --stat <旧 merge-base>..main` 确认与本票无交集后再在实施 worktree 内 `rebase main`，复跑关键断言，核对 `merge-base == main` 后 ff；不干预他会话的提交/推送。
