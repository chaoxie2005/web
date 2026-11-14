# 羽球局 · Web 版（Next.js + MySQL）

羽毛球社区小程序改造成 Web 版的第一阶段实现：**手机当遥控器计分，电视/平板当大屏看分**。
无需安装 App，微信里点开链接即可用。

数据统一存放在 **MySQL 8**，账号、记分牌、论坛、验证码、约球、打球日历都在同一个库里；
论坛图片和多机位录像仍存本地磁盘。不再依赖 SQLite，也不再依赖 Supabase。

## 现在有什么

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| 登录 | ✅ | 邮箱验证码注册 + 密码登录；忘记密码 / 修改密码；游客一键进入 |
| 记分牌 | ✅ | 21/15/11 分制，1/3/5/7 局制，+1、红黄牌、撤回、手动结束，记录创建者；列表卡片带 30px 比分走势 |
| 规则引擎 | ✅ | 局分与发球权自动切换、20 平净胜 2 分、21 分制 30 分封顶、局点/赛点/平分提示 |
| 大屏 | ✅ | `/boards/[id]/screen`，1 秒轮询同步，支持全屏；待机二维码、中文语音播报、技术暂停/局间休息/交换场地提示、发球区小地图、结束彩带与战报 |
| 操作记录 | ✅ | 全程 append-only 事件流，撤回 = 丢掉最后一步后重放，不会算错 |
| 权限 | ✅ | 只有创建者能计分/改名/删除；任何人可围观大屏 |
| 论坛 | ✅ | 发帖/评论（可带图，每条最多 9 张）、帖子与评论编辑、我的帖子管理页、楼中楼、点赞、搜索、删自己的内容、IP 属地展示；评论支持点赞、按楼层/最新/最热排序、回复对象与楼主标识、子楼折叠、长文展开、举报、敏感词与发布限流 |
| 约球 | ✅ | 正式账号发布与报名；未满招募中、满员后停止报名；游客只能查看，不能发起或参加 |
| 打球日历 | ✅ | 顶部导航进入，按月记录打球日期、时长、状态和一句话感想；默认仅本人可见 |
| 多机位辅助判分 | 🧪 | 2–4 台手机作摄像机，争议时上传短片；试验性白色运动目标候选与几何判线，创建者人工确认后才加分 |
| 伤病科普 | 🚧 | 占位页，下一阶段实现 |
| 手机号登录 | 🚧 | 需要接短信服务（阿里云/腾讯云 SMS），接口已预留 |

## 大屏三态与语音

- **待机**（还没有任何操作）：显示双方、开球提示和扫码二维码；创建者可以直接点 `+1 开球` 开始。
- **比赛中**：沿用原来的大比分、局分、发球权和操作按钮。
- **结束**：自动切到本场战报，包含局分、最长连得、最大分差、领先易手、总回合和用时，并撒一次彩带。
- **中文语音播报**：大屏右上角喇叭开关，默认关闭，开关状态记在浏览器 localStorage。
  得分、局点、赛点、平分、局末、确认和比赛结束会播报；浏览器不支持 `speechSynthesis` 时自动隐藏入口。

## 比赛节奏与发球区

- **技术暂停**：21 分制有一方先到 11 分时，大屏自动出现 60 秒倒计时。
- **局间休息**：一局结束后默认 120 秒；控制台「比赛设置 → 局间休息」可改为 0–600 秒，0 表示关闭提示。
- **交换场地**：每局结束都会提示；21 分制决胜局先到 11 分时也会和技术暂停一起提示。
- 节奏提示以右上角小条出现，可点「跳过」，不遮挡比分，也不影响计分。
- **发球区小地图**：发球方分数偶数在右发球区、奇数在左发球区；大屏「发球」徽标旁的小球场会高亮发球区和斜对角的接发区，单打/双打通用。

## 多机位辅助判分（试验版）

1. 记分牌创建者在比赛控制台打开「多机位辅助判分」并开启会话。
2. 2–4 台手机扫码加入，分别固定对准关键边线，授权摄像头，保持页面在前台和亮屏。
3. 争议球后立即点「请求复核」，摄像机会上传最近约 5–10 秒的录像片段。创建者在页面下方「本次会话录像」回看，在落地画面上标记边线、场内点和落点；也可试用基于相邻帧差分的白色运动目标候选。
4. 界内/界外结果只作参考。触网、碰人等犯规无法由本功能判断；创建者核对后手动选择得分方，记分牌可继续撤销。确认后仍可在「本次会话录像」回看本场已上传的片段；这不是实时画面。

这是低成本试验功能，**不是正式鹰眼，也不自动判断每一球**。手机帧率、遮挡、光线与场馆背景都会影响候选位置。没有真实场馆录像验证前，不应依赖它裁判正式比赛。结束会话会删除本次录像；忘记结束的会话不会自动清理，请主动点击「结束并清除录像」。

其他手机不能访问 `localhost` 二维码。请在创建者页面将分享地址设为手机可访问的 **HTTPS 域名**；普通局域网 HTTP 页面通常无法取得摄像头权限。录像文件存服务端 `.data/uploads/vision/`，单段上限 4 MB。

## 界面预览

| 首页 | 手机控制台 | 大屏 |
| --- | --- | --- |
| ![首页](docs/home.png) | ![手机控制台](docs/board-mobile.png) | ![大屏](docs/screen.png) |

| 待机大屏 | 结束战报 | 记分牌走势 |
| --- | --- | --- |
| ![待机大屏](docs/screen-idle.png) | ![结束战报](docs/screen-report.png) | ![记分牌走势](docs/boards-trend.png) |

| 技术暂停 | 局间休息 | 发球区小地图 |
| --- | --- | --- |
| ![技术暂停](docs/screen-rhythm-technical.png) | ![局间休息](docs/screen-rhythm-rest.png) | ![发球区小地图](docs/screen-service-court.png) |

## 技术栈

- **Next.js 16**（App Router / Server Components / Route Handlers）
- **Tailwind CSS v4**，无 UI 框架依赖，全部手写组件
- **MySQL 8.0.16+**（`mysql2` 连接池 + 事务串行锁）+ **本地磁盘**（论坛图片 / 录像）
- 部署：自有 Linux 服务器 + systemd（单机、单实例），数据库可独立部署在另一台机器

## 快速开始

```bash
cd web
npm install
cp .env.example .env.local      # 按需修改 MYSQL_* 与 SMTP_PASS
npm run db:init                 # 创建数据库 + 建表（可重复执行）
npm run dev
```

打开 http://localhost:3000 即可。

> Windows 用户可以直接双击 `启动.bat` 完成以上全部步骤（含建库建表），
> 见 [部署（Windows 本机一键启动）](#部署windows-本机一键启动)。
> 环境变量由 Next.js 自动从 `.env.local` 加载；`npm run db:init` 也会自己读这两个文件。
> 应用通过 **原生 MySQL TCP** 连接，不是 HTTP 接口。

## 配置 MySQL

在 `.env.local` 里填写（`.env.example` 只是模板，**不要在里面写真实密码**，它会被提交到仓库）：

```bash
MYSQL_HOST=your-mysql-host
MYSQL_PORT=3306
MYSQL_USER=admin
MYSQL_PASSWORD=your-password
MYSQL_DATABASE=badminton
# 数据库要求 TLS 时设为 1
MYSQL_SSL=
```

也可以只写一个 `MYSQL_URL=mysql://admin:pass@host:3306/badminton`；
**密码含 `@` 等特殊字符时必须 URL 编码（`%40`），因此推荐逐项填写**。
逐项变量的优先级高于 `MYSQL_URL`。

### `MYSQL_HOST` 到底填什么

只填**纯主机名或 IP**：不要带 `https://`、不要带端口、不要带路径。取决于应用跑在哪台机器：

| 场景 | `MYSQL_HOST` |
| --- | --- |
| 网站和 MySQL 在同一台服务器（用 `deploy.sh` 部署） | `127.0.0.1` — 推荐，3306 无需对公网开放 |
| 网站跑在本地 Windows（双击 `启动.bat`），MySQL 在远程服务器 | 服务器**公网 IP** |
| 网站和 MySQL 是同一内网的两台机器 | MySQL 那台的**内网 IP** |
| 用 SSH 隧道把远程 3306 转到本地 | `127.0.0.1` |

**远程直连**要服务器上三件事都就绪：

1. 云厂商安全组 / `ufw` / `firewall-cmd` 放行 3306（建议只对应用服务器 IP 放行，别开 `0.0.0.0/0`）；
2. MySQL 的 `bind-address` 不能只绑 `127.0.0.1`（`/etc/mysql/mysql.conf.d/mysqld.cnf` 或 `/etc/my.cnf`），改完重启 mysqld；
3. 账号允许从你的 IP 登录：

   ```sql
   CREATE USER IF NOT EXISTS 'admin'@'%' IDENTIFIED BY '你的密码';
   GRANT ALL PRIVILEGES ON badminton.* TO 'admin'@'%';
   FLUSH PRIVILEGES;
   ```

不想把 3306 暴露到公网，就在本地建隧道，`MYSQL_HOST` 仍填 `127.0.0.1`：

```bash
ssh -L 3306:127.0.0.1:3306 root@服务器IP -N
```

在服务器上用 `ss -lntp | grep 3306` 可看监听地址，`mysql -u admin -p -e "SELECT VERSION()"` 可验证账号；
本地/应用服务器上用 `npm run db:check` 验证连通性，通过后 `npm run db:init` 建库建表。

| 命令 | 作用 |
| --- | --- |
| `npm run db:init` | 创建数据库（如果不存在）+ 执行 `mysql/schema.sql` 建表，可重复执行 |
| `npm run db:check` | 只测连通性、打印 MySQL 版本、检查库是否存在 |

`mysql/schema.sql` 也可以直接在 MySQL 客户端里执行（先 `CREATE DATABASE` 再 `USE`）：

```sql
CREATE DATABASE IF NOT EXISTS badminton
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE badminton;
SOURCE mysql/schema.sql;
```

> **重要**：MySQL 会**静默忽略**列定义里内联的 `REFERENCES`，所以本项目所有级联删除都用表级
> `FOREIGN KEY` 显式声明。不要随意把列定义改回内联写法，否则删帖子 / 删用户会留下孤儿记录。

### ⚠️ 关于 `https://3306-….instabox.tech` 这类地址

`instabox port publish <机器名> 3306` 生成的 `https://3306-<id>.instabox.tech` 是**给 Web 服务用的 HTTPS 反向代理**：
浏览器请求先进 InstaBox 代理，代理再以 HTTP 转发到沙箱里的 3306 端口。它只转发 HTTP 报文，
**不能透传 MySQL 的原生 TCP 协议**，所以 `MYSQL_HOST` 不能填这个域名，`mysql2` / DBeaver / Navicat
也都不能拿它当主机连。实测该域名只开 443、直连 3306 超时，且返回
`502 Bad Gateway: The sandbox service disconnected or unavailable`（沙箱 3306 上没有 HTTP 服务在应答）。

正确做法：**网站和 MySQL 都在沙箱内时，`.env.local` 填 `MYSQL_HOST=127.0.0.1`**。
要在自己电脑上用图形化工具查看这个库，用 SSH 端口转发，见下文
「连接数据库查看数据」里的 InstaBox 端口转发说明。

> 另有 `instabox port publish <机器名> 3306 --tcp`（raw TCP，preview）会用
> `3306-<id>.<tcp domain>:443` 暴露端口，但它要求客户端以 **TLS + SNI** 连接，
> 标准 MySQL 驱动不发 SNI（官方建议改用 stunnel 或 `port-forward`），且该端口**强制公网、
> 不支持 `--private`**。数据库不要用这种方式对外开放。

## 连接数据库查看数据

| 项 | 值 |
| --- | --- |
| 类型 | MySQL 8 / MariaDB 10.2+ |
| Host / Port | 见 `.env.local` 的 `MYSQL_HOST` / `MYSQL_PORT` |
| 用户 / 库 | `MYSQL_USER` / `MYSQL_DATABASE`（默认 `badminton`） |
| 密码 | 见 `.env.local` 的 `MYSQL_PASSWORD` |
| 可用工具 | `mysql` CLI、DBX、DBeaver、Navicat、DataGrip、phpMyAdmin |

### 在 InstaBox 沙箱里用 DBX / DBeaver / Navicat 连接

> **用哪个软件都行**：下面以 DBeaver 举例，但 DBX、Navicat、MySQL Workbench、HeidiSQL、DataGrip 等
> 任何能填「主机 + 端口 + 用户 + 密码」的 MySQL 客户端都适用 —— SSH 隧道是在**操作系统层面**开的，
> 客户端只需要连本机的 `127.0.0.1:13306`，填的值完全一样，只是界面字段名称不同。
>
> 注意区分 **DBX 桌面版**（装在你电脑上，可用）与 **DBX Web / Docker 自托管版**（跑在别的服务器上，
> 它看到的 `127.0.0.1` 是它自己，连不到你电脑的隧道端口）。Web 版要用，得把 DBX 服务端也部署进
> 同一个沙箱，再 `instabox port publish <机器名> <DBX端口>` 生成 HTTPS 网址打开。
>
> DBX 自带 SSH 隧道 / 代理配置，但 InstaBox 的 SSH 登录用的是一次性 token + 短期证书（不是普通密码），
> 在客户端里填容易卡住；先用 PowerShell 把隧道开好、软件里只填本地端口最稳。

沙箱里的 MySQL 只监听沙箱内部的 `127.0.0.1:3306`，没有公网 IP。InstaBox 的 `port-forward`
会把沙箱内**任意 TCP 服务**（官方文档明确写了 "such as a database"）映射到你本机的
`127.0.0.1`，所以图形化工具要这样连：

**1. 在自己电脑上开一条转发，这个窗口不要关。二选一：**

**方式 A：不装任何软件（推荐，用 Windows 自带的 OpenSSH）**

控制台 → 机器 → **Connect → SSH tokens → Create token**，会给你一整行，形如：

```bash
ssh -p <端口> ibssh_xxxx@<网关地址>
```

**保留这一行的全部参数**，只在 `ssh` 后面插入 `-N -L 13306:127.0.0.1:3306`：

```bash
ssh -N -L 13306:127.0.0.1:3306 -p <端口> ibssh_xxxx@<网关地址>
```

首次连接会问是否信任网关主机密钥，输 `yes`。`-N` 表示不开远程 shell、只做转发；窗口保持开着即可。
token 默认 7 天有效（可设更长 / `--ttl never`），**等同密码**，别外传，泄露就在控制台 revoke。
官方文档说明 SSH 网关支持本地端口转发（不支持远程转发 / agent forwarding）。

**方式 B：装 InstaBox CLI 后一行搞定**

```bash
instabox port-forward <机器名> 13306:3306
```

> 用 13306 而不是 3306，是避免和本机已装的 MySQL 抢端口；只填一个端口时
> `instabox port-forward <机器名> 3306` 表示本机 3306 → 沙箱 3306。
> 转发默认只在 `127.0.0.1` 监听，只有你自己能用，按 Ctrl+C 断开。

**2. 在数据库软件里新建 MySQL 连接（DBX / DBeaver / Navicat 同），填：**

| 字段 | 值 |
| --- | --- |
| 主机 / Host | `127.0.0.1` |
| 端口 / Port | `13306`（若前面用了单端口形式就填 `3306`） |
| 数据库 / Database | `badminton` |
| 用户 / 密码 | `admin` / `.env.local` 里的 `MYSQL_PASSWORD` |
| SSL / Use SSL | **关闭**（隧道已加密，沙箱内 MySQL 是明文） |
| 软件自带的 SSH / 隧道选项卡 | **不要启用**（隧道已由上面的命令建好） |

**为什么不能直接填 `3306-….instabox.tech`**：那是 `port publish` 生成的 HTTPS 反向代理，只转发 HTTP
报文；MySQL 是原生 TCP，DBeaver 拿它当主机必然失败（实测 3306 超时、HTTPS 返回 502）。
`port publish --tcp` 的 raw TCP 端口要求客户端 TLS + SNI，标准 MySQL 驱动不发 SNI，而且**强制公网、
不能设 private**，不适合数据库。

**连不上时按顺序查：**

1. 转发窗口还开着吗？Windows 上 `netstat -ano | findstr 13306` 应看到 `127.0.0.1:13306` 处于 LISTENING；
2. 沙箱是不是空闲 30 分钟被自动暂停了？在控制台唤醒，或 `instabox wake <机器名>`；
3. 在沙箱内跑 `npm run db:check`，确认 `admin@127.0.0.1:3306` 本身可连；
4. 报 `Public Key Retrieval is not allowed` → 连接设置 → 高级 / 驱动属性 →
   `allowPublicKeyRetrieval=true`（MySQL 8 的 `caching_sha2_password` 在非 TLS 连接下需要）；
5. 报 `Access denied` → 账号密码以 `.env.local` 为准，先在沙箱内 `mysql -u admin -p` 验证。

只想快速看一眼，也可以直接进沙箱终端跑命令行：

```bash
instabox ssh dev
mysql -h 127.0.0.1 -u admin -p badminton -e "SHOW TABLES;"
```

> 沙箱空闲 30 分钟会自动暂停；机器暂停 / 停止时 SSH 转发和数据库连接都会断开，
> 重新跑一次 `instabox port-forward`（必要时先 `instabox wake dev`）即可，数据不会丢。
> 顺带一提：项目里的 `MYSQL_HOST=127.0.0.1` 指的是**沙箱内部**的 localhost，
> 而 DBeaver 的 `127.0.0.1:13306` 指的是**你电脑**上由转发监听的端口，两者不是同一台机器。

**如果全程只用网页版、不装本地 CLI**：网页数据库工具（phpMyAdmin / Adminer / CloudBeaver 等）
**必须和 MySQL 跑在同一个沙箱里**——从你电脑浏览器打开的公网网页工具，连不到沙箱内网的
`127.0.0.1:3306`。可选做法：

| 做法 | 怎么弄 |
| --- | --- |
| 控制台网页终端（最省事） | 直接敲 `mysql -h 127.0.0.1 -u admin -p badminton -e "SHOW TABLES;"`，或 `npm run db:check` |
| 沙箱内跑网页版 DB 工具 | 起一个 Adminer / CloudBeaver 监听 8080，再 `instabox port publish <机器名> 8080`，浏览器打开生成的 HTTPS 网址；工具里服务器地址填 `127.0.0.1`、端口 `3306` |
| 纯网页 SSH 隧道 | 控制台生成 SSH token 后用网页 SSH 客户端建 `-L` 转发；多数网页终端不支持本地端口转发，不稳妥 |

> 不要为了图方便用 `--tcp` 把 3306 公开到公网，原因见上文。

主要表：

| 表 | 内容 |
| --- | --- |
| `users` / `sessions` | 账号、密码哈希、管理员标记、会话 |
| `boards` | 记分牌与完整事件流（JSON 存 `events`） |
| `threads` / `comments` / `comment_reports` | 论坛帖子、评论、举报 |
| `forum_attachments` | 图片记录（含暂存图） |
| `thread_ip_records` / `comment_ip_records` | 原始 IP，仅后台 |
| `meetup_posts` / `meetup_signups` | 约球 |
| `play_sessions` | 打球日历 |
| `vision_sessions` / `vision_cameras` / `vision_reviews` / `vision_clips` | 多机位复核 |
| `email_codes` / `app_meta` | 验证码、键值元数据 |

备份（MySQL 自带工具，不需要停服务）：

```bash
mysqldump -h "$MYSQL_HOST" -P 3306 -u admin -p \
  --single-transaction --routines badminton > badminton-$(date +%F).sql
```

恢复：`mysql -h ... -u admin -p badminton < backup.sql`。
图片和录像不在库里，备份时另外复制 `.data/uploads/`（可用 `UPLOADS_PATH` 改目录）。

### 让邮箱验证码真正能发出去（走 443 的邮件 API）

既然平台只放行 80/443 出站，就把发信从 SMTP 换成 REST API。代码已内置 Brevo / Resend / 自建中继三种，
**不用改代码，只填三个环境变量**：

```bash
MAIL_PROVIDER=brevo
MAIL_API_KEY=你的-v3-API-Key
MAIL_FROM=羽球局 <你已验证的发件邮箱@qq.com>
```

填了 `MAIL_API_KEY` 后 `sendVerificationMail()` 自动走 HTTPS（请求体和认证头由 `lib/mailer.ts`
按服务商构造），留空则仍走原来的 SMTP。改完 `sudo bash deploy.sh restart`，自检：

```bash
npm run mail:check -- --to=3320841884@qq.com
```

`mail:check` 会自动识别当前是 API 还是 SMTP 模式：API 模式下测接口的 443 连通性，带 `--to=`
时真发一封测试邮件，并把 401 / 400 / 429 翻成中文原因。

**Brevo 开通步骤**（免费 300 封/天，不要信用卡、**不需要自有域名**）：

1. 注册 brevo.com；
2. **Settings → Senders & IP → Senders → Add a sender**，填一个你能收信的邮箱，去该邮箱点验证链接。
   跳过这步会报 `400 sender not allowed`；
3. **SMTP & API → API Keys** 创建 **v3 API Key**（不是 SMTP key），只显示一次，立刻复制；
4. 填上面三个变量并重启服务。

| 通道 | `MAIL_PROVIDER` | 免费额度 | 要自有域名吗 | 说明 |
| --- | --- | --- | --- | --- |
| **Brevo（推荐）** | `brevo` | 300 封/天 | 不需要，验证单个发件邮箱即可 | 注册最简单，可发给任意收件人；免费版发件人可能显示为 `@brevosend.com` |
| Resend | `resend` | 100 封/天、3000 封/月 | 发给别人需要 | `onboarding@resend.dev` 只能发给注册 Resend 时用的那个邮箱 |
| 腾讯云 SES | 暂未内置 | 1000 封（永久额度） | 需要 + 实名 + DNS 验证 | 国内 / QQ 邮箱送达最好，但 TC3 签名接入复杂 |
| 自建中继 | `generic` | 看自己 | 不需要 | 另填 `MAIL_API_URL`；接口按 Resend 格式收 JSON + `Authorization: Bearer <key>` |

> `generic` 适合在一台能连 QQ SMTP 的机器上跑中继、继续用原来的 QQ 邮箱授权码发信，
> 但那台机器必须通过一个 HTTPS 地址暴露给沙箱，而且要常开。
>
> 安全提醒：`MAIL_API_KEY` 等同密码，只放在被忽略的 `.env.local` 里，不要写进 `.env.example` 或提交到仓库。

## 评论增强（点赞 / 排序 / 举报 / 内容治理）

- **点赞**：评论也能点赞，与帖子点赞一样是原子切换，可再次点击取消；「最热」排序按点赞数排主楼，子楼始终按时间正序。
- **回复对象**：回复子楼时仍保持两层楼中楼结构，但会额外记住真正被回复的人，显示「回复 @某人」并可跳转；主楼显示楼层号与「楼主」标签，编辑过的评论标记「已编辑」。
- **浏览**：按楼层 / 最新 / 最热三种排序（URL 参数 `sort`），单个主楼超过 3 条回复自动折叠，超长评论「展开全文」，Ctrl / ⌘ + Enter 快捷发布。
- **举报**：登录用户对他人评论可提交举报（理由 + 补充说明），同一用户对同一评论只保留一条；管理员在 `/admin` 的「评论举报」区查看、忽略、标记已处理或直接删除评论。评论被删后仍保留举报处理记录，标记为「评论已删除」。
- **敏感词 / 限流**：发布与编辑评论时过滤敏感词（会去除空格与常见标点后再比对），并对同一用户的评论发布做滑动窗口限流。默认词表只拦典型广告引流话术，可通过 `FORUM_BLOCKED_WORDS` 追加；设为空字符串可关闭内置词表。限流默认为 10 秒内最多 8 次，可用下表的环境变量调整。限流是单进程内存实现，多实例部署时建议换成 Redis 或数据库计数。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `FORUM_BLOCKED_WORDS` | 内置词表 | 逗号分隔追加敏感词；设为 `""` 关闭内置词表 |
| `FORUM_COMMENT_RATE_WINDOW_MS` | `10000` | 限流滑动窗口（毫秒） |
| `FORUM_COMMENT_RATE_MAX` | `8` | 窗口内同一用户最多发布几次评论 |

## IP 属地与完整 IP 存储

- 帖子和评论公开展示省级 IP 属地（如“广东”），不展示完整 IP。
- 发布时服务端会记录完整 IP，保存在 `thread_ip_records` / `comment_ip_records` 私有表，仅用于安全审计。
  两张表同时保存 `ip` 和 `ip_text`；`ip_text` 是解析后的详细归属地（国家+省+市，例如“中国四川省内江市”，ip2region 只能到市级），系统不会收集 MAC 地址。
- 两张表随帖子/评论删除而级联删除。历史数据回填：`node scripts/backfill-ip-text.cjs`。
- 默认随内容级联删除；如需保留更久，请调整外键并设置定期清理。

后台查询：

```sql
select c.id, c.author_name, c.ip_location, r.ip, r.created_at
from comments c
join comment_ip_records r on r.comment_id = c.id
order by c.created_at desc;
```

## 论坛图片

- 帖子与评论都可以带图，每条最多 9 张；支持 JPG / PNG / WebP / GIF，单张不超过 5MB。
- 上传后先进入暂存区：关闭弹窗会立即丢弃，24 小时内未发布的也会自动清理。
- 服务端用 [sharp](https://sharp.pixelplumbing.com/) 统一转码压缩（长边最大 2048px）并生成 480px 缩略图，列表只加载缩略图。
- 文件存放在 `.data/uploads/forum/`（可用 `UPLOADS_PATH` 改目录），通过 `/api/forum/media/[id]` 读取；数据库只存文件 key 与尺寸信息。
- 删除帖子/评论、清理游客数据时，会同时删除图片记录和文件本体。
- 图片地址是公开的，和帖子公开可读保持一致；如果需要私有图片，得改成签名 URL 方案。

## 超级管理员

在 `.env.local` 里配置管理员邮箱白名单（逗号分隔，大小写不敏感）：

```bash
ADMIN_EMAILS=boss@example.com,helper@example.com
```

- `ADMIN_EMAILS` 是**内置管理员**，用于首次进入后台和兜底，只能通过环境变量移除。
- 进入 `/admin` → 「管理员管理」，输入对方**已注册账号的邮箱**即可授权；
  也可以在这里移除后台授权的管理员（刷新后立即生效，不能移除自己）。
- 只有已登录且符合授权的账号才是管理员；游客没有邮箱，不会被误授权。
- 管理员可以删除**任意帖子**（连带评论与图片）和**任意评论**；
  但不能编辑他人内容，记分牌仍只有创建者可以操作。
- 修改 `ADMIN_EMAILS` 后需要重启服务生效；后台授权的管理员写在 MySQL `users.is_admin` 里，不需要重启。

## 邮件验证码

注册和重置密码都要发一封验证码邮件。项目支持**两条通道**，填了 `MAIL_API_KEY` 就自动走 HTTPS 邮件 API，
否则走传统 SMTP；只放行 443 的环境（如 InstaBox 沙箱）必须用前者，
见下文「让邮箱验证码真正能发出去」。

SMTP 通道（QQ 邮箱）：

1. 登录 QQ 邮箱 → **设置 → 账户** → 开启 **POP3/SMTP 服务**。
2. 按提示生成 **授权码**（不是 QQ 登录密码）。
3. 在 `.env.local` 中填写 `SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM`。

改完配置都要重启服务。验证码 10 分钟有效，60 秒内不能重复发送，同一邮箱每种用途每小时最多 5 次；输错 5 次后失效，验证成功后只能使用一次。

验证码及发送限制保存在 **MySQL `email_codes` 表**，服务重启后仍有效，多个应用实例也能共享。
> 腾讯邮箱要求发件地址与登录账号一致，否则会被拒绝。

### 验证码发送失败怎么查

页面只显示「验证码发送失败」时，多半是**请求超时被网关截断**导致后端返回的不是 JSON，
真实原因要看服务端日志。按顺序三步：

1. **看日志**（点「发送验证码」的同时开一个终端）：

   ```bash
   bash deploy.sh logs        # 或 sudo journalctl -u badminton -n 80 --no-pager
   ```

   `[mailer] 验证码邮件发送失败` / `[email-codes] 发送验证码异常` 后面会打印完整错误。

2. **跑配置自检**（依次测：配置填了吗 → 出站端口通吗 → 授权码对吗）：

   ```bash
   npm run mail:check                          # 只测 TCP 连接与 SMTP 登录
   npm run mail:check -- --to=你的邮箱@qq.com   # 额外真发一封测试邮件
   ```

3. **对照结果修**：

   | 提示 | 原因 / 处理 |
   | --- | --- |
   | `SMTP_PASS 为空` | `.env.local` 没填授权码；填完必须 `sudo bash deploy.sh restart` |
   | `连不上 SMTP 服务器 … ETIMEDOUT / ECONNREFUSED` | 沙箱封了出站 465；改 `SMTP_PORT=587`（QQ 支持 STARTTLS，代码自动切换），重启后再测；仍不通需服务商放行或改用 HTTPS 邮件 API |
   | `SMTP 登录被拒绝 / 535` | 授权码错误、POP3/SMTP 服务没开、或 `SMTP_USER` 与授权码邮箱不一致 |
   | `发件人被拒 / 553` | `SMTP_FROM` 里的邮箱必须和 `SMTP_USER` 一致 |
   | `验证码服务异常 … email_codes` | 表没建好，执行 `npm run db:init` |

> 改完 `.env.local` **必须重启服务**：`sudo bash deploy.sh restart`（Next.js 只在启动时读环境变量）。
> 浏览器能打开网页 ≠ 服务器能连 465/587：一个是入站 HTTPS，一个是出站 SMTP，互不相干。

**关于 `ECONNREFUSED`**：这是「主动拒绝」，通常表示沙箱 / 云厂商用防火墙显式拦了出站 SMTP 端口，
不是密码错也不是网络慢。跑一次增强自检，会打印 DNS 解析、代理变量、443 基线、465/587/25 探测结果，
并自动挑一个通的端口测登录：

```bash
npm run mail:check
```

如果自检显示 **「IPv4 通 / IPv6 被拒」**，那是最走运的情况：`smtp.qq.com` 有 AAAA 记录，
沙箱分配了 IPv6 但不放行，Node 优先连 IPv6 就直接 `ECONNREFUSED` 且不回退。
在 `.env.local` 加 `SMTP_FORCE_IPV4=1`、重启后再自检即可，不用换邮件服务。

如果环境里检测到 `HTTP_PROXY` / `HTTPS_PROXY`，也可试着让邮件走代理隧道：在 `.env.local` 加
`SMTP_PROXY=http://代理地址:端口`，重启后再自检（nodemailer 会用 HTTP CONNECT 建隧道）。

### 出站 SMTP 被彻底封死时

**实测（InstaBox 沙箱）**：`IPv4-465 / IPv6-465 / 587 / 25` 全部 `ECONNREFUSED`，`qq.com:443` 通，
且环境里没有 `HTTP_PROXY` —— 平台只放行 80/443 出站，SMTP 在本环境不可能走通。
此时 `SMTP_PORT=587`、`SMTP_PROXY`、`SMTP_FORCE_IPV4`、换授权码都无效，不要在端口和授权码上反复试。

有些沙箱只放行 80/443，465 / 587 / 25 全被拒绝，这时在本环境里邮箱验证码就是发不出去，二选一：

| 方案 | 说明 |
| --- | --- |
| 先把账号建起来用（推荐） | `npm run admin:create -- --email=你的邮箱@qq.com --name=名字`，直接写 MySQL 建管理员，随机密码只打印一次；到 `/login` 用邮箱+密码登录。不改应用的安全模型 |
| 让注册长期可用 | 把 `lib/mailer.ts` 换成走 HTTPS 的邮件 API（腾讯云 SES / Resend 等）——443 是通的；需要另外申请密钥 |

> `admin:create` 对已存在的同邮箱账号是「重置密码 + 设为管理员」，不会重复建号；
> 也可加 `--password=自定义密码`。别把生成的密码贴到聊天 / 日志里。
> 登录后到 `/me/password` 把随机密码改成自己好记的即可。
>
> 暂时不想同步新脚本时，也可以在网页终端直接执行一条等价的内联命令（用已装好的 `mysql2`）：
>
> ```bash
> node -e "const m=require('mysql2/promise'),c=require('crypto'),f=require('fs');const e={};for(const l of f.readFileSync('.env.local','utf8').split(/\r?\n/)){const t=l.trim(),i=t.indexOf('=');if(i<=0||t[0]==='#')continue;e[t.slice(0,i).trim()]=t.slice(i+1).trim()};(async()=>{const db=await m.createConnection({host:e.MYSQL_HOST,port:+e.MYSQL_PORT||3306,user:e.MYSQL_USER,password:e.MYSQL_PASSWORD,database:e.MYSQL_DATABASE});const email='你的邮箱@qq.com';const pwd=c.randomBytes(9).toString('base64url');const salt=c.randomBytes(16).toString('hex');const hash=salt+':'+c.scryptSync(pwd,salt,64).toString('hex');const[r]=await db.query('SELECT id FROM users WHERE email=?',[email]);if(r.length)await db.query('UPDATE users SET password_hash=?,is_admin=1,is_guest=0 WHERE id=?',[hash,r[0].id]);else await db.query('INSERT INTO users(id,email,name,is_guest,is_admin,password_hash,created_at)VALUES(?,?,?,0,1,?,?)',[c.randomUUID(),email,'管理员',hash,new Date().toISOString()]);console.log('管理员已就绪 邮箱:',email,' 密码:',pwd,'(只显示一次)');await db.end()})().catch(x=>{console.error('失败:',x.message);process.exit(1)})"
> ```

## 部署（Windows 本机一键启动）

适合在自己电脑上试用 / 局域网分享。前置条件：Node.js ≥ 20.9、一台可原生 TCP 直连的 MySQL 8。

| 脚本 | 作用 |
| --- | --- |
| `启动.bat` | **一键部署**：检查环境 → 建库建表 → 生产构建 → 启动服务（推荐） |
| `开发模式.bat` | 同样的前置检查，但用 `npm run dev`，改代码自动刷新 |
| `外网访问.bat` | 用 cloudflared 建临时 HTTPS 隧道，把网址发到群里 |
| `check-env.bat` | 上面两个脚本共用的前置检查，**不要删除** |

首次使用：

1. 双击 `启动.bat`。脚本会检查 Node 版本、安装依赖，并从 `.env.example` 生成 `.env.local` 后**停下来提示填写**。
2. 用记事本打开 `.env.local`，填 `MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE`，
   以及 `SMTP_PASS`（QQ 邮箱授权码）、`ADMIN_EMAILS`。
3. 再双击 `启动.bat`：执行 `npm run db:init` 创建数据库和表，然后 `npm run build` + `npm start`。
4. 打开 http://localhost:3000。要分享到外网，另开一个窗口双击 `外网访问.bat`。

脚本每次启动都会跑一次 `npm run db:init`（幂等，已有表不会被覆盖）。数据库连不上时会打印具体排查项并停下，
不会悄悄启动一个跑不起来的服务。单独诊断用 `npm run db:check`；
临时跳过检查可在命令行先执行 `set SKIP_DB_CHECK=1`，再重新双击脚本。

> 关闭窗口或按 Ctrl+C 即停止服务，**数据仍在 MySQL 里**，下次启动不会丢。
> 论坛图片和录像在 `.data/uploads/`，不在数据库里。
> `外网访问.bat` 需要 `cloudflared.exe`（脚本内给了下载地址）；它给出的 HTTPS 域名也能让手机摄像头权限正常工作。

## 部署（Linux 服务器一键部署）

适合自有 Linux 服务器（Ubuntu / Debian / CentOS 均可）的单机部署，数据库可以是本机 MySQL 或独立实例。

1. 服务器上拉取代码（`web/` 目录）：

   ```bash
   git clone <你的仓库地址> badminton
   cd badminton/web
   ```

2. 确认 `.env.local` 里的 `MYSQL_*` 指向**可原生 TCP 直连**的 MySQL，然后一键部署：

   ```bash
   sudo bash deploy.sh
   ```

   脚本会：安装 Node（缺时自动装 Node 24）→ `npm ci` → **`npm run db:init` 建库建表**
   → `npm run build` → 注册并启动 systemd 服务（开机自启）。
   数据库不可用时可用 `SKIP_DB_CHECK=1 sudo bash deploy.sh` 临时跳过检查，但应用启动仍需要数据库。

3. 补齐邮箱验证码与管理员配置后重启：

   ```bash
   sudo vi .env.local   # 填 SMTP_PASS（QQ 邮箱授权码）、ADMIN_EMAILS
   sudo bash deploy.sh restart
   ```

4. 浏览器 / 手机打开 `http://服务器IP:3000` 即可。
   打不开时检查云厂商安全组 / 防火墙是否放行 3000 端口，以及 MySQL 的 3306 是否对应用服务器放行。

日常运维：

| 命令 | 作用 |
| --- | --- |
| `sudo bash deploy.sh status` | 查看运行状态 |
| `bash deploy.sh logs` | 跟踪日志 |
| `sudo bash deploy.sh restart` | 重启 |
| `sudo bash deploy.sh stop` | 停止 |
| `sudo bash deploy.sh uninstall` | 移除 systemd 服务 |
| `npm run db:check` | 检查数据库连通性与版本 |

> 要求 Node.js ≥ 20.9（Next.js 16），MySQL ≥ 8.0.16（CHECK 约束生效）。
> 账号、记分牌、验证码都在 MySQL；图片和录像在 `web/.data/uploads/`，备份时两者都要处理。
> 本部署方式是单机、单实例运行；多实例部署需要把图片/录像换成共享对象存储，并把评论限流换成 Redis。

## 记分规则

- 每局目标分 11 / 15 / 21，先到目标分且净胜 2 分获胜。
- 21 分制 30 分封顶，15 分制 21 分封顶，11 分制不封顶。
- 得分方获得发球权；一局结束后由胜方先发球。
- 红黄牌只做记录与展示，不自动判罚（不同赛事规则不同）。
- 比赛结束后仍可「撤回一步」回到进行中。
- 「每局结束需裁判确认」只能在没有操作记录时修改，开始计分后锁定，避免改变历史局分。

## 目录结构

```
web/
├─ app/
│  ├─ page.tsx                  # 首页
│  ├─ admin/                    # 超级管理员后台
│  ├─ login/                    # 登录 / 注册 / 游客
│  ├─ boards/                   # 列表、新建、控制台、大屏
│  ├─ me/                       # 个人中心、我的帖子、绑定邮箱
│  ├─ forum/                    # 论坛：列表、帖子详情、发帖弹窗
│  ├─ calendar/                 # 打球日历
│  ├─ actions/auth.ts           # 登录相关 Server Actions
│  ├─ api/boards/...            # 记分牌 REST API
│  └─ api/forum/...             # 论坛 REST API（含图片上传与媒体读取）
├─ components/                  # 手写 UI（大屏、控制台、导航、图标、图片选择）
├─ lib/
│  ├─ mysql.ts                  # mysql2 连接池、事务连接绑定、串行锁
│  ├─ mysql-store.ts            # 全部业务表的数据访问（async）
│  ├─ drivers/mysql-vision.ts   # 多机位复核会话 / 录像记录
│  ├─ boards.ts                 # 数据访问 + 乐观并发重试
│  ├─ forum.ts / forum-attachments.ts / forum-storage.ts
│  ├─ vision.ts / vision-storage.ts
│  ├─ email-codes.ts / mailer.ts
│  ├─ scoring.ts                # 纯函数记分引擎（客户端服务端共用）
│  └─ env.ts / http.ts / auth.ts / types.ts
├─ mysql/schema.sql             # MySQL 表结构（显式外键级联）
├─ scripts/
│  ├─ db-init.mjs               # 一键建库建表 / 连通性检查
│  ├─ check-smtp.mjs            # 邮件配置自检（端口 / 登录 / 发信）
│  ├─ create-admin.mjs          # 无邮件时命令行建管理员账号
│  └─ backfill-ip-text.cjs      # 历史 IP 属地回填
├─ deploy.sh                    # Linux 一键部署 + systemd
├─ 启动.bat / 开发模式.bat       # Windows 一键启动 / 开发模式
├─ 外网访问.bat / check-env.bat  # Windows 外网隧道 / 公共前置检查
└─ .env.example                 # 环境变量模板
```

## 验证

```bash
npm run typecheck    # TypeScript 类型检查
npm run db:check     # MySQL 连通性 + 版本
npm run db:init      # 建库建表（可重复执行）
npm run mail:check   # SMTP 出站端口 + 授权码登录自检
npm run build        # 生产构建
```

> `scripts/regression.cjs` 与 `scripts/smoke.cjs`（`npm test` / `npm run smoke`）是旧 SQLite 单机版的
> 回归/冒烟测试，里面直接操作 `node:sqlite` 句柄，**迁移到 MySQL 后暂不可用**，待改写为基于
> 临时测试库的异步测试。当前请以 `typecheck` + `db:check` + `build` 作为交付校验。

## 安全说明

- 所有写操作都在服务端校验 `ownerId`，不是只靠前端隐藏按钮。
- 数据层用 `withLock` 串行执行业务段，配合 `updated_at` 条件更新做乐观并发控制；
  事务通过 `AsyncLocalStorage` 绑定在同一个 MySQL 连接上，不会跨连接串事务。
- 所有 SQL 都使用参数化占位符，不拼接用户输入。
- 本地模式没有真实鉴权（cookie 里只是用户 id），**不要直接部署到公网供陌生人使用**；
  公网使用请自行接入正式认证（如 OAuth / JWT）。
- `.env.local` 含数据库密码，**不要提交到公开仓库**；`.env.example` 会被提交，里面只能放占位符。
  用 SSH token / 转发连数据库时同理：token 等同于密码，用完可在控制台 revoke。

## 下一步

1. 把旧 SQLite 回归测试迁移成基于 MySQL 临时库的异步测试。
2. 论坛增强：板块分类、评论 @ 提及与消息通知。
3. 伤病科普：把小程序内容迁过来，改成 MDX 或数据库文章。
4. 手机号登录：短信服务 + 自建验证码表。
5. 实时化：大屏轮询换成 SSE / WebSocket，降低延迟与请求数。

## 与原小程序的关系

小程序代码（`../miniprogram`、`../cloudfunctions`）保留不动。Web 版复用其产品设计，
但后端从微信云开发换成了自建服务：

| 小程序 | Web 版 |
| --- | --- |
| `wx.cloud.callFunction` | Route Handler `/api/*` + `lib/boards.ts` |
| `cloud.getWXContext().OPENID` | `getSessionUser().id`（cookie 会话） |
| `wx.cloud.database()` 页面直查 | 服务端查询 MySQL，浏览器只拿必要字段 |
| 云存储 | 本地磁盘 `.data/uploads/` |
| 分享卡片 | 直接分享大屏 URL |
