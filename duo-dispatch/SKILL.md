---
name: duo-dispatch
description: 接收工单号并把 ready-for-agent 工单派给 codex 实施；含历史 reject 反馈时自动携反馈重派同一分支与 worktree
metadata:
  version: "1.3.1"
---

# 派工给 Codex 实施（duo-dispatch）

按工单号派一张已就绪工单：读票、写自包含简报、登记 claimed、建立或复用隔离 worktree、后台启动 Codex，并以三源证据判定完成。**退出码不是完成依据。**

**机器前提**：WSL 发行版名与 node 加载方式（`. ~/.nvm/nvm.sh`）以宿主机器约定为准；文中 `Ubuntu-26.04` 为本机示例。

## 路径约定

- 编排方从当前项目根推导 `<主仓库WSL路径>`：Windows 项目根 `E:\x\y` 对应 WSL `/mnt/e/x/y`；示例 `E:\projects\my-app` 对应 `/mnt/e/projects/my-app`。
- `<仓库短名>` 是主仓库根目录名；worktree 使用 `~/duo-worktrees/<仓库短名>/<feature>-<NN>`，避免跨仓库同名碰撞。
- `<worktree目录名>` 是 `~/duo-worktrees/<仓库短名>/` 下一级目录名，即 `<feature>-<NN>`；可用第 6 步 `<worktree>` 路径的基名确认。

## 输入

- `<NN>`：两位工单号；可搭配 `<feature>` 指明工单目录，未给时从当前 feature 目录识别。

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
8. **子代理阈值与回传格式**：写简报前的素材调研优先内联（`grep` 定位、读指定行段）；仅当主线上下文 ≥30 万且派工后同一压缩段内预计调用很多（如需通读多份长日志、跨仓盘点）时才派取证/调研子代理；实施一律交 codex。子代理回传格式统一为「结论落盘 + 定位回传」：完整结论写 `.scratch/<feature>/tmp/<名>.md`，回传只含结论要点、文件路径与行号，不贴原文。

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

先创建日志文件；首次派工用 `.scratch/<feature>/logs/NN-codex.log` 与 `.duo-last-message.txt`，重派用 `NN-codex-r<M+1>.log` 与 `.duo-last-message-r<M+1>.txt` 区分历史现场。再按工单 01 定案契约原样使用以下模板；`<worktree>`、`<last-message文件>`、`<指令>`、`<日志>` 按本次派工替换：

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c '. ~/.nvm/nvm.sh && cd <worktree> && codex exec -s workspace-write --add-dir <主仓库WSL路径>/.git --add-dir <主仓库WSL路径>/.git/worktrees/<worktree目录名> -o <last-message文件> "<指令>" < /dev/null > <日志> 2>&1'
```

`codex exec` 必须带两条 `--add-dir`：

1. `--add-dir <主仓库WSL路径>/.git`：授予共享主仓库 `.git` 可写权限；worktree 工作区在 WSL 本地 fs，而共享 `.git` 在主仓库。
2. `--add-dir <主仓库WSL路径>/.git/worktrees/<worktree目录名>`：授予共享 `.git` 内本 worktree 元数据目录可写权限。实测只有第一条时，普通 `git add/commit` 仍会在 `.git/worktrees/<名>/` 创建锁文件时被拒绝；两条齐备后才能正常提交。

本次提示词必须是：

```text
阅读 .duo-brief.md 并执行其中全部指令，完成后按简报 DoD 提交到当前分支
```

推荐替换后的形态：

```bash
wsl.exe -d Ubuntu-26.04 -- bash -c '. ~/.nvm/nvm.sh && cd ~/duo-worktrees/<仓库短名>/<feature>-<NN> && codex exec -s workspace-write --add-dir <主仓库WSL路径>/.git --add-dir <主仓库WSL路径>/.git/worktrees/<feature>-<NN> -o ~/duo-worktrees/<仓库短名>/<feature>-<NN>/.duo-last-message.txt "阅读 .duo-brief.md 并执行其中全部指令，完成后按简报 DoD 提交到当前分支" < /dev/null > <主仓库WSL路径>/.scratch/<feature>/logs/NN-codex.log 2>&1'
```

示例：`<主仓库WSL路径>`=`/mnt/e/projects/my-app`、`<仓库短名>`=`my-app`。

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

**三源核对的读取规范**：last-message 直接读（≤1KB）；分支改动用 `git diff --stat`，需要细看再 `git log --format=%s -n 5`；报告四要素用 `grep -c` 逐项计数；codex 日志只在 last-message 缺失时 `tail -n 30`，不得为确认完成而整读。

**已知环境故障（2026-11-24 实例，连续两轮复现）**：codex exec 退出阶段写 `-o` last-message 文件报 `No such file or directory`（疑似实施方按 DoD「.duo-* 不入库」清理 untracked 文件所致），任务以退出码 1 结束但实施完备。处置：`-o` 文件缺失而其余两项齐备时，**以日志文件末尾 stdout 中的 codex 最终完成自述作为 last-message 等价证据**（日志裸重定向含全部输出），在验收归档中如实注明该现场备注；不得仅因 `-o` 缺失判未完成，也不得据此忽略其余两项的实质核验。

## 故障与边界

- **启动失败**：保留工单 claimed、日志与已建现场，报告失败点、命令、日志路径和可见错误；停在该步，不伪造完成报告。
- **重派现场缺失或不洁**：保留工单 `ready-for-agent` 与 Rejects 计数，保留分支、worktree、历史简报与日志；报告缺失/冲突项，不重建现场、不删除历史反馈。
- **超时**：按约定停止等待并报告超时、已流逝时长、日志/last-message/diff/报告当前状态；不猜测成功，不删除现场，等人工裁决。
- **空 diff**：报告三源核对结果与 last-message 摘要，判定未完成；不补写报告、不改动实施产物、不进入验收。
- **报告缺失或四要素不齐**：按未完成处理；可把事实状态写回工单 Comments，但不把 Status 改为 done。

## 经验索引（条目在 `references/lessons.md`，按步骤只读对应小节）

读取命令——把节名换掉即可，只打印该小节（技能目录即调用时给出的 Base directory）：

```bash
awk -v s="## 简报内容与契约" '$0==s{f=1;print;next} /^## /{f=0} f' <技能目录>/references/lessons.md
```

| 何时读 | 读哪一节 |
|---|---|
| 写简报（§2）之前 | 简报内容与契约 |
| 写「验收方代跑命令块」时 | 验收方代跑命令块 |
| 写演练脚本参考实现与 fixture 说明时 | 演练脚本与造数 |
| §6 启动实施前后 | 实施方与 Codex 沙箱 |
| 写「环境教训」节时 | 环境与部署 |
| 连派多票、登记与提交时 | 并行与流水线 |

## 收口联动（v1.0.1）

派工启动（codex 后台跑起、claimed 登记提交）后，**主动执行 `/duo-summary`** 给出当前流水线全景（在实施/待派/阻塞链），多票连派合并一次总结；与验收节点总结同理，不待用户敲命令。

- **每票换会话**：验收收口后的换会话规则见 duo-review 收口联动节。派工启动后等待实施期间，主线只做低上下文占用的整理类工作；不在同一会话里连做「验收 A → 派工 B → 验收 B → 派工 C」多轮。
