import { runPushAllInOne } from './notification'

jest.mock('push-all-in-one', () => ({
    runPushAllInOne: jest.fn(),
}))

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pushAllInOne = require('push-all-in-one').runPushAllInOne as jest.Mock

describe('runPushAllInOne SSRF guard', () => {
    beforeEach(() => {
        pushAllInOne.mockReset()
    })

    it('should block internal urls in notification config', async () => {
        await expect(runPushAllInOne('title', 'desp', {
            type: 'Webhook',
            config: { WEBHOOK_URL: 'http://127.0.0.1:3000/' },
            option: {},
            isRemotePush: false,
            isMarkdown: false,
        } as any)).rejects.toMatchObject({ name: 'SsrfBlockedError' })
        expect(pushAllInOne).not.toHaveBeenCalled()
    })

    it.each([
        ' http://127.0.0.1:3000/',
        '\thttp://127.0.0.1:3000/',
        '\nhttp://127.0.0.1:3000/',
        '\u0000http://127.0.0.1:3000/',
        'http:127.0.0.1:3000',
        'http://10.0.0.1:3000/',
        'http://[::1]:3000/',
        'http://169.254.169.254/latest/meta-data/',
    ])('should block obfuscated internal url in notification config: %p', async (url) => {
        await expect(runPushAllInOne('title', 'desp', {
            type: 'Ntfy',
            config: { NTFY_URL: url },
            option: {},
            isRemotePush: false,
            isMarkdown: false,
        } as any)).rejects.toMatchObject({ name: 'SsrfBlockedError' })
        expect(pushAllInOne).not.toHaveBeenCalled()
    })

    it('should block obfuscated internal url in notification option', async () => {
        await expect(runPushAllInOne('title', 'desp', {
            type: 'Ntfy',
            config: {},
            option: { NTFY_URL: ' http://127.0.0.1:3000/' },
            isRemotePush: false,
            isMarkdown: false,
        } as any)).rejects.toMatchObject({ name: 'SsrfBlockedError' })
        expect(pushAllInOne).not.toHaveBeenCalled()
    })

    it('should allow public notification config url', async () => {
        pushAllInOne.mockResolvedValue({ status: 200, data: 'ok' })
        await runPushAllInOne('title', 'desp', {
            type: 'Ntfy',
            config: { NTFY_URL: 'http://8.8.8.8/' },
            option: {},
            isRemotePush: false,
            isMarkdown: false,
        } as any)
        expect(pushAllInOne).toHaveBeenCalled()
    })

    it('should block internal smtp host for CustomEmail', async () => {
        await expect(runPushAllInOne('title', 'desp', {
            type: 'CustomEmail',
            config: { EMAIL_HOST: '127.0.0.1', EMAIL_PORT: 465 },
            option: {},
            isRemotePush: false,
            isMarkdown: false,
        } as any)).rejects.toMatchObject({ name: 'SsrfBlockedError' })
        expect(pushAllInOne).not.toHaveBeenCalled()
    })

    it('should allow public smtp host for CustomEmail', async () => {
        pushAllInOne.mockResolvedValue({ status: 200, data: 'ok' })
        await runPushAllInOne('title', 'desp', {
            type: 'CustomEmail',
            config: { EMAIL_HOST: '8.8.8.8', EMAIL_PORT: 465 },
            option: {},
            isRemotePush: false,
            isMarkdown: false,
        } as any)
        expect(pushAllInOne).toHaveBeenCalled()
    })

    it('should skip proxy config and call the push library', async () => {
        pushAllInOne.mockResolvedValue({ status: 200, data: 'ok' })
        await runPushAllInOne('title', 'desp', {
            type: 'Telegram',
            config: { PROXY_URL: 'http://127.0.0.1:7890/' },
            option: {},
            isRemotePush: false,
            isMarkdown: false,
        } as any)
        expect(pushAllInOne).toHaveBeenCalled()
    })
})
