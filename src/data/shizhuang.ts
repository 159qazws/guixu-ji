import type { StatMods } from '@/types'

// 时装外观(借鉴参考游戏 shizhuang 系列:多槽位外观 + 小额常驻词条)。
//
// 与既有几套「穿在身上」的分工(不重复):
//   · 装备(equipment)是战力主体,按境界配色、随打随换;
//   · 道体·洗髓(marrow)是凡身的三窍词条,转世清空;
//   · 时装(shizhuang)是**外观**——按槽位各穿一件,给小额常驻词条,
//     且是灵石的一条**真出口**(添置即花灵石,见 core/shizhuang 的价目)。
//
// 纪律:单条幅度 ≤0.05(与套装/古宝同档,不做第二条战力曲线);
// reqMajor ≤ MAX_MAJOR,门槛够得着才算数。

/** 外观槽位(各穿一件) */
export interface ShizhuangSlotDef {
  id: string
  name: string
}

/**
 * 三处槽位:衣袍 / 冠冕 / 披风。
 * 同槽只穿一件 —— 换新即替旧(见 stores/shizhuang 的 wearOutfit)。
 */
export const SHIZHUANG_SLOTS: ShizhuangSlotDef[] = [
  { id: 'robe', name: '衣袍' },
  { id: 'crown', name: '冠冕' },
  { id: 'cloak', name: '披风' }
]

export interface ShizhuangDef {
  id: string
  name: string
  /** 所属槽位 */
  slot: string
  /** 需何等大境界方可添置(购买门槛) */
  reqMajor: number
  /** 穿戴即得的常驻词条(小额) */
  base: StatMods
  /** 一句风骨 */
  lore: string
}

export const SHIZHUANG: ShizhuangDef[] = [
  // —— 衣袍 ——
  {
    id: 'sz_yunwen', name: '云纹道袍', slot: 'robe', reqMajor: 2,
    base: { attackPct: 0.02 },
    lore: '袖口两道云纹,走起路来像踩着云。'
  },
  {
    id: 'sz_xinghe', name: '星河法袍', slot: 'robe', reqMajor: 5,
    base: { hpPct: 0.03 },
    lore: '夜里看,袍子上会自己亮起一条河。'
  },
  {
    id: 'sz_taixu', name: '太虚羽衣', slot: 'robe', reqMajor: 8,
    base: { damageReduction: 0.02 },
    lore: '打上去的力道,像落在空处。'
  },

  // —— 冠冕 ——
  {
    id: 'sz_yujin', name: '素玉巾', slot: 'crown', reqMajor: 2,
    base: { luck: 0.01 },
    lore: '束起头发,心里那点乱也束住了。'
  },
  {
    id: 'sz_zijin', name: '紫金冠', slot: 'crown', reqMajor: 5,
    base: { critRate: 0.02 },
    lore: '冠上一颗珠,瞪人时先亮的是它。'
  },
  {
    id: 'sz_liuli', name: '琉璃冕', slot: 'crown', reqMajor: 8,
    base: { critDamage: 0.1 },
    lore: '冕旒垂下来,把人的眼神折成两半。'
  },

  // —— 披风 ——
  {
    id: 'sz_qingshuang', name: '青霜披风', slot: 'cloak', reqMajor: 2,
    base: { defensePct: 0.02 },
    lore: '边角结着薄霜,人却不觉冷。'
  },
  {
    id: 'sz_liuyun', name: '流云氅', slot: 'cloak', reqMajor: 5,
    base: { speed: 3 },
    lore: '风一灌,脚下就轻了三分。'
  },
  {
    id: 'sz_xuanyu', name: '玄羽篷', slot: 'cloak', reqMajor: 8,
    base: { armorPen: 0.03 },
    lore: '一根羽毛都不掉,却总在往下飘。'
  }
]

/** 最高门槛 8 —— 与区域阶上限(12)留有富余 */
export const SHIZHUANG_MAX_REQ_MAJOR = SHIZHUANG.reduce((m, s) => Math.max(m, s.reqMajor), 1)

export function shizhuangDef(id: string): ShizhuangDef | undefined {
  return SHIZHUANG.find((s) => s.id === id)
}

export function shizhuangSlotDef(id: string): ShizhuangSlotDef | undefined {
  return SHIZHUANG_SLOTS.find((s) => s.id === id)
}

/** 某槽位的外观(供界面逐槽渲染) */
export function shizhuangInSlot(slotId: string): ShizhuangDef[] {
  return SHIZHUANG.filter((s) => s.slot === slotId)
}
