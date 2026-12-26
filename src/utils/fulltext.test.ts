import http from 'http'
import { AddressInfo } from 'net'
import { createRequire } from 'node:module'
import {
    assessHtmlComplexity,
    createPostlightParseOptions,
    DEFAULT_HTML_COMPLEXITY_LIMITS,
    FullTextSkippedError,
    parseFullTextHtml,
    validateFullTextHtml,
} from './fulltext'

describe('assessHtmlComplexity', () => {
    it('应统计标签数并忽略注释、脚本/样式内容和自闭合标签', () => {
        const html = `
            <!DOCTYPE html>
            <!-- <div><div><div> -->
            <html><body>
                <style>.x::before { content: "<span><span><span>"; }</style>
                <script>const html = "<div><div><div>"</script>
                <article><h1>标题</h1><p>正文</p><img src="a.png"><br /></article>
            </body></html>
        `
        const result = assessHtmlComplexity(html)
        expect(result.exceeded).toBeUndefined()
        expect(result.tags).toBe(9) // html/body/style/script/article/h1/p/img/br
        expect(result.maxDepth).toBeGreaterThanOrEqual(3)
    })

    it('应按 HTML 元素隐式闭合避免把长列表误判成深层嵌套', () => {
        const html = `<ul>${'<li>item'.repeat(300)}</ul>`
        const result = assessHtmlComplexity(html, { maxBytes: 1024 * 1024, maxDepth: 5, maxTags: 1000 })
        expect(result.exceeded).toBeUndefined()
        expect(result.maxDepth).toBe(2) // ul > li
    })

    it('超过体积限制时应返回 bytes 超限', () => {
        const result = assessHtmlComplexity('abcdef', { maxBytes: 5, maxDepth: 10, maxTags: 10 })
        expect(result).toMatchObject({ bytes: 6, exceeded: 'bytes' })
    })

    it('超过嵌套深度限制时应返回 depth 超限', () => {
        const html = `${'<div>'.repeat(6)}text${'</div>'.repeat(6)}`
        const result = assessHtmlComplexity(html, { maxBytes: 1024, maxDepth: 5, maxTags: 100 })
        expect(result).toMatchObject({ maxDepth: 6, exceeded: 'depth' })
    })

    it('超过标签数量限制时应返回 tags 超限', () => {
        const html = '<p>a</p><p>b</p><p>c</p>'
        const result = assessHtmlComplexity(html, { maxBytes: 1024, maxDepth: 10, maxTags: 2 })
        expect(result).toMatchObject({ tags: 3, exceeded: 'tags' })
    })

    it('默认限制应有界且阈值安全', () => {
        expect(DEFAULT_HTML_COMPLEXITY_LIMITS.maxBytes).toBeGreaterThan(0)
        expect(DEFAULT_HTML_COMPLEXITY_LIMITS.maxDepth).toBeLessThanOrEqual(256)
        expect(DEFAULT_HTML_COMPLEXITY_LIMITS.maxTags).toBeLessThanOrEqual(20_000)
    })

    it.each([
        ['非 void 自闭合标签', `${'<div/>'.repeat(200)}`],
        ['中断注释', '<!--><div>'.repeat(200)],
        ['HTML 中的 CDATA 伪注释', `<![CDATA[${'<div>'.repeat(200)}${'</div>'.repeat(200)}]]>`],
        ['script 带属性闭合标签', '<script></script foo><div>'.repeat(200)],
        ['SVG 外部元素中的 title/g', `<svg><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></svg>`],
        ['跨 svg 的 p 隐式闭合不应弹出 svg', `<p><svg><article><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title>`],
        ['跨 svg 的 p 隐式闭合与 textarea', `<p><svg><article><textarea>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</textarea>`],
        ['svg 内 HTML 闭合标签不应弹出外部根', `<p><svg><article></p><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title>`],
        ['svg 外部内容被 HTML 突破标签弹出后 self-closing 仍按 HTML 处理', `<svg><div/>${'<x/>'.repeat(200)}`],
        ['svg 中条件 font 突破标签应退出外部内容', `<svg>${'<font color="red"/>'.repeat(200)}</svg>`],
        ['svg 中无值 font 属性也应触发突破', `<svg><font color>${'<x/>'.repeat(200)}`],
        ['svg 中无值 font 自闭合也应触发突破', `<svg>${'<font color/>'.repeat(200)}</svg>`],
        ['math 中 title 不是 HTML 集成点', `<math><title><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></math>`],
        ['math annotation-xml 无 HTML encoding 时不是集成点', `<math><annotation-xml><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></annotation-xml></math>`],
        ['math desc 不是 HTML 集成点', `<math><desc><script>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</script></desc></math>`],
        ['svg 内 CDATA 中的伪闭合标签不应弹出外部根', `<svg>${'<![CDATA[a></svg>]]><svg>'.repeat(200)}`],
        ['MathML mi 中的 mglyph 仍按外部内容解析', `<math><mi><mglyph><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></mglyph></mi></math>`],
        ['MathML mi 中的 malignmark 仍按外部内容解析', `<math><mi><malignmark><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></malignmark></mi></math>`],
        ['MathML mtext 中 mglyph 下的嵌套内容', `<math><mtext><mglyph><desc><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></desc></mglyph></mtext></math>`],
        ['annotation-xml 重复 encoding 只取第一个属性', `<math><annotation-xml encoding="text/plain" encoding="text/html"><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></annotation-xml></math>`],
        ['annotation-xml encoding 值不应 trim', `<math><annotation-xml encoding=" text/html "><title>${'<g>'.repeat(200)}${'</g>'.repeat(200)}</title></annotation-xml></math>`],
        ['annotation-xml encoding 含字符引用时保守计数标签', `<math><annotation-xml encoding="text&#x2F;html">${'<path/>'.repeat(200)}</annotation-xml></math>`],
    ])('应保守拒绝常见畸形/外部解析绕过：%s', (_name, html) => {
        expect(assessHtmlComplexity(html).exceeded).toBeDefined()
    })

    it('annotation-xml 声明 HTML encoding 时 mglyph 按 HTML 规则处理', () => {
        const html = `<math><annotation-xml encoding="text/html"><mglyph><title>${'<g>'.repeat(3)}</title></mglyph></annotation-xml></math>`
        const result = assessHtmlComplexity(html, { maxBytes: 1024 * 1024, maxDepth: 10, maxTags: 1000 })
        expect(result.exceeded).toBeUndefined()
        expect(result.maxDepth).toBeLessThanOrEqual(4)
    })

    it('SVG 外部内容中的自闭合元素不应被误判为深层嵌套', () => {
        const html = `<svg>${'<path/>'.repeat(200)}</svg>`
        const result = assessHtmlComplexity(html, { maxBytes: 1024 * 1024, maxDepth: 10, maxTags: 1000 })
        expect(result.exceeded).toBeUndefined()
        expect(result.maxDepth).toBe(1)
    })

    it('不应因原型链属性查找而异常或误判', () => {
        expect(() => validateFullTextHtml('<constructor>')).not.toThrow()
        expect(assessHtmlComplexity('<constructor>')).toMatchObject({ tags: 1, maxDepth: 1 })
    })

    it('集成点内仍按 HTML 规则统计嵌套', () => {
        const html = `<svg><foreignObject><div>${'<span>'.repeat(5)}</span></div></foreignObject></svg>`
        const result = assessHtmlComplexity(html, { maxBytes: 1024 * 1024, maxDepth: 10, maxTags: 1000 })
        expect(result.exceeded).toBeUndefined()
        expect(result.maxDepth).toBe(8)
    })

    it('隐式闭合不应跨越集成点边界影响外层 HTML 元素', () => {
        const html = '<p><svg><foreignObject><div>content</div></foreignObject></svg></p>'
        const result = assessHtmlComplexity(html, { maxBytes: 1024, maxDepth: 10, maxTags: 100 })
        expect(result.exceeded).toBeUndefined()
        expect(result.maxDepth).toBe(4)
    })

    it('应正确闭合 dl/dt/dd 与 table 可选结束标签，避免误报', () => {
        const dl = `<dl>${'<dt>term<dd>desc'.repeat(200)}</dl>`
        const dlResult = assessHtmlComplexity(dl, { maxBytes: 1024 * 1024, maxDepth: 5, maxTags: 1000 })
        expect(dlResult.exceeded).toBeUndefined()
        expect(dlResult.maxDepth).toBe(2)

        const table = `<table>${'<tr><td>a<th>b'.repeat(100)}</table>`
        const tableResult = assessHtmlComplexity(table, { maxBytes: 1024 * 1024, maxDepth: 5, maxTags: 1000 })
        expect(tableResult.exceeded).toBeUndefined()
        expect(tableResult.maxDepth).toBe(3)
    })
})

describe('validateFullTextHtml', () => {
    it('空或空白 HTML 应直接跳过', () => {
        expect(() => validateFullTextHtml('')).toThrow(FullTextSkippedError)
        expect(() => validateFullTextHtml('   \n\t')).toThrow('HTML 内容为空')
    })

    it('超限时应抛出不含原始 HTML 内容的 FullTextSkippedError', () => {
        const secret = '<script>SECRET_TOKEN_123</script>'
        const html = secret.repeat(10)
        expect(() => validateFullTextHtml(html, { maxBytes: 100, maxDepth: 10, maxTags: 10 }))
            .toThrow(FullTextSkippedError)
        try {
            validateFullTextHtml(html, { maxBytes: 100, maxDepth: 10, maxTags: 10 })
        } catch (error: any) {
            expect(error.message).not.toContain('SECRET_TOKEN_123')
            expect(error.message).toContain('体积超过限制')
        }
    })
})

describe('createPostlightParseOptions', () => {
    it('应显式禁用 PostlightParser 的自动翻页抓取', () => {
        const html = '<article>content</article>'
        expect(createPostlightParseOptions(html)).toEqual({
            html,
            fetchAllPages: false,
        })
    })
})

describe('parseFullTextHtml', () => {
    it('应兼容 PostlightParser 4.0.0 的 CJS 导出并解析正文', async () => {
        const nodeRequire = createRequire(__filename)
        const parserPackage = nodeRequire('@cao-mei-you-ren/postlight_parser/package.json') as { version: string }
        expect(parserPackage.version).toBe('4.0.0')
        const parserModule = nodeRequire('@cao-mei-you-ren/postlight_parser') as { parse?: unknown }
        expect(typeof parserModule.parse).toBe('function')

        const paragraph = 'This is a sufficiently long paragraph of article body text that should be recognized by the content extractor as meaningful prose. '.repeat(4)
        const html = `<html><body><article><h1>Compatibility Title</h1>${`<p>${paragraph}</p>`.repeat(4)}</article></body></html>`
        const result = await parseFullTextHtml('https://example.com/article', html)
        expect(result.title).toBe('Compatibility Title')
        expect(result.content).toContain('meaningful prose')
        expect(result.word_count).toBeGreaterThan(0)
    })

    it('空 HTML 应跳过且不触发 PostlightParser 兜底网络抓取', async () => {
        let hits = 0
        const server = http.createServer((_req, res) => {
            hits += 1
            res.end('<html><body><article>fallback</article></body></html>')
        })
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
        const { port } = server.address() as AddressInfo
        try {
            await expect(parseFullTextHtml(`http://127.0.0.1:${port}/article`, ''))
                .rejects.toMatchObject({ name: 'FullTextSkippedError', message: expect.stringContaining('HTML 内容为空') })
            await expect(parseFullTextHtml(`http://127.0.0.1:${port}/article`, '   '))
                .rejects.toMatchObject({ name: 'FullTextSkippedError', message: expect.stringContaining('HTML 内容为空') })
            expect(hits).toBe(0)
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()))
        }
    })

    it('子进程解析超时时应返回可降级错误，且不影响后续解析', async () => {
        await expect(parseFullTextHtml('https://example.com/article', '<article>x</article>', { timeoutMs: 1 }))
            .rejects.toMatchObject({ name: 'FullTextSkippedError', message: expect.stringContaining('解析超时') })
        await expect(parseFullTextHtml('https://example.com/ok', '<article><h1>正常文章</h1><p>正文</p></article>'))
            .resolves.toEqual(expect.objectContaining({ title: expect.any(String) }))
    })

    it('解析模块异常时应返回脱敏错误且不泄露原始 HTML，且后续解析仍可成功', async () => {
        const html = '<article>CONFIDENTIAL_HTML_MARKER</article>'
        // p-queue 不是解析器模块，会触发 parser.parse is not a function，验证错误封装路径
        const invalidParserPath = require.resolve('p-queue')
        await expect(parseFullTextHtml('https://example.com/article', html, { parserPath: invalidParserPath }))
            .rejects.toThrow('全文提取失败')
        await expect(parseFullTextHtml('https://example.com/article', html, { parserPath: invalidParserPath }))
            .rejects.not.toThrow('CONFIDENTIAL_HTML_MARKER')
        await expect(parseFullTextHtml('https://example.com/ok', '<article><h1>恢复文章</h1><p>正文</p></article>'))
            .resolves.toEqual(expect.objectContaining({ title: expect.any(String) }))
    })
})
