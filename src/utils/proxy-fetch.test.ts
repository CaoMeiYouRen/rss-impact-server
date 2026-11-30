import { AxiosError } from 'axios'
import { ajax } from './ajax'
import { createProxyFetch } from './proxy-fetch'

jest.mock('./ajax', () => ({
    ajax: jest.fn(),
}))

const ajaxMock = ajax as jest.Mock

describe('createProxyFetch', () => {
    afterEach(() => {
        jest.clearAllMocks()
    })

    it('should convert ajax response to Response', async () => {
        ajaxMock.mockResolvedValue({
            data: 'ok',
            status: 200,
            statusText: 'OK',
            headers: { 'content-type': 'text/plain' },
        })
        const proxyFetch = createProxyFetch()
        const response = await proxyFetch('http://8.8.8.8/', { headers: { accept: 'text/plain' } })

        expect(await response.text()).toBe('ok')
        expect(response.status).toBe(200)
        expect(ajaxMock).toHaveBeenCalledWith(expect.objectContaining({
            url: 'http://8.8.8.8/',
            proxyUrl: undefined,
            responseType: 'text',
            timeout: 0,
        }))
    })

    it('should pass proxy url to ajax', async () => {
        ajaxMock.mockResolvedValue({ data: 'ok', status: 200, statusText: 'OK', headers: {} })
        const proxyFetch = createProxyFetch('http://proxy.example.com:8080')
        await proxyFetch('http://8.8.8.8/')

        expect(ajaxMock).toHaveBeenCalledWith(expect.objectContaining({
            proxyUrl: 'http://proxy.example.com:8080',
        }))
    })

    it('should convert axios error response to Response', async () => {
        const error = new AxiosError('fail', 'ERR_BAD_RESPONSE', undefined, undefined, {
            status: 500,
            statusText: 'Internal Server Error',
            data: 'boom',
            headers: {},
            config: {},
        } as any)
        ajaxMock.mockRejectedValue(error)
        const proxyFetch = createProxyFetch()
        const response = await proxyFetch('http://8.8.8.8/')

        expect(response.status).toBe(500)
        expect(await response.text()).toBe('boom')
    })

    it('should handle 204 responses without body', async () => {
        ajaxMock.mockResolvedValue({ data: '', status: 204, statusText: 'No Content', headers: {} })
        const proxyFetch = createProxyFetch()
        const response = await proxyFetch('http://8.8.8.8/')

        expect(response.status).toBe(204)
        expect(await response.text()).toBe('')
    })

    it('should rethrow non-axios errors', async () => {
        ajaxMock.mockRejectedValue(new Error('boom'))
        const proxyFetch = createProxyFetch()
        await expect(proxyFetch('http://8.8.8.8/')).rejects.toThrow('boom')
    })
})
