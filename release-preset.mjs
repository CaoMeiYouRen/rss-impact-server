import Handlebars from 'handlebars'
import createCmyrPreset from 'conventional-changelog-cmyr-config'

const compile = (source) => (context) => Handlebars.compile(source, { noEscape: true })({ ...context, commit: 'commit' })

/**
 * conventional-changelog-writer 9 要求 partial 为函数，
 * 而 conventional-changelog-cmyr-config 仍提供 Handlebars 字符串，这里做一层适配。
 */
export default async function createPreset() {
    const preset = await createCmyrPreset()
    const writer = preset.writer
    const header = writer.headerPartial
    const commit = writer.commitPartial
    const footer = writer.footerPartial
    const main = writer.mainTemplate

    Handlebars.registerPartial('header', header)
    Handlebars.registerPartial('commit', commit)
    Handlebars.registerPartial('footer', footer)

    const mainTemplate = compile(main)
    return {
        ...preset,
        writer: {
            ...writer,
            // writer 9 使用 template（而不是 mainTemplate），两者都设置以兼容不同版本
            template: mainTemplate,
            mainTemplate,
            headerPartial: compile(header),
            commitPartial: (context, commitData) => Handlebars.compile(commit, { noEscape: true })({ ...context, ...commitData, commit: 'commit' }),
            footerPartial: compile(footer),
        },
    }
}
