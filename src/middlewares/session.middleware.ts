import path from 'path'
import fs from 'fs-extra'
import session, { CookieOptions, SessionOptions, Store } from 'express-session'
import ms from 'ms'
import Database from 'better-sqlite3'
import { RedisStore } from 'connect-redis'
import { ENABLE_ORIGIN_LIST, REDIS_URL, SESSION_MAX_AGE, SESSION_SECRET, __PROD__ } from '@/app.config'
import { DATABASE_PATH } from '@/db/database.module'
import { configureSqliteConnection } from '@/db/sqlite'
import { winstonLogger } from '@/middlewares/logger.middleware'
import { getRedisClient } from '@/utils/redis'
import { BetterSqlite3Store } from '@/utils/better-sqlite3-store'
let store: Store

if (REDIS_URL) {
    const client = getRedisClient()
    store = new RedisStore({
        client,
        prefix: 'rss-impact:',
    })
} else {
    // 模块导入时就会打开数据库，必须确保目录已存在（CI/首次启动时 data 目录可能尚未创建）
    fs.ensureDirSync(path.dirname(DATABASE_PATH))
    const db = new Database(DATABASE_PATH)
    try {
        configureSqliteConnection(db)
    } catch (error) {
        winstonLogger.error?.(`会话存储 SQLite PRAGMA 设置失败: ${error.message}`)
    }
    store = new BetterSqlite3Store({
        client: db,
        expired: {
            clear: true,
            intervalMs: 15 * 60 * 1000, // 15 minutes
        },
    }) as Store
}
// TODO 考虑增加 session 管理
const cookieOptions: CookieOptions = {
    secure: false,
    maxAge: ms(SESSION_MAX_AGE),
    httpOnly: true,
    sameSite: 'lax',
}

export const sessionOptions: SessionOptions = {
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: cookieOptions,
    store,
}

if (__PROD__) {
    // 如果需要跨域，判断是否为 http，如果是，则设置为 false
    // 参考 https://github.com/CaoMeiYouRen/rss-impact-server/issues/334
    if (ENABLE_ORIGIN_LIST?.length) {
        cookieOptions.secure = !ENABLE_ORIGIN_LIST.some((e) => e.startsWith('http://'))
        if (cookieOptions.secure) { // 仅在 secure 的时候 sameSite 允许设置为 none
            cookieOptions.sameSite = 'none'
        }
    } else {
        cookieOptions.secure = true
    }
}

export const sessionMiddleware = session(sessionOptions)
