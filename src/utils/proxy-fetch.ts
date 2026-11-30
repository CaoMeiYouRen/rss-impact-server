import axios, { AxiosRequestHeaders, type Method } from 'axios'
import { ajax } from './ajax'

const EMPTY_BODY_STATUS = [204, 205, 304]

function createResponse(data: any, status: number, statusText: string, headers: HeadersInit) {
    return new Response(EMPTY_BODY_STATUS.includes(status) ? null : data, {
        status,
        statusText: statusText || '',
        headers,
    })
}

function getRequestUrl(input: RequestInfo | URL): string {
    if (typeof input === 'string') {
        return input
    }
    if (input instanceof URL) {
        return input.toString()
    }
    return input.url
}

/**
 * OpenAI 7.x 移除了 httpAgent，改为依赖 fetch。
 * 通过 ajax 实现 fetch 兼容函数，复用逐跳 SSRF 校验、代理与安全 Agent。
 */
export function createProxyFetch(proxyUrl?: string): typeof fetch {
    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = getRequestUrl(input)
        const headers: Record<string, string> = {}
        new Headers(init?.headers).forEach((value, key) => {
            headers[key] = value
        })
        try {
            const response = await ajax({
                url,
                method: (init?.method || 'GET') as Method,
                headers: headers as AxiosRequestHeaders,
                data: init?.body as any,
                signal: init?.signal as AbortSignal,
                proxyUrl,
                responseType: 'text',
                // 保持 fetch 语义：不注入隐式超时，由 init.signal 控制
                timeout: 0,
            })
            return createResponse(response.data, response.status, response.statusText, response.headers as HeadersInit)
        } catch (error) {
            if (axios.isAxiosError(error) && error.response) {
                return createResponse(error.response.data, error.response.status, error.response.statusText, error.response.headers as HeadersInit)
            }
            throw error
        }
    }
}
