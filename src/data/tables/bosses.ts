// BOSS 表 —— 规格书 §12.1 首领挑战已知数据 + §22「以散财童子全抗 50 为基准每阶 +25%」自配平。
// 难度曲线全靠抗性值,不靠血量堆叠(文档 01 §3.1)。

export interface BossResist {
  眩晕: number
  虚弱: number
  魅惑: number
  昏睡: number
  禁法: number
}

export interface BossDef {
  id: string
  name: string
  level: number
  /** 速度:散财童子为 1,极低 —— 逼迫玩家堆速度抢先手(§3.2 四公式之一) */
  speed: number
  /** 五种控制抗性(§2.1「抗性」) */
  resist: BossResist
  /** 回合上限(§3.1 恒定 25) */
  roundLimit: number
  /** 解锁等级(§12.1) */
  unlocksAt: number
  /** 掉落池 */
  drops: string[]
  /** 规格书出处 */
  spec: string
}

/** 基准抗性 50(散财童子,§3.3/§12.1),每阶 ×1.25(§22) */
function resistTier(tier: number): BossResist {
  const v = Math.round(50 * 1.25 ** tier)
  return { 眩晕: v, 虚弱: v, 魅惑: v, 昏睡: v, 禁法: v }
}

export const BOSSES: BossDef[] = [
  // §12.1:散财童子 —— 速度 1 / 全抗 50 / 等级 30 / 解锁 15
  { id: 'sancaitongzi', name: '散财童子', level: 30, speed: 1, resist: resistTier(0), roundLimit: 25, unlocksAt: 15, drops: ['装备(可出红装)', '洗髓丹'], spec: '§3.3/§12.1' },
  { id: 'xunshanyaojiang', name: '巡山妖将', level: 45, speed: 3, resist: resistTier(1), roundLimit: 25, unlocksAt: 25, drops: ['装备', '洗髓丹', '金币'], spec: '§22 每阶+25%' },
  { id: 'youmingguijiang', name: '幽冥鬼将', level: 60, speed: 5, resist: resistTier(2), roundLimit: 25, unlocksAt: 40, drops: ['装备(真稀有)', '洗髓丹', '混元天晶'], spec: '§22 每阶+25%' },
  { id: 'fentianmowang', name: '焚天魔王', level: 85, speed: 8, resist: resistTier(3), roundLimit: 25, unlocksAt: 60, drops: ['红装', '洗髓丹', '侠义'], spec: '§22 每阶+25%' },
  { id: 'jiuyoumijun', name: '九幽魔君', level: 110, speed: 12, resist: resistTier(4), roundLimit: 25, unlocksAt: 85, drops: ['红装', '真龙魔血', '炼魂石'], spec: '§22 每阶+25%' },
  { id: 'tianjishouguan', name: '天机守关者', level: 140, speed: 16, resist: resistTier(5), roundLimit: 25, unlocksAt: 110, drops: ['真红装', '天机值', '技能书'], spec: '§22 每阶+25%' }
]

/** 汇总 BOSS 全抗性(§2.1「全抗性」,面板展示用):五种抗性一致时即为该值 */
export function allResistOf(boss: BossDef): BossResist & { 全抗性: number } {
  const r = boss.resist
  const 全抗性 = Math.round((r.眩晕 + r.虚弱 + r.魅惑 + r.昏睡 + r.禁法) / 5)
  return { ...r, 全抗性 }
}

export function bossById(id: string): BossDef | undefined {
  return BOSSES.find((b) => b.id === id)
}
