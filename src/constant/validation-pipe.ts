import { ValidationPipeOptions } from '@nestjs/common'
import { __DEV__ } from '@/app.config'

/**
 * 全局请求体校验配置。
 * main.ts 与集成测试共用，避免测试复制生产配置后产生漂移。
 */
export const VALIDATION_PIPE_OPTIONS: ValidationPipeOptions = {
    transform: true,
    whitelist: true,
    skipUndefinedProperties: true,
    enableDebugMessages: __DEV__,
}
