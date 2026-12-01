import { CONFIG_BY_KEY, CONFIG_SPECS, clampConfigValue } from '@/data/configKeys'

// 运行时可调数值的**客户端落地层**。
//
// 服务端只存一张「覆盖表」（GET /api/config），这里把它落到内存：
//   · key 不在白名单 / 值非法 → 直接忽略（宁可不管，不可改坏）；
//   · 值按 spec 的 [min,max] 夹取（服务端也夹一次，双保险）；
//   · **未覆盖的 key 一律回 constants 的默认值**，且 clearRemoteConfig 会把整张表打回默认
//     —— 单机玩家（云功能关闭）从不拉取，行为与没有这一层完全一致。
//
// 为什么用普通对象而不是 ref：业务热路径（cfg）每 tick 都读，
// 覆盖只在「启动 / 同步」这两个时刻整体替换，不需要响应式、也不该给响应式付代价。

const current: Record<string, number> = {}
for (const s of CONFIG_SPECS) current[s.key] = s.def

/** 读一个可调数值；未知 key 回 0（不会静默回 1 那种能被当成合法值的数） */
export function cfg(key: string): number {
  const v = current[key]
  return v === undefined ? 0 : v
}

/**
 * 应用服务端覆盖表（整表替换：先清回默认，再逐 key 夹取写入）。
 * 返回真正生效的 key 列表，便于日志与测试。
 */
export function applyRemoteConfig(raw: unknown): string[] {
  clearRemoteConfig()
  const applied: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return applied
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!CONFIG_BY_KEY[key]) continue
    const n = clampConfigValue(key, value)
    if (n === null) continue
    current[key] = n
    applied.push(key)
  }
  return applied
}

/** 清空覆盖，回到 constants 的默认值（关闭云同步 / 登出时调用） */
export function clearRemoteConfig(): void {
  for (const s of CONFIG_SPECS) current[s.key] = s.def
}

/** 当前生效值快照（测试与调试用） */
export function configSnapshot(): Record<string, number> {
  return { ...current }
}
