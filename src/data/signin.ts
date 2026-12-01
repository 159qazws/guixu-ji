import type { EquipmentInstance } from '@/types'
import { createRandom } from '@/utils/random'
import { gn, type GNum } from '@/utils/gnum'
import { stoneByTier } from '@/core/formulas'
import { generateEquipment } from '@/core/equipGen'

// 签到:七日一轮,第七日大奖(法器必得)。
//
// 留存哲学(温和,不惩罚):
//   · 断签不回溯、不清零 —— 进度按**累计领取次数**走,今日领过,次日再来;
//   · 跨世 / 跨现实日都保留签到记录(存在独立 daily 分片,不随转世 reset);
//   · 灵石与第七日法器随玩家当前境界 tier 走唯一成长尺(stoneByTier / generateEquipment),
//     灵草/矿石/道韵是细水长流的贴补,只做温和线性微放,不许在此长出第二套曲线。

export const SIGNIN_CYCLE = 7

/** 一格签到奖励的原始定义(未按境界缩放的部分) */
export interface SigninRewardDef {
  /** 格子短题 */
  title: string
  /** 一句小字 */
  desc: string
  /** 灵石:折成 stoneByTier(tier, n) 的 n;不写则无石 */
  stoneN?: number
  /** 灵草基础份(随阶微放) */
  herb?: number
  /** 矿石基础份(随阶微放) */
  ore?: number
  /** 道韵基础份(随阶微放) */
  wudao?: number
  /** 第七日大奖:一件法器必得 */
  equip?: boolean
}

/**
 * 七日一轮的奖励曲线:
 * 一灵石 → 二灵草 → 三灵石加厚 → 四矿石 → 五道韵 → 六灵石+灵草(晦前厚赠) → 七法器必得+重石。
 * 石的 n 逐阶抬高(4 → 7 → 12 → 14),第七日另给一件品质保底的法器。
 */
export const SIGNIN_REWARDS: SigninRewardDef[] = [
  { title: '灵石', desc: '安家之本,初来有道', stoneN: 4 },
  { title: '灵草', desc: '炉中底料,细水长流', herb: 6 },
  { title: '灵石', desc: '日日渐增,修行不匮', stoneN: 7 },
  { title: '矿石', desc: '百炼之材,积于匣中', ore: 6 },
  { title: '道韵', desc: '抄经有悟,韵在笔墨', wudao: 4 },
  { title: '灵石厚赠', desc: '晦前一日,福份渐厚', stoneN: 12, herb: 10 },
  { title: '法器必得', desc: '七日圆满,一件称手法器', stoneN: 14, equip: true }
]

/** 累计领取 n 次后,下一格落在七日环的哪一位(负数脏值也夹回 0~6) */
export function signinSlotOf(cumulative: number): number {
  if (!Number.isFinite(cumulative) || cumulative < 0) return 0
  return Math.floor(cumulative) % SIGNIN_CYCLE
}

/**
 * 小额资源(灵草/矿石/道韵)随境界的温和微放:每高一境多贴半成,封顶约 6.5 倍。
 * 这些资源按时计产,签到只给「添头」,刻意不做复利。
 */
export function signinScaled(base: number, tier: number): number {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  return Math.max(1, Math.round(base * (1 + (t - 1) * 0.5)))
}

/**
 * 第七日法器的品质保底档:与区域阶同行(t1 下品 → t11 仙器),封顶七档仙器,
 * 不发神品 —— 周常该有惊喜,但不能抢了首领掉落与秘境的成色。
 */
export function signinEquipRank(tier: number): number {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  return Math.min(7, Math.max(2, Math.round(t / 2) + 1))
}

export interface ResolvedSigninReward {
  /** 本轮第几位(0~6) */
  slot: number
  stone: GNum
  herb: number
  ore: number
  wudao: number
  /** 仅第七日非空:已按阶生成的实物,由 store 走 inventory.acquire 入账 */
  equip: EquipmentInstance | null
  /** 给 toast / 面板念的入账行 */
  lines: string[]
}

/**
 * 解析「累计第 cumulative 次签到」此刻该发什么。
 * @param cumulative 此前已领次数
 * @param tier       玩家当前境界阶(major+1,封顶 12)
 * @param seed       随机种子(store 以 UTC 日数 + 累计次数喂入,同日不可重复领)
 */
export function resolveSigninReward(cumulative: number, tier: number, seed: number): ResolvedSigninReward {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  const slot = signinSlotOf(cumulative)
  const def = SIGNIN_REWARDS[slot]
  const stone = def.stoneN ? stoneByTier(t, def.stoneN) : gn(0)
  const herb = def.herb ? signinScaled(def.herb, t) : 0
  const ore = def.ore ? signinScaled(def.ore, t) : 0
  const wudao = def.wudao ? signinScaled(def.wudao, t) : 0

  let equip: EquipmentInstance | null = null
  if (def.equip) {
    // 走既有掉落通道同一条生成器:阶随人、品质保底,只是每周必得这一件。
    equip = generateEquipment(t, createRandom(seed >>> 0), signinEquipRank(t))
  }

  const lines: string[] = []
  if (stone.m !== 0) lines.push(`灵石 +${Math.round(stone.m * 10 ** stone.e)}`)
  if (herb > 0) lines.push(`灵草 +${herb}`)
  if (ore > 0) lines.push(`矿石 +${ore}`)
  if (wudao > 0) lines.push(`道韵 +${wudao}`)
  if (equip) lines.push(`得法器一件`)
  return { slot, stone, herb, ore, wudao, equip, lines }
}
