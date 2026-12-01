import type { TalentDef } from '@/types'

// 转世带走的「天赋」:四等十二种,只抽 3 张进 ReincarnationView,
// 让每一世的开局与禁忌真的不一样(原作 33 种是规模,这里先立结构)。

export const TALENTS: TalentDef[] = [
  { id: 't_qi1', name: '吐纳如常', desc: '修行速度 +4%。', grade: 1, mods: { cultivationSpeed: 0.04 }, weight: 30 },
  { id: 't_stone1', name: '拾荒人', desc: '灵石掉落 +8%。', grade: 1, mods: { dropRate: 0.08 }, weight: 30 },
  { id: 't_luck1', name: '福缘浅种', desc: '机缘概率 +3%。', grade: 1, mods: { luck: 0.03 }, weight: 30 },
  { id: 't_body1', name: '筋骨清奇', desc: '体魄 +6%。', grade: 1, mods: { hpPct: 0.06 }, weight: 30 },
  { id: 't_qi2', name: '小周天', desc: '修行速度 +9%。', grade: 2, mods: { cultivationSpeed: 0.09 }, weight: 14 },
  { id: 't_trib2', name: '劫灰余悸', desc: '天劫减免 +4%。', grade: 2, mods: { tribulationResist: 0.04 }, weight: 14 },
  { id: 't_sword2', name: '剑骨', desc: '攻击 +10%。', grade: 2, mods: { attackPct: 0.1 }, weight: 14 },
  { id: 't_crit2', name: '破绽之眼', desc: '暴击率 +4%。', grade: 2, mods: { critRate: 0.04 }, weight: 14 },
  { id: 't_qi3', name: '大周天', desc: '修行速度 +16%。', grade: 3, mods: { cultivationSpeed: 0.16 }, weight: 5 },
  { id: 't_trib3', name: '雷体', desc: '天劫减免 +9%。', grade: 3, mods: { tribulationResist: 0.09 }, weight: 5 },
  { id: 't_immune3', name: '不忘', desc: '前世记忆护持神识:突破成功率 +2%,机缘 +5%。', grade: 3, mods: { luck: 0.05, breakthroughRate: 0.02 }, weight: 3 },
  { id: 't_fate4', name: '天命之人', desc: '一切机缘判定 +12%。', grade: 4, mods: { luck: 0.12, dropRate: 0.1 }, weight: 1 }
]

export function talentDef(id: string): TalentDef | undefined {
  return TALENTS.find((t) => t.id === id)
}
