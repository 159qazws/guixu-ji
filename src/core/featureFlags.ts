// 功能开关(Feature Flag)的**客户端落地层**。
//
// 与 core/remoteConfig 同一手法:云侧下发一张覆盖表,这里落到内存:
//   · key 不在白名单 → 忽略(宁可不管,不可改坏);
//   · 未覆盖的 key 一律回落到 spec 的默认值,clearFeatureFlags 把整表打回默认;
//   · 单机(云功能关闭)从不拉取 —— 行为与没有这一层完全一致。
//
// 用途:新系统灰度上线、A/B、紧急关停。**入口在 flag 关闭时必须完全不渲染**,
// 避免半成品暴露(见各视图的 flag 判断)。
//
// 为什么用普通对象而不是 ref:业务热路径每个 tick 都可能读,覆盖只在「启动 / 同步」
// 两个时刻整体替换,不需要响应式,也不该给响应式付代价(与 remoteConfig 一致)。

export interface FlagSpec {
  key: string
  label: string
  /** 默认值:未覆盖时用它。内置内容默认 true;未上线的新系统默认 false */
  def: boolean
}

/** 功能开关白名单 —— 运营后台「功能开关」页与客户端共用同一份 */
export const FLAG_SPECS: FlagSpec[] = [
  { key: 'content.postgame', label: '终章余波内容(余波章)', def: true },
  // P1 运营系统(赛季通行证 / 常驻活动池):内容已铺满,默认开;
  // flag 只作紧急关停用(关时入口完全不渲染)
  { key: 'content.season', label: '赛季系统', def: true },
  { key: 'content.seasonBoss', label: '赛季主题讨伐与兑换', def: true },
  { key: 'content.activityPool', label: '常驻活动池(轮换位)', def: true },
  // P3 长线成长(修行簿/传承/收集总目标/里程碑纪元):常驻成长系统,默认开;
  // flag 只作紧急关停用(关时入口完全不渲染)
  { key: 'content.meta', label: '长线成长(修行簿/传承/收集/纪元)', def: true }
]

export const FLAG_BY_KEY: Record<string, FlagSpec> = Object.fromEntries(FLAG_SPECS.map((s) => [s.key, s]))

const current: Record<string, boolean> = {}
for (const s of FLAG_SPECS) current[s.key] = s.def

/** 读一个开关;未知 key 一律 false(未声明的开关不允许默认开) */
export function flag(key: string): boolean {
  return current[key] === true
}

/**
 * 应用云侧覆盖表(整表替换:先清回默认,再逐 key 写入)。
 * 返回真正生效的 key 列表,便于日志与测试。
 */
export function applyFeatureFlags(raw: unknown): string[] {
  clearFeatureFlags()
  const applied: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return applied
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!FLAG_BY_KEY[key]) continue
    if (typeof value !== 'boolean') continue
    current[key] = value
    applied.push(key)
  }
  return applied
}

/** 清空覆盖,回到默认(关闭云同步 / 登出时调用) */
export function clearFeatureFlags(): void {
  for (const s of FLAG_SPECS) current[s.key] = s.def
}

/** 当前生效开关快照(测试与调试用) */
export function flagSnapshot(): Record<string, boolean> {
  return { ...current }
}
