import type { RegionDef } from '@/types'
import { REGIONS, regionDef } from '@/data/regions'
import { useAdventure } from '@/stores/adventure'
import { useUi } from '@/stores/ui'

// 支线关(P1-5):与主线并行的 12 张「额外可打节点」。
//
// 三条纪律:
//   ① **不进主线链** —— chapter/index 恒为 0,`chapterRegions()` 永远筛不到它们,
//      章节进度、章末收束、关卡编号全都不受影响。
//   ② **门票复用 requireCleared** —— 走到哪一阶,同阶支线就开;不新造解锁字段,
//      也不改 canEnter 的判定顺序。
//   ③ **主线推进必须显式排除 side** —— 主线靠 `REGIONS.find(r => r.requireCleared === 刚通关的关)`
//      找下一关。支线关也写了 requireCleared,一旦排在前面就会被先匹到,主线当场断掉。
//      所以那两处查找都带 `!r.side`,这也是本模块存在的理由:把「补解锁」与「不干扰主线」
//      两件事写在一处,免得以后有人只改一半。

/** 全部支线关(表序即阶序) */
export function sideRegions(): RegionDef[] {
  return REGIONS.filter((r) => r.side)
}

/** 某座支线关的门票(它要求先通关的那一关) */
export function sideGateOf(region: RegionDef): RegionDef | undefined {
  return region.requireCleared ? regionDef(region.requireCleared) : undefined
}

/**
 * 通关某关后,把「以它为门票」的支线关补进 unlocked。
 *
 * 幂等:已解锁的直接跳过。返回本次真正新解锁的那些(供调用方决定要不要 toast)。
 */
export function unlockSideRegions(clearedId: string, quiet = false): RegionDef[] {
  const adv = useAdventure()
  const out: RegionDef[] = []
  for (const r of REGIONS) {
    if (!r.side || r.requireCleared !== clearedId) continue
    if (adv.unlocked.includes(r.id)) continue
    adv.unlocked.push(r.id)
    out.push(r)
  }
  if (out.length && !quiet) {
    useUi().toast(`支线已开:${out.map((r) => `「${r.name}」`).join('')}`, 'good')
  }
  return out
}

/** 支线关的进度摘要(供主线页「支线」栏):按阶排序,已通关的排前面 */
export function sideProgress(cleared: readonly string[], unlocked: readonly string[]) {
  return sideRegions()
    .map((r) => ({
      region: r,
      cleared: cleared.includes(r.id),
      open: unlocked.includes(r.id),
      gate: sideGateOf(r)
    }))
    .sort((a, b) => (Number(b.cleared) - Number(a.cleared)) || (a.region.tier - b.region.tier))
}
