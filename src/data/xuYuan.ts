import type { StatMods } from '@/types'

// 心愿(借鉴参考游戏 xuYuan 系列:许愿池 / 目标兑现)。
//
// 与既有几套「定目标给奖」的分工(不重复):
//   · 成就(achievements)是**累计达标即自动发**,无需玩家动作;
//   · 战令·日周任务(mission)是**按日/周刷新的任务**;
//   · 心愿(xuYuan)是**玩家自许、花灵石押下**的一桩愿:许愿时花一笔灵石(灵石出口),
//     条件达成后亲手「还愿」,得一份小额常驻词条(经唯一出口并入面板)。
//
// 纪律:每愿单条常驻词条 ≤0.05;合并后每键 ≤0.20(见 core/xuYuan 的合计口径与 spec)。

export interface XuYuanDef {
  id: string
  name: string
  /** 一句愿辞 */
  desc: string
  /** 条件:读哪个计数器 */
  counter: string
  /** 条件:计数须达多少 */
  target: number
  /** 许愿时花多少灵石(走 stoneByTier 的 n 值) */
  costN: number
  /** 还愿即得的常驻词条(小额) */
  rewardMods: StatMods
  lore: string
}

export const XUYUAN: XuYuanDef[] = [
  {
    id: 'xy_battles', name: '千锤之愿', counter: 'battleWins', target: 30, costN: 300,
    desc: '胜三十场历练。', rewardMods: { attackPct: 0.02 },
    lore: '剑要磨,人要打。'
  },
  {
    id: 'xy_boss', name: '斩关之愿', counter: 'bossKills', target: 5, costN: 800,
    desc: '诛五名守关首领。', rewardMods: { hpPct: 0.02 },
    lore: '关关难过关关过。'
  },
  {
    id: 'xy_realm', name: '破关之愿', counter: 'realms_advanced', target: 3, costN: 1500,
    desc: '渡过三重大关。', rewardMods: { critRate: 0.01 },
    lore: '雷落下来,才知骨头硬不硬。'
  },
  {
    id: 'xy_secret', name: '宝山之愿', counter: 'secretClears', target: 3, costN: 2000,
    desc: '通关三座秘境。', rewardMods: { dropRate: 0.02 },
    lore: '进了宝山,别空手出来。'
  },
  {
    id: 'xy_chain', name: '奇缘之愿', counter: 'chainsDone', target: 2, costN: 2500,
    desc: '走完两条奇缘链。', rewardMods: { cultivationSpeed: 0.02 },
    lore: '缘起缘落,总得走完一程。'
  },
  {
    id: 'xy_market', name: '市井之愿', counter: 'marketDeals', target: 20, costN: 3000,
    desc: '在坊市成交二十笔。', rewardMods: { luck: 0.01 },
    lore: '银钱声中,自有道理。'
  },
  {
    id: 'xy_outing', name: '同游之愿', counter: 'outings', target: 10, costN: 3500,
    desc: '与同行者共历十程。', rewardMods: { speed: 2 },
    lore: '路上有人,风也暖些。'
  },
  {
    id: 'xy_stone', name: '石海之愿', counter: 'stonesEarned', target: 500000, costN: 4000,
    desc: '累计收获五十万灵石。', rewardMods: { damageReduction: 0.01 },
    lore: '石多了,也是块心病。'
  }
]

export const XUYUAN_MAX_COST_N = XUYUAN.reduce((m, x) => Math.max(m, x.costN), 0)

export function xuYuanDef(id: string): XuYuanDef | undefined {
  return XUYUAN.find((x) => x.id === id)
}
