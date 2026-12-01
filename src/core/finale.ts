import type { CombatLogEntry, CombatResult } from '@/types'
import type { RandomService } from '@/utils/random'
import { createRandom } from '@/utils/random'
import {
  FINALE_ANCHOR_TIER, FINALE_BANTER, FINALE_FOE, FINALE_ID,
  FINALE_REWARD_DAO_SOURCE, FINALE_RULES, type FinaleBanter
} from '@/data/finale'
import { CELESTIAL_UNLOCK_MAJOR, CELESTIAL_WORLDS } from '@/data/endgame'
import { finaleBeatId, storyDef } from '@/data/story'
import { useEndgame } from '@/stores/endgame'
import { usePlayer } from '@/stores/player'
import { buildPlayerSnap } from './playerSnap'
import { celestialFoeCaliber, mergeRules, runGauntlet, worldFoeSnap, type GauntletReport } from './gauntlet'
import { daoRules } from './expedition'

// 终章 · 终局决战的**唯一出口**。
//
// 与四界/试炼同一条造敌路径(celestialFoeCaliber + worldFoeSnap + runGauntlet),
// 不另造战斗系统;专属难度写成 FINALE_RULES + 归墟的三段 phases。
// 剧情走既有 data/story + ui.storyQueue + StoryModal;战中台词注入回放 log。

/** 解锁门:入真仙 + 已择道途 + 四界各破一次 —— 三条缺一不可 */
export function finaleUnlocked(): boolean {
  const eg = useEndgame()
  if (usePlayer().major < CELESTIAL_UNLOCK_MAJOR) return false
  if (!eg.daoPath) return false
  return CELESTIAL_WORLDS.every((w) => (eg.worldClears[w.id] ?? 0) > 0)
}

/** 未满足项文案(供界面逐条提示「还差什么」);全满足则空表 */
export function finaleMissing(): string[] {
  const eg = useEndgame()
  const out: string[] = []
  if (usePlayer().major < CELESTIAL_UNLOCK_MAJOR) out.push('尚未入真仙')
  if (!eg.daoPath) out.push('尚未择道途')
  const unbroken = CELESTIAL_WORLDS.filter((w) => (eg.worldClears[w.id] ?? 0) <= 0).map((w) => w.name)
  if (unbroken.length) out.push(`四界未全破:${unbroken.join('、')}`)
  return out
}

/**
 * 把战中台词注入回放 log:
 *   · 首行之后接开场;
 *   · 每条 `phase` 行之后,按阶段序号接对应台词;
 *   · 末尾按胜负接收束。
 * 注入行复制相邻行的血量读数,血条因此不跳;不改任何数值与胜负。
 */
export function injectFinaleBanter(result: CombatResult, banter: FinaleBanter = FINALE_BANTER): CombatResult {
  const log: CombatLogEntry[] = []
  const carry = (src: CombatLogEntry): Pick<CombatLogEntry, 'php' | 'ehp' | 'shp'> =>
    src.shp ? { php: src.php, ehp: src.ehp, shp: src.shp } : { php: src.php, ehp: src.ehp }
  let phaseSeen = 0
  for (let i = 0; i < result.log.length; i++) {
    const line = result.log[i]
    log.push(line)
    if (i === 0) {
      for (const b of banter.open) log.push({ t: 'info', side: b.side, text: b.text, ...carry(line) })
    }
    if (line.t === 'phase') {
      for (const b of banter.phase[phaseSeen] ?? []) log.push({ t: 'info', side: b.side, text: b.text, ...carry(line) })
      phaseSeen += 1
    }
  }
  const tail = result.log[result.log.length - 1]
  if (tail) {
    for (const b of (result.win ? banter.closeWin : banter.closeLose)) {
      log.push({ t: 'info', side: b.side, text: b.text, ...carry(tail) })
    }
  }
  return { ...result, log }
}

/**
 * 打一场终局决战:归墟独战。规则 = 道途规则 + 终章专属规则(道途真的随行)。
 * 战报沿用连战出口(单 foe),结果取首场 —— 与远征/试炼同构,界面复用 CombatPanel。
 */
export function runFinale(rng: RandomService = createRandom()): { result: CombatResult; report: GauntletReport } | null {
  const player = usePlayer()
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, FINALE_ANCHOR_TIER)
  const foe = worldFoeSnap(FINALE_FOE, ref, 1, judgement)
  const rules = mergeRules(daoRules(), FINALE_RULES)
  const report = runGauntlet(buildPlayerSnap(), [foe], rules, 0, rng)
  const raw = report.rows[0]?.result
  if (!raw) return null
  return { result: injectFinaleBanter(raw), report }
}

/** 通关落账:标记已破 + 道源赏 + 记一条道痕(界面因此看得见) */
export function completeFinale(report: GauntletReport): void {
  const eg = useEndgame()
  eg.markFinaleCleared()
  eg.addDaoSource(FINALE_REWARD_DAO_SOURCE)
  eg.addMark({
    ...eg.currentMarkBase(), targetId: FINALE_ID, targetName: FINALE_FOE.name,
    cleared: true, rounds: report.totalRounds
  })
}

/** 战前应播的终章剧情:未看过的才播 */
export function finalePreIds(seen: readonly string[]): string[] {
  const id = finaleBeatId('pre')
  return storyDef(id) && !seen.includes(id) ? [id] : []
}

/** 战后应播的终章剧情:胜/败各一枝,未看过才播 */
export function finalePostIds(win: boolean, seen: readonly string[]): string[] {
  const id = finaleBeatId(win ? 'win' : 'lose')
  return storyDef(id) && !seen.includes(id) ? [id] : []
}

/** 结局卡正文 id(通关后终章页展示) */
export function finaleEndId(): string {
  return finaleBeatId('end')
}

export { FINALE_ID, FINALE_REWARD_DAO_SOURCE, FINALE_ANCHOR_TIER }
