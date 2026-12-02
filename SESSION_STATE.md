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
- `2026-12-03`: ulife 收件箱“删除全部”+ 点邮箱地址复制（`feature/mailboxes-delete-all`，`714e22d` 已推 main，Actions 完成且成功）：后端 `DELETE /api/mailboxes/:email/messages`（一次 IMAP 连接搜全部 UID 逐封删并清除，释放 maildir 空间；逐封记结果），前端收件箱标题旁加红色“删除全部”（先确认，写明封数与不可恢复；空收件箱时禁用），点邮箱地址复制并显示“已复制”。本地全量 `test:api` 13 套件 81 测全过（含新增删除全部单测；此前 `mailboxes.service.spec.ts` 因本地缺 mysql2 失败，补装后通过）、`tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `714e22d`，健康 ok，删除全部路由未登录 401（非 404），邮箱数仍 17/44/1122。
- `2026-11-17`: nav release — `npm run test:api` passed (`11 passed, 11 total` suites; `69 passed, 69 total` tests including new `nav.service.spec.ts` 7 tests); `npm run build:web` passed (`/nav` dynamic, `/admin/nav` static, lint & typecheck passed); production deploy log ends “Deployment completed successfully”, new containers up, `/api/nav` public 200 with seeded link, admin mutations unauthenticated 401.
- `2026-11-11`: `prisma validate` & `prisma generate` passed; `npm run test:api` passed (`9 passed, 9 total` suites; `59 passed, 59 total` tests including `perks-parsers.spec.ts` and `perks.service.spec.ts`); `npm run build:api` passed; `npm run build:web` passed (`13/13` pages compiled, lint & typecheck passed).
- Evidence lives in `gate/feature_list.json` (the `evidence` field) and
  `gate/events.jsonl` — not in prose here when the gate is active.
