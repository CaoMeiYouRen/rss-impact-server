import path from 'path'
import fs from 'fs-extra'
import moduleAlias = require('module-alias')
moduleAlias.addAlias('@', path.join(__dirname, '../src'))
import { Test, TestingModule } from '@nestjs/testing'
import { INestApplication, ValidationPipe } from '@nestjs/common'
import request from 'supertest'
import { Express } from 'express'
import jestOpenAPI from 'jest-openapi'
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm'
import { DataSource, Repository } from 'typeorm'
import { AppModule } from '../src/app.module'
import { TasksService } from '../src/services/tasks/tasks.service'
import { sessionMiddleware } from '../src/middlewares/session.middleware'
import { entities } from '../src/db/database.module'
import { User } from '../src/db/models/user.entity'
import { Feed } from '../src/db/models/feed.entity'
import { Hook } from '../src/db/models/hook.entity'
import { Category } from '../src/db/models/category.entity'
import { CustomQuery } from '../src/db/models/custom-query.entity'
import { VALIDATION_PIPE_OPTIONS } from '../src/constant/validation-pipe'

const openApiSpecObject = fs.readJSONSync(path.join(__dirname, './openapi.json'))

jestOpenAPI(openApiSpecObject)

describe('AppController (e2e)', () => {
    let app: INestApplication<Express>
    let cookie: string
    let userRepository: Repository<User>
    let feedRepository: Repository<Feed>
    let hookRepository: Repository<Hook>
    let categoryRepository: Repository<Category>
    let customQueryRepository: Repository<CustomQuery>
    const tasksService = {
        onApplicationBootstrap: () => { },
        disableFeedTask: jest.fn(),
        enableFeedTask: jest.fn(),
        getRssContent: jest.fn(),
    }

    beforeAll(async () => {
        // 确保测试数据库文件存在
        const testDbPath = path.join(__dirname, '../data/database.test.sqlite')
        try {
            if (!await fs.pathExists(path.dirname(testDbPath))) {
                await fs.mkdir(path.dirname(testDbPath), { recursive: true })
            }
        } catch (error) {
            console.error(error)
        }

        // 如果数据库文件不存在，我们需要初始化它
        if (!await fs.pathExists(testDbPath)) {
            // 创建一个临时的 TypeORM 连接来初始化数据库
            const tempModule = await Test.createTestingModule({
                imports: [
                    TypeOrmModule.forRoot({
                        type: 'better-sqlite3',
                        database: testDbPath,
                        entities,
                        synchronize: true,
                        autoLoadEntities: true,
                    }),
                ],
            }).compile()

            const tempApp = tempModule.createNestApplication()
            await tempApp.init()

            // 确保完全关闭所有连接
            await tempApp.close()
        }

        // 检查数据库文件是否存在
        if (await fs.pathExists(testDbPath)) {
            console.log('数据库文件已存在，路径为：', testDbPath)
        } else {
            console.error('数据库文件不存在！')
            process.exit(1)
        }

        // 现在创建实际的测试应用
        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [AppModule],
        }).overrideProvider(TasksService)
            .useValue(tasksService)
            .compile()

        app = moduleFixture.createNestApplication()
        app.enableCors({})
        app.setGlobalPrefix('/api')
        app.useGlobalPipes(new ValidationPipe(VALIDATION_PIPE_OPTIONS))
        app.use(sessionMiddleware)
        await app.init()
        userRepository = app.get<Repository<User>>(getRepositoryToken(User))
        feedRepository = app.get<Repository<Feed>>(getRepositoryToken(Feed))
        hookRepository = app.get<Repository<Hook>>(getRepositoryToken(Hook))
        categoryRepository = app.get<Repository<Category>>(getRepositoryToken(Category))
        customQueryRepository = app.get<Repository<CustomQuery>>(getRepositoryToken(CustomQuery))
    }, 60000)

    afterAll(async () => {
        if (app) {
            await app.close()
        }
    }, 30000)

    it('GET /api', async () => {
        const response = await request(app.getHttpServer())
            .get('/api')
        expect(response).toSatisfyApiSpec()
        expect(response.status).toBe(200)
    }, 10000)

    it.skip('POST /api/auth/login - should set session cookie', async () => {
        const response = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'admin', password: '123456' })
            .set('Accept', 'application/json')
            .expect(201)

        const sessionCookie = response.headers['set-cookie']
        expect(sessionCookie).toBeDefined()
        expect(Array.isArray(sessionCookie)).toBe(true)
        cookie = sessionCookie[0].split(';')[0]
        expect(cookie).toMatch(/^connect\.sid=/)
        expect(response).toSatisfyApiSpec()
    }, 30000)

    it.skip('GET /api/user/me - should maintain session', async () => {
        expect(cookie).toBeDefined()
        const response = await request(app.getHttpServer())
            .get('/api/user/me')
            .set('Cookie', cookie)
            .expect(200)

        expect(response.body).toHaveProperty('username', 'admin')
        expect(response.body).toHaveProperty('email', 'admin@example.com')
        expect(response.body).toHaveProperty('roles')
        expect(Array.isArray(response.body.roles)).toBe(true)
        expect(response.body.roles).toContain('admin')
    }, 10000)

    it.skip('GET /api/user/me - should reject without session', async () => {
        await request(app.getHttpServer())
            .get('/api/user/me')
            .expect(401)
    }, 10000)

    function findUserWithToken(id: number) {
        return userRepository.createQueryBuilder('user')
            .where({ id })
            .addSelect('user.accessToken')
            .getOne()
    }

    describe('POST /api/user/me - cross-user isolation', () => {
        const suffix = Date.now()
        let userA: User
        let userB: User
        let sessionCookie: string

        beforeAll(async () => {
            userA = await userRepository.save(userRepository.create({
                username: `e2e-user-a-${suffix}`,
                email: `e2e-user-a-${suffix}@example.com`,
                password: 'password-a',
                roles: ['user'],
            }))
            userB = await userRepository.save(userRepository.create({
                username: `e2e-user-b-${suffix}`,
                email: `e2e-user-b-${suffix}@example.com`,
                password: 'password-b',
                roles: ['user'],
            }))
            const login = await request(app.getHttpServer())
                .post('/api/auth/login')
                .send({ username: userA.username, password: 'password-a' })
                .expect(201)
            expect(login.headers['set-cookie']).toBeDefined()
            sessionCookie = login.headers['set-cookie'][0].split(';')[0]
        }, 30000)

        afterAll(async () => {
            if (userA?.id) {
                await userRepository.delete(userA.id)
            }
            if (userB?.id) {
                await userRepository.delete(userB.id)
            }
        })

        it('不能通过 body.id 修改其他用户，也不能泄露对方 accessToken', async () => {
            const userBBefore = await findUserWithToken(userB.id)
            const response = await request(app.getHttpServer())
                .post('/api/user/me')
                .set('Cookie', sessionCookie)
                .send({ id: userB.id, username: `pwned-${suffix}` })
                .expect(201)

            expect(response.body.id).toBe(userA.id)
            expect(response.body.accessToken).not.toBe(userBBefore.accessToken)

            const userAAfter = await findUserWithToken(userA.id)
            const userBAfter = await findUserWithToken(userB.id)
            expect(response.body.accessToken).toBe(userAAfter.accessToken)
            expect(userAAfter.username).toBe(`pwned-${suffix}`)
            expect(userBAfter.username).toBe(userB.username)
            expect(userBAfter.accessToken).toBe(userBBefore.accessToken)
        }, 30000)

        it('GET /api/user/me 仍返回本人 accessToken', async () => {
            const response = await request(app.getHttpServer())
                .get('/api/user/me')
                .set('Cookie', sessionCookie)
                .expect(200)
            expect(response.body.accessToken).toBe(userA.accessToken)
        }, 10000)

        it('未登录时返回 401', async () => {
            await request(app.getHttpServer())
                .post('/api/user/me')
                .send({ id: userB.id })
                .expect(401)
        }, 10000)
    })

    describe('资源关联权限（跨用户）', () => {
        const suffix = Date.now()
        let userA: User
        let userB: User
        let cookieA: string
        let feedA: Feed
        let categoryA: Category
        let categoryB: Category
        let hookB: Hook
        let queryA: CustomQuery

        beforeAll(async () => {
            userA = await userRepository.save(userRepository.create({
                username: `e2e-rel-a-${suffix}`,
                email: `e2e-rel-a-${suffix}@example.com`,
                password: 'password-a',
                roles: ['user'],
            }))
            userB = await userRepository.save(userRepository.create({
                username: `e2e-rel-b-${suffix}`,
                email: `e2e-rel-b-${suffix}@example.com`,
                password: 'password-b',
                roles: ['user'],
            }))
            categoryA = await categoryRepository.save(categoryRepository.create({
                name: `category-a-${suffix}`,
                userId: userA.id,
            }))
            categoryB = await categoryRepository.save(categoryRepository.create({
                name: `category-b-${suffix}`,
                userId: userB.id,
            }))
            feedA = await feedRepository.save(feedRepository.create({
                url: `https://example.com/a-${suffix}.xml`,
                title: `feed-a-${suffix}`,
                cron: 'EVERY_10_MINUTES',
                isEnabled: false,
                categoryId: categoryA.id,
                userId: userA.id,
            }))
            hookB = await hookRepository.save(hookRepository.create({
                name: `hook-b-${suffix}`,
                type: 'webhook',
                config: { url: 'https://example.com/hook', method: 'GET' },
                filter: {},
                filterout: {},
                isReversed: false,
                userId: userB.id,
            }))
            queryA = await customQueryRepository.save(customQueryRepository.create({
                name: `query-a-${suffix}`,
                scope: 'all',
                format: 'rss2.0',
                key: `query-key-a-${suffix}`,
                filter: {},
                filterout: {},
                userId: userA.id,
            }))
            const login = await request(app.getHttpServer())
                .post('/api/auth/login')
                .send({ username: userA.username, password: 'password-a' })
                .expect(201)
            cookieA = login.headers['set-cookie'][0].split(';')[0]
        }, 30000)

        afterAll(async () => {
            if (feedA?.id) {
                await feedRepository.delete(feedA.id)
            }
            if (hookB?.id) {
                await hookRepository.delete(hookB.id)
            }
            if (queryA?.id) {
                await customQueryRepository.delete(queryA.id)
            }
            if (categoryA?.id) {
                await categoryRepository.delete(categoryA.id)
            }
            if (categoryB?.id) {
                await categoryRepository.delete(categoryB.id)
            }
            if (userA?.id) {
                await userRepository.delete(userA.id)
            }
            if (userB?.id) {
                await userRepository.delete(userB.id)
            }
        })

        it('不能把他人 Hook 关联到自己的订阅', async () => {
            await request(app.getHttpServer())
                .put('/api/feed')
                .set('Cookie', cookieA)
                .send({ id: feedA.id, hooks: [{ id: hookB.id }] })
                .expect(403)

            const saved = await feedRepository.findOne({ where: { id: feedA.id }, relations: ['hooks'] })
            expect(saved.hooks ?? []).toHaveLength(0)
        }, 10000)

        it('不能把订阅分类改成他人的分类', async () => {
            await request(app.getHttpServer())
                .put('/api/feed')
                .set('Cookie', cookieA)
                .send({ id: feedA.id, categoryId: categoryB.id })
                .expect(403)

            const saved = await feedRepository.findOne({ where: { id: feedA.id } })
            expect(saved.categoryId).toBe(categoryA.id)
        }, 10000)

        it('不能通过 userId 把订阅过户给他人', async () => {
            await request(app.getHttpServer())
                .put('/api/feed')
                .set('Cookie', cookieA)
                .send({ id: feedA.id, userId: userB.id })
                .expect(200)

            const saved = await feedRepository.findOne({ where: { id: feedA.id } })
            expect(saved.userId).toBe(userA.id)
        }, 10000)

        it('不能把他人订阅关联到自己的自定义查询', async () => {
            const feedB = await feedRepository.save(feedRepository.create({
                url: `https://example.com/b-${suffix}.xml`,
                title: `feed-b-${suffix}`,
                cron: 'EVERY_10_MINUTES',
                isEnabled: false,
                categoryId: categoryB.id,
                userId: userB.id,
            }))
            try {
                await request(app.getHttpServer())
                    .put('/api/custom-query')
                    .set('Cookie', cookieA)
                    .send({ id: queryA.id, scope: 'feed', feeds: [{ id: feedB.id }] })
                    .expect(403)
            } finally {
                await feedRepository.delete(feedB.id)
            }
        }, 10000)

        it('不能通过 userId 把自己的自定义查询过户给他人', async () => {
            await request(app.getHttpServer())
                .put('/api/custom-query')
                .set('Cookie', cookieA)
                .send({ id: queryA.id, userId: userB.id })
                .expect(200)

            const saved = await customQueryRepository.findOne({ where: { id: queryA.id } })
            expect(saved.userId).toBe(userA.id)
        }, 10000)

        it('列表接口不再接受客户端 relations，不能借此读取 user/accessToken', async () => {
            const response = await request(app.getHttpServer())
                .get('/api/feed')
                .query({ query: JSON.stringify({ relations: ['user'], where: { id: feedA.id } }) })
                .set('Cookie', cookieA)
                .expect(200)

            const data = response.body.data as any[]
            expect(data).toHaveLength(1)
            expect(data[0].user).toBeUndefined()
            expect(JSON.stringify(response.body)).not.toContain(userA.accessToken)
        }, 10000)

        it('允许关联自己的资源', async () => {
            const response = await request(app.getHttpServer())
                .put('/api/feed')
                .set('Cookie', cookieA)
                .send({ id: feedA.id, categoryId: categoryA.id })
                .expect(200)
            expect(response.body.categoryId).toBe(categoryA.id)
        }, 10000)

        it('创建时也不能关联他人 Hook', async () => {
            await request(app.getHttpServer())
                .post('/api/feed')
                .set('Cookie', cookieA)
                .send({
                    url: `https://example.com/create-${suffix}.xml`,
                    title: `create-${suffix}`,
                    cron: 'EVERY_10_MINUTES',
                    isEnabled: false,
                    categoryId: categoryA.id,
                    hooks: [{ id: hookB.id }],
                })
                .expect(403)
        }, 10000)

        it('历史跨用户关联在读取时会被过滤', async () => {
            const dataSource = app.get(DataSource)
            await dataSource.query('INSERT INTO feed_hooks_hook (feedId, hookId) VALUES (?, ?)', [feedA.id, hookB.id])
            try {
                const detail = await request(app.getHttpServer())
                    .get(`/api/feed/${feedA.id}`)
                    .set('Cookie', cookieA)
                    .expect(200)
                expect(detail.body.hooks ?? []).toHaveLength(0)
                expect(JSON.stringify(detail.body)).not.toContain(hookB.name)

                const list = await request(app.getHttpServer())
                    .get('/api/feed')
                    .query({ query: JSON.stringify({ where: { id: feedA.id } }) })
                    .set('Cookie', cookieA)
                    .expect(200)
                expect(list.body.data[0].hooks ?? []).toHaveLength(0)
            } finally {
                await dataSource.query('DELETE FROM feed_hooks_hook WHERE feedId = ? AND hookId = ?', [feedA.id, hookB.id])
            }
        }, 10000)
    })

    describe('POST /api/user/resetPassword - revoke sessions', () => {
        const suffix = Date.now()
        let user: User
        let cookie1: string
        let cookie2: string

        beforeAll(async () => {
            user = await userRepository.save(userRepository.create({
                username: `e2e-pwd-${suffix}`,
                email: `e2e-pwd-${suffix}@example.com`,
                password: 'old-password',
                roles: ['user'],
            }))
            const login1 = await request(app.getHttpServer())
                .post('/api/auth/login')
                .send({ username: user.username, password: 'old-password' })
                .expect(201)
            cookie1 = login1.headers['set-cookie'][0].split(';')[0]
            const login2 = await request(app.getHttpServer())
                .post('/api/auth/login')
                .send({ username: user.username, password: 'old-password' })
                .expect(201)
            cookie2 = login2.headers['set-cookie'][0].split(';')[0]
        }, 30000)

        afterAll(async () => {
            if (user?.id) {
                await userRepository.delete(user.id)
            }
        })

        it('改密后轮换 accessToken 并吊销其他会话', async () => {
            const before = await findUserWithToken(user.id)
            await request(app.getHttpServer())
                .post('/api/user/resetPassword')
                .set('Cookie', cookie1)
                .send({ oldPassword: 'old-password', newPassword: 'new-password' })
                .expect(201)
            const after = await findUserWithToken(user.id)
            expect(after.accessToken).not.toBe(before.accessToken)
            await request(app.getHttpServer())
                .get('/api/user/me')
                .set('Cookie', cookie2)
                .expect(401)
        }, 30000)
    })
})
