# 羽球局 · Web 版（Next.js + Supabase）

羽毛球社区小程序改造成 Web 版的第一阶段实现：**手机当遥控器计分，电视/平板当大屏看分**。
无需安装 App，微信里点开链接即可用。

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

> 已有 Supabase 项目更新到这版后，需要重新执行 [`supabase/schema.sql`](supabase/schema.sql) 增加 `rest_seconds` 列；本地 SQLite 会自动迁移。

## 多机位辅助判分（试验版）

1. 记分牌创建者在比赛控制台打开「多机位辅助判分」并开启会话。
2. 2–4 台手机扫码加入，分别固定对准关键边线，授权摄像头，保持页面在前台和亮屏。
3. 争议球后立即点「请求复核」，摄像机会上传最近约 5–10 秒的录像片段。创建者在页面下方「本次会话录像」回看，在落地画面上标记边线、场内点和落点；也可试用基于相邻帧差分的白色运动目标候选。
4. 界内/界外结果只作参考。触网、碰人等犯规无法由本功能判断；创建者核对后手动选择得分方，记分牌可继续撤销。确认后仍可在「本次会话录像」回看本场已上传的片段；这不是实时画面。

这是低成本试验功能，**不是正式鹰眼，也不自动判断每一球**。手机帧率、遮挡、光线与场馆背景都会影响候选位置。没有真实场馆录像验证前，不应依赖它裁判正式比赛。结束会话会删除本次录像；忘记结束的会话不会自动清理，请主动点击「结束并清除录像」。

其他手机不能访问 `localhost` 二维码。请在创建者页面将分享地址设为手机可访问的 **HTTPS 域名**；普通局域网 HTTP 页面通常无法取得摄像头权限。Supabase 部署还须重新执行数据库脚本、配置服务端 `SUPABASE_SERVICE_ROLE_KEY`，并在 Storage 创建名为 `vision-clips` 的 **private** bucket。单段录像上限 4 MB；Serverless 平台如有更低的请求体限制，还需在部署时调整直传方案。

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

- **Next.js 16**（App Router / Server Components / Route Handlers / Proxy）
- **Tailwind CSS v4**，无 UI 框架依赖，全部手写组件
- **SQLite**（本地，`node:sqlite`）+ **Supabase**（云端 Auth + Postgres）
- 部署：Vercel / Cloudflare 等 Serverless 平台，**不需要服务器**（使用 Supabase 时）

## 快速开始（本地 SQLite）

```bash
cd web
npm install
npm run dev
```

打开 http://localhost:3000 即可。默认使用 SQLite 数据库
`.data/badminton.db`，登录/计分/大屏全部可用，适合先试用。

> 第一次启动会自动把旧的 `.data/dev-db.json` 导入 SQLite，之后不再读取 JSON。
> 想换数据库文件位置，在 `.env.local` 里设置 `SQLITE_PATH`。
> SQLite 只适合本机/单机使用，Vercel 等 Serverless 平台无法持久化，正式上线请接 Supabase。

## 接入 Supabase（正式使用）

1. 在 [supabase.com](https://supabase.com) 新建免费项目。
2. 打开 **SQL Editor**，执行 [`supabase/schema.sql`](supabase/schema.sql)。
   脚本可重复执行，会补齐新增字段（如 `boards.creator_name`）、约球/打球日历表与权限策略。已有云端项目更新代码后也需要重新执行脚本；仅更新网页代码不会自动建表。
3. **Authentication → Providers**：
   - 打开 **Email**（默认已开）。想跳过邮箱确认，关闭 **Confirm email**；
     保留确认则把邮件模板里的链接改成
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`。
   - 打开 **Anonymous Sign-Ins**（游客登录需要）。
4. **Authentication → URL Configuration**：Site URL 填线上域名，本地调试加
   `http://localhost:3000`、`http://localhost:4000` 到 Redirect URLs。
5. 复制 **Project URL** 与 **anon public key** 到 `.env.local`：

```bash
cp .env.example .env.local
# 填入：
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
```

6. 重启 `npm run dev`，数据会写入 Supabase。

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

> **Supabase 云端模式**：`supabase/schema.sql` 中的「评论增强」增量段需要重新执行一次，
> 它会给 `comments` 增加 `reply_to_id` / `reply_to_author_name` / `edited_at` 三列、
> 创建 `toggle_comment_like` 函数与 `comment_reports` 表（含 RLS）。
> 本地 SQLite 模式会自动完成加列，无需手工操作。举报表只允许 service role 访问，
> 因此云端模式仍需配置 `SUPABASE_SERVICE_ROLE_KEY`。

## IP 属地与完整 IP 存储

- 帖子和评论公开展示省级 IP 属地（如“广东”），不展示完整 IP。
- 发布时服务端会记录完整 IP，保存在 `thread_ip_records` / `comment_ip_records` 私有表，仅用于安全审计。
  两张表同时保存 `ip` 和 `ip_text`；`ip_text` 是解析后的详细归属地（国家+省+市，例如“中国四川省内江市”，ip2region 只能到市级），系统不会收集 MAC 地址。
- Supabase 模式需要在服务端配置 `SUPABASE_SERVICE_ROLE_KEY`；未配置时内容仍可发布，但完整 IP 不会保存。
- 两张私有表已开启 RLS 且不开放任何 policy，`anon` / `authenticated` 无法读取；service role key 不能暴露到前端。
- 默认随帖子/评论删除而级联删除。如需保留更久，请调整外键并设置定期清理。

后台查询：

```sql
select c.id, c.author_name, c.ip_location, r.ip, r.created_at
from public.comments c
join public.comment_ip_records r on r.comment_id = c.id
order by c.created_at desc;
```

```sql
select t.id, t.author_name, t.ip_location, r.ip, r.created_at
from public.threads t
join public.thread_ip_records r on r.thread_id = t.id
order by t.created_at desc;
```

## 论坛图片

- 帖子与评论都可以带图，每条最多 9 张；支持 JPG / PNG / WebP / GIF，单张不超过 5MB。
- 上传后先进入暂存区：关闭弹窗会立即丢弃，24 小时内未发布的也会自动清理。
- 服务端用 [sharp](https://sharp.pixelplumbing.com/) 统一转码压缩（长边最大 2048px）并生成 480px 缩略图，列表只加载缩略图。
- 本地模式文件存放在 `.data/uploads/forum/`（可用 `UPLOADS_PATH` 改目录），通过 `/api/forum/media/[id]` 读取。
- 删除帖子/评论、清理游客数据时，会同时删除图片记录和文件本体。
- Supabase 模式还需要：
  1. 在 **Storage** 新建一个 **public** bucket，默认名 `forum-images`
     （想换名字就设置 `SUPABASE_FORUM_BUCKET`）。
  2. 配置 `SUPABASE_SERVICE_ROLE_KEY`，服务端上传与清理依赖它；这个 key 绝不能下发到前端。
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
- 修改 `ADMIN_EMAILS` 后需要重启服务生效；
  后台授权的管理员存在本地 SQLite / Supabase `app_metadata` 里，不需要重启。
- Supabase 模式使用 service role 完成越权删除与授权，仍需配置 `SUPABASE_SERVICE_ROLE_KEY`。

## 邮件验证码（QQ 邮箱）

注册和重置密码都通过 QQ 邮箱发送验证码：

1. 登录 QQ 邮箱 → **设置 → 账户** → 开启 **POP3/SMTP 服务**。
2. 按提示生成 **授权码**（不是 QQ 登录密码）。
3. 在 `.env.local` 中填写：

```bash
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_USER=2104711366@qq.com
SMTP_PASS=你的授权码
SMTP_FROM=羽球局 <2104711366@qq.com>
```

4. 重启服务。验证码 10 分钟有效，60 秒内不能重复发送，同一邮箱每种用途每小时最多 5 次；输错 5 次后失效，验证成功后只能使用一次。

验证码及发送限制保存在现有 SQLite 数据库中，服务重启后仍有效，无需增加服务。
当前适合几十人使用的单机、单实例部署；即使账号和记分牌接入 Supabase，邮件验证码仍使用本机 SQLite。
Vercel 等无持久磁盘的 Serverless 部署需要另接共享验证码存储。

> 腾讯邮箱要求发件地址与登录账号一致，否则会被拒绝。
> Supabase 云端模式下用验证码重置密码，还需要 `SUPABASE_SERVICE_ROLE_KEY`。

## 连接本地 SQLite

- 文件：`.data/badminton.db`（SQLite 3）
- 账号 / 密码：**没有**，SQLite 是文件数据库
- 连接字符串：`file:D:\badminton\web\.data\badminton.db`
- 可用工具：DB Browser for SQLite、DBeaver、Navicat、VS Code 的 SQLite 插件
- 表：`users`（账号与密码哈希）、`boards`（记分牌与事件流）、`threads` + `comments`（论坛帖子与评论）、`forum_attachments`（图片记录，含暂存图）、`thread_ip_records` + `comment_ip_records`（原始 IP，仅后台）、`email_codes`（验证码哈希与发送限制）、`app_meta`
- 应用运行时使用 WAL 模式，建议只读查看；需要直接改数据时先停掉服务
- 备份时先停止服务，或同时复制 `badminton.db`、`badminton.db-wal`、`badminton.db-shm`

## 部署（Linux 服务器一键部署）

适合自有 Linux 服务器（Ubuntu / Debian / CentOS 均可）的单机部署，
使用本地 SQLite 存储，无需 Supabase。

1. 服务器上拉取代码（`web/` 目录）：

   ```bash
   git clone <你的仓库地址> badminton
   cd badminton/web
   ```

2. 一键部署（脚本自动安装 Node 24、依赖，生产构建，注册 systemd 服务并开机自启）：

   ```bash
   sudo bash deploy.sh
   ```

3. 配置环境变量（QQ 邮箱验证码、管理员邮箱）后重启：

   ```bash
   sudo vi .env.local   # 填 SMTP_PASS（QQ 邮箱授权码）、ADMIN_EMAILS
   sudo bash deploy.sh restart
   ```

4. 浏览器 / 手机打开 `http://服务器IP:3000` 即可。
   打不开时检查云厂商安全组 / 防火墙是否放行 3000 端口。

日常运维：

| 命令 | 作用 |
| --- | --- |
| `sudo bash deploy.sh status` | 查看运行状态 |
| `bash deploy.sh logs` | 跟踪日志 |
| `sudo bash deploy.sh restart` | 重启 |
| `sudo bash deploy.sh stop` | 停止 |
| `sudo bash deploy.sh uninstall` | 移除 systemd 服务 |

> 要求 Node.js ≥ 22.13（应用使用 `node:sqlite`），缺 Node 时脚本会自动装 Node 24。
> 数据存在 `web/.data/badminton.db`（SQLite），备份时同时复制
> `badminton.db` / `-wal` / `-shm` 三个文件。
> 邮件验证码也存本机 SQLite，本部署方式只适合单机、单实例运行。

## 部署（无服务器 / Vercel + Supabase）

> 当前邮件验证码采用本机 SQLite，以下部署方式还需补充共享验证码存储。
> 本次轻量修复面向有持久磁盘的单机、单实例运行。

1. 把 `web/` 推到 GitHub。
2. Vercel 导入仓库，Root Directory 选 `web`，添加上面两个 Supabase 环境变量；需要保存完整 IP 时再加 `SUPABASE_SERVICE_ROLE_KEY`，Deploy。
3. 回 Supabase 把 Vercel 域名填进 Site URL / Redirect URLs。
4. 手机上打开域名 → 新建记分牌 → 分享大屏链接到群里。

> 国内访问如果 Vercel 不稳定，可换腾讯云 CloudBase 静态托管 / 阿里云 OSS + CDN，
> 绑备案域名即可；数据库仍用 Supabase。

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
│  ├─ admin/                    # 超级管理员后台（删除任意帖子）
│  ├─ login/                    # 登录 / 注册 / 游客
 │  ├─ boards/                   # 列表、新建、控制台、大屏
 │  ├─ me/                       # 个人中心、我的帖子管理、绑定邮箱
 │  ├─ forum/                    # 论坛：列表、帖子详情、发帖弹窗
 │  ├─ injuries/                 # 占位（下一阶段）
 │  ├─ actions/auth.ts           # 登录相关 Server Actions
│  ├─ api/boards/...            # 记分牌 REST API
│  ├─ api/forum/...             # 论坛 REST API（含图片上传与媒体读取）
│  └─ auth/confirm/             # 邮箱确认 / OAuth 回调
├─ components/                  # 手写 UI（大屏、控制台、导航、图标、图片选择）
├─ lib/
│  ├─ scoring.ts                # 纯函数记分引擎（客户端服务端共用）
│  ├─ boards.ts                 # 数据访问 + 乐观并发重试
│  ├─ dev-store.ts              # 本地 SQLite 存储（默认 .data/badminton.db）
│  ├─ drivers/supabase.ts       # Supabase 数据访问
│  ├─ forum.ts                  # 帖子/评论业务逻辑
│  ├─ forum-attachments.ts      # 图片校验、压缩、暂存与清理
│  ├─ forum-media.ts            # 图片 URL 与前端 DTO
│  ├─ forum-storage.ts          # 本地磁盘 / Supabase Storage 读写
│  ├─ forum-limits.ts           # 图片数量与大小限制
│  └─ auth.ts / env.ts / http.ts
├─ proxy.ts                     # Supabase 会话续期（Next 16 的 middleware）
├─ supabase/schema.sql          # 表结构 + RLS
└─ scripts/smoke.cjs            # 端到端冒烟测试（临时数据库 + 起服务 + 打 API）
```

## 验证

```bash
npx tsc --noEmit     # 类型检查
npm test             # 回归测试，不发送真实邮件，不连接线上数据库
npm run build        # 生产构建
npm run smoke        # 基于生产构建测试创建/计分/确认/撤回/权限/删除/恢复等
```

测试会自动创建独立临时数据库并在结束后清理，可重复执行，不覆盖 `.data` 中的现有数据。
`npm run smoke` 支持 Windows，无需安装 Bash 或 Python；旧的 `bash scripts/smoke.sh` 入口仍可使用。

## 安全说明

- 所有写操作都在服务端校验 `ownerId`，不是只靠前端隐藏按钮。
- Supabase 表开启了 RLS：公开只读（为了大屏分享），写入仅限 `auth.uid() = owner_id`。
- 公开只读意味着拿到 anon key 的人可以列出所有记分牌（只有名称/比分，无邮箱）。
  如果介意，可以改成「知道 id 才能读」的 RPC 方案。
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` 是公开 key，不要放 service_role key。
- 本地模式没有真实鉴权（cookie 里只是用户 id），**不要直接部署到公网使用**。

## 下一步

1. 论坛增强：板块分类、评论 @ 提及与消息通知（敏感词过滤、举报、评论点赞/排序已完成）。
2. 伤病科普：把小程序内容迁过来，改成 MDX 或数据库文章。
3. 手机号登录：Supabase Phone Auth + 阿里云短信，或自建验证码表。
4. 视频：Supabase Storage 直传 + 转码，为 AI 动作分析做准备。
5. 实时化：大屏轮询换成 Supabase Realtime，降低延迟与请求数。

## 与原小程序的关系

小程序代码（`../miniprogram`、`../cloudfunctions`）保留不动。Web 版复用其产品设计，
但后端从微信云开发换成了 Supabase：

| 小程序 | Web 版 |
| --- | --- |
| `wx.cloud.callFunction` | Route Handler `/api/*` + `lib/boards.ts` |
| `cloud.getWXContext().OPENID` | `auth.uid()` / `getSessionUser().id` |
| `wx.cloud.database()` 页面直查 | 服务端查询，浏览器只拿必要字段 |
| 云存储直传 | Supabase Storage（视频阶段接入） |
| 分享卡片 | 直接分享大屏 URL |
