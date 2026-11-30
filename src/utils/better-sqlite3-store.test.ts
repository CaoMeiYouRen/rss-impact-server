import Database from 'better-sqlite3'
import { BetterSqlite3Store } from './better-sqlite3-store'

function getSession(store: BetterSqlite3Store, sid: string) {
    return new Promise<any>((resolve) => {
        store.get(sid, (err, session) => {
            resolve(err ?? session)
        })
    })
}

describe('BetterSqlite3Store.deleteByUserId', () => {
    it('删除指定用户的全部 session', async () => {
        const db = new Database(':memory:')
        const store = new BetterSqlite3Store({
            client: db,
            expired: { clear: false, intervalMs: 0 },
        })
        store.set('a', { uid: 1, cookie: { maxAge: 1000 } })
        store.set('b', { uid: 2, cookie: { maxAge: 1000 } })
        store.set('c', { uid: 1, cookie: { maxAge: 1000 } })

        await new Promise<void>((resolve, reject) => {
            store.deleteByUserId(1, (err) => err ? reject(err) : resolve())
        })

        expect(await getSession(store, 'a')).toBeNull()
        expect(await getSession(store, 'b')).not.toBeNull()
        expect(await getSession(store, 'c')).toBeNull()
        db.close()
    })
})
