---
name: duo-code-review
description: "Review the changes since a fixed point (commit, branch, tag, or merge-base) along two axes: Standards (does the code follow this repo's documented coding standards?) and Spec (does the code match what the originating issue/spec asked for?). Runs both reviews in parallel sub-agents and reports them side by side. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\". duo 套件组合件，duo-review 步骤①的审查底座。"
metadata:
  version: "1.2.0"
---
> 改编自 total-typescript（Matt Pocock）skills 套件的 code-review（本仓库 .claude/skills/code-review），双轴机制与 smell 基线保持不变。

Two-axis review of the diff between `HEAD` and a fixed point the user supplies:

- **Standards**: does the code conform to this repo's documented coding standards?
- **Spec**: does the code faithfully implement the originating issue / spec?

Both axes run as **parallel sub-agents** so they don't pollute each other's context, then this skill aggregates their findings.

宿主项目可能没有配置工单系统约定。若 `docs/agents/issue-tracker.md` 不存在，跳过工单系统相关步骤，spec 来源按第 2 步的后续顺位获取。

## Process

### 1. Pin the fixed point

Whatever the user said is the fixed point (a commit SHA, branch name, tag, `main`, `HEAD~5`, etc.). If they didn't specify one, ask for it.

Capture the diff command once: `git diff <fixed-point>...HEAD` (three-dot, so the comparison is against the merge-base). Also note the list of commits via `git log <fixed-point>..HEAD --oneline`.

Before going further, confirm the fixed point resolves (`git rev-parse <fixed-point>`) and the diff is non-empty. A bad ref or empty diff should fail here, not inside two parallel sub-agents.

### 2. Identify the spec source

Look for the originating spec, in this order:

1. Issue references in the commit messages (`#123`, `Closes #45`, GitLab `!67`, etc.), fetched via the tracker workflow if the host project documents one.
2. A path the user passed as an argument.
3. A spec file under `docs/`, `specs/`, or `.scratch/` matching the branch name or feature.
4. If nothing is found, ask the user where the spec is. If they say there isn't one, the **Spec** sub-agent will skip and report "no spec available".

### 3. Identify the standards sources

Anything in the repo that documents how code should be written, such as `CODING_STANDARDS.md` or `CONTRIBUTING.md`.

On top of whatever the repo documents, the Standards axis always carries the **smell baseline** below: a fixed set of Fowler code smells (_Refactoring_, ch.3) that applies even when a repo documents nothing. Two rules bind it:

- **The repo overrides.** A documented repo standard always wins; where it endorses something the baseline would flag, suppress the smell.
- **Always a judgement call.** Each smell is a labelled heuristic ("possible Feature Envy"), never a hard violation. Like any standard here, skip anything tooling already enforces.

Each smell reads *what it is* → *how to fix*; match it against the diff:

- **Mysterious Name**: a function, variable, or type whose name doesn't reveal what it does or holds. → rename it; if no honest name comes, the design's murky.
- **Duplicated Code**: the same logic shape appears in more than one hunk or file in the change. → extract the shared shape, call it from both.
- **Feature Envy**: a method that reaches into another object's data more than its own. → move the method onto the data it envies.
- **Data Clumps**: the same few fields or params keep travelling together (a type wanting to be born). → bundle them into one type, pass that.
- **Primitive Obsession**: a primitive or string standing in for a domain concept that deserves its own type. → give the concept its own small type.
- **Repeated Switches**: the same `switch`/`if`-cascade on the same type recurs across the change. → replace with polymorphism, or one map both sites share.
- **Shotgun Surgery**: one logical change forces scattered edits across many files in the diff. → gather what changes together into one module.
- **Divergent Change**: one file or module is edited for several unrelated reasons. → split so each module changes for one reason.
- **Speculative Generality**: abstraction, parameters, or hooks added for needs the spec doesn't have. → delete it; inline back until a real need shows.
- **Message Chains**: long `a.b().c().d()` navigation the caller shouldn't depend on. → hide the walk behind one method on the first object.
- **Middle Man**: a class or function that mostly just delegates onward. → cut it, call the real target direct.
- **Refused Bequest**: a subclass or implementer that ignores or overrides most of what it inherits. → drop the inheritance, use composition.

**列表分页基线（30 条红线）** — unlike the smell baseline above, this one is a hard checkpoint, not a judgement call:

- **会增长列表**: data from a collection that accumulates with business (table rows, logs, orders, messages, files, members…), whatever the presentation — table, card stream, message stream, dropdown or dialog list. **天然有界列表** (enumerations, permission points, province/city dictionaries: a hard, enumerable cap) are exempt only when the cap basis is stated in the issue scope or a code comment; no stated cap → not exempt.
- **Compliant shape** — all three required: the list endpoint takes pagination params (`page/pageSize`, `offset/limit` or a cursor) and returns ≤30 rows per call; the UI offers a paging affordance (page numbers, prev/next, pull-up load-more or infinite scroll) — it may stay hidden while the whole list fits one page (≤30 rows), but the endpoint's paging capability is never exempt; no "fetch everything, then slice on the client" — virtual scrolling is not a paging equivalent.
- **Severity**: a growing list **added** by the diff that fails any of the three → blocking hard violation; a pre-existing unpaged list the diff merely **touches** → report as 存量 for the record (suggest a follow-up ticket; not a forced fix).
- **Detection** — server side: a list query with no `page()` / `limit()` / `paginate()` / `LIMIT`, a whole-table `select()` on a growing table, an incoming `page` param that gets ignored; client side: `v-for` / `.map` / `.forEach` rendering the full list response, request params without `page` / `pageSize` / `limit`, `.slice()` client-side paging over a full response.

**列表检索区基线（检索区六条）** — also a hard checkpoint, not a judgement call. It applies to every search / filter area (检索区、筛选条、查询表单) and every "pick a business object" dropdown (先选批次、先选模板…再看列表) that the diff **adds or reworks**. The test is real-world use: could a person who only knows the business facts find the row?

- **禁用 ID 检索**: no search condition keyed on a primary key / record ID / snowflake ID — people only know business identifiers (编码、名称、手机号、工号…). A parent-scope id carried implicitly by a picker (选中批次后列表带 `batchId`) or seeded from the route does not count. Detection: a label / placeholder containing「ID」「id」; a request param named `id` / `*Id` whose value comes from a text input the user types.
- **按列的重要程度排检索项**: which fields become filters, and in what order, follows the business importance of the columns — the field people most often use to find one record goes first and most prominently; rarely used fields go last or are dropped; do not turn every table column into a condition. The basis must be written down (the ticket / brief's「列 → 是否检索 → 排序理由」table); when it is not, judge by「业务上最常用的查找字段」and list the actual order in the report for a ruling.
- **下拉必须可检索**: every select is searchable (Element Plus `filterable`, filtering on the label by default). A fixed small enumeration (≤10 options that never grow with business) is exempt only when the cap basis is stated.
- **选项会增长就用远程检索**: when the options come from a growing collection (users, organizations, batches, templates…), the select must search remotely — a request only after the user types, with a row cap (≤30) and debounce; never pull the whole list and filter on the client. With an empty keyword show a default shortlist (recent / common N) or a prompt to type first.
- **同字段多选要有结论**: when a field has many values and people often need「同时看几个」(status, organization, evaluator…), support multi-select — an array / comma-joined request param backed by an IN condition, with the param shape written into the contract. Deciding it does not apply is fine, but the reason must be written; no decision = not compliant.
- **交互完整**: Enter triggers the search; both 查询 and 重置 exist; 重置 clears every condition and re-queries from page 1; changing a condition returns to page 1; selected values are clearable (`clearable`); options show the business name, not an ID; remote search shows loading and a「无匹配」state.
- **Severity**: a search area **added or reworked** by the diff (its data source or its form items rewritten) that breaks any rule → blocking hard violation; a search area the diff merely **touches** while leaving it as it was → report as 存量 for the record (suggest a follow-up ticket; not a forced fix).
- **Detection**: `<el-select` without `filterable`; a `filterable` select whose options come from a whole-list endpoint (no `remote` / `remote-method`); a text input for an id inside the search form; a placeholder like「请输入 ID」; no 重置, or a reset that does not return to page 1; multi-select values joined into a string with no matching IN condition server-side.

**编码填写基线（编码三条）** — a hard checkpoint too. It applies to every create / edit form (dialog or page) the diff **adds or reworks** in which the user fills in a business code (编码 / 代号 / 标识 — 模板编码、职级编码、批次编号…).

- **自动生成、允许修改**: on create, the code box comes pre-filled by a rule (the rule is written in the ticket / brief: fixed prefix + date / sequence, derived from the name, derived from the parent code…) and the user may change it — never a blank required box waiting for a human to invent a code. Editing an existing record never overwrites the saved code; clearing the box allows regenerating.
- **防重复机制**: the backend checks uniqueness on save against the stated unique key and answers with a readable message (形如「<对象>编码已存在：<编码>」); a unique index backs it up and a concurrent duplicate-key error is translated into the same message. On the frontend, when a duplicate-check endpoint exists, the code box warns on blur / debounced input; when a save is rejected the form stays open, keeps its contents and focuses the code box.
- **生成规则与校验一致**: an auto-generated code must pass the backend's existing validation (charset, length, case, uniqueness); if generation fails (sequence exhausted…) it must not silently yield an empty value.
- **Severity**: a form **added or reworked** by the diff that breaks any rule → blocking hard violation; a form the diff merely **touches** and leaves as it was → report as 存量 for the record.
- **Detection**: a create form whose code input has a「请输入编码」placeholder and no default value; a save path with no duplicate branch, or no unique index behind it; a dialog that closes / clears its contents after a duplicate rejection; a generated value that fails the validator.

**交互连贯度基线（交互八条）** — a hard checkpoint on UI diffs (pages, dialogs, menu entries). It applies to every page, dialog and menu the diff **adds or reworks**. The test is whether a person can finish each task without stopping to wonder; anything that would make a user frown is a finding. Review it by walking each user task through the code: 进入 → 查找 → 新建 / 编辑 → 保存 → 回到列表看到结果 → 删除 / 归档.

- **操作连贯**: one task, one unbroken line — after save the dialog closes, the list refreshes on its own and the new row is visible; no meaningless extra step (再点一次确定、回去再点一次查询), no dead end after a success.
- **没有死按钮**: every visible button does something with feedback; a button that cannot act in the current state (发布 before the record exists) is hidden or disabled with a reason — never visible, clickable and silently ignored.
- **按钮的排列与命名符合惯例且全局一致**: the primary action (保存 / 提交 / 确定) sits where the project puts it and cancel sits apart from it; destructive actions (删除 / 归档) are kept away from the primary action, styled as dangerous and confirmed with a message that states the consequence; the same action keeps the same name everywhere; an operations column with more than four actions collapses the rest into「更多」.
- **菜单的排列与命名讲得通**: menu order follows the business flow or usage frequency (配置 → 批次 → 填答 → 统计 → 报告), sibling items sit at the same granularity, no group wraps a single child, names are in the user's language, and menu / page title / breadcrumb / tab all say the same thing.
- **表单填写顺手**: required marks are shown; validation is immediate (on blur) with the message next to the field; Tab order matches the visual order; Enter submits from a single-line input and never loses what was typed; defaults are sensible; leaving with unsaved changes is warned about.
- **反馈及时、说人话**: every action gives feedback — loading while running, a success toast, the real reason on failure in business language (「职级编码已存在：GL1」, not「code 1999」); a rejected save keeps the form open and moves focus to the offending field.
- **空态与无权限**: an empty list says what to do next (「暂无模板」+ a 新增 button), not a blank table or two stacked empty states; loading shows a skeleton / loading state; actions the user lacks permission for are hidden (or disabled with a reason, per project convention).
- **状态不丢也不串**: filters, pagination and scroll do not vanish unexpectedly on returning from a detail page, and are not carried over stale into another page; a mis-click on the mask never wipes typed input.
- **Severity**: a page / dialog / menu the diff **adds or reworks** that breaks any rule → blocking hard violation; one the diff merely **touches** and leaves as it was → report as 存量 for the record.
- **Detection** — code level: a handler that can return without any message (dead button); a success path that does not close the dialog or re-query the list; an `el-table` `empty-text` plus a separate `el-empty`; a visible button whose `v-if` does not match the state its handler needs; a confirm box whose text does not say what happens; a menu title that differs from the page heading / breadcrumb. Runtime evidence belongs to duo-review ④.

**页面职责基线（页面四条）** — a hard checkpoint on the shape of the UI. It applies to every route, page component and menu the diff **adds or reworks**. The test is that a page does one job for one kind of user, and that frequent things are easy to reach.

- **常用项不进多级子页**: frequent operations and configuration items are reachable within two clicks after login (top navigation → page; a sidebar group title is not a click). Nothing frequent sits three or more menu levels deep, nor behind a page that leads to a sub-page (先进某个页面再进子页面才能做到的常用功能). Deep levels are for rare, expert-only items.
- **列表不与其它展示同页**: a list page is a list — search, table, paging, row actions. Charts, dashboards, statistics cards, detail panels and other display modes get their own page; they are not stacked on the list page.
- **一页一事**: one page serves one business — one domain object or one step of a flow. Two businesses (名单 and 评价关系, 填答 and 统计…) are two pages, not two blocks on one page.
- **一页一类角色**: one page serves one kind of role and shows only that role's business and data. Admin configuration, evaluator filling, subject viewing… each has its own page; a page never switches its whole content by role (`v-if="isAdmin"` blocks) or mixes two roles' data on one screen.
- **Severity**: a route / page / menu the diff **adds or reworks** that breaks any rule → blocking hard violation; one the diff merely **touches** and leaves as it was → report as 存量 for the record.
- **Detection**: a route component that imports both a table and chart / stat-card / detail sections; page-level blocks guarded by a role flag; a route nested under another page route (page inside a page); a menu path of three or more levels ending in an everyday item; one page title covering two nouns (「XX 与 YY」) with two data sources to match.

**文案用语基线（文案五条）** — a hard checkpoint on every user-visible string the diff **adds or reworks**: menu names, page titles, breadcrumbs, tabs, buttons, table headers, form labels, placeholders, tips, confirm boxes, empty states, success / error messages — backend messages included. The test is whether a business person reads it the way they would say it themselves (「发起研判」, not「新建批次」).

- **用业务动作，不用数据操作**: buttons and titles name what the person is doing in their own work, not the CRUD on an entity — 新建 / 创建 / 新增 / 添加 + 实体名, 保存一条记录, 数据维护 are programmatic; write the business action (发起研判、安排评价人、定稿评价表…).
- **不露实现词汇**: no IDs, primary / foreign keys, codes, enums, status values, JSON, parameters, field names, endpoint or class names, and no 记录 / 实例 / 数据行 for things people call 批次、人员、评价表; system states appear in business words (草稿 / 进行中 / 已归档), never as raw enum names.
- **说人话、说后果**: tips and confirmations say what will happen (「归档后本轮不能再用，确认归档？」); errors state the reason and the next step in plain words, never a code or a stack; placeholders show an example of what to type.
- **一个概念一个叫法**: the same thing keeps one name across menus, titles, headers, buttons, tips and messages; the project's glossary / term dictionary is the source of truth, and synonym drift (模板 / 表单模板 / 研判模板) is a finding.
- **对照表先行**: the ticket / brief carries a 文案对照表 (程序化说法 → 业务说法) agreed with the business side; every string in the diff is checked against it, and a string missing from the table is raised rather than invented by the implementer.
- **Severity**: strings **added or reworked** by the diff that break any rule → blocking hard violation; strings the diff merely **touches** and leaves as they were → report as 存量 for the record.
- **Detection**: UI strings matching 新建|创建|新增|添加 followed by a technical entity; ID / code / JSON / DTO / 参数 / 字段 / 实例 / 记录 in labels, placeholders or messages; enum names rendered raw; a message that only states a code; one concept under two names on one page.

### 4. Spawn both sub-agents in parallel

**Standards sub-agent prompt** should include:

- The full diff command and commit list.
- The list of standards-source files you found in step 3, **plus the smell baseline from step 3** pasted in full (the sub-agent has no other access to it).
- **Plus the six fixed baselines from step 3** — 列表分页基线, 列表检索区基线, 编码填写基线, 交互连贯度基线, 页面职责基线 and 文案用语基线 (all hard checkpoints) — pasted in full as well.
- The brief: "Report, per file/hunk where relevant, (a) every place the diff violates a documented standard: cite the standard (file + the rule); and (b) any baseline smell you spot: name it and quote the hunk. Distinguish hard violations from judgement calls: documented-standard breaches can be hard, but baseline smells are always judgement calls, and a documented repo standard overrides the baseline. Skip anything tooling enforces. Under 400 words."
- And one more: "Check every list the diff adds or touches against the 列表分页基线: cite file and line, and label each one 新增 / 存量 / 豁免 (quote the stated cap)."
- And one more: "Check every search area and picker dropdown the diff adds or reworks against the 列表检索区基线, every code field against the 编码填写基线, every page / dialog / menu against the 交互连贯度基线 and the 页面职责基线 — walk each user task through the code: cite file and line, and label each one 新增 / 重做 / 存量 / 豁免 (quote the stated basis). For search areas list the actual filter items in their on-screen order; for each page state its business and its role."
- And one more: "Check every user-visible string the diff adds or reworks — labels, names, buttons, headers, placeholders, tips, confirmations, messages — against the 文案用语基线: list the programmatic ones next to a business wording, and flag any string that differs from the brief's 文案对照表."

**Spec sub-agent prompt** should include:

- The diff command and commit list.
- The path or fetched contents of the spec.
- The brief: "Report: (a) requirements the spec asked for that are missing or partial; (b) behaviour in the diff that wasn't asked for (scope creep); (c) requirements that look implemented but where the implementation looks wrong. Quote the spec line for each finding. Under 400 words."
- One more sentence for that brief: "Where the issue or brief asks for pagination, is it implemented, and is the page size ≤30?"
- And one more: "Where the issue or brief defines the search area (filter items, their order, select mode, multi-select decision), the code auto-generation rule and duplicate check, the task lines (进入 → 新建 / 编辑 → 保存 → 回到列表看到结果), or a 文案对照表 for labels and names, is each one implemented exactly as specified?"

If the spec is missing, skip the Spec sub-agent and note this in the final report.

### 5. Aggregate

Present the two reports under `## Standards` and `## Spec` headings, verbatim or lightly cleaned. Do **not** merge or rerank findings, because the two axes are deliberately separate (see _Why two axes_).

End with a one-line summary: total findings per axis, and the worst issue _within each axis_ (if any). Don't pick a single winner across axes: that's the reranking the separation exists to prevent.

## Why two axes

A change can pass one axis and fail the other:

- Code that follows every standard but implements the wrong thing → **Standards pass, Spec fail.**
- Code that does exactly what the issue asked but breaks the project's conventions → **Spec pass, Standards fail.**

Reporting them separately stops one axis from masking the other.
