import { artifactSkillName } from '@/data/artifactSkills'

// 越级组合(§3.6):用「道侣出战 + 法宝主技能」两层排布,以低战力磨过更高阶的首领。
//
// 这里只登记**排布本身**(哪门技能放哪个位),不含任何数值加成 —— 组合之所以成立,
// 全靠战斗解算里那门技能真实生效(控制链 / 封回血 / 高倍伤害),不是额外发的 buff。
// 数值一律回读 data/tables/skills;本表只回答「怎么摆」。
//
// 装配位与真实系统一一对应:
//   hero    → 主角技能位(cultivation.skillSlots,见 §3.4 4–5 位)
//   daoist1 → 第 1 位出战道侣(companions.deployCompanion + setCompanionSkill)
//   daoist2 → 第 2 位出战道侣

/** 组合里的一处装配 */
export interface ComboSlot {
  where: 'hero' | 'daoist1' | 'daoist2'
  skillId: string
}

export interface ComboDef {
  id: string
  name: string
  /** 这套组合凭什么越级 */
  effect: string
  slots: ComboSlot[]
  spec: string
}

export const COMBO_WHERE_NAMES: Record<ComboSlot['where'], string> = {
  hero: '主角技能位',
  daoist1: '道侣 1',
  daoist2: '道侣 2'
}

export const COMBOS: ComboDef[] = [
  {
    id: 'combo_a',
    name: '封神榜 · 造化玉碟 · 诛仙剑',
    effect: '两名道侣先手连控,主角诛仙剑收尾 —— 控制链接得上,低战力也能磨死高阶首领。',
    slots: [
      { where: 'daoist1', skillId: 'fengshenbang' },
      { where: 'daoist2', skillId: 'zaohuayudie' },
      { where: 'hero', skillId: 'zhuxianjian' }
    ],
    spec: '§3.6'
  },
  {
    id: 'combo_b',
    name: '诛仙剑 · 造化玉碟 · 封神榜',
    effect: '道侣先以诛仙压制,主角技能位挂封神榜补长控 —— 主角真元吃紧时的替代排布。',
    slots: [
      { where: 'daoist1', skillId: 'zhuxianjian' },
      { where: 'daoist2', skillId: 'zaohuayudie' },
      { where: 'hero', skillId: 'fengshenbang' }
    ],
    spec: '§3.6'
  }
]

export function comboById(id: string): ComboDef | undefined {
  return COMBOS.find((c) => c.id === id)
}

/** 这套组合要用到的全部法宝名(按装配位顺序),供界面/指引直读 */
export function comboSkillNames(combo: ComboDef): string[] {
  return combo.slots.map((s) => artifactSkillName(s.skillId))
}
