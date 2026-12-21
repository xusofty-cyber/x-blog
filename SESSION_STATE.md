# SESSION_STATE — session breakpoint

> **Updated**: 2026-12-21 | **Project**: x-blog
> **Feature list**: `gate/feature_list.json` (status via `python3 gate/pass-gate.py status`; not yet initialized)
> **Rule**: one page max. If this file grows past one page, move finished
> work to `CHANGELOG.md` and keep only the breakpoint here. History is not
> state.

## Goal

- Blog runs on the Oracle Osaka VPS (`150.230.6.234`) since 2026-12-01; **no more deploys to Tencent Cloud** (owner decision 2026-12-02). Push to `main` deploys to Oracle via GitHub Actions (workflow repointed 2026-12-02 by muse-yunyan, `1b48c7d`, merged `380386a`). Handover doc `oracle-deploy-and-mail-guide.pdf` (2026-12-02) names Actions as the only auto-deploy; Drone is not part of the documented deploy path. Tencent host kept as fallback only — do not operate on it.
- Every Actions deploy overwrites the server `.env` from the GitHub Secret `BLOG_ENV` — never edit `.env` on the server directly; add new vars to the secret first (handover doc §3.4). `MAIL_ENCRYPTION_KEY` must never be regenerated.
- Mail auth codes are entered by the owner in the admin UI only; agents never read, relay, or record them (including the Feishu QQ table's 授权 column).

## In progress

- Mail admin card wall + bulk import shipped 2026-12-21 (`db7cd67`, Actions success, verified on Oracle): sidebar group list removed (nav keeps group count + ulife link below 邮箱管理）; `/admin/mail` is now search + card grid (one card per group, mailbox buttons), mailbox reading view with group chips + back-to-cards, 全部新邮件 unchanged; add-group form collapsed behind a button; new 批量导入 panel parses pasted Feishu-table rows in the browser (column order free, preview with existing/problem rows, codes never displayed) and posts to `POST /api/mail/import` (JWT-guarded; per-row create/skip/add-missing, IMAP-tested, never overwrites existing codes; `mail.import.spec.ts` 6 tests). Parser in `apps/web/app/admin/mail/import-parse.ts`.
- Owner action pending: import the 8 QQ groups missing from the blog (Feishu wiki「QQ」bitable `UHuiwTmIxijE6okVPlbcgKz8nDd` has 22 QQ, blog has 14 QQ + 2×163 + 1 yeah = 17 groups): 1683221552, 3998411018 (letter marked unused → numeric+foxmail only), 2093600762, 3317524484, 1590745418, 1759379380, 1153473931, 3313058457. After import: 25 groups / 67 mailboxes expected. Agent diffed without reading the 授权 column.
- Others' work landed 2026-12-21 (not by 云舒， rebased onto cleanly): mailboxes admin + public lookup expanded to xsofty.us.ci / agentslife.cc.cd / tmpemail.ccwu.cc (`2861a47`, `cbf9745`, `1cbbab4`, `5b3184a`, `079920f`, merges to `89c3f31`).
- Mail baseline: 17 QqGroups / 44 mailboxes / encrypted-auth total length 1122 on Oracle as of 2026-12-21 (unchanged by the card-wall deploy). Use these numbers for the next mail deploy check; expect 25/67 after the owner's import.

## Next

- [ ] Owner pastes the 8 rows into 批量导入； verify counts become 25 groups / 67 mailboxes afterwards.
- [ ] Verify `/admin/perks` in production browser (stale since 2026-11-17; perks tables exist in production).
- [ ] Optionally set `JINA_API_KEY` in GitHub Secrets `BLOG_ENV` if `linuxdo` encounters Jina rate limits.

## Blocked

- Live PostgreSQL `prisma migrate deploy` and real upstream scraping were not run locally (no local PostgreSQL instance running); unit tests mock `PrismaService` and HTTP responses.

## Last verification

- `2026-12-21`: 邮箱管理卡片墙 + 批量导入（`feat/mail-card-wall-import`，rebase 到他人四域名扩域 `89c3f31` 之上，合并为 `db7cd67` 推 main，Actions run 50717330198 completed + success）。本地全量 `test:api` 16 套件 103 测全过（含新增 `mail.import.spec.ts` 6 测：建组/跳过不改码/补缺失邮箱/单行失败隔离/数字登录失败回退/结果不含授权码）；`build:web` 通过；粘贴解析器用模拟飞书表 TSV 实测（表头跳过、unused 字母忽略、重复行标记、缺码标记、163 行识别）。Oracle 核对：HEAD `db7cd67`，健康 ok，`/admin/mail` 200，未登录 `POST /api/mail/import` 返回 401（路由已注册且受 JWT 保护），运行中 web chunk 含“批量导入/返回卡片墙”，api dist 含 `importGroups`，邮箱数仍 17/44/1122。
- `2026-12-11`: ulife 邮箱搜索报错修复 + 常用邮箱区（`bc6f458` + `4390560`，已推 main，Actions 完成且成功）：根因是列表搜索的 SQL 写成 `ESCAPE '\\'`，发到 MariaDB 变成未闭合的 `'\\''`，带搜索词必报语法错误（API 日志 02:58:21 实测 `near ''\\''`）；改用 `ESCAPE '!'` 做转义符，`%`/`_`/`!` 转义为 `!%`/`!_`/`!!`。另加 `GET /api/mailboxes/:email` 精确取单个邮箱；前端顶部新增“常用邮箱”区，固定放用户指定的 5 个（xjchilli、xusofty、xsofty1983、mail5xhl、xujiahong22），不受翻页/筛选/搜索影响，点“查看收件”在该区行内展开；邮箱行抽成 `mailboxRow` 与主列表共用，同一邮箱被选中时收件箱只展开一次；介绍里过时的“1000 个邮箱”字样已删。推送时远端已有他人提交（`ece7e22`，EMAIL_RE 由 {3,8} 放宽到 {2,12}，正是为 xsofty1983/xujiahong22 查收件 400 而修），已 rebase 到其上再推。本地全量 `test:api` 13 套件 83 测全过、`tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `4390560`，健康 ok，`/admin/mailboxes` 200，邮箱数仍 17/44/1122，API 与前端新代码均在运行的容器里；修复后的搜索 SQL 直接在 api 容器内用容器自身环境连 MariaDB 实测：搜 xjchilli 得 1 条（xjchilli@ulife.vip），汇总 6005/已注册 61（与用户截图一致），含 `%`/`!` 的搜索词不报错。
- `2026-12-04`: 修复侧栏 QQ 分组在 ulife 邮箱页点不开的问题（`fix/mail-nav-prefix`，`e4776eb` 已推 main，Actions 完成且成功）：根因是 `/admin/mailboxes` 以 `/admin/mail` 开头，侧栏 4 处 `startsWith('/admin/mail')` 判断把它误当成邮箱管理页——点 QQ 分组只改选中、不跳到 `/admin/mail`，故看不到邮件；改成精确匹配 `isMailPage`（`/admin/mail` 或 `/admin/mail/` 子路径），并顺带修了同类问题：邮箱管理在 ulife 页不再误高亮、页头标题不再误显示“邮箱管理”。判断逻辑经 node 逐项核对（6 条路径全对），`tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `e4776eb`，健康 ok，`/admin/mail` 与 `/admin/mailboxes` 均为 200，新 layout chunk 含 `/admin/mail/` 精确匹配，邮箱数仍 17/44/1122。推送前虚拟机又换了一次，GitHub 密钥与 Tailscale 主机密钥均被清空，已按老办法恢复（GitHub 指纹 HdJy…、Oracle 指纹 cd/IowO… 均核对一致）。
- `2026-12-03`: ulife 邮箱后台两处调整（`fix/mailboxes-inline-inbox`，`0719c3c` 已推 main，Actions 完成且成功）：侧栏“ulife 邮箱”移到“邮箱管理”正下方（分组列表排在其后）；`/admin/mailboxes` 点“查看收件”在该账号行下方行内展开收件箱（再点收起），标题旁加“刷新”按钮（回第 1 页重新拉取）；翻页/筛选/搜索时自动收起收件箱。本地 `tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `0719c3c`，健康 ok，`/admin/mailboxes` 200，新 chunk 含“刷新中”，邮箱数 17/44/1122 不变。
- Evidence lives in `gate/feature_list.json` (the `evidence` field) and
  `gate/events.jsonl` — not in prose here when the gate is active.
