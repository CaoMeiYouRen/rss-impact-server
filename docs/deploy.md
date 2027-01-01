# 🚀 部署

部署 RSS Impact 需要基本的计算机编程常识，如果您在部署过程中遇到无法解决的问题请到 [issues](https://github.com/CaoMeiYouRen/rss-impact-server/issues) 寻找类似的问题或 [向我们提问](https://github.com/CaoMeiYouRen/rss-impact-server/issues/new/choose)，我们会尽快给您答复

部署涉及到以下基本编程常识：

1.  命令行操作
2.  [Git](https://git-scm.com/)
3.  [Node.js](https://nodejs.org/)
4.  [npm](https://www.npmjs.com/get-npm) 或 [yarn](https://yarnpkg.com/zh-Hans/docs/install) 或 [pnpm](https://www.pnpm.cn/)

部署到可外网访问则可能涉及到：

1.  [Nginx](https://www.nginx.com/resources/wiki/start/topics/tutorials/install/)
2.  [Docker](https://www.docker.com/get-started) 或 [docker-compose](https://docs.docker.com/compose/install/)
3.  [Redis](https://redis.io/download)

## Docker 镜像

支持两种注册表：

-   Docker Hub: [`caomeiyouren/rss-impact-server`](https://hub.docker.com/r/caomeiyouren/rss-impact-server)
-   GitHub: [`ghcr.io/caomeiyouren/rss-impact-server`](https://github.com/CaoMeiYouRen/rss-impact-server/pkgs/container/rss-impact-server)

支持以下架构：

-   `linux/amd64`
-   ~~`linux/arm/v7`~~
-   ~~`linux/arm64`~~

> linux/arm/v7 和 linux/arm64 尚未进行测试

有以下几种 tags：

| Tag            | 描述     | 举例          |
| :------------- | :------- | :------------ |
| `latest`       | 最新     | `latest`      |
| `{YYYY-MM-DD}` | 特定日期 | `2024-06-07`  |
| `{sha-hash}`   | 特定提交 | `sha-0891338` |
| `{version}`    | 特定版本 | `1.2.3`       |

## Docker Compose 部署（推荐）

下载 [docker-compose.yml](https://github.com/CaoMeiYouRen/rss-impact-server/blob/master/docker-compose.yml)

```sh
wget https://raw.githubusercontent.com/CaoMeiYouRen/rss-impact-server/master/docker-compose.yml
```

检查有无需要修改的配置

```sh
vim docker-compose.yml  # 也可以是你喜欢的编辑器
```

> 在公网部署时请务必修改 ADMIN_PASSWORD、SESSION_SECRET 环境变量
>
> 如果要使用自定义查询功能，请修改 BASE_URL 环境变量

启动

```sh
docker-compose up -d
```

在浏览器中打开 `http://{Server IP}:3000` 即可查看结果

关闭

```sh
docker-compose down
```

## Docker 部署

运行下面的命令下载 RSS Impact 镜像

```sh
docker pull caomeiyouren/rss-impact-server
```

然后运行 RSS Impact 即可

```sh
docker run -d --name rss-impact-server -p 3000:3000 caomeiyouren/rss-impact-server
```

在浏览器中打开 `http://{Server IP}:3000` 即可查看结果

您可以使用下面的命令来关闭 RSS Impact

```sh
docker stop rss-impact-server
```

## 手动部署

部署 `RSS Impact` 最直接的方式，您可以按照以下步骤将 `RSS Impact` 部署在您的电脑、服务器或者其他任何地方

```sh
# 构建后端部分
git clone https://github.com/CaoMeiYouRen/rss-impact-server.git  --depth=1
cd rss-impact-server
pnpm i --frozen-lockfile
pnpm build
# 构建前端部分
cd ../
git clone https://github.com/CaoMeiYouRen/rss-impact-web.git --depth=1
cd rss-impact-web
pnpm i --frozen-lockfile
pnpm build
# 复制前端部分到后端
cd ../
cp -rp "rss-impact-web/dist" "rss-impact-server/public"
# 启动项目
cd rss-impact-server
pnpm start
```

在浏览器中打开 `http://{Server IP}:3000` 即可查看结果

# ⚙ 配置

更多参数请参考 `.env` 文件中的说明

```ini
PORT=3000
BASE_URL='http://localhost:3000'
# 启用跨域。如果前端和后端部署在不同域名下，需要跨域时，配置该项。
# ENABLE_ORIGIN_LIST=https://example1.com,https://example2.com
# 通过 docker 部署时，也会产生跨域问题，需要配置该项。
# ENABLE_ORIGIN_LIST='http://localhost:3000,http://127.0.0.1:3000'
# 如果你有前置的反向代理服务，例如 Nginx 等，则无需配置该项。
ENABLE_ORIGIN_LIST=''
# 超时时间(ms)
TIMEOUT=30000
# 数据库类型。参考 typeorm 支持的数据库类型
DATABASE_TYPE='sqlite'
# 是否启用 TypeORM 自动同步表结构。建议生产环境设置为 false，开发环境可设为 true。
# 留空时：sqlite 在开发/测试或首次建库时自动同步，mysql/postgres 保持现有策略。
# DATABASE_SYNCHRONIZE=false
# 如果是 sqlite，则无需其他数据库相关配置
# 如果是 mysql/postgres，则需要配置 MySQL/Postgres 相关配置
# MySQL/Postgres 相关配置如下
# 数据库 host
DATABASE_HOST='localhost'
# 数据库端口。mysql 默认的端口是3306，postgres 默认端口是 5432。
DATABASE_PORT=3306
# 数据库用户名
DATABASE_USERNAME='root'
# 数据库密码
DATABASE_PASSWORD=''
# 数据库名
DATABASE_DATABASE='rss-impact'
# 连接的字符集 utf8_unicode_ci/utf8_general_ci
DATABASE_CHARSET='utf8_general_ci'
# MySQL 服务器上配置的时区 （默认：local）
DATABASE_TIMEZONE='local'
# Postgre Schema 名称，默认是 "public".
DATABASE_SCHEMA='public'

# 每页最大查询条数
PAGE_LIMIT_MAX=1000

# session 超时时间
SESSION_MAX_AGE='30d'

# 时区，默认东八区
TZ='Asia/Shanghai'

# Session Secret，自行部署时必须修改
SESSION_SECRET='RSS_IMPACT'

# admin 用户密码，自行部署时必须修改
ADMIN_PASSWORD='123456'
ADMIN_EMAIL='admin@example.com'

# 数据的保存路径
DATA_PATH='./data'
# 图片等资源的保存路径
RESOURCE_DOWNLOAD_PATH='./data/download'
# 对 download 路径启用 http 静态代理，download 文件夹下的资源也可以通过 http 协议访问
ENABLE_DOWNLOAD_HTTP=true

# 最大全局 Hook 并发数
HOOK_LIMIT_MAX=10

# 同时进行检测更新的最大 RSS 数量
RSS_LIMIT_MAX=5

# 最大下载并发数
DOWNLOAD_LIMIT_MAX=5

# 最大 AI 请求并发数
AI_LIMIT_MAX=3

# 最大 BitTorrent 并发数
BIT_TORRENT_LIMIT_MAX=5

# 最大 推送 并发数
NOTIFICATION_LIMIT_MAX=5

# 启用注册
ENABLE_REGISTER=false

# Redis 连接地址
# 如果设置了 该项，则 limiter 和 session 都会用 redis
# REDIS_URL=redis://localhost:6379/

# 文章 最大保存天数
ARTICLE_SAVE_DAYS=90
# 资源 最大保存天数
RESOURCE_SAVE_DAYS=30
# Webhook和通知日志 最大保存天数
LOG_SAVE_DAYS=30

# 反转触发频率限制。单个 feed 每小时最多可反转触发的次数
REVERSE_TRIGGER_LIMIT=4

# RSS 路由缓存时间，单位：秒
CACHE_EXPIRE=300
# RSS 内存缓存时间，单位：秒
CACHE_CONTENT_EXPIRE=3600

# Sentry dsn 路径，用于错误上报
SENTRY_DSN=''

# 出站请求 SSRF 防护（默认开启）。关闭后所有出站 URL 不再校验，请确认风险后再关闭。
SSRF_GUARD_ENABLED=true
# 允许 Hook/订阅访问私网、回环、CGNAT、ULA 地址。默认 false。
# 云元数据地址（169.254.169.254、fd00:ec2::254 等）仍会被拒绝。
SSRF_ALLOW_PRIVATE_NETWORK=false
# push-all-in-one 库级纵深防御：false 时拒绝私网/回环/单标签主机名（默认收紧）。
# 该库开关为全有/全无；确需向私网通知目标（如本地 OneBot/PushDeer/SMTP）推送时，需显式设为 true，
# 再由上方 SSRF_ALLOW_PRIVATE_NETWORK / SSRF_ALLOWED_CIDRS 约束具体范围。
PUSH_SSRF_ALLOW_PRIVATE_NETWORK=false
# 额外放行的 CIDR，逗号分隔，优先级最高。例如：192.168.1.0/24,10.0.0.0/8
SSRF_ALLOWED_CIDRS=''
# 额外封禁的 CIDR，逗号分隔
SSRF_BLOCKED_CIDRS=''
```

## 出站请求安全（SSRF 防护）

所有由用户配置的出站请求（RSS 订阅、Webhook、推送通知、AI 接口、下载等）都会经过 SSRF 校验：

-   仅允许 `http` / `https` 协议，禁止 URL 中内嵌用户名和密码。
-   默认拒绝回环、私网、CGNAT、ULA、链路本地地址以及云厂商元数据地址（`169.254.169.254`、`fd00:ec2::254` 等）。
-   域名会在**建立连接时**解析并校验，且校验结果与真正连接的地址一致，可防止 DNS rebinding 和 302 跳转绕过。
-   代理配置（`ProxyConfig.url`）同样会校验：默认拒绝回环、私网与云元数据代理；本地 Clash 等代理需用 `SSRF_ALLOWED_CIDRS='127.0.0.1/32'` 或 `SSRF_ALLOW_PRIVATE_NETWORK=true` 放行。
-   邮件推送的 SMTP 主机（`config.EMAIL_HOST`）不是 URL，会单独做 DNS 解析与地址校验；自建 SMTP 需同样用 `SSRF_ALLOWED_CIDRS` 或 `SSRF_ALLOW_PRIVATE_NETWORK=true` 放行。
-   通知配置中的字符串按 WHATWG URL 解析结果统一校验（覆盖前导空白/控制字符与 `http:host` 写法），并在 `push-all-in-one` 侧默认启用库级私网拦截（`PUSH_SSRF_ALLOW_PRIVATE_NETWORK=false`）作为纵深防御；该库级开关为全有/全无（设为 `true` 时库侧允许全部私网，仍拒绝元数据地址），确需访问私网通知目标时再显式设为 `true`，并由应用侧 `SSRF_ALLOW_PRIVATE_NETWORK` / `SSRF_ALLOWED_CIDRS` 约束具体范围。

如果需要调用局域网内的服务（例如 Home Assistant、自建 Bark、NAS），推荐使用 CIDR 白名单精确放行：

```bash
SSRF_ALLOWED_CIDRS='192.168.1.0/24'
```

也可以开启 `SSRF_ALLOW_PRIVATE_NETWORK=true` 放行全部私网地址，但云元数据地址仍会被拒绝。`SSRF_GUARD_ENABLED=false` 会完全关闭防护，仅建议在确认风险后临时使用。

> 升级提示：旧版本允许访问任意地址。升级后，指向私网地址的 Webhook、通知、订阅、自建 SMTP 主机以及本地代理会失败，请按需配置上述变量。

### 残余风险

-   通知推送（`push-all-in-one`）与 BitTorrent 客户端会自行建立连接，本服务只能在发起前做 URL 与 DNS 预检，无法像 `ajax` 那样在连接阶段钉住 IP，仍存在极小的 DNS rebinding 窗口。
-   配置了 HTTP/SOCKS 代理时，代理地址会在请求前做 DNS 预检，但代理解析目标地址与预检之间仍存在极小的 DNS rebinding 窗口。
-   建议在容器或主机层限制不必要的出站访问，尤其是云元数据网段。

## 缓存配置

`REDIS_URL=redis://localhost:6379/`

如果设置了 该项，则 limiter 和 session 都会用 redis。

## 第三方登录配置

参考 [OIDC 兼容配置指南](./oidc-compatibility.md)。

启用 OIDC 前请确认：

-   IdP 会返回 `email_verified`，并且建议开启 “Require Email Verification”。
-   不需要公开注册时，关闭 IdP 的 Sign Ups。
-   `ADMIN_EMAIL` 使用真实可控邮箱，不要保留示例值。
-   启用 OIDC 时建议设置 `DISABLE_PASSWORD_REGISTER=true`（仅使用 OIDC 登录时可同时设置 `DISABLE_PASSWORD_LOGIN=true`），阻断攻击者预注册本地邮箱账号的路径。
-   `ENABLE_REGISTER=false` 不能阻止已有账号被 OIDC 绑定，安全修复必须升级到包含该修复的版本；本版本拒绝关联未验证邮箱的本地账号，并会重置已关联账号的密码、吊销旧会话与轮换访问令牌。历史已绑定 OIDC 但未禁用密码登录的账号会在首次 OIDC 登录时执行加固，可能因此无法继续使用密码登录。

# 🗄️ 数据库配置

注意：`SQLite` 数据库是优先支持的数据库（因为开发环境使用的是`SQLite`）。

`MySQL` 和 `PostgreSQL` 数据库**不会**优先支持，可能存在兼容性问题。如果遇到此类问题，请提 [issue](https://github.com/CaoMeiYouRen/rss-impact-server/issues)。

> 如果你需要寻找一个免费的 MySQL/PostgreSQL 数据库，请参考 [ripienaar/free-for-dev](https://github.com/ripienaar/free-for-dev) 中列出的云服务商，其中包含了一些免费 MySQL/PostgreSQL 数据库服务。

## 使用 SQLite 数据库

无需特别配置

数据库文件默认保存在 `data/database.sqlite` 路径下。

如果你修改了 `DATA_PATH`，则数据库文件在 `DATA_PATH + "/database.sqlite"` 路径下。

> 数据目录必须位于本地磁盘（或 Docker 命名卷）。不要放在 NFS/SMB、Docker Desktop 的 virtiofs/osxfs 等跨主机共享目录上，否则 SQLite 可能报 `disk I/O error`。
>
> 如果日志表现为“查询正常、写入失败”的 `disk I/O error`，则是 Alpine 3.24 / musl 1.2.6 的 `pwritev2` 被宿主 seccomp 拦截，处理方式见 [SQLite disk I/O error 排查](./sqlite-disk-io-troubleshooting.md)。

## 使用 MySQL 数据库

> 如果你需要一个免费的 MySQL 数据库，可以考虑使用 [TiDB](https://tidbcloud.com/) 或 [Aiven for MySQL](https://aiven.io/pricing?product=mysql)。
>
> TiDB 提供一个 5 GB 的兼容 MySQL 的分布式数据库。详见 [Pricing Details](https://www.pingcap.com/tidb-serverless-pricing-details/)。备注：TiDB 不是完全兼容 MySQL 的，请先确保可以正常连接。
>
> Aiven 提供一个 5 GB 的免费 MySQL 数据库。详见 [Free plans](https://aiven.io/docs/platform/concepts/free-plan)。备注：在使用 aiven 之前，请先确保可以服务器可以访问 aivencloud.com，以免无法连接。

在环境变量中进行如下配置

```ini
# 指定数据库类型为 MySQL
DATABASE_TYPE='mysql'
# 数据库 host
DATABASE_HOST='localhost'
# 数据库端口。mysql 默认的端口是3306
DATABASE_PORT=3306
# 数据库用户名
DATABASE_USERNAME='root'
# 数据库密码
DATABASE_PASSWORD=''
# 数据库名
DATABASE_DATABASE='rss-impact'
# 连接的字符集 默认为 utf8_general_ci
DATABASE_CHARSET='utf8_general_ci'
# MySQL 设置索引最大长度。
# MySQL 索引最大不超过 3072 字节，在 utf8 编码下不超过 1024 字符，utf8mb4 编码不超过 768 字符
DATABASE_INDEX_LENGTH=1024
# MySQL 服务器上配置的时区 （默认：local）
DATABASE_TIMEZONE='local'
# 带有 ssl 参数的对象
DATABASE_SSL=false
```

注意：首次连接时会创建数据表。在 `data/database.lock.json` 文件存在时不会同步数据表结构。

如果希望更新数据表结构，请删除 `data/database.lock.json` 文件。

**特别提醒：更新数据表结构可能会导致数据丢失，请提前做好备份！**

## 使用 PostgreSQL 数据库

> 如果你需要一个免费的 PostgreSQL 数据库，推荐使用 [Supabase](https://supabase.com/) 或 [Vercel](https://vercel.com/)。
>
> Supabase 提供一个 500 MB 的免费 PostgreSQL 数据库，并且对数据库运行时间没有限制，非常适合个人用户使用。详见 [pricing](https://supabase.com/pricing)
>
> Vercel 提供一个 256 MB 的免费 PostgreSQL 数据库，但对数据库运行时间有限制。详见 [Vercel Postgres Pricing](https://vercel.com/docs/storage/vercel-postgres/usage-and-pricing#vercel-postgres-pricing)

在环境变量中进行如下配置

```ini
# 指定数据库类型为 Postgres
DATABASE_TYPE='postgres'
# 数据库 host
DATABASE_HOST='localhost'
# 数据库端口。postgres 默认端口是 5432。
DATABASE_PORT=5432
# 数据库用户名
DATABASE_USERNAME=postgres
# 数据库密码
DATABASE_PASSWORD=postgres
# 数据库名
DATABASE_DATABASE=rss-impact
# Postgre Schema 名称，默认是 "public".
DATABASE_SCHEMA='public'
# 带有 ssl 参数的对象
DATABASE_SSL=false
```

注意：首次连接时会创建数据表。在 `data/database.lock.json` 文件存在时不会同步数据表结构。

如果希望更新数据表结构，请删除 `data/database.lock.json` 文件。

**特别提醒：更新数据表结构可能会导致数据丢失，请提前做好备份！**
