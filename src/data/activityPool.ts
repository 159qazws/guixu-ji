// 常驻活动池的**数据表** —— 长线运营的活动层之一。
//
// 定位:这是**活动索引**,不是第二套玩法。每个活动条目都指向一个**既有出口**
// (活动真正的规则与入口在 stores/activities 等既有 store 里);本表只登记
// 「有哪些活动、是常驻还是轮换、出口符号是谁、点前往跳到哪」。
//
// 纪律:
//   · outlet 必须是一个**既有符号名**(见 stores/activities / stores/cloud),
//     便可达性审计据此核对「登记的活动真的点得到」;
//   · `to` 与十八日常同一口径(见 data/questDaily):必须是真实路由名 + 承载页里
//     真有的二级页签 key;写错不会报错,只会静默跳到默认页 —— 故由 dataIntegrity
//     逐条对着源码验;
//   · 轮换位按 ROTATION_PERIOD_DAYS 周期性轮换(判定在 core/calendar),数据在这里。

export type ActivityKind = 'always' | 'rotate'

/** 活动入口:复用既有路由页签,不新造页面(与 questDaily 的 `to` 同形) */
export interface ActivityEntry {
  name: string
  tab?: string
  boss?: string
}

export interface ActivityDef {
  id: string
  /** 展示用标题 */
  title: string
  /** 常驻(每日常开) / 轮换(按周期轮换出位) */
  kind: ActivityKind
  /** 该活动真正的既有出口符号名(可达性审计用) */
  outlet: string
  /** 点得进去的既有入口(界面按钮据此跳转;不把符号名漏给玩家看) */
  to: ActivityEntry
  /** 一句话说明 */
  note: string
}

/** 全部活动位:常驻位每日常开,轮换位按周期轮换出位 */
export const ACTIVITY_SLOTS: ActivityDef[] = [
  { id: 'act_piggy', title: '福猪储蓄', kind: 'always', outlet: 'openPig', to: { name: 'market', tab: 'piggy' }, note: '每日存灵石,存满开奖。' },
  { id: 'act_mystery', title: '神秘商店', kind: 'always', outlet: 'buyMystery', to: { name: 'market', tab: 'mystery' }, note: '周末开张,货架每日一换。' },
  { id: 'act_festival', title: '节庆赐福', kind: 'always', outlet: 'claimFestivalGift', to: { name: 'home', tab: 'festival' }, note: '逢节庆档期,每日可领赐福。' },
  { id: 'act_worldboss', title: '世界BOSS讨伐', kind: 'always', outlet: 'challengeWorldBoss', to: { name: 'adventure', tab: 'boss', boss: 'world' }, note: '全服合力,每日一战。' },
  { id: 'act_rotate_miji', title: '限时秘境', kind: 'rotate', outlet: 'rerollMystery', to: { name: 'market', tab: 'mystery' }, note: '轮换出位,期间货架奇货可居。' },
  { id: 'act_rotate_jiaoyi', title: '坊市大集', kind: 'rotate', outlet: 'exchangeFestival', to: { name: 'home', tab: 'festival' }, note: '轮换出位,档期兑换加倍。' },
]

export function activityById(id: string): ActivityDef | undefined {
  return ACTIVITY_SLOTS.find((a) => a.id === id)
}

/** 常驻活动位(每日常开) */
export function alwaysSlotDefs(): ActivityDef[] {
  return ACTIVITY_SLOTS.filter((a) => a.kind === 'always')
}

/** 轮换活动位(按周期轮换出位) */
export function rotateSlotDefs(): ActivityDef[] {
  return ACTIVITY_SLOTS.filter((a) => a.kind === 'rotate')
}
