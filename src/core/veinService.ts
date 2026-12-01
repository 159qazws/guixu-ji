import type { VeinId } from '@/data/veins'
import { VEINS, VEIN_SWITCH_MULT, veinMods, veinRoom } from '@/data/veins'
import { gnMulN, type GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import { useDongfu } from '@/stores/dongfu'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'

// 灵脉投资:点数分配 + 主脉方向。容量 100/主70/副30 是全部张力的来源。

/** 深处加价:每投满 10 点,单点价上抬 25%,封顶 4 倍 */
export const VEIN_COST_POINTS_PER_STEP = 10
export const VEIN_COST_STEP = 0.25
export const VEIN_COST_MAX_MULT = 4

/** 已投总点数(主脉 + 副脉合计;坏值不计数) */
export function veinTotalPoints(): number {
  const d = useDongfu()
  return Object.values(d.veinPoints).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0)
}

/** 单点价的深处倍率(纯函数,供面板预估与 spec 共用一份口径) */
export function veinCostMult(total = veinTotalPoints()): number {
  const steps = Math.floor(Math.max(0, total) / VEIN_COST_POINTS_PER_STEP)
  return Math.min(VEIN_COST_MAX_MULT, 1 + VEIN_COST_STEP * steps)
}

/**
 * 单点价:基价仍走 stoneByTier(唯一价格曲线),再乘「深处倍率」。
 * 投得越深越贵 —— 这是既有系统的长期灵石出口,不另开第二套价格表。
 */
export function veinPointCost(): GNum {
  const player = usePlayer()
  const tier = Math.min(12, player.major + 1)
  return gnMulN(stoneByTier(tier, 12), veinCostMult())
}

export function switchCost(): GNum {
  /* 转脉费 = 单点价 × 20 倍:改方向代价高昂,但不必推倒重来 */
  return gnMulN(veinPointCost(), VEIN_SWITCH_MULT)
}

export function veinRoomOf(id: VeinId): number {
  const d = useDongfu()
  return veinRoom(id, d.veinPoints, d.veinMain)
}

/**
 * ⚠️ 当前生产未接(无外部调用)。灵脉加成真正生效处是 stores/dongfu.panelMods ——
 * 那里直接调 data/veins.veinMods,本函数是同一实现的冗余包装。
 * 若要接:统一到 panelMods 那一处,勿再开第二个入口。
 */
export function veinModsOf() {
  return veinMods(useDongfu().veinPoints)
}

export function investVein(id: VeinId): { ok: boolean; reason: string } {
  const dong = useDongfu()
  const res = useResources()
  const ui = useUi()
  if (veinRoomOf(id) <= 0) return { ok: false, reason: '此脉已满或总量已尽' }
  if (!res.spendStone(veinPointCost())) return { ok: false, reason: '灵石不足' }
  // 首投自动定主脉
  if (!dong.veinMain) dong.veinMain = id
  dong.veinPoints = { ...dong.veinPoints, [id]: (dong.veinPoints[id] ?? 0) + 1 }
  ui.toast(`向${VEINS.find((v) => v.id === id)?.name}投下一点`, 'good')
  return { ok: true, reason: '' }
}

/** 换主脉:付费且已投点数不回收 —— 方向选择有代价但不锁死 */
export function switchMainVein(id: VeinId): { ok: boolean; reason: string } {
  const dong = useDongfu()
  const res = useResources()
  const ui = useUi()
  if (dong.veinMain === id) return { ok: false, reason: '此脉已是主脉' }
  if (!dong.veinMain) { dong.veinMain = id; return { ok: true, reason: '' } }
  if (!res.spendStone(switchCost())) return { ok: false, reason: '灵石不足(转脉费高昂)' }
  dong.veinMain = id
  ui.toast(`地脉改向,以${VEINS.find((v) => v.id === id)?.name}为主`, 'info')
  return { ok: true, reason: '' }
}

/**
 * ⚠️ 当前生产未接(无外部调用)。灵脉随世清空目前由 stores/dongfu.resetForRebirth 承担。
 * 若要接:转世清场应走 dongfu 那一处,不要在此另开一套。
 */
export function resetVeins() {
  const dong = useDongfu()
  dong.veinMain = null
  dong.veinPoints = {}
}
