import path from 'path'
import fs from 'fs-extra'
import Database from 'better-sqlite3'
import { DATA_PATH, DATABASE_TYPE, __TEST__ } from '../src/app.config'

interface RelationCheck {
    name: string
    sql: string
}

const checks: RelationCheck[] = [
    {
        name: 'feed_hooks',
        sql: `SELECT fh.feedId, fh.hookId, f.userId AS feedUserId, h.userId AS hookUserId
              FROM feed_hooks_hook fh
              JOIN feed f ON f.id = fh.feedId
              JOIN hook h ON h.id = fh.hookId
              WHERE f.userId IS NULL OR h.userId IS NULL OR f.userId != h.userId`,
    },
    {
        name: 'custom_query_categories',
        sql: `SELECT cqc.customQueryId, cqc.categoryId, q.userId AS queryUserId, c.userId AS categoryUserId
              FROM custom_query_categories_category cqc
              JOIN custom_query q ON q.id = cqc.customQueryId
              JOIN category c ON c.id = cqc.categoryId
              WHERE q.userId IS NULL OR c.userId IS NULL OR q.userId != c.userId`,
    },
    {
        name: 'custom_query_feeds',
        sql: `SELECT cqf.customQueryId, cqf.feedId, q.userId AS queryUserId, f.userId AS feedUserId
              FROM custom_query_feeds_feed cqf
              JOIN custom_query q ON q.id = cqf.customQueryId
              JOIN feed f ON f.id = cqf.feedId
              WHERE q.userId IS NULL OR f.userId IS NULL OR q.userId != f.userId`,
    },
    {
        name: 'feed_categories',
        sql: `SELECT f.id AS feedId, f.categoryId, f.userId AS feedUserId, c.userId AS categoryUserId
              FROM feed f
              JOIN category c ON c.id = f.categoryId
              WHERE f.userId IS NULL OR c.userId IS NULL OR f.userId != c.userId`,
    },
    {
        name: 'feed_proxy_configs',
        sql: `SELECT f.id AS feedId, f.proxyConfigId, f.userId AS feedUserId, p.userId AS proxyUserId
              FROM feed f
              JOIN proxy_config p ON p.id = f.proxyConfigId
              WHERE f.userId IS NULL OR p.userId IS NULL OR f.userId != p.userId`,
    },
    {
        name: 'hook_proxy_configs',
        sql: `SELECT h.id AS hookId, h.proxyConfigId, h.userId AS hookUserId, p.userId AS proxyUserId
              FROM hook h
              JOIN proxy_config p ON p.id = h.proxyConfigId
              WHERE h.userId IS NULL OR p.userId IS NULL OR h.userId != p.userId`,
    },
    {
        name: 'webhook_log_articles',
        sql: `SELECT wla.webhookLogId, wla.articleId, wl.userId AS logUserId, a.userId AS articleUserId
              FROM webhook_log_articles_article wla
              JOIN webhook_log wl ON wl.id = wla.webhookLogId
              JOIN article a ON a.id = wla.articleId
              WHERE wl.userId IS NULL OR a.userId IS NULL OR wl.userId != a.userId`,
    },
    {
        name: 'article_feeds',
        sql: `SELECT a.id AS articleId, a.feedId, a.userId AS articleUserId, f.userId AS feedUserId
              FROM article a
              JOIN feed f ON f.id = a.feedId
              WHERE a.userId IS NULL OR f.userId IS NULL OR a.userId != f.userId`,
    },
]

function main() {
    if (DATABASE_TYPE !== 'sqlite') {
        console.error(`当前脚本仅支持 sqlite，当前 DATABASE_TYPE=${DATABASE_TYPE}`)
        process.exitCode = 1
        return
    }
    const databasePath = path.join(DATA_PATH, __TEST__ ? 'database.test.sqlite' : 'database.sqlite')
    if (!fs.existsSync(databasePath)) {
        console.error(`数据库文件不存在：${databasePath}`)
        process.exitCode = 1
        return
    }
    const db = new Database(databasePath, { readonly: true })
    const report: Record<string, unknown> = {}
    let total = 0
    let hasError = false
    for (const check of checks) {
        try {
            const rows = db.prepare(check.sql).all()
            report[check.name] = rows
            total += rows.length
        } catch (error) {
            report[check.name] = { error: (error as Error).message }
            hasError = true
        }
    }
    db.close()
    console.info(JSON.stringify({ databasePath, total, report }, null, 4))
    if (total > 0) {
        console.error(`发现 ${total} 条跨用户关联记录，请人工复核后再决定是否清理。`)
    }
    if (hasError) {
        console.error('部分检查执行失败，请查看报告中的 error 字段。')
    }
    if (total > 0 || hasError) {
        process.exitCode = 1
    }
}

main()
