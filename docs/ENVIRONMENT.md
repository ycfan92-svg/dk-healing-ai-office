# 环境变量说明

模板见根目录 `.env.example`。本地开发复制为 `.env.local`；正式环境在 Netlify（或其他主机）的 Environment Variables 中设置。

**安全规则：** 只有 `NEXT_PUBLIC_` 开头的变量会进入浏览器。所有密钥（Supabase Secret Key、Anthropic、Resend）都没有这个前缀，只在服务器使用，代码中 `src/lib/supabase/admin.ts` 等文件标记了 `server-only`，误用会导致构建失败。

| 变量 | 必填 | 前端可见 | 说明 | 在哪里取得 |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 是 | 是 | Supabase 项目网址 | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 是 | 是 | 公开 Key，受 RLS 权限保护（旧项目可用 `NEXT_PUBLIC_SUPABASE_ANON_KEY`） | 同上 → API Keys → Publishable |
| `SUPABASE_SECRET_KEY` | 是 | **否** | 服务器专用，可绕过 RLS，用于生成会计包、邀请用户、安全链接下载（旧项目可用 `SUPABASE_SERVICE_ROLE_KEY`） | 同上 → API Keys → Secret |
| `NEXT_PUBLIC_APP_URL` | 是 | 是 | 系统正式网址，例如 `https://office.dkhealing.com`，用于邀请链接、会计下载链接、发票付款页 | 您的域名 |
| `ANTHROPIC_API_KEY` | 建议 | **否** | AI 收据扫描。未设置时扫描页提示“AI 未配置”，用户可手动输入 | console.anthropic.com → API Keys |
| `OCR_MODEL` | 否 | 否 | 默认 `claude-opus-5-5` | – |
| `RESEND_API_KEY` | 建议 | **否** | “发送给会计师”电子邮件。未设置时仍可生成会计包并用安全链接分享 | resend.com → API Keys（需验证寄件域名） |
| `EMAIL_FROM` | 有 Resend 时必填 | 否 | 寄件人，例如 `DK Healing Finance <finance@dkhealing.com>` | 已在 Resend 验证的域名 |
| `NEXT_PUBLIC_COMPRESS_PHOTOS` | 否 | 是 | 默认开启：手机照片超过 1.5 MB 时自动压缩（最长边 2400 px），收据文字仍清晰，大幅节省免费储存空间。设为 `false` 可保留原图 | – |
| `SECURE_LINK_TTL_HOURS` | 否 | 否 | 会计安全下载链接默认有效时间（小时），默认 72 | – |

脚本专用（只在运行脚本时临时设置）：

| 变量 | 用途 |
|---|---|
| `OWNER_PASSWORD` | `scripts/create-owner.mjs` 指定初始密码（不设则随机生成并显示一次） |
| `ALLOW_DEMO_SEED=yes` | 允许在非本地数据库运行演示数据脚本（不建议） |
| `DB_TESTS=1` | 启用数据库测试（只接受本地 Supabase） |

GitHub 备份专用（在 GitHub 仓库 Settings → Secrets and variables → Actions 设定，不放在网站主机）：

| Secret | 用途 |
|---|---|
| `SUPABASE_DB_URL` | Supabase 的 Session pooler 连接字串（原样复制，可保留 `[YOUR-PASSWORD]`） |
| `SUPABASE_DB_PASSWORD` | 数据库密码（会自动填入连接字串并处理特殊字元） |
| `BACKUP_PASSWORD` | 备份加密密码，请另外抄写保存，遗失就无法打开备份 |
