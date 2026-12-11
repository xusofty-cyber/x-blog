# SESSION_STATE — session breakpoint

> **Updated**: 2026-12-02 | **Project**: x-blog
> **Feature list**: `gate/feature_list.json` (status via `python3 gate/pass-gate.py status`; not yet initialized)
> **Rule**: one page max. If this file grows past one page, move finished
> work to `CHANGELOG.md` and keep only the breakpoint here. History is not
> state.

## Goal

- Blog runs on the Oracle Osaka VPS (`150.230.6.234`) since 2026-12-01; **no more deploys to Tencent Cloud** (owner decision 2026-12-02). Push to `main` deploys to Oracle via GitHub Actions (workflow repointed 2026-12-02 by muse-yunyan, `1b48c7d`, merged `380386a`; verified by the `082f93c` run, completed + success). Handover doc `oracle-deploy-and-mail-guide.pdf` (2026-12-02) names Actions as the only auto-deploy; Drone is not part of the documented deploy path. Tencent host kept as fallback only — do not operate on it.

## In progress

- Oracle migration landed 2026-12-01 (containers up 23h, health 200 verified 2026-12-02 16:16; `/api/nav` 200, `/admin/nav` 200; mail 16 groups / 43 mailboxes / auth total 1056; nav 2 categories / 3 links). Oracle adaptation `df83ecc` is on GitHub since merge `380386a` (2026-12-02 16:21). Note: Oracle SSH via the egress proxy failed 3× on 2026-12-02 ~16:20 (proxy broken pipe) while the site stayed up — use the Tailscale path instead (`oracle-ampere-osaka-4c24g`, `100.82.192.47`, tunnel proxy `hatch-egress-proxy:3130` + Oracle key); do not treat a proxy failure as the host being down.
- yeah.net mail support shipped 2026-12-02 (`082f93c`, pushed to `main`, Actions run completed + success): `@yeah.net` → `imap.yeah.net:993`, single-mailbox groups like 163, no DB migration. Deployed to Oracle and verified (health ok, `/admin/mail` 200, mail counts still 16/43/1056). User adds `xjchilli@yeah.net` in `/admin/mail` with their own authorization code (never via chat).
- Ship ulife.vip 邮局后台 (`/admin/mailboxes`, `apps/api/src/mailboxes`): 1000 个邮箱列表/搜索/收件查看 + Muse 注册标识，部署到腾讯云 `/home/ubuntu/projects/x-blog`。
  **2026-12-02 修正：部署目标已改 Oracle，上面“部署到腾讯云”作废；推 main 经 GitHub Actions 部署到 Oracle（见 Goal）。**（另：`8e20aa1` 与 `df83ecc` 均已在 GitHub main 上。）

- Feature branch `feature/ulife-mailboxes-admin`（未推送，需用户授权后推 main 触发 Actions 部署到 Oracle）：
  后端 `MailboxesModule`（mysql2 直读 MariaDB `mailserver.accounts`，只限列、无密码列权限；收件经 Dovecot 主用户 `邮箱*master` 走复用的 `ImapService`）、前端 `/admin/mailboxes`（列表/搜索/已注册筛选/标记切换/收件箱沙箱阅读）、`deploy/setup-ulife-mailboxes.sh`（一次性开通：标识列、专用 DB 用户、MariaDB 改 0.0.0.0、Dovecot 主用户、.env 变量）。
  本地验证（2026-12-01）：`mailboxes.service.spec.ts` 7 测过；全量 `test:api` 12 套件 76 测全过；`build:api` 通过；web `tsc --noEmit` 通过。`npm install` 两次卡在 @prisma/engines postinstall 下载被重置，改 `--ignore-scripts` 装好；`prisma generate` 靠 curl 手动下载引擎 + `PRISMA_SCHEMA_ENGINE_BINARY`/`PRISMA_QUERY_ENGINE_LIBRARY` 覆盖才通过。`next build` 本地失败在 `next/font` 拉取 Google Fonts（本机出口问题，与改动无关；服务器 11 天前同布局构建成功，Docker 构建会实测）。
  待用户点选授权后：先在服务器跑 `deploy/setup-ulife-mailboxes.sh`（标识列、专用 DB 用户、MariaDB 改 0.0.0.0、Dovecot 主用户、.env 变量），再推 main 触发 Actions 部署到 Oracle，随后验 `/admin/mailboxes` 与主用户 IMAP。提交 `5f1b1ef`（feature 分支，未推送）。
- nav feature 已合并进 `main`（`b0deef5`），2026-11-17 部署完成；`/api/nav` 返回 seeded 教育优惠 / EduMails 链接，`/nav` 与 `/admin/nav` 返回 200。

## Next

- [ ] Confirm GitHub Actions `.github/workflows/deploy.yml` run succeeds and applies additive migration `20261111060000_add_perks_radar` (`PerkRound`, `PerkSourceRun`, `PerkSourceState`, `PerkItem`).
  - Correction 2026-11-17: this item is stale — perks tables already exist in production and containers were up ~11h on 2026-11-11. Correction 2026-12-02: the live deploy route is GitHub Actions on push to `main` (repointed to Oracle, verified by the `082f93c` run). Verify `/admin/perks` in a browser instead.
- [ ] Optionally set `JINA_API_KEY` in GitHub Secrets `BLOG_ENV` if `linuxdo` encounters Jina rate limits.
- [ ] Verify `/admin/perks` in production browser (`https://blog.ulife.vip/admin/perks`): test manual refresh, bookmark/claimed toggles, and confirm 1h/3h scheduled runs.
- [ ] Decide later whether to commit or ignore the remaining local Harness/IDE scaffolding files still untracked in the workspace.
- [ ] Mail baseline moved: 16 QqGroups / 43 mailboxes / auth total 1056 on Oracle as of 2026-12-02 (Tencent was 13/34/858). Use the Oracle numbers for the next mail deploy check.

## Blocked

- Live PostgreSQL `prisma migrate deploy` and real upstream scraping were not run locally (no local PostgreSQL instance running); unit tests mock `PrismaService` and HTTP responses.
- Deploy note: every Actions deploy overwrites the server `.env` from the GitHub Secret `BLOG_ENV` — never edit `.env` on the server directly; add new vars to the secret first (handover doc §3.4).

## Last verification

- `2026-12-03`: ulife 邮箱后台两处调整（`fix/mailboxes-inline-inbox`，`0719c3c` 已推 main，Actions 完成且成功）：侧栏“ulife 邮箱”移到“邮箱管理”正下方（分组列表排在其后）；`/admin/mailboxes` 点“查看收件”在该账号行下方行内展开收件箱（再点收起），标题旁加“刷新”按钮（回第 1 页重新拉取）；翻页/筛选/搜索时自动收起收件箱。本地 `tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `0719c3c`，健康 ok，`/admin/mailboxes` 200，新 chunk 含“刷新中”，邮箱数 17/44/1122 不变。
- `2026-12-04`: 修复侧栏 QQ 分组在 ulife 邮箱页点不开的问题（`fix/mail-nav-prefix`，`e4776eb` 已推 main，Actions 完成且成功）：根因是 `/admin/mailboxes` 以 `/admin/mail` 开头，侧栏 4 处 `startsWith('/admin/mail')` 判断把它误当成邮箱管理页——点 QQ 分组只改选中、不跳到 `/admin/mail`，故看不到邮件；改成精确匹配 `isMailPage`（`/admin/mail` 或 `/admin/mail/` 子路径），并顺带修了同类问题：邮箱管理在 ulife 页不再误高亮、页头标题不再误显示“邮箱管理”。判断逻辑经 node 逐项核对（6 条路径全对），`tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `e4776eb`，健康 ok，`/admin/mail` 与 `/admin/mailboxes` 均为 200，新 layout chunk 含 `/admin/mail/` 精确匹配，邮箱数仍 17/44/1122。推送前虚拟机又换了一次，GitHub 密钥与 Tailscale 主机密钥均被清空，已按老办法恢复（GitHub 指纹 HdJy…、Oracle 指纹 cd/IowO… 均核对一致）。
- `2026-12-11`: ulife 邮箱搜索报错修复 + 常用邮箱区（`bc6f458` + `4390560`，已推 main，Actions 完成且成功）：根因是列表搜索的 SQL 写成 `ESCAPE '\'`，发到 MariaDB 变成未闭合的 `'\''`，带搜索词必报语法错误（API 日志 02:58:21 实测 `near ''\''`）；改用 `ESCAPE '!'` 做转义符，`%`/`_`/`!` 转义为 `!%`/`!_`/`!!`。另加 `GET /api/mailboxes/:email` 精确取单个邮箱；前端顶部新增“常用邮箱”区，固定放用户指定的 5 个（xjchilli、xusofty、xsofty1983、mail5xhl、xujiahong22），不受翻页/筛选/搜索影响，点“查看收件”在该区行内展开；邮箱行抽成 `mailboxRow` 与主列表共用，同一邮箱被选中时收件箱只展开一次；介绍里过时的“1000 个邮箱”字样已删。推送时远端已有他人提交（`ece7e22`，EMAIL_RE 由 {3,8} 放宽到 {2,12}，正是为 xsofty1983/xujiahong22 查收件 400 而修），已 rebase 到其上再推。本地全量 `test:api` 13 套件 83 测全过、`tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `4390560`，健康 ok，`/admin/mailboxes` 200，邮箱数仍 17/44/1122，API 与前端新代码均在运行的容器里；修复后的搜索 SQL 直接在 api 容器内用容器自身环境连 MariaDB 实测：搜 xjchilli 得 1 条（xjchilli@ulife.vip），汇总 6005/已注册 61（与用户截图一致），含 `%`/`!` 的搜索词不报错。
- `2026-11-17`: nav release — `npm run test:api` passed (`11 passed, 11 total` suites; `69 passed, 69 total` tests including new `nav.service.spec.ts` 7 tests); `npm run build:web` passed (`/nav` dynamic, `/admin/nav` static, lint & typecheck passed); production deploy log ends “Deployment completed successfully”, new containers up, `/api/nav` public 200 with seeded link, admin mutations unauthenticated 401.
- `2026-11-11`: `prisma validate` & `prisma generate` passed; `npm run test:api` passed (`9 passed, 9 total` suites; `59 passed, 59 total` tests including `perks-parsers.spec.ts` and `perks.service.spec.ts`); `npm run build:api` passed; `npm run build:web` passed (`13/13` pages compiled, lint & typecheck passed).
- Evidence lives in `gate/feature_list.json` (the `evidence` field) and
  `gate/events.jsonl` — not in prose here when the gate is active.
