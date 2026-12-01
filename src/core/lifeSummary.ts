import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { chainDef } from '@/data/chains'
import { allChainsDoneOf, deriveEnding, achievementNamesOf, type LifeSummary } from '@/data/endings'

// 一世总结:转世确认时,把「这一生」折成一页 —— 天数、境界、首领、链、灵石、成就、名场面。
// 全部读「当下」的 store 真值,不另设一份流水账;跨世的累计用 game.perLife(基线差)折回本世。

/** 一现实日的毫秒数:本世历时按真实时间计(挂机游戏里,「这世活了几日」是玩家自己的尺度) */
const DAY_MS = 86_400_000

/** 结算一世:在 confirmReincarnation 清场**之前**调用 —— 清场之后这些真值就没了 */
export function buildLifeSummary(now: number): LifeSummary {
  const player = usePlayer()
  const game = useGame()

  const bestChain = game.lifeBestChainId ? chainDef(game.lifeBestChainId) : undefined
  const chainsDoneTotal = game.counters.chainsDone ?? 0
  const ending = deriveEnding({
    stonesEarned: game.counters.stonesEarned ?? 0,
    reincarnations: player.reincarnation.count,
    bossKills: game.counters.bossKills ?? 0,
    chainsDone: chainsDoneTotal,
    allChainsDone: allChainsDoneOf(chainsDoneTotal),
    pureRoot: (player.linggen.roots?.length ?? 0) === 1,
    outings: game.counters.outings ?? 0
  })

  const days = game.lifeStartedAt > 0 ? Math.max(0, Math.floor((now - game.lifeStartedAt) / DAY_MS)) : 0
  return {
    life: player.reincarnation.count + 1,
    days,
    ageYears: Math.floor(player.ageYears),
    realmName: player.realmName,
    bossKills: game.perLife('bossKills'),
    chainsDone: game.perLife('chainsDone'),
    stonesEarned: game.perLife('stonesEarned'),
    achievements: achievementNamesOf(game.lifeAchievements),
    highlight: bestChain
      ? `走完奇缘「${bestChain.name}」(${bestChain.stages.length} 程)`
      : `行至 ${player.realmName}`,
    endingId: ending.id,
    endingName: ending.name
  }
}
