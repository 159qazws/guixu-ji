import type { StatMods } from '@/types'

// 成就:track → 达成 → 一次性发奖 的闭环(承 stores/game 的原骨架,表挪到 data 层集中)。
//
// 两条纪律:
//   ① req 的 counter 必须是真实存在的计数 —— 要么有 track('xxx') 调用点,
//      要么列进 DERIVED_COUNTERS(由引擎周期性按「当前状态」回写,见 engine.tick)。
//   ② 奖励只有两种:灵石(rewardStoneN,走既有 stoneByTier 尺)或常驻词条
//      (rewardMods,键必须出自 StatKey,dataIntegrity 双向审计会拦)。
//      词条与称号同路:由已达成集合派生,天然幂等,不存在「发两次」。

export interface AchievementDef {
  id: string
  name: string
  desc: string
  target: number
  counter: string
  rewardStoneN?: number // stoneByTier(1, n) 发放
  /** 达成后的常驻词条(小奖励;键必须出自 StatKey) */
  rewardMods?: StatMods
}

/**
 * 派生计数白名单:这些不是「动作」,是「状态」,没有天然的 track 时机 ——
 * 引擎在每次成就检查前按当前状态回写(见 engine.tick 的 syncDerivedCounters)。
 * 除这张清单之外的 counter 必须有真实 track() 调用点(spec 审计锁定)。
 */
export const DERIVED_COUNTERS: Record<string, string> = {
  resonances: '已点亮的灵脉共振对数(两脉各自 ≥20)',
  veinPatterns: '已点亮的脉纹档位数(总点 30/60/90)',
  pureRoot: '当前灵根是否纯一无杂(单根画像,1/0)'
}

export const ACHIEVEMENTS: AchievementDef[] = [
  // ── 战斗 / 境界(原有四条,id 沿用不改 —— 存档里的 achieved 认 id)──
  { id: 'ch_firstblood', name: '初阵', desc: '首胜一场历练战斗。', target: 1, counter: 'battleWins', rewardStoneN: 3 },
  { id: 'ch_boss', name: '斩关', desc: '诛杀一名守关首领。', target: 1, counter: 'bossKills', rewardStoneN: 5 },
  { id: 'ch_zhuji', name: '道基初成', desc: '第一次破大关。', target: 1, counter: 'realms_advanced', rewardStoneN: 8 },
  // ── 破境里程碑(2026-10):把「提升境界」这条主线的中段补上 —— 五破 / 十破大关 ──
  { id: 'ch_bt_5', name: '五破大关', desc: '累计渡过五重大关天劫。', target: 5, counter: 'realms_advanced', rewardMods: { tribulationResist: 0.02 } },
  { id: 'ch_bt_10', name: '十破大关', desc: '累计渡过十重大关天劫。', target: 10, counter: 'realms_advanced', rewardMods: { attackPct: 0.03 } },
  { id: 'ch_rebirth', name: '二世为人', desc: '第一次转世。', target: 1, counter: 'reincarnations', rewardStoneN: 10 },

  // ── 历练深入 ──
  { id: 'ch_boss_10', name: '关山踏尽', desc: '诛杀十名守关首领。', target: 10, counter: 'bossKills', rewardMods: { attackPct: 0.02 } },
  // 2026-10 扩充:全区链增至 15 区,补一档更高的首领斩获(含归墟余域三首领)
  { id: 'ch_boss_15', name: '关山度若飞', desc: '诛杀十五名守关首领,踏遍归墟余域。', target: 15, counter: 'bossKills', rewardMods: { critRate: 0.02 } },
  { id: 'ch_secret_1', name: '初探秘境', desc: '首次通关一座秘境。', target: 1, counter: 'secretClears', rewardStoneN: 15 },
  // 七座秘境全数打通(2026-10 扩充后)
  { id: 'ch_secret_5', name: '五入宝山', desc: '累计通关五座次秘境。', target: 5, counter: 'secretClears', rewardMods: { dropRate: 0.02 } },

  // ── 奇缘链 ──
  { id: 'ch_chain_1', name: '缘故一场', desc: '走完第一条奇缘链。', target: 1, counter: 'chainsDone', rewardStoneN: 15 },
  { id: 'ch_chain_3', name: '三缘圆满', desc: '走完三条奇缘链。', target: 3, counter: 'chainsDone', rewardMods: { cultivationSpeed: 0.02 } },

  // ── 坊市经营 ──
  { id: 'ch_market_10', name: '市井老手', desc: '在坊市成交十笔。', target: 10, counter: 'marketDeals', rewardStoneN: 20 },
  { id: 'ch_market_50', name: '贾仙之名', desc: '在坊市成交五十笔。', target: 50, counter: 'marketDeals', rewardMods: { luck: 0.02 } },

  // ── 同游 ──
  { id: 'ch_outing_5', name: '同游之谊', desc: '与同行者共历五程。', target: 5, counter: 'outings', rewardStoneN: 10 },
  { id: 'ch_outing_20', name: '旧人常伴', desc: '与同行者共历二十程。', target: 20, counter: 'outings', rewardMods: { hpPct: 0.02 } },

  // ── 灵脉:脉纹与共振(派生计数,引擎回写)──
  { id: 'ch_resonance_1', name: '脉气初通', desc: '点亮一组灵脉共振。', target: 1, counter: 'resonances', rewardMods: { cultivationSpeed: 0.015 } },
  { id: 'ch_resonance_3', name: '脉脉相通', desc: '点亮三组灵脉共振。', target: 3, counter: 'resonances', rewardMods: { dropRate: 0.02 } },
  { id: 'ch_pattern_2', name: '纹路成环', desc: '点亮两档脉纹(总投点 60)。', target: 2, counter: 'veinPatterns', rewardMods: { breakthroughRate: 0.01 } },

  // ── 灵根纯度 ──
  { id: 'ch_pure_root', name: '天根纯一', desc: '身怀纯一无杂的单根灵根。', target: 1, counter: 'pureRoot', rewardMods: { cultivationSpeed: 0.03 } },

  // ── 财货 ──
  { id: 'ch_stone_1e4', name: '稍有积蓄', desc: '累计收获一万灵石。', target: 10000, counter: 'stonesEarned', rewardStoneN: 30 },
  { id: 'ch_stone_1e7', name: '石海成渊', desc: '累计收获一千万灵石。', target: 10000000, counter: 'stonesEarned', rewardMods: { luck: 0.03 } }
]

export function achievementDef(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id)
}

/** 已达成成就合计的常驻词条(由 achieved 集合派生,天然幂等) */
export function achievementMods(achieved: Record<string, boolean>): StatMods {
  const out: Record<string, number> = {}
  for (const a of ACHIEVEMENTS) {
    if (!achieved[a.id] || !a.rewardMods) continue
    for (const [k, v] of Object.entries(a.rewardMods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out as StatMods
}
