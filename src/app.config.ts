import path from 'path'
import dotenv from 'dotenv'
const modes = [
    '.env.local',
    '.env',
]
const result = dotenv.config({
    path: modes,
})
let envObj: Record<string, string> = {}
if (result.parsed) {
    envObj = Object.assign(result.parsed, envObj)
}

const env = process.env

export const NODE_ENV = env.NODE_ENV

export const __PROD__ = NODE_ENV === 'production'

export const __DEV__ = NODE_ENV === 'development'

export const __TEST__ = NODE_ENV === 'test'

export const __BENCHMARKS_TEST__ = env.BENCHMARKS_TEST === 'true'

export const CI = env.CI

if (__DEV__) {
    console.log('envObj', envObj)
}

export const PORT = Number(env.PORT || 3000)

export const BASE_URL = env.BASE_URL || `http://localhost:${PORT}`
// 时区
export const TZ = env.TZ || 'Asia/Shanghai'

export const TIMEOUT = Number(env.TIMEOUT || 10 * 1000)

export const LOG_LEVEL = process.env.LOG_LEVEL || (__DEV__ ? 'silly' : 'http')

// 每页最大查询条数
export const PAGE_LIMIT_MAX = Number(env.PAGE_LIMIT_MAX || 1000)

// mongodb 配置
// export const MONGODB_URL = env.MONGODB_URL
// export const MONGODB_USER = env.MONGODB_USER
// export const MONGODB_PASSWORD = env.MONGODB_PASSWORD

export const SESSION_SECRET = env.SESSION_SECRET

// admin 用户 配置
export const ADMIN_PASSWORD = env.ADMIN_PASSWORD
export const ADMIN_EMAIL = env.ADMIN_EMAIL

export const DATA_PATH = path.resolve(env.DATA_PATH || './data')
export const RESOURCE_DOWNLOAD_PATH = path.resolve(env.RESOURCE_DOWNLOAD_PATH || './data/download')
export const ENABLE_DOWNLOAD_HTTP = env.ENABLE_DOWNLOAD_HTTP === 'true'

// 最大下载并发数
export const DOWNLOAD_LIMIT_MAX = Number(env.DOWNLOAD_LIMIT_MAX || 5)
// 启用注册
export const ENABLE_REGISTER = env.ENABLE_REGISTER === 'true'

// Redis 连接地址
export const REDIS_URL = env.REDIS_URL

export const ARTICLE_SAVE_DAYS = Number(env.ARTICLE_SAVE_DAYS || 90)
export const RESOURCE_SAVE_DAYS = Number(env.RESOURCE_SAVE_DAYS || 30)
export const LOG_SAVE_DAYS = Number(env.LOG_SAVE_DAYS || 30)

export const REVERSE_TRIGGER_LIMIT = Number(env.REVERSE_TRIGGER_LIMIT || 10)

export const HOOK_LIMIT_MAX = Number(env.HOOK_LIMIT_MAX || 10)

export const AI_LIMIT_MAX = Number(env.AI_LIMIT_MAX || 3)

export const BIT_TORRENT_LIMIT_MAX = Number(env.AI_LIMIT_MAX || 5)

export const RSS_LIMIT_MAX = Number(env.RSS_LIMIT_MAX || 5)

export const NOTIFICATION_LIMIT_MAX = Number(env.NOTIFICATION_LIMIT_MAX || 5)

// 路由缓存时间，单位：秒
export const CACHE_EXPIRE = Number(env.CACHE_EXPIRE || 300)

export const DATABASE_TYPE = env.DATABASE_TYPE || 'sqlite'

export const DATABASE_HOST = env.DATABASE_HOST || 'localhost'

export const DATABASE_PORT = Number(env.DATABASE_PORT || 3306)

export const DATABASE_USERNAME = env.DATABASE_USERNAME || 'root'

export const DATABASE_PASSWORD = env.DATABASE_PASSWORD
// 数据库名
export const DATABASE_DATABASE = env.DATABASE_DATABASE || 'rss-impact'

export const DATABASE_CHARSET = env.DATABASE_CHARSET || 'utf8_general_ci'

export const DATABASE_TIMEZONE = env.DATABASE_TIMEZONE || 'local'

export const DATABASE_SCHEMA = env.DATABASE_SCHEMA || 'public'

export const DATABASE_SSL = env.DATABASE_SSL === 'true'

export const DATABASE_INDEX_LENGTH = Number(env.DATABASE_INDEX_LENGTH || 1024)

// SQLite journal 模式。WAL 并发读性能更好，但依赖 -shm 共享内存，
// 部分共享/网络文件系统对 WAL 支持不佳时可改用 delete。
// 注意：该选项不影响 "disk I/O error"（Alpine 3.24 的 musl 1.2.6 与宿主 seccomp 冲突），
// 详见 docs/sqlite-disk-io-troubleshooting.md。
export const DATABASE_JOURNAL_MODES = ['delete', 'wal'] as const
export type DatabaseJournalMode = typeof DATABASE_JOURNAL_MODES[number]
export const DATABASE_JOURNAL_MODE = (() => {
    const mode = (env.DATABASE_JOURNAL_MODE || 'delete').toLowerCase()
    if (!DATABASE_JOURNAL_MODES.includes(mode as DatabaseJournalMode)) {
        throw new Error(`DATABASE_JOURNAL_MODE 仅支持 ${DATABASE_JOURNAL_MODES.join(' / ')}，当前为 ${mode}`)
    }
    return mode as DatabaseJournalMode
})()
// 控制 TypeORM 是否自动同步表结构。未配置时由各数据库类型使用安全默认值。
export const DATABASE_SYNCHRONIZE = env.DATABASE_SYNCHRONIZE === undefined
    ? undefined
    : env.DATABASE_SYNCHRONIZE === 'true'

export const SESSION_MAX_AGE = env.SESSION_MAX_AGE

export const ENABLE_ORIGIN_LIST = env.ENABLE_ORIGIN_LIST?.split(',')?.map((e) => e?.trim())?.filter(Boolean)

export const ARTICLE_LIMIT_MAX = Number(env.ARTICLE_LIMIT_MAX || 1000)

export const DEFAULT_FEED_CRON = env.DEFAULT_FEED_CRON || 'EVERY_10_MINUTES'

export const SENTRY_DSN = env.SENTRY_DSN || ''

// auth0 配置
export const AUTH0_BASE_URL = env.AUTH0_BASE_URL || ''
export const AUTH0_CLIENT_ID = env.AUTH0_CLIENT_ID || ''
export const AUTH0_SECRET = env.AUTH0_SECRET || ''
export const AUTH0_ISSUER_BASE_URL = env.AUTH0_ISSUER_BASE_URL || ''
export const ENABLE_AUTH0 = Boolean(AUTH0_BASE_URL && AUTH0_CLIENT_ID && AUTH0_SECRET && AUTH0_ISSUER_BASE_URL)

// OIDC 配置 - 兼容标准 OIDC 服务端
export const OIDC_RESPONSE_TYPE = env.OIDC_RESPONSE_TYPE || 'id_token' // 默认使用 Auth0 的 id_token 模式
export const OIDC_RESPONSE_MODE = env.OIDC_RESPONSE_MODE || 'form_post' // 默认使用 Auth0 的 form_post 模式
export const OIDC_SCOPE = env.OIDC_SCOPE || 'openid profile email'
export const OIDC_AUTO_DETECT = env.OIDC_AUTO_DETECT === 'true' // 是否自动检测 OIDC 服务端类型
export const OIDC_REDIRECT_URL = env.OIDC_REDIRECT_URL || `${BASE_URL}/api/auth/callback`

// 禁用账号密码登录，仅在配置 Auth0 后生效
export const DISABLE_PASSWORD_LOGIN = env.DISABLE_PASSWORD_LOGIN === 'true' && ENABLE_AUTH0
// 禁用账号密码注册，仅在配置 Auth0 后生效
export const DISABLE_PASSWORD_REGISTER = env.DISABLE_PASSWORD_REGISTER === 'true' && ENABLE_AUTH0

// 启用 demo 账号
export const ENABLE_DEMO_ACCOUNT = env.ENABLE_DEMO_ACCOUNT === 'true'

// 允许的邮箱域名
export const ALLOWED_EMAIL_DOMAINS = env.ALLOWED_EMAIL_DOMAINS?.split(',')?.map((e) => e?.trim())?.filter(Boolean)

// 启用邮箱校验
export const ENABLE_EMAIL_VALIDATION = env.ENABLE_EMAIL_VALIDATION === 'true' || Boolean(ALLOWED_EMAIL_DOMAINS?.length)

// 最大错误次数
export const MAX_ERROR_COUNT = Number(env.MAX_ERROR_COUNT || 10)

// 禁用不包含任何 Hook 和 自定义查询的订阅
export const DISABLE_EMPTY_FEEDS = env.DISABLE_EMPTY_FEEDS === 'true'

// 出站 URL 安全校验（SSRF 防护）
export const SSRF_GUARD_ENABLED = env.SSRF_GUARD_ENABLED !== 'false'
// 默认拒绝私网/回环/CGNAT/ULA 地址，仅显式开启后放行
export const SSRF_ALLOW_PRIVATE_NETWORK = env.SSRF_ALLOW_PRIVATE_NETWORK === 'true'
// 额外放行的 CIDR，优先级最高
export const SSRF_ALLOWED_CIDRS = env.SSRF_ALLOWED_CIDRS?.split(',')?.map((e) => e?.trim())?.filter(Boolean) ?? []
// 额外封禁的 CIDR
export const SSRF_BLOCKED_CIDRS = env.SSRF_BLOCKED_CIDRS?.split(',')?.map((e) => e?.trim())?.filter(Boolean) ?? []

function parsePositiveIntegerEnv(value: string | undefined, fallback: number, min = 1): number {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed >= min ? Math.floor(parsed) : fallback
}

// 全文提取（PostlightParser / cheerio）资源限制与超时：
// 防止不可信 HTML 触发 domutils 高 CPU（GHSA-42h4-gpjh-8xhf）或阻塞主线程。
export const FULL_TEXT_CONCURRENCY = parsePositiveIntegerEnv(env.FULL_TEXT_CONCURRENCY, 2)
export const FULL_TEXT_MAX_HTML_BYTES = parsePositiveIntegerEnv(env.FULL_TEXT_MAX_HTML_BYTES, 2 * 1024 * 1024)
export const FULL_TEXT_MAX_HTML_DEPTH = parsePositiveIntegerEnv(env.FULL_TEXT_MAX_HTML_DEPTH, 128)
export const FULL_TEXT_MAX_HTML_TAGS = parsePositiveIntegerEnv(env.FULL_TEXT_MAX_HTML_TAGS, 10_000)
export const FULL_TEXT_FETCH_TIMEOUT_MS = parsePositiveIntegerEnv(env.FULL_TEXT_FETCH_TIMEOUT_MS, 2 * 60 * 1000)
export const FULL_TEXT_PARSE_TIMEOUT_MS = parsePositiveIntegerEnv(env.FULL_TEXT_PARSE_TIMEOUT_MS, 15 * 1000)
