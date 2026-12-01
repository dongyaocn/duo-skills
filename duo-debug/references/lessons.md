# duo-debug 经验索引（活文档）

条目格式：**标题**（实例）/ 现象 / 根因 / 对策。按步骤只读对应小节：

```bash
awk -v s="## 根因定位" '$0==s{f=1;print;next} /^## /{f=0} f' <技能目录>/references/lessons.md
```

| 何时读 | 读哪一节 |
|---|---|
| 开始取证（§1） | 复现与取证 |
| 根因不明确（§2） | 根因定位 |
| 动手修与上线（§3） | 修复与部署 |
| 修复后验证（§4） | 验证与汇报 |
| 写档案 / 回灌（§5） | 归档与回灌 |

## 复现与取证

- **先分清回显机制再排查**（snsxny 商家端会话接待 2026-11-30 实例）/ 用户报"发出去的消息界面没回显"，前端代码里找不到 append 逻辑 / 该页回显 = 定时轮询重拉 history（8 秒），不是本地 append；轮询窗口内看不到属正常，超过了才是接口没返回 / "消息没显示"类先问"这段文字是怎么到屏幕上的"，轮询型看接口响应，推送型看 WS 帧。
- **nginx 访问日志与容器 TZ 多为 UTC**（snsxny 2026-11/12 实例）/ 用日志时间对不上用户报障时刻，差整整 8 小时 / 服务器 nginx 与 docker 容器默认 UTC / 取证前先 `date` 两侧对比，对账时统一换算为北京时间再比对。
- **接口复刻要抄前端真实传参姿势**（snsxny 2026-12-01 实例）/ curl 按直觉传 JSON 字符串返回假成功，页面却 500 / 前端用 Qs 序列化成 `params[0][id]=` 数组格式，接口按数组解析 / 浏览器 network 抄 Query String 原样复刻；XHR 头只给真正期望 JSON 的接口，裸 GET 取页面。
- **三面对不上就是没找到**（通用）/ 接口 500 时间点在日志里找不到对应 `[ error ]` / 日志级别过滤（框架 `log.level` 不含 info）、日志按进程分文件（FPM `DD.log` vs CLI `DD_cli.log`）/ 列出全部日志文件按 mtime 找，`[ error ]` grep 带上下文 5 行取栈帧。

## 根因定位

- **单条异常消息体让整页崩**（snsxny 手机端聊天 2026-12-01 实例）/ 商品卡片不渲染 + 后续整页白屏，console 一条 TypeError / v-for 渲染对方 goods 卡时 `item.goods.xxx` 缺字段抛错，Vue 渲染中断波及整页；systemText 等系统消息字段形态与普通消息不同 / 渲染前按消息类型分支 + 每个嵌套取值加守卫；同族消息类型全部过一遍，不只修报出来的那种。
- **缺列只补报出来的那一列**（snsxny 2026-12-01 实例）/ 订单面板 1054 指向 `seller_remarks`，补完另处又报 `price_limit` / 本地基线与生产结构漂移是多处同时存在的 / 1054/1146 一律跑全量 schema 比对（`information_schema` 两边导出 diff），CRITICAL 清零才算完；比对方向要判读——生产更宽/更多不咬人，生产更窄/缺枚举值才是阻断。
- **常驻进程"偶发不生效"先查连接寿命**（snsxny 坐席回池 2026-12-01 实例）/ 坐席离线回池写库偶发失败、无业务错误日志，只有 `Connection::close(): send of 5 bytes failed with errno=32 Broken pipe` / Workerman BusinessWorker 常驻，MySQL 连接被 `wait_timeout` 回收后下次写库抛异常被 `catch` 吞 / 写库前 `Db::close()` 强制重连并重试一次；排查常驻进程一律开 `error` 级日志（info 级可能被过滤）。
- **框架 info 日志被过滤，排查输出要用 error 级或 echo**（snsxny chat-server 2026-11-29 实例）/ 在 BusinessWorker 里 `Log::record(..., 'info')` 什么都不见 / TP5 `log.level` 配置只有 debug/error/sql / 排查用 `[diag]` 前缀 echo 或 `error` 级；CLI 下 `Log::record` 立即落盘，FPM 下请求结束才落。
- **样式类缺陷要找共同组件根因**（snsxny input 高度 2026-12-01 实例）/ 多个页面输入框高度过低、输入内容被截 / 全站共用的 UI 库 `uni-input` 在特定容器下高度塌陷（flex 拉伸 / `min-height` 缺失） / 先定位共用组件再全仓 grep 同组件的使用处逐页修，用户明确要求"其他类似的地方也需要检查"时审计清单写进档案。
- **新代码上线后常驻进程不生效 ≠ 部署失败**（snsxny 2026-12-01 实验核实）/ 文件已更新、FPM 已 reload，WS 业务行为仍旧 / GatewayWorker 的 `eventHandler` 类在子进程 `onWorkerStart` 内才自动加载，老 worker 仍在跑旧类 / 查加载时机：子进程加载的用 USR1 换代即可；主进程加载的才需重启。发信号前核 master 命令行防误伤同机其他 Workerman。

## 修复与部署

- **守卫类修复要同时修数据源头**（通用）/ 加了 `isset` 守卫后 500 消失，但脏数据持续产生 / 只在消费端兜底，生产端仍在写异常形态 / 档案里写明"守卫 + 源头"两处，源头暂不修的注明并留档。
- **部署脚本在 commit 之后中止，不要重跑整脚本**（snsxny 2026-11-30 与 12-01 两次实例）/ 子树核对段判"未变化"中止，此时 commit 已落、tag 已打 / `read -r a b c < <(git rev-parse A B C)` 只读首行（每哈希一行），其余变量为空 / 子树核对逐个 `git rev-parse HEAD:<dir>`；中止后写 finish 脚本从断点续跑（校验 HEAD/tag/工作区净 → 核对 → 清缓存 → reload → 重载），避免二次 commit/二次 tag。
- **回退点 tag 指向"变更前"而非"变更后"**（snsxny 2026-12-01 实例）/ 热修脚本按"上次发版 tag == HEAD"校验，误判基线异常中止 / `pre-release-*` 是发版前状态（HEAD 的祖先） / 校验 `git merge-base --is-ancestor '<tag>^{commit}' HEAD`；每次变更另打 `pre-<类型>-<日期>` 指向当前 HEAD。
- **WSL `/tmp` 在会话间隔会被清空**（snsxny 2026-12-01 实例）/ 上一会话放 `/tmp` 的部署脚本下一会话 Edit 报不存在 / WSL 发行版空闲回收 `/tmp` / 过程脚本一律放项目 `temp/`（gitignored）或服务器 `/root/rel-*/`，本地与服务器各留一份并核 md5。
- **从 git 补丁提取新 blob 哈希**（snsxny 2026-12-01 实例）/ `grep -A1` 取 `index` 行总落空 / 上下文行带 `-` 前缀；`split(...,"..")` 的 `..` 是正则任意两字符；路径带 `a/` 前缀 / `awk '/^diff --git/{f=$3} /^index /{split($2,x,"\\.\\."); print f, x[2]}' | sed 's#^a/##'`。
- **H5 构建产物目录名与平台名不一致**（snsxny 2026-12-01 实例）/ `publish --platform h5` 成功后 `ls unpackage/dist/build/h5` 报不存在，误判构建失败 / HBuilderX 导出到 `build/web` / 判据看日志"导出Web成功"路径；打包用 `tar --transform 's,^web,h5,'` 对齐服务器脚本要求的顶层目录名。

## 验证与汇报

- **进程级验证 ≠ 功能级验证，汇报必须分开说**（snsxny 2026-12-01 实例）/ 部署脚本全绿：文件特征命中、worker 换代、握手 101，用户刷新后才发现行为不对 / 这些只证明"新代码在跑"，不证明"业务路径正确" / 汇报三问的"需要你配合"列明"请刷新 XX 页实测：①…②…③…"；按用户指示跳过的验证项（如消息推送端到端）如实写"未验证"。
- **换代瞬间的 Broken pipe 日志属无害**（snsxny 2026-12-01 实例）/ USR1 后 CLI 日志 3 条 `Connection::close(): send of 5 bytes failed with errno=32 Broken pipe`，像部署出了问题 / 旧 worker 退出时析构早已超时断开的 MySQL 连接 / 计入"已知无害"清单，不算新增 error；新代码若加了重连正说明针对此。
- **接口无参返回「未知参数」不是故障**（snsxny 2026-12-01 实例）/ 复核脚本打 `api/common/init` 得 `code=0 未知参数` / 接口要求 `version` 等必填参数 / 复核用完整参数形态，或把该接口换成无参可用的接口。
- **一次问完分级，不逐条打断**（用户指令 2026-12-01）/ 六条报障逐条问"修不修"被用户叫停："别再一个问题上卡主不前进" / 诊断完合并一次 AskUserQuestion（A 热修 / B 入票 / C 留档），验证环境不可用的记录阻塞点转下一项。

## 归档与回灌

- **诊断档案四列表 + runbook + 回退点**（snsxny 2026-12-01 实例 `.scratch/handoffs/2026-12-01-hotfix-release-1.4.3.md`）/ 事后没人记得哪个 BUG 对应哪个提交 / 「报障 / 根因 / 处置 / 落点」表，加部署步骤（可复用 runbook）、全量门禁结论、回退方式三表 / 入库脱敏：无库口令、无生产库名、无密钥路径；用户定规（如"表结构迁移必须明确上线步骤"）同步固化到项目 CLAUDE.md 与发版 skill。
