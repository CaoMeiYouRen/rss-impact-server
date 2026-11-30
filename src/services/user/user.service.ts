import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common'
import { hash } from 'bcrypt'
import { FindOptionsWhere, IsNull, Repository } from 'typeorm'
import { InjectRepository } from '@nestjs/typeorm'
import { CreateUser, UpdateUser, User } from '@/db/models/user.entity'
import { HttpError } from '@/models/http-error'
import { ADMIN_EMAIL, ADMIN_PASSWORD, ENABLE_DEMO_ACCOUNT } from '@/app.config'
import { Role } from '@/constant/role'
import { getAccessToken } from '@/utils/helper'

@Injectable()
export class UserService implements OnApplicationBootstrap {

    private readonly logger = new Logger(UserService.name)

    constructor(@InjectRepository(User) private readonly userRepository: Repository<User>) {
    }

    async onApplicationBootstrap() {
        await this.initAdmin()
        await this.initDemoAccount()
        await this.initAccessTokens()
    }

    private async initAccessTokens() {
        const users = await this.userRepository.find({
            where: { accessToken: IsNull() },
            select: ['id'],
        })
        if (!users.length) {
            return
        }
        // 使用 update 绕过 @BeforeUpdate 钩子，避免为历史用户补 token 时触发邮箱校验
        for (const user of users) {
            try {
                await this.userRepository.update(user.id, { accessToken: getAccessToken('rss-impact') })
            } catch (error) {
                this.logger.error(`补齐用户 ${user.id} 的 accessToken 失败: ${error?.message}`)
            }
        }
        this.logger.log(`已为 ${users.length} 个用户补齐 accessToken`)
    }

    private async initAdmin() {
        // 初始化 admin 用户
        const userCount = await this.userRepository.count({})
        if (userCount === 0) {
            await this.create({
                username: 'admin',
                email: ADMIN_EMAIL,
                password: ADMIN_PASSWORD,
                roles: [Role.admin, Role.user],
                emailVerified: true,
                disablePasswordLogin: false,
            })
            this.logger.log('初始化 admin 用户成功')
        }
    }

    private async initDemoAccount() {
        if (!ENABLE_DEMO_ACCOUNT) {
            return
        }
        // 初始化 demo 用户
        let user = await this.userRepository.findOne({
            where: {
                username: 'demo',
            },
        })
        if (!user) {
            user = this.userRepository.create({
                username: 'demo',
                email: 'demo@example.com',
                password: 'demodemo',
                roles: [Role.user, Role.demo],
                emailVerified: false,
                disablePasswordLogin: false,
            })
            await this.userRepository.save(user)
            this.logger.log('初始化 demo 用户成功')
        }
    }

    async dicData() {
        return (await this.userRepository.find({
            where: {},
            select: ['id', 'username'],
        })).map((e) => ({
            label: e.username,
            value: e.id,
        }))
    }

    async find(where: FindOptionsWhere<User> | FindOptionsWhere<User>[]) {
        return this.userRepository.find({
            where,
        })
    }

    async findOne(where: FindOptionsWhere<User> | FindOptionsWhere<User>[]) {
        return this.userRepository.findOne({
            where,
        })
    }

    async findOneWithAccessToken(where: FindOptionsWhere<User>) {
        return this.userRepository.createQueryBuilder('user')
            .where(where)
            .addSelect('user.accessToken')
            .getOne()
    }

    async findOneById(id: number) {
        return this.findOneWithAccessToken({
            id,
        })
    }

    async create(user: CreateUser) {
        if (await this.findOne({ username: user.username })) {
            throw new HttpError(400, '用户名已存在！')
        }
        if (await this.findOne({ email: user.email })) {
            throw new HttpError(400, '邮箱已存在！')
        }
        const newUser = await this.userRepository.save(this.userRepository.create(user))
        delete newUser.password
        return newUser
    }

    async update(user: UpdateUser) {
        const id = user.id
        const updates: UpdateUser & { accessToken?: string } = user
        if (user.password) {
            // repository.update 不会触发 @BeforeUpdate，需要显式哈希
            updates.password = await hash(user.password, 10)
            updates.accessToken = getAccessToken('rss-impact')
            // 先吊销会话，失败则不落库，避免“密码已改但旧会话仍有效”
            const { destroySessionsByUserId } = await import('@/middlewares/session.middleware')
            await destroySessionsByUserId(id)
        } else {
            delete updates.password
        }
        await this.userRepository.update({
            id,
        }, updates)
        //   await  this.userRepository.save(this.userRepository.create(user))
        return this.findOneWithAccessToken({
            id,
        })
    }

    async delete(id: number) {
        await this.userRepository.delete(id)
        return {
            id,
        }
    }

}
