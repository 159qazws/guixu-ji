// 神秘商店(§17「神秘商店」)。
//
// 原作:**周六周日开放**,每日刷新高价值物品。本项目沿用「周末开张 + 每日换货」,
// 并补一层稀缺:每日只摆三件、卖完不补,另给三次手操刷新(刷新即换一批,旧货一并作废)。
//
// 数值纪律:
//   · 价格一律 stoneByTier(玩家阶, 常数 n) 再打 7 折 —— 复用唯一价格尺,不硬编码价目。
//   · 卖的是「平时不好拿的东西」:试剑涯门票 / 按阶残页 / 道韵 / 保底品质法器 / 丹药。
//     它们原本各有获取渠道,此处只是**折价购买**(灵石大 sink),不新开产出源。
//   · 货架由「北京日 + 当日刷新次数 + 玩家阶」三者种子派生 —— 同日同档同一批,离线同律。
// 本文件只放纯函数与常量,store 动作在 stores/activities.ts。

import type { EquipmentInstance } from '@/types'
import { createRandom, type RandomService } from '@/utils/random'
import { gnMulN, type GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import { generateEquipment } from './equipGen'
import { DAY_MS, beijingWeekday } from './daily'
import { manualPageRank } from './market'
import { signinEquipRank } from '@/data/signin'
import { PILLS } from '@/data/pills'

/** 开张星期(北京):周日 = 0,周六 = 6 */
export const MYSTERY_OPEN_WEEKDAYS: readonly number[] = [0, 6]
/** 每日货架件数(稀缺:只三件) */
export const MYSTERY_GOOD_SLOTS = 3
/** 每日手操刷新次数(刷完即止) */
export const MYSTERY_REROLL_PER_DAY = 3
/** 折扣(七折) */
export const MYSTERY_DISCOUNT = 0.7

export function mysteryOpenOn(weekday: number): boolean {
  return MYSTERY_OPEN_WEEKDAYS.includes(weekday)
}

export function mysteryOpenAt(now: number): boolean {
  return mysteryOpenOn(beijingWeekday(now))
}

export type MysteryKind = 'ticket' | 'page' | 'wudao' | 'equip' | 'pill'

/** 各品类的 stoneByTier n 口径(原价,再乘折扣) */
const MYSTERY_PRICE_N: Record<MysteryKind, number> = {
  ticket: 45, page: 20, wudao: 16, equip: 60, pill: 24
}

export interface MysteryGood {
  key: string
  kind: MysteryKind
  name: string
  desc: string
  qty: number
  price: GNum
  /** 未打折原价(供 UI 展示省了多少) */
  fullPrice: GNum
  ticket?: number
  pages?: number
  pageRank?: number
  wudao?: number
  pillId?: string
  equip?: EquipmentInstance
}

/** 神秘法器保底品质档:比七日签到大奖再抬一档,封顶 9 档 */
export function mysteryEquipRank(tier: number): number {
  return Math.min(9, Math.max(2, signinEquipRank(tier) + 1))
}

function pricePair(tier: number, kind: MysteryKind): { price: GNum; fullPrice: GNum } {
  const full = stoneByTier(Math.max(1, Math.floor(tier)), MYSTERY_PRICE_N[kind])
  return { fullPrice: full, price: gnMulN(full, MYSTERY_DISCOUNT) }
}

function mysteryGoodOf(kind: MysteryKind, tier: number, rng: RandomService, now: number): MysteryGood {
  const t = Math.max(1, Math.floor(tier))
  const { price, fullPrice } = pricePair(t, kind)
  switch (kind) {
    case 'ticket':
      return {
        key: 'mystery:ticket', kind, name: '试剑涯门票', desc: '平日只在聚宝阁以文采值兑换,此处折价出让',
        qty: 1, price, fullPrice, ticket: 1
      }
    case 'page': {
      const rank = manualPageRank(t)
      return {
        key: 'mystery:page', kind, name: `${rank}品残页`, desc: '抄经参悟之助力,平时只靠掉落零星积攒',
        qty: 3, price, fullPrice, pages: 3, pageRank: rank
      }
    }
    case 'wudao':
      return {
        key: 'mystery:wudao', kind, name: '道韵', desc: '藏经阁日课所得,此处一次折价购足',
        qty: 15, price, fullPrice, wudao: 15
      }
    case 'equip': {
      const rank = mysteryEquipRank(t)
      const equip = generateEquipment(t, rng, rank, now)
      return {
        key: 'mystery:equip', kind, name: '神秘法器', desc: `成色保底的第 ${rank} 档器物,平时难得有人出手`,
        qty: 1, price, fullPrice, equip
      }
    }
    case 'pill': {
      const pool = PILLS.filter((p) => p.minMajor <= Math.max(0, t - 1))
      const p = pool.length ? rng.pick(pool) : PILLS[0]
      return {
        key: 'mystery:pill', kind, name: p.name, desc: '炼丹不易,此处折价售出一味',
        qty: 1, price, fullPrice, pillId: p.id
      }
    }
  }
}

/**
 * 某一日某一刷新轮的整面货架。
 * 种子只取「UTC 日 + 刷新轮次 + 玩家阶」:同日同轮同阶,货架完全一致。
 * 刷新轮次改变即换一批(store 同时清空已售键)。
 *
 * 法器的时间戳同样**注入**(取该 UTC 日零点),不读时钟 —— 否则同一货架两次生成
 * 会因 wall clock 差整数毫秒而 uid/createdAt 漂移,违背「同日同批」这条契约。
 */
export function mysteryShelf(day: number, reroll: number, tier: number): MysteryGood[] {
  const t = Math.max(1, Math.floor(tier))
  const shelfDay = Math.floor(day)
  const rng = createRandom(shelfDay * 7919 + Math.floor(reroll) * 104729 + t * 131)
  const pool: MysteryKind[] = ['ticket', 'page', 'wudao', 'equip', 'pill']
  const out: MysteryGood[] = []
  for (let i = 0; i < MYSTERY_GOOD_SLOTS && pool.length > 0; i++) {
    const k = pool.splice(Math.floor(rng.next() * pool.length), 1)[0]
    out.push(mysteryGoodOf(k, t, rng, shelfDay * DAY_MS))
  }
  return out
}
