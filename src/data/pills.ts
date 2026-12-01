import type { PillDef } from '@/types'
import { buffDef } from '@/data/buffs'
import { fmtDuration, pct } from '@/utils/format'

// 丹药十种。经验类丹药一律按「等效闭关秒数」计价(expSecs)——
// 全游戏只有一把经验尺 expFromSecs,丹药/事件/战斗奖励同尺结算(原作纪律)。

export const PILLS: PillDef[] = [
  { id: 'p_juqi', name: '聚气丹', desc: '服之灵气涌动,修为小进。', quality: 1, kind: 'instant', minMajor: 0, instant: { expSecs: 90 }, recipe: { herb: 5, stoneTier: 1 } },
  { id: 'p_peiyuan', name: '培元丹', desc: '培固本元,修为中进。', quality: 2, kind: 'instant', minMajor: 2, instant: { expSecs: 400 }, recipe: { herb: 14, stoneTier: 3 } },
  { id: 'p_xisui', name: '洗髓丹', desc: '脱胎换骨,修为大进。', quality: 3, kind: 'instant', minMajor: 4, instant: { expSecs: 1500 }, recipe: { herb: 30, stoneTier: 5 } },
  { id: 'p_dazhuan', name: '大转还丹', desc: '一转还本,回灵七成。', quality: 2, kind: 'instant', minMajor: 1, instant: { qiPct: 0.7 }, recipe: { herb: 10, stoneTier: 2 } },
  { id: 'p_huxin', name: '护心丹', desc: '战后服用,气血速复。', quality: 1, kind: 'instant', minMajor: 0, instant: { healPct: 0.5 }, recipe: { herb: 4, stoneTier: 1 } },
  { id: 'p_ding', name: '凝神丹', desc: '服后神识清明半时辰。', quality: 2, kind: 'buff', minMajor: 1, buffId: 'focus', recipe: { herb: 8, stoneTier: 2 } },
  { id: 'p_yang', name: '养气丹', desc: '绵长生机,回春半时辰。', quality: 2, kind: 'buff', minMajor: 2, buffId: 'vital', recipe: { herb: 8, stoneTier: 3 } },
  { id: 'p_shan', name: '护山丹', desc: '结出临时山门灵光。', quality: 3, kind: 'buff', minMajor: 3, buffId: 'shielded', recipe: { herb: 15, stoneTier: 4 } },
  { id: 'p_fu', name: '福缘丹', desc: '短期内吉星照命。', quality: 3, kind: 'buff', minMajor: 3, buffId: 'blessed', recipe: { herb: 20, stoneTier: 5 } },
  { id: 'p_wudao', name: '悟道丹', desc: '一缕先天道韵,可遇顿悟。', quality: 4, kind: 'buff', minMajor: 5, buffId: 'insight', recipe: { herb: 40, stoneTier: 7, materials: { m_herb_moon: 3, m_moon_dew: 2 }  } },
  // —— 世间诸丹 ——
  { id: 'p_qingxin', name: '清心散', desc: '洗去杂念,修行稍快。', quality: 1, kind: 'buff', minMajor: 0, buffId: 'focus', recipe: { herb: 3, stoneTier: 1 } },
  { id: 'p_guben', name: '固本散', desc: '固住元气,长久受益。', quality: 1, kind: 'buff', minMajor: 1, buffId: 'vital', recipe: { herb: 6, stoneTier: 1 } },
  { id: 'p_xiaohuan', name: '小还丹', desc: '气血立复四成。', quality: 2, kind: 'instant', minMajor: 1, instant: { healPct: 0.4 }, recipe: { herb: 8, stoneTier: 2 } },
  { id: 'p_huoli', name: '活络丹', desc: '活血通络,出手更快。', quality: 2, kind: 'buff', minMajor: 2, buffId: 'focus', recipe: { herb: 10, stoneTier: 2 } },
  { id: 'p_jingxue', name: '凝血丹', desc: '止血生肌,即刻见效。', quality: 2, kind: 'instant', minMajor: 2, instant: { healPct: 0.6 }, recipe: { herb: 12, stoneTier: 3 } },
  { id: 'p_zhenqi', name: '镇气丹', desc: '压住翻涌的灵气。', quality: 2, kind: 'instant', minMajor: 2, instant: { qiPct: 0.5 }, recipe: { herb: 10, stoneTier: 3 } },
  { id: 'p_xuanling', name: '玄灵丹', desc: '宁神定魄,不畏震慑。', quality: 3, kind: 'buff', minMajor: 3, buffId: 'shielded', recipe: { herb: 18, stoneTier: 4 } },
  { id: 'p_baihua', name: '百花酿', desc: '以百花入药,服之气机绵长。', quality: 3, kind: 'instant', minMajor: 3, instant: { expSecs: 900 }, recipe: { herb: 24, stoneTier: 4 } },
  { id: 'p_shouwu', name: '兽骨丸', desc: '兽骨磨粉,服之筋骨强健。', quality: 3, kind: 'buff', minMajor: 3, buffId: 'vital', recipe: { herb: 20, stoneTier: 4 } },
  { id: 'p_ningyuan', name: '凝元丹', desc: '凝住一身元气,修为大进。', quality: 3, kind: 'instant', minMajor: 4, instant: { expSecs: 2200 }, recipe: { herb: 30, stoneTier: 5 } },
  { id: 'p_jinye', name: '金液丹', desc: '金液入腹,皮肉如铁。', quality: 4, kind: 'buff', minMajor: 4, buffId: 'shielded', recipe: { herb: 36, stoneTier: 6, materials: { m_ore_blood: 3, m_ore_thunder: 2 }  } },
  { id: 'p_huanyang', name: '还阳丹', desc: '一线生机续回。', quality: 4, kind: 'instant', minMajor: 5, instant: { healPct: 0.9 }, recipe: { herb: 40, stoneTier: 6, materials: { m_herb_soul: 3, m_herb_blood: 4 }  } },
  { id: 'p_taixi', name: '胎息丹', desc: '如婴儿处胎,吐纳无息。', quality: 4, kind: 'buff', minMajor: 5, buffId: 'insight', recipe: { herb: 45, stoneTier: 7, materials: { m_herb_moon: 4, m_herb_ice: 3 }  } },
  { id: 'p_zixia', name: '紫霞丹', desc: '紫霞入体,修为暴涨。', quality: 4, kind: 'instant', minMajor: 6, instant: { expSecs: 5000 }, recipe: { herb: 55, stoneTier: 7, materials: { m_herb_fire: 4, m_herb_dragon: 2 }  } },
  { id: 'p_zhenpo', name: '镇魄丹', desc: '镇压神魂,万邪不侵。', quality: 5, kind: 'buff', minMajor: 6, buffId: 'blessed', recipe: { herb: 70, stoneTier: 8, materials: { m_herb_soul: 5, m_ore_void: 2 }  } },
  { id: 'p_zaohua', name: '造化丹', desc: '夺天地一分造化。', quality: 5, kind: 'instant', minMajor: 7, instant: { expSecs: 12000 }, recipe: { herb: 90, stoneTier: 9, materials: { m_herb_immortal: 4, m_ore_god: 2 }  } },
  { id: 'p_guixu', name: '归墟丹', desc: '诸药之归,称之归墟。', quality: 5, kind: 'instant', minMajor: 9, instant: { expSecs: 30000, qiPct: 1 }, recipe: { herb: 120, stoneTier: 10, materials: { m_herb_chaos: 5, m_ore_chaos: 3, m_dragon_scale: 1 }  } },
  { id: 'p_buTian', name: '补天丹', desc: '补的是一身道基。', quality: 5, kind: 'buff', minMajor: 10, buffId: 'insight', recipe: { herb: 150, stoneTier: 11 } },
  { id: 'p_dadao', name: '大道丹', desc: '闻之如闻大道,世间仅此一炉。', quality: 5, kind: 'instant', minMajor: 11, instant: { expSecs: 80000 }, recipe: { herb: 200, stoneTier: 12 } },
  // 渡劫专用:劫前服下,护体折进劫初气血池、生机按波回血(键见 data/buffs.ts:tribguard)。
  // 补的是 tribulationShield / tribulationHeal 这两处「有读无源」的缺口。
  // 与护山丹同档(quality 3),不设具体灵材门槛 —— 低品丹不卡材料是既有红线(materialLoop.spec)。
  { id: 'p_dujie', name: '渡劫丹', desc: '劫云压顶前服下,护体固元,多几分生机。', quality: 3, kind: 'buff', minMajor: 3, buffId: 'tribguard', recipe: { herb: 22, stoneTier: 4 } }
]

export function pillDef(id: string): PillDef | undefined {
  return PILLS.find((p) => p.id === id)
}

/**
 * 丹药的**真实功效**文案(只描述 data 里声明的项,不编):
 * instant 的三把尺(expSecs / qiPct / healPct)与 buffId 回查 data/buffs,
 * 与 core/pillService.usePill 的结算同一份数据。
 * 修炼页「以药辅道」与洞府「丹方详情」共用这一份,不各写一套。
 */
export function pillEffectText(def: PillDef): string {
  if (def.kind === 'buff' && def.buffId) {
    const b = buffDef(def.buffId)
    return b
      ? `服下即得「${b.name}」状态,持续 ${fmtDuration(b.durationSec)} —— ${b.desc}`
      : '服下即得状态加身。'
  }
  const ins = def.instant
  if (ins?.expSecs) return `服下即涨修为,等效闭关 ${fmtDuration(ins.expSecs)};至多补满本级所需的一半,溢出不入账。`
  if (ins?.qiPct) return `服下即回灵气 ${pct(ins.qiPct)};灵气已满则不入账。`
  if (ins?.healPct) return `服下即复气血 ${pct(ins.healPct)} —— 战斗 / 战后应急之用。`
  return '服下即时生效。'
}
