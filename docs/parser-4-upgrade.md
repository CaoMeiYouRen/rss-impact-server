# Postlight Parser 4.0.0 升级与适配说明

> 日期：2026-12-26
> 上游包：`@cao-mei-you-ren/postlight_parser`（npm 4.0.0，正式发布 tag `v4.0.0`）
> 影响范围：仅本仓库依赖升级、Node.js 运行时基线、CI 测试 Node 版本与文档记录；不涉及对外发布或推送。

## 上游 4.0.0 关键事实

- 正式版本：`4.0.0`（npm `latest=4.0.0`，`beta=4.0.0-beta.2`）；`engines.node` 为 `>=26.13.0`。
- 升级范围：`v3.0.3..4.0.0` 含两笔带 `!` / `BREAKING CHANGE:` 的提交（`e4f5dbc`、`e951e3d`），上游已记录 `Breaking-Review: owner 2026-12-25 approved-with-migration`，审计记录见 parser 仓库 `docs/audits/2026-12-26-formal-release-audit.md`、`MIGRATION.md`、`RELEASE.md`、`CHANGELOG.md`。
- 破坏性变化：
  - `e4f5dbc`：移除浏览器端构建、`browser` 字段、`src/shims/`、`jquery` 可选依赖与旧 Rollup/Browserify/Karma/CI 链路，构建迁移到 `tsdown`，包仅支持 Node.js。
  - `e951e3d`：Node.js 最低要求提升至 `>=26.13.0`，CI/Release 固定 Node 26.13.1；CJS 声明改为 `.d.ts`、ESM 声明为 `.d.mts`。
- 兼容性变化：4.0.0 的 `dist/mercury.cjs` 以 `module.exports = Parser` 导出，类型声明使用 `export = Parser`（3.0.3 为 `export { Parser as default }`）；`parse(url, { html, fetchAllPages, ... })` 的参数与返回字段保持兼容。
- 安全检查：上游仓库在自身工作区通过 `pnpm overrides` 与 `patches/domutils@4.1.2.patch` 将 `domutils` 固定到 4.1.2；该 override/patch 不会随 npm 发布包下发，4.0.0 的 `dependencies` 仍声明 `cheerio: ^1.2.0`。

## 本仓适配

- 依赖：`package.json` 中 `@cao-mei-you-ren/postlight_parser` 由 `^3.0.3` 升级为 `^4.0.0`（lockfile 解析 `4.0.0`）；同步更新 `pnpm-lock.yaml`，移除 3.0.3 的 `jquery`、`@postlight/ci-failed-test-reporter` 等旧依赖。未升级其他无关依赖。
- 安装策略：`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 增加 `@cao-mei-you-ren/postlight_parser@4.0.0`，以允许发布当日的安全升级通过 supply-chain 校验。
- Node.js 基线：
  - `package.json` 的 `engines.node` 由 `^22.23.5 || >=24.22.3` 调整为 `>=26.13.0`，与 parser 4.0.0 要求一致；Docker 运行时继续固定包含安全修复的 Node 26.13.1 基线。
  - `.github/workflows/test.yml` 的 `node-version` 由 `"22"` 调整为 `"26.13.1"`，避免 CI 测试在不受支持的 Node 22 上安装/运行 parser 4.0.0；其他工作流使用 `lts/*`（当前为 26.13.1）满足要求。
  - `README.md` 的 Node 徽章与依赖要求更新为 `>=26.13.0`。
- 源码兼容：`src/utils/fulltext.ts` 继续通过静态副作用 `import '@cao-mei-you-ren/postlight_parser'` 供 `@vercel/nft` 追踪依赖；Worker 内 `ParserModule.default || ParserModule` 同时兼容 3.x 默认导出与 4.0.0 的 CJS 导出；本仓使用本地 `FullText` 接口，不直接依赖 parser 类型声明，`parseFullTextHtml` 的 `fetchAllPages: false`、HTML 复杂度检查、Worker 超时/堆限制与并发队列保持不变。
- 依赖安全与豁免：本仓解析链仍为 `postlight_parser@4.0.0 → cheerio@1.2.0 → domutils@3.2.2`；由于上游 npm 包未下发 override/patch，`domutils` 告警状态不变，`docs/security-waivers.md` 已同步依赖链与说明并继续保留限期豁免（reviewBy 2027-03-31）。如后续决定复用上游 override/patch 提前关闭 domutils 告警，需另立变更评估全局依赖影响。
- 测试：补充 parser 4.0.0 集成回归测试，验证包版本、CJS 导出形态与真实 HTML 正文提取结果；现有全文抓取/Worker/复杂度扫描回归用例继续通过。

## 发布/版本说明提示

- 本次升级将本仓运行时最低 Node.js 版本提升至 `>=26.13.0`，属于对外可见的破坏性运行时基线变化；按当前任务约束未在提交消息中使用 `!` / `BREAKING CHANGE:` / `Breaking-Review:`，发布时应在版本说明中如实标注该 Node 版本要求与 parser 4.0.0 迁移说明。未触发任何 release、tag 或推送。

## 验证记录

- 定向测试：`src/utils/fulltext.test.ts`、`src/utils/fulltext-worker.test.ts`、`src/utils/helper-fulltext.test.ts` 通过（详见任务回执）。
- 全量质量门：`pnpm install --frozen-lockfile`、`pnpm run lint`、`pnpm run lint:md`、`pnpm run typecheck`、`pnpm run build`、`pnpm run docs:build`、`pnpm run test`、`pnpm run test:e2e`、`pnpm run test:startup` 通过；`pnpm audit` 仍为既有 domutils 2 high / 4 moderate（按豁免记录保持可见）。
