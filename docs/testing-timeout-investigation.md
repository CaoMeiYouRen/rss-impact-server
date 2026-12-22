# 测试超时排查（dependfix 沙箱 `pnpm test`）

> 日期：2026-12-22
> 关联巡检：dependfix run `68a6d771edc01f7f`（12-22）、`68a55e010640104b`（12-20）、`68a4146a01001ce6`（12-19）

## 现象

dependfix 沙箱连续多日执行 `pnpm test` 超时：

- 12-19：`timed out after 930936ms`，随后整仓 `execution_timeout`（30 分钟上限）
- 12-20：`timed out after 981187ms`，随后 `execution_timeout`
- 12-22：`timed out after 699819ms`，`verificationsFailed=1` / `verificationsPassed=4`

同期 GitHub Actions `Test` 工作流的 `pnpm run test` 步骤仅约 25 秒（run `50940996982`，01:04:34 → 01:04:59 UTC）。

## 根因

1. **Jest worker 数按宿主核数计算，未感知容器 CPU/内存配额**：dependfix 沙箱默认约 `--cpus=1 --memory=2g`，但 Node 的 `os.availableParallelism()` 在容器内仍返回宿主核数（8），Jest 默认启动 7 个 worker。每个 worker 通过 `ts-jest` 在冷缓存下做类型检查与编译，常驻内存约 300 MB，7 个 worker 超过 2 GB 内存并争抢 1 个 CPU 配额，导致严重内存抖动/GC 与超时。
2. **测试侧放大因素**：
   - `src/utils/ajax.test.ts` 每个用例调用 `jest.resetModules()` 后重新导入 `ajax`，连带重复加载 `helper` 中的 PostlightParser/turndown 等重型依赖；
   - `src/db/database-disk-error.test.ts` 的 `busy_timeout=10000` 用例在同一事件循环中持锁等待另一连接写入，实际总是白等 10 秒后失败（并未验证“等待后成功”）；
   - 冷缓存下 `ts-jest` 编译在单进程内累计内存接近 Node 默认堆上限（容器 2 GB 下约 1 GB），触发 OOM；多 worker 时则因并发编译争抢 1 CPU 并超过容器内存。

## 本地复现与验证

复现环境：`docker run --cpus=1 --memory=2g` 挂载仓库副本，镜像内 Node 26.13.1 / pnpm 11，首次运行无 Jest 缓存。

- 修复前：`pnpm test` 超过 10 分钟仍未完成（与 dependfix 699–981 秒超时一致），7 个 `jest-worker` 进程各占约 285–330 MB RSS；`maxWorkers: 2` 下出现容器 OOM 杀 worker；`maxWorkers: 1` 下 Node 堆达到约 1 GB 后 OOM。
- 修复后：同一 1 vCPU / 2 GB / 冷缓存环境下 `pnpm test` **约 59 秒**完成，`26 suites / 314 passed / 1 skipped`。

## 仓库侧修复

- `jest.config.ts`：`maxWorkers: 1`，单进程执行，避免按宿主核数创建过多 worker 争抢受限容器资源。
- `package.json` 的 `test` 脚本：显式 `--max-old-space-size=1280`，为单进程冷缓存编译留出堆余量，避免容器 2 GB / 默认约 1 GB 堆下 OOM。
- `src/utils/ajax.test.ts`：mock 掉仅需两个纯函数的 `helper`，避免每次 `resetModules` 重复加载重型依赖。
- `src/db/database-disk-error.test.ts`：用 worker 持锁 300ms 后提交，主连接通过 `busy_timeout` 自动等待并验证写入成功，移除无意义的 10 秒等待。

## 平台侧建议（dependfix，不在本仓库修改）

- 沙箱若按 cgroup/容器配额限制 CPU，可在执行验证命令时显式提供并发上限（例如设置环境变量或识别 cgroup `cpu.max`），避免 Node/Jest 按宿主核数扩展 worker。
- 保持“环境受限超时不得并入预存豁免”的口径，并在报告中保留长耗时命令与资源限制信息，便于后续区分仓库慢测试与沙箱资源不足。
