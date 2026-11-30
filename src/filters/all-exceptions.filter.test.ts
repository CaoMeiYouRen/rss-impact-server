import { ArgumentsHost, Logger } from '@nestjs/common'
import { AllExceptionsFilter } from './all-exceptions.filter'
import { HttpError } from '@/models/http-error'

function createHost() {
    const json = jest.fn()
    const status = jest.fn().mockReturnValue({ json })
    const response = { headersSent: false, status }
    const host = {
        switchToHttp: () => ({
            getResponse: () => response,
            getRequest: () => ({ headers: {}, body: {} }),
        }),
    } as unknown as ArgumentsHost
    return { host, status, json }
}

describe('AllExceptionsFilter', () => {
    beforeEach(() => {
        jest.spyOn(Logger.prototype, 'error').mockImplementation()
    })

    afterEach(() => {
        jest.restoreAllMocks()
    })

    it('生产环境隐藏未知异常详情', () => {
        const filter = new AllExceptionsFilter()
        const { host, status, json } = createHost()

        filter.catch(new Error('secret table name'), host)

        expect(status).toHaveBeenCalledWith(500)
        expect(json).toHaveBeenCalledWith(expect.objectContaining({ message: '服务器内部错误' }))
    })

    it('生产环境隐藏 HttpError 500 详情', () => {
        const filter = new AllExceptionsFilter()
        const { host, status, json } = createHost()

        filter.catch(new HttpError(500, 'secret table name'), host)

        expect(status).toHaveBeenCalledWith(500)
        expect(json).toHaveBeenCalledWith(expect.objectContaining({ message: '服务器内部错误' }))
    })

    it('保留 HttpError 的 4xx 消息', () => {
        const filter = new AllExceptionsFilter()
        const { host, status, json } = createHost()

        filter.catch(new HttpError(400, '参数错误'), host)

        expect(status).toHaveBeenCalledWith(400)
        expect(json).toHaveBeenCalledWith(expect.objectContaining({ message: '参数错误' }))
    })
})
