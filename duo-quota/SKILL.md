---
name: duo-quota
description: GLM Coding Plan 多钥匙额度池——逐钥匙活体探测「5 小时 / 每周使用上限」、按优先级自动把 codex 切到可用钥匙（pick --apply）、全部触顶时给最早重置时刻与一次性定时参数；token 只出 sha256 指纹永不回显。当 codex 启动即 429 / 额度触顶 / 要查看或切换 GLM 钥匙时使用，派工前由 duo-dispatch 自动调用。
metadata:
  version: "1.0.0"
---

# GLM 多钥匙额度池（duo-quota）

把「codex 启动即 429」从人工猜额度变成一条命令：**逐钥匙活体探测 → 自动切到可用钥匙 → 全部触顶时给出最早重置时刻与定时参数**。核心脚本 `scripts/glm-quota.mjs`（零依赖，node ≥18），用法全文见 `scripts/USAGE.txt`。

```bash
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs status --probe      # 看全部钥匙：档位 / 窗口 / 用量 / 活体探测
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs pick   --apply      # 派工前：探测 + 自动切 codex（退出码 2 = 全部不可用）
node ~/.claude/skills/duo-quota/scripts/glm-quota.mjs switch --to <label> # 手动切到指定钥匙
```

## 输入

- `<status|pick|switch>`：缺省 `status`；参数与退出码以 `scripts/USAGE.txt` 为准（`--json` 供编排方机读，`--refresh` 忽略「已触顶未重置」缓存）。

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

1. **上限按【钥匙】计，不按账号**：同账号下一把钥匙触顶、另一把照常 200。所以**逐钥匙探测，禁止按 account 去重**——早期按账号去重的版本探到第一把可用就停，codex 却继续用着触顶的那把，第四次启动仍 429。
2. **活体探测是唯一事实源**：对 codex 实际使用的端点（`base_url` + `/responses`）发一条 `max_output_tokens: 16` 的极小请求；200 = 可用，429 响应体含「已达到 5 小时使用上限，YYYY-MM-DD HH:mm:ss 后可继续使用」或「每周/每月使用上限」——**重置时刻只在 429 响应体里**。
3. **额度接口百分比是账号级、另一口径**：`GET /api/monitor/usage/quota/limit` 显示 5 小时窗口仅 8% 时照样 429，不能当作「这把钥匙还能不能用」的依据，只在 status 里作参考列。
4. **用量接口按账号聚合**：`GET /api/monitor/usage/model-usage?startTime&endTime` 对同账号的钥匙返回完全一致的调用数 / token 数——status 据此提示「标签错配」；请求头是 `Authorization: <raw token>`（无 Bearer 前缀）。
5. **上限形态**：按钥匙的「5 小时使用上限」与「每周/每月使用上限」并存，周上限的重置时刻可能在数天后；全部不可用时 `pick` 退出码 2 并打印最早重置时刻与 `M H D Mon *` 一次性定时参数（重置后 2 分钟，避开 :00/:30）。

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
- **zsh glob 中断整行** / 诊断命令末尾带 `~/.codex/config.toml.*` 之类无匹配 glob 时 zsh 报 `no matches found` 并中止整行，后面的 echo 被吞 / 诊断脚本用 bash 或去掉 glob。
