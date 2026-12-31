# 依赖安全告警豁免记录（解释文档）

> 最后更新：2026-12-31
> **机器事实源**：仓库根 `.github/dependfix-waivers.json`（dependfix v0.2，`schemaVersion: 2`，source=dependabot）。本文件保留为豁免理由、缓解措施、残余风险与复审/移除条件的解释文档，不再作为机器事实源。
> **发布门禁状态**：本次仅完成台账迁移与类别更正，发布门禁尚未切换到 repo-v1；切换需另行授权并完成等价双跑与审计记录。
> 说明：无法立即安全升级的依赖告警须在机器事实源登记；豁免不隐藏 Dependabot/`pnpm audit`，告警保持可见。本轮迁移经 owner 确认：owner/approvedBy=`CaoMeiYouRen`、approvedAt=`2026-12-30`、reviewBy/expiresAt=`2027-03-31`；2026-12-31 按用户裁定将 `category` 由 `no-fix` 更正为 `mitigated`（见下文「豁免类别更正（2026-12-31）」）。

## 豁免清单

| 告警 | 严重级 | 受影响组件 | 本仓解析版本 | 状态 | reviewBy |
|---|---|---|---|---|---|
| `GHSA-42h4-gpjh-8xhf` / CVE-2026-145165（removeSubsets CPU） | High | `domutils`（`>=1.3.0 <=4.0.2`） | `domutils@3.2.2` | 有条件豁免（`mitigated`，带缓解） | 2027-03-31 |
| `GHSA-67qx-9g9r-35qr` / CVE-2026-145164（getFeed 媒体放大） | High | `domutils`（`>=2.8.0 <=4.0.2`） | `domutils@3.2.2` | 有条件豁免（`mitigated`，当前路径不可达） | 2027-03-31 |

同依赖的 4 条 moderate 告警（`GHSA-qx47-vpjg-465w`、`GHSA-f3vc-4w2g-4762`、`GHSA-5pwf-qwq7-cwxj`、`GHSA-pvqx-4ghw-x6gp`）由同一 `domutils` 升级一并关闭，随上表共同复审；不在本表单独拆分。

## 依赖链与无法升级原因

- 生产链：`@cao-mei-you-ren/postlight_parser@4.0.0 → cheerio@1.2.0 → domutils@3.2.2`；`cheerio` 的 `domutils` 直接依赖声明为 `^3.2.2`。
- 修复版本：`domutils@4.1.0`（npm 最新 4.1.2，ESM-only，需 Node `>=20.19.0`，并升级 `domhandler@6`/`dom-serializer@3`/`domelementtype@3`）。
- 无法直接 override `domutils@4.1.2`：`cheerio@1.2.0` 与其不兼容（实测 `cheerio.load/find` 报 `TypeError: adapter.isTag is not a function`），且 `cheerio` 无已发布兼容版本；`@cao-mei-you-ren/postlight_parser@4.0.0` 仍声明依赖 `cheerio ^1.2.0`，其仓库内通过 `pnpm overrides` + `patches/domutils@4.1.2.patch` 使用 4.1.2 的做法不会随 npm 包发布，对本仓依赖解析不生效。
- 上游状态（2026-12-26 只读核对）：`postlight_parser@4.0.0` 已发布（Node `>=26.13.0`）；`cheerio` GitHub main 已升级 `domutils ^4.1.2` / `htmlparser2 ^12` / `parse5 ^8.1.1`（PR #5863、#5869 已合并），issue #5852 跟踪依赖漏洞并等待发版；npm 最新仍为 `cheerio@1.2.0`（2026-01-23 发布）。
- 另外 dev 链 `@lint-md/cli@2.0.0 → eslint-plugin-html@7.1.0 → htmlparser2@8.0.2 → domutils@3.2.2` 也会命中同一 `domutils` 告警，仅影响开发/构建工具，不纳入本运行时豁免的暴露面结论，但 `pnpm audit` 全量输出会继续显示。

## 缓解措施（2026-12-24 已实施）

- 空/纯空白 HTML 直接跳过，避免 PostlightParser 空 `preparedResponse` 回退到其自带无 SSRF 守卫抓取。
- 全文提取解析前以轻量 HTML 词法扫描限制体积（默认 2 MiB）、近似嵌套深度（默认 128）、标签数量（默认 10000）；覆盖 void/非 void 自闭合、畸形注释/CDATA、SVG/MathML 各自命名空间与集成点/突破标签/闭合边界、常见可选结束标签；超限跳过并记录脱敏日志（`FullTextSkippedError`，不回显 HTML；解析异常含标记片段时省略详细内容）。
- 初始 HTML 抓取受 `ajax` SSRF 守卫与可配置超时、`maxContentLength` 约束；`getFullText` 显式传 `fetchAllPages: false`，禁止 PostlightParser 自动请求 `next_page_url`，消除额外抓取绕过 SSRF 风险。
- PostlightParser 解析移至受控 `worker_threads`（V8 老生代堆上限 256 MB、默认 15 秒超时，超时终止并等待退出），并用全局 `p-queue` 限制全文抓取/解析并发（默认 2），避免阻塞 Node 主事件循环。
- 详见 [全文提取安全缓解](./fulltext-mitigation.md)。

## 残余风险

- `GHSA-42h4-gpjh-8xhf`：`removeSubsets` 路径在 `feed.isFullText=true` 时经 `getFullText → PostlightParser → cheerio.find()` 可达；扫描器为启发式而非完整 HTML5 解析器，限制内或极端畸形 HTML 仍可能消耗有限 CPU/内存，最终由 Worker 超时/堆上限与并发约束降低影响，但缺陷仍存在于 `domutils@3.2.2` 依赖中；超限或极端合法页面会跳过全文提取。
- `GHSA-67qx-9g9r-35qr`：当前代码与 Postlight bundle 无 `getFeed`/`parseFeed` 调用，正常路径不可达；若后续新增 `domutils.getFeed`/`htmlparser2.parseFeed` 调用则风险上升。
- 超限/空页面跳过全文提取（保留 RSS 原始内容）属于预期降级；worker 启动带来少量开销，慢抓取会占用并发队列槽位。

## 复审与移除条件

- **reviewBy：2027-03-31**。到期前若上游仍未发布兼容版本，需重新评估延期（经用户确认并更新 `.github/dependfix-waivers.json` 的 `reviewBy`/`approvedAt`/`expiresAt` 及本文档）或启动解析库替换（候选：`@mozilla/readability` + DOM 实现等，另立任务评估）。
- **提前移除条件**：cheerio 发布依赖 `domutils >=4.1.0` 的版本后，升级/override cheerio（及必要时 `postlight_parser` 依赖），运行 `pnpm install --frozen-lockfile`、质量门与全文抓取回归测试，确认 `pnpm audit` 中对应 domutils 告警清零后移除两条豁免记录；若为 cheerio 首版升级则同步验证 `PostlightParser` 兼容性。
- 每次移除/变更依赖时复核机器事实源 `.github/dependfix-waivers.json` 与本解释文档；当前 Dependabot 与 `pnpm audit` 告警状态保持原样，不操作 GitHub issue/PR 或告警状态（后续如需关闭/忽略须另行授权）。

## 迁移记录（2026-12-30）

- 用户 2026-12-30 确认两条 domutils High 候选及审批元数据：owner/approvedBy=`CaoMeiYouRen`、approvedAt=`2026-12-30`、reviewBy/expiresAt=`2027-03-31`、category=`no-fix`、ticket=`docs/security-waivers.md`；正式条目见 `.github/dependfix-waivers.json`（schemaVersion 2）。
- 只读验证：dependfix `gate --profile daily --waiver-source repo-v1` 返回 `validEntries=2`、`invalidWaiverEntries=0`、`alertsWaived=2`（#370/#371）、`effectiveUnfixed=1`（仅 Code Scanning #9 dismissed critical 阻断）；`gate-reconcile --profile daily --legacy-format none` 相对 `none` 基线记录 `falsePassInRepoV1=2`，原因是 `none` 基线没有任何豁免，不代表旧人工台账语义差异；旧人工台账在迁移前为权威，本文件保留理由、残余风险与移除条件。
- 发布门禁未切换到 repo-v1，默认发布门禁/豁免来源保持现状；后续切换需另行授权并完成等价双跑与审计记录。Code Scanning Critical #9 不生成豁免候选且永不豁免。

## 豁免类别更正（2026-12-31）

- 用户 2026-12-31 裁定（`dec_dab04f39`）：`domutils@4.1.0` 已存在修复版本，本仓保留 `3.2.2` 是因 `cheerio@1.2.0` 与 `domutils@4.x` 不兼容，并非上游无修复版本，`no-fix` 语义不符；两条 domutils waiver 的 `category` 由 `no-fix` 更正为 `mitigated`，其余字段（`compensatingControls`、`owner`/`approvedBy`、`approvedAt`、`reviewBy`/`expiresAt`、`reason`、`installedVersion` 等）保持不变；原 `approvedAt=2026-12-30` 保留为原审批日期，类别更正依据另记为本节 2026-12-31 裁定。
- dependfix v0.2 语义：`mitigated` 适用于带有效补偿控制 / 路径不可达但仍保留漏洞组件的 open High 告警，可用于 non-release（daily/weekly/phase-close）repo-v1 预览匹配；但 release 受控 repo-v1 仍仅接受 `no-fix` / `hard-fix`，因此本次类别更正后两条条目不作为发布放行依据（发布门禁仍未切换 repo-v1、默认保持 `none`）。
- 只读复核（2026-12-31，命令含 `--code-scanning`）：`dependfix gate --profile daily --waiver-source repo-v1 --code-scanning` 校验 `validEntries=2`、`invalidWaiverEntries=0`、`expiredWaiverEntries=0`，两条均以 `mitigated` 命中 #370/#371；因 Code Scanning Critical #9 已在推送 `9cbec01` 后转为 `fixed`，本次 `effectiveUnfixed=0`、`blocking=[]`（2026-12-30 记录中的 `effectiveUnfixed=1` 对应当时 #9 仍为 dismissed critical 的状态，非豁免变化）；无需修改 `SECURITY.md`（仅引用机器事实源与本文）。
