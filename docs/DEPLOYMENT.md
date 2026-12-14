# 部署指南（Supabase Cloud + Vercel）

整个过程约 30–45 分钟，不需要写代码。建议选择新加坡区域（离马来西亚最近）。

## 1. 建立 Supabase 项目

1. 前往 https://supabase.com 注册并点击 **New project**。
2. Region 选择 **Southeast Asia (Singapore)**，设定一个强数据库密码并妥善保存。
3. 建议使用 **Pro 方案**：可开启每日备份与 Point-in-Time Recovery（财务数据必备）。

## 2. 套用数据库结构（迁移）

在电脑上（需安装 Node.js 20+）：

```bash
git clone https://github.com/ycfan92-svg/dk-healing-ai-office.git
cd dk-healing-ai-office
npm install
npx supabase login
npx supabase link --project-ref <您的 project ref>   # 网址 https://supabase.com/dashboard/project/<ref>
npx supabase db push                                 # 套用 supabase/migrations 全部 7 个迁移
```

迁移会建立：所有资料表、RLS 权限、审计日志、审批/作废触发器、Storage buckets（receipts、documents、exports、company，全部为私有）。

## 3. 设定 Supabase Auth（重要的安全设定）

Supabase Dashboard → **Authentication**：

| 位置 | 设定 |
|---|---|
| Sign In / Providers → Email | **关闭 “Allow new users to sign up”**（只允许管理员邀请） |
| Sign In / Providers → Email | 开启 Confirm email；最短密码 10 位，要求字母+数字 |
| Multi-Factor | 开启 **TOTP**（用户可在“设置 → 安全”绑定 Authenticator） |
| URL Configuration → Site URL | `https://office.dkhealing.com`（您的正式网址） |
| URL Configuration → Redirect URLs | `https://office.dkhealing.com/**` |
| Emails → SMTP Settings | 设定自定义 SMTP（可直接使用 Resend 的 SMTP），否则 Supabase 内置邮件每小时只能寄少量 |
| Emails → Templates → Invite user | 链接改为 `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite` |
| Emails → Templates → Reset password | 链接改为 `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery` |

## 4. 部署到 Vercel

1. 前往 https://vercel.com ，用 GitHub 登录，**Add New → Project**，选择 `dk-healing-ai-office`。
2. Framework 会自动识别为 Next.js，Region 选择 **Singapore (sin1)**。
3. 在 Environment Variables 填入（详见 [ENVIRONMENT.md](ENVIRONMENT.md)）：
   `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`、`NEXT_PUBLIC_APP_URL`、`ANTHROPIC_API_KEY`、`RESEND_API_KEY`、`EMAIL_FROM`。
4. 点击 **Deploy**。完成后在 Settings → Domains 绑定 `office.dkhealing.com`（依提示在域名商加 CNAME 记录）。

> 收据上传是浏览器直接传到 Supabase Storage（签名网址），不受 Vercel 4.5 MB 请求限制。会计 ZIP 包生成在服务器端执行，Vercel Pro 方案的函数时限较充足，月度资料量大时建议使用 Pro。

## 5. 建立第一个 Owner 帐号

在电脑的项目文件夹中建立 `.env.local`（只填 Supabase 三个值 + APP_URL），然后：

```bash
node --env-file=.env.local scripts/create-owner.mjs daniell@example.com "Daniell"
```

画面会显示一次性密码。登录后立即到 **设置 → 个人资料** 修改密码，并在 **设置 → 安全** 绑定 MFA。之后的员工、会计师都从 **用户管理 → 邀请用户** 加入。

## 6. 上线前检查

- [ ] 设置 → 公司：填写公司名称、SSM 号码、地址、上传 Logo
- [ ] 设置 → 类别 / 业务单位 / 汇率：确认默认值符合公司需要
- [ ] 银行与现金：建立实际银行账户与期初余额
- [ ] 用公司真实的一张收据测试 AI 扫描
- [ ] 邀请会计师帐号，测试“发送给会计师”到自己的信箱
- [ ] 确认 Supabase 备份已开启

## 7. 更新版本

代码合并到 `main` 后 Vercel 会自动部署。若有新的数据库迁移，在电脑执行 `npx supabase db push`（先于或同时于部署）。

## 8. 备份与资料保留

- Supabase Pro 每日自动备份，PITR 可恢复到任意时间点。
- 财务记录在系统内不可删除（只能作废/冲销），审计日志永久保留，符合马来西亚 7 年记录保存要求。
- 建议每月把“月度会计包”ZIP 另存一份到公司云端硬盘。
