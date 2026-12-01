import { gn, type GNum } from '@/utils/gnum'
import { discipleDef, traitDef, postingMultiplier, buildingStaffMult, type Posting } from '@/data/disciples'
import { buildingDef } from '@/data/buildings'
import { useDongfu } from '@/stores/dongfu'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'

// 驻守服务:招揽、派驻、撤回。
// 这一层的存在是为了让「人」成为洞府的长期课题 —— 有名额约束、有专精取舍、有熟练复利。

/** 招揽一位修士(扣灵石) */
export function recruitDisciple(id: string): { ok: boolean; reason: string } {
  const dong = useDongfu()
  const res = useResources()
  const ui = useUi()
  const gate = dong.hire(id)
  if (!gate.ok) return { ok: false, reason: gate.reason }
  const cost = gn(gate.cost)
  if (!res.spendStone(cost)) return { ok: false, reason: `灵石不足(需 ${gate.cost})` }
  dong.confirmHire(id)
  const def = discipleDef(id)!
  ui.toast(`${def.name}入府:${traitDef(def.trait).name}之性`, 'good')
  return { ok: true, reason: '' }
}

/** 派驻某人到某建筑处 */
export function assignPost(discipleId: string, buildingId: string): { ok: boolean; reason: string } {
  const dong = useDongfu()
  const ui = useUi()
  const r = dong.post(discipleId, buildingId)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return r }
  const d = discipleDef(discipleId)!
  const b = buildingDef(buildingId)
  const onAffinity = traitDef(d.trait).affinity.includes(buildingId as never)
  ui.toast(`${d.name}入${b?.name ?? buildingId}${onAffinity ? ' —— 正对口,事半功倍' : ''}`, onAffinity ? 'good' : 'info')
  return { ok: true, reason: '' }
}

export function releasePost(discipleId: string) {
  const dong = useDongfu()
  dong.withdraw(discipleId)
  useUi().toast('已撤回驻守(熟练将从头累积)', 'info')
}

/**
 * ⚠️ 当前生产未接(无外部调用)。驻守倍率的真实读取处是 core/settle/subsystems 里
 * 直接调的 data/disciples.buildingStaffMult;本函数只是同一实现的展示包装。
 * 若要接:驻守面板展示倍率时走它 —— 须与产出公式同一来源,勿另算一套。
 */
export function staffMultOf(buildingId: string): number {
  return buildingStaffMult(useDongfu().postings, buildingId as never)
}

export interface PostingRow {
  posting: Posting
  name: string
  traitName: string
  /** 熟练进度 0~1 */
  masteryRatio: number
  /** 当前倍率 */
  multiplier: number
  /** 是否在专精处 */
  onAffinity: boolean
}

export function postingRows(): PostingRow[] {
  const dong = useDongfu()
  return dong.postings.map((p) => {
    const d = discipleDef(p.discipleId)
    const t = d ? traitDef(d.trait) : undefined
    return {
      posting: p,
      name: d?.name ?? p.discipleId,
      traitName: t?.name ?? '',
      masteryRatio: Math.min(1, p.mastery / 5),
      multiplier: postingMultiplier(p),
      onAffinity: !!t?.affinity.includes(p.buildingId)
    }
  })
}

/** 未派驻的已招揽修士 */
export function idleDisciples(): string[] {
  const dong = useDongfu()
  return dong.hired.filter((id) => !dong.postings.some((p) => p.discipleId === id))
}

/**
 * 驻守区的引导句(生产已接:DongfuView「门人」页,2026-11-01)。
 *
 * 驻守按钮会因名额满而变灰,但按钮自己说不出原因 —— 这句就是那块说明。
 * 三种卡住的情形各有对应的下一步,不写「请升级」这类套话。
 */
export function emptyPostHint(): string {
  const dong = useDongfu()
  if (dong.postCap <= dong.postings.length) return '驻守位已满 —— 升洞府可增名额'
  if (!idleDisciples().length) return '无人在闲 —— 先招揽一位修士'
  return '此处空置:派人驻守可提产出'
}

export type { GNum }
