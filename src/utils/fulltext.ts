import { Worker } from 'node:worker_threads'
import { createRequire } from 'node:module'
// 保留静态引用供 @vercel/nft 追踪 Docker 最小化镜像依赖；实际解析在 worker 内执行
import '@cao-mei-you-ren/postlight_parser'
import PQueue from 'p-queue'
import {
    FULL_TEXT_CONCURRENCY,
    FULL_TEXT_MAX_HTML_BYTES,
    FULL_TEXT_MAX_HTML_DEPTH,
    FULL_TEXT_MAX_HTML_TAGS,
    FULL_TEXT_PARSE_TIMEOUT_MS,
} from '@/app.config'

export interface FullText {
    title?: string | null // 文章标题
    content?: string | null // 文章主要内容
    author?: string | null // 文章作者
    date_published?: string | null // 文章发布日期
    lead_image_url?: string | null // 文章主要图片的 URL
    dek?: string | null // 文章的短描述(dek)
    next_page_url?: string | null // 文章下一页的 URL
    url?: string | null // 文章 URL
    domain?: string | null // 文章 URL 的域名
    excerpt?: string | null // 文章的摘要或简介
    word_count?: number | null // 文章的总字数
    direction?: string | null // 文章文本方向(如"ltr"表示从左到右)
    total_pages?: number | null // 文章的总页数
    rendered_pages?: number | null // 实际渲染的页数
}

export class FullTextSkippedError extends Error {

    constructor(message: string) {
        super(message)
        this.name = 'FullTextSkippedError'
    }

}

export interface HtmlComplexityLimits {
    maxBytes: number
    maxDepth: number
    maxTags: number
}

export interface HtmlComplexityResult {
    bytes: number
    tags: number
    maxDepth: number
    exceeded?: 'bytes' | 'depth' | 'tags'
}

export const DEFAULT_HTML_COMPLEXITY_LIMITS: HtmlComplexityLimits = {
    maxBytes: FULL_TEXT_MAX_HTML_BYTES ?? 2 * 1024 * 1024,
    maxDepth: FULL_TEXT_MAX_HTML_DEPTH ?? 128,
    maxTags: FULL_TEXT_MAX_HTML_TAGS ?? 10_000,
}

const VOID_ELEMENTS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
])

// 同一/相邻元素未闭合时按 HTML 常见隐式闭合规则处理，避免把长列表/表格误判为深层嵌套
const OPTIONAL_CLOSE_ELEMENTS = new Map<string, Set<string>>([
    ['dd', new Set(['dd', 'dt'])],
    ['dt', new Set(['dd', 'dt'])],
    ['li', new Set(['li'])],
    ['option', new Set(['option'])],
])

// HTML 解析进入 SVG/MathML 后，以下开始标签会触发“跳出外部内容”并按 HTML 规则重新处理
const FOREIGN_BREAKOUT_ELEMENTS = new Set([
    'b', 'big', 'blockquote', 'body', 'br', 'center', 'code', 'dd', 'div', 'dl', 'dt', 'em', 'embed',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'hr', 'i', 'img', 'li', 'listing', 'menu', 'meta', 'nobr',
    'ol', 'p', 'pre', 'ruby', 's', 'small', 'span', 'strong', 'strike', 'sub', 'sup', 'table', 'tt', 'u', 'ul', 'var',
])

const CELL_ELEMENTS = new Set(['td', 'th'])

const TABLE_SECTION_ELEMENTS = new Set(['tbody', 'tfoot', 'thead'])

// 常见会隐式关闭打开中的 <p> 的块级开始标签
const P_CLOSING_ELEMENTS = new Set([
    'address', 'article', 'aside', 'blockquote', 'details', 'dialog', 'div', 'dl', 'fieldset', 'figcaption',
    'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'main', 'menu',
    'nav', 'ol', 'p', 'pre', 'search', 'section', 'table', 'ul',
])

// SVG 与 MathML 各自的 HTML 集成点：其内容按 HTML 规则解析
const SVG_HTML_INTEGRATION_POINTS = new Set(['foreignobject', 'desc', 'title'])
const MATHML_TEXT_INTEGRATION_POINTS = new Set(['mi', 'mo', 'mn', 'ms', 'mtext'])

// 这些元素在 HTML 命名空间内是文本内容，跳过扫描内部避免把脚本/样式中的 `<` 误计为标签
const RAW_TEXT_ELEMENTS = new Set(['script', 'style', 'textarea', 'title'])

type Namespace = 'html' | 'svg' | 'math'

interface StackEntry {
    name: string
    namespace: Namespace
    annotationXmlHtmlIntegration?: boolean
    namespaceUncertain?: boolean
}

interface TagAttribute {
    name: string
    value: string
}

function parseTagAttributes(rawTag: string): TagAttribute[] {
    const attrs: TagAttribute[] = []
    const head = /^[A-Za-z][A-Za-z0-9:-]*/.exec(rawTag)
    if (!head) {
        return attrs
    }
    let cursor = head[0].length
    const len = rawTag.length
    while (cursor < len) {
        while (cursor < len && /[\s/]/.test(rawTag[cursor])) {
            cursor++
        }
        if (cursor >= len) {
            break
        }
        const nameStart = cursor
        while (cursor < len && !/[\s=/>]/.test(rawTag[cursor])) {
            cursor++
        }
        const attrName = rawTag.slice(nameStart, cursor).toLowerCase()
        if (!attrName) {
            cursor++
            continue
        }
        while (cursor < len && /\s/.test(rawTag[cursor])) {
            cursor++
        }
        let value = ''
        if (rawTag[cursor] === '=') {
            cursor++
            while (cursor < len && /\s/.test(rawTag[cursor])) {
                cursor++
            }
            if (cursor < len && (rawTag[cursor] === '"' || rawTag[cursor] === '\'')) {
                const quote = rawTag[cursor]
                cursor++
                const valueStart = cursor
                while (cursor < len && rawTag[cursor] !== quote) {
                    cursor++
                }
                value = rawTag.slice(valueStart, cursor)
                if (cursor < len) {
                    cursor++
                }
            } else {
                const valueStart = cursor
                while (cursor < len && !/[\s>]/.test(rawTag[cursor])) {
                    cursor++
                }
                value = rawTag.slice(valueStart, cursor)
            }
        }
        attrs.push({ name: attrName, value })
    }
    return attrs
}

function isIntegrationPoint(entry: StackEntry): boolean {
    if (entry.namespace === 'svg') {
        return SVG_HTML_INTEGRATION_POINTS.has(entry.name)
    }
    if (entry.namespace === 'math') {
        return MATHML_TEXT_INTEGRATION_POINTS.has(entry.name)
            || (entry.name === 'annotation-xml' && entry.annotationXmlHtmlIntegration === true)
    }
    return false
}

function currentContextNamespace(stack: StackEntry[]): Namespace {
    const top = stack[stack.length - 1]
    if (!top) {
        return 'html'
    }
    if (top.namespace === 'html' || isIntegrationPoint(top)) {
        return 'html'
    }
    return top.namespace
}

function getHtmlSegmentStart(stack: StackEntry[]): number {
    for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].namespace !== 'html') {
            return i + 1
        }
    }
    return 0
}

function hasUncertainNamespace(stack: StackEntry[]): boolean {
    return stack.some((entry) => entry.namespaceUncertain === true)
}

function isHtmlRawTextContext(stack: StackEntry[], contextNamespace: Namespace): boolean {
    if (contextNamespace !== 'html' || hasUncertainNamespace(stack)) {
        return false
    }
    for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].namespace !== 'html') {
            // HTML 规则仅在最近的外部命名空间节点是集成点时生效；否则保守计数内部标签
            return isIntegrationPoint(stack[i])
        }
    }
    return true
}

function isTagNameStart(code: number): boolean {
    return (code >= 65 && code <= 90) || (code >= 97 && code <= 122)
}

function closeRawTextElement(html: string, name: string, fromIndex: number): number {
    const closeRe = new RegExp(`</${name}(?=[\\s/>])[^>]*>`, 'ig')
    closeRe.lastIndex = fromIndex
    const closeMatch = closeRe.exec(html)
    return closeMatch ? closeMatch.index + closeMatch[0].length : html.length
}

/**
 * 轻量扫描 HTML 的体积、标签数量与近似嵌套深度。
 * 仅作为解析前防护，不替代 HTML 解析；遇到明显超限的输入尽早失败。
 */
export function assessHtmlComplexity(html: string, limits: HtmlComplexityLimits = DEFAULT_HTML_COMPLEXITY_LIMITS): HtmlComplexityResult {
    const bytes = Buffer.byteLength(html, 'utf8')
    if (bytes > limits.maxBytes) {
        return { bytes, tags: 0, maxDepth: 0, exceeded: 'bytes' }
    }
    let tags = 0
    let maxDepth = 0
    let index = 0
    const len = html.length
    const stack: StackEntry[] = []

    while (index < len) {
        const lt = html.indexOf('<', index)
        if (lt === -1) {
            break
        }
        if (html.startsWith('<!--', lt)) {
            if (html.startsWith('<!-->', lt)) {
                index = lt + 5
                continue
            }
            if (html.startsWith('<!--->', lt)) {
                index = lt + 6
                continue
            }
            const endDash = html.indexOf('-->', lt + 4)
            const endBang = html.indexOf('--!>', lt + 4)
            if (endDash === -1 && endBang === -1) {
                index = len
            } else if (endDash !== -1 && (endBang === -1 || endDash < endBang)) {
                index = endDash + 3
            } else {
                index = endBang + 4
            }
            continue
        }
        if (html.startsWith('<![CDATA[', lt)) {
            if (currentContextNamespace(stack) === 'html') {
                // HTML 内容中的 `<![CDATA[` 按 bogus comment 处理，遇到首个 `>` 即结束
                const end = html.indexOf('>', lt + 2)
                index = end === -1 ? len : end + 1
            } else {
                // SVG/MathML 外部内容中的 CDATA 段直到 `]]>` 结束，内容不参与标签扫描
                const end = html.indexOf(']]>', lt + 9)
                index = end === -1 ? len : end + 3
            }
            continue
        }
        // HTML 内容中的其余 `<!...` / `<?...` 按 bogus comment 处理，遇到首个 `>` 即结束
        const nextCode = html.charCodeAt(lt + 1)
        if (nextCode === 33 || nextCode === 63) { // <!DOCTYPE ...> / <?...?>
            const end = html.indexOf('>', lt + 2)
            index = end === -1 ? len : end + 1
            continue
        }
        if (nextCode === 47) { // 闭合标签
            const end = html.indexOf('>', lt + 2)
            if (end === -1) {
                break
            }
            const closeName = (html.slice(lt + 2, end).trim().split(/\s+/)[0] || '').toLowerCase()
            if (closeName) {
                let stackIndex = -1
                for (let i = stack.length - 1; i >= 0; i--) {
                    if (stack[i].name === closeName) {
                        stackIndex = i
                        break
                    }
                }
                if (stackIndex !== -1) {
                    // 外部内容（svg/math）内的闭合标签不应跨命名空间边界关闭外层 HTML 元素
                    let crossesForeignBoundary = false
                    for (let stackCursor = stackIndex + 1; stackCursor < stack.length; stackCursor++) {
                        const ancestor = stack[stackCursor]
                        if ((ancestor.name === 'svg' || ancestor.name === 'math') && ancestor.name !== closeName) {
                            crossesForeignBoundary = true
                            break
                        }
                    }
                    if (!crossesForeignBoundary) {
                        stack.length = stackIndex
                    }
                }
            }
            index = end + 1
            continue
        }
        if (!isTagNameStart(nextCode)) {
            index = lt + 1
            continue
        }

        let cursor = lt + 1
        let quote = ''
        while (cursor < len) {
            const ch = html[cursor]
            if (quote) {
                if (ch === quote) {
                    quote = ''
                }
            } else if (ch === '"' || ch === '\'') {
                quote = ch
            } else if (ch === '>') {
                break
            }
            cursor++
        }
        if (cursor >= len) {
            break
        }
        const rawTag = html.slice(lt + 1, cursor)
        const nameMatch = /^([A-Za-z][A-Za-z0-9:-]*)/.exec(rawTag)
        const nextIndex = cursor + 1
        if (!nameMatch) {
            index = nextIndex
            continue
        }
        const name = nameMatch[1].toLowerCase()
        tags += 1
        if (tags > limits.maxTags) {
            return { bytes, tags, maxDepth, exceeded: 'tags' }
        }
        // HTML5 中只有 void 元素忽略结束斜杠；非 void 元素即使写成 `<div/>` 仍会开启嵌套（外部 SVG/MathML 内容除外）
        const selfClosing = /\/\s*$/.test(rawTag)
        const attrs = (name === 'font' || name === 'annotation-xml') ? parseTagAttributes(rawTag) : []
        const fontBreakout = name === 'font' && attrs.some((attr) => ['color', 'face', 'size'].includes(attr.name))
        const isBreakout = FOREIGN_BREAKOUT_ELEMENTS.has(name) || fontBreakout
        let contextNamespace = currentContextNamespace(stack)
        const parent = stack[stack.length - 1]
        if (contextNamespace === 'html' && parent?.namespace === 'math'
            && MATHML_TEXT_INTEGRATION_POINTS.has(parent.name)
            && (name === 'mglyph' || name === 'malignmark')) {
            // MathML 文本集成点中的 mglyph/malignmark 仍按 MathML 外部内容解析
            contextNamespace = 'math'
        }
        if (contextNamespace !== 'html' && isBreakout && !hasUncertainNamespace(stack)) {
            // 对应 HTML 解析器“跳出外部内容”：弹出当前 svg/math 命名空间节点后按 HTML 规则重新处理
            while (stack.length) {
                const top = stack[stack.length - 1]
                if (top.namespace === 'html' || isIntegrationPoint(top)) {
                    break
                }
                stack.pop()
            }
            contextNamespace = currentContextNamespace(stack)
        }
        const foreignSelfClosing = selfClosing && contextNamespace !== 'html' && !hasUncertainNamespace(stack)
        if (!VOID_ELEMENTS.has(name) && !foreignSelfClosing) {
            if (RAW_TEXT_ELEMENTS.has(name) && isHtmlRawTextContext(stack, contextNamespace)) {
                index = closeRawTextElement(html, name, nextIndex)
                continue
            }
            if (contextNamespace === 'html') {
                const htmlSegmentStart = getHtmlSegmentStart(stack)
                if (P_CLOSING_ELEMENTS.has(name)) {
                    let pIndex = -1
                    for (let i = stack.length - 1; i >= htmlSegmentStart; i--) {
                        if (stack[i].name === 'p') {
                            pIndex = i
                            break
                        }
                    }
                    if (pIndex !== -1) {
                        stack.length = pIndex
                    }
                }
                const optionalClose = OPTIONAL_CLOSE_ELEMENTS.get(name)
                if (optionalClose) {
                    while (stack.length > htmlSegmentStart && optionalClose.has(stack[stack.length - 1].name)) {
                        stack.pop()
                    }
                }
                if (name === 'tr') {
                    while (stack.length > htmlSegmentStart
                        && (CELL_ELEMENTS.has(stack[stack.length - 1].name) || stack[stack.length - 1].name === 'tr')) {
                        stack.pop()
                    }
                } else if (CELL_ELEMENTS.has(name)) {
                    for (let cursorIndex = stack.length - 1; cursorIndex >= htmlSegmentStart; cursorIndex--) {
                        if (CELL_ELEMENTS.has(stack[cursorIndex].name)) {
                            stack.length = cursorIndex
                            break
                        }
                    }
                } else if (TABLE_SECTION_ELEMENTS.has(name)) {
                    while (stack.length > htmlSegmentStart) {
                        const topName = stack[stack.length - 1].name
                        if (CELL_ELEMENTS.has(topName) || topName === 'tr' || TABLE_SECTION_ELEMENTS.has(topName)) {
                            stack.pop()
                        } else {
                            break
                        }
                    }
                }
            }
            let elementNamespace: Namespace = contextNamespace
            if (contextNamespace === 'html') {
                if (name === 'svg') {
                    elementNamespace = 'svg'
                } else if (name === 'math') {
                    elementNamespace = 'math'
                }
            }
            const encodingAttr = attrs.find((attr) => attr.name === 'encoding')
            const annotationXmlHtmlIntegration = name === 'annotation-xml' && contextNamespace === 'math'
                && encodingAttr !== undefined
                && ['text/html', 'application/xhtml+xml'].includes(encodingAttr.value.toLowerCase())
            // 属性值含字符引用时可能被 HTML 解析器解码为 HTML encoding；标记为不确定并采用全量保守计数
            const namespaceUncertain = name === 'annotation-xml' && contextNamespace === 'math'
                && encodingAttr !== undefined
                && encodingAttr.value.includes('&')
            stack.push({ name, namespace: elementNamespace, annotationXmlHtmlIntegration, namespaceUncertain })
            if (stack.length > maxDepth) {
                maxDepth = stack.length
            }
            if (stack.length > limits.maxDepth) {
                return { bytes, tags, maxDepth, exceeded: 'depth' }
            }
        }
        index = nextIndex
    }
    return { bytes, tags, maxDepth }
}

export function validateFullTextHtml(html: string, limits: HtmlComplexityLimits = DEFAULT_HTML_COMPLEXITY_LIMITS): HtmlComplexityResult {
    if (typeof html !== 'string' || !html.trim()) {
        // PostlightParser 在 preparedResponse 为空字符串时会回退到自带的非 SSRF 守卫网络抓取
        throw new FullTextSkippedError('全文提取已跳过：HTML 内容为空')
    }
    const result = assessHtmlComplexity(html, limits)
    if (result.exceeded === 'bytes') {
        throw new FullTextSkippedError(`全文提取已跳过：HTML 体积超过限制（${result.bytes} > ${limits.maxBytes} 字节）`)
    }
    if (result.exceeded === 'tags') {
        throw new FullTextSkippedError(`全文提取已跳过：HTML 标签数量超过限制（${result.tags} > ${limits.maxTags}）`)
    }
    if (result.exceeded === 'depth') {
        throw new FullTextSkippedError(`全文提取已跳过：HTML 嵌套深度超过限制（${result.maxDepth} > ${limits.maxDepth}）`)
    }
    return result
}

/**
 * 显式禁止 PostlightParser 的自动跟随下一页抓取，避免通过恶意 HTML 产生额外网络请求。
 */
export function createPostlightParseOptions(html: string) {
    return {
        html,
        fetchAllPages: false as const,
    }
}

function sanitizeFullTextErrorMessage(error: unknown): string {
    const message = String(error ?? '').replace(/\s+/g, ' ').trim()
    if (!message) {
        return '未知错误'
    }
    // 解析器异常若包含标记片段，直接省略，避免把原始 HTML 写入日志
    if (/[<>]/.test(message)) {
        return '解析器返回异常（已省略详细内容）'
    }
    return message.slice(0, 200)
}

const nodeRequire = createRequire(__filename)
const POSTLIGHT_PARSER_PATH = nodeRequire.resolve('@cao-mei-you-ren/postlight_parser')

const FULL_TEXT_WORKER_SOURCE = `
const { parentPort, workerData } = require('worker_threads')
const parseOptions = workerData.parseOptions
if (!parseOptions || typeof parseOptions.html !== 'string' || !parseOptions.html.trim()) {
    parentPort.postMessage({ ok: false, error: 'HTML 内容为空' })
} else {
    const ParserModule = require(workerData.parserPath)
    const parser = ParserModule.default || ParserModule
    Promise.resolve()
        .then(() => parser.parse(workerData.url, parseOptions))
        .then((result) => {
            if (result && result.error) {
                parentPort.postMessage({ ok: false, error: String(result.message || '全文解析失败') })
                return
            }
            parentPort.postMessage({ ok: true, result })
        })
        .catch((error) => {
            parentPort.postMessage({ ok: false, error: String((error && error.message) || error || '全文解析失败') })
        })
}
`

export function parseFullTextHtml(
    url: string,
    html: string,
    options: { timeoutMs?: number, parserPath?: string } = {},
): Promise<FullText> {
    if (typeof html !== 'string' || !html.trim()) {
        return Promise.reject(new FullTextSkippedError('全文提取已跳过：HTML 内容为空'))
    }
    const timeoutMs = options.timeoutMs ?? FULL_TEXT_PARSE_TIMEOUT_MS ?? 15_000
    const parserPath = options.parserPath ?? POSTLIGHT_PARSER_PATH
    return new Promise((resolve, reject) => {
        let settled = false
        const worker = new Worker(FULL_TEXT_WORKER_SOURCE, {
            eval: true,
            workerData: {
                parserPath,
                url,
                parseOptions: createPostlightParseOptions(html),
            },
            resourceLimits: {
                maxOldGenerationSizeMb: 256,
            },
        })
        const timer = setTimeout(() => {
            settle(() => reject(new FullTextSkippedError(`全文提取已跳过：HTML 解析超时（超过 ${timeoutMs} ms）`)))
        }, timeoutMs)
        const cleanup = () => {
            clearTimeout(timer)
            worker.removeAllListeners()
            // 终止后忽略滞后 error，避免无监听器时触发未捕获异常
            worker.on('error', () => undefined)
            return worker.terminate().catch(() => undefined)
        }
        const settle = (callback: () => void) => {
            if (settled) {
                return
            }
            settled = true
            // 等待 worker 真正退出后再释放队列槽位，避免超时任务与后续 worker 重叠
            void cleanup().finally(callback)
        }
        worker.once('message', (payload: { ok?: boolean, result?: FullText, error?: string }) => {
            if (payload?.ok && payload.result && typeof payload.result === 'object') {
                settle(() => resolve(payload.result as FullText))
                return
            }
            if (payload?.ok) {
                settle(() => reject(new Error('全文提取失败：解析进程返回无效结果')))
                return
            }
            settle(() => reject(new Error(`全文提取失败：${sanitizeFullTextErrorMessage(payload?.error)}`)))
        })
        worker.once('error', (error: Error) => {
            settle(() => reject(new Error(`全文提取失败：${sanitizeFullTextErrorMessage(error?.message || error)}`)))
        })
        worker.once('exit', (code) => {
            if (!settled) {
                settle(() => reject(new Error(`全文提取失败：解析进程提前退出（code ${code}）`)))
            }
        })
    })
}

// 全局限制全文抓取/解析并发，防止多订阅、多文章同时解析耗尽 CPU/内存
export const fullTextQueue = new PQueue({ concurrency: Math.max(1, FULL_TEXT_CONCURRENCY ?? 2) })
