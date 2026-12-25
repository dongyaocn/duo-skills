# 页面验收的浏览器：Windows 侧的 Chrome

**定规**（ExamSystem 项目，2026-12-25 用户原话）：「把这个打开浏览器的方式记录到记忆里和duo-test套件中，以后就按照这个方案执行页面的验收测试使用方案」。起因：用户要看自动化浏览器的操作过程，而 WSL 里起的浏览器窗口（含 chrome-devtools MCP 自己起的那个）在 Windows 桌面上显示不出来——用户连说两次「我看不到」，换成 Windows 侧的 Chrome 后「看到了」。

**适用**：WSL + Windows 宿主的开发机上的页面验收（在线取证、浏览器走查），以及给用户演示「走一遍给我看」。**不适用**：原生 Windows / Linux / macOS 开发机——本机浏览器窗口用户本来就看得见，照原做法。

## 三步

### 1. 起实例（`scripts/win-chrome.sh ensure`）

```bash
bash <技能目录>/scripts/win-chrome.sh ensure -p 9335 -u http://127.0.0.1:9713/#/login
# STARTED|9335|…|…|59408
# WIN_CHROME_READY port=9335 cdp=http://127.0.0.1:9335
```

- 在 Windows 侧起一个独立的 Chrome 实例：独立配置目录（默认 `%TEMP%\hsd-demo-chrome`，非默认端口带端口后缀）+ 调试端口（默认 9334），窗口开在用户桌面上；不碰用户平时用的 Chrome 配置。
- 同一端口已有实例时不另起进程，给了地址就在它里面开一个页签。
- 「进程起来了」不等于「连得上」：脚本从 WSL 轮询调试端口（实测约 8 秒就绪），只有打印 `WIN_CHROME_READY` 才算数。
- 派子代理做在线取证之前，编排方先跑一次 `ensure`；子代理只管 `drive`。

### 2. 驱动（`scripts/win-chrome.sh drive`）

步骤脚本是一段 async 函数体，可用 `evaluate` / `realClick` / `clickText` / `shot` / `send` / `sleep` / `fs`，全部说明在 `scripts/win-chrome-cdp.mjs` 文件头（`node win-chrome-cdp.mjs --help`）。

```bash
bash <技能目录>/scripts/win-chrome.sh drive -p 9335 -m http://127.0.0.1:9713/ steps/s1-smoke.js
printf '%s\n' 'return { href: await evaluate(() => location.href) }' | bash <技能目录>/scripts/win-chrome.sh drive -p 9335 -m http://127.0.0.1:9713/ -
```

- `-m` 只认被测地址前缀——Windows 的 Chrome 里还有地址栏弹层、扩展页等别的目标，页签列表不干净。
- `-u`：没有匹配的页签时新开一个。
- 退出码：0 成功；1 步骤出错；2 没有可用页签或参数不对；3 页面不可见（见下一节）。
- 把一组动作写进步骤脚本一次跑完，只把一个紧凑的 JSON 结果带回主线——这是省主线上下文的关键。

### 3. 收（`scripts/win-chrome.sh stop`）

只结束该端口的调试实例（按「命令行里带这个调试端口」找进程）。用户还要看时不要停。

## 真实输入的前提：窗口必须可见（最容易踩）

页面自报 `document.visibilityState === 'hidden'`（窗口被别的窗口完全盖住，或被最小化）时，经调试协议发来的鼠标**移动**能到页面，**按下 / 松开 / 点击全部到不了**——不报错，只是没反应。2026-12-25 实测：登录按钮点了没动静，把窗口提到前台后一次成功。

- 驱动在每次真实点击、每次截图前自检可见性：先试 `Page.bringToFront`（只能切页签，提不动被盖住的窗口）；仍不可见就以退出码 3 交回，`win-chrome.sh drive` 默认自动调 `front` 提前台后重试一次（`--no-front` 关掉，`--front` 强制）。所以步骤脚本要经得起重跑（导航 → 填表 → 点击这类重跑是安全的）。
- 提前台靠 Windows 侧的 `SetForegroundWindow`（`win-chrome.ps1 -Front`）。
- **用户正在用电脑时会很慢**（2026-12-25 实测）：用户的前台是别的应用（终端、浏览器）时，把测试窗口提到前台会被系统的前台限制挡住，驱动只能反复重试、等窗口露出来——一次完整取证因此等了近半小时。安排上：需要大量真实点击的取证尽量放在用户不操作电脑的时段；用户在操作时先做只读部分（只用 `evaluate`，不受影响），并把「一步一点」的脚本合并成少数几个大步骤，减少需要窗口可见的次数。
- 用户在终端里打字时终端在前台，Chrome 窗口多半被盖住——演示或取证期间，每个要点击的步骤都可能触发「提前台」。这是这套方案与用户同时操作桌面的固有冲突；只读步骤（只用 `evaluate`）不受影响。
- 页面内合成事件（`element.click()`）不受可见性影响，但绕过了命中测试——被遮挡的按钮也「点得到」。只能用在菜单、下拉项、弹窗按钮这类导航动作上，取证结论以真实点击为准。

## 坑（均为 2026-12-25 实测）

- **9222 不能用**：那台机器的 9222 被旧的端口转发规则占着（`netsh interface portproxy show all` 可见，NAT 时代遗留、对端已不存在）。Chrome 带这个端口启动不报错，只是静默退到只监听 IPv6 回环 `[::1]`，现象是连接超时而不是被拒绝，配置目录里也不会生成 `DevToolsActivePort`。换端口即可；转发规则属于系统配置，要不要清让用户定。
- **远程调试必须用非默认配置目录**：新版 Chrome 拒绝在默认配置目录上开调试端口，所以一定带 `--user-data-dir`（脚本已带）。
- **WSL 侧调用 Windows 程序要接空输入**：`cmd.exe` / `powershell.exe` 会继承标准输入——经管道把步骤脚本喂给驱动时，先起的 `cmd.exe` 会把管道内容吃掉，表现为步骤返回 `null`。脚本里的 Windows 侧调用已全部接 `</dev/null`。
- **登录脚本是函数形态**：生成器产出的脚本是 `() => { … }`，经 `Runtime.evaluate` 执行时要加括号调用（`'(' + code.trim() + ')()'`）；直接当表达式求值只会得到一个函数，表单是空的。chrome-devtools MCP 的 `evaluate_script` 会自己包一层调用，调试协议不会。
- **门户首页不是登录页**：ExamSystem 的 `#/` 是门户落地页，登录表单在 `#/login`；已登录时访问会跳到工作台。
- **首次加载慢**：新端口的开发服务第一次要预构建依赖，页面会停在「载入中」好几秒——探针多等一会儿再下结论。
- **视口模拟不跨连接**：`Emulation.setDeviceMetricsOverride` 随调试连接断开而失效。`shot()` 在同一次连接里设置、截图、清除；别在连接断开后还以为视口是 1366×768。
- **提示与日期时间框**（同日另一条线的实测）：提交后的提示用页面内轮询读 `.el-message` / `.m-message`——成功提示（Element Plus 的 `.el-message--success`）停留约 3.4 秒，失败提示（vue-m-message 的 `.m-message`）约 0.4 秒就被列表刷新关掉，点击后要立刻开始轮询，否则读不到。日期时间框用真实鼠标点进去 + `Input.insertText` + `Input.dispatchKeyEvent` 回车。
- **同一份菜单 DOM 含全部模块**：head 模式布局里，左侧栏的 DOM 包含所有一级菜单下的条目（不可见的也在）。数「左侧栏有几项」要过滤可见分组（`getClientRects().length && offsetHeight > 0`）；顶栏在 `.header-container`，左侧栏在 `.sub-sidebar`。换项目先探 DOM 再写选择器。

## 多会话并行

- 每个会话（或每个被测特性）用自己的端口与配置目录：9334 是约定默认值，第二个用 9335，以此类推。共用一个实例会互相抢前台，页签也混在一个窗口里。
- 只开、只关自己端口的实例；别的会话的实例不要 `stop`，不要在里面改页面内容。
- 不同端口就是不同的源，登录态互不影响；同一端口上换账号要先退出。

## 与 chrome-devtools MCP 的关系

- 默认配置（`--isolated=true`）下，MCP 在 WSL 里另起一个用户看不到的 Chrome——**不能**再用它做页面验收。MCP 的工具形态（点击、填表、快照）对子代理更顺手，但「用户看得到」是硬条件。
- 要让 MCP 也连到 Windows 侧实例，参数是 `--browserUrl=http://127.0.0.1:<端口>`。接之前先确认三件事（尚未实测）：① 在线取证任务书依赖的 `isolatedContext`（干净登录）在 `--browserUrl` 下还能不能用；② 新开的隔离上下文用户看不看得到；③ 多个会话共用一个实例时怎么分端口。而且 `.mcp.json` 是项目级配置，影响该项目所有会话——改之前让用户明确点头，并给没有 Windows Chrome 的机器留原行为的退路。
