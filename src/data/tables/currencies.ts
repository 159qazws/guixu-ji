// 货币表 —— 规格书 §13.1「货币全表(11 种)」。
// 每项记:id/名称/主要获取/主要消耗/每日上限(无则 null)。
// 获取/消耗栏按**本作实现**校准:原作靠活动/充值发放的项(钻石)在本作无对应系统,
// 已改注真实产出通道 —— 不再逐字照抄,免得表里写着玩家永远拿不到的东西。
// 门票价直接引 data/towers 的常量,改价时这一栏不会与聚宝阁/登塔文案分家。

import { TRIAL_TOWER_TICKET_WENCAI } from '@/data/towers'

export interface CurrencyDef {
  id: string
  name: string
  /** 主要获取渠道(§13.1) */
  gain: string
  /** 主要消耗渠道(§13.1;无直接消耗填 '—') */
  cost: string
  /** 每日上限(无硬上限填 null) */
  dailyCap: number | null
  /** 特殊作用备忘(§13.1) */
  special?: string
}

export const CURRENCIES: CurrencyDef[] = [
  { id: 'lingshi', name: '灵石', gain: '打怪挂机(主产出)', cost: '客栈助人、道侣、坊市', dailyCap: null, special: '客栈 2–3 万出 2–3 紫' },
  { id: 'zuanshi', name: '钻石', gain: '境界突破、成就达成', cost: '聚宝阁兑换(灵石袋)', dailyCap: null },
  { id: 'jinbi', name: '金币', gain: '挂机、签到', cost: '签名传承、强化', dailyCap: null, special: '后期需求数十亿' },
  { id: 'xiayi', name: '侠义', gain: '世界BOSS、援助、野外BOSS', cost: '兑换称号', dailyCap: null, special: '1.5 万换 1 个称号,被动打 BOSS 飞快' },
  { id: 'mingsheng', name: '名声', gain: '天机、世界BOSS', cost: '—', dailyCap: null, special: '门派准入门槛(双阈值)' },
  { id: 'ronglianzhi', name: '熔炼值', gain: '累计熔炼(分解器物按品质计)', cost: '—', dailyCap: null },
  { id: 'wencaizhi', name: '文采值', gain: '新科试炼答题、文会(灯谜/对句)', cost: `聚宝阁兑换(试剑涯门票 ${TRIAL_TOWER_TICKET_WENCAI}、绝音曲 2000)`, dailyCap: null },
  { id: 'yueli', name: '阅历', gain: '挂机、副本、每日/成就、文会求签', cost: '典当铺卖钱', dailyCap: null, special: '每提升一级阅历给丹药(重要)' },
  { id: 'zhenyuan', name: '真元', gain: '挂机、装备/法宝', cost: '技能消耗(恒定 2000)', dailyCap: null, special: '需 ≥10000 才打满 25 回合' },
  { id: 'xiuwei', name: '修为', gain: '打坐、挂机、突破', cost: '境界突破', dailyCap: null, special: '1 仙元力 = 10 万修为' },
  { id: 'xianyuanli', name: '仙元力', gain: '灵泉台凝聚', cost: '仙人阶突破', dailyCap: null, special: '仙界核心货币' }
]

export function currencyDef(id: string): CurrencyDef | undefined {
  return CURRENCIES.find((c) => c.id === id)
}
