import type { StatMods } from '@/types'

// 法宝:与装备(靠掉落)不同,法宝靠**炼制与寻获**,是独立一层。
// 每件法宝有被动(常驻词条)与主动(每 N 回合自动发动)。
// 主动效果是法宝之所以是法宝的地方 —— 它让「带哪几件」变成一件真事。
//
// 主动效果类型(引擎都真支持):
//   damage 额外伤害 / drain 汲血 / shield 结盾 / heal 回春 / stun 震慑 / weaken 削攻

export type ArtifactEffect = 'damage' | 'drain' | 'shield' | 'heal' | 'stun' | 'weaken'

export interface ArtifactDef {
  id: string
  name: string
  desc: string
  quality: number
  /** 从哪一阶开始可得 */
  fromTier: number
  /** 被动:常驻词条 */
  passive: StatMods
  /** 主动:每 interval 回合触发一次 */
  active: {
    name: string
    desc: string
    interval: number
    effect: ArtifactEffect
    /** 效果强度(占攻击或气血的比例) */
    power: number
  }
}

export const ARTIFACTS: ArtifactDef[] = [
  {
    id: 'af_tongjing', name: '铜镜残片', desc: '照见一线旧影,出手时替你补上一分。', quality: 1, fromTier: 1,
    passive: { attackPct: 0.03 },
    active: { name: '照影', desc: '每 6 回合照出一击', interval: 6, effect: 'damage', power: 0.8 }
  },
  {
    id: 'af_muling', name: '木灵铃', desc: '铃响处生机自续。', quality: 1, fromTier: 1,
    passive: { hpPct: 0.04 },
    active: { name: '续铃', desc: '每 5 回合回血', interval: 5, effect: 'heal', power: 0.06 }
  },
  {
    id: 'af_shiling', name: '石灵印', desc: '一方顽石,替你挡下不该挨的那下。', quality: 2, fromTier: 2,
    passive: { defensePct: 0.05 },
    active: { name: '石壁', desc: '每 7 回合凝一层护体', interval: 7, effect: 'shield', power: 0.25 }
  },
  {
    id: 'af_huoyu', name: '火羽扇', desc: '扇面一展,余烬扑面。', quality: 2, fromTier: 3,
    passive: { damageBonus: 0.04 },
    active: { name: '煽烬', desc: '每 4 回合灼烧一击', interval: 4, effect: 'damage', power: 1.2 }
  },
  {
    id: 'af_hanshui', name: '寒水盂', desc: '盂中寒泉不冻,饮之淬体。', quality: 2, fromTier: 3,
    passive: { damageReduction: 0.03 },
    active: { name: '寒沁', desc: '每 6 回合削弱敌手攻势', interval: 6, effect: 'weaken', power: 0.15 }
  },
  {
    id: 'af_duanhun', name: '断魂钉', desc: '一枚旧钉,钉住的是念头。', quality: 3, fromTier: 4,
    passive: { critRate: 0.03 },
    active: { name: '钉神', desc: '每 8 回合震慑对手', interval: 8, effect: 'stun', power: 0.25 }
  },
  {
    id: 'af_qiying', name: '栖影灯', desc: '灯下无影,影却会替你出手。', quality: 3, fromTier: 5,
    passive: { dodgeRate: 0.02, speed: 1 },
    active: { name: '影替', desc: '每 5 回合闪现一击', interval: 5, effect: 'damage', power: 1.0 }
  },
  {
    id: 'af_zhuixu', name: '坠墟钟', desc: '钟声一响,万物归寂。', quality: 3, fromTier: 6,
    passive: { attackPct: 0.05, armorPen: 0.04 },
    active: { name: '归寂', desc: '每 9 回合镇压全场', interval: 9, effect: 'stun', power: 0.35 }
  },
  {
    id: 'af_posui', name: '破岁剪', desc: '剪断的是寿数,也是护体灵光。', quality: 4, fromTier: 7,
    passive: { armorPen: 0.08 },
    active: { name: '破岁', desc: '每 6 回合削尽敌方护体', interval: 6, effect: 'damage', power: 1.5 }
  },
  {
    id: 'af_xuanzhen', name: '玄帧图', desc: '图中一线玄机,照见胜机所在。', quality: 4, fromTier: 8,
    passive: { critRate: 0.05, accuracy: 0.06 },
    active: { name: '照机', desc: '每 7 回合见隙一击', interval: 7, effect: 'damage', power: 1.8 }
  },
  {
    id: 'af_guiyuan', name: '归元盏', desc: '一口饮尽自身伤痕。', quality: 4, fromTier: 9,
    passive: { lifesteal: 0.04 },
    active: { name: '饮伤', desc: '每 5 回合汲血自复', interval: 5, effect: 'drain', power: 0.12 }
  },
  {
    id: 'af_zhenhai', name: '镇海珠', desc: '珠内有海,海不动则我不动。', quality: 5, fromTier: 10,
    passive: { hpPct: 0.08, damageReduction: 0.05 },
    active: { name: '镇海', desc: '每 8 回合厚盾加身', interval: 8, effect: 'shield', power: 0.4 }
  },
  {
    id: 'af_tianheng', name: '天衡尺', desc: '量人长短,也量人生死。', quality: 5, fromTier: 11,
    passive: { attackPct: 0.08, critDamage: 0.2 },
    active: { name: '衡断', desc: '每 6 回合断罪一击', interval: 6, effect: 'damage', power: 2.2 }
  },
  {
    id: 'af_wuxiang', name: '无相灯', desc: '灯不照人,照的是道。', quality: 5, fromTier: 12,
    passive: { attackPct: 0.06, defensePct: 0.06, hpPct: 0.06 },
    active: { name: '无相', desc: '每 7 回合化光自愈', interval: 7, effect: 'heal', power: 0.12 }
  },
  // —— 高阶法宝补遗:quality 4~5,fromTier 8~11 ——
  {
    id: 'af_liaoyuan', name: '燎原珠', desc: '一星落草,烧的是十里的势。', quality: 4, fromTier: 8,
    passive: { damageBonus: 0.06 },
    active: { name: '野烧', desc: '每 5 回合燎原一击', interval: 5, effect: 'damage', power: 1.6 }
  },
  {
    id: 'af_suolan', name: '锁澜链', desc: '链入水,澜就平了;链入人,劲就散了。', quality: 4, fromTier: 9,
    passive: { counterRate: 0.05 },
    active: { name: '锁澜', desc: '每 5 回合散敌攻势', interval: 5, effect: 'weaken', power: 0.18 }
  },
  {
    id: 'af_xirang', name: '息壤印', desc: '印上生土,土上生肌,自己长自己。', quality: 5, fromTier: 10,
    passive: { hpPct: 0.06, regenPerRound: 0.03 },
    active: { name: '息壤', desc: '每 6 回合自生血肉', interval: 6, effect: 'heal', power: 0.1 }
  },
  {
    id: 'af_wuhui', name: '无回刺', desc: '刺出去就不回头,念头也一样。', quality: 5, fromTier: 11,
    passive: { armorPen: 0.05, executeThreshold: 0.03 },
    active: { name: '断念', desc: '每 5 回合钉住对手', interval: 5, effect: 'stun', power: 0.3 }
  }
]

export function artifactDef(id: string): ArtifactDef | undefined {
  return ARTIFACTS.find((a) => a.id === id)
}

/** 该阶可得的法宝 */
export function artifactsAtTier(tier: number): ArtifactDef[] {
  return ARTIFACTS.filter((a) => a.fromTier <= tier)
}

export const ARTIFACT_EFFECT_TEXT: Record<ArtifactEffect, string> = {
  damage: '额外伤害',
  drain: '汲血',
  shield: '结盾',
  heal: '回春',
  stun: '震慑',
  weaken: '削攻'
}
