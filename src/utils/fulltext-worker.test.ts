jest.mock('node:worker_threads', () => {
    const { EventEmitter } = jest.requireActual('node:events')
    return {
        Worker: jest.fn().mockImplementation((code: string, options: { workerData: Record<string, any>, resourceLimits?: Record<string, any> }) => {
            const worker = new EventEmitter() as any
            worker.code = code
            worker.workerData = options.workerData
            worker.resourceLimits = options.resourceLimits
            worker.terminate = jest.fn().mockResolvedValue(undefined)
            setImmediate(() => {
                worker.emit('message', { ok: true, result: { title: 'mock-title', content: 'mock-content' } })
            })
            return worker
        }),
    }
})

import { EventEmitter } from 'node:events'
import { Worker } from 'node:worker_threads'
import { parseFullTextHtml } from './fulltext'

describe('parseFullTextHtml worker 隔离参数', () => {
    afterEach(() => {
        jest.clearAllMocks()
    })

    it('应把 fetchAllPages:false 传给 PostlightParser 解析参数', async () => {
        const html = '<article><p>content</p></article>'
        const result = await parseFullTextHtml('https://example.com/article', html)

        expect(result).toEqual({ title: 'mock-title', content: 'mock-content' })
        const workerInstance = (Worker as unknown as jest.Mock).mock.results[0]?.value
        expect(workerInstance.workerData.parseOptions).toEqual({ html, fetchAllPages: false })
        expect(workerInstance.workerData.url).toBe('https://example.com/article')
        expect(workerInstance.resourceLimits).toEqual({ maxOldGenerationSizeMb: 256 })
        expect(workerInstance.code).toContain('workerData.parseOptions')
        expect(workerInstance.terminate).toHaveBeenCalled()
    })

    it('空 HTML 应直接拒绝且不创建 worker', async () => {
        const workerMock = Worker as unknown as jest.Mock
        const callsBefore = workerMock.mock.calls.length
        await expect(parseFullTextHtml('http://127.0.0.1:1/article', ''))
            .rejects.toMatchObject({ name: 'FullTextSkippedError', message: expect.stringContaining('HTML 内容为空') })
        expect(workerMock.mock.calls.length).toBe(callsBefore)
    })

    it('worker 错误事件应返回脱敏错误并终止 worker', async () => {
        const workerMock = Worker as unknown as jest.Mock
        workerMock.mockImplementationOnce(() => {
            const worker = new EventEmitter() as any
            worker.terminate = jest.fn().mockResolvedValue(undefined)
            setImmediate(() => worker.emit('error', new Error('worker boom <script>SECRET</script>')))
            return worker
        })

        let caughtError: Error | undefined
        try {
            await parseFullTextHtml('https://example.com/article', '<p>normal</p>')
        } catch (error) {
            caughtError = error as Error
        }
        expect(caughtError?.message).toContain('全文提取失败：解析器返回异常（已省略详细内容）')
        expect(caughtError?.message).not.toContain('SECRET')
        const workerInstance = workerMock.mock.results.at(-1)?.value
        expect(workerInstance.terminate).toHaveBeenCalled()
    })
})
