// 新劫种:叠加在 TRIBULATIONS 基表之上的「附加层」(augment),不替换基表。
//
// 动机:用户要「新增劫种」,但 tribulationKind(major) 是「此行渡什么劫」的固定映射,
// 直接往 TRIBULATIONS 里塞新劫型会让既有境界突然换劫、破掉既有 spec 与劫势展示。
// 故改为**叠加**:基表仍是五类天劫(雷鸣/逆流/裂魂/铁躯/重压),附加层在指定境界再添一层考验。
//
// 红线:项目内没有「道心/神识/道侣」独立数值,故附加层的克制维度**只能用局内可观测量**
// (状态机自身读数:已落道数 / 未出招道数 / 抗性读数),不得依赖新增数值。

import { TRIB_DEMON_RAMP, TRIB_MIRAGE_FOLD } from './constants'

export interface TribulationAugment {
  id: 'innerdemon' | 'mirage'
  name: string
  desc: string
  /** 心魔劫:每多一道「未出招(怠战)」落下,后续伤害递增(封顶见 TRIB_DEMON_RAMP_CAP) */
  rampPerIdleWave?: number
  /** 幻境劫:你的减免犹疑不定,抗性折半系数 */
  resistFold?: number
}

export const TRIB_AUGMENTS: TribulationAugment[] = [
  {
    id: 'innerdemon', name: '心魔劫',
    desc: '道心不坚,怠战者心魔愈盛 —— 每有一道你「硬扛」而下,下一道更重。宜主动出招。',
    rampPerIdleWave: TRIB_DEMON_RAMP
  },
  {
    id: 'mirage', name: '幻境劫',
    desc: '所见皆是幻象,你的减免在此犹疑不定 —— 抗性折半。裸池越厚越稳。',
    resistFold: TRIB_MIRAGE_FOLD
  }
]

const BY_ID = new Map(TRIB_AUGMENTS.map((a) => [a.id, a]))

/** 附加层挂在哪几境:同基表一样「提前可查」——预览写下此行有何附加,结算便是同一层 */
const AUG_BY_MAJOR: Record<number, TribulationAugment['id']> = {
  4: 'innerdemon',
  6: 'mirage',
  9: 'innerdemon'
}

export function tribulationAugment(major: number): TribulationAugment | null {
  const id = AUG_BY_MAJOR[major]
  return id ? (BY_ID.get(id) ?? null) : null
}

export function tribulationAugmentDef(id: string): TribulationAugment | undefined {
  return BY_ID.get(id as TribulationAugment['id'])
}

/** 坏档自愈:只认注册表 id,其余归 ''(=无附加) */
export function sanitizeTribAugmentId(v: unknown): string {
  return typeof v === 'string' && BY_ID.has(v as TribulationAugment['id'])
    ? (v as TribulationAugment['id']) : ''
}
