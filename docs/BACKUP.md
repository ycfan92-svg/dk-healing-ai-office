# 免费每日备份与还原

Supabase 免费版没有自动备份，所以用 GitHub Actions（私有仓库每月有 2,000 分钟免费额度）每天备份一次。

- 时间：每天凌晨 2:30（马来西亚时间），也可以随时手动运行
- 内容：整个数据库（所有财务记录、用户帐号、审计日志、文件清单）
- 加密：AES-256，只有知道 `BACKUP_PASSWORD` 的人能打开
- 保存：GitHub Actions 的 Artifacts，保留 90 天
- 附带效果：每天连接一次数据库，Supabase 不会因为 7 天不活动而暂停

收据照片等文件不在数据库备份内（文件太大）。请每月下载 **月度会计包 ZIP** 保存到自己的电脑或 Google Drive，它包含当月全部收据、发票和付款证明。

## 设定（一次性，约 5 分钟）

1. Supabase 页面最上方 **Connect** → **Session pooler**，复制连接字串。**不用修改**，里面保留 `[YOUR-PASSWORD]` 就好。
   > 必须用 Session pooler，GitHub 的服务器不支援 Direct connection 的 IPv6。
2. 准备数据库密码。忘记了可以到 Project Settings → Database → Reset database password 重设，建议只用字母和数字。
3. 想一个长密码作为 **备份密码**，抄在纸上保存。**遗失这个密码就无法打开备份。**
4. GitHub 仓库 → **Settings → Secrets and variables → Actions → New repository secret**，新增三个：
   - `SUPABASE_DB_URL` = 第 1 步复制的连接字串（原样贴上）
   - `SUPABASE_DB_PASSWORD` = 数据库密码
   - `BACKUP_PASSWORD` = 备份密码
5. **Actions → Daily backup → Run workflow**，等 1 到 2 分钟出现绿色勾，就代表成功。

> 仓库必须保持 **Private**。如果连接字串里已经直接写入密码，也可以不设定 `SUPABASE_DB_PASSWORD`。

## 下载备份

GitHub → **Actions → Daily backup** → 点选某一天 → 页面下方 **Artifacts** → 下载 `dk-healing-db-YYYY-MM-DD`。

## 还原（发生意外时）

还原需要在电脑上操作，建议请技术人员协助（或请 Claude 一步一步带您做）。

1. 在 Supabase 建立一个新的项目（同样选 East US (Ohio)）。
2. 解压下载的 zip，然后解密：
   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in dk-healing-db-YYYY-MM-DD.tar.gz.enc -out backup.tar.gz
   tar -xzf backup.tar.gz        # 得到 backup/roles.sql、schema.sql、data.sql
   ```
3. 还原到新项目（`NEW_DB_URL` = 新项目的 Session pooler 连接字串）：
   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file backup/roles.sql --file backup/schema.sql \
     --command 'SET session_replication_role = replica' \
     --file backup/data.sql --dbname "$NEW_DB_URL"
   psql "$NEW_DB_URL" -f supabase/restore/after_restore.sql
   ```
   第二个指令会重建登录相关的触发器（Supabase 的备份工具不包含这部分）。
4. 按 [DEPLOYMENT.md](DEPLOYMENT.md) 第 3 步重新设定登录安全，并把 Netlify 的 4 个环境变量换成新项目的值，重新部署。
5. 收据文件：用每月保存的会计包 ZIP 重新上传需要的文件（数据库记录仍会显示文件清单）。

此流程已于 2026-12-14 在本地完整演练：还原后记录数量一致，新用户可建立并登录，角色权限和“禁止删除财务记录”规则正常。
