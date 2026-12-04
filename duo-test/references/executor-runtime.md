# 执行者运行手册（duo-test）

启动器、网络三档、连库、浏览器的开法与边界。文中「实测」均指 codex-cli 0.170.0 / WSL；换版本或换机器，先跑一遍 `flags` 和一个最小探针再批量用。

## 1. 启动器

```bash
scripts/run-verifier.sh --prompt <任务书文件> --last <最后回复文件> --card <摘要卡文件> --log <日志文件> \
  [--add-dir <证据目录>]... [--dir <工作目录>] [--label <标签>] [--timeout <秒>] \
  [--local-network] [--db-docker] [--browser] [--wide-network]
scripts/run-verifier.sh flags [--local-network --db-docker --browser]   # 只打印启动参数，一行一个
scripts/run-verifier.sh trust --check                                     # 只读：工作目录是否已被 codex 信任
```

| 项 | 约定 |
|---|---|
| 工作目录（cwd） | 默认 `~/duo-worktrees/.verifier-home`（`DUO_TEST_HOME` 可改）。沙箱可写范围 = 工作目录 + `--add-dir` + `/tmp`；**被验收的 worktree 不在可写范围里**，执行者结构上改不了实施产物 |
| 证据目录 | 用 `--add-dir` 追加，建议 `.scratch/<feature>/evidence/NN-r<M>/<序号>-<标签>/` |
| 任务书 | 自包含的提示词文件（模板见 prompt-templates.md），由 `--prompt` 给路径 |
| 最后回复与摘要卡 | `--last` 是 codex 落盘的「最后一条回复」（自由文字，只当辅助信号）；`--card` 是执行者用工具写成文件的摘要卡（自检对象）。**两者必须是不同路径**：最后回复落盘时会覆盖同名文件 |
| 完成信号 | 启动脚本退出即会话结束。退出码 0 = 会话正常退出、最后回复非空、摘要卡自检通过（给了 `--card` 的话）；124 = 超时；其余 = 异常或未交付。结尾打印一行结束信息、摘要卡结论行，以及 codex 基础配置的指纹前后值 |
| 会话留存 | 始终 `--ephemeral`（codex 历史里不留会话）；审计线索是 `--log` 里的工具调用流水 |
| 后台运行 | 编排方用后台任务方式跑启动器，退出时收通知；不轮询日志 |

启动命令一律写进 bash 脚本文件再执行，不要把一长串 `-c` 参数经 shell 变量展开：zsh 不对未加引号的变量分词，整串会被当成一个参数。

## 2. 网络三档

| 档 | 开关 | 沙箱内可达 | 适用 |
|---|---|---|---|
| 离线（默认） | 不加 | 无网络 | 复跑输出块、回查行号、契约对照、干跑 |
| 只放行本机 | `--local-network` | HTTP(S) 只能经 codex 自带的受控代理访问 `localhost` / `127.0.0.1`；直连与外网都被拦（实测外网请求被拒，日志报 `domain is not on the allowlist`） | 调本机接口、看本机页面 |
| 全开 | `--wide-network` | 本机与外网都通 | 仅在编排方说明理由时用，结束时向用户报备 |

`--local-network` 的机制与代价：

- 它启用 codex 的实验特性 `features.network_proxy`（域名白名单）。沙箱里的代理变量会被改写成 codex 自建的监听端口，认代理变量的工具（curl、python urllib、requests）自动走代理；**不认代理变量的原始 TCP 工具连不上本机端口**（mysql 客户端、JDBC、pymysql 直连数据库端口都不行）。
- 本机 Unix 套接字默认被拦。按路径放行单个套接字的配置项（`features.network_proxy.unix_sockets`）实测三种写法都不生效，所以连库要用 `--db-docker`：它等于 `dangerously_allow_all_unix_sockets=true`，**本机套接字不设限**。这够不到外网，与未开网络时的 codex 会话相同，不算放宽；但要在汇报里写明。
- 机器没装 bubblewrap 时日志有一条 `could not find bubblewrap` 告警；实测限制仍然生效。

## 3. 连库

- 口令不进任务书、不进命令行。用容器自带的环境变量：

  ```bash
  docker exec <库容器> sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -D <库> -N -e "<SQL>"'
  ```

  容器名、库名、快照脚本写在项目自己的环境约定里，技能本身不带任何项目信息。
- 默认只读查询。要写库（造数、清理）只走工单许可的脚本，并且：写前全库快照 → 跑 → 清理 → 再快照 → 逐表比对。只读探针也会落审计行，比对时按账号与时间窗排除或补删。
- 快照口径前后一致：同一个脚本、同一组表。

## 4. 浏览器

`--browser` 让 codex 会话拿到浏览器工具（默认接 `chrome-devtools-mcp`；可用环境变量 `DUO_TEST_BROWSER_MCP_TOML` 换成别的服务内联表）。三件事必须知道：

1. **工具服务由 codex 自己启动，不在沙箱里**；真正打开页面的浏览器实例也不受上面网络档的限制——浏览器本身能访问外网，网络档管的是执行者跑的命令。
2. **预批**：`codex exec` 的审批策略是 never，MCP 工具默认要审批，会直接失败（`MCP tool call requires approval`）。`default_tools_approval_mode` 取 `approve` 才是预批；`auto` 是「按工具注解判断」，非只读工具仍然失败。
3. **目录信任 = 一次性写 codex 基础配置**：只有工作目录被 codex 信任，模型才看得到 MCP 工具。信任只认 `--trust`（或 `~/.codex/config.toml` 里已有的记录），用参数覆盖或配置档放信任都不管用；而 `--trust` 会往 `~/.codex/config.toml` 追加：

   ```toml
   [projects."/home/<用户>/duo-worktrees/.verifier-home"]
   trust_level = "trusted"
   ```

   所以：所有要浏览器的会话固定用同一个工作目录（默认值就是为此设的），这条记录最多出现一次；**首次启用前必须向用户说明并取得同意**，同意后设 `DUO_TEST_TRUST_CONFIRMED=1` 再启动。目录未被信任、又没有这个确认时，启动器拒绝启动并打印这段说明。同一时刻只跑一个带 `--browser` 的会话，避免并发写同一份配置。
   已实测：不带 `--browser` 的运行（离线、`--local-network`、`--db-docker`）不写配置文件。

截图：`take_screenshot` 的 `filePath` 必须显式给、落在证据目录内；不做全页截图（有副作用）。PC 端视口 1366×768。

## 5. 安全边界（写进每一份任务书）

- 执行者不改产品代码、不 `git add/commit/checkout/stash/reset`、不推送、不碰生产环境。
- 写库只走工单许可的脚本，前后快照比对；不按企业整表删、不按 admin 删审计行。
- 凭据不进任务书、摘要卡、证据文件；登录态等敏感物料放文件，任务书里只给路径。
- 执行者的操作被权限或安全检查拦下时：如实回报并停下。编排方不得代做，须向用户报告。
- 收场：停掉自己起的进程、关掉自己开的页签、删掉登录脚本与临时对象，在摘要卡「环境与副作用」里列遗留清单。

## 6. 并发与额度

- 取证会话与实施会话共用 codex 并发名额与模型额度：机器上 codex 会话总数建议不超过 2～3 个；启动前用 `/duo-quota` 看余量。
- 取证会话读的是实施分支的最终提交；实施会话还在写的时候不要起离线取证。
- 多个取证会话并行时，各用独立的证据目录与日志，用标签区分。

## 7. 给派工会话开本机网络

实施会话要跑连库的集成测试时，在 duo-dispatch 的启动命令里追加同样的参数。`run-verifier.sh flags --local-network --db-docker` 会打印这些参数（一行一个），原样抄进 bash 启动脚本。两点注意：实施会话的 cwd 是 worktree（可写），与取证会话的隔离前提不同；开不开由简报写明（「本票测试需要连库」），没写就不开。

## 8. 实测事实速查（codex-cli 0.170.0）

- `codex exec -s workspace-write` 默认无网络；`-c sandbox_workspace_write.network_access=true` 是全有全无，外网也通。
- `codex sandbox` 不能带 `-C`：先 `cd` 到目标目录，再 `codex sandbox -c 'sandbox_mode="workspace-write"' … -- <命令>`。
- `-o <文件>` 在会话启动时就被创建成 0 字节占位；文件存在不等于完成，完成只看进程退出。
- `-c` 的值按 TOML 解析，内联表可用。`features.network_proxy` 这组键用点号写法会解析报错，要用内联表。
- 配置档（`$CODEX_HOME/<名字>.config.toml`，`-p <名字>` 叠加）适合放机器级默认值，但放「项目信任」无效（见第 4 节）。
