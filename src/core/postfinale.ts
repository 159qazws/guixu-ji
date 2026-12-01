import { POSTGAME_HOOKS, hookDef, type PostFinaleHook } from '@/data/postgame'
import { storyDef } from '@/data/story'
import { contentById, entryLoadable } from '@/content/registry'
import { flag } from '@/core/featureFlags'
import { useAdventure } from '@/stores/adventure'
import { useEndgame } from '@/stores/endgame'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'

// 余波章(终章之后的内容延伸)的**唯一出口**。
//
// 与 core/mainline.ts(主线)、core/finale.ts(终章)同一条纪律:
//   · 界面只调本模块的判定与播放函数,不自己拼剧情 id、不自己 pushStory;
//   · 播放走既有 ui.storyQueue + StoryModal(与主线同一表现);
//   · 出队落档走既有 mainline.dismissStory(余波 beat 现为第六章的 interlude:
//     推进第六章阅读位置,不碰终章状态)
//
// 硬前置:终章既平(endgame.finaleCleared)。软门:功能开关 content.postgame 与各钩子 unlock。

/** 余波线是否已解锁(终章既平 + 开关开启) */
export function postFinaleUnlocked(): boolean {
  if (!useEndgame().finaleCleared) return false
  return flag('content.postgame')
}

/** 单个钩子的额外门槛是否满足(终章硬前置不在此判,见 postFinaleUnlocked) */
function hookUnlockOk(h: PostFinaleHook): boolean {
  const u = h.unlock
  if (!u) return true
  if (u.minRebirths !== undefined && usePlayer().reincarnation.count < u.minRebirths) return false
  if (u.minDaoSource !== undefined && useEndgame().daoSource < u.minDaoSource) return false
  return true
}

/** 该钩子是否还有未看过的 beat(看过即视为已完成) */
function hasUnseenBeat(h: PostFinaleHook): boolean {
  const seen = useAdventure().seenStories
  return h.beats.some((b) => !!storyDef(b) && !seen.includes(b))
}

/**
 * 当前可玩的余波钩子(未解锁 / 门槛不足 / 已看完 / 版本门不过 的一律滤掉)。
 * 界面据此渲染入口;空数组 = 不显示入口(半成品不暴露)。
 */
export function postFinaleAvailable(): PostFinaleHook[] {
  if (!postFinaleUnlocked()) return []
  return POSTGAME_HOOKS.filter((h) =>
    hookUnlockOk(h) &&
    entryLoadable(contentById(`postgame:${h.id}`) ?? {}) &&
    hasUnseenBeat(h)
  )
}

/** 全部余波钩子(含未解锁项;供界面展示「灰着的下一段」) */
export function postFinaleHooks(): PostFinaleHook[] {
  return POSTGAME_HOOKS
}

/** 余波线是否已全部看完(终章已破且无待播) */
export function postFinaleDone(): boolean {
  return useEndgame().finaleCleared && postFinaleAvailable().length === 0
}

/**
 * 播放一个余波钩子:校验真实存在、已解锁、门槛满足、还有未看的 beat;
 * 入队后由全局 StoryModal 播放,出队落档仍走 mainline.dismissStory。
 */
export function playPostFinale(id: string): boolean {
  const h = hookDef(id)
  if (!h || !postFinaleUnlocked() || !hookUnlockOk(h)) return false
  const seen = useAdventure().seenStories
  const beats = h.beats.filter((b) => !!storyDef(b) && !seen.includes(b))
  if (!beats.length) return false
  useUi().pushStory(beats)
  return true
}
