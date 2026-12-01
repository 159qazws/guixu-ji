import { gnValue } from '@/utils/gnum'
import { tribPrepCost, tribPrepDef, type TribPrepId } from '@/data/tribPreps'
import { buffDef } from '@/data/buffs'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useUi } from '@/stores/ui'

// 劫前准备:备劫物的兑现与读数。
// 兑现 = 花灵石 → 立刻得 buff(同类续时,不叠层,既有 addBuff 口径);
// 读数「是否已备下」= 该 buff 是否仍在身上 —— 界面与结算读同一处,不各写一套。

/** 备劫物是否已备下(buff 仍在有效期内) */
export function prepActive(id: TribPrepId, now = Date.now()): boolean {
  const def = tribPrepDef(id)
  if (!def) return false
  return useCultivation().buffs.some((b) => b.defId === def.buffId && b.endsAt > now)
}

/** 候价读数:付不付得起(界面置灰用,不扣任何东西) */
export function prepAffordable(id: TribPrepId, major: number): boolean {
  const cost = tribPrepCost(id, major)
  return gnValue(useResources().spiritStone) >= gnValue(cost)
}

/**
 * 买下备劫物:扣灵石 → 加 buff。已备下则不重复扣(续时无益,只白花灵石)。
 * 代价一律读 data/tribPreps 的 tribPrepCost,界面不自己算 —— 与焚符同一纪律。
 */
export function usePrep(id: TribPrepId, major: number, now = Date.now()): { ok: boolean; reason: string } {
  const def = tribPrepDef(id)
  if (!def) return { ok: false, reason: '备劫物不明' }
  const res = useResources()
  const cult = useCultivation()
  const ui = useUi()
  if (prepActive(id, now)) return { ok: false, reason: `「${def.name}」已备下` }
  const cost = tribPrepCost(id, major)
  if (gnValue(res.spiritStone) < gnValue(cost)) return { ok: false, reason: '灵石不足' }
  res.spendStone(cost)
  cult.addBuff(def.buffId, now)
  const b = buffDef(def.buffId)
  ui.toast(`${def.name}已下 —— ${b?.desc ?? def.desc}`, 'good')
  return { ok: true, reason: '' }
}
