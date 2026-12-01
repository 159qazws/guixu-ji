// 每阶玩家可达的最强控制值 —— `enemyResists` 的封顶依据。
//
// 为什么必须单独成表:抗性能封多高,取决于「玩家这一阶手里最强的那门控制有多高」。
// 玩家侧 controlValue 在 data/tables/skills.ts 里是**写死**的常量
// (40/51/55/63/78/98),不随阶成长;玩家能不能拿到某门控制,取决于法宝技能池的 fromTier。
// 若抗性按boss 表曲线无限爬(tier12 → 4667),而玩家最强控制恒为 98,
// 则 tier≥7 的控制**必然失效** —— 五维抗性从「深度」变成「一堵墙」。
//
// 所以这张表回答的是反向问题:**tier t 时,玩家最多能控到多少?**
//
// 口径(逐条实测核对,不拍数):
// - 控制技能只在 data/tables/skills.ts 里那6 门(彩虹/寒冰诀/轩辕剑/造化玉碟/诛仙剑/封神榜),
//   其余技能 controlType 为 null(纯输出)。
// - 能否拿到由 data/artifactSkills.ts 的 fromTier 决定(法宝是唯一来源之一,
//   技能书只给无控制技能)。
// - 因此每阶上限 = 该阶可达控制技能里 controlValue 的最大值;
//   该阶无任何可达控制技能时取前一阶的值(抗性不得因此暴涨,否则早期就成了墙)。

/** 每阶可达控制技能的 id(依 data/artifactSkills.ts 的 fromTier 逐条核对) */
const TIER_CONTROLS: Record<number, string[]> = {
  1: ['caihong'],// 彩虹 51(fromTier 1)
  2: ['caihong'],
  3: ['caihong', 'xuanyuanjian'],// 轩辕剑 40(fromTier 3)
  6: ['caihong', 'xuanyuanjian', 'hanbingjue'],// 寒冰诀 55(洞府解锁)
  7: ['caihong', 'xuanyuanjian', 'hanbingjue'],
  8: ['caihong', 'xuanyuanjian', 'hanbingjue', 'zaohuayudie'],// 造化玉碟 63(fromTier 8)
  9: ['caihong', 'xuanyuanjian', 'hanbingjue', 'zaohuayudie', 'zhuxianjian'],// 诛仙剑 78(fromTier 9)
  10: [
    'caihong', 'xuanyuanjian', 'hanbingjue', 'zaohuayudie', 'zhuxianjian', 'fengshenbang'
  ]// 封神榜 98(fromTier 10)
}

/** controlValue 写死值(与 data/tables/skills.ts 逐字一致,改那边必须改这里) */
const CONTROL_VALUE: Record<string, number> = {
  caihong: 51,
  hanbingjue: 55,
  xuanyuanjian: 40,
  zaohuayudie: 63,
  zhuxianjian: 78,
  fengshenbang: 98
}

/**
 * 技能 id → 它破的是哪一维抗性。
 *
 * 必须与 combat 的 RESIST_KEY_OF 同一张映射(尤其**冰冻破的是「眩晕」那一格**,
 * 不是「冰冻」格 —— 抗性表里没有冰冻这一列)。这里复制一份而不是 import,
 * 是为了让这张「可达性」表不反向依赖战斗模块(数据层不该被 core 拖着走);
 * 两侧不一致由controlResist.spec.ts 断言。
 */
export const CONTROL_RESIST_KEY: Record<string, '眩晕' | '虚弱' | '魅惑' | '昏睡' | '禁法'> = {
  caihong: '魅惑',
  hanbingjue: '眩晕',
  xuanyuanjian: '昏睡',
  zaohuayudie: '昏睡',
  zhuxianjian: '昏睡',
  fengshenbang: '昏睡'
}

/**
 * 该阶玩家可达的最强 controlValue。
 *
 * 阶与阶之间**单调不减**(抗性封顶随之单调不减,不会某阶突然全控不动)。
 * 玩家尚无任何控制技能(理论最低阶)时返回 0 —— 调用方据此判定「该阶不该有抗性」。
 */
export function controlValueCapByTier(tier: number): number {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  let best = 0
  // 向上找:玩家在更高阶拿到的控制,在低阶也能拿到吗?不能 —— fromTier 是门槛。
  // 所以只认「门槛 ≤ t」的门;某一阶没登记则沿用上一阶的上限(不回落)。
  for (let lv = 1; lv <= t; lv++) {
    for (const id of TIER_CONTROLS[lv] ?? []) {
      best = Math.max(best, CONTROL_VALUE[id] ?? 0)
    }
  }
  return best
}

/** 该阶是否存在可达控制技能(全为 0 时抗性应为 0,否则玩家无论如何都控不动) */
export function hasControlAtTier(tier: number): boolean {
  return controlValueCapByTier(tier) > 0
}
/** 该阶玩家可达的「控制技能 id + 值」,按值升序。 */
export function reachableControlsAtTier(tier: number): { id: string; value: number }[] {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  const ids = new Set<string>()
  for (let lv = 1; lv <= t; lv++) for (const id of TIER_CONTROLS[lv] ?? []) ids.add(id)
  return [...ids]
    .map((id) => ({ id, value: CONTROL_VALUE[id] ?? 0 }))
    .filter((c) => c.value > 0)
    .sort((a, b) => a.value - b.value)
}

/**
 * 该阶玩家**实际能破**的抗性维度集合(去重后的抗性键)。
 *
 * 这是 enemyResists 选短板的**唯一合法来源**:短板若落在这个集合之外
 * (例如落在「虚弱」—— 玩家全游戏没有虚弱技能),那一维就成了永远打不破的死抗性,
 * 五维设计当场失效。实测踩过:散列随机的第一版把 t3 万骸之主的短板分到「虚弱 43」,
 * 而玩家 t3 只有魅惑与昏睡两门控制 ⇒ 那个boss 的五维里有一维是摆设。
 */
export function breakableResistKeysAtTier(tier: number): Set<'眩晕' | '虚弱' | '魅惑' | '昏睡' | '禁法'> {
  const out = new Set<'眩晕' | '虚弱' | '魅惑' | '昏睡' | '禁法'>()
  for (const c of reachableControlsAtTier(tier)) {
    const k = CONTROL_RESIST_KEY[c.id]
    if (k) out.add(k)
  }
  return out
}
