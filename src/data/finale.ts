import type { CombatRules, WorldFoeShape } from '@/types'

// 终章 · 终局决战 —— 真仙终局的收束之战。
//
// 一诺之战:四界全破、道途已择之后,归墟自四界之底浮出。
// 这是全作唯一一场「有来龙去脉」的独战:敌只有一位,却是四界所供的同一个东西。
//
// 纪律:
//   · 锚点阶 12(与四界同顶,守「锚点 ≤12」红线),难度靠阶段与专属规则,不靠越界数值;
//   · 机制全走引擎已支持的字段(phases / CombatRules),不新造战斗系统;
//   · 文案短句、对话驱动、动作收束,不点题、不说教。

/** 终章的唯一标识:道痕 targetId、持久化字段都用它 */
export const FINALE_ID = 'finale'

/** 决战锚点阶:与无相天同顶,不越 12 */
export const FINALE_ANCHOR_TIER = 12

/** 通关道源赏:终章的分量(远高于一趟远征的 60) */
export const FINALE_REWARD_DAO_SOURCE = 300

/**
 * 归墟 —— 四界之底同一个东西。
 * hpR 取 1.7(单挑一位),三阶段负责越打越烈。
 */
export const FINALE_FOE: WorldFoeShape = {
  name: '归墟',
  icon: 'moon',
  atkR: 0.9,
  defR: 0.5,
  hpR: 1.7,
  speed: 1.15,
  skills: [
    { name: '归墟一线', mult: 1.9, rate: 0.4 },
    { name: '万水归一', mult: 2.4, rate: 0.25 },
    { name: '无相潮', mult: 1.1, rate: 0.5, hits: 3 }
  ],
  phases: [
    { hpThreshold: 0.66, label: '潮生', modChanges: { damageBonus: 0.15, dodgeRate: 0.1 } },
    { hpThreshold: 0.33, label: '倒悬', modChanges: { damageBonus: 0.25, critRate: 0.1 } },
    { hpThreshold: 0.12, label: '终末', modChanges: { attackPct: 0.2, damageBonus: 0.2 } }
  ]
}

/**
 * 决战专属规则:一场不能拖的独战。
 *   · 回合上限放宽 —— 独战血厚,给足回合,但每八回合敌势渐涨,拖到后面必被压死;
 *   · 回复被削 —— 长生道之外,别指望靠回血耗过去;
 *   · 敌势双维抬升 —— 攻与准,逼玩家在阶段切换前打完。
 */
export const FINALE_RULES: CombatRules = {
  maxRounds: 60,
  enemyAtkMult: 1.1,
  healMult: 0.85,
  enemyExtraMods: { critRate: 0.1, damageReduction: 0.1 },
  perRounds: { interval: 8, playerHealPct: 0.03, playerShieldPct: 0.03, enemyAtkGrowth: 0.07 }
}

/** 终章入口卡的标题与提要(界面展示;与剧情 beat 同一口径的短句) */
export const FINALE_TITLE = '终章 · 归墟'
export const FINALE_DESC = '四界既是封印,也是供奉。你在四界里走的每一遭,都把底下的东西喂大了一分 —— 它现在浮上来了。'

/** 决战机制说明(逐条展示给玩家,不藏在代码里) */
export const FINALE_RULE_TEXT: string[] = [
  '归墟独战:只有它一位,气血却厚过四界任何一位天主',
  '三度惊涛:血量降到 2/3、1/3、近末时,它换一副凶相',
  '每过八回合:你回三分血、得三分护,它也涨一层攻势 —— 拖不得',
  '回合上限 60:给你的不是耗死它的时间,是打完它的时间'
]

/**
 * 战中交互台词:注入回放 log(见 core/finale.injectFinaleBanter)。
 * `phase[i]` 与 FINALE_FOE.phases[i] 一一对应 —— 阶段触发即接一句。
 * open 开场、closeWin / closeLose 收束。side 决定战报行配色(同 CombatLogEntry)。
 */
export interface BanterLine {
  side: 'p' | 'e' | 'sys'
  text: string
}

export interface FinaleBanter {
  open: BanterLine[]
  phase: BanterLine[][]
  closeWin: BanterLine[]
  closeLose: BanterLine[]
}

export const FINALE_BANTER: FinaleBanter = {
  open: [
    { side: 'sys', text: '四道封印在你脚下一同发了热。' },
    { side: 'e', text: '归墟:四界供了我这么久,你倒自己走上来了。' }
  ],
  phase: [
    [
      { side: 'e', text: '归墟:这一下,是赤炎的。' },
      { side: 'p', text: '你:那就先记在天上。' }
    ],
    [
      { side: 'e', text: '归墟:万刃到齐了。' },
      { side: 'sys', text: '你的刀口,裂得更开了些。' }
    ],
    [
      { side: 'e', text: '归墟:水,要退了。' },
      { side: 'e', text: '归墟:你也在退 —— 跟从前一样。' }
    ]
  ],
  closeWin: [
    { side: 'sys', text: '归墟散了。四道封印同时冷下去。' },
    { side: 'sys', text: '你站在原地,等了一会儿。没有再退。' }
  ],
  closeLose: [
    { side: 'sys', text: '你退了一步,又一步。' },
    { side: 'e', text: '归墟:它知道你会再来。' }
  ]
}
