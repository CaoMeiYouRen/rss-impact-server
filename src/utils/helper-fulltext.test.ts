import * as ajaxModule from './ajax'
import { getFullText } from './helper'

describe('getFullText', () => {
    afterEach(() => {
        jest.restoreAllMocks()
    })

    it('should parse HTML containing consecutive low surrogates without throwing', async () => {
        const html = '<html><body><article><h1>Title</h1><p>正文\uDC00\uDC00</p></article></body></html>'
        jest.spyOn(ajaxModule, 'ajax').mockResolvedValue({ data: html } as any)

        await expect(getFullText('https://example.com/article')).resolves.toEqual(expect.objectContaining({
            title: expect.any(String),
        }))
    })
})
