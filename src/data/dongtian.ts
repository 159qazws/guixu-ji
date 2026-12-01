import type { StatMods } from '@/types'

// 洞天福地(借鉴参考游戏 小世界/仙府/洞天 系列:开辟一方洞天、安入仙府)。
//
// 与既有几套「安放」的分工(不重复):
//   · 洞府建筑(dongfu)是**产出轴**:灵田/藏经阁等被动产资源、升级花灵石;
//   · 灵脉(veins)是洞府的**投点轴**,凑脉纹与共振;
//   · 洞天(dongtian)是**域外的一方小世界**:门槛高、只在中后期立得起来,
//     开辟一个即得它的一份常驻词条,府中至多安三洞(见 DONGTIAN_SLOT_MAX)。
//
// 三个洞天的名字取自既有秘境的世界名(碧幽/周天/沉渊/堕仙/忘川/太初),
// 与「归墟余域」同一套地名语言,不另造术语。
//
// 纪律:每洞单条常驻词条 ≤0.05;reqMajor ≤ MAX_MAJOR(门槛够得着才算数);
// 开辟花灵石(走 stoneByTier),是灵石的一条中后期真出口。

/** 同时可安入府中的洞天上限 */
export const DONGTIAN_SLOT_MAX = 3

export interface DongtianDef {
  id: string
  name: string
  /** 需何等大境界方可开辟 */
  reqMajor: number
  /** 开辟花费的 stoneByTier n 值 */
  costN: number
  /** 安入府中即得的常驻词条(小额) */
  mods: StatMods
  /** 一句来历 */
  lore: string
}

export const DONGTIAN: DongtianDef[] = [
  {
    id: 'dt_qingwei', name: '青微小洞天', reqMajor: 4, costN: 200,
    mods: { attackPct: 0.02 },
    lore: '方寸之地,也容得下一炉丹、一架书。'
  },
  {
    id: 'dt_biyou', name: '碧幽洞天', reqMajor: 5, costN: 260,
    mods: { hpPct: 0.02 },
    lore: '洞里水声不断,人却听不见。'
  },
  {
    id: 'dt_luoxia', name: '落霞洞天', reqMajor: 6, costN: 320,
    mods: { defensePct: 0.02 },
    lore: '日日黄昏,霞落满洞,不肯走。'
  },
  {
    id: 'dt_zhoutian', name: '周天洞天', reqMajor: 7, costN: 380,
    mods: { cultivationSpeed: 0.02 },
    lore: '洞即一星斗,转一圈便是一日。'
  },
  {
    id: 'dt_chenyuan', name: '沉渊洞天', reqMajor: 8, costN: 440,
    mods: { armorPen: 0.02 },
    lore: '沉到底了,反倒透亮。'
  },
  {
    id: 'dt_duoxian', name: '堕仙洞天', reqMajor: 9, costN: 500,
    mods: { critRate: 0.02 },
    lore: '主人没了,洞还在长。'
  },
  {
    id: 'dt_wangchuan', name: '忘川洞天', reqMajor: 10, costN: 560,
    mods: { damageReduction: 0.02 },
    lore: '过河的人多,回头的一个也没有。'
  },
  {
    id: 'dt_taichu', name: '太初洞天', reqMajor: 11, costN: 620,
    mods: { luck: 0.02 },
    lore: '天地初开的样子,原来这么小。'
  }
]

export const DONGTIAN_MAX_REQ_MAJOR = DONGTIAN.reduce((m, d) => Math.max(m, d.reqMajor), 1)

export function dongtianDef(id: string): DongtianDef | undefined {
  return DONGTIAN.find((d) => d.id === id)
}
