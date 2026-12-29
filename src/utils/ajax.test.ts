import http from 'http'
import { AddressInfo } from 'net'

// ajax 仅使用 helper 的两个纯函数；mock 可避免每个用例 resetModules 后重复加载
// PostlightParser/turndown 等重型依赖，降低测试 CPU 与耗时
jest.mock('./helper', () => ({
    isHttpURL: (url: string) => /^(https?:\/\/)/.test(url),
    isSocksUrl: (url: string) => /^(socks5?:\/\/)/.test(url),
}))

describe('ajax SSRF guard', () => {
    let server: http.Server
    let baseUrl: string
    const hits: string[] = []

    beforeAll(async () => {
        server = http.createServer((req, res) => {
            hits.push(`${req.method} ${req.url}`)
            if (req.url === '/ok') {
                res.end('ok')
                return
            }
            if (req.url === '/redirect') {
                res.writeHead(302, { Location: '/ok' })
                res.end()
                return
            }
            if (req.url === '/redirect-metadata') {
                res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' })
                res.end()
                return
            }
            if (req.url === '/redirect-post') {
                res.writeHead(302, { Location: '/echo' })
                res.end()
                return
            }
            if (req.url === '/redirect-loop') {
                res.writeHead(302, { Location: '/redirect-loop' })
                res.end()
                return
            }
            if (req.url === '/echo') {
                let body = ''
                req.on('data', (chunk) => {
                    body += chunk
                })
                req.on('end', () => {
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify({ method: req.method, body }))
                })
                return
            }
            if (req.url === '/error') {
                res.writeHead(500, { 'Content-Type': 'text/plain' })
                res.end('boom')
                return
            }
            res.writeHead(404)
            res.end()
        })
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
        const { port } = server.address() as AddressInfo
        baseUrl = `http://127.0.0.1:${port}`
    })

    afterAll(async () => {
        await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    })

    afterEach(() => {
        delete process.env.SSRF_ALLOW_PRIVATE_NETWORK
        delete process.env.SSRF_ALLOWED_CIDRS
    })

    async function importAjax(allowPrivate = false) {
        jest.resetModules()
        if (allowPrivate) {
            process.env.SSRF_ALLOW_PRIVATE_NETWORK = 'true'
        }
        const { ajax } = await import('./ajax')
        return ajax
    }

    it('should block loopback requests by default', async () => {
        const ajax = await importAjax()
        await expect(ajax({ url: `${baseUrl}/ok` })).rejects.toMatchObject({ name: 'SsrfBlockedError' })
    })

    it('should block user-provided hostnames resolving to loopback at connection time', async () => {
        const ajax = await importAjax()
        const { port } = server.address() as AddressInfo
        await expect(ajax({ url: `http://localhost:${port}/ok` })).rejects.toMatchObject({ name: 'SsrfBlockedError' })
    })

    it('should reject credentials in user-provided urls before requesting', async () => {
        const ajax = await importAjax()
        const { port } = server.address() as AddressInfo
        await expect(ajax({ url: `http://user:pass@127.0.0.1:${port}/ok` })).rejects.toMatchObject({ name: 'SsrfBlockedError' })
    })

    it('should block unsafe proxy urls before requesting', async () => {
        const ajax = await importAjax()
        await expect(ajax({
            url: 'http://8.8.8.8/',
            proxyUrl: 'http://127.0.0.1:8080',
        })).rejects.toMatchObject({ name: 'SsrfBlockedError' })
    })

    it('should not log sensitive headers on error', async () => {
        const ajax = await importAjax(true)
        const errorSpy = jest.spyOn(console, 'error').mockImplementation()
        try {
            await expect(ajax({
                url: `${baseUrl}/error`,
                headers: { Authorization: 'Bearer sk-SECRET-123' } as any,
            })).rejects.toBeDefined()
            const output = errorSpy.mock.calls.flat().join(' ')
            expect(output).not.toContain('sk-SECRET-123')
            expect(output).not.toContain('Bearer')
        } finally {
            errorSpy.mockRestore()
        }
    })

    it('should allow loopback requests when private network is enabled', async () => {
        const ajax = await importAjax(true)
        const response = await ajax({ url: `${baseUrl}/ok` })
        expect(response.data).toBe('ok')
    })

    it('should follow redirects when every hop is allowed', async () => {
        const ajax = await importAjax(true)
        const response = await ajax({ url: `${baseUrl}/redirect` })
        expect(response.data).toBe('ok')
        expect(response.status).toBe(200)
    })

    it('should re-validate every redirect target', async () => {
        const ajax = await importAjax(true)
        await expect(ajax({ url: `${baseUrl}/redirect-metadata` })).rejects.toMatchObject({ name: 'SsrfBlockedError' })
    })

    it('should change POST to GET on 302 redirect', async () => {
        const ajax = await importAjax(true)
        const response = await ajax<{ method: string, body: string }>({
            url: `${baseUrl}/redirect-post`,
            method: 'POST',
            data: { a: 1 },
        })
        expect(response.data.method).toBe('GET')
        expect(response.data.body).toBe('')
    })

    it('should preserve axios error response for non 2xx status', async () => {
        const ajax = await importAjax(true)
        await expect(ajax({ url: `${baseUrl}/error` })).rejects.toMatchObject({
            response: {
                status: 500,
                data: 'boom',
            },
        })
    })

    it('should reject too many redirects', async () => {
        const ajax = await importAjax(true)
        await expect(ajax({ url: `${baseUrl}/redirect-loop` })).rejects.toThrow(/重定向次数超过上限/)
    })
})
