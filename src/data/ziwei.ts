import type { StatMods } from '@/types'

// 紫微:十二宫与十四主星。
// **这不是排盘** —— 没有生辰。主星按「灵根 + 轮回归属」安星,是给这一世定底色。
// 数值刻意低于卦:命是背景,不是外挂。

export type PalaceId =
  | 'ming' | 'xiongdi' | 'fuqi' | 'zinv' | 'caibo' | 'jie'
  | 'qianyi' | 'jiaoyou' | 'guanlu' | 'tianzhai' | 'fude' | 'fumu'

export interface PalaceDef {
  id: PalaceId
  name: string
  domain: string
  channel: string
  use: string
}

export const PALACES: PalaceDef[] = [
  { id: 'ming', name: '命宫', domain: '一身之根本,性之所出', channel: '修行', use: '修炼速度与根基' },
  { id: 'xiongdi', name: '兄弟宫', domain: '同气与助力', channel: '同道', use: '同侪与助力之厚薄' },
  { id: 'fuqi', name: '夫妻宫', domain: '相与与契合', channel: '因缘', use: '缘分与契合之厚薄' },
  { id: 'zinv', name: '子女宫', domain: '生生与所养', channel: '灵兽', use: '灵兽与所养之物' },
  { id: 'caibo', name: '财帛宫', domain: '财之所聚', channel: '财货', use: '灵石与掉落之丰' },
  { id: 'jie', name: '疾厄宫', domain: '身之强弱与所忌', channel: '道躯', use: '气血与抗劫' },
  { id: 'qianyi', name: '迁移宫', domain: '行止与远游', channel: '行旅', use: '行止远游之象' },
  { id: 'jiaoyou', name: '交友宫', domain: '朋辈与部从', channel: '人脉', use: '际遇与机缘之数' },
  { id: 'guanlu', name: '官禄宫', domain: '功业与名位', channel: '征伐', use: '战阵攻伐之利' },
  { id: 'tianzhai', name: '田宅宫', domain: '所居与所积', channel: '洞府', use: '洞府产出与积蓄' },
  { id: 'fude', name: '福德宫', domain: '福泽与心之所安', channel: '福缘', use: '气运与心魔之扰' },
  { id: 'fumu', name: '父母宫', domain: '所承与所受', channel: '传承', use: '道统与传承之厚' }
]

export interface StarDef {
  id: string
  name: string
  nature: string
  gist: string
  mods: StatMods
}

export const STARS: StarDef[] = [
  { id: 'ziwei', name: '紫微', nature: '帝座', gist: '居中制外,诸星朝拱。', mods: { breakthroughRate: 0.02, cultivationSpeed: 0.02 } },
  { id: 'tianji', name: '天机', nature: '智谋', gist: '善算者不失其机。', mods: { cultivationSpeed: 0.03 } },
  { id: 'taiyang', name: '太阳', nature: '光明', gist: '普照无私,贵而不骄。', mods: { damageBonus: 0.02, luck: 0.02 } },
  { id: 'wuqu', name: '武曲', nature: '刚毅', gist: '财帛之主,刚决能成。', mods: { attackPct: 0.02, dropRate: 0.02 } },
  { id: 'tiantong', name: '天同', nature: '和乐', gist: '福厚少争,自在安康。', mods: { hpPct: 0.03 } },
  { id: 'lianzhen', name: '廉贞', nature: '严明', gist: '守正不阿,自持其洁。', mods: { damageReduction: 0.02, defensePct: 0.02 } },
  { id: 'tianfu', name: '天府', nature: '库藏', gist: '南斗令主,库廪充盈。', mods: { dropRate: 0.02, hpPct: 0.02 } },
  { id: 'taiyin', name: '太阴', nature: '柔润', gist: '润物无声,静水流深。', mods: { qiRegenPct: 0.03 } },
  { id: 'tanlang', name: '贪狼', nature: '多欲', gist: '欲多者缘亦多。', mods: { luck: 0.03 } },
  { id: 'jumen', name: '巨门', nature: '口舌', gist: '是非之地,亦多机变。', mods: { critRate: 0.02, luck: 0.01 } },
  { id: 'tianxiang', name: '天相', nature: '辅弼', gist: '为印为弼,扶人成事。', mods: { defensePct: 0.03 } },
  { id: 'tianliang', name: '天梁', nature: '荫庇', gist: '荫星护佑,劫数可减。', mods: { tribulationResist: 0.03 } },
  { id: 'qisha', name: '七杀', nature: '肃杀', gist: '将星临阵,无坚不摧。', mods: { attackPct: 0.03 } },
  { id: 'pojun', name: '破军', nature: '破旧', gist: '破而后立,先乱后治。', mods: { speed: 0.02, damageBonus: 0.02 } }
]

export function starDef(id: string): StarDef | undefined {
  return STARS.find((s) => s.id === id)
}

export function palaceDef(id: string): PalaceDef | undefined {
  return PALACES.find((p) => p.id === id)
}
