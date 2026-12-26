# 全文提取（PostlightParser）安全缓解

> 日期：2026-12-24；2026-12-26 更新 parser 至 4.0.0
> 关联告警：`GHSA-42h4-gpjh-8xhf`（removeSubsets CPU，High）、`GHSA-67qx-9g9r-35qr`（getFeed 媒体放大，High）；依赖链 `@cao-mei-you-ren/postlight_parser@4.0.0 → cheerio@1.2.0 → domutils@3.2.2`。
> 豁免记录与复审条件见 [安全告警豁免](./security-waivers.md)。

## 背景

`getFullText`（`src/utils/helper.ts`）在 `feed.isFullText=true` 时对 RSS 条目中的 `article.link` 抓取并解析外部 HTML。当前依赖的 `cheerio@1.2.0` 固定 `domutils ^3.2.2`，上游修复已在 cheerio GitHub main 合入（PR #5863/#5869，issue #5852），但尚无包含 `domutils >=4.1.0` 的 npm 发布，无法直接安全升级。

## 已实施缓解（2026-12-24）

- **禁用自动翻页**：调用 `PostlightParser.parse` 时显式传 `fetchAllPages: false`，关闭 `collectAllPages()` 自带的下一页抓取，避免恶意 HTML 通过 `next_page_url` 触发绕过本仓 `ajax`/SSRF 守卫的 `postman-request` 请求；初始 HTML 仍由本仓 `ajax` 抓取并经过 SSRF 守卫（含逐跳重定向校验）。
- **抓取响应限制**：`getFullText` 的 `ajax` 请求使用 `maxContentLength` 和可配置超时（默认 2 分钟），限制响应体读取。
- **空响应防护**：`validateFullTextHtml`/`parseFullTextHtml` 拒绝空或纯空白 HTML，避免 PostlightParser 将空 `preparedResponse` 视为未提供 HTML，从而回退到其自带、未经过本仓 SSRF 守卫的 `postman-request` 抓取。
- **解析前复杂度检查**：在交给 PostlightParser/cheerio 之前进行轻量 HTML 词法扫描，超过体积、近似嵌套深度或标签数量上限时跳过全文提取并抛出 `FullTextSkippedError`；错误文案只包含统计值与限制，不包含原始 HTML（解析器异常信息若含标记片段会省略详细内容）。该跳过由 `tasks.service` 按文章捕获并记录日志，单篇文章失败不影响其它文章/订阅的 RSS 抓取与入库。扫描覆盖 HTML 命名空间 raw text、仅 void 元素忽略自闭合斜杠、畸形注释/CDATA 终止（外部内容 CDATA 段忽略）、SVG/MathML 各自命名空间与集成点/突破标签/闭合边界、常见可选结束标签（`li`/`dt`/`dd`/表格单元等），对畸形结构采用保守计数。
- **Worker 隔离与超时**：PostlightParser 解析在独立 `worker_threads` 中执行，设置 V8 老生代堆上限（`maxOldGenerationSizeMb: 256`）与解析超时；超时/异常时终止 worker、等待退出后释放队列槽位并降级跳过全文提取，不阻塞 NestJS 主事件循环。
- **全局并发限制**：`fullTextQueue`（`p-queue`）限制所有全文抓取/解析任务的并发数，避免多订阅、多文章同时触发大量解析。
- **未改动**：SSRF 私网/元数据阻断逻辑、RSS 抓取主流程、`isFullText` 默认值（仍为 `false`）与既有功能语义保持不变，不升级 `cheerio`；`postlight_parser` 已于 2026-12-26 升级至 4.0.0（见 [Postlight Parser 4.0.0 升级说明](./parser-4-upgrade.md)），本缓解措施继续生效。

## 配置项（`src/app.config.ts`）

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `FULL_TEXT_CONCURRENCY` | `2` | 全局全文抓取/解析并发上限（正整数） |
| `FULL_TEXT_MAX_HTML_BYTES` | `2097152`（2 MiB） | 响应体/HTML 体积上限，同时传给 `ajax` 的 `maxContentLength` |
| `FULL_TEXT_MAX_HTML_DEPTH` | `128` | 解析前扫描的近似嵌套深度上限 |
| `FULL_TEXT_MAX_HTML_TAGS` | `10000` | 解析前扫描的标签数量上限 |
| `FULL_TEXT_FETCH_TIMEOUT_MS` | `120000` | 初始 HTML 抓取超时（毫秒） |
| `FULL_TEXT_PARSE_TIMEOUT_MS` | `15000` | Worker 内 HTML 解析超时（毫秒） |

非法或小于 1 的配置回退默认值；设置时需评估对正常大页面全文抓取的影响。

## 残余风险

- 复杂度扫描为解析前启发式防护而非完整 HTML5 解析器：可能对少数不常见但合法的 HTML 产生误报并跳过全文提取，也可能与解析器对极端畸形标记的树构造存在差异；最终资源边界由输入体积、Worker 超时/堆上限与全局并发上限共同约束。
- 在限制以内的恶意 HTML 仍可能消耗有限 CPU；worker 的 `maxOldGenerationSizeMb` 仅约束 V8 老生代堆，整体仍受容器内存与 15 秒解析超时限制，不能完全消除 `domutils@3.2.2` 代码缺陷，需等待 cheerio 新版本升级后移除豁免。
- 超过限制的页面会跳过全文提取（保留 RSS 原文内容）；worker 每次解析有启动开销；慢抓取（最长 2 分钟）会占用并发队列槽位。
- `getFeed`（`GHSA-67qx-9g9r-35qr`）当前在本仓代码与 Postlight bundle 中无调用路径，随同一依赖升级关闭。
