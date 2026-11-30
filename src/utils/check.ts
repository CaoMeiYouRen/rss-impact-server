import { In, ObjectLiteral, Repository } from 'typeorm'
import { transformQueryOperator } from './helper'
import { Role } from '@/constant/role'
import { AclBase } from '@/db/models/acl-base.entity'
import { User } from '@/db/models/user.entity'
import { HttpError } from '@/models/http-error'

function normalizeId(value: unknown): number | undefined {
    const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > Number.MAX_SAFE_INTEGER) {
        return undefined
    }
    return id
}

export function checkAuth(obj: AclBase, user: User) {
    if (user?.roles?.includes(Role.admin)) { // admin 无条件放行
        return true
    }
    const objUserId = obj?.user?.id || obj?.userId
    const userId = user?.id
    if (!objUserId) { // obj 未设置 user
        return false
    }
    if (!userId) { // 没有用户不允许
        return false
    }
    return objUserId === userId // user 仅允许操作自己的数据
}
/**
 * 普通用户只能把资源写到自己名下；admin 可以显式指定 userId。
 */
export function enforceUserId(user: User, body: Record<string, any>, currentUserId?: number): void {
    if (user?.roles?.includes(Role.admin)) {
        if (!body.userId) {
            body.userId = currentUserId ?? user.id
        }
        return
    }
    body.userId = user.id
}

/**
 * 校验请求体里关联资源的归属，避免把自己的资源关联到他人实体上。
 * 只校验带 userId 列的关联实体；admin 跳过。
 */
export async function assertOwnedRelations(
    repository: Repository<ObjectLiteral>,
    body: Record<string, any>,
    user: User,
): Promise<void> {
    if (user?.roles?.includes(Role.admin)) {
        return
    }
    const connection = repository.manager.connection
    for (const relation of repository.metadata.relations) {
        const targetMetadata = relation.inverseEntityMetadata
        if (!targetMetadata.columns.some((column) => column.propertyName === 'userId')) {
            continue
        }
        const ids = new Set<number>()
        const relationValue = body?.[relation.propertyName]
        if (relationValue !== undefined && relationValue !== null) {
            const values = Array.isArray(relationValue) ? relationValue : [relationValue]
            for (const value of values) {
                const id = normalizeId(value && typeof value === 'object' ? value.id : value)
                if (!id) {
                    throw new HttpError(400, `${relation.propertyName} 只允许关联已存在的资源`)
                }
                ids.add(id)
            }
        }
        // ManyToMany 的 joinColumns 指向自身外键，不能拿到目标表校验
        if (relation.isManyToOne || relation.isOneToOne) {
            for (const joinColumn of relation.joinColumns ?? []) {
                const value = body?.[joinColumn.propertyName]
                if (value === undefined || value === null) {
                    continue
                }
                const id = normalizeId(value)
                if (!id) {
                    throw new HttpError(400, `${joinColumn.propertyName} 必须是有效的 Id`)
                }
                ids.add(id)
            }
        }
        if (!ids.size) {
            continue
        }
        const targetRepository = connection.getRepository(targetMetadata.target) as Repository<ObjectLiteral>
        const ownedCount = await targetRepository.count({
            where: {
                id: In([...ids]),
                userId: user.id,
            } as any,
        })
        if (ownedCount !== ids.size) {
            throw new HttpError(403, `无权关联 ${relation.propertyName} 中的资源`)
        }
    }
}

/**
 * 读时过滤跨用户关联，兜底处理修复前已存在的存量数据。
 */
export function filterOwnedRelations<T extends { userId?: number }>(entity: T | null | undefined, relations: string[] = []): T | null | undefined {
    if (!entity) {
        return entity
    }
    for (const path of relations) {
        const [head, ...rest] = path.split('.')
        const value = (entity as any)[head]
        if (Array.isArray(value)) {
            const filtered = value.filter((item) => item && item.userId === entity.userId)
            if (rest.length) {
                filtered.forEach((item) => filterOwnedRelations(item, [rest.join('.')]))
            }
            ;(entity as any)[head] = filtered
        } else if (value && typeof value === 'object') {
            if (value.userId !== entity.userId) {
                ;(entity as any)[head] = undefined
            } else if (rest.length) {
                filterOwnedRelations(value, [rest.join('.')])
            }
        }
    }
    return entity
}

// 生成查询条件
export function getConditions(user: User, where: Record<string, any> = {}) {
    if (user?.roles?.includes(Role.admin)) { // admin 无条件放行
        return {
            ...transformQueryOperator(where),
        }
    }
    return {
        ...transformQueryOperator(where),
        userId: user.id,
    }
}
