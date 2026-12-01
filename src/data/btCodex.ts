// 破境谱:把「走过哪些境界」收成一册,并给几档里程碑词条。
//
// 为什么归到这里:
//   破境是游戏中唯一一条**必然重复**的长线动作,此前只留了连渡/连败两个读数,
//   没有任何「收集」的落点。破境谱补的是这一条:进过的境界逐格点亮,按里程碑给
//   小额常驻词条(并入 metaProviderMods 唯一合并出口,单条 ≤5%、合计 ≤20%)。
//
// 纪律:
//   · 谱面**完全派生**自 player.btCodexRealms(跨世保留),不另存进度;
//   · 词条只从 metaProviderMods 注入,不新开第二条加成路径;
//   · 里程碑档位与 REALMS 同源,不写死「12 境」这类数字。

import type { StatMods } from '@/types'
import { REALMS } from './realms'

export interface BtCodexEntry {
  /** 境界 id(与 player.major 同一编号) */
  major: number
  name: string
  desc: string
  /** 人间 / 仙界 —— 只作分段展示 */
  world: string
}

export const BT_CODEX: BtCodexEntry[] = REALMS.map((r) => ({
  major: r.id,
  name: r.name,
  desc: r.desc,
  world: r.world
}))

export interface BtCodexTierDef {
  /** 点亮几境即达 */
  need: number
  name: string
  mods: StatMods
}

/**
 * 四档里程碑。词条刻意都很薄 —— 破境谱是「走过的证明」,不是战力主来源;
 * 合集不超过 2% 破境率 + 2% 渡劫减免 + 2% 减伤。
 */
export const BT_CODEX_TIERS: BtCodexTierDef[] = [
  { need: 3, name: '初窥门径', mods: { breakthroughRate: 0.01 } },
  { need: 6, name: '登堂入室', mods: { tribulationResist: 0.02 } },
  { need: 9, name: '道基深厚', mods: { damageReduction: 0.02 } },
  { need: 12, name: '周天圆满', mods: { breakthroughRate: 0.02 } }
]

export interface BtCodexRow extends BtCodexEntry {
  /** 是否已踏入过 */
  seen: boolean
}

export interface BtCodexView {
  seen: number
  total: number
  rows: BtCodexRow[]
  tiers: { def: BtCodexTierDef; reached: boolean }[]
}

/** 已点亮的境界数(只认表内境界 id,去重) */
export function btCodexSeen(realms: readonly number[]): number {
  const known = new Set(BT_CODEX.map((r) => r.major))
  return new Set((realms ?? []).filter((m) => Number.isInteger(m) && known.has(m))).size
}

/** 破境谱词条:并进 metaProviderMods 的唯一合并出口 */
export function btCodexMods(realms: readonly number[]): StatMods {
  const seen = btCodexSeen(realms)
  const out: StatMods = {}
  for (const t of BT_CODEX_TIERS) {
    if (seen < t.need) continue
    for (const [k, v] of Object.entries(t.mods)) out[k as keyof StatMods] = (out[k as keyof StatMods] ?? 0) + (v ?? 0)
  }
  return out
}

/** 谱面视图(纯派生,不落盘) */
export function readBtCodex(realms: readonly number[]): BtCodexView {
  const set = new Set(realms ?? [])
  const seen = btCodexSeen(realms)
  return {
    seen,
    total: BT_CODEX.length,
    rows: BT_CODEX.map((r) => ({ ...r, seen: set.has(r.major) })),
    tiers: BT_CODEX_TIERS.map((def) => ({ def, reached: seen >= def.need }))
  }
}
