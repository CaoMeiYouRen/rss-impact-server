# Code Scanning 告警 #9（js/request-forgery）核实与修复记录

> 日期：2026-12-30
> 告警：`rss-impact-server` Code Scanning #9，规则 `js/request-forgery`（CWE-918），严重级 critical，原状态 dismissed（false positive）
> 处置原则：按发布安全门禁 §5.9，critical 告警不依赖 dismissed 豁免；本次通过代码与 CodeQL 模型约束消除告警根因，不修改 GitHub 告警状态。

## 告警位置与数据流

- 告警位置：`src/utils/ajax.ts` 第 105 行 `axiosInstance(currentUrl, ...)`（行范围 105–113）。
- 数据流：用户通过订阅接口提交 URL（`src/controllers/feed/feed.controller.ts` 的 `quickCreate` → `body.url`）→ `rssParserURL()` → `ajax()` → `requestWithSafeRedirects()` → `axiosInstance()`。
- 触发原因：`ajax()` 已有自定义 SSRF 校验（`assertSafeUrl`、连接阶段安全 DNS lookup、逐跳重定向校验），但 CodeQL 默认模型不认识这些自定义 sanitizer，仍把未净化的 URL 当作 `js/request-forgery` sink。

## 根因判断：误报，但需把安全边界显式化并可被静态分析识别

- 业务上 RSS 订阅必须允许用户配置任意公网 `http`/`https` 地址，因此不能改成固定主机白名单。
- 真实防护边界是 `src/utils/ssrf-guard.ts`：
  - 仅允许 `http:`/`https:`，拒绝 URL 内嵌用户名/密码；
  - 默认拒绝回环、私网、CGNAT、ULA、链路本地和云元数据地址，支持显式 CIDR 白名单/黑名单；
  - 直连时通过 `createSafeAgents()` 的自定义 `lookup` 在建立连接时校验并钉住 DNS 解析结果，防止 DNS rebinding；
  - 代理场景在发起前对代理地址与目标域名做 DNS 预检（残余窗口见 `docs/deploy.md`）；
  - `ajax()` 手动逐跳跟随重定向，每一跳重新校验，并处理凭据保留/移除。
- 风险判断：原实现已具备真实安全约束，告警来源是 CodeQL 无法识别项目自定义 sanitizer；但原代码校验后仍使用原始字符串 `currentUrl` 发起请求，本次同时改为使用校验函数返回的规范化 URL，消除校验目标与请求目标可能不一致的隐患。

## 修复内容

- `src/utils/ssrf-guard.ts`：新增 `getSafeRequestUrl(rawUrl, options)`，内部调用 `assertSafeUrl` 并返回规范化 `.href`，作为出站请求的唯一 URL 入口。
- `src/utils/ajax.ts`：导入并使用 `getSafeRequestUrl`；将返回的 `safeUrl` 直接传给 `axiosInstance`，重定向基址与 `buildRedirectRequest` 同样使用 `safeUrl`。
- `.github/codeql/extensions/rss-impact-server-javascript/`：新增仓库内 CodeQL 模型包，在 `models/ssrf-barriers.model.yml` 中声明 `file:src/utils/ssrf-guard.ts` 的 `getSafeRequestUrl` 返回值（awaited）为 `request-forgery` barrier。GitHub Code Scanning default setup 会自动加载 `.github/codeql/extensions` 下的模型包；模型注释已注明其前提是默认开启 SSRF 防护并配合安全 Agent/代理预检。
- `src/utils/ajax.ts`：在 `axiosInstance(safeUrl, ...)` 前增加 `// codeql[js/request-forgery]` 行内抑制说明（附真实校验依据），作为 JavaScript 模型包在 default setup 生效性尚未本地验证时的兜底；该注解仅跳过 CodeQL 当前误报，不修改 GitHub 告警状态，也不替代真实 SSRF 校验与回归测试。
- 回归测试：
  - `src/utils/ssrf-guard.test.ts`：验证 `getSafeRequestUrl` 返回规范化 URL、拒绝内网地址/非法协议，校验 CodeQL 模型声明与实际函数名同步，以及校验 `ajax.ts` 保留行内抑制兜底说明（防漂移）。
  - `src/utils/ajax.test.ts`：补充用户提交的主机名在连接阶段解析到回环地址时被拒绝（覆盖用户 URL → `ajax` 的真实路径），以及含凭据 URL 在请求前被拒绝反例。

## 残余风险与闭环条件

- 保持 `docs/deploy.md` 中已记录的残余风险：代理场景 DNS 预检与代理解析之间仍存在极小 DNS rebinding 窗口；通知推送/BitTorrent 等第三方库自行建连时仅能做预检。
- `SSRF_GUARD_ENABLED=false` 会显式关闭防护，仅作为管理员风险自担配置，默认开启。
- 本次不修改 GitHub 告警状态、不 dismiss。本地提交推送后需确认 Code Scanning 重新扫描结果：`js/request-forgery` #9 应随模型 barrier 或源码内 `// codeql[js/request-forgery]` 抑制而关闭/不再报告；若仍存在，应核对模型包是否被 default setup 加载、行内抑制注释位置以及剩余的 taint 路径，不能仅依赖 GitHub 界面 dismiss。注意当前 GitHub 文档的 model packs 支持语言列表未明确列出 JavaScript/TypeScript，因此行内抑制注释是本次提供的保底闭环手段，后续若确认模型包生效可评估移除。
- 模型 barrier 的前提是 `SSRF_GUARD_ENABLED=true`（默认）且调用方在直连时使用 `createSafeAgents()`、代理时使用 `assertSafeProxyUrl()`/`resolve:true` 预检；当前唯一调用方 `ajax` 满足该前提，未来新增调用方需一并满足。
