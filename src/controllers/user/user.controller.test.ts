import { ValidationPipe } from '@nestjs/common'
import { UserController } from './user.controller'
import { UpdateMe, User } from '@/db/models/user.entity'
import { Role } from '@/constant/role'
import { VALIDATION_PIPE_OPTIONS } from '@/constant/validation-pipe'

function createUser(overrides: Partial<User> = {}): User {
    return {
        id: 2,
        username: 'alice',
        email: 'alice@example.com',
        roles: [Role.user],
        ...overrides,
    } as User
}

function createController(options: { existing?: User | null } = {}) {
    const repository = {
        findOne: jest.fn(),
    }
    const userService = {
        findOne: jest.fn().mockResolvedValue(options.existing ?? null),
        update: jest.fn(async (user: User) => user),
    }
    const controller = new UserController(repository as any, userService as any)
    return { controller, repository, userService }
}

describe('UserController.updateMe', () => {
    it('请求体中的 id 不能覆盖当前登录用户', async () => {
        const { controller, userService } = createController()
        const currentUser = createUser({ id: 2 })

        await controller.updateMe({ id: 1, username: 'pwned' } as any, currentUser)

        expect(userService.update).toHaveBeenCalledWith({
            id: 2,
            username: 'pwned',
        })
    })

    it('只传 id 时仍只更新当前登录用户', async () => {
        const { controller, userService } = createController()
        const currentUser = createUser({ id: 2 })

        await controller.updateMe({ id: 1 } as any, currentUser)

        expect(userService.update).toHaveBeenCalledWith({ id: 2 })
    })

    it('请求体中的 roles 不会传给 service', async () => {
        const { controller, userService } = createController()
        const currentUser = createUser({ id: 2 })

        await controller.updateMe({ username: 'alice2', roles: ['admin'] } as any, currentUser)

        expect(userService.update).toHaveBeenCalledWith({
            id: 2,
            username: 'alice2',
        })
    })

    it('demo 用户禁止修改个人信息', async () => {
        const { controller, userService } = createController()
        const currentUser = createUser({ roles: [Role.demo] })

        await expect(controller.updateMe({ username: 'x' }, currentUser)).rejects.toMatchObject({ status: 400 })
        expect(userService.update).not.toHaveBeenCalled()
    })

    it('用户名或邮箱重复时应拒绝', async () => {
        const { controller, userService } = createController({ existing: createUser({ id: 3 }) })
        const currentUser = createUser({ id: 2 })

        await expect(controller.updateMe({ username: 'taken' }, currentUser)).rejects.toMatchObject({ status: 400 })
        expect(userService.update).not.toHaveBeenCalled()
    })
})

describe('UpdateMe DTO', () => {
    it('ValidationPipe 会剥离请求体中的 id 字段', async () => {
        const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS)
        const result = await pipe.transform(
            { id: 1, username: 'alice', email: 'alice@example.com' },
            { type: 'body', metatype: UpdateMe },
        )

        expect(result).not.toHaveProperty('id')
        expect(result).toMatchObject({
            username: 'alice',
            email: 'alice@example.com',
        })
    })
})
