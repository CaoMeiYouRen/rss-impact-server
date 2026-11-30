import cmyr from 'semantic-release-cmyr-config'

const config = cmyr.default ?? cmyr
const preset = './release-preset.mjs'

// 通过本地 preset 路径加载最新 conventional-changelog-cmyr-config，避免解析到旧版
config.plugins = config.plugins.map((plugin) => {
    const [name, options] = Array.isArray(plugin) ? plugin : [plugin, undefined]
    if (name === '@semantic-release/commit-analyzer' || name === '@semantic-release/release-notes-generator') {
        return [name, { ...options, config: preset }]
    }
    return plugin
})

/** @type {import('semantic-release').GlobalConfig} */
export default config
