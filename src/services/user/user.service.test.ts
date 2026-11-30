import { compare } from 'bcrypt'
import { UserService } from './user.service'
import { UpdateUser, User } from '@/db/models/user.entity'
import { destroySessionsByUserId } from '@/middlewares/session.middleware'

jest.mock('@/middlewares/session.middleware', () => ({
    destroySessionsByUserId: jest.fn(),
}))

describe('UserService.update', () => {
    it('对密码做哈希后再写入', async () => {
        const repository = {
            update: jest.fn().mockResolvedValue({}),
        }
        const service = new UserService(repository as any)
        jest.spyOn(service, 'findOneWithAccessToken').mockResolvedValue({ id: 1 } as User)

        await service.update({ id: 1, password: 'plain-password' } as UpdateUser)

        expect(repository.update).toHaveBeenCalledTimes(1)
        const [, saved] = repository.update.mock.calls[0] as [any, UpdateUser & { accessToken?: string }]
        expect(saved.password).not.toBe('plain-password')
        expect(await compare('plain-password', saved.password)).toBe(true)
        expect(saved.accessToken).toBeDefined()
        expect(destroySessionsByUserId).toHaveBeenCalledWith(1)
    })

    it('没有密码时不写入 password', async () => {
        const repository = {
            update: jest.fn().mockResolvedValue({}),
        }
        const service = new UserService(repository as any)
        jest.spyOn(service, 'findOneWithAccessToken').mockResolvedValue({ id: 1 } as User)

        await service.update({ id: 1, username: 'alice' } as UpdateUser)

        const [, saved] = repository.update.mock.calls[0] as [any, UpdateUser]
        expect(saved).not.toHaveProperty('password')
    })
})
