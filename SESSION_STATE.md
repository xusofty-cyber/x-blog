# SESSION_STATE — session breakpoint

> **Updated**: 2026-12-01 | **Project**: x-blog
> **Feature list**: `gate/feature_list.json` (status via `python3 gate/pass-gate.py status`; not yet initialized)
> **Rule**: one page max. If this file grows past one page, move finished
> work to `CHANGELOG.md` and keep only the breakpoint here. History is not
> state.

## Goal

- Ship ulife.vip 邮局后台 (`/admin/mailboxes`, `apps/api/src/mailboxes`): 1000 个邮箱列表/搜索/收件查看 + Muse 注册标识，部署到腾讯云 `/home/ubuntu/projects/x-blog`。

## Done

- ulife.vip 邮局后台已上线（2026-12-01）：`feature/ulife-mailboxes-admin` 合并进 main（`8e20aa1`），部署到腾讯云 `/home/ubuntu/projects/x-blog`。
  后端 `MailboxesModule`（mysql2 直读 MariaDB `mailserver.accounts`，只限列、无密码列权限；收件经 Dovecot 主用户 `邮箱*master` 走复用的 `ImapService`）、前端 `/admin/mailboxes`（列表/搜索/已注册筛选/标记切换/收件箱沙箱阅读）、`deploy/setup-ulife-mailboxes.sh`（一次性开通：标识列、专用 DB 用户、MariaDB 改 0.0.0.0、Dovecot 主用户、.env 变量）。
  本地验证：`mailboxes.service.spec.ts` 7 测过；全量 `test:api` 12 套件 76 测全过；`build:api` 通过；web `tsc --noEmit` 通过。`npm install` 两次卡在 @prisma/engines postinstall 下载被重置，改 `--ignore-scripts` 装好；`prisma generate` 靠 curl 手动下载引擎 + `PRISMA_SCHEMA_ENGINE_BINARY`/`PRISMA_QUERY_ENGINE_LIBRARY` 覆盖才通过。`next build` 本地失败在 `next/font` 拉取 Google Fonts（本机出口问题，与改动无关；服务器 Docker 构建成功）。
  线上验证：开通脚本全过（标识列、xblog_mail 列级权限、MariaDB 0.0.0.0:3306、主用户、9 个 ULIFE_MAIL_* 变量、自测邮件入 new@ 收件箱）；`docker compose up -d --build` 完成、健康检查通过；`MailboxesModule` 8 条路由已注册；容器内连 MariaDB 查得 1000 账号、0 已注册；主用户 IMAP 登录成功（修复后）。
  部署波折：GitHub Actions 未触发（推 main 后 3 分钟服务器无动作，原因未查——API 限流看不到运行记录）；改手动 `bash deploy/deploy.sh`，第一次因上传的脚本副本挡住 `git pull` 失败，第二次 SSH 中途断开、部署进程随之死亡，第三次改 `nohup` 后台跑成功。**教训：长部署一律 nohup 后台跑，SSH 断线不影响。**
  修复：`master-users` 权限 0600→0640（Dovecot 鉴权进程以 dovecot 用户运行，组读权限才读得到；0600 时主用户登录报 Permission denied）。修复已在服务器生效并验证通过；脚本修正提交在 `fix/master-users-perm` 分支（`ea1a9cc`，已推送、未合 main）。

## In progress

- 待定（需云中君定夺）：两个部署目录问题——GitHub Actions 工作流认 `/home/ubuntu/x-blog` 且每次用 BLOG_ENV 秘密覆盖 .env（无 ULIFE_MAIL_* 变量），而正在跑的服务来自 `/home/ubuntu/projects/x-blog`；若工作流某天跑起来，会把服务换成另一目录的版本且丢邮箱变量。待定是统一目录，还是把 ULIFE_MAIL_* 补进 BLOG_ENV。`fix/master-users-perm` 分支的合并也等这一决定（合 main 会再次触发工作流）。
- nav feature 已合并进 `main`（`b0deef5`），2026-11-17 部署完成；`/api/nav` 返回 seeded 教育优惠 / EduMails 链接，`/nav` 与 `/admin/nav` 返回 200。

## Next

- [ ] Confirm GitHub Actions `.github/workflows/deploy.yml` run succeeds and applies additive migration `20261111060000_add_perks_radar` (`PerkRound`, `PerkSourceRun`, `PerkSourceState`, `PerkItem`).
  - Correction 2026-11-17: this item is stale — perks tables already exist in production and containers were up ~11h on 2026-11-11; the live deploy route is Drone CI auto-deploy on push to `main`, not GitHub Actions (see PROJECT_CONTEXT §2.1). Verify `/admin/perks` in a browser instead.
- [ ] Optionally set `JINA_API_KEY` in GitHub Secrets `BLOG_ENV` if `linuxdo` encounters Jina rate limits.
- [ ] Verify `/admin/perks` in production browser (`https://blog.ulife.vip/admin/perks`): test manual refresh, bookmark/claimed toggles, and confirm 1h/3h scheduled runs.
- [ ] Decide later whether to commit or ignore the remaining local Harness/IDE scaffolding files still untracked in the workspace.
- [ ] Mail baseline moved: 13 QqGroups / 34 mailboxes / auth total 858 as of 2026-11-17 (user added groups 2385651823 and 1458227168 on 2026-11-14, pre-existing in the nav deploy backup). Use this baseline for the next mail deploy check, not 11/28/726.

## Blocked

- Live PostgreSQL `prisma migrate deploy` and real upstream scraping were not run locally (no local PostgreSQL instance running); unit tests mock `PrismaService` and HTTP responses.

## Last verification

- `2026-11-17`: nav release — `npm run test:api` passed (`11 passed, 11 total` suites; `69 passed, 69 total` tests including new `nav.service.spec.ts` 7 tests); `npm run build:web` passed (`/nav` dynamic, `/admin/nav` static, lint & typecheck passed); production deploy log ends “Deployment completed successfully”, new containers up, `/api/nav` public 200 with seeded link, admin mutations unauthenticated 401.
- `2026-11-11`: `prisma validate` & `prisma generate` passed; `npm run test:api` passed (`9 passed, 9 total` suites; `59 passed, 59 total` tests including `perks-parsers.spec.ts` and `perks.service.spec.ts`); `npm run build:api` passed; `npm run build:web` passed (`13/13` pages compiled, lint & typecheck passed).
- Evidence lives in `gate/feature_list.json` (the `evidence` field) and
  `gate/events.jsonl` — not in prose here when the gate is active.
