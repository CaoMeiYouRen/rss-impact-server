import { registerDecorator, ValidationOptions, isURL } from 'class-validator'
import { IsURLOptions } from 'validator'
import { isSocksUrl } from '@/utils/helper'
import { isSafeProxyUrl } from '@/utils/ssrf-guard'

export function IsHttpHttpsSocksSocks5Url(validationOptions?: ValidationOptions, isUrlOptions?: IsURLOptions) {
    return function (object: unknown, propertyName: string) {
        registerDecorator({
            name: 'isHttpHttpsSocksSocks5Url',
            target: object?.constructor,
            propertyName,
            options: validationOptions,
            validator: {
                validate(value: any) {
                    if (typeof value !== 'string') {
                        return false
                    }
                    try {
                        const url = new URL(value)
                        const protocol = url.protocol.toLowerCase()
                        const allowedProtocols = ['http:', 'https:', 'socks:', 'socks5:']
                        return allowedProtocols.includes(protocol)
                            && (isURL(value, isUrlOptions) || isSocksUrl(value))
                            && isSafeProxyUrl(value)
                    } catch {
                        return false
                    }
                },
                defaultMessage(): string {
                    return `${propertyName} must be a safe URL with http, https, socks or socks5 protocol (configure SSRF_ALLOWED_CIDRS or SSRF_ALLOW_PRIVATE_NETWORK for private proxies)`
                },
            },
        })
    }
}
