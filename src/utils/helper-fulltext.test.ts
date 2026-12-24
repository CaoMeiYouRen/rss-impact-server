import * as ajaxModule from './ajax'
import { getFullText } from './helper'
import { FullTextSkippedError } from './fulltext'
import { FULL_TEXT_FETCH_TIMEOUT_MS, FULL_TEXT_MAX_HTML_BYTES, FULL_TEXT_CONCURRENCY } from '@/app.config'

describe('getFullText', () => {
    afterEach(() => {
        jest.restoreAllMocks()
        jest.useRealTimers()
    })

    it('should parse HTML containing consecutive low surrogates without throwing', async () => {
        const html = '<html><body><article><h1>Title</h1><p>正文\uDC00\uDC00</p></article></body></html>'
        const ajaxSpy = jest.spyOn(ajaxModule, 'ajax').mockResolvedValue({ data: html } as any)

        await expect(getFullText('https://example.com/article')).resolves.toEqual(expect.objectContaining({
            title: expect.any(String),
        }))
        expect(ajaxSpy).toHaveBeenCalledWith(expect.objectContaining({
            url: 'https://example.com/article',
            timeout: FULL_TEXT_FETCH_TIMEOUT_MS,
            maxContentLength: FULL_TEXT_MAX_HTML_BYTES,
        }))
    })

    it('应跳过超过嵌套深度限制的 HTML，且不影响后续请求', async () => {
        const deepHtml = `${'<div>'.repeat(129)}text${'</div>'.repeat(129)}`
        const validHtml = '<html><body><article><h1>后续文章</h1><p>正常正文</p></article></body></html>'
        const ajaxSpy = jest.spyOn(ajaxModule, 'ajax')
            .mockResolvedValueOnce({ data: deepHtml } as any)
            .mockResolvedValueOnce({ data: validHtml } as any)

        await expect(getFullText('https://example.com/deep')).rejects.toMatchObject({
            name: 'FullTextSkippedError',
            message: expect.stringContaining('嵌套深度超过限制'),
        })
        await expect(getFullText('https://example.com/ok')).resolves.toEqual(expect.objectContaining({
            title: expect.any(String),
        }))
        expect(ajaxSpy).toHaveBeenCalledTimes(2)
    })

    it('应跳过超过体积限制的响应', async () => {
        const html = 'a'.repeat(FULL_TEXT_MAX_HTML_BYTES + 1)
        jest.spyOn(ajaxModule, 'ajax').mockResolvedValue({ data: html } as any)

        await expect(getFullText('https://example.com/large')).rejects.toMatchObject({
            name: 'FullTextSkippedError',
            message: expect.stringContaining('体积超过限制'),
        })
    })

    it('应跳过空的 HTML 响应，避免 PostlightParser 回退到无 SSRF 守卫的抓取', async () => {
        jest.spyOn(ajaxModule, 'ajax').mockResolvedValue({ data: '' } as any)

        await expect(getFullText('https://example.com/empty')).rejects.toMatchObject({
            name: 'FullTextSkippedError',
            message: expect.stringContaining('HTML 内容为空'),
        })
    })

    it('应限制全文提取的并发数', async () => {
        let active = 0
        let maxActive = 0
        jest.spyOn(ajaxModule, 'ajax').mockImplementation(() => {
            active += 1
            maxActive = Math.max(maxActive, active)
            return new Promise((resolve) => {
                setTimeout(() => {
                    active -= 1
                    resolve({ data: `${'<div>'.repeat(200)}` } as any)
                }, 20)
            })
        })

        const results = await Promise.allSettled(
            Array.from({ length: 6 }, (_, index) => getFullText(`https://example.com/${index}`)),
        )
        expect(results.every((result) => result.status === 'rejected' && result.reason instanceof FullTextSkippedError)).toBe(true)
        expect(maxActive).toBeLessThanOrEqual(FULL_TEXT_CONCURRENCY)
        expect(maxActive).toBe(FULL_TEXT_CONCURRENCY)
    })
})
