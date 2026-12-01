import type { CloudProvider } from './types'
import { createHttpProvider } from './httpProvider'
import { createMockProvider } from './mockProvider'

// provider 选择:配了 baseUrl → http,否则 mock。
// 关键保证:本模块**不产生任何副作用** —— 只有调用方(且云功能开启时)主动
// 调 getCloudProvider() 才会构造 provider;关闭状态下连 provider 都不会被建。

let override: CloudProvider | null = null
let cached: CloudProvider | null = null
let cachedBase = ''
let baseUrlOverride: string | null = null

/** 运行时覆盖 baseUrl(测试/调试用);传 null 回到环境变量。 */
export function setCloudBaseUrl(url: string | null): void {
  baseUrlOverride = url
  cached = null
}

/** 读取配置的服务端地址:运行时覆盖优先,其次构建期 VITE_CLOUD_BASE_URL,均无则空串(= mock) */
export function cloudBaseUrl(): string {
  if (baseUrlOverride !== null) return baseUrlOverride
  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env
  const v = env?.VITE_CLOUD_BASE_URL
  return typeof v === 'string' ? v.trim() : ''
}

/** 注入/清除自定义 provider(测试用);传 null 恢复默认选择逻辑。 */
export function setCloudProvider(provider: CloudProvider | null): void {
  override = provider
  cached = null
}

export function getCloudProvider(): CloudProvider {
  if (override) return override
  const base = cloudBaseUrl()
  if (!cached || cachedBase !== base) {
    cached = base ? createHttpProvider(base) : createMockProvider()
    cachedBase = base
  }
  return cached
}

export type { CloudProvider } from './types'
