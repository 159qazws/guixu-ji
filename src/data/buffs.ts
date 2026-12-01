import type { BuffDef } from '@/types'
import { TRIB_TEMPER_HEAL, TRIB_WARD_SHIELD } from './constants'

// buff 单一注册表:丹药、事件、突破失手都只能引用这里的 id ——
// 「引用的 buff id 必须真实注册」由 cultivation 层的 spec 锁死(原作教训)。

export const BUFFS: BuffDef[] = [
  // 「injury 道伤」与下面三档「wound_* 败退之伤」分工明确、不合并(ROADMAP §4.3):
  //   · injury —— 只由际遇/奇缘链的「受创」后果与突破失手(failBreakthrough)给,短时轻罚;
  //   · wound_* —— 只由败退惩罚(core/defeatPenalty)按连败档位给,是渐进的败北代价。
  // 两者来源不同、语义不同,各管各的;若日后要动,先读这段注释再动手。
  { id: 'injury', name: '道伤', desc: '受创未愈,修行减半。', durationSec: 150, kind: 'bad', mods: { cultivationSpeed: -0.5 } },
  { id: 'poison', name: '淬毒', desc: '毒素入体,气血衰败。', durationSec: 120, kind: 'bad', mods: { hpPct: -0.1, speed: -2 } },

  // ── 败退之伤:历练/秘境失利留下的三档负面状态 ──
  // 用三个独立 buff 而不是一个「层数」:addBuff 对同类是**续时**而非叠层,
  // 所以想表达「败得越重伤得越深」,就必须是三个不同的 id。
  {
    id: 'wound_light', name: '轻伤', desc: '皮肉之伤,尚可支撑。',
    durationSec: 180, kind: 'bad', mods: { defensePct: -0.08, cultivationSpeed: -0.15 }
  },
  {
    id: 'wound_heavy', name: '重伤', desc: '经脉受创,出手迟滞。',
    durationSec: 420, kind: 'bad', mods: { attackPct: -0.12, defensePct: -0.15, hpPct: -0.1, cultivationSpeed: -0.3, speed: -3 }
  },
  {
    id: 'wound_broken', name: '道基受损', desc: '道基为之动摇,修行大滞。',
    durationSec: 900, kind: 'bad',
    mods: { attackPct: -0.2, defensePct: -0.22, hpPct: -0.18, cultivationSpeed: -0.5, critRate: -0.05, luck: -0.1, speed: -5 }
  },

  { id: 'insight', name: '顿悟', desc: '心窍打开,修行如饮长鲸。', durationSec: 300, kind: 'good', mods: { cultivationSpeed: 0.5 } },
  { id: 'vital', name: '养气', desc: '吐纳有序,回复绵长。', durationSec: 300, kind: 'good', mods: { regenPerRound: 0.05 } },
  { id: 'focus', name: '凝神', desc: '神识清明,出手见隙。', durationSec: 300, kind: 'good', mods: { critRate: 0.06 } },
  { id: 'shielded', name: '护山咒', desc: '山门灵光护体。', durationSec: 180, kind: 'good', mods: { shieldPower: 0.3, damageReduction: 0.05 } },
  { id: 'blessed', name: '福泽', desc: '吉星照命,机缘将至。', durationSec: 600, kind: 'good', mods: { luck: 0.15, dropRate: 0.1 } },

  // 渡劫专用(由「渡劫丹」p_dujie 给出)。此前渡劫面板会取用 tribulationShield /
  // tribulationHeal 两个键,却**全项目没有出处** —— 玩家永远拿不到,那两行恒为 0。
  // 现由此 buff 补上来源:护体折进劫初气血池,生机按波回血(数值口径见 core/tribulation.ts)。
  // 时限短于一次闭关、长于一次突破 —— 只够「劫前服下」这个用法。
  {
    id: 'tribguard', name: '渡厄', desc: '劫云压顶,护体与生机俱盛。',
    durationSec: 300, kind: 'good', mods: { tribulationShield: 0.5, tribulationHeal: 0.03 }
  },
  // 劫前备劫物(由「布阵符/温养符」直购给出,见 data/tribPreps)。各攻一维、各薄一分:
  // 布阵符只厚护持,温养符只添生机 —— 与渡劫丹(两维兼有)分工互补。
  {
    id: 'tribward', name: '御劫', desc: '劫前布阵,护体增厚。',
    durationSec: 600, kind: 'good', mods: { tribulationShield: TRIB_WARD_SHIELD }
  },
  {
    id: 'tribtemper', name: '温养', desc: '劫前温养,劫中回元。',
    durationSec: 600, kind: 'good', mods: { tribulationHeal: TRIB_TEMPER_HEAL }
  }
]

export function buffDef(id: string): BuffDef | undefined {
  return BUFFS.find((b) => b.id === id)
}
