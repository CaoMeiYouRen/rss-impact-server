import { readFileSync } from 'fs'
import { resolve } from 'path'

const workspacePath = resolve(__dirname, '../../pnpm-workspace.yaml')
const lockfilePath = resolve(__dirname, '../../pnpm-lock.yaml')

function compareVersion(leftVersion: string, rightVersion: string): number {
    const left = leftVersion.split('.').map(Number)
    const right = rightVersion.split('.').map(Number)
    const length = Math.max(left.length, right.length)
    for (let index = 0; index < length; index++) {
        const difference = (left[index] ?? 0) - (right[index] ?? 0)
        if (difference !== 0) {
            return difference
        }
    }
    return 0
}

describe('依赖安全 override 基线', () => {
    const workspaceContent = readFileSync(workspacePath, 'utf8')
    const lockfileContent = readFileSync(lockfilePath, 'utf8')

    it('workspace overrides 应要求 js-yaml 4.x >= 4.3.3 与 ws 8.x >= 8.23.4', () => {
        expect(workspaceContent).toMatch(/^\s+js-yaml:\s*\^4\.3\.3$/m)
        expect(workspaceContent).toMatch(/^\s+ws:\s*\^8\.23\.4$/m)
    })

    it('lockfile 中 js-yaml 4.x 与 ws 8.x 不应残留受影响版本', () => {
        const jsYamlVersions = [...lockfileContent.matchAll(/^\s{2}js-yaml@([^:]+):/gm)].map((match) => match[1])
        const wsVersions = [...lockfileContent.matchAll(/^\s{2}ws@([^:]+):/gm)].map((match) => match[1])
        expect(jsYamlVersions.length).toBeGreaterThan(0)
        expect(wsVersions.length).toBeGreaterThan(0)

        for (const version of jsYamlVersions) {
            if (version.startsWith('4.')) {
                expect(compareVersion(version, '4.3.3')).toBeGreaterThanOrEqual(0)
            } else if (version.startsWith('3.')) {
                expect(compareVersion(version, '3.15.3')).toBeGreaterThanOrEqual(0)
            }
        }
        for (const version of wsVersions) {
            if (version.startsWith('8.')) {
                expect(compareVersion(version, '8.23.4')).toBeGreaterThanOrEqual(0)
            } else if (version.startsWith('7.')) {
                expect(compareVersion(version, '7.5.15')).toBeGreaterThanOrEqual(0)
            } else if (version.startsWith('6.')) {
                expect(compareVersion(version, '6.2.8')).toBeGreaterThanOrEqual(0)
            } else if (/^[0-5]\./.test(version)) {
                expect(compareVersion(version, '5.2.9')).toBeGreaterThanOrEqual(0)
            }
        }
        expect(lockfileContent).not.toMatch(/^\s{2}js-yaml@4\.3\.2:/m)
        expect(lockfileContent).not.toMatch(/^\s{2}ws@8\.23\.[123]:/m)
    })
})
