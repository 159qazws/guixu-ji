import type { CombatRules } from '@/types'

// 奇门八门:远征启程前择一门而入,改的是**这一趟的打法**。
// 红线:八门**不含任何道源倍数** —— 门改战术,契约改经济,两者职责不许混。
// 不择门(常道)时,规则与从前逐字相同。

export type GateId = 'xiu' | 'sheng' | 'shang' | 'du' | 'jing9' | 'si' | 'jing7' | 'kai'

export interface GateDef {
  id: GateId
  name: string
  fullName: string
  gua: string
  direction: string
  /** 洛书宫位 1~9(中五无门) */
  palace: number
  kind: '吉' | '平' | '凶'
  desc: string
  gist: string
  rules: CombatRules
}

export const GATES: GateDef[] = [
  {
    id: 'xiu', name: '休', fullName: '休门', gua: '坎', direction: '北', palace: 1, kind: '吉',
    desc: '休养生息,越战越稳。', gist: '每三回合回血,但敌势亦涨。',
    rules: { perRounds: { interval: 3, playerHealPct: 0.06, playerShieldPct: 0, enemyAtkGrowth: 0.05 } }
  },
  {
    id: 'sheng', name: '生', fullName: '生门', gua: '艮', direction: '东北', palace: 8, kind: '吉',
    desc: '生机之门,回复极强,但出手略钝。', gist: '治疗 +40%,自身攻击 −5%。',
    rules: { healMult: 1.4, playerAtkMult: 0.95 }
  },
  {
    id: 'shang', name: '伤', fullName: '伤门', gua: '震', direction: '东', palace: 3, kind: '凶',
    desc: '以伤换伤,先手更利。', gist: '自身攻击 +15%,开场只余八成半气血。',
    rules: { playerAtkMult: 1.15, playerStartHpPct: 0.85 }
  },
  {
    id: 'du', name: '杜', fullName: '杜门', gua: '巽', direction: '东南', palace: 4, kind: '平',
    desc: '闭塞之门,双方都施展不开。', gist: '敌我攻击各 −10%。',
    rules: { playerAtkMult: 0.9, enemyAtkMult: 0.9 }
  },
  {
    id: 'jing9', name: '景', fullName: '景门', gua: '离', direction: '南', palace: 9, kind: '平',
    desc: '光景之门,会心更易,敌血更厚。', gist: '暴击率 +8%,敌方气血 +8%。',
    rules: { playerExtraMods: { critRate: 0.08 }, enemyHpMult: 1.08 }
  },
  {
    id: 'si', name: '死', fullName: '死门', gua: '坤', direction: '西南', palace: 2, kind: '凶',
    desc: '死中求生,攻守皆烈,不容久战。', gist: '敌我攻击皆大涨,回合上限压至 20。',
    rules: { playerAtkMult: 1.25, enemyAtkMult: 1.2, enemyHpMult: 1.15, maxRounds: 20 }
  },
  {
    id: 'jing7', name: '惊', fullName: '惊门', gua: '兑', direction: '西', palace: 7, kind: '凶',
    desc: '惊门速决,迟则生变。', gist: '自身攻击 +20%,回合上限压至 15。',
    rules: { playerAtkMult: 1.2, maxRounds: 15 }
  },
  {
    id: 'kai', name: '开', fullName: '开门', gua: '乾', direction: '西北', palace: 6, kind: '吉',
    desc: '开门大吉,利于速取 —— 门开久了,吉气自散。',
    gist: '治疗 +25%,敌方攻击 −5%,但回合上限压至 22。',
    // 补上代价:开门原先是八门里**唯一只有好处**的一门(治疗+25%、敌攻−5%),
    // 那它就不是「选择」而是「默认答案」,违背八门「各门皆有取舍」的前提。
    // 按「吉门宜速取」的说法给一个回合上限 —— 拖久了吉气自散。
    rules: { healMult: 1.25, enemyAtkMult: 0.95, maxRounds: 22 }
  }
]

const GATE_BY_ID = new Map(GATES.map((g) => [g.id, g]))

export function gateDef(id: string): GateDef | undefined {
  return GATE_BY_ID.get(id as GateId)
}
