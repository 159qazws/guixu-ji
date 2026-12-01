import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { BUILDINGS, buildingDef, fieldPerHour, fieldMaterialPerHour, libraryPerHour, offlineCapHours, springPerHour, synergyPerHour } from '@/data/buildings'
import { veinMods, veinPatternMods, veinResonanceMods, type VeinId } from '@/data/veins'
import {
  discipleDef, hireCost, postCapacity, postingMods,
  MASTERY_MAX, type Posting
} from '@/data/disciples'
import { produceResources, tickPostingsPure } from '@/core/settle/subsystems'
import { buildingCost } from '@/core/formulas'
import { MATERIALS } from '@/data/materials'
import { gn, type GNum } from '@/utils/gnum'
import {
  emptyPlot, herbDef, seedDef, HARVEST_YIELD, PLOT_MAX, SOIL_ID, SOIL_NAME, SOIL_PER_PLOT,
  SOIL_EXCHANGE_STONE, PLOT_BOOST_SEC, PLOT_BOOST_STONE_PER_TIER, plotRipe, type PlotState
} from '@/data/herbs'
import { weekKey } from '@/core/wuxingAlchemy'
import { dayNumberOf } from '@/core/daily'
import { usePlayer } from '@/stores/player'
import { dongfuActivityById, type DongfuActivityId } from '@/data/dongfuActivities'
import { PILL_EFFECT_ROUTE } from '@/data/tables/pillsSpec'
import { signModsOfItems } from '@/core/signService'
import { WEEKLY_PILL_LIMIT } from '@/data/tables/battleConst'
import { useInventory } from './inventory'
import { useResources } from './resources'

// 洞府:等级 + 小数累加器。产出函数在线 tick 与离线结算共用同一个 produce(),
// 这是「离线 = 按同一函数跑更长的 dt」的兑现点(原作 offlineParity 红线)。

export const useDongfu = defineStore('dongfu', () => {
  const levels = ref<Record<string, number>>({ mansion: 1, array: 0, alchemy: 0, field: 0, library: 0, lingquan: 0 })
  const frac = ref<Record<string, number>>({ herb: 0, ore: 0, wudao: 0, yuan: 0 })
  /** 灵脉:主脉方向 + 各脉已投点数(总容量 100/主 70/副 30) */
  const veinMain = ref<VeinId | null>(null)
  const veinPoints = ref<Record<string, number>>({})
  /** 驻守:谁在做事。名额随洞府等级,驻守越久越熟练 */
  const postings = ref<Posting[]>([])
  /** 已招揽的修士 */
  const hired = ref<string[]>([])
  /** 灵田地块(需灵土开拓;药草按绝对时间戳离线生长) */
  const plots = ref<PlotState[]>([])
  /** 灵圃加速记录:累计拨快过多少次(随世清空,与地块同一份账) */
  const boostCount = ref(0)
  /** 每周丹限记账:周 key + 本周已服次数(规格书 §9.3 全局数值刹车) */
  const pillWeekKey = ref('')
  const pillTaken = ref(0)
  /**
   * 已炼成、待服的五行丹药力(§9.3):pillId → 每次出炉的**纯度系数**队列。
   *
   * 为什么存到服用才结算:cookWuxing 只管炼丹,服用才受「每周 3 次」这道刹车管。
   * 若在出炉时就把药力直接入账,炼制就成了绕过刹车的旁路。
   */
  const pillBrews = ref<Record<string, number[]>>({})
  /**
   * 已服丹药的累积药力(§9.3「丹药效果 = 基础值 × 纯度系数,靠叠加渐强」):
   * 效果键 → 累积值。去处由 PILL_EFFECT_ROUTE 决定(面板/绝对值/战斗快照/签名)。
   * 外物随皮囊散去 —— 转世时清空(见 resetForRebirth)。
   */
  const pillPowers = ref<Record<string, number>>({})

  // ---------- 洞府日课(§9.1 饮灵泉/吟诗作赋/抚琴/入梦) ----------
  /**
   * 日课次数账:所属北京日号 + 各日课今日已用次数。
   * 日界口径与签到/天机/野外 BOSS 同一把尺(core/daily.dayNumberOf),
   * 不另造第二套「每日」。效果本身由 core/dongfuService 落账,本店只记账。
   */
  const actDay = ref(0)
  const actUsed = ref<Record<string, number>>({})
  /** 入梦是否已用掉「首次免费」(跨世重置:它随洞府一起归零) */
  const dreamFreeUsed = ref(false)

  function lv(id: string): number {
    return levels.value[id] ?? 0
  }

  const buildingMods = computed(() => {
    const out: Record<string, number> = {}
    for (const b of BUILDINGS) {
      if (b.mods && lv(b.id) > 0) {
        for (const [k, v] of Object.entries(b.mods(lv(b.id)))) out[k] = (out[k] ?? 0) + v
      }
    }
    return out
  })

  /** 洞府对面板的总贡献 = 建筑加成 + 灵脉点数折算 + 脉纹/共振奖励(单一出口,脉纹与共振都是派生值不落盘) */
  const panelMods = computed(() => {
    const out: Record<string, number> = { ...buildingMods.value }
    for (const [k, v] of Object.entries(veinMods(veinPoints.value))) out[k] = (out[k] ?? 0) + (v as number)
    for (const [k, v] of Object.entries(veinPatternMods(veinPoints.value))) out[k] = (out[k] ?? 0) + (v as number)
    for (const [k, v] of Object.entries(veinResonanceMods(veinPoints.value))) out[k] = (out[k] ?? 0) + (v as number)
    return out
  })

  const offlineCap = computed(() => offlineCapHours(lv('mansion')))
  const alchemyLevel = computed(() => lv('alchemy'))
  /** 建筑联动副产:炉与田、阵与阁互相成全(纯派生,不落盘;UI 单列明细) */
  const synergyRates = computed(() => synergyPerHour(levels.value))
  /** 每时产出(道韵含「阵阁相生」那一份,与藏经阁同走一条出口) */
  const rates = computed(() => ({
    herb: fieldPerHour(lv('field')).herb,
    ore: fieldPerHour(lv('field')).ore,
    wudao: libraryPerHour(lv('library')) + synergyRates.value.dao,
    // 仙元力(§9.1 灵泉台):仙界才立得起来,凡人看它是 0
    yuan: springPerHour(lv('lingquan'))
  }))

  /** 灵田每时可产的具体灵材(随等级抬品阶;0 级为空) */
  const materialRates = computed(() => fieldMaterialPerHour(lv('field')))

  /**
   * dt 秒产出,写进外部账本(灵石/灵草/矿石/道韵由 resources 落账)。
   *
   * **这是唯一的产出出口** —— 在线 tick(engine)与离线结算(offline)都调它,
   * 两处不允各自写倍率(offlineParity 红线)。
   * 灵材也走这里,否则「离线不长草」这种不一致会立刻出现。
   */
  function produce(dtSec: number): { herb: number; ore: number; wudao: number; yuan: number; materials: Record<string, number> } {
    // 产出公式收敛到 core/settle/subsystems.produceResources —— 在线 tick 与离线结算复用同一份实现。
    const r = produceResources(levels.value, frac.value, postings.value, dtSec)
    frac.value = r.frac
    return { herb: r.herb, ore: r.ore, wudao: r.wudao, yuan: r.yuan, materials: r.materials }
  }

  /**
   * 升级成本(带阶缩放,见 core/formulas.buildingCost)。
   *
   * 传入玩家当前阶:此前成本完全不含阶,t12 挂机下灵田 10 分钟就满级(实测),
   * 建筑这条成长维度形同虚设。现在同一座灵田在 t1 便宜、t12 昂贵。
   *
   * 阶的取法:`major + 1`,与 formulas.tierToMajor(tier) = max(0, tier-1) 严格互逆。
   * 用 major 而不另造映射,是为了让建筑成本与 powerScale / enemyGearFactor 同一套阶口径 ——
   * 建筑升级花的是历练赚来的灵石,计价尺度必须同源,否则会出现「t12 建筑比 t12 挂机还便宜」。
   */
  function upgradeCost(id: string): { stone: GNum } | null {
    const def = buildingDef(id)
    if (!def) return null
    const next = lv(id) + 1
    if (next > def.maxLevel) return null
    return buildingCost(def.costBase, next, usePlayer().major + 1)
  }

  function unlockedFor(id: string, major: number): boolean {
    const def = buildingDef(id)
    return !!def && major >= def.unlockMajor
  }

  const postCap = computed(() => postCapacity(lv('mansion')))

  /** 招揽:先算价,落账由调用方负责(与其它服务同一分工) */
  function hire(id: string): { ok: boolean; reason: string; cost: number } {
    const def = discipleDef(id)
    if (!def) return { ok: false, reason: '无此人', cost: 0 }
    if (hired.value.includes(id)) return { ok: false, reason: '已在门下', cost: 0 }
    return { ok: true, reason: '', cost: hireCost(def.hireTier, hired.value.length) }
  }

  function confirmHire(id: string) {
    if (!hired.value.includes(id)) hired.value = [...hired.value, id]
  }

  /** 派驻:名额满了要先撤;同一人只能在一处 */
  function post(discipleId: string, buildingId: string, now = Date.now()): { ok: boolean; reason: string } {
    if (!hired.value.includes(discipleId)) return { ok: false, reason: '尚未招揽' }
    if (postings.value.some((x) => x.discipleId === discipleId)) return { ok: false, reason: '此人已在他处' }
    if (postings.value.length >= postCap.value) return { ok: false, reason: '驻守位已满 —— 升洞府可增名额' }
    postings.value = [...postings.value, { discipleId, buildingId: buildingId as never, since: now, mastery: 0 }]
    return { ok: true, reason: '' }
  }

  function withdraw(discipleId: string) {
    postings.value = postings.value.filter((x) => x.discipleId !== discipleId)
  }

  /** 熟练:驻守越久越熟;换岗即从头累积(这是「留人」的代价) */
  function tickPostings(dtSec: number) {
    postings.value = tickPostingsPure(postings.value, dtSec)
  }

  const staffMods = computed(() => postingMods(postings.value) as Record<string, number>)

  // ---------- 灵田(规格书 §9.2):灵土开拓、种子分级购买、按时间戳离线生长 ----------

  /** 开拓一块灵田:需灵土(奇遇·鼠年大吉兑换所得)。 */
  function openPlot(): { ok: boolean; reason: string } {
    if (plots.value.length >= PLOT_MAX) return { ok: false, reason: `灵田至多 ${PLOT_MAX} 块` }
    if (!useInventory().spendMaterial(SOIL_ID, SOIL_PER_PLOT)) {
      return { ok: false, reason: `灵土不足(需 ${SOIL_PER_PLOT} 份,奇遇·鼠年大吉可兑)` }
    }
    plots.value = [...plots.value, emptyPlot()]
    return { ok: true, reason: '' }
  }

  /** 奇遇兑换灵土:来源只有一个口子,标注在逻辑旁,不散落别处。 */
  function exchangeSoil(n = 1): { ok: boolean; reason: string } {
    const res = useResources()
    if (!res.spendStone(gn(SOIL_EXCHANGE_STONE * n))) return { ok: false, reason: '灵石不足' }
    useInventory().addMaterial(SOIL_ID, n)
    return { ok: true, reason: '' }
  }

  /** 买种子:按品阶定价(灵石)。 */
  function buySeed(seedId: string): { ok: boolean; reason: string } {
    const def = seedDef(seedId)
    if (!def) return { ok: false, reason: '无此种子' }
    const res = useResources()
    if (!res.spendStone(gn(def.cost))) return { ok: false, reason: '灵石不足' }
    useInventory().addMaterial(def.id, 1)
    return { ok: true, reason: '' }
  }

  /** 播种:扣一枚种子,按 growSeconds 记成熟时刻(绝对时间戳 —— 离线即生长,不另造时间源)。 */
  function plantSeed(index: number, seedId: string, now = Date.now()): { ok: boolean; reason: string } {
    const plot = plots.value[index]
    if (!plot) return { ok: false, reason: '无此地' }
    if (plot.seedId) return { ok: false, reason: '此地已种' }
    const def = seedDef(seedId)
    if (!def) return { ok: false, reason: '无此种子' }
    const herb = herbDef(def.herbId)
    if (!herb) return { ok: false, reason: '无此药草' }
    if (!useInventory().spendMaterial(def.id, 1)) return { ok: false, reason: '种子不足' }
    plots.value = plots.value.map((p, i) => (i === index
      ? { soil: SOIL_NAME, seedId: def.id, herbId: def.herbId, plantedAt: now, readyAt: now + herb.growSeconds * 1000 }
      : p))
    return { ok: true, reason: '' }
  }

  /** 收获:成熟即入行囊材料账。 */
  function harvestPlot(index: number, now = Date.now()): { ok: boolean; reason: string } {
    const plot = plots.value[index]
    if (!plot || !plot.herbId) return { ok: false, reason: '此地无物' }
    if (now < plot.readyAt) return { ok: false, reason: '尚未成熟' }
    useInventory().addMaterial(plot.herbId, HARVEST_YIELD)
    plots.value = plots.value.map((p, i) => (i === index ? emptyPlot() : p))
    return { ok: true, reason: '' }
  }

  // ---------- 灵圃(§9.2):成熟判定 / 加速 / 一键收种 —— 全部回接上面三个内核,不另起一套种植 ----------

  /** 已成熟可收的地块下标(唯一判定入口:harvestPlot 与界面同走 plotRipe) */
  function readyPlots(now = Date.now()): number[] {
    const out: number[] = []
    plots.value.forEach((p, i) => { if (plotRipe(p, now)) out.push(i) })
    return out
  }

  /** 加速一块灵田:耗灵石(按药草品阶计价),把成熟时刻往前拨一段 —— 按时间戳拨,不另造时钟。 */
  function boostPlot(index: number, now = Date.now()): { ok: boolean; reason: string; cost: number } {
    const plot = plots.value[index]
    if (!plot || !plot.herbId) return { ok: false, reason: '此地无物', cost: 0 }
    if (plotRipe(plot, now)) return { ok: false, reason: '已然成熟', cost: 0 }
    const cost = PLOT_BOOST_STONE_PER_TIER * (herbDef(plot.herbId)?.tier ?? 1)
    if (!useResources().spendStone(gn(cost))) return { ok: false, reason: '灵石不足', cost }
    // 拨到「此刻」即止,免得一份灵叶把已经成熟的地又拨回未熟
    const readyAt = Math.max(now, plot.readyAt - PLOT_BOOST_SEC * 1000)
    plots.value = plots.value.map((p, i) => (i === index ? { ...p, readyAt } : p))
    boostCount.value += 1
    return { ok: true, reason: '', cost }
  }

  /** 一键收获:全收成熟地块(逐块走 harvestPlot,不另写一份结算) */
  function harvestAll(now = Date.now()): { ok: boolean; reason: string; count: number } {
    const idx = readyPlots(now)
    if (!idx.length) return { ok: false, reason: '尚无成熟灵田', count: 0 }
    for (const i of idx) harvestPlot(i, now)
    return { ok: true, reason: '', count: idx.length }
  }

  /** 一键补种:以所选种子补满空地块,直到种子不足或无空地(逐块走 plantSeed)。 */
  function plantAll(seedId: string, now = Date.now()): { ok: boolean; reason: string; count: number } {
    const empty: number[] = []
    plots.value.forEach((p, i) => { if (!p.seedId) empty.push(i) })
    if (!empty.length) return { ok: false, reason: '无空地可种', count: 0 }
    let count = 0
    for (const i of empty) {
      if (!plantSeed(i, seedId, now).ok) break
      count += 1
    }
    return count ? { ok: true, reason: '', count } : { ok: false, reason: '种子不足', count: 0 }
  }

  // ---------- 每周丹限(规格书 §9.3):按 ISO 周 key 记账,跨周重置 ----------

  /** 对账本周:周 key 变了则清零(跨周重置)。 */
  function syncPillWeek(now = Date.now()) {
    const k = weekKey(now)
    if (k !== pillWeekKey.value) {
      pillWeekKey.value = k
      pillTaken.value = 0
    }
  }

  function canTakePill(now = Date.now()): boolean {
    syncPillWeek(now)
    return pillTaken.value < WEEKLY_PILL_LIMIT
  }

  /** 记一次服用:达上限返回 false(调用方负责不扣药)。 */
  function recordPillTaken(now = Date.now()): boolean {
    syncPillWeek(now)
    if (pillTaken.value >= WEEKLY_PILL_LIMIT) return false
    pillTaken.value += 1
    return true
  }

  // ---------- 洞府日课(§9.1):每日一次,跨日重开 ----------
  //
  // 与「每周丹限」同一范式(周 key 换日号),不新造第二套每日机制。

  /** 对账日课所属日:日号变了则清空今日次数(跨日重开) */
  function syncActDay(now = Date.now()) {
    const d = dayNumberOf(now)
    if (actDay.value !== d) {
      actDay.value = d
      actUsed.value = {}
    }
  }

  /** 今日某日课已用次数 */
  function actUsedToday(id: DongfuActivityId): number {
    return actUsed.value[id] ?? 0
  }

  /** 今日某日课剩余次数(自带跨日对账:日号一变即重开,与 canTakePill 同一写法) */
  function actRemaining(id: DongfuActivityId, now = Date.now()): number {
    const def = dongfuActivityById(id)
    if (!def) return 0
    syncActDay(now)
    return Math.max(0, def.dailyLimit - actUsedToday(id))
  }

  /** 记一次日课:达上限返回 false(调用方负责不落效果) */
  function recordActivity(id: DongfuActivityId, now = Date.now()): boolean {
    const def = dongfuActivityById(id)
    if (!def) return false
    syncActDay(now)
    if (actUsedToday(id) >= def.dailyLimit) return false
    actUsed.value = { ...actUsed.value, [id]: actUsedToday(id) + 1 }
    return true
  }

  // ---------- 丹药药力(§9.3/§9.4):出炉存纯度,服用才折算并入账 ----------

  /** 记一次炼丹出炉:存下这一枚的纯度系数,待服。 */
  function recordBrew(pillId: string, purity: number) {
    if (!Number.isFinite(purity) || purity <= 0) return
    const q = pillBrews.value[pillId] ?? []
    pillBrews.value = { ...pillBrews.value, [pillId]: [...q, purity].slice(-99) }
  }

  /**
   * 取出一枚待服丹药的纯度系数。
   * 队列为空时以 1 兜底 —— 老档里「有丹无簿」(本字段接入前的丹)不该一点药力都没有。
   */
  function consumeBrew(pillId: string): number {
    const q = pillBrews.value[pillId]
    if (!q || !q.length) return 1
    const [p, ...rest] = q
    const next = { ...pillBrews.value }
    if (rest.length) next[pillId] = rest
    else delete next[pillId]
    pillBrews.value = next
    return p
  }

  /** 服下药力:按效果键累加(键的去处见 pillsSpec.PILL_EFFECT_ROUTE)。 */
  function addPillPowers(effect: Record<string, number>) {
    const next = { ...pillPowers.value }
    for (const [k, v] of Object.entries(effect)) {
      if (!Number.isFinite(v) || v === 0) continue
      next[k] = (next[k] ?? 0) + v
    }
    pillPowers.value = next
  }

  /** 丹道·面板属性(stat 去向):并入 player.finalStats 的「丹道」一路。 */
  const pillPanelMods = computed(() => {
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(pillPowers.value)) {
      const route = PILL_EFFECT_ROUTE[k]
      if (route?.sink === 'stat') out[route.key] = (out[route.key] ?? 0) + v
    }
    // 四象丹:按比例放大全身签名属性。签名属性本就在 equipMods 里(1 份),
    // 这里补的是「放大出来的那一份」—— 不重复计原有的一份。
    const pct = pillPowers.value.signAttrPct ?? 0
    if (pct) {
      for (const [k, v] of Object.entries(signModsOfItems(useInventory().equippedItems))) {
        if (v) out[k] = (out[k] ?? 0) + v * pct
      }
    }
    return out
  })

  /** 丹道·面板绝对值(flat 去向):与装备 flat 同一落点,在 player.finalStats 里相加。 */
  const pillFlats = computed(() => {
    let attack = 0, defense = 0, speed = 0, maxHp = 0
    for (const [k, v] of Object.entries(pillPowers.value)) {
      const route = PILL_EFFECT_ROUTE[k]
      if (route?.sink !== 'flat') continue
      if (route.field === 'attack') attack += v
      else if (route.field === 'defense') defense += v
      else if (route.field === 'speed') speed += v
      else { attack += v; defense += v; maxHp += v } // all:全能力 +1 点(攻/防/血)
    }
    return { attack, defense, maxHp, speed }
  })

  /** 丹道·战斗快照真值(combat 去向):由 buildPlayerSnap 取走。 */
  const pillCombat = computed(() => {
    const out = { finalDamage: 0, skillCostPct: 0, levelDiff: 0 }
    for (const [k, v] of Object.entries(pillPowers.value)) {
      const route = PILL_EFFECT_ROUTE[k]
      if (route?.sink === 'combat') out[route.field] += v
    }
    return out
  })

  function resetForRebirth() {
    levels.value = { mansion: 1, array: 0, alchemy: 0, field: 0, library: 0, lingquan: 0 }
    // 只留三种基础累加器,灵材的 mat:* 零头随转世清掉(田都归零了,零头无意义)
    frac.value = { herb: 0, ore: 0, wudao: 0, yuan: 0 }
    veinMain.value = null
    veinPoints.value = {}
    postings.value = []
    plots.value = []
    boostCount.value = 0
    pillWeekKey.value = ''
    pillTaken.value = 0
    // 丹药与药力同属外物:待服的存丹与已入账的丹道药力随皮囊散去
    pillBrews.value = {}
    pillPowers.value = {}
    // 日课随洞府一起归零:入梦的首次免费是「这一世」的礼遇,不是永久的
    actDay.value = 0
    actUsed.value = {}
    dreamFreeUsed.value = false
  }

  function sanitize() {
    for (const b of BUILDINGS) {
      const v = levels.value[b.id]
      if (!Number.isFinite(v) || v < 0) levels.value[b.id] = b.id === 'mansion' ? 1 : 0
      if (levels.value[b.id] > b.maxLevel) levels.value[b.id] = b.maxLevel
    }
    for (const k of Object.keys(frac.value)) {
      if (!Number.isFinite(frac.value[k]) || frac.value[k] < 0) frac.value[k] = 0
    }
    // 灵材累加器:只留真实存在的材料 id,并夹到 [0,1)(那是「不足一件的零头」)
    for (const k of Object.keys(frac.value)) {
      if (!k.startsWith('mat:')) continue
      const id = k.slice(4)
      if (!MATERIALS.some((m) => m.id === id)) { delete frac.value[k]; continue }
      const v = frac.value[k]
      frac.value[k] = Number.isFinite(v) && v >= 0 ? v % 1 : 0
    }
    const points: Record<string, number> = {}
    for (const [k, v] of Object.entries(veinPoints.value)) {
      if (Number.isFinite(v) && v > 0) points[k] = Math.floor(v)
    }
    veinPoints.value = points
    if (veinMain.value && typeof veinMain.value !== 'string') veinMain.value = null
    // 门人与驻守:字段被改坏时自愈(否则页面读 .includes/.filter 会直接炸)
    if (!Array.isArray(hired.value)) hired.value = []
    hired.value = hired.value.filter((x) => typeof x === 'string' && !!discipleDef(x))
    if (!Array.isArray(postings.value)) postings.value = []
    postings.value = postings.value
      .filter((x) => x && typeof x.discipleId === 'string' && typeof x.buildingId === 'string')
      .filter((x) => hired.value.includes(x.discipleId))
      .map((x) => ({
        discipleId: x.discipleId,
        buildingId: x.buildingId,
        since: Number.isFinite(x.since) ? x.since : Date.now(),
        mastery: Number.isFinite(x.mastery) ? Math.max(0, Math.min(MASTERY_MAX, x.mastery)) : 0
      }))
    // 驻守位超编(升府前派了太多)只保留前 N 位
    if (postings.value.length > postCap.value) postings.value = postings.value.slice(0, postCap.value)
    // 灵田:坏档自愈 —— 只留合法地块(id 认得、时间戳有效);成熟时间早于播种的按播种补齐
    if (!Array.isArray(plots.value)) plots.value = []
    plots.value = plots.value.slice(0, PLOT_MAX).map((p) => {
      if (!p || typeof p !== 'object') return emptyPlot()
      const seed = typeof p.seedId === 'string' ? seedDef(p.seedId) : undefined
      const herb = seed ? herbDef(seed.herbId) : undefined
      if (!seed || !herb) return emptyPlot()
      const plantedAt = Number.isFinite(p.plantedAt) ? p.plantedAt : 0
      const readyAt = Number.isFinite(p.readyAt) && p.readyAt >= plantedAt
        ? p.readyAt
        : plantedAt + herb.growSeconds * 1000
      return { soil: SOIL_NAME, seedId: seed.id, herbId: seed.herbId, plantedAt, readyAt }
    })
    // 灵圃加速记录:坏值/旧档缺字段归零(零迁移 —— 本字段接入前的旧档从未加速过)
    if (!Number.isFinite(boostCount.value) || boostCount.value < 0) boostCount.value = 0
    boostCount.value = Math.floor(boostCount.value)
    // 每周丹限:周 key 非字符串或次数越界自愈
    if (typeof pillWeekKey.value !== 'string') pillWeekKey.value = ''
    if (!Number.isFinite(pillTaken.value) || pillTaken.value < 0) pillTaken.value = 0
    pillTaken.value = Math.min(WEEKLY_PILL_LIMIT, Math.floor(pillTaken.value))
    // 待服药力队列:只留有限正数(纯度系数),队列过长截断,空队列删键
    if (typeof pillBrews.value !== 'object' || pillBrews.value === null) pillBrews.value = {}
    const brews: Record<string, number[]> = {}
    for (const [id, q] of Object.entries(pillBrews.value)) {
      if (!Array.isArray(q)) continue
      const clean = q.filter((x) => Number.isFinite(x) && x > 0).slice(0, 999)
      if (clean.length) brews[id] = clean
    }
    pillBrews.value = brews
    // 已服药力:只留有限数(负值合法 —— 如通玄丹的技能消耗 −2%),零值不占位
    if (typeof pillPowers.value !== 'object' || pillPowers.value === null) pillPowers.value = {}
    const powers: Record<string, number> = {}
    for (const [k, v] of Object.entries(pillPowers.value)) {
      if (Number.isFinite(v) && v !== 0) powers[k] = v
    }
    pillPowers.value = powers
    // 洞府日课:日号/次数坏档自愈 —— 跨日重开由 syncActDay 管,此处只管字段本身
    if (!Number.isFinite(actDay.value) || actDay.value < 0) actDay.value = 0
    if (typeof actUsed.value !== 'object' || actUsed.value === null) actUsed.value = {}
    const acts: Record<string, number> = {}
    for (const [id, n] of Object.entries(actUsed.value)) {
      const def = dongfuActivityById(id)
      const v = Math.floor(Number(n))
      if (def && Number.isFinite(v) && v > 0) acts[id] = Math.min(def.dailyLimit, v)
    }
    actUsed.value = acts
    dreamFreeUsed.value = !!dreamFreeUsed.value
  }

  return { levels, frac, lv, buildingMods, panelMods, veinMain, veinPoints, offlineCap, alchemyLevel, rates, materialRates, synergyRates, produce,
    upgradeCost, unlockedFor, resetForRebirth, sanitize,
    postings, hired, postCap, hire, confirmHire, post, withdraw, tickPostings, staffMods,
    plots, openPlot, exchangeSoil, buySeed, plantSeed, harvestPlot,
    readyPlots, boostPlot, harvestAll, plantAll, boostCount,
    pillWeekKey, pillTaken, syncPillWeek, canTakePill, recordPillTaken,
    pillBrews, pillPowers, recordBrew, consumeBrew, addPillPowers,
    pillPanelMods, pillFlats, pillCombat,
    actDay, actUsed, dreamFreeUsed, syncActDay, actUsedToday, actRemaining, recordActivity }
}, { persist: persistConfig('dongfu') })
