# SESSION_STATE — session breakpoint

> **Updated**: 2026-12-21 | **Project**: x-blog
> **Feature list**: `gate/feature_list.json` (status via `python3 gate/pass-gate.py status`; not yet initialized)
> **Rule**: one page max. If this file grows past one page, move finished
> work to `CHANGELOG.md` and keep only the breakpoint here. History is not
> state.

## Goal

- Blog runs on the Oracle Osaka VPS (`150.230.6.234`) since 2026-12-01; **no more deploys to Tencent Cloud** (owner decision 2026-12-02). Push to `main` deploys to Oracle via GitHub Actions (workflow repointed 2026-12-02 by muse-yunyan, `1b48c7d`, merged `380386a`). Handover doc `oracle-deploy-and-mail-guide.pdf` (2026-12-02) names Actions as the only auto-deploy; Drone is not part of the documented deploy path. Tencent host kept as fallback only — do not operate on it.
- Every Actions deploy overwrites the server `.env` from the GitHub Secret `BLOG_ENV` — never edit `.env` on the server directly; add new vars to the secret first (handover doc §3.4). `MAIL_ENCRYPTION_KEY` must never be regenerated.
- Mail auth codes are entered by the owner in the admin UI by default; agents never read, relay, or record them in chat/memory/logs. Owner-approved exception (2026-12-21): sealed-pipeline imports where a script moves codes/secrets from the Feishu table straight into the blog DB without the agent seeing plaintext — used for the 8 missing QQ groups and the 123 Muse 2FA secrets. Confirm once per batch before reusing.

## In progress

- Mail admin card wall + bulk import shipped 2026-12-21 (`db7cd67`): sidebar group list removed; `/admin/mail` is search + card grid, mailbox reading view with group chips + back-to-cards, 全部新邮件 unchanged; 批量导入 panel parses pasted Feishu-table rows in the browser and posts to `POST /api/mail/import` (per-row create/skip/add-missing, IMAP-tested, never overwrites existing codes). The 8 QQ groups missing from the blog were then added the same day via owner-approved sealed pipeline (script: Feishu「QQ」table → Oracle DB, codes never in chat/agent context; all 8 created, 23 mailboxes IMAP-passed). Mail baseline now **25 QqGroups / 67 mailboxes / encrypted-auth total length 1650**.
- MUSE 管理 shipped 2026-12-21 (`fc39e0f` + `a177ac0` + `6b20f65`): `/admin/muse` card wall (sidebar below ulife 邮箱）, search by name/email; each card shows name, login email (click-copy), latest email verification code + received time (刷新 button fetches on demand; code click-copy), and current TOTP code with countdown (click-copy, auto-rolls every 30s). Backend `apps/api/src/muse-accounts/` (totp RFC 6238, email-code extraction: muse+verification dual search, strong/weak signal, weak mails need keyword-near code), table `MuseAccount` (migration `20261221120000_add_muse_account`, additive), secrets AES-256-GCM with `MAIL_ENCRYPTION_KEY`, API never returns secrets. All 123 Muse from Feishu wiki「muse」bitable (`AQjrw68Ixim2FwkHma9caEPPnjg`, table `tbl1C8Vr7n3Z4Ogz`, fields 名称/mail/2FA; pwd column deliberately not imported) sealed-imported: 123 created, 0 invalid, decrypt self-verify passed. Email-code creds by domain: four self-hosted domains via Dovecot master user, QQ-family via mail-group auth code.
- Others' work landed 2026-12-21 (not by 云舒， rebased onto cleanly): mailboxes admin + public lookup expanded to xsofty.us.ci / agentslife.cc.cd / tmpemail.ccwu.cc (`2861a47`, `cbf9745`, `1cbbab4`, `5b3184a`, `079920f`, merges to `89c3f31`). Owner declined a Space sync console for now (2026-12-21) — do not re-propose; future Feishu-table additions: one-line confirm, then sealed-pipeline direct add.

## Next

- [ ] Verify `/admin/perks` in production browser (stale since 2026-11-17; perks tables exist in production).
- [ ] Optionally set `JINA_API_KEY` in GitHub Secrets `BLOG_ENV` if `linuxdo` encounters Jina rate limits.

## Blocked

- Live PostgreSQL `prisma migrate deploy` and real upstream scraping were not run locally (no local PostgreSQL instance running); unit tests mock `PrismaService` and HTTP responses.

## Last verification

- `2026-12-21`: MUSE 管理（`fc39e0f` 功能 + `a177ac0` 只显示最新码与收到时间 + `6b20f65` 双路搜索防误提，三次 Actions 均 success）。本地 `test:api` 19 套件 122 测全过（TOTP 用 RFC 6238 向量、提取规则、服务层密钥只进不出与两条凭据路径）；`build:web` 通过。Oracle 核对：HEAD `6b20f65`，健康 ok，`/admin/muse` 200，未登录 `GET /api/muse-accounts` 401，迁移已应用，邮箱基线不变 25/67/1650。密封导入 123 个 Muse 全 created、0 invalid、解密自检全过；列表 123/123 算出 6 位 2FA 码。用真实服务代码实测邮箱验证码（只看是否找到与时间，不看码）：ulife.vip 邮箱找到真验证邮件的码；云舒 QQ 邮箱无真验证邮件时正确返回未找到（此前曾误提一封提到 muse 的推广邮件里的数字，已修）。一次性脚本均已删除。
- `2026-12-21`: 邮箱管理卡片墙 + 批量导入（`feat/mail-card-wall-import`，rebase 到他人四域名扩域 `89c3f31` 之上，合并为 `db7cd67` 推 main，Actions run 50717330198 completed + success）。本地全量 `test:api` 16 套件 103 测全过（含新增 `mail.import.spec.ts` 6 测：建组/跳过不改码/补缺失邮箱/单行失败隔离/数字登录失败回退/结果不含授权码）；`build:web` 通过；粘贴解析器用模拟飞书表 TSV 实测（表头跳过、unused 字母忽略、重复行标记、缺码标记、163 行识别）。Oracle 核对：HEAD `db7cd67`，健康 ok，`/admin/mail` 200，未登录 `POST /api/mail/import` 返回 401（路由已注册且受 JWT 保护），运行中 web chunk 含“批量导入/返回卡片墙”，api dist 含 `importGroups`，邮箱数仍 17/44/1122。
- `2026-12-11`: ulife 邮箱搜索报错修复 + 常用邮箱区（`bc6f458` + `4390560`，已推 main，Actions 完成且成功）：根因是列表搜索的 SQL 写成 `ESCAPE '\\'`，发到 MariaDB 变成未闭合的 `'\\''`，带搜索词必报语法错误（API 日志 02:58:21 实测 `near ''\\''`）；改用 `ESCAPE '!'` 做转义符，`%`/`_`/`!` 转义为 `!%`/`!_`/`!!`。另加 `GET /api/mailboxes/:email` 精确取单个邮箱；前端顶部新增“常用邮箱”区，固定放用户指定的 5 个（xjchilli、xusofty、xsofty1983、mail5xhl、xujiahong22），不受翻页/筛选/搜索影响，点“查看收件”在该区行内展开；邮箱行抽成 `mailboxRow` 与主列表共用，同一邮箱被选中时收件箱只展开一次；介绍里过时的“1000 个邮箱”字样已删。推送时远端已有他人提交（`ece7e22`，EMAIL_RE 由 {3,8} 放宽到 {2,12}，正是为 xsofty1983/xujiahong22 查收件 400 而修），已 rebase 到其上再推。本地全量 `test:api` 13 套件 83 测全过、`tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `4390560`，健康 ok，`/admin/mailboxes` 200，邮箱数仍 17/44/1122，API 与前端新代码均在运行的容器里；修复后的搜索 SQL 直接在 api 容器内用容器自身环境连 MariaDB 实测：搜 xjchilli 得 1 条（xjchilli@ulife.vip），汇总 6005/已注册 61（与用户截图一致），含 `%`/`!` 的搜索词不报错。
- `2026-12-04`: 修复侧栏 QQ 分组在 ulife 邮箱页点不开的问题（`fix/mail-nav-prefix`，`e4776eb` 已推 main，Actions 完成且成功）：根因是 `/admin/mailboxes` 以 `/admin/mail` 开头，侧栏 4 处 `startsWith('/admin/mail')` 判断把它误当成邮箱管理页——点 QQ 分组只改选中、不跳到 `/admin/mail`，故看不到邮件；改成精确匹配 `isMailPage`（`/admin/mail` 或 `/admin/mail/` 子路径），并顺带修了同类问题：邮箱管理在 ulife 页不再误高亮、页头标题不再误显示“邮箱管理”。判断逻辑经 node 逐项核对（6 条路径全对），`tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `e4776eb`，健康 ok，`/admin/mail` 与 `/admin/mailboxes` 均为 200，新 layout chunk 含 `/admin/mail/` 精确匹配，邮箱数仍 17/44/1122。推送前虚拟机又换了一次，GitHub 密钥与 Tailscale 主机密钥均被清空，已按老办法恢复（GitHub 指纹 HdJy…、Oracle 指纹 cd/IowO… 均核对一致）。
- `2026-12-03`: ulife 邮箱后台两处调整（`fix/mailboxes-inline-inbox`，`0719c3c` 已推 main，Actions 完成且成功）：侧栏“ulife 邮箱”移到“邮箱管理”正下方（分组列表排在其后）；`/admin/mailboxes` 点“查看收件”在该账号行下方行内展开收件箱（再点收起），标题旁加“刷新”按钮（回第 1 页重新拉取）；翻页/筛选/搜索时自动收起收件箱。本地 `tsc --noEmit` 与 `build:web` 通过；Oracle 核对：HEAD `0719c3c`，健康 ok，`/admin/mailboxes` 200，新 chunk 含“刷新中”，邮箱数 17/44/1122 不变。
- Evidence lives in `gate/feature_list.json` (the `evidence` field) and
  `gate/events.jsonl` — not in prose here when the gate is active.
