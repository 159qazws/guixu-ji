import { gn, gnMulN, gnValue, type GNum } from '@/utils/gnum'
import type { EquipmentInstance } from '@/types'
import { affixDef } from '@/data/affixes'
import { templateDef } from '@/data/equipment'
import { qualityByRank } from '@/data/qualities'

// 分解:返还 = 底材(按品质档)+ 强化投入的八成。
// **优先读实例上的账本 `invested`** —— 折扣是当时那一身装束算出来的,只有账本记得住。
// 这条保证「强化再拆」永远拿不回本,不构成套利。

export const DECOMPOSE_DUST = [0, 2, 5, 10, 18, 30, 48, 70, 100, 150]
export const DECOMPOSE_REFUND_RATE = 0.8

/** 这件器物身上有多少投入 */
export function enhanceInvested(item: EquipmentInstance): { dust: number; stone: number } {
  return item.invested ?? { dust: 0, stone: 0 }
}

export function salvageOf(item: EquipmentInstance): { dust: number; stone: GNum } {
  const base = DECOMPOSE_DUST[Math.min(item.qualityRank, DECOMPOSE_DUST.length - 1)] ?? 0
  const inv = enhanceInvested(item)
  return {
    dust: Math.round(base + inv.dust * DECOMPOSE_REFUND_RATE),
    stone: gn(inv.stone * DECOMPOSE_REFUND_RATE)
  }
}

/**
 * 熔炼值入账量(§13.1「累计熔炼」)。
 *
 * 原先是「累计熔炼」徒有文案却无发放者 —— 整条货币在实现里是死的。
 * 与分解返还**同用品质档那把尺**(DECOMPOSE_DUST),不另造第二套曲线:
 * 单件 2~150,与「熔掉的器件越贵重、累计越快」的直觉一致。
 */
export function smeltValueOf(item: EquipmentInstance): number {
  return DECOMPOSE_DUST[Math.min(item.qualityRank, DECOMPOSE_DUST.length - 1)] ?? 0
}

// ---------- 重铸 ----------

export const REFORGE_STONE_BASE = 25
export const REFORGE_SEAL_LOAD = 0.6

/** 重铸成本:只与阶数挂钩,**没有次数项** —— 同一件第一次与第两百次一个价 */
export function reforgeCost(item: EquipmentInstance, stoneByTier: (tier: number, n: number) => GNum): GNum {
  const tier = templateDef(item.templateId).tier
  return stoneByTier(tier, REFORGE_STONE_BASE)
}

/** 可重铸位:至少留一个,免得把词条位全封死 */
export function sealCapacity(item: EquipmentInstance): number {
  return Math.max(0, item.affixes.length - 1)
}

/**
 * 洗炼价目:基础重铸价 ×(1 + REFORGE_SEAL_LOAD × 锁定条数)。
 *
 * 锁得越多、单价越贵 —— 锁定的意义是「先保住已有的好条,再单洗剩下的」,
 * 代价必须真实,否则玩家会一律全锁再洗。基数与 reforgeCost 完全同源,不另立曲线。
 * 锁定上限不在此函数内判(那是 sealCapacity 的活),这里只算价。
 */
export function washCost(
  item: EquipmentInstance, lockedCount: number,
  stoneByTier: (tier: number, n: number) => GNum
): GNum {
  const base = reforgeCost(item, stoneByTier)
  return gnMulN(base, 1 + REFORGE_SEAL_LOAD * Math.max(0, lockedCount))
}

// ---------- 一键换装 ----------

export const POWER_ATK_W = 3
export const POWER_DEF_W = 2
export const POWER_HP_W = 0.15

/**
 * 战力分:平铺三维 + 暴击联乘 + 词条折算。
 * **品质/阶数/强化都不当主键** —— 按「品质→层级→强化→词条」粗排会把强化满的老装备
 * 压在高品位新鲜胚子之下,所以品质只作同分平手裁决。
 */
export function equippablePower(item: EquipmentInstance): number {
  const mods: Record<string, number> = {}
  for (const a of item.affixes) {
    const key = affixDef(a.affixId).key
    mods[key] = (mods[key] ?? 0) + a.value
  }
  const crit = (mods.critRate ?? 0) * (1 + (mods.critDamage ?? 0))
  const flat = item.attack * POWER_ATK_W + item.defense * POWER_DEF_W + item.maxHp * POWER_HP_W
  const affixValue = Object.entries(mods)
    .filter(([k]) => k !== 'critRate' && k !== 'critDamage')
    .reduce((s, [, v]) => s + v * 600, 0)
  return flat + crit * 3000 + affixValue + item.speed * 60
}

/** 同分时:品质高者优先;再同则阶数高者优先 */
export function compareForEquip(a: EquipmentInstance, b: EquipmentInstance): number {
  const pa = equippablePower(a)
  const pb = equippablePower(b)
  if (Math.abs(pa - pb) > 1e-6) return pa - pb
  const qa = qualityByRank(a.qualityRank).rank
  const qb = qualityByRank(b.qualityRank).rank
  if (qa !== qb) return qa - qb
  return templateDef(a.templateId).tier - templateDef(b.templateId).tier
}

// ---------- 自动裁决 ----------

export const SMART_KEEP_PERFECT_ROLL = 0.9

export interface KeepVerdict { keep: boolean; reason: string }

export interface SmartKeepConfig {
  enabled: boolean
  minQuality: number
  keepPerfectRolls: boolean
  keepCoreAffix: boolean
}

export const DEFAULT_SMART_KEEP: SmartKeepConfig = {
  enabled: true, minQuality: 3, keepPerfectRolls: true, keepCoreAffix: true
}

/**
 * 总闸:四条保留规则,**顺序重要**。
 * ① 有投入(强化过/上锁)—— 身上的投入只有本人能决定,先于品质判定;
 * ② 品质达线;③ 词条近满;④ 含主流派核心词条。
 */
export function keepVerdict(item: EquipmentInstance, cfg: SmartKeepConfig = DEFAULT_SMART_KEEP): KeepVerdict {
  if (!cfg.enabled) return { keep: true, reason: '自动裁决已关' }
  const inv = enhanceInvested(item)
  if (item.locked) return { keep: true, reason: '已上锁' }
  if (inv.dust > 0 || inv.stone > 0) return { keep: true, reason: '身上有你的投入' }
  if (item.qualityRank >= cfg.minQuality) return { keep: true, reason: `品质达线(≥${cfg.minQuality}品)` }
  if (cfg.keepPerfectRolls && item.affixes.some((a) => a.roll >= SMART_KEEP_PERFECT_ROLL)) {
    return { keep: true, reason: '词条近满' }
  }
  if (cfg.keepCoreAffix && item.affixes.some((a) => affixDef(a.affixId).weight <= 30)) {
    return { keep: true, reason: '含稀有词条' }
  }
  return { keep: false, reason: '无投入、品质未达线、词条平庸' }
}

/** 行囊满时挤掉谁:战力最低且没有投入的那件 */
export function compareEvictable(a: EquipmentInstance, b: EquipmentInstance): number {
  const ia = enhanceInvested(a).dust + enhanceInvested(a).stone
  const ib = enhanceInvested(b).dust + enhanceInvested(b).stone
  if ((ia > 0) !== (ib > 0)) return ia > 0 ? 1 : -1
  return equippablePower(a) - equippablePower(b)
}

// ---------- 批量销毁 ----------

export interface SalvageOptions {
  /** 每槽位保留战力最高的一件(默认开:免得把当前最好的备用件也拆了) */
  keepBestPerSlot?: boolean
  /** 把有投入(强化过)的也一并拆(默认关 —— 拆了只返还八成投入) */
  includeInvested?: boolean
  /**
   * 「全部未装备」档(默认关):除上锁外,未装备的一律进候选。
   * 默认关是为了不惊扰既有调用点;UI 的「一键销毁」默认走这一档 ——
   * 玩家点它就是要清空行囊,而不是听我们替他决定哪些「值得留」。
   */
  includeAll?: boolean
}

export interface SalvageKept {
  item: EquipmentInstance
  reason: string
}

export interface SalvagePlan {
  /** 将被销毁的器物 */
  targets: EquipmentInstance[]
  /** 被保留的器物及理由 —— 让玩家看懂「为什么这件没被拆」 */
  kept: SalvageKept[]
  /** 预计返还 */
  refund: { dust: number; stone: number }
}

/**
 * 选出「一键销毁」该拆哪些。
 *
 * 判断一律走既有的 `keepVerdict` —— 那套规则（上锁 / 有投入 / 品质达线 / 词条近满）
 * 是项目已经写好的「这件值不值得留」口径，只是此前从未被接线。
 * 这里把它接上，而不是另造第三套判断（acquire 的超容回收是第二套，已在别处收口）。
 *
 * 两档口径（由 opts.includeAll 择一）：
 *   · 「全部未装备」—— 未装备即入候选，只放过上锁的（上锁是玩家亲手划的「别碰」线）；
 *   · 「智能保留」（默认）—— 再叠 keepVerdict / 最强备用件的保留规则。
 *
 * 纯函数：不改任何状态，供 UI 先看预览、再决定是否执行。
 */
export function salvageCandidates(
  items: EquipmentInstance[],
  equippedUids: string[],
  opts: SalvageOptions = {}
): SalvagePlan {
  const keepBestPerSlot = opts.keepBestPerSlot ?? true
  const includeInvested = opts.includeInvested ?? false
  const includeAll = opts.includeAll ?? false
  const equipped = new Set(equippedUids)

  const targets: EquipmentInstance[] = []
  const kept: SalvageKept[] = []

  // 先按槽位分组，找出每组战力最高者（可选保留）
  const bestBySlot = new Map<string, string>()
  if (keepBestPerSlot && !includeAll) {
    for (const it of items) {
      if (equipped.has(it.uid)) continue
      const slot = templateDef(it.templateId).slot
      const cur = bestBySlot.get(slot)
      if (!cur) { bestBySlot.set(slot, it.uid); continue }
      const curItem = items.find((x) => x.uid === cur)
      if (curItem && compareForEquip(it, curItem) > 0) bestBySlot.set(slot, it.uid)
    }
  }
  const bestUids = new Set(bestBySlot.values())

  for (const it of items) {
    // 已装备的一律不动 —— 这就是「未装备」三字的字面要求
    if (equipped.has(it.uid)) continue

    // 上锁的恒不动 —— 上锁就是「别碰」，任何档位都不越这条线
    if (it.locked) {
      kept.push({ item: it, reason: '已上锁' })
      continue
    }

    // 「全部未装备」档：到这儿就算数，不再替玩家判断「值不值得留」
    if (includeAll) {
      targets.push(it)
      continue
    }

    const inv = enhanceInvested(it)
    const hasInvested = inv.dust > 0 || inv.stone > 0
    // 有投入的默认保留：拆了只返还八成，等于替玩家亏掉两成
    if (hasInvested && !includeInvested) {
      kept.push({ item: it, reason: '身上有你的投入' })
      continue
    }
    // 其余走既有裁决
    const verdict = keepVerdict(it)
    if (verdict.keep) {
      kept.push({ item: it, reason: verdict.reason })
      continue
    }
    if (bestUids.has(it.uid)) {
      kept.push({ item: it, reason: '本槽位最强备用' })
      continue
    }
    targets.push(it)
  }

  const refund = targets.reduce(
    (acc, it) => {
      const back = salvageOf(it)
      return { dust: acc.dust + back.dust, stone: acc.stone + gnValue(back.stone) }
    },
    { dust: 0, stone: 0 }
  )

  return { targets, kept, refund }
}

// ---------- 批量强化 ----------

export interface EnhanceStep {
  item: EquipmentInstance
  /** 这是第几次强化(1 起) */
  step: number
  dustCost: number
  stoneCost: GNum
  /** 按「前面的都强过之后」的余量判断,不是按当前余量 */
  affordable: boolean
  /** 强不了时的原因(能强则为空串) */
  reason: string
}

export interface EnhancePlan {
  steps: EnhanceStep[]
  /** 实际能强化的件数(affordable 为真的那些,且是连续的前缀) */
  count: number
  totalDust: number
  totalStone: number
  /** 剩多少(按能强的部分算) */
  leftDust: number
  leftStone: number
}

export interface EnhanceBudget {
  dust: number
  stone: number
}

/**
 * 算「一键强化已穿装备」会怎么走。
 *
 * 与一键销毁同一纪律:**预览与执行算同一个函数** ——
 * 否则「看到的合计」与「真扣的合计」会不一致,那比不做预览更糟。
 *
 * 关键点是**顺序递减**:第 1 件强化后余量就少了,可能撑不到第 2 件。
 * 所以这里逐件模拟扣减(而不是各件独立判断后求和)—— 否则预估的合计会偏大,
 * 玩家按预览备好了尘,执行时却只强了一半。
 *
 * 成本函数由调用方注入(与 reforgeCost 同一手法),避免 core 反向依赖 store。
 */
export function enhancePlan(
  items: EquipmentInstance[],
  budget: EnhanceBudget,
  cost: { dust: (step: number) => number; stone: (it: EquipmentInstance, step: number) => GNum }
): EnhancePlan {
  const steps: EnhanceStep[] = []
  let leftDust = budget.dust
  let leftStone = budget.stone
  let totalDust = 0
  let totalStone = 0

  for (const item of items) {
    const step = (item.invested?.times ?? 0) + 1
    const dustCost = cost.dust(step)
    const stoneCost = cost.stone(item, step)
    const stoneNum = gnValue(stoneCost)

    let affordable = true
    let reason = ''
    if (leftDust < dustCost) { affordable = false; reason = `器灵尘不足(需 ${dustCost},余 ${leftDust})` }
    else if (leftStone < stoneNum) { affordable = false; reason = '灵石不足' }

    if (affordable) {
      leftDust -= dustCost
      leftStone -= stoneNum
      totalDust += dustCost
      totalStone += stoneNum
    }
    steps.push({ item, step, dustCost, stoneCost, affordable, reason })
  }

  // 只能强「连续的前缀」——前一件强不了,后一件即便够也不该跳过去强,
  // 否则玩家看到的件数与实际不一致(而且跳着强化没有道理)
  const firstBlocked = steps.findIndex((s) => !s.affordable)
  return {
    steps,
    count: firstBlocked === -1 ? steps.length : firstBlocked,
    totalDust,
    totalStone,
    leftDust,
    leftStone
  }
}

export { gnValue }
