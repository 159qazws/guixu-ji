<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useNowTick } from '@/composables/useNowTick'
import { useDongfu } from '@/stores/dongfu'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { BUILDINGS, fieldRankAt, rankMaterial } from '@/data/buildings'
import { materialDef } from '@/data/materials'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { stoneByTier } from '@/core/formulas'
import {
  VEINS, VEIN_PATTERNS, VEIN_RESONANCES, VEIN_RESONANCE_AT,
  VEIN_TOTAL_CAPACITY, VEIN_MAIN_CAPACITY, VEIN_SIDE_CAP, veinCap
} from '@/data/veins'
import { investVein, switchMainVein, veinPointCost, veinRoomOf } from '@/core/veinService'
import { DISCIPLES, TRAITS, discipleDef, traitDef } from '@/data/disciples'
import { recruitDisciple, assignPost, releasePost, idleDisciples, postingRows, emptyPostHint } from '@/core/discipleService'
import { PILLS, pillEffectText } from '@/data/pills'
import { PILLS_SPEC } from '@/data/tables/pillsSpec'
import { SEEDS, SEED_SOURCE_LABEL, SOIL_ID, SOIL_NAME, SOIL_EXCHANGE_STONE, PLOT_MAX, herbDef, plotRemainSec, plotRipe, PLOT_BOOST_SEC, PLOT_BOOST_STONE_PER_TIER } from '@/data/herbs'
import { buildStacks, cook } from '@/core/wuxingAlchemy'
import { useInventory } from '@/stores/inventory'
import { forgeOreQty, forgeStoneCost, forgeTierOf, forgeableOres } from '@/core/forgeService'
import { craftPill, craftability, usePill, cookWuxing, takeWuxingPill, wuxingReadiness, wuxingFailRate } from '@/core/pillService'
import { tributeFuelOptions } from '@/core/tributeFuel'
import { doChant, doDream, doDrinkSpring, doQin, dreamDiamondCost } from '@/core/dongfuService'
import {
  ACT_CHANT_SEC, ACT_CHANT_YUELI, ACT_DREAM_DIAMOND, ACT_DREAM_SEC, ACT_QIN_YUELI, ACT_SPRING_SEC
} from '@/data/constants'
import { DONGFU_ACTIVITIES, type DongfuActivityId } from '@/data/dongfuActivities'
import { WEEKLY_PILL_LIMIT } from '@/data/tables/battleConst'
import { qualityByRank } from '@/data/qualities'
import { gnValue } from '@/utils/gnum'
import { fmtG } from '@/utils/format'
import { useSmoothNumber } from '@/composables/useSmoothNumber'
import { statLabel, statValueText } from '@/utils/statFormat'
import { playSfx } from '@/core/sfx'
import TabHub from '@/components/TabHub.vue'
import DongtianPanel from '@/components/DongtianPanel.vue'
import CountMeter from '@/components/CountMeter.vue'
import GxBars from '@/components/GxBars.vue'
import InkEmpty from '@/components/InkEmpty.vue'
import GuideLink from '@/components/GuideLink.vue'
import GlyphIcon from '@/components/GlyphIcon.vue'
import type { HubTab } from '@/components/tabHub'

const dong = useDongfu()
const player = usePlayer()
const res = useResources()
const ui = useUi()

/**
 * 洞府按功能收进七个二级页签,原来的 16 个按钮平铺改成 TabHub 分页:
 *   建筑(升级 + 建筑联动)/ 日课(饮灵泉·吟诗·抚琴·入梦)/ 灵田(产出 + 地块)/
 *   炼丹炉(突破丹 + 五行炼丹)/ 灵脉 / 门人 / 丹房。
 * 各块内容与账本原封不动,只是换了归属与承载。
 */
const TABS: HubTab[] = [
  { key: 'building', label: '建筑', icon: 'home' },
  { key: 'act', label: '日课', icon: 'task' },
  { key: 'field', label: '灵圃', icon: 'sprout' },
  { key: 'furnace', label: '炼丹炉', icon: 'breath' },
  { key: 'vein', label: '灵脉', icon: 'jade' },
  { key: 'disciple', label: '门人', icon: 'person' },
  { key: 'alchemy', label: '丹房', icon: 'talisman' },
  { key: 'forge', label: '炼器炉', icon: 'weapon' },
  { key: 'dongtian', label: '洞天', icon: 'formation' }
]

// 招募的变化信号(供门人名额那处 value-flash 用)
const sHired = useSmoothNumber(computed(() => dong.hired.length), { jumpAbove: 1e6 })

/** 灵田:当前等级、可产出的品阶、当季物产(名称/用途/每时产量) */
const fieldLv = computed(() => dong.lv('field'))
const fieldRank = computed(() => fieldRankAt(fieldLv.value))
const fieldYield = computed(() =>
  Object.entries(dong.materialRates).map(([id, perHour]) => ({
    id,
    name: materialDef(id)?.name ?? id,
    use: materialDef(id)?.use ?? '',
    perHour
  })).sort((a, b) => b.perHour - a.perHour)
)
const inv = useInventory()

/**
 * 土贡入炉:丹炉以「炼丹」门土贡代 1 株通用灵草,器炉以「炼器」门代 1 枚矿石。
 * 默认「不入炉」,必须玩家手选 —— 土贡一世一份,不自动替人省。
 */
const alchemyTributeId = ref('')
const forgeTributeId = ref('')
const alchemyTributes = computed(() => tributeFuelOptions('炼丹'))
const forgeTributes = computed(() => tributeFuelOptions('炼器'))
const alchemyTribute = computed(() => alchemyTributes.value.find((t) => t.id === alchemyTributeId.value) ?? null)
const forgeTribute = computed(() => forgeTributes.value.find((t) => t.id === forgeTributeId.value) ?? null)
const alchemyTributeName = computed(() => (alchemyTribute.value ? `「${alchemyTribute.value.name}」余 ${alchemyTribute.value.left}` : '土贡不入炉'))
const forgeTributeName = computed(() => (forgeTribute.value ? `「${forgeTribute.value.name}」余 ${forgeTribute.value.left}` : '不用土贡'))
watch(alchemyTributes, (list) => {
  if (alchemyTributeId.value && !list.some((t) => t.id === alchemyTributeId.value)) alchemyTributeId.value = ''
})
watch(forgeTributes, (list) => {
  if (forgeTributeId.value && !list.some((t) => t.id === forgeTributeId.value)) forgeTributeId.value = ''
})

/** 丹房:炉等次决定能炼什么,所以这一块归洞府,不归背包 */
const alchemy = computed(() =>
  PILLS
    .filter((x) => x.recipe)
    .map((def) => ({ def, gate: craftability(def.id, alchemyTribute.value?.id), owned: inv.pills[def.id] ?? 0 }))
)
function doCraft(id: string) {
  if (!craftPill(id, alchemyTribute.value?.id)) return
  if (alchemyTribute.value) alchemyTributeId.value = ''
}
function doUse(id: string) {
  usePill(id)
}

/**
 * 炼器炉:灵材谱「炼器」一门的**唯一消耗出口**(此前十六味矿石只产不耗)。
 * 装备阶由矿石品阶反推(core/forgeService,与灵田/坊市同一把尺),石耗走 stoneByTier。
 * 「可锻」= 矿石够 + 灵石够;门槛原因照实给出,不做假按钮。
 */
const forgeRows = computed(() => {
  const fuel = forgeTribute.value
  return forgeableOres().map((def) => {
    const owned = inv.materialCount(def.id)
    const need = forgeOreQty()
    const oreNeed = Math.max(0, need - (fuel ? 1 : 0))
    const stoneCost = forgeStoneCost(def.rank)
    const gate = owned < oreNeed ? `矿石 ${owned}/${oreNeed}`
      : gnValue(res.spiritStone) < gnValue(stoneCost) ? '灵石不足' : ''
    return {
      id: def.id, name: def.name, rank: def.rank, owned, need, oreNeed, stoneCost,
      tributeName: fuel?.name ?? '', tier: forgeTierOf(def.rank), can: !gate, gate
    }
  })
})
function doForge(id: string) {
  const fuel = forgeTribute.value
  const r = inv.forge(id, undefined, fuel?.id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  if (fuel) forgeTributeId.value = ''
  playSfx('marketDeal')
  ui.toast(fuel ? `以土贡「${fuel.name}」代一矿,炼器有成` : '炼器有成,得器一件', 'good')
}

// 炼丹炉交互(§9.5):单击 = 突破丹(既有配方路径),长按 = 五行炼丹。
const wuxingOpen = ref(false)
const pressTimer = ref<ReturnType<typeof setTimeout> | null>(null)
let longFired = false
const breakthroughId = ref(PILLS.find((p) => p.recipe)?.id ?? '')
const breakthroughOptions = computed(() => PILLS.filter((p) => p.recipe))
function doBreakthrough() {
  if (!breakthroughId.value) return
  if (!craftPill(breakthroughId.value, alchemyTribute.value?.id)) return
  playSfx('breakthroughOk')
  if (alchemyTribute.value) alchemyTributeId.value = ''
}

/**
 * 所选突破丹的丹方详情(§9.5)。四栏:功效 / 材料清单 / 门槛与出炉 / 成丹。
 * 一律从既有表推导,不新造数值:
 *   · 功效 = pillEffectText(def),直读 data/pills 的 instant / buffId(与服用结算 core/pillService 同源);
 *   · 材料 = data/pills 的 recipe(herb 通用灵草 / materials 具名灵材 / stoneTier 灵石阶价);
 *   · 门槛 = minMajor(境界)/ quality(丹炉等次),与 craftability 同源;配方制必成、无随机判定;
 *   · 获取途径按品类推:灵田会产该品阶的「代表灵材」(data/buildings.rankMaterial),
 *     非代表灵材则以坊市货架与历练拾取为路。
 */
const breakthroughInfo = computed(() => {
  const def = PILLS.find((p) => p.id === breakthroughId.value)
  if (!def?.recipe) return null
  const r = def.recipe
  const fuel = alchemyTribute.value
  const herbNeed = Math.max(0, r.herb - (fuel ? 1 : 0))
  const mats: { name: string; spec: string; amount: string; source: string }[] = [
    { name: '灵草', spec: '通用', amount: `×${herbNeed}`, source: '挂机产出 / 历练' }
  ]
  for (const [id, n] of Object.entries(r.materials ?? {})) {
    const m = materialDef(id)
    const byField = !!m && rankMaterial(m.use, m.rank) === id
    mats.push({
      name: m?.name ?? id,
      spec: m ? `${m.rank} 品` : '—',
      amount: `×${n}`,
      source: byField ? '灵田产出 / 坊市 / 历练' : '坊市 / 历练'
    })
  }
  if (fuel) {
    mats.push({ name: `土贡·${fuel.name}`, spec: `${fuel.rank} 品`, amount: '×1', source: '荒驿问土 / 代一株灵草' })
  }
  mats.push({ name: '灵石', spec: '按阶计价', amount: fmtG(stoneByTier(r.stoneTier, 1)), source: '通兑货币(坊市 / 历练)' })
  return {
    name: def.name,
    qualityName: qualityByRank(def.quality).name,
    effectText: pillEffectText(def),
    realm: REALMS_SPEC[def.minMajor]?.name ?? `${def.minMajor} 境`,
    furnaceLv: def.quality,
    herbNeed,
    fuelName: fuel?.name ?? '',
    mats
  }
})
function furnaceDown() {
  longFired = false
  pressTimer.value = setTimeout(() => {
    longFired = true
    wuxingOpen.value = true
    playSfx('click')
  }, 450)
}
function furnaceUp() {
  if (pressTimer.value) { clearTimeout(pressTimer.value); pressTimer.value = null }
  if (!longFired) doBreakthrough()
}
function furnaceCancel() {
  if (pressTimer.value) { clearTimeout(pressTimer.value); pressTimer.value = null }
}

// 五行炼丹面板:选丹方 → 自动配五行 → 显示各味纯度与提纯结果 → 出炉。
const wxRecipeId = ref(PILLS_SPEC[0]?.id ?? '')
const wxRecipe = computed(() => PILLS_SPEC.find((p) => p.id === wxRecipeId.value) ?? PILLS_SPEC[0])
const wxStacks = computed(() => buildStacks(inv.materials))
const wxGate = computed(() => wuxingReadiness(wxRecipeId.value))
const wxPreview = computed(() => (wxRecipe.value ? cook(wxRecipe.value, wxStacks.value) : null))
const wxOwned = computed(() => inv.pills[wxRecipeId.value] ?? 0)
const wxFailRate = computed(() => wuxingFailRate(wxRecipeId.value))
const wxPurityText = computed(() => `${((wxPreview.value?.purity ?? 0) * 100).toFixed(0)}%`)
function doWuxingCook() {
  const out = cookWuxing(wxRecipeId.value)
  if (out) playSfx(out.failed ? 'breakthroughFail' : 'breakthroughOk')
}
function doTakeWx() {
  const r = takeWuxingPill(wxRecipeId.value)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  // 本作尚无对应系统的效果键照实报出,不装作已生效(见 pillsSpec.PILL_EFFECT_UNWIRED)
  if (r.pending?.length) ui.toast(`「${wxRecipe.value?.name ?? ''}」尚有未接入的效用:${r.pending.join('、')}`, 'info')
}

// 灵田(§9.2):灵土开拓、种子分级、按绝对时间戳离线生长。
const nowTick = useNowTick()
onUnmounted(() => {
  window.removeEventListener('keydown', onSeedEsc)
})
const soilOwned = computed(() => inv.materialCount(SOIL_ID))
const plantSeedId = ref(SEEDS[0]?.id ?? '')
const seedOptions = computed(() => SEEDS.map((s) => ({ ...s, owned: inv.materialCount(s.id) })))
const seedGroups = computed(() =>
  (['lingtian', 'yaowang'] as const).map((src) => ({
    src,
    label: SEED_SOURCE_LABEL[src],
    items: seedOptions.value.filter((s) => s.source === src)
  }))
)
const farmPlots = computed(() => dong.plots.map((p, i) => {
  const herb = p.herbId ? herbDef(p.herbId) : undefined
  const ripe = plotRipe(p, nowTick.value)
  const span = p.readyAt - p.plantedAt
  return {
    index: i,
    seedId: p.seedId,
    herbName: herb?.name ?? '',
    tier: herb?.tier ?? 0,
    plantedAt: p.plantedAt,
    readyAt: p.readyAt,
    remain: plotRemainSec(p.readyAt, nowTick.value),
    // 生长进度:按播种到成熟的区间取比,离线回来恰好把进度条推满
    progress: p.herbId && span > 0 ? Math.max(0, Math.min(1, (nowTick.value - p.plantedAt) / span)) : 0,
    ripe,
    growing: !!p.herbId && !ripe,
    // 加速一次所需灵石:按药草品阶计价,与 store.boostPlot 同一算式
    boostCost: PLOT_BOOST_STONE_PER_TIER * (herb?.tier ?? 1)
  }
}))
/** 成熟可收 / 空置地块数:一键收种两枚按钮的门槛与计数同源 */
const ripeCount = computed(() => farmPlots.value.filter((p) => p.ripe).length)
const emptyCount = computed(() => farmPlots.value.filter((p) => !p.seedId).length)
function remainText(readyAt: number): string {
  const s = plotRemainSec(readyAt, nowTick.value)
  if (s <= 0) return '可收'
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`
}
function doOpenPlot() {
  const r = dong.openPlot()
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doExchangeSoil() {
  const r = dong.exchangeSoil(1)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast('奇遇·鼠年大吉,换得灵土一份', 'good')
}
function doBuySeed(id: string) {
  const r = dong.buySeed(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

/**
 * 种子详情:先看用途,再决定买不买。
 * 原先一点即扣钱 —— 25 味种子平铺，玩家根本不知这味草能炼什么、值不值这个价。
 * 用途由「五行匹配」给出:配方按五行收药,一味草能填哪些丹方就是它的去处。
 */
const seedDetailId = ref('')
const seedDetail = computed(() => {
  const s = SEEDS.find((x) => x.id === seedDetailId.value)
  if (!s) return null
  const h = herbDef(s.herbId)
  if (!h) return null
  return {
    seed: s,
    herb: h,
    owned: inv.materialCount(s.id),
    growMin: Math.max(1, Math.round(h.growSeconds / 60)),
    pills: PILLS_SPEC.filter((p) => p.herbs.some((r) => r.wuxing === h.wuxing)).map((p) => p.name)
  }
})
function openSeed(id: string) { seedDetailId.value = id }
function closeSeed() { seedDetailId.value = '' }
function buySeedFromDetail() {
  if (seedDetailId.value) doBuySeed(seedDetailId.value)
}
function onSeedEsc(e: KeyboardEvent) { if (e.key === 'Escape') closeSeed() }
watch(seedDetailId, (v) => {
  if (v) window.addEventListener('keydown', onSeedEsc)
  else window.removeEventListener('keydown', onSeedEsc)
})
function doPlant(index: number) {
  const r = dong.plantSeed(index, plantSeedId.value, Date.now())
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doHarvest(index: number) {
  const r = dong.harvestPlot(index, Date.now())
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast('药草入行囊', 'good')
}
// 灵圃·一键收种与加速:全部转调 store 既有内核(harvestAll / plantAll / boostPlot),
// 界面只负责给计数与门槛,不重写种植判定。
function doHarvestAll() {
  const r = dong.harvestAll(Date.now())
  if (!r.ok) { ui.toast(r.reason, 'info'); return }
  ui.toast(`收得灵草 ×${r.count}`, 'good')
  playSfx('marketDeal')
}
function doPlantAll() {
  const r = dong.plantAll(plantSeedId.value, Date.now())
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`补种 ×${r.count}`, 'good')
  playSfx('click')
}
function doBoost(index: number) {
  const r = dong.boostPlot(index, Date.now())
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  playSfx('click')
}

// ---------- 洞府选择层(突破丹 / 五行丹方 / 播种种子 · 一具共用) ----------
//
// 这三处「从一长串里挑一个」原先都是浏览器原生 <select>(灰列表 + 系统蓝高亮),
// 与整页水墨风格割裂;长列表在小屏展开还会铺满整屏,把丹方详情那类上下文盖没。
// 统一改为「点当前项 → 自底部升起选单」:复用全局 sheet 过渡 + sheet-card 卡面
// (与功法 / 招式选择同一套),点选即落定并收起;门槛不足的项就地标出原因,点了只提示不落定。
// 业务仍各写回原有的 breakthroughId / wxRecipeId / plantSeedId,不另起一套判定。

type PickKind = 'breakthrough' | 'wuxing' | 'seed' | 'pill_tribute' | 'forge_tribute'
const picking = ref<PickKind | null>(null)

interface PickOption {
  id: string
  name: string
  /** 次要读数(品阶 / 存量) */
  sub: string
  /** 操作提示(门槛是否满足 / 来源) */
  note: string
  /** 门槛是否满足 —— 不足则不可落定 */
  ok: boolean
  selected: boolean
}

const PICK_TITLE: Record<PickKind, string> = {
  breakthrough: '选择突破丹',
  wuxing: '选择五行丹方',
  seed: '选择播种种子',
  pill_tribute: '选择入炉土贡 · 炼丹',
  forge_tribute: '选择入炉土贡 · 炼器'
}
const pickTitle = computed(() => (picking.value ? PICK_TITLE[picking.value] : ''))

const pickOptions = computed<PickOption[]>(() => {
  const k = picking.value
  if (k === 'breakthrough') {
    return breakthroughOptions.value.map((p) => {
      const c = craftability(p.id)
      return {
        id: p.id,
        name: p.name,
        sub: `${qualityByRank(p.quality).name} · 需 ${REALMS_SPEC[p.minMajor]?.name ?? `${p.minMajor} 境`}`,
        note: c.ok ? '材料齐备,可开炉' : c.reason,
        ok: c.ok,
        selected: p.id === breakthroughId.value
      }
    })
  }
  if (k === 'wuxing') {
    return PILLS_SPEC.map((p) => {
      const g = wuxingReadiness(p.id)
      return {
        id: p.id,
        name: p.name,
        sub: `成品存 ${inv.pills[p.id] ?? 0}`,
        note: g.ok ? '药草可配伍' : g.reason,
        ok: g.ok,
        selected: p.id === wxRecipeId.value
      }
    })
  }
  if (k === 'seed') {
    return seedOptions.value.map((s) => ({
      id: s.id,
      name: s.name,
      sub: `${s.tier} 品 · 存 ${s.owned}`,
      note: s.owned > 0 ? SEED_SOURCE_LABEL[s.source] : `${SEED_SOURCE_LABEL[s.source]} · 尚无种子`,
      ok: s.owned > 0,
      selected: s.id === plantSeedId.value
    }))
  }
  if (k === 'pill_tribute' || k === 'forge_tribute') {
    const isPill = k === 'pill_tribute'
    const rows = isPill ? alchemyTributes.value : forgeTributes.value
    const selectedId = isPill ? alchemyTributeId.value : forgeTributeId.value
    return [
      {
        id: '',
        name: '不入炉',
        sub: '本炉按原方扣料',
        note: '不耗土贡,资格留着',
        ok: true,
        selected: !selectedId
      },
      ...rows.map((t) => ({
        id: t.id,
        name: `「${t.name}」`,
        sub: `${t.rank} 品 · 囊中 ${t.owned} · 余 ${t.left} 次`,
        note: isPill ? '代 1 株通用灵草' : '代 1 枚矿石',
        ok: true,
        selected: t.id === selectedId
      }))
    ]
  }
  return []
})

function openPick(k: PickKind) { picking.value = k; playSfx('click') }
function closePick() { picking.value = null }
/** 点选一项:门槛不足只提示、不落定;落定即写回对应 ref 并收起 */
function pickOption(o: PickOption) {
  const k = picking.value
  if (!o.ok) { ui.toast(o.note || '暂不可选', 'info'); return }
  if (k === 'breakthrough') breakthroughId.value = o.id
  else if (k === 'wuxing') wxRecipeId.value = o.id
  else if (k === 'seed') plantSeedId.value = o.id
  else if (k === 'pill_tribute') alchemyTributeId.value = o.id
  else if (k === 'forge_tribute') forgeTributeId.value = o.id
  playSfx('click')
  closePick()
}

/** 三个触发按钮上显示的「当前项」(未选则给一句引导) */
const breakthroughName = computed(() => breakthroughOptions.value.find((p) => p.id === breakthroughId.value)?.name ?? '选择突破丹')
const wxRecipeName = computed(() => wxRecipe.value?.name ?? '选择丹方')
const plantSeedName = computed(() => seedOptions.value.find((s) => s.id === plantSeedId.value)?.name ?? '选择种子')

// 坊市(货架/算卦/五子功能)已迁往一级 tab「坊市」,见 views/MarketView.vue。

const usedPoints = computed(() => Object.values(dong.veinPoints).reduce((a, b) => a + b, 0))
// 投点的变化信号:每投一点,页眉「已投」闪一下 —— 花出去的灵石要看得见去向
const sVein = useSmoothNumber(usedPoints, { jumpAbove: 1e6 })
const veinRows = computed(() => VEINS.map((v) => ({
  def: v,
  points: dong.veinPoints[v.id] ?? 0,
  cap: veinCap(v.id, dong.veinMain),
  room: veinRoomOf(v.id),
  isMain: dong.veinMain === v.id
})))
function invest(id: string) {
  const r = investVein(id as never)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

/** 脉纹:总点数爬过阈值就点亮一档;进度按「离这档还差多少」截断显示 */
const patternRows = computed(() => VEIN_PATTERNS.map((p) => ({
  at: p.at,
  name: p.name,
  desc: p.desc,
  unlocked: usedPoints.value >= p.at,
  progress: Math.min(usedPoints.value, p.at),
  reward: Object.entries(p.mods).map(([k, v]) => `${statLabel(k)} ${statValueText(k, v)}`).join(' · ')
})))
const allPatterns = computed(() => patternRows.value.every((r) => r.unlocked))

/** 共振:两脉各自过线才通气;进度取短板那条 —— 差的全在短处 */
const resonanceRows = computed(() => VEIN_RESONANCES.map((r) => {
  const low = Math.min(dong.veinPoints[r.pair[0]] ?? 0, dong.veinPoints[r.pair[1]] ?? 0)
  return {
    id: r.id,
    name: r.name,
    desc: r.desc,
    unlocked: low >= VEIN_RESONANCE_AT,
    progress: Math.min(low, VEIN_RESONANCE_AT),
    reward: Object.entries(r.mods).map(([k, v]) => `${statLabel(k)} ${statValueText(k, v)}`).join(' · ')
  }
}))
const allResonances = computed(() => resonanceRows.value.every((r) => r.unlocked))

/** 建筑联动:炉与田、阵与阁两头都立起来才互相成全;短板那头就是进度 */
const syn = computed(() => dong.synergyRates)
const alchemyLv = computed(() => dong.lv('alchemy'))
const arrayLv = computed(() => dong.lv('array'))
const libraryLv = computed(() => dong.lv('library'))
const synHerbLit = computed(() => alchemyLv.value > 0 && fieldLv.value > 0)
const synArrayLit = computed(() => arrayLv.value > 0 && libraryLv.value > 0)
const synHerb = computed(() => {
  const [id, perHour] = Object.entries(syn.value.mats)[0] ?? []
  return id ? { name: materialDef(id)?.name ?? id, perHour: perHour ?? 0 } : null
})

/** 驻守:招揽 / 派驻 / 撤回 */
const postRows = computed(() => postingRows())
const idle = computed(() => idleDisciples())
/** 名额满 / 无人在闲时,按钮变灰但不说原因 —— 这句补上 */
const postHint = computed(() => emptyPostHint())
const roster = computed(() =>
  DISCIPLES.map((d) => {
    const gate = dong.hire(d.id)
    return { def: d, trait: traitDef(d.trait), owned: dong.hired.includes(d.id), gate }
  })
)
function doHire(id: string) { recruitDisciple(id) }
function doPost(id: string, bid: string) { assignPost(id, bid) }
function doRelease(id: string) { releasePost(id) }

function makeMain(id: string) {
  const r = switchMainVein(id as never)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

// 日课(§9.1):饮灵泉 / 吟诗作赋 / 抚琴 / 入梦 —— 每日各一次,跨日重开。
// 效果落账全在 core/dongfuService;这里只负责「显示还剩几次 + 递一次点击」。
const ACT_DETAIL: Record<DongfuActivityId, string> = {
  drink_spring: `折半时辰闭关 · 约合挂机 ${ACT_SPRING_SEC / 60} 分修为`,
  chant: `折 ${ACT_CHANT_SEC / 60} 分修为 · 阅历 +${ACT_CHANT_YUELI}`,
  qin: `阅历 +${ACT_QIN_YUELI}`,
  dream: `挂机推进 ${ACT_DREAM_SEC / 3600} 时辰 · 首次免费,其后 ${ACT_DREAM_DIAMOND} 钻石`
}
const dreamCost = computed(() => dreamDiamondCost())
const actRows = computed(() =>
  DONGFU_ACTIVITIES.map((def) => {
    const remaining = dong.actRemaining(def.id, nowTick.value)
    return { def, used: def.dailyLimit - remaining, remaining, can: remaining > 0, detail: ACT_DETAIL[def.id] }
  })
)
function doAct(id: DongfuActivityId) {
  const r = id === 'drink_spring' ? doDrinkSpring()
    : id === 'chant' ? doChant()
      : id === 'qin' ? doQin()
        : doDream()
  if (!r.ok) ui.toast(r.reason, 'bad')
}

const costs = computed(() =>
  BUILDINGS.map((b) => ({
    def: b,
    lv: dong.lv(b.id),
    cost: dong.upgradeCost(b.id),
    open: dong.unlockedFor(b.id, player.major),
    afford: dong.upgradeCost(b.id) ? gnValue(res.spiritStone) >= gnValue(dong.upgradeCost(b.id)!.stone) : false
  }))
)

/** 六建等级条:各建上限不同(5 / 9),按「满级占比」归一,不拿绝对等级硬比 */
const buildingBars = computed(() => costs.value.map((c) => {
  const tone: 'sunset' | 'ink' | 'mute' = c.lv >= c.def.maxLevel ? 'sunset' : c.open ? 'ink' : 'mute'
  return {
    key: c.def.id,
    label: c.def.name,
    value: (c.lv / c.def.maxLevel) * 100,
    display: `${c.lv}/${c.def.maxLevel}`,
    tone
  }
}))

function upgrade(id: string) {
  const cost = dong.upgradeCost(id)
  if (!cost) { ui.toast('已至顶级', 'info'); return }
  if (!res.spendStone(cost.stone)) { ui.toast('灵石不足', 'bad'); return }
  dong.levels[id] = dong.lv(id) + 1
  ui.toast(`${BUILDINGS.find((b) => b.id === id)?.name}扩境`, 'good')
}
</script>

<template>
  <TabHub :tabs="TABS" sync>
    <template #default="{ active }">
      <div class="space-y-4">
    <!-- 建筑:在线产出总览 + 建筑升级 -->
    <section v-if="active === 'building'" class="card text-center text-xs text-ink/60">
      离线封顶 {{ dong.offlineCap }} 时辰 · 产出每时 灵草 {{ dong.rates.herb }} / 矿石 {{ dong.rates.ore }} / 道韵 {{ dong.rates.wudao }}
      <template v-if="dong.rates.yuan > 0"> / 仙元力 {{ dong.rates.yuan.toFixed(2) }}</template>
    </section>

    <!-- 六建等级:各建上限不同,按满级占比归一,一眼看出哪座还空着 -->
    <section v-if="active === 'building'" class="card" data-block="buildings-overview">
      <div class="flex items-center justify-between">
        <span class="text-xs text-sunset-soft">六建等级</span>
        <span class="text-[10px] text-ink/40">满级朱色 · 未建灰</span>
      </div>
      <GxBars class="mt-1" :rows="buildingBars" label="洞府六建等级" />
    </section>

    <div v-if="active === 'building'" v-for="c in costs" :key="c.def.id" class="card flex items-center justify-between" :class="!c.open ? 'opacity-40' : ''">
      <div>
        <div class="text-sm">{{ c.def.name }} <small class="text-ink/40">{{ c.lv }}/{{ c.def.maxLevel }}</small></div>
        <div class="max-w-[16rem] text-xs text-ink/50">{{ c.def.desc }}<br>{{ c.lv > 0 ? c.def.effectText(c.lv) : '未建' }}</div>
      </div>
      <div class="text-right">
        <button class="btn btn-sm" :disabled="!c.open || !c.afford" @click="upgrade(c.def.id)">
          {{ c.cost ? fmtG(c.cost.stone) : '顶' }}
        </button>
      </div>
    </div>

    <!-- 日课(§9.1):每日各一次的几桩小功课 —— 效果落账在 core/dongfuService,此处只递点击 -->
    <section v-if="active === 'act'" class="card" data-block="act">
      <div class="flex items-center justify-between">
        <h3 class="card-title">日课</h3>
        <span class="text-[10px] text-ink/40">每日各一次 · 明朝重开</span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/40">
        洞府里的几桩日常:静坐、吟咏、抚琴,各是一日一次的功课;入梦可把挂机往前推两个时辰。
      </p>
      <div
        v-for="r in actRows" :key="r.def.id"
        class="rounded border border-hairline px-2 py-1.5" :class="!r.can && 'opacity-50'"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="min-w-0 truncate text-xs">{{ r.def.name }}
            <small class="ml-1 text-[10px] text-ink/40">{{ r.def.effectText }}</small>
          </span>
          <span class="flex shrink-0 items-center gap-2">
            <CountMeter :value="r.used" :max="r.def.dailyLimit" :label="`${r.def.name}今日已做`" />
            <button class="btn btn-xs" :disabled="!r.can" @click="doAct(r.def.id)">行</button>
          </span>
        </div>
        <div class="text-[10px] text-ink/45">{{ r.def.desc }}</div>
        <div class="text-[10px] text-ink/35">{{ r.detail }}
          <span v-if="r.def.id === 'dream' && dreamCost > 0" class="text-sunset-soft/80">· 需 {{ dreamCost }} 钻石</span>
        </div>
      </div>
    </section>

    <!-- 灵田:把「建筑等级」翻成人看得懂的当季物产。
         田不给操作(它是被动产出),但要让人知道现在长的是什么 —— 
         否则「灵田 3 级」只是个数字,炼丹缺料时也不知道该不该升它。 -->
    <section v-if="active === 'field' && fieldLv > 0" class="card" data-block="field">
      <div class="flex items-center justify-between">
        <h3 class="card-title">灵田产出 · {{ fieldLv }} 级</h3>
        <span class="text-[10px] text-ink/40">当季 {{ fieldRank }} 品</span>
      </div>
      <div class="space-y-1">
        <div v-for="m in fieldYield" :key="m.id" class="flex items-center justify-between text-xs">
          <span class="text-ink/70">{{ m.name }}
            <small class="ml-1 text-[10px] text-ink/40">{{ m.use }}</small>
          </span>
          <span class="tnum text-ink/50">每时 {{ m.perHour.toFixed(2) }}</span>
        </div>
      </div>
      <GuideLink legend="d_field" />
    </section>

    <!-- 建筑联动:两两成全的副产 —— 不用操作,但得让人知道「短板那头」卡在谁身上 -->
    <section v-if="active === 'building'" class="card" data-block="synergy">
      <div class="flex items-center justify-between">
        <h3 class="card-title">联动</h3>
      </div>
      <div class="space-y-1">
        <div class="flex items-center justify-between gap-2 text-[10px]">
          <span class="min-w-0 truncate" :class="synHerbLit ? 'text-breeze' : 'text-ink/40'">
            {{ synHerbLit ? '◆' : '◇' }} 丹田相济
            <small class="text-ink/35">炉 {{ alchemyLv }} 转 · 田 {{ fieldLv }} 级<template v-if="synHerb"> → 每时 {{ fieldRank }} 品{{ synHerb.name }} {{ synHerb.perHour.toFixed(2) }} 件</template></small>
          </span>
          <span class="tnum shrink-0" :class="synHerbLit ? 'text-breeze/80' : 'text-ink/35'">{{ Math.min(alchemyLv, fieldLv) }}</span>
        </div>
        <div class="flex items-center justify-between gap-2 text-[10px]">
          <span class="min-w-0 truncate" :class="synArrayLit ? 'text-breeze' : 'text-ink/40'">
            {{ synArrayLit ? '◆' : '◇' }} 阵阁相生
            <small class="text-ink/35">阵 {{ arrayLv }} · 阁 {{ libraryLv }}<template v-if="synArrayLit"> → 每时道韵 +{{ syn.dao.toFixed(2) }}</template><template v-else> —— 阵与阁都得先立起来</template></small>
          </span>
          <span class="tnum shrink-0" :class="synArrayLit ? 'text-breeze/80' : 'text-ink/35'">{{ Math.min(arrayLv, libraryLv) }}</span>
        </div>
      </div>
    </section>

    <!-- 门人:洞府的「人」这一面 —— 名额有限、专精有别、久驻才熟 -->
    <section v-if="active === 'disciple'" class="card">
      <div class="flex items-center justify-between">
        <h3 class="card-title">门人</h3>
        <!-- 驻守位改点数格:名额是「几件事」而非「多少量」,数格子比读 2/3 快 -->
        <span class="flex items-center gap-2">
          <CountMeter :value="dong.postings.length" :max="dong.postCap" label="驻守位" />
          <span class="tnum text-[10px] text-ink/40">门下 <span :class="sHired.changed.value && 'value-flash'">{{ dong.hired.length }}</span></span>
        </span>
      </div>
      <GuideLink legend="d_disciple" />
      <p class="text-[10px] leading-relaxed text-ink/40" data-post-hint>{{ postHint }}</p>

      <!-- 在驻者 -->
      <div v-if="postRows.length" class="space-y-1">
        <div v-for="r in postRows" :key="r.posting.discipleId" class="rounded border border-sunset/35 bg-canvas-card/50 px-2 py-1.5">
          <div class="flex items-center justify-between text-xs">
            <span>{{ r.name }}<small class="ml-1 text-ink/40">{{ r.traitName }}</small>
              <span v-if="r.onAffinity" class="ml-1 text-[10px] text-breeze">对口</span></span>
            <span class="flex items-center gap-2">
              <span class="text-[10px] text-sunset-soft">×{{ r.multiplier.toFixed(2) }}</span>
              <button class="text-[10px] text-ink/45" @click="doRelease(r.posting.discipleId)">撤回</button>
            </span>
          </div>
          <div class="mt-1 flex items-center gap-2">
            <span class="text-[10px] text-ink/40">{{ BUILDINGS.find(b => b.id === r.posting.buildingId)?.name ?? r.posting.buildingId }}</span>
            <div class="h-1 flex-1 overflow-hidden rounded bg-hairline">
              <div class="bar-fill h-full bg-sunset/60" :style="{ width: r.masteryRatio * 100 + '%' }" />
            </div>
            <span class="text-[10px] text-ink/35">熟 {{ r.posting.mastery.toFixed(1) }}/5</span>
          </div>
        </div>
      </div>
      <InkEmpty v-else text="尚无人在做事 —— 建筑只是空壳。招一位门人,把他派到最需要的去处。" class="rounded border border-dashed border-hairline-strong" />

      <!-- 闲置者:派往何处 -->
      <div v-if="idle.length" class="space-y-1">
        <div class="text-[10px] text-ink/45">待派({{ idle.length }})</div>
        <div v-for="id in idle" :key="id" class="rounded border border-hairline px-2 py-1.5">
          <div class="text-xs">{{ discipleDef(id)?.name }}
            <small class="ml-1 text-ink/40">{{ traitDef(discipleDef(id)!.trait).name }}</small>
          </div>
          <div class="mt-1 flex flex-wrap gap-1">
            <button
              v-for="b in BUILDINGS" :key="b.id"
              class="rounded border px-1.5 py-0.5 text-[10px] transition"
              :class="traitDef(discipleDef(id)!.trait).affinity.includes(b.id) ? 'border-breeze/50 text-breeze' : 'border-hairline-strong text-ink/50'"
              :disabled="dong.postings.length >= dong.postCap"
              @click="doPost(id, b.id)"
            >{{ b.name }}</button>
          </div>
        </div>
      </div>

      <!-- 招揽 -->
      <details class="rounded border border-hairline px-2 py-1.5">
        <summary class="cursor-pointer text-[11px] text-ink/55">招揽门人({{ DISCIPLES.length }} 位可选)</summary>
        <div class="mt-1.5 space-y-1">
          <div v-for="r in roster" :key="r.def.id" class="flex items-center justify-between text-[11px]">
            <span class="min-w-0 truncate">
              {{ r.def.name }}
              <small class="ml-1 text-ink/40">{{ r.trait.name }} · {{ r.def.from }}</small>
            </span>
            <button v-if="!r.owned" class="btn btn-xs" :disabled="!r.gate.ok" @click="doHire(r.def.id)">
              招({{ r.gate.cost }})
            </button>
            <span v-else class="text-[10px] text-ink/35">已入门下</span>
          </div>
          <p class="pt-1 text-[10px] leading-relaxed text-ink/35">
            倾向对口则事半功倍:{{ TRAITS.map(t => t.name + '(' + t.desc.slice(0, 6) + '…)').join(' · ') }}
          </p>
        </div>
      </details>
    </section>

    <!-- 丹房:炉等次即门槛,故与炼丹炉同处 -->
    <section v-if="active === 'alchemy'" class="card">
      <div class="flex items-center justify-between">
        <h3 class="card-title">丹房 · 炼丹炉 {{ dong.lv('alchemy') }} 转</h3>
        <span class="text-[10px] text-ink/40">炉等次决定能炼几品丹</span>
      </div>
      <InkEmpty v-if="dong.lv('alchemy') <= 0" text="尚无丹炉 —— 先在上方把「炼丹炉」建起来,炉火方能不熄。" class="rounded border border-dashed border-hairline-strong" />
      <div v-else class="space-y-1">
        <div v-if="alchemyTributes.length" class="flex items-center gap-1.5 rounded border border-hairline bg-canvas/40 px-2 py-1" data-tribute-bar="pill">
          <span class="shrink-0 text-[10px] text-bronze-bright/80">土贡入炉</span>
          <button
            type="button"
            class="btn btn-xs flex min-w-0 flex-1 items-center justify-between gap-1 text-left"
            data-pick="pill_tribute"
            data-tribute-pick="pill"
            @click="openPick('pill_tribute')"
          >
            <span class="min-w-0 truncate">{{ alchemyTributeName }}</span>
            <span class="shrink-0 text-[10px] text-ink/45">选择 ▾</span>
          </button>
          <span v-if="alchemyTribute" class="shrink-0 text-[10px] text-breeze/80">代 1 株灵草</span>
        </div>
        <p v-else class="text-[10px] leading-relaxed text-ink/35">尚无可用土贡 —— 荒驿问土所得、属炼丹门的土贡可在此各代一次灵草；抄经与签名土贡不入丹炉。</p>
        <div v-for="row in alchemy" :key="row.def.id" class="rounded border border-hairline px-2 py-1.5">
          <div class="flex items-center justify-between">
            <span class="min-w-0 truncate text-xs" :style="{ color: qualityByRank(row.def.quality).color }">
              {{ row.def.name }}
              <small class="text-ink/40">{{ row.def.quality }} 品</small>
              <span v-if="row.owned" class="ml-1 text-[10px] text-ink/45">存 {{ row.owned }}</span>
            </span>
            <span class="flex shrink-0 gap-1">
              <button class="btn btn-xs" :disabled="!row.gate.ok" @click="doCraft(row.def.id)">炼</button>
              <button v-if="row.owned" class="btn btn-xs" @click="doUse(row.def.id)">服</button>
            </span>
          </div>
          <div class="text-[10px] text-ink/45">
            {{ row.def.desc }}
            <span v-if="!row.gate.ok" class="ml-1 text-sunset-soft/70">· {{ row.gate.reason }}</span>
            <span v-if="row.def.recipe" class="ml-1 text-ink/35">(灵草 {{ row.def.recipe.herb }}<template v-if="alchemyTribute"> → {{ Math.max(0, row.def.recipe.herb - 1) }}</template> · 石 {{ row.def.recipe.stoneTier }} 阶)</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 炼器炉:灵材谱「炼器」一门的消耗出口。耗同阶矿石 + 灵石,锻出一件该阶装备 -->
    <section v-if="active === 'forge'" class="card" data-block="forge">
      <div class="flex items-center justify-between">
        <h3 class="card-title">炼器炉 · 锻器</h3>
        <span class="text-[10px] text-ink/40">耗同阶矿石与灵石 · 锻出一件该阶装备</span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/40">
        凡铁、云纹钢、星砂……灵田所出、历练所得,皆可入炉。矿石品阶定所锻装备之阶,成器品质照旧看脸。
      </p>
      <div v-if="forgeTributes.length" class="flex items-center gap-1.5 rounded border border-hairline bg-canvas/40 px-2 py-1" data-tribute-bar="forge">
        <span class="shrink-0 text-[10px] text-bronze-bright/80">土贡代矿</span>
        <button
          type="button"
          class="btn btn-xs flex min-w-0 flex-1 items-center justify-between gap-1 text-left"
          data-pick="forge_tribute"
          data-tribute-pick="forge"
          @click="openPick('forge_tribute')"
        >
          <span class="min-w-0 truncate">{{ forgeTributeName }}</span>
          <span class="shrink-0 text-[10px] text-ink/45">选择 ▾</span>
        </button>
        <span v-if="forgeTribute" class="shrink-0 text-[10px] text-breeze/80">本炉代 1 矿</span>
      </div>
      <p v-else class="text-[10px] leading-relaxed text-ink/35">尚无可用土贡 —— 荒驿问土所得、属炼器门的土贡可在此各代一次矿石；抄经与签名土贡不入器炉。</p>
      <InkEmpty
        v-if="!forgeRows.length"
        text="尚无矿石 —— 灵田产矿、历练拾得、坊市可购。"
        class="rounded border border-dashed border-hairline-strong"
      />
      <div v-else class="space-y-1">
        <div
          v-for="r in forgeRows" :key="r.id"
          class="rounded border border-hairline px-2 py-1.5"
          :data-forge-ore="r.id"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="min-w-0 truncate text-xs text-ink/80">
              {{ r.name }}
              <small class="text-ink/40">{{ r.rank }} 品</small>
              <span class="ml-1 text-[10px] text-ink/45">存 {{ r.owned }}</span>
            </span>
            <button
              class="btn btn-xs shrink-0"
              :disabled="!r.can"
              :data-forge-btn="r.id"
              :data-forge-ore-need="r.oreNeed"
              @click="doForge(r.id)"
            >锻造(矿 {{ r.oreNeed }} · 石 {{ fmtG(r.stoneCost) }})</button>
          </div>
          <div class="text-[10px] text-ink/45">
            可锻 {{ r.tier }} 阶装备
            <span v-if="r.tributeName" class="ml-1 text-breeze/80" data-forge-tribute="1">· 土贡「{{ r.tributeName }}」代 1 矿</span>
            <span v-if="r.gate" class="ml-1 text-sunset-soft/70">· {{ r.gate }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 炼丹炉(§9.5):单击 = 突破丹,长按 = 五行炼丹 -->
    <section v-if="active === 'furnace'" class="card" data-block="furnace">
      <div class="flex items-center justify-between">
        <h3 class="card-title">炼丹炉</h3>
        <span class="text-[10px] text-ink/40">单击炼突破丹 · 长按开五行炉</span>
      </div>
      <InkEmpty v-if="dong.lv('alchemy') <= 0" text="尚无丹炉 —— 先在上方把「炼丹炉」建起来。" class="rounded border border-dashed border-hairline-strong" />
      <template v-else>
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="btn btn-sm flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
            data-pick="breakthrough"
            @click="openPick('breakthrough')"
          >
            <span class="min-w-0 flex-1 truncate">{{ breakthroughName }}</span>
            <span class="shrink-0 text-[10px] text-ink/45">选择 ▾</span>
          </button>
          <button
            class="btn select-none btn-sm shrink-0"
            @pointerdown="furnaceDown"
            @pointerup="furnaceUp"
            @pointerleave="furnaceCancel"
            @pointercancel="furnaceCancel"
          >炉火</button>
        </div>
        <GuideLink legend="d_furnace" />

        <!-- 土贡入炉:只代一株通用灵草,具名灵材与灵石照价 -->
        <div v-if="alchemyTributes.length" class="flex items-center gap-1.5 rounded border border-hairline bg-canvas/40 px-2 py-1" data-tribute-bar="furnace">
          <span class="shrink-0 text-[10px] text-bronze-bright/80">土贡代料</span>
          <button
            type="button"
            class="btn btn-xs flex min-w-0 flex-1 items-center justify-between gap-1 text-left"
            data-pick="pill_tribute"
            data-tribute-pick="furnace"
            @click="openPick('pill_tribute')"
          >
            <span class="min-w-0 truncate">{{ alchemyTributeName }}</span>
            <span class="shrink-0 text-[10px] text-ink/45">选择 ▾</span>
          </button>
          <span v-if="alchemyTribute" class="shrink-0 text-[10px] text-breeze/80">代 1 株灵草</span>
        </div>
        <p v-else class="text-[10px] leading-relaxed text-ink/35">尚无可用土贡 —— 荒驿问土所得、属炼丹门的土贡可在此各代一次灵草；抄经与签名土贡不入丹炉。</p>

        <!-- 丹方详情(§9.5):功效 / 材料清单 / 门槛与出炉 / 成丹 -->
        <div v-if="breakthroughInfo" class="space-y-1.5 rounded border border-hairline bg-canvas/40 px-2 py-2" data-block="recipe-detail">
          <div class="flex items-center justify-between text-[11px]">
            <span class="text-sunset-soft">丹方详情 · {{ breakthroughInfo.name }}</span>
            <span class="text-ink/45">{{ breakthroughInfo.qualityName }} · 需境界 {{ breakthroughInfo.realm }}</span>
          </div>

          <!-- 功效:这炉丹真能给你什么 —— 直读 instant / buffId,与服用结算同一份数据 -->
          <div class="rounded border border-sunset/25 bg-sunset/5 px-1.5 py-1 text-[11px] leading-relaxed text-breeze/90" data-recipe-effect="1">
            <span class="text-ink/45">功效 </span>{{ breakthroughInfo.effectText }}
          </div>

          <!-- 所需材料:名称 / 规格 / 数量 / 获取途径 -->
          <div class="text-[10px] text-ink/45">所需材料</div>
          <div v-for="m in breakthroughInfo.mats" :key="m.name" class="space-y-0.5" data-mat="1">
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-ink/75">{{ m.name }}<small class="ml-1 text-ink/40">{{ m.spec }}</small></span>
              <span class="tnum text-ink/65">{{ m.amount }}</span>
            </div>
            <div class="text-[9px] text-ink/35">获取途径:{{ m.source }}</div>
          </div>

          <!-- 土贡代料:只在玩家手选后出现,说清代了哪一味、代的是什么 -->
          <div v-if="breakthroughInfo.fuelName" class="rounded border border-breeze/25 bg-breeze/5 px-1.5 py-1 text-[10px] leading-relaxed text-breeze/90" data-tribute-active="pill">
            本炉以土贡「{{ breakthroughInfo.fuelName }}」代 1 株通用灵草,具名灵材与灵石照价。
          </div>

          <!-- 门槛与出炉:配方制必成、无随机;材料一次扣清,成丹即时入囊 -->
          <div class="text-[10px] leading-relaxed text-ink/50">
            开炉需境界 ≥ {{ breakthroughInfo.realm }}、丹炉等次 ≥ {{ breakthroughInfo.furnaceLv }};校验通过即必成(无随机判定),材料一次扣清,成丹即时入囊。
          </div>
          <div class="text-[11px] text-ink/70">成丹:「{{ breakthroughInfo.name }}」×1({{ breakthroughInfo.qualityName }})</div>
        </div>
      </template>
    </section>

    <!-- 五行炼丹(§9.3):无丹方、药草按五行灵气配伍、相生相克提纯 -->
    <section v-if="active === 'furnace' && wuxingOpen" class="card" data-block="wuxing">
      <div class="flex items-center justify-between">
        <h3 class="card-title">五行炼丹</h3>
        <span class="tnum text-[10px] text-ink/40">本周服丹 <span :class="dong.pillTaken >= WEEKLY_PILL_LIMIT ? 'text-sunset-soft' : ''">{{ dong.pillTaken }}</span>/{{ WEEKLY_PILL_LIMIT }}</span>
      </div>
      <GuideLink legend="d_wuxing" />
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="btn btn-sm flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
          data-pick="wuxing"
          @click="openPick('wuxing')"
        >
          <span class="min-w-0 flex-1 truncate">{{ wxRecipeName }}</span>
          <span class="shrink-0 text-[10px] text-ink/45">选择 ▾</span>
        </button>
        <span class="tnum shrink-0 text-[10px] text-ink/50">纯度 {{ wxPurityText }}</span>
      </div>
      <div v-if="wxRecipe" class="space-y-1">
        <div v-for="(req, i) in wxRecipe.herbs" :key="i" class="flex items-center justify-between text-[10px]">
          <span class="text-ink/70">{{ req.wuxing }}方 <small class="text-ink/40">×{{ req.count }}</small></span>
          <span class="tnum text-ink/45">门槛纯度 {{ req.minPurity }}</span>
        </div>
        <div class="gx-rule" />
        <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-breeze/90">
          <span v-for="(v, k) in (wxPreview?.effect ?? {})" :key="k">{{ statLabel(k) }} {{ statValueText(k, v) }}</span>
          <span v-if="!wxPreview || !Object.keys(wxPreview.effect).length" class="text-ink/35">— 药草不足,尚不可配伍 —</span>
        </div>
        <div v-if="wxFailRate > 0" class="text-[10px] text-sunset-soft/80">不稳定丹 · 炼制失败率 {{ (wxFailRate * 100).toFixed(0) }}%(失败亦耗药)</div>
      </div>
      <div class="flex items-center gap-2">
        <button class="btn btn-sm" :disabled="!wxGate.ok" @click="doWuxingCook">出炉</button>
        <button class="btn btn-sm" :disabled="!wxOwned || dong.pillTaken >= WEEKLY_PILL_LIMIT" @click="doTakeWx">服用(存 {{ wxOwned }})</button>
        <span v-if="!wxGate.ok" class="text-[10px] text-sunset-soft/70">{{ wxGate.reason }}</span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/35">
        服丹按周记账,每周至多 {{ WEEKLY_PILL_LIMIT }} 次 —— 全局最重要的数值刹车,防百分比叠加失控。
      </p>
    </section>

    <!-- 灵圃(§9.2):地块网格 · 成熟倒计时 · 一键收种 · 灵叶加速。
         种植内核仍是 plantSeed / harvestPlot,此处只按地块格子重排同一份账,
         并借 store 的 readyPlots / harvestAll / plantAll / boostPlot 补上一键与加速。 -->
    <section v-if="active === 'field'" class="card" data-block="farm">
      <div class="flex items-center justify-between">
        <h3 class="card-title flex items-center gap-1.5">
          <GlyphIcon name="sprout" :size="14" /> 灵圃
        </h3>
        <span class="flex items-center gap-2 text-[10px] text-ink/40">
          <CountMeter :value="dong.plots.length" :max="PLOT_MAX" label="已开拓地块" />
          <span class="tnum">{{ SOIL_NAME }} <span :class="soilOwned ? 'text-breeze' : ''">{{ soilOwned }}</span></span>
        </span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/40">
        灵圃以地块计,需{{ SOIL_NAME }}开拓(出自奇遇「鼠年大吉」);药草按生长周期离线生长,成熟即可收获入行囊。
        种子 1–4 级在灵田/炼器阁买,5–9 级在药王谷买。
      </p>

      <!-- 一键收种:两枚钮的门槛与计数同源(ripeCount / emptyCount),收与种逐块回接同一个内核 -->
      <div class="flex flex-wrap items-center gap-2">
        <button class="btn btn-xs" data-lingpu-harvest-all="1" :disabled="ripeCount === 0" @click="doHarvestAll">
          一键收获({{ ripeCount }})
        </button>
        <button class="btn btn-xs" data-lingpu-plant-all="1" :disabled="emptyCount === 0 || !inv.materialCount(plantSeedId)" @click="doPlantAll">
          一键补种({{ emptyCount }})
        </button>
        <span class="tnum text-[10px] text-ink/45">已加速 {{ dong.boostCount }} 次</span>
      </div>

      <!-- 地块网格:每格一株,成熟倒计时按绝对时间戳推;成熟那格亮起,可直接收或拨快 -->
      <div v-if="farmPlots.length" class="grid grid-cols-3 gap-1.5" data-lingpu-grid="1">
        <div
          v-for="p in farmPlots" :key="p.index"
          class="rounded border px-1.5 py-1.5 text-center"
          :class="p.ripe ? 'border-breeze/50 bg-breeze/5'
            : p.seedId ? 'border-hairline bg-canvas-card/40' : 'border-dashed border-hairline-strong'"
          :data-lingpu-plot="p.index"
        >
          <template v-if="p.seedId">
            <div class="truncate text-[10px]" :class="p.ripe ? 'text-breeze' : 'text-ink/75'">{{ p.herbName }}</div>
            <div class="tnum text-[9px]" :class="p.ripe ? 'text-breeze' : 'text-ink/45'">
              {{ p.ripe ? '可收' : remainText(p.readyAt) }}
            </div>
            <div class="mt-1 h-1 overflow-hidden rounded bg-hairline">
              <div class="bar-fill h-full bg-sunset/60" :style="{ width: p.progress * 100 + '%' }" />
            </div>
            <div class="mt-1 flex justify-center">
              <button v-if="p.ripe" class="btn btn-xs" @click="doHarvest(p.index)">收</button>
              <button
                v-else class="btn btn-xs" data-lingpu-boost="1"
                :disabled="gnValue(res.spiritStone) < p.boostCost" @click="doBoost(p.index)"
              >
                <GlyphIcon name="leaf" :size="11" /> {{ p.boostCost }}
              </button>
            </div>
          </template>
          <template v-else>
            <GlyphIcon name="sprout" :size="16" class="text-ink/25" />
            <div class="text-[9px] text-ink/35">空置</div>
            <button class="btn btn-xs mt-1" :disabled="!inv.materialCount(plantSeedId)" @click="doPlant(p.index)">种</button>
          </template>
        </div>
      </div>
      <InkEmpty v-else :text="`尚无灵圃地块 —— 先以${SOIL_NAME}开拓一块。`" class="rounded border border-dashed border-hairline-strong" />

      <div class="flex flex-wrap items-center gap-2">
        <button class="btn btn-xs" :disabled="soilOwned < 1 || dong.plots.length >= PLOT_MAX" @click="doOpenPlot">开拓地块({{ SOIL_NAME }}×1)</button>
        <button class="btn btn-xs" @click="doExchangeSoil">奇遇兑换{{ SOIL_NAME }}({{ SOIL_EXCHANGE_STONE }} 灵石)</button>
      </div>
      <p class="text-[9px] leading-relaxed text-ink/35">
        <GlyphIcon name="leaf" :size="10" /> 灵叶照拂:灵石按药草品阶计价(每品 {{ PLOT_BOOST_STONE_PER_TIER }} 石),
        把该地块的成熟时刻往前拨 {{ PLOT_BOOST_SEC / 60 }} 分钟 —— 拨到此刻即止。
      </p>

      <div class="space-y-1 pt-1">
        <div class="gx-rule" />
        <div class="flex items-center gap-2 text-[10px]">
          <span class="shrink-0 text-ink/45">播种:</span>
          <button
            type="button"
            class="btn btn-sm flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
            data-pick="seed"
            @click="openPick('seed')"
          >
            <span class="min-w-0 flex-1 truncate">{{ plantSeedName }}</span>
            <span class="shrink-0 text-[10px] text-ink/45">选择 ▾</span>
          </button>
        </div>
        <div v-for="g in seedGroups" :key="g.src" class="space-y-1">
          <div class="text-[10px] text-ink/45">{{ g.label }}</div>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="s in g.items" :key="s.id"
              class="rounded border px-1.5 py-0.5 text-[10px] transition active:translate-y-px"
              :class="s.owned ? 'border-sunset/50 bg-sunset/5 text-sunset-soft' : 'border-hairline-strong text-ink/60'"
              data-seed="1" @click="openSeed(s.id)"
            >{{ s.name }} {{ s.cost }}石<small v-if="s.owned" class="ml-1 text-ink/40">存{{ s.owned }}</small></button>
          </div>
        </div>
        <p class="text-[9px] text-ink/35">点种子看用途与可入丹方,再决定买不买。</p>
      </div>

      <!-- 种子详情:先看用途,再选择购买 -->
      <Transition name="dialog">
        <div
          v-if="seedDetail"
          class="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4"
          data-seed-dialog="1" @click.self="closeSeed"
        >
          <div class="dialog-card card w-full max-w-xs">
            <div class="flex items-center justify-between">
              <h3 class="card-title">{{ seedDetail.seed.name }}</h3>
              <button class="btn btn-xs" data-close-seed="1" @click="closeSeed">关闭</button>
            </div>

            <div class="space-y-1 text-[11px] text-ink/70">
              <div class="flex justify-between"><span class="text-ink/45">品阶</span><span>{{ seedDetail.seed.tier }} 品</span></div>
              <div class="flex justify-between"><span class="text-ink/45">收成</span><span>{{ seedDetail.herb.name }} · {{ seedDetail.herb.wuxing }}行 · 纯度 {{ seedDetail.herb.basePurity }}</span></div>
              <div class="flex justify-between"><span class="text-ink/45">成熟</span><span>{{ seedDetail.growMin }} 分钟</span></div>
              <div class="flex justify-between"><span class="text-ink/45">持有</span><span>{{ seedDetail.owned }} 枚</span></div>
              <div class="flex justify-between"><span class="text-ink/45">单价</span><span class="text-sunset-soft">{{ seedDetail.seed.cost }} 灵石</span></div>
            </div>

            <div class="space-y-0.5 border-t border-hairline pt-1.5">
              <div class="text-[10px] text-ink/45">用途 · 可入 {{ seedDetail.pills.length }} 张丹方</div>
              <div class="text-[10px] leading-relaxed text-ink/60">{{ seedDetail.pills.join('、') }}</div>
              <p class="text-[9px] text-ink/35">配方按五行收药 —— 同一丹方可用不同草填,不必按一味去找。</p>
            </div>

            <button class="btn btn-primary w-full btn-sm" data-buy-seed="1" @click="buySeedFromDetail">
              购买 1 枚({{ seedDetail.seed.cost }} 灵石)
            </button>
          </div>
        </div>
      </Transition>
    </section>

    <section v-if="active === 'vein'" class="card">
      <div class="flex items-center justify-between">
        <h3 class="card-title">灵脉</h3>
        <span class="flex items-center gap-2 text-[10px] text-ink/50">
          <span>已投 <b class="tnum" :class="sVein.changed.value && 'value-flash'">{{ usedPoints }}</b></span>
          <CountMeter :value="usedPoints" :max="VEIN_TOTAL_CAPACITY" label="灵脉已投点数" />
          <span class="text-ink/40">主脉 {{ VEIN_MAIN_CAPACITY }} / 副脉 {{ VEIN_SIDE_CAP }}</span>
        </span>
      </div>
      <GuideLink legend="d_vein" />
      <div v-for="row in veinRows" :key="row.def.id" class="space-y-1">
        <div class="flex items-center justify-between text-sm">
          <span :class="row.isMain ? 'text-sunset-soft' : ''">
            {{ row.def.seal }} {{ row.def.name }}
            <span v-if="row.isMain" class="ml-1 text-[10px] text-ink/50">· 主脉</span>
            <CountMeter class="ml-1" :value="row.points" :max="row.cap" variant="bar" :tone="row.isMain ? 'bronze' : 'sky'" :label="`${row.def.name}已投`" />
          </span>
          <span class="flex gap-1">
            <button class="btn btn-xs" :disabled="row.room <= 0" @click="invest(row.def.id)">投一点</button>
            <button v-if="!row.isMain" class="btn btn-xs" @click="makeMain(row.def.id)">定为主脉</button>
          </span>
        </div>
        <div class="text-[10px] text-ink/40">{{ row.def.desc }}</div>
      </div>

      <!-- 脉纹:总点数的路标 —— 每爬过一档亮一档,全域生效;全亮仍要用满 100 点的取舍 -->
      <div class="space-y-1 pt-2">
        <div class="gx-rule" />
        <div v-for="r in patternRows" :key="r.at" class="flex items-center justify-between gap-2 text-[10px]">
          <span class="min-w-0 truncate" :class="r.unlocked ? 'text-breeze' : 'text-ink/40'">
            {{ r.unlocked ? '◆' : '◇' }} {{ r.name }}
            <small class="text-ink/35">{{ r.desc }} {{ r.reward }}</small>
          </span>
          <CountMeter class="shrink-0" :value="r.progress" :max="r.at" variant="bar" :tone="r.unlocked ? 'emerald' : 'bronze'" :label="`${r.name}进度`" />
        </div>
        <div v-if="allPatterns" class="text-[10px] text-sunset-soft">三纹皆通 —— 地脉已尽其力,再无一档可求。</div>
      </div>

      <!-- 共振:脉纹之外再一层 —— 奖励「组合」而非「总量」,两脉各自过线才算通气 -->
      <div class="space-y-1 pt-2">
        <div class="gx-rule" />
        <div class="text-[10px] text-ink/45">两脉各自点上 {{ VEIN_RESONANCE_AT }} 点,脉与脉还能通上一口气 ——</div>
        <div v-for="r in resonanceRows" :key="r.id" class="flex items-center justify-between gap-2 text-[10px]">
          <span class="min-w-0 truncate" :class="r.unlocked ? 'text-breeze' : 'text-ink/40'">
            {{ r.unlocked ? '◆' : '◇' }} {{ r.name }}
            <small class="text-ink/35">{{ r.desc }} {{ r.reward }}</small>
          </span>
          <CountMeter class="shrink-0" :value="r.progress" :max="VEIN_RESONANCE_AT" variant="bar" :tone="r.unlocked ? 'emerald' : 'bronze'" :label="`${r.name}共振进度`" />
        </div>
        <div v-if="allResonances" class="text-[10px] text-sunset-soft">六气皆通 —— 四条地脉彼此都成了全。</div>
      </div>

      <div class="text-[10px] text-ink/40">单点价 {{ fmtG(veinPointCost()) }} 灵石</div>
    </section>

    <!-- 洞天:域外一方小世界,开辟花灵石、安入府中给小额常驻词条(灵石的一条中后期出口) -->
    <DongtianPanel v-if="active === 'dongtian'" />

    <!-- 选择层(突破丹 / 五行丹方 / 播种种子共用一具):自底部升起,点选即落定并收起。
         遮罩点击空白即收回;门槛不足的项显式标因,点了只提示不落定。 -->
    <Transition name="sheet">
      <div
        v-if="picking"
        class="fixed inset-0 z-40 flex items-end justify-center bg-black/70"
        data-pick-sheet="1"
        @click.self="closePick"
      >
        <div class="sheet-card w-full rounded-t-xl border-t border-sunset/40 bg-canvas pb-[env(safe-area-inset-bottom)]">
          <div class="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
            <span class="text-xs text-sunset-soft">
              {{ pickTitle }}
              <small class="ml-1 text-ink/40">共 {{ pickOptions.length }} 项</small>
            </span>
            <button class="btn btn-xs" @click="closePick">收起 ▾</button>
          </div>

          <div class="max-h-[60dvh] space-y-1 overflow-y-auto overscroll-contain p-2.5">
            <p v-if="!pickOptions.length" class="py-4 text-center text-[11px] text-ink/35">暂无可选项。</p>

            <button
              v-for="(o, i) in pickOptions" :key="o.id"
              type="button"
              class="skill-card stagger-row flex w-full items-start gap-2 rounded border p-2 text-left"
              :class="o.selected
                ? 'skill-card-on border-sunset bg-sunset/10'
                : o.ok
                  ? 'border-hairline-strong bg-canvas-card/40 hover:border-sunset/70 hover:bg-hairline/50'
                  : 'border-hairline bg-canvas-card/20 opacity-70'"
              :style="{ animationDelay: `${i * 30}ms` }"
              :data-pick-option="o.id"
              @click="pickOption(o)"
            >
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-1.5">
                  <span class="truncate text-xs" :class="o.selected ? 'text-sunset-soft' : o.ok ? 'text-ink/90' : 'text-ink/50'">{{ o.name }}</span>
                  <span v-if="o.selected" class="shrink-0 rounded bg-sunset/20 px-1 text-[10px] text-sunset-soft">当前</span>
                </span>
                <span class="mt-0.5 block truncate text-[10px] text-ink/45">{{ o.sub }}</span>
                <span class="mt-0.5 block truncate text-[10px]" :class="o.ok ? 'text-breeze/80' : 'text-sunset-soft/75'">{{ o.note }}</span>
              </span>
              <GlyphIcon v-if="o.selected" name="check" :size="12" class="mt-0.5 shrink-0 text-sunset" />
            </button>
          </div>
        </div>
      </div>
    </Transition>
      </div>
    </template>
  </TabHub>
</template>
