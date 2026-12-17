# 部署指南（全免费方案）

本系统可以 **完全免费** 运行：

| 用途 | 服务 | 免费额度（2026 年 12 月核对） |
|---|---|---|
| 数据库、登录、文件储存 | Supabase Free | 数据库 500 MB、文件 1 GB、最多 2 个项目 |
| 网站主机 | Netlify Free | 每月 300 credits，允许商业用途 |
| 每日备份 | GitHub Actions（私有仓库） | 每月 2,000 分钟，备份保存 90 天 |
| AI 收据扫描 | 不需要 | 没有 Anthropic Key 时改为手动输入 |
| 电子邮件 | 不需要 | 邀请链接、重设密码链接、会计下载链接都可以复制后用 WhatsApp 发送 |

> **为什么不用 Vercel 免费版？** Vercel Hobby 条款规定只限“个人或非商业用途”，公司财务系统属于商业用途，所以改用允许商业用途的 Netlify。

## 免费方案的限制（请先了解）

1. **Supabase 7 天不活动会暂停。** 下面第 6 步的每日备份会自动连接数据库，所以不会暂停。即使暂停，也可以在 Supabase 后台按 Resume 恢复，资料不会丢失。
2. **Supabase 免费版没有自动备份。** 所以必须完成第 6 步（GitHub 每日加密备份）。
3. **文件空间 1 GB。** 系统会自动压缩手机照片（约 300–600 KB 一张），大约可存 1,500–3,000 张收据。空间不够时再考虑升级。
4. **Netlify 每月 300 credits。** 5 人左右日常使用估计约用 150–250。达到 50%、75%、90% 时 Netlify 会寄邮件提醒；用完时网站暂停到下个月（资料在 Supabase，不会丢失）。每次更新网站会用 15 credits，所以不要频繁部署。
5. **服务器位置在美国东部。** Netlify 免费版不能选择服务器地区（固定美国东部），所以 Supabase 也要选美国东部 Ohio，两者靠近速度才快。从马来西亚打开页面大约慢 0.2–0.5 秒，日常使用没有问题。
6. **AI 收据扫描需要付费的 Anthropic API Key**（按使用量收费，没有免费版）。不设定时系统照常运作，收据照片照样上传保存，只是金额、日期要手动填写。

## 1. 建立 Supabase 项目（免费）

1. 前往 https://supabase.com ，用 GitHub 帐号登录，点击 **New project**。
2. Plan 选 **Free**，Region 选 **East US (Ohio)**。
3. 设定一个强数据库密码，抄写保存好（备份时需要）。

## 2. 建立数据库结构（网页操作，不需要终端机）

1. 在 GitHub 打开 [`supabase/deploy/setup.sql`](../supabase/deploy/setup.sql)，按右上角的 **Copy raw file**（复制图示）。
2. Supabase 后台左边选 **SQL Editor** → **New query**，贴上，按 **Run**。
3. 如果出现 “destructive operation” 的提醒，按 **Run this query** 继续（这是全新项目，没有资料会被删除）。
4. 看到 **Success. No rows returned** 就完成了。

> 会用终端机的人也可以改用 `npx supabase link` + `npx supabase db push`，结果相同。

## 3. 设定 Supabase 登录安全

Supabase 后台 → **Authentication**：

| 位置 | 设定 |
|---|---|
| Sign In / Providers → Email | **关闭 “Allow new users to sign up”**（只能由 Owner 邀请） |
| Sign In / Providers → Email | 最短密码 10 位，要求字母 + 数字 |
| Multi-Factor | 开启 **TOTP**（每人可在“设置 → 安全”绑定 Authenticator App） |
| URL Configuration → Site URL | 您的网址，例如 `https://dk-healing-office.netlify.app` |
| URL Configuration → Redirect URLs | `https://dk-healing-office.netlify.app/**` |

不需要设定 SMTP。Supabase 免费版内置邮件有严格的发送限制，所以系统设计为由 Owner 在“用户管理”生成 **邀请链接** 和 **重设密码链接**，复制后私下发给员工。

## 4. 部署到 Netlify（免费）

1. 前往 https://www.netlify.com ，用 GitHub 帐号登录（选择 Free plan）。
2. **Add new project → Import an existing project → GitHub**，选择 `dk-healing-ai-office`，Branch 选 `main`。
3. Netlify 会自动识别 Next.js（项目里的 `netlify.toml` 已设定好）。
4. 在 **Environment variables** 加入（值在 Supabase → Project Settings → API Keys 取得）：

   | 名称 | 值 |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `SUPABASE_SECRET_KEY` | Secret key（只放这里，不要给任何人） |
   | `NEXT_PUBLIC_APP_URL` | 您的 Netlify 网址 |

   `ANTHROPIC_API_KEY`、`RESEND_API_KEY` 可以不填。
5. 点击 **Deploy**。完成后在 **Site configuration → Change site name** 改成好记的名字，例如 `dk-healing-office` → `https://dk-healing-office.netlify.app`。改名后记得同步更新 `NEXT_PUBLIC_APP_URL` 和第 3 步的网址，然后重新部署一次。

自订域名（例如 office.dkhealing.com）不是必要的；如果公司已有域名，可以在 Netlify → Domain management 免费绑定。

## 5. 建立第一个 Owner 帐号

1. Supabase → **Authentication → Users → Add user → Create new user**：填您的邮箱和一个密码，勾选 **Auto Confirm User**，按 Create。
2. 在 GitHub 打开 [`supabase/deploy/make_owner.sql`](../supabase/deploy/make_owner.sql) 复制内容，贴到 **SQL Editor → New query**，把两处 `YOUR-EMAIL@example.com` 换成您的邮箱，按 **Run**。结果显示 `role = owner` 即成功。
3. 打开您的 Netlify 网址登录，到 **设置 → 安全** 绑定 MFA。之后员工和会计师都从 **用户管理 → 邀请用户** 加入。

> 也可以用终端机执行 `node --env-file=.env.local scripts/create-owner.mjs 邮箱 "名字"`。

## 6. 开启免费每日备份（必做）

详见 [BACKUP.md](BACKUP.md)。简单来说：在 GitHub 仓库加入两个 Secret（数据库连接字串和备份密码），之后每天凌晨 2:30 自动备份，加密后保存 90 天，同时让 Supabase 保持活跃不被暂停。

另外建议每月把 **会计门户 → 月度会计包** 的 ZIP 下载保存到自己电脑或 Google Drive，这份 ZIP 包含当月所有收据和单据，就是收据照片的备份。

## 7. 上线前检查

- [ ] 设置 → 公司：公司名称、SSM 号码、地址、Logo
- [ ] 设置 → 类别 / 业务单位 / 汇率：确认符合公司需要
- [ ] 银行与现金：建立实际银行账户与期初余额
- [ ] 邀请一位会计师，测试“发送给会计师”并用安全链接下载
- [ ] GitHub → Actions → Daily backup 手动运行一次，确认成功（绿色勾）

## 8. 日后更新

代码合并到 `main` 后 Netlify 自动部署（每次 15 credits）。若更新包含新的数据库迁移，只需在 SQL Editor 运行新增的那个迁移文件（`supabase/migrations/` 中最新的文件），或在电脑执行 `npx supabase db push`。

### AI 总部 Phase 1 升级（只需一次）

1. 把 PR 合并到 `main`（Netlify 自动部署；未升级数据库前，网站照常运作，只是不显示 AI 总部）。
2. Supabase → SQL Editor → New query → 贴上 `supabase/deploy/upgrade_hq_phase1.sql` 全部内容 → Run。
3. Supabase → Database → Extensions 确认 `pg_cron` 已开启（升级 SQL 会自动开启）；Integrations → Cron 会看到 `dk-hq-automations`（每 15 分钟）。
4. 登录网站 → AI 总部 → 品牌板块：把收入类别对应到品牌，并设定每月销售目标。

全部自动化都是 SQL 规则（Tier 0），不会产生任何 AI 费用。AI 模型、WhatsApp 等显示 Not Connected，直到你决定接入。

### AI 总部 Phase 3 升级：自动会议 + 交班（只需一次，先完成 Phase 1）

1. 把 PR 合并到 `main`（Netlify 自动部署）。
2. Supabase → SQL Editor → New query → 贴上 `supabase/deploy/upgrade_hq_phase3.sql` 全部内容 → Run。
3. 登录网站 → AI 总部 → 会议中心，可按「立即召开」试一次。会议和交班都是规则模式，不会产生 AI 费用。

## 9. 以后要升级时

使用量增加后，可以只升级其中一项：Supabase Pro（自动每日备份、8 GB 数据库、100 GB 文件，不会暂停）或 Netlify Personal/Pro（更多 credits，可选新加坡服务器）。代码不需要修改。
