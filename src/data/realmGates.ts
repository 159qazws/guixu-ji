// 道关(F-02):破境路上的「两难题」,不是硬门。
//
// 设计纪律:
//   · 12 座关挂在每十层的末尾(第 10/20/…/120 层),打不打都能继续破境;
//   · 6 类母题轮转(心魔 / 丹毒 / 器劫 / 尘缘 / 杀劫 / 静关),每关三选一;
//   · 成功刻一枚「道基」;道基是规则不是数值,最多同时带 3 枚,同名不叠加;
//   · 退让=不战,保留进境,但这一关没有道基;失败只损失投入,不降境。
//
// 表只给「关是什么、三个选项各付什么、成率多少、给哪枚道基」。
// 掷骰、结算、道基词条汇总在 core/realmGate.ts —— 界面不自己算。

export type GateThemeId = 'mind' | 'poison' | 'artifact' | 'worldly' | 'kill' | 'still'
export type GateChoiceId = 'face' | 'borrow' | 'yield'

/** 0-based 层号:9 = 第 10 层,119 = 第 120 层 */
export const GATE_LAYER_START = 9
export const GATE_LAYER_STEP = 10
export const GATE_TOTAL = 12
/** 同时可带的道基上限 */
export const GATE_MARK_MAX = 3

export interface GateThemeDef {
  id: GateThemeId
  name: string
  /** 关帖上的题面 */
  question: string
  faceName: string
  faceDesc: string
  borrowName: string
  borrowDesc: string
  yieldDesc: string
  /** 借外物的「依赖」注脚 */
  borrowSide: string
}

export const GATE_THEMES: GateThemeDef[] = [
  {
    id: 'mind',
    name: '心魔',
    question: '旧念化形,坐于对面,与你一般模样。它开口便是你最不愿听的那句话。',
    faceName: '直面',
    faceDesc: '以道心硬接这一问,不借外物。赢了,心湖澄澈;输了,只损道韵。',
    borrowName: '借外物',
    borrowDesc: '燃一道清心符,借外力压住心魔。成算更高,但道基会留一道「依赖」。',
    yieldDesc: '不战,退一步。此关不取道基,但进境照旧。',
    borrowSide: '依赖:道心借了外物,渡劫时少一分定力。'
  },
  {
    id: 'poison',
    name: '丹毒',
    question: '丹田里积年的药力忽然翻涌,像一条火线顺经脉往上爬。',
    faceName: '炼化',
    faceDesc: '以自身真元慢慢炼尽丹毒,耗时耗神,但不欠外债。',
    borrowName: '借外物',
    borrowDesc: '取一枚洗尘丹镇压丹毒。见效快,药性却会缠在道基上。',
    yieldDesc: '不炼了,压住便走。此关不取道基,但进境照旧。',
    borrowSide: '依赖:丹毒暂压,药性入体,护体之气薄一分。'
  },
  {
    id: 'artifact',
    name: '器劫',
    question: '本命法器在匣中自鸣,器灵问你:它替你挡过多少劫,你可愿替它挡一次?',
    faceName: '护器',
    faceDesc: '以神魂护住器灵,共担这一劫。器安,人也安。',
    borrowName: '借外物',
    borrowDesc: '以灵石喂器、以符灰补纹。器劫速平,但器性从此认钱不认人。',
    yieldDesc: '封匣不观。此关不取道基,但进境照旧。',
    borrowSide: '依赖:器灵尝到供奉,道基里多一分「器重于己」。'
  },
  {
    id: 'worldly',
    name: '尘缘',
    question: '山下有人捎来一封旧信,字迹是你还未修行时的故人。信里只问一句:还好吗?',
    faceName: '入世',
    faceDesc: '提笔回信,认下这段尘缘。心有了归处,道也有了裂缝。',
    borrowName: '借外物',
    borrowDesc: '托人捎去一笔盘缠,替你了断俗事。缘断得干净,却欠了人情。',
    yieldDesc: '把信收进匣底,不读也不回。此关不取道基,但进境照旧。',
    borrowSide: '依赖:俗事虽了,人情未清,心境易被牵动。'
  },
  {
    id: 'kill',
    name: '杀劫',
    question: '仇家拦在关前,说他等你这一日等了三十年。你已分不清是谁欠谁。',
    faceName: '了断',
    faceDesc: '以手中兵刃了断旧怨。胜者活,败者亦不降境,只损资粮。',
    borrowName: '借外物',
    borrowDesc: '请旁门客替你出手,许他一份重酬。命保住了,杀气却留在道基上。',
    yieldDesc: '绕道而行。此关不取道基,但进境照旧。',
    borrowSide: '依赖:杀业有人代偿,道基却记着这笔账。'
  },
  {
    id: 'still',
    name: '静关',
    question: '关前无风、无雷、无一人。你坐下,听见自己的心跳,一声比一声慢。',
    faceName: '入定',
    faceDesc: '就此坐关,坐到忘了时辰。成则道基澄明,败则白坐一场。',
    borrowName: '借外物',
    borrowDesc: '燃一炉安神香,借香气入定。坐得容易,定得不深。',
    yieldDesc: '起身过门。此关不取道基,但进境照旧。',
    borrowSide: '依赖:香尽则散,道基里的静是借来的。'
  }
]

export interface GateCost {
  /** 灵石,走 resources.spendStone */
  stone?: number
  /** 道韵,走 resources.wudao */
  wudao?: number
}

export interface GateChoiceDef {
  id: GateChoiceId
  name: string
  desc: string
  /** 0–1;退让固定 1(不掷) */
  chance: number
  cost: GateCost
  /** 成功后刻的道基 id;退让没有 */
  markId?: string
  /** 借外物的副作用说明 */
  side?: string
}

export interface RealmGateDef {
  id: string
  /** 0-based 层号,9/19/…/119 */
  layer: number
  /** 展示用层数,10/20/…/120 */
  layerNo: number
  theme: GateThemeDef
  name: string
  question: string
  choices: GateChoiceDef[]
}

export interface GateMarkDef {
  id: string
  name: string
  themeId: GateThemeId
  themeName: string
  /** 来源:第几层、哪座关 */
  source: string
  desc: string
  /** 常驻词条:只写既有词条键,由 player.finalStats 统一归集 */
  mods: Record<string, number>
  side?: string
}

/** 阶数越高,关越难;但只压成率与价码,不压成「必过/必败」 */
const tierScale = (index: number) => 1 + Math.floor(index / 6) * 0.35

function markOf(
  theme: GateThemeDef, index: number, choice: 'face' | 'borrow', mods: Record<string, number>,
  name: string, desc: string
): GateMarkDef {
  return {
    id: `gm_${theme.id}_${index}_${choice}`,
    name,
    themeId: theme.id,
    themeName: theme.name,
    source: `第 ${(index + 1) * 10} 层 · ${theme.name}关`,
    desc,
    mods,
    ...(choice === 'borrow' ? { side: theme.borrowSide } : {})
  }
}

/** 12 座关 × 每座两枚可得道基(直面 / 借外物);退让不给 */
function buildGate(index: number): { gate: RealmGateDef; marks: GateMarkDef[] } {
  const theme = GATE_THEMES[index % GATE_THEMES.length]
  const layerNo = (index + 1) * 10
  const layer = GATE_LAYER_START + index * GATE_LAYER_STEP
  const scale = tierScale(index)
  const tier = 1 + Math.floor(index / 6)

  let faceMods: Record<string, number>
  let borrowMods: Record<string, number>
  let faceName: string
  let faceDesc: string
  let borrowName: string
  let borrowDesc: string

  switch (theme.id) {
    case 'mind':
      faceMods = { breakthroughRate: 0.02 * scale }
      borrowMods = { damageBonus: 0.03 * scale, tribulationResist: -0.01 }
      faceName = '道基·定'
      faceDesc = `破境更稳(突破率 +${(faceMods.breakthroughRate * 100).toFixed(1)}%)。`
      borrowName = '道基·借火'
      borrowDesc = `斗法更利(伤害 +${(borrowMods.damageBonus * 100).toFixed(1)}%),但渡劫少一分定力。`
      break
    case 'poison':
      faceMods = { damageReduction: 0.02 * scale }
      borrowMods = { damageBonus: 0.03 * scale, damageReduction: -0.01 }
      faceName = '道基·净脉'
      faceDesc = `护体更厚(减伤 +${(faceMods.damageReduction * 100).toFixed(1)}%)。`
      borrowName = '道基·借丹'
      borrowDesc = `斗法更利(伤害 +${(borrowMods.damageBonus * 100).toFixed(1)}%),护体却薄一分。`
      break
    case 'artifact':
      faceMods = { damageReduction: 0.02 * scale, tribulationResist: 0.01 }
      borrowMods = { damageBonus: 0.04 * scale, damageReduction: -0.01 }
      faceName = '道基·护器'
      faceDesc = `器人同心(减伤 +${(faceMods.damageReduction * 100).toFixed(1)}%,渡劫减免 +1%)。`
      borrowName = '道基·器奴'
      borrowDesc = `器锋更盛(伤害 +${(borrowMods.damageBonus * 100).toFixed(1)}%),护体却薄一分。`
      break
    case 'worldly':
      faceMods = { breakthroughRate: 0.02 * scale }
      borrowMods = { damageBonus: 0.03 * scale }
      faceName = '道基·归心'
      faceDesc = `心有归处(突破率 +${(faceMods.breakthroughRate * 100).toFixed(1)}%)。`
      borrowName = '道基·断缘'
      borrowDesc = `俗事断尽(伤害 +${(borrowMods.damageBonus * 100).toFixed(1)}%)。`
      break
    case 'kill':
      faceMods = { damageBonus: 0.03 * scale }
      borrowMods = { damageBonus: 0.05 * scale, damageReduction: -0.015 }
      faceName = '道基·杀断'
      faceDesc = `杀伐果决(伤害 +${(faceMods.damageBonus * 100).toFixed(1)}%)。`
      borrowName = '道基·借刀'
      borrowDesc = `杀气更盛(伤害 +${(borrowMods.damageBonus * 100).toFixed(1)}%),护体更薄。`
      break
    default: // still
      faceMods = { breakthroughRate: 0.015 * scale, damageReduction: 0.01 * scale }
      borrowMods = { tribulationResist: 0.03 * scale }
      faceName = '道基·澄明'
      faceDesc = `定中生慧(突破率 +${(faceMods.breakthroughRate * 100).toFixed(1)}%,减伤 +${(faceMods.damageReduction * 100).toFixed(1)}%)。`
      borrowName = '道基·借香'
      borrowDesc = `借香入定(渡劫减免 +${(borrowMods.tribulationResist * 100).toFixed(1)}%)。`
      break
  }

  // 同一母题第二次出现时,道基名字带上「再」,避免玩家误以为同名可叠
  const suffix = tier > 1 ? '·再' : ''
  const faceMark = markOf(theme, index, 'face', faceMods, faceName + suffix, faceDesc)
  const borrowMark = markOf(theme, index, 'borrow', borrowMods, borrowName + suffix, borrowDesc)

  const gate: RealmGateDef = {
    id: `gate_${layerNo}`,
    layer,
    layerNo,
    theme,
    name: `${theme.name}关`,
    question: `第 ${layerNo} 层。${theme.question}`,
    choices: [
      {
        id: 'face',
        name: theme.faceName,
        desc: theme.faceDesc,
        chance: 0.58,
        cost: { wudao: 6 + index * 2 },
        markId: faceMark.id
      },
      {
        id: 'borrow',
        name: theme.borrowName,
        desc: theme.borrowDesc,
        chance: 0.78,
        cost: { stone: 160 + layerNo * 24 },
        markId: borrowMark.id,
        side: theme.borrowSide
      },
      {
        id: 'yield',
        name: '退让',
        desc: theme.yieldDesc,
        chance: 1,
        cost: {}
      }
    ]
  }
  return { gate, marks: [faceMark, borrowMark] }
}

export const REALM_GATES: RealmGateDef[] = []
export const GATE_MARKS: Record<string, GateMarkDef> = {}

for (let i = 0; i < GATE_TOTAL; i++) {
  const { gate, marks } = buildGate(i)
  REALM_GATES.push(gate)
  for (const m of marks) GATE_MARKS[m.id] = m
}

/** 每十层末尾才有道关;其余层返回 null */
export function gateFor(layer: number): RealmGateDef | undefined {
  if (!Number.isFinite(layer)) return undefined
  const idx = (Math.floor(layer) - GATE_LAYER_START) / GATE_LAYER_STEP
  if (!Number.isInteger(idx) || idx < 0 || idx >= GATE_TOTAL) return undefined
  return REALM_GATES[idx]
}

/** 当前境界(0-based 层号)是否正好站在道关前 */
export function isGateLayer(layer: number): boolean {
  return !!gateFor(layer)
}

export function gateChoiceDef(gate: RealmGateDef, id: string): GateChoiceDef | undefined {
  return gate.choices.find((c) => c.id === id)
}

export function gateMarkDef(id: string): GateMarkDef | undefined {
  return typeof id === 'string' ? GATE_MARKS[id] : undefined
}

/** 道基词条汇总:未知 id 忽略;同名只算一次(上限之外由 store 裁剪) */
export function gateMods(ids: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {}
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) continue
    const def = gateMarkDef(id)
    if (!def) continue
    seen.add(id)
    for (const [k, v] of Object.entries(def.mods)) out[k] = (out[k] ?? 0) + v
  }
  return out
}

/** 坏档自愈:只认注册表 id、去重、最多 3 枚(保留最近刻的) */
export function sanitizeGateMarks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const ids = raw.filter((id): id is string => typeof id === 'string' && !!gateMarkDef(id))
  return [...new Set(ids)].slice(-GATE_MARK_MAX)
}

/** 已过关层:只认 12 个道关层,去重、按层号升序 */
export function sanitizeGateCleared(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const layers = raw
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && !!gateFor(n))
    .map((n) => Math.floor(n))
  return [...new Set(layers)].sort((a, b) => a - b)
}

 /** 展示用:道基当前词条写成一句人话 */
export function gateMarkEffectText(def: GateMarkDef): string {
  const parts: string[] = []
  const pct = (v: number) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`
  if (def.mods.breakthroughRate) parts.push(`突破率 ${pct(def.mods.breakthroughRate)}`)
  if (def.mods.damageBonus) parts.push(`伤害 ${pct(def.mods.damageBonus)}`)
  if (def.mods.damageReduction) parts.push(`减伤 ${pct(def.mods.damageReduction)}`)
  if (def.mods.tribulationResist) parts.push(`渡劫减免 ${pct(def.mods.tribulationResist)}`)
  return parts.join(' · ') || '规则型道基'
}
