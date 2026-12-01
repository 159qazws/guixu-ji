import type { RandomService } from '@/utils/random'
import type { PetDef } from '@/types'
import { PETS } from '@/data/pets'
import { eggPathOf, petsBySource, type PetSource } from '@/data/petSource'
import { PET_SECRET_CHANCE, PET_TAME_CHANCE } from '@/data/constants'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'

// 灵兽来路的统一出口(ROADMAP §2.3:六条来路都要真的给得出兽)。
//
// 六条来路里,market 走坊市购得(PathView),wild / gift 走际遇的 pet 效果,
// 都不在这里;这里收的是三条「要掷一次」的来路 ——
//   · tame   —— 战而伏之:首领战胜利后
//   · secret —— 秘境内得:秘境 / 天界远征通关后
//   · egg    —— 蛋中孵化:攒够兽卵,按时长孵(见 stores/player.startEggHatch)
//
// 纪律:收服 ≠ 随行 —— 这里只记账(player.acquirePet),带不带由玩家在道途页决定。
// 收服是「成长型收益」,离线不代拍板(见 core/eventEngine 的 OFFLINE_SAFE)。

/** 各来路的默认闸(未显式传 chance 时取此);没列进这里的来路不走本模块 */
const SOURCE_CHANCE: Record<PetSource, number> = {
  wild: 1,
  market: 1,
  gift: 1,
  tame: PET_TAME_CHANCE,
  secret: PET_SECRET_CHANCE,
  egg: 1
}

/** 该来路在本境界下可得的灵兽(已收服的剔除,免得同一路重复给在册的兽) */
export function petPoolFor(source: PetSource, major: number, trialKind?: 'secret' | 'expedition'): PetDef[] {
  const player = usePlayer()
  return petsBySource(source, major, trialKind).filter((p) => !player.ownsPet(p.id))
}

/**
 * 掷一次来路,命中即收服。
 * 池空则**不消耗随机数**直接返回(与 runBattle「无 pack 不掷」同一纪律,不扰动既有序列)。
 *
 * @param opts.chance    覆盖默认概率(远征用自己的闸)
 * @param opts.trialKind secret 来路专属:区分秘境 / 远征两类灵兽
 */
export function gainPetFrom(
  source: PetSource, major: number, rng: RandomService,
  opts?: { chance?: number; trialKind?: 'secret' | 'expedition' }
): PetDef | undefined {
  const pool = petPoolFor(source, major, opts?.trialKind)
  if (!pool.length) return undefined
  if (!rng.chance(opts?.chance ?? SOURCE_CHANCE[source])) return undefined
  const got = rng.pick(pool)
  if (!usePlayer().acquirePet(got.id)) return undefined
  useUi().toast(`收服灵兽「${got.name}」`, 'good')
  return got
}

/** 蛋中孵化:有蛋可孵、门槛已到、尚未收服的灵兽(供道途页列出「孵化」按钮) */
export function hatchableEggPets(major: number): PetDef[] {
  const player = usePlayer()
  return PETS.filter((p) => {
    const path = eggPathOf(p.id)
    return !!path && (path.reqMajor ?? 0) <= major && !player.ownsPet(p.id)
  })
}
