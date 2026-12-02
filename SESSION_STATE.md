# SESSION_STATE — session breakpoint

> **Updated**: 2026-12-02 | **Project**: x-blog
> **Feature list**: `gate/feature_list.json` (status via `python3 gate/pass-gate.py status`; not yet initialized)
> **Rule**: one page max. If this file grows past one page, move finished
> work to `CHANGELOG.md` and keep only the breakpoint here. History is not
> state.

## Goal

- Blog runs on the Oracle Osaka VPS (`150.230.6.234`) since 2026-12-01; **no more deploys to Tencent Cloud** (owner decision 2026-12-02). **Do not push to `main`** until the deploy pipelines are repointed to Oracle or disabled: `.github/workflows/deploy.yml` still has `SERVER_HOST: 154.8.219.189` (Tencent) on push to `main`, and the Drone auto-deploy also targets Tencent.

## In progress

- Oracle migration landed 2026-12-01 (containers up 23h, health 200 verified 2026-12-02 16:16; `/api/nav` 200, `/admin/nav` 200; mail 16 groups / 43 mailboxes / auth total 1056; nav 2 categories / 3 links). Oracle HEAD `df83ecc` (Prisma arm64 engines, IMAP cert validation, mail domain to host bridge IP) exists **only in the Oracle clone — not on GitHub**; push it as soon as the pipeline is fixed, before anything else. Note: Oracle SSH via the egress proxy failed 3× on 2026-12-02 ~16:20 (proxy broken pipe) while the site stayed up — retry later, do not treat as the host being down.
- Ship ulife.vip 邮局后台 (`/admin/mailboxes`, `apps/api/src/mailboxes`): 1000 个邮箱列表/搜索/收件查看 + Muse 注册标识，部署到腾讯云 `/home/ubuntu/projects/x-blog`。
  **2026-12-02 修正：部署目标已改 Oracle，上面“部署到腾讯云”和后面“推 main 触发 Drone 部署”都作废——Drone 仍指腾讯云，在流水线改好之前不要推 main。**（另：`8e20aa1` 已合入 GitHub main；`df83ecc` 不在其上。）

- Feature branch `feature/ulife-mailboxes-admin`（未推送，需用户授权后推 main 触发 Drone 部署）：
  后端 `MailboxesModule`（mysql2 直读 MariaDB `mailserver.accounts`，只限列、无密码列权限；收件经 Dovecot 主用户 `邮箱*master` 走复用的 `ImapService`）、前端 `/admin/mailboxes`（列表/搜索/已注册筛选/标记切换/收件箱沙箱阅读）、`deploy/setup-ulife-mailboxes.sh`（一次性开通：标识列、专用 DB 用户、MariaDB 改 0.0.0.0、Dovecot 主用户、.env 变量）。
  本地验证（2026-12-01）：`mailboxes.service.spec.ts` 7 测过；全量 `test:api` 12 套件 76 测全过；`build:api` 通过；web `tsc --noEmit` 通过。`npm install` 两次卡在 @prisma/engines postinstall 下载被重置，改 `--ignore-scripts` 装好；`prisma generate` 靠 curl 手动下载引擎 + `PRISMA_SCHEMA_ENGINE_BINARY`/`PRISMA_QUERY_ENGINE_LIBRARY` 覆盖才通过。`next build` 本地失败在 `next/font` 拉取 Google Fonts（本机出口问题，与改动无关；服务器 11 天前同布局构建成功，Docker 构建会实测）。
  待用户点选授权后：先在服务器跑 `deploy/setup-ulife-mailboxes.sh`（标识列、专用 DB 用户、MariaDB 改 0.0.0.0、Dovecot 主用户、.env 变量），再推 main 触发 Drone 部署，随后验 `/admin/mailboxes` 与主用户 IMAP。提交 `5f1b1ef`（feature 分支，未推送）。
- nav feature 已合并进 `main`（`b0deef5`），2026-11-17 部署完成；`/api/nav` 返回 seeded 教育优惠 / EduMails 链接，`/nav` 与 `/admin/nav` 返回 200。

## Next

- [ ] 流水线定夺（等用户定）：把 `.github/workflows/deploy.yml` 的 `SERVER_HOST` 改指 Oracle（150.230.6.234）还是停用；Drone 那路关掉还是改指 Oracle。定好后先推 `df83ecc`，再处理 `feature/ulife-mailboxes-admin` 的部署。
- [ ] Confirm GitHub Actions `.github/workflows/deploy.yml` run succeeds and applies additive migration `20261111060000_add_perks_radar` (`PerkRound`, `PerkSourceRun`, `PerkSourceState`, `PerkItem`).
  - Correction 2026-11-17: this item is stale — perks tables already exist in production and containers were up ~11h on 2026-11-11; the live deploy route is Drone CI auto-deploy on push to `main`, not GitHub Actions (see PROJECT_CONTEXT §2.1). Verify `/admin/perks` in a browser instead.
- [ ] Optionally set `JINA_API_KEY` in GitHub Secrets `BLOG_ENV` if `linuxdo` encounters Jina rate limits.
- [ ] Verify `/admin/perks` in production browser (`https://blog.ulife.vip/admin/perks`): test manual refresh, bookmark/claimed toggles, and confirm 1h/3h scheduled runs.
- [ ] Decide later whether to commit or ignore the remaining local Harness/IDE scaffolding files still untracked in the workspace.
- [ ] Mail baseline moved: 16 QqGroups / 43 mailboxes / auth total 1056 on Oracle as of 2026-12-02 (Tencent was 13/34/858). Use the Oracle numbers for the next mail deploy check.

## Blocked

- Live PostgreSQL `prisma migrate deploy` and real upstream scraping were not run locally (no local PostgreSQL instance running); unit tests mock `PrismaService` and HTTP responses.
- **Pushing to `main` is blocked** until the deploy pipelines are repointed to Oracle or disabled (they still deploy to Tencent on push).

## Last verification

- `2026-11-17`: nav release — `npm run test:api` passed (`11 passed, 11 total` suites; `69 passed, 69 total` tests including new `nav.service.spec.ts` 7 tests); `npm run build:web` passed (`/nav` dynamic, `/admin/nav` static, lint & typecheck passed); production deploy log ends “Deployment completed successfully”, new containers up, `/api/nav` public 200 with seeded link, admin mutations unauthenticated 401.
- `2026-11-11`: `prisma validate` & `prisma generate` passed; `npm run test:api` passed (`9 passed, 9 total` suites; `59 passed, 59 total` tests including `perks-parsers.spec.ts` and `perks.service.spec.ts`); `npm run build:api` passed; `npm run build:web` passed (`13/13` pages compiled, lint & typecheck passed).
- Evidence lives in `gate/feature_list.json` (the `evidence` field) and
  `gate/events.jsonl` — not in prose here when the gate is active.
