import type { EquipmentTemplate, EquipSlot } from '@/types'
import { realmDef } from './realms'

// 八槽位 × 每槽四名 = 32 张模板(原作 288 张是名字规模)。
// base 权重决定生成时三维的分配,同槽不同名 = 不同性格的构筑件。

const SLOT_DEFS: Record<EquipSlot, { zh: string; base: EquipmentTemplate['base'] }> = {
  weapon: { zh: '法器', base: { attack: 1.0, defense: 0.1, maxHp: 0.4 } },
  robe: { zh: '道袍', base: { attack: 0.1, defense: 0.8, maxHp: 1.0 } },
  hat: { zh: '冠巾', base: { attack: 0.1, defense: 0.7, maxHp: 0.9 } },
  boots: { zh: '云履', base: { attack: 0.2, defense: 0.6, maxHp: 0.6, speed: 1.0 } },
  ring: { zh: '戒指', base: { attack: 0.7, defense: 0.3, maxHp: 0.3 } },
  pendant: { zh: '玉佩', base: { attack: 0.3, defense: 0.4, maxHp: 0.8 } },
  jade: { zh: '灵玉', base: { attack: 0.2, defense: 0.9, maxHp: 0.8 } },
  scroll: { zh: '古卷', base: { attack: 0.8, defense: 0.2, maxHp: 0.5 } }
}

// 命名自成一系:字根取自归墟意象(锈 / 潮 / 烬 / 枢 / 岸 / 渡 / 碑 / 墟),
// 刻意避开原作的「太玄 / 紫霄 / 混元 / 太乙」一路,免得两作的名字混在一起。
//
// **每槽四名,每名覆盖连续 3 阶**(见 mk 里的 `floor((tier-1)/3)`)——
// 即第 1~3 / 4~6 / 7~9 / 10~12 阶同名。这是有意为之的档位递进:
// 同名的三阶里,是「第几阶」在区分强弱(desc 里写明),名字只是性格标签。
// 故 12 阶里出现同名是设计,不是命名不足。
const NAMES: Record<EquipSlot, string[]> = {
  weapon: ['锈铁尺', '潮汐锥', '烬海长戟', '玄枢断界刃'],
  robe: ['粗葛衣', '潮痕短褐', '烬纹战袍', '渡厄玄裳'],
  hat: ['破毡帽', '潮生软巾', '烬色方冠', '岸头玄冕'],
  boots: ['泥行履', '潮退快靴', '烬途疾履', '渡隙无痕履'],
  ring: ['锈环', '潮信指环', '烬砂玉戒', '玄枢空明戒'],
  pendant: ['兽齿坠', '潮音玉坠', '烬海残碑佩', '归墟道印'],
  jade: ['石胆', '温胆玉', '潮心翠玉', '岸头玄圭'],
  scroll: ['断简', '潮纹素卷', '烬火真诀', '无字墟典']
}

function mk(slot: EquipSlot, tier: number): EquipmentTemplate {
  const def = SLOT_DEFS[slot]
  const names = NAMES[slot]
  const nameIdx = Math.min(names.length - 1, Math.floor((tier - 1) / 3))
  const realm = realmDef(tier - 1).name
  return {
    id: `${slot}_t${tier}`,
    name: names[nameIdx],
    slot,
    // 境界归属写进描述:详情/提示框据此显示「可穿戴所需最低境界」
    desc: `${realm}境·${def.zh}·${names[nameIdx]}(第 ${tier} 阶)`,
    base: def.base,
    tier
  }
}

export const EQUIPMENT_TEMPLATES: EquipmentTemplate[] = (
  Object.keys(SLOT_DEFS) as EquipSlot[]
).flatMap((slot) => Array.from({ length: 12 }, (_, i) => mk(slot, i + 1)))

export function templateDef(id: string): EquipmentTemplate {
  return EQUIPMENT_TEMPLATES.find((t) => t.id === id) ?? EQUIPMENT_TEMPLATES[0]
}
