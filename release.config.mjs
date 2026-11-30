import cmyr from 'semantic-release-cmyr-config'

const config = cmyr.default ?? cmyr
const preset = './release-preset.mjs'

// conventional-changelog-writer 9 与 cmyr preset 的字符串模板不兼容，改用本地适配 preset
config.plugins = config.plugins.map((plugin) => {
    const [name, options] = Array.isArray(plugin) ? plugin : [plugin, undefined]
    if (name === '@semantic-release/commit-analyzer' || name === '@semantic-release/release-notes-generator') {
        return [name, { ...options, config: preset }]
    }
    return plugin
})

/** @type {import('semantic-release').GlobalConfig} */
export default config
