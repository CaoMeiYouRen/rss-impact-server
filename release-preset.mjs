import createCmyrPreset from 'conventional-changelog-cmyr-config'

/**
 * conventional-changelog-cmyr-config 3.1.x 已适配 writer 9。
 * 通过本地 preset 路径加载，避免 release-notes-generator 从自身路径
 * 解析到旧版 3.0.0；同时修正 keyCommit 覆盖 context.commit 的问题。
 */
export default async function createPreset() {
    const preset = await createCmyrPreset()
    const template = preset.writer.template
    return {
        ...preset,
        writer: {
            ...preset.writer,
            template: (context) => template({ ...context, commit: 'commit' }),
        },
    }
}
