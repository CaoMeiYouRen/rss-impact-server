import path from 'path'
import type { Config } from 'jest'
import ms from 'ms'
import { transform, transformIgnorePatterns } from './jest.shared'

const config: Config = {
    moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/$1',
    },
    moduleFileExtensions: [
        'js',
        'json',
        'ts',
    ],
    rootDir: 'src',
    testRegex: '.test.ts$',
    transform,
    transformIgnorePatterns,
    coverageDirectory: path.resolve('./coverage'),
    testEnvironment: 'node',
    testTimeout: ms('2m'),
    // 单进程执行：受限容器（如 1 vCPU/2GB 沙箱）中 os.availableParallelism() 仍返回宿主核数，
    // 默认多 worker 会同时触发 ts-jest 编译与内存膨胀，导致 OOM/测试超时
    maxWorkers: 1,
}

export default config
