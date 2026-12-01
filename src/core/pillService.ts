import { pillDef } from '@/data/pills'
import { gongfaDef } from '@/data/gongfa'
import { gnValue } from '@/utils/gnum'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useCultivation } from '@/stores/cultivation'
import { useDongfu } from '@/stores/dongfu'
import { useGame } from '@/stores/game'
import { useLore } from '@/stores/lore'
import { MATERIALS } from '@/data/materials'
import { useUi } from '@/stores/ui'
import { stoneByTier, expFromSecs, gongfaUpCost } from './formulas'
import { pillSpecById, PILL_EFFECT_ROUTE } from '@/data/tables/pillsSpec'
import { buildStacks, canCook, cook, picksToCost, UNSTABLE_FAIL_RATE, type CookOutcome } from './wuxingAlchemy'
import { alchemyFailRate, alchemyPurityMult, gainBrew } from './craft'
import { WEEKLY_PILL_LIMIT } from '@/data/tables/battleConst'
import { consumeTributeFuel, tributeFuelGate } from './tributeFuel'

// 丹药与功法服用:全部走 expFromSecs 同一把尺(计价逻辑在 data/pills 的 expSecs)。

/**
 * 配方制炼丹的门槛。
 * tributeId 给了且合法时,该味炼丹土贡替代 1 株通用灵草;具名灵材与灵石一分不减。
 */
export function craftability(pillId: string, tributeId?: string): { ok: boolean; reason: string } {
  const def = pillDef(pillId)
  const player = usePlayer()
  const dong = useDongfu()
  const res = useResources()
  if (!def) return { ok: false, reason: '丹方不明' }
  if (player.major < def.minMajor) return { ok: false, reason: '境界不足' }
  if (dong.alchemyLevel < def.quality) return { ok: false, reason: '丹炉等次不足' }
  let herbNeed = def.recipe?.herb ?? 0
  if (tributeId) {
    if (!def.recipe || def.recipe.herb <= 0) return { ok: false, reason: '此丹无需灵草可代' }
    const gate = tributeFuelGate(tributeId, '炼丹')
    if (!gate.ok) return gate
    herbNeed = Math.max(0, herbNeed - 1)
  }
  if (def.recipe && (res.herb < herbNeed || gnValue(res.spiritStone) < stoneByTier(def.recipe.stoneTier, 1).m * 10 ** stoneByTier(def.recipe.stoneTier, 1).e)) {
    return { ok: false, reason: '灵草/灵石不足' }
  }
  // 具体灵材的门槛(新材料闭环):差哪味就说哪味,不笼统说「材料不足」
  if (def.recipe?.materials) {
    const inv = useInventory()
    for (const [id, n] of Object.entries(def.recipe.materials)) {
      if (inv.materialCount(id) < n) {
        const m = MATERIALS.find((x) => x.id === id)
        return { ok: false, reason: `缺「${m?.name ?? id}」×${n}` }
      }
    }
  }
  return { ok: true, reason: '' }
}

export function craftPill(pillId: string, tributeId?: string): boolean {
  const gate = craftability(pillId, tributeId)
  if (!gate.ok) {
    useUi().toast(gate.reason, 'bad')
    return false
  }
  const def = pillDef(pillId)!
  const res = useResources()
  const inv = useInventory()
  let fuelName = ''
  if (def.recipe) {
    if (tributeId) {
      // 先扣土贡:它一旦扣动,这一炉就必用;后续灵草按少一株扣
      if (!consumeTributeFuel(tributeId, '炼丹')) {
        useUi().toast('土贡入炉失败', 'bad')
        return false
      }
      fuelName = MATERIALS.find((m) => m.id === tributeId)?.name ?? tributeId
      res.spendHerb(Math.max(0, def.recipe.herb - 1))
    } else {
      res.spendHerb(def.recipe.herb)
    }
    res.spendStone(stoneByTier(def.recipe.stoneTier, 1))
    // 具体灵材:整批扣,不足则一分不动(craftability 已先判过,这里是执行)
    if (def.recipe.materials) {
      inv.spendMaterials(def.recipe.materials)
      // 通途:真把这味灵材用进炉里,才算「认得它会怎么用」(三层认知顶层唯一途径)
      const lore = useLore()
      for (const id of Object.keys(def.recipe.materials)) lore.noteUsed(id, true)
    }
  }
  inv.addPill(pillId, 1)
  // 炼丹记账:师承(丹修)要靠它评价你「是否在炉前待着」。原先无人记这个数,
  // 于是丹修的师尊永远只会说「尚未见你出手」。
  useGame().track('pillsCrafted')
  useUi().toast(fuelName
    ? `以土贡「${fuelName}」代一株灵草,炼成「${def.name}」`
    : `炼成一枚「${def.name}」`, 'good')
  return true
}

export function usePill(pillId: string): boolean {
  const def = pillDef(pillId)
  if (!def) return false
  const inv = useInventory()
  if (!inv.takePill(pillId, 1)) return false
  const player = usePlayer()
  const res = useResources()
  const cult = useCultivation()
  const ui = useUi()

  // 服丹记账:师承(剑修)以「服丹」为相左行为。原先也没人记,剑修的师尊看不到你服丹。
  useGame().track('pillsUsed')

  if (def.kind === 'buff' && def.buffId) {
    cult.addBuff(def.buffId, Date.now())
    ui.toast(`服下「${def.name}」,药力行化`, 'good')
    return true
  }
  const ins = def.instant ?? {}
  if (ins.expSecs) {
    // 与事件/战斗同一出口:等效闭关秒数,受当前层 cap 约束
    const g = expFromSecs(player.expReq, ins.expSecs, player.cultPerSec, 0.5)
    player.gainExp(g)
  }
  if (ins.qiPct) res.setQi(Math.min(player.qiCapValue, res.qi + player.qiCapValue * ins.qiPct))
  ui.toast(`服下「${def.name}」,气血平顺`, 'good')
  return true
}

// 学习功法:以道韵为价;满级可悟道择支
export function learnGongfa(gongfaId: string): boolean {
  const def = gongfaDef(gongfaId)
  const player = usePlayer()
  const res = useResources()
  const cult = useCultivation()
  const ui = useUi()
  if (!def) return false
  if (cult.levelOf(gongfaId) > 0) {
    if (cult.isMaxed(gongfaId)) { ui.toast('已至圆满,只待悟道', 'info'); return false }
    const cost = gongfaUpCost(def.quality, cult.levelOf(gongfaId))
    if (res.wudao < cost) { ui.toast('道韵不足', 'bad'); return false }
    res.wudao -= cost
    cult.learned[gongfaId] += 1
    ui.toast(`「${def.name}」练至 ${cult.learned[gongfaId]} 层`, 'good')
    return true
  }
  if (player.major < def.minMajor) { ui.toast('境界不足', 'bad'); return false }
  const cost = gongfaUpCost(def.quality, 0)
  if (res.wudao < cost) { ui.toast('道韵不足,且去藏经阁抄经', 'bad'); return false }
  res.wudao -= cost
  cult.learn(gongfaId)
  ui.toast(`习得「${def.name}」`, 'good')
  return true
}

// ---------- 五行炼丹(规格书 §9.3):与既有「配方制」路径并存,互不干扰 ----------

/** 一味丹方的炼制失败率:不稳定丹按「凝丹」技艺削(有下限),其余恒 0。 */
export function wuxingFailRate(recipeId: string): number {
  const spec = pillSpecById(recipeId)
  return spec && spec.stability === 'unstable' ? alchemyFailRate(UNSTABLE_FAIL_RATE) : 0
}

/** 能否开炼:按五行灵气需求判定(同一丹可由不同药草炼出 —— 设计灵魂)。 */
export function wuxingReadiness(recipeId: string): { ok: boolean; reason: string } {
  const spec = pillSpecById(recipeId)
  if (!spec) return { ok: false, reason: '丹方不明' }
  if (useDongfu().alchemyLevel <= 0) return { ok: false, reason: '尚无丹炉' }
  if (!canCook(buildStacks(useInventory().materials), spec)) return { ok: false, reason: '药草不足以配伍' }
  return { ok: true, reason: '' }
}

/**
 * 五行炼丹出炉:丹药效果 = 基础值 × 纯度系数(§9.3)。
 * 失败(不稳定丹)亦耗药 —— 炉火之险,正是「不稳定」三字的分量。
 */
export function cookWuxing(recipeId: string, rng: () => number = Math.random): CookOutcome | null {
  const spec = pillSpecById(recipeId)
  if (!spec) return null
  const ui = useUi()
  const gate = wuxingReadiness(recipeId)
  if (!gate.ok) { ui.toast(gate.reason, 'bad'); return null }
  const inv = useInventory()
  const out = cook(spec, buildStacks(inv.materials), rng, undefined, {
    // 「配伍」抬纯度、「凝丹」削炸炉率 —— 火候与配伍都记在这一次出炉上
    purityMult: alchemyPurityMult(),
    failRate: alchemyFailRate(UNSTABLE_FAIL_RATE)
  })
  const cost = picksToCost(out.assignment)
  inv.spendMaterials(cost)
  // 通途:五行炼丹与配方制同一口径 —— 真投进炉里的那几味才推进第三层认知
  // (失败也记,「失败反而记更牢」由 noteMaterialUsed 定)。
  const lore = useLore()
  for (const id of Object.keys(cost)) lore.noteUsed(id, !out.failed)
  useGame().track('pillsCrafted')
  // 炼一炉即长技艺:成丹长配伍,每炉(含炸炉)长凝丹
  gainBrew(!out.failed)
  if (out.failed) { ui.toast('炉火不稳,丹药炸裂,药力尽散', 'bad'); return out }
  inv.addPill(recipeId, 1)
  // 存下这一枚的纯度,待服用时折算药力 —— 服用才受每周 3 次刹车管,炼制不绕刹车
  useDongfu().recordBrew(recipeId, out.purity)
  ui.toast(`炼成「${spec.name}」· 纯度 ${(out.purity * 100).toFixed(0)}%`, 'good')
  return out
}

/**
 * 服用五行丹:先过每周上限(§9.3 全局数值刹车),再扣药,最后把药力入账。
 * 达上限不扣药 —— 留着下周服,不是白扔。
 *
 * 药力 = 基础值 × 该枚丹药的纯度系数(§9.3),按 pillsSpec.PILL_EFFECT_ROUTE 分流到
 * 面板/绝对值/战斗快照/签名。尚未接线的效果键(本作无对应系统)照实回报在 pending 里,
 * 由界面标出「效用待接」—— 不装作已生效。
 */
export function takeWuxingPill(recipeId: string, now = Date.now()): { ok: boolean; reason: string; applied?: Record<string, number>; pending?: string[] } {
  const spec = pillSpecById(recipeId)
  if (!spec) return { ok: false, reason: '丹方不明' }
  const inv = useInventory()
  const dong = useDongfu()
  const ui = useUi()
  if ((inv.pills[recipeId] ?? 0) <= 0) return { ok: false, reason: '尚无此丹' }
  dong.syncPillWeek(now)
  if (!dong.canTakePill(now)) {
    return { ok: false, reason: `本周丹药已服满(${WEEKLY_PILL_LIMIT}/${WEEKLY_PILL_LIMIT}),待下周冲和` }
  }
  inv.takePill(recipeId, 1)
  dong.recordPillTaken(now)
  const purity = dong.consumeBrew(recipeId)
  const applied: Record<string, number> = {}
  const pending: string[] = []
  for (const [k, v] of Object.entries(spec.baseEffect)) {
    const route = PILL_EFFECT_ROUTE[k]
    // scale:表值(如伤魂丹「致伤 +10」点值)换算到面板比例轴(1 点 = 0.1%)。
    if (route) applied[k] = v * purity * (route.sink === 'stat' ? (route.scale ?? 1) : 1)
    else pending.push(k)
  }
  dong.addPillPowers(applied)
  ui.toast(`服下「${spec.name}」,药力入脉`, 'good')
  return { ok: true, reason: '', applied, pending }
}
