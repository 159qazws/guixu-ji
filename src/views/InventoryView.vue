<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useInventory, enhanceDustCost, enhanceStoneCost } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { templateDef } from '@/data/equipment'
import { qualityByRank } from '@/data/qualities'
import { affixDef } from '@/data/affixes'
import { SLOTS, type SlotMeta } from '@/data/slots'
import { runEquipBest } from '@/core/equipBest'
import { equippablePower, enhancePlan, salvageCandidates } from '@/core/inventoryServices'
import { fmtG, pct } from '@/utils/format'
import { gn, gnValue } from '@/utils/gnum'
import { useEndgame } from '@/stores/endgame'
import { ARTIFACT_EFFECT_TEXT, artifactDef } from '@/data/artifacts'
import { statLabel, statValueText } from '@/utils/statFormat'
import ItemOps from '@/components/ItemOps.vue'
import QualityTag from '@/components/QualityTag.vue'
import ItemIconSlot from '@/components/ItemIconSlot.vue'
import GuideLink from '@/components/GuideLink.vue'
import GlyphIcon from '@/components/GlyphIcon.vue'
import ContentMotif from '@/components/ContentMotif.vue'
import { contentMotif } from '@/data/contentArt'
import CountMeter from '@/components/CountMeter.vue'
import InkEmpty from '@/components/InkEmpty.vue'
import { useSmoothNumber } from '@/composables/useSmoothNumber'
import { setDef, setProgressRows, SET_FULL_PIECES, type SetBonusTier } from '@/data/setBonuses'
import { heirloomCap } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'
import { GEM_DEFS, GEM_COMBINE_NEED, GEM_MAX_LEVEL, gemDef, gemFullName, gemValue, parseGemId } from '@/data/gems'
import { socketsOf } from '@/core/gems'
import { playSfx } from '@/core/sfx'
import type { EquipmentInstance } from '@/types'
import TabHub from '@/components/TabHub.vue'
import TreasureGrowthPanel from '@/components/TreasureGrowthPanel.vue'
import GubaoPanel from '@/components/GubaoPanel.vue'
import type { HubTab } from '@/components/tabHub'
import { materialDef, materialUseTarget, type MaterialUseTarget } from '@/data/materials'
import { SOIL_ID, SOIL_NAME, herbDef, seedDef } from '@/data/herbs'
import { PILLS } from '@/data/pills'

/**
 * 行囊按类别收进五个二级页签:道具 / 装备 / 法宝 / 材料 / 丹药。
 * 原先十余个区块平铺成一整屏,现按归属分页 —— 各区内容与账本原封不动,
 * 只是换了归属与承载。材料/丹药两页是持有的只读清单(认知见图鉴,炼制服用于洞府)。
 */
const TABS: HubTab[] = [
  { key: 'prop', label: '道具', icon: 'bag' },
  { key: 'gear', label: '装备', icon: 'weapon' },
  { key: 'artifact', label: '法宝', icon: 'talisman' },
  { key: 'gubao', label: '古宝', icon: 'gem' },
  { key: 'material', label: '材料', icon: 'leaf' },
  { key: 'pill', label: '丹药', icon: 'sprout' }
]

const inv = useInventory()
const res = useResources()
const ui = useUi()
const player = usePlayer()
const router = useRouter()

// 页眉四项资源:每秒都在涨,用 changed 驱动 value-flash 让「进账」被看见。
// 这里只借 useSmoothNumber 的变化信号,数字本身仍走 fmtG —— 大数滚动没有意义。
const sStone = useSmoothNumber(computed(() => gnValue(res.spiritStone)), { jumpAbove: 1e12 })
const sHerb = useSmoothNumber(computed(() => res.herb), { jumpAbove: 1e9 })
const sOre = useSmoothNumber(computed(() => res.ore), { jumpAbove: 1e9 })
const sDust = useSmoothNumber(computed(() => res.dust), { jumpAbove: 1e9 })

/** 当前穿着:槽位 → 器物(空槽为 undefined,界面要显式画出「空」) */
const worn = computed<Record<string, EquipmentInstance | undefined>>(() => {
  const map: Record<string, EquipmentInstance | undefined> = {}
  for (const s of SLOTS) {
    const uid = inv.equipped[s.id]
    if (uid) map[s.id] = inv.items.find((i) => i.uid === uid)
  }
  return map
})

const equippedCount = computed(() => Object.values(inv.equipped).filter(Boolean).length)

// ---------- 套装进度 ----------
/** 每套在身上凑了几件、2/4/6/8 四档亮没亮;未穿戴与传世库器件一律不计 */
const setRows = computed(() => setProgressRows(inv.equippedItems))
function setTierText(tier: SetBonusTier): string {
  return Object.entries(tier.mods)
    .map(([k, v]) => `${statLabel(k)} ${statValueText(k, v ?? 0)}`)
    .join(' · ')
}
/**
 * 套装之契不再常驻:空面板占高度,倒像是「必看的一页」。
 * 只有攒出雏形(身上有任意成套件)才冒出一条入口,点开才是弹窗。
 */
const hasSetSeed = computed(() => setRows.value.some((r) => r.count > 0))
const showSets = ref(false)
/** 入口上的一句小结:几套在手、单套最多凑了几件 */
const setDigest = computed(() => {
  const got = setRows.value.filter((r) => r.count > 0)
  return { sets: got.length, best: got.reduce((m, r) => Math.max(m, r.count), 0) }
})
/** ESC 也退出(自由退出的第三条路;遮罩与关闭钮已各有一条) */
function closeSetsOnEsc(e: KeyboardEvent) {
  if (e.key === 'Escape') showSets.value = false
}
watch(showSets, (on) => {
  if (on) window.addEventListener('keydown', closeSetsOnEsc)
  else window.removeEventListener('keydown', closeSetsOnEsc)
})
onBeforeUnmount(() => window.removeEventListener('keydown', closeSetsOnEsc))

// ---------- 传世库(封器入道) ----------
const heirloomCapNow = computed(() => heirloomCap(player.reincarnation.count))
function takeBackHeirloom(uid: string) {
  const r = inv.retrieveHeirloom(uid)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast('传世器件已取回行囊', 'good')
}

/** 行囊:未穿着的,按槽位分类 */
const spare = computed(() => inv.items.filter((i) => !Object.values(inv.equipped).includes(i.uid)))
const groups = computed(() =>
  SLOTS
    .map((s) => ({ meta: s, items: spare.value.filter((i) => templateDef(i.templateId).slot === s.id) }))
    .filter((g) => g.items.length > 0)
)
const activeGroup = ref('')

/**
 * 行囊默认只摊开**一组**,其余按类收起。
 *
 * 实测:43 件装备分在 6 个槽位组里,每组各列 4 件 → 这一节仍有 1618px,
 * 进背包要先滚过两屏。既然顶上已有分类筛选,默认就该只展开一类 ——
 * 想看别的点一下就行,不必让整页为「全都给你看」付高度。
 */
const PREVIEW_PER_GROUP = 4
const expandedGroups = ref<Record<string, boolean>>({})
/** 默认展开第一组(通常是兵器),其余收起 */
const openGroup = computed(() => activeGroup.value || (groups.value[0]?.meta.id ?? ''))
function shownItems(g: { meta: { id: string }; items: EquipmentInstance[] }): EquipmentInstance[] {
  if (activeGroup.value) return g.items          // 已按类筛选:只这一类,全列
  if (g.meta.id !== openGroup.value) return []   // 未选类:只展开默认那一组
  return expandedGroups.value[g.meta.id] ? g.items : g.items.slice(0, PREVIEW_PER_GROUP)
}
function toggleGroup(id: string) {
  expandedGroups.value = { ...expandedGroups.value, [id]: !expandedGroups.value[id] }
}

// ---------- 法宝 ----------
const eg = useEndgame()

/** 已得的法宝 + 是否在佩:顺序按品级降序,好货在前 */
const artifactRows = computed(() =>
  eg.artifacts
    .map((id) => artifactDef(id))
    .filter((d): d is NonNullable<typeof d> => d !== undefined)
    .sort((a, b) => b.quality - a.quality)
    .map((def) => ({ def, equipped: eg.equippedArtifacts.includes(def.id) }))
)

function equipArtifact(id: string) {
  const r = eg.equipArtifact(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast(`法宝「${artifactDef(id)?.name ?? ''}」已佩`, 'good')
}

function unequipArtifact(id: string) {
  eg.unequipArtifact(id)
  ui.toast('已卸下法宝', 'info')
}

// ---------- 强化 / 重铸 / 上锁 ----------
//
// 这套服务的逻辑全在 stores/inventory 与 core/inventoryServices 里,
// 但视图层此前**零引用** —— 器灵尘在中前期也没有出口(只有 major≥9 的天道熔炉)。
// 这里把入口补上。

/** 已穿的那件若正被展开,单独取出来给强化面板用 —— 它不在行囊里,得自己找 */
const wornDetail = computed<EquipmentInstance | undefined>(() => {
  if (!detailUid.value) return undefined
  const item = inv.items.find((i) => i.uid === detailUid.value)
  if (!item) return undefined
  return Object.values(inv.equipped).includes(item.uid) ? item : undefined
})

/** 当前展开详情的器物(一次只开一件,免得整页又变长)。
 *  已穿装备与行囊共用这一个 uid —— 点身上那件就直接开它的强化面板,
 *  不必再让玩家去行囊里翻同一件(穿着的那件根本不在行囊里,翻也翻不到)。 */
const detailUid = ref('')

function toggleDetail(uid: string) {
  detailUid.value = detailUid.value === uid ? '' : uid
}

function equipIt(uid: string) {
  if (inv.equip(uid)) ui.toast('已换装', 'good')
  else ui.toast('境界不足,无法穿戴此器', 'bad')
}
/** 该件是否可穿戴(向下兼容:所需境界 ≤ 当前境界) */
function canWear(item: { templateId: string }): boolean {
  return templateDef(item.templateId).tier <= player.major + 1
}
function unequip(slot: SlotMeta) {
  inv.unequip(slot.id)
}
function bestGear() {
  runEquipBest()
}

// ---------- 一键强化:先预览,再确认 ----------

/** 预览面板是否展开 */
const enhanceOpen = ref(false)

/**
 * 强化计划 —— 预览与执行**算同一个函数**(与一键销毁同一纪律)。
 * 实时重算:器灵尘一变,能强几件立刻跟着变。
 *
 * 注意 `enhancePlan` 会**按顺序模拟扣减**:第 1 件强完余量就少了,
 * 可能撑不到第 2 件。所以预览里的「共耗尘」是真实的递减结果,不是各件独立求和。
 */
const enhancePlanView = computed(() =>
  enhancePlan(inv.equippedItems, { dust: res.dust, stone: gnValue(res.spiritStone) }, {
    dust: enhanceDustCost,
    stone: enhanceStoneCost
  })
)

/** 实际能强几件(供按钮文案与禁用态) */
const enhanceCount = computed(() => enhancePlanView.value.count)

function openEnhance() {
  if (!enhanceCount.value) { ui.toast('没有可强化的已穿装备', 'info'); return }
  enhanceOpen.value = true
}

function doEnhanceAll() {
  const plan = enhancePlanView.value
  if (!plan.count) { enhanceOpen.value = false; return }
  const r = inv.enhanceMany()
  if (r.count > 0) {
    const stoneTxt = r.stone > 0 ? ' · 灵石 ' + fmtG({ m: r.stone, e: 0 }) : ''
    ui.toast(`强化 ${r.count} 件,耗器灵尘 ${r.dust}${stoneTxt}`, 'good')
  } else if (r.stoppedBy) {
    ui.toast(r.stoppedBy, 'bad')
  }
  enhanceOpen.value = false
}

// ---------- 一键销毁:先预览,再确认 ----------

/** 预览面板是否展开(销毁不可逆,不点两下不执行) */
const salvageOpen = ref(false)
/**
 * 口径:「全部未装备」(默认) / 「智能保留」。
 * 点「一键销毁」就是要清空行囊 —— 默认全拆,而不是替玩家挑三拣四;
 * 想留一手的(品质达线/有投入/最强备用件)再切到智能保留。
 */
const salvageAll = ref(true)
/** 智能保留档内部:每槽位保留最强的一件 */
const keepBestPerSlot = ref(true)
/** 智能保留档内部:连强化过的也拆(默认关:拆了只返还八成投入) */
const includeInvested = ref(false)

/**
 * 销毁计划 —— 预览与执行**算的是同一个函数**,所以「看到的」就是「会拆的」。
 * 实时重算:改开关立刻反映到件数与返还上。
 * 两档都恒护「已装备」与「已上锁」—— 前者是题面,后者是玩家亲手划的线。
 */
const salvagePlan = computed(() =>
  salvageCandidates(inv.items.filter((i) => !i.sealed), Object.values(inv.equipped).filter(Boolean),
    salvageAll.value
      ? { includeAll: true }
      : { keepBestPerSlot: keepBestPerSlot.value, includeInvested: includeInvested.value })
)

/** 行囊里可被考虑的数量(用于按钮文案) */
const salvageTargets = computed(() => salvagePlan.value.targets)

/** 预览里的灵石是个普通数字,格式化前先包成 GNum */
function gnOf(n: number) { return gn(n) }

function openSalvage() {
  if (!salvageTargets.value.length) { ui.toast('没有可销毁的器物', 'info'); return }
  salvageOpen.value = true
}

function doSalvage() {
  const plan = salvagePlan.value
  if (!plan.targets.length) { salvageOpen.value = false; return }
  const r = inv.salvageMany(plan.targets.map((t) => t.uid))
  if (r.dust > 0) res.addDust(r.dust)
  if (gnValue(r.stone) > 0) res.addStone(r.stone)
  const stoneTxt = gnValue(r.stone) > 0 ? ' · 灵石 ' + fmtG(r.stone) : ''
  ui.toast(`销毁 ${r.count} 件,得器灵尘 ${r.dust}${stoneTxt}`, 'info')
  salvageOpen.value = false
  detailUid.value = ''
}

/** 该件是否比身上那件更强(行囊里标「可提升」) */
function isUpgrade(it: EquipmentInstance): boolean {
  const uid = inv.equipped[templateDef(it.templateId).slot]
  const cur = uid ? inv.items.find((i) => i.uid === uid) : undefined
  return !cur || equippablePower(it) > equippablePower(cur)
}

// ---------- 宝石袋 ----------
/** 持有的宝石按品种 → 重数摊开(没有的重数不列),供宝石区逐行合成 */
const gemRows = computed(() => {
  const rows: { id: string; defId: string; level: number; n: number }[] = []
  for (const def of GEM_DEFS) {
    for (let level = 1; level <= GEM_MAX_LEVEL; level++) {
      const id = `${def.id}_lvl${level}`
      const n = inv.gems[id] ?? 0
      if (n > 0) rows.push({ id, defId: def.id, level, n })
    }
  }
  return rows
})
const gemTotal = computed(() => gemRows.value.reduce((a, r) => a + r.n, 0))

function gemText(id: string): string {
  const p = parseGemId(id)
  if (!p) return ''
  const def = gemDef(p.defId)!
  return `${statLabel(def.key)} ${statValueText(def.key, gemValue(def, p.level))}`
}

/** 三合一:材料够才亮;五重已到顶,只显文案 */
function doCombine(id: string) {
  const r = inv.combineGem(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else { ui.toast(`合成 ${gemFullName(r.out!)}`, 'good'); playSfx('marketDeal') }
}

// ---------- 材料 / 丹药(只读持有清单) ----------
/** 持有的灵材 / 药草 / 种子 / 灵土,按品阶降序。名称优先取灵材表,其次药草/种子。
 *  targets:该味灵材「拿去哪儿用」的去向(唯映射见 data/materials),界面据此给「前往」。 */
const materialRows = computed(() =>
  Object.entries(inv.materials)
    .map(([id, n]) => {
      const m = materialDef(id)
      const s = seedDef(id)
      const h = herbDef(id)
      const name = m?.name ?? s?.name ?? h?.name ?? (id === SOIL_ID ? SOIL_NAME : id)
      const rank = m?.rank ?? s?.tier ?? h?.tier ?? 0
      const desc = m?.desc ?? (h ? `五行·${h.wuxing}` : s ? '种子' : id === SOIL_ID ? '开拓灵田所需' : '')
      const use = m?.use ?? ''
      return { id, n, name, rank, desc, use, target: use ? materialUseTarget(use) as MaterialUseTarget | undefined : undefined }
    })
    .sort((a, b) => b.rank - a.rank)
)

/** 持有的丹药,按品阶降序(炼制与服用在洞府·丹房) */
const pillRows = computed(() =>
  Object.entries(inv.pills)
    .map(([id, n]) => ({ id, n, def: PILLS.find((p) => p.id === id)! }))
    .filter((r) => !!r.def)
    .sort((a, b) => b.def.quality - a.def.quality)
)

/** 灵材「前往」:路名与页签口径全在 data/materials 的唯映射里,此处只递一次跳转 */
function goUseTarget(use: string) {
  const t = materialUseTarget(use)
  if (!t) return
  playSfx('click')
  router.push({ name: t.to.name, query: t.to.query })
}

/** 丹药「去丹房」:炼制与服用都在洞府·丹房 */
function goAlchemy() {
  playSfx('click')
  router.push({ name: 'dongfu', query: { tab: 'alchemy' } })
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex justify-between font-mono text-xs text-mute">
      <span class="tnum">灵石 <span :class="sStone.changed.value && 'value-flash'">{{ fmtG(res.spiritStone) }}</span></span>
      <span class="tnum">灵草 <span :class="sHerb.changed.value && 'value-flash'">{{ res.herb }}</span> · 矿石 <span :class="sOre.changed.value && 'value-flash'">{{ res.ore }}</span> · 器灵尘 <span :class="sDust.changed.value && 'value-flash'">{{ res.dust }}</span></span>
    </div>

    <!-- 页签把十余区块按类别分开:道具 / 装备 / 法宝 / 材料 / 丹药。
         默认落在「装备」(日常最常打理的一页),而非排首的道具。 -->
    <TabHub :tabs="TABS" initial="gear" sync>
      <template #default="{ active }">

    <!-- 1 装备栏:按八个槽位排,空槽显式画出「空」而不是整行消失 -->
    <section v-if="active === 'gear'" data-block="gear-slots" class="card">
      <div class="flex items-center justify-between">
        <h3 class="card-title">装备栏</h3>
        <CountMeter :value="equippedCount" :max="SLOTS.length" label="装备栏已着" />
      </div>

      <div class="grid grid-cols-2 gap-1.5">
        <div
          v-for="s in SLOTS" :key="s.id"
          class="gx-item"
          :class="worn[s.id] ? 'is-on' : 'is-empty'"
        >
          <div class="flex items-center justify-between">
            <span class="inline-flex items-center text-[10px] text-mute"><GlyphIcon :name="s.id" :size="12" class="mr-1" />{{ s.name }}</span>
            <button v-if="worn[s.id]" class="btn btn-ghost btn-xs" @click="unequip(s)">脱下</button>
          </div>
          <template v-if="worn[s.id]">
            <!-- 点身上这件 = 开它的强化/重铸面板。强化要花尘,尘只在历练里来,
                 所以玩家最想强化的恰恰是「正在穿的那件」,入口该在这儿。 -->
            <button class="block w-full text-left transition active:opacity-70" @click="toggleDetail(worn[s.id]!.uid)">
              <div class="flex items-start gap-1.5">
                <ItemIconSlot :icon="s.id" :rank="worn[s.id]!.qualityRank" :locked="worn[s.id]!.sealed" />
                <div class="min-w-0 grow">
                  <div class="truncate text-xs" :style="{ color: qualityByRank(worn[s.id]!.qualityRank).color }">
                    <span v-if="worn[s.id]!.sealed" class="mr-0.5 text-[10px] text-sunset-soft">封</span>
                    {{ templateDef(worn[s.id]!.templateId).name }}
                    <span v-if="(worn[s.id]!.invested?.times ?? 0) > 0" class="ml-1 font-mono text-[10px] text-breeze">+{{ worn[s.id]!.invested!.times }}</span>
                  </div>
                  <div class="flex flex-wrap items-center gap-x-1 text-[10px] text-mute">
                    <QualityTag :rank="worn[s.id]!.qualityRank" :sign="worn[s.id]!.sign" />
                    <span v-if="setDef(worn[s.id]!.setId)" :style="{ color: setDef(worn[s.id]!.setId)!.color }">· {{ setDef(worn[s.id]!.setId)!.name }}</span>
                    <span>攻{{ worn[s.id]!.attack }} 防{{ worn[s.id]!.defense }} 血{{ worn[s.id]!.maxHp }}</span>
                  </div>
                </div>
              </div>
              <div v-if="worn[s.id]!.affixes.length" class="truncate text-[10px] text-sunset-soft/80">
                <span v-for="af in worn[s.id]!.affixes" :key="af.affixId" class="mr-1">{{ affixDef(af.affixId).name }}+{{ af.value }}</span>
              </div>
              <!-- 孔位简显:●=已嵌(悬停看石名),○=空孔;点击进详情嵌拆 -->
              <div v-if="socketsOf(worn[s.id]!).length" class="text-[10px] leading-tight" :title="socketsOf(worn[s.id]!).map((g) => g ? gemFullName(g) : '空孔').join(' · ')">
                <span v-for="(g, gi) in socketsOf(worn[s.id]!)" :key="gi" :class="g ? 'text-sunset-soft' : 'text-mute'">{{ g ? '●' : '○' }}</span>
              </div>
              <div v-if="detailUid !== worn[s.id]!.uid" class="text-[10px] text-mute">点此强化 ▸</div>
            </button>
          </template>
          <p v-else class="text-[10px] leading-relaxed text-mute">空 · {{ s.hint }}</p>
        </div>
      </div>

      <!-- 强化面板:点身上那件也落在这里,与行囊里共用同一套 -->
      <div v-if="wornDetail" class="gx-inset space-y-1.5" data-item-detail="1" data-worn-detail="1">
        <div class="flex items-baseline justify-between">
          <span class="truncate text-xs" :style="{ color: qualityByRank(wornDetail.qualityRank).color }">
            {{ templateDef(wornDetail.templateId).name }}
            <small class="text-mute">· 着</small>
          </span>
          <button class="btn btn-ghost btn-xs" @click="detailUid = ''">收起</button>
        </div>
        <ItemOps :item="wornDetail" />
      </div>
    </section>

    <!-- 套装之契:不再常驻。攒出雏形(身上有任意成套件)才冒出一条入口,
         点开是弹窗 —— 随时可看、关闭钮/点遮罩/ESC 皆可自由退出。 -->
    <section v-if="active === 'gear' && hasSetSeed" class="card" data-block="set-bonuses">
      <button
        class="flex w-full items-center justify-between transition active:opacity-70"
        data-open-sets="1"
        @click="showSets = true"
      >
        <span class="text-xs text-ink">套装之契</span>
        <span class="font-mono text-[10px] text-mute">
          已集 {{ setDigest.sets }} 套 · 最多 {{ setDigest.best }}/{{ SET_FULL_PIECES }}
          <span class="ml-1 text-ink">查看 ▸</span>
        </span>
      </button>
    </section>

    <Transition name="dialog">
      <div
        v-if="showSets"
        class="fixed inset-0 z-40 flex items-center justify-center bg-canvas/85 p-4"
        data-sets-dialog="1"
        @click.self="showSets = false"
      >
        <div class="dialog-card card max-h-[80vh] w-full max-w-sm overflow-y-auto">
          <div class="flex items-center justify-between">
            <h3 class="card-title">套装之契 / SET</h3>
            <button class="btn btn-xs" data-close-sets="1" @click="showSets = false">关闭</button>
          </div>
          <div
            v-for="row in setRows" :key="row.def.id"
            class="gx-item gx-item--row space-y-1"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs" :style="{ color: row.def.color }">{{ row.def.name }}</span>
              <CountMeter :value="Math.min(row.count, SET_FULL_PIECES)" :max="SET_FULL_PIECES" label="套装已集" />
            </div>
            <p class="text-[10px] text-mute">{{ row.def.lore }}</p>
            <div class="flex flex-wrap gap-x-2">
              <span
                v-for="(tier, ti) in row.def.tiers" :key="ti"
                class="font-mono text-[10px]"
                :class="row.tierActive[ti] ? '' : 'text-mute'"
                :style="row.tierActive[ti] ? { color: row.def.color } : {}"
              >{{ tier.need }}件 · {{ setTierText(tier) }}</span>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 传世库:封器入道跨世保住的器件,取回进背包、不扣费;传世件本身不能再封 -->
    <section v-if="active === 'gear' && inv.heirlooms.length" class="card" data-block="heirlooms">
      <div class="flex items-center justify-between">
        <h3 class="text-xs text-ink">传世器件</h3>
        <span class="font-mono text-[10px] text-mute">封器入道 · 库位上限 {{ heirloomCapNow }}</span>
      </div>
      <GuideLink legend="heirloom" />
      <div
        v-for="h in inv.heirlooms" :key="h.uid"
        class="gx-item gx-item--row is-legend flex items-center gap-2"
      >
        <span class="min-w-0 grow truncate text-xs" :style="{ color: qualityByRank(h.qualityRank).color }">
          <GlyphIcon name="seal" :size="11" class="mr-0.5 text-sunset-soft" label="已封印" />
          {{ templateDef(h.templateId).name }}
          <QualityTag class="ml-1" :rank="h.qualityRank" :sign="h.sign" />
          <small v-if="setDef(h.setId)" :style="{ color: setDef(h.setId)!.color }"> · {{ setDef(h.setId)!.name }}</small>
        </span>
        <button class="btn shrink-0 btn-xs" @click="takeBackHeirloom(h.uid)">取回</button>
      </div>
    </section>

    <!-- 2 一键装备 / 一键销毁 -->
    <section v-if="active === 'gear'" class="card">
      <button class="btn btn-primary btn-block" @click="bestGear">一键装备(每槽位取更优)</button>
      <GuideLink legend="bestgear" />
    </section>

    <!-- 一键强化:只强**已穿**的装备 —— 身上的才是战力,行囊里的备用件等换上去再说 -->
    <section v-if="active === 'gear'" class="card" data-block="bulk-enhance">
      <button
        class="btn btn-primary btn-block"
        :disabled="!enhanceCount"
        data-open-enhance="1"
        @click="openEnhance"
      >一键强化已穿装备({{ enhanceCount }} 件)</button>
      <GuideLink legend="enhance" />

      <!-- 预览:逐件列清耗多少、够不够,再决定 -->
      <div v-if="enhanceOpen" class="space-y-2 pt-2" data-enhance-preview="1">
        <div class="gx-rule" />
        <div class="flex items-center justify-between">
          <span class="card-title">强化预览 / PREVIEW</span>
          <button class="btn btn-ghost btn-xs" @click="enhanceOpen = false">收起</button>
        </div>

        <div class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px]">
          <span class="text-sunset-soft">可强 {{ enhanceCount }} 件</span>
          <span class="text-mute">共耗 器灵尘 {{ enhancePlanView.totalDust }}</span>
          <span v-if="enhancePlanView.totalStone > 0" class="text-mute">
            灵石 {{ fmtG(gn(enhancePlanView.totalStone)) }}
          </span>
          <span class="text-mute">余 尘 {{ enhancePlanView.leftDust }}</span>
        </div>

        <div v-for="s in enhancePlanView.steps" :key="s.item.uid" class="flex justify-between gap-2 text-[10px]" data-enhance-step="1">
          <span class="min-w-0 truncate" :style="{ color: qualityByRank(s.item.qualityRank).color }">
            {{ templateDef(s.item.templateId).name }}
            <small class="text-mute">第 {{ s.step }} 次</small>
          </span>
          <span v-if="s.affordable" class="tnum shrink-0 font-mono text-mute">
            尘 {{ s.dustCost }} · 灵石 {{ fmtG(s.stoneCost) }}
          </span>
          <span v-else class="shrink-0 text-sunset-soft">{{ s.reason }}</span>
        </div>

        <div class="flex gap-2">
          <button
            class="btn btn-primary btn-sm flex-1"
            :disabled="!enhanceCount"
            data-confirm-enhance="1"
            @click="doEnhanceAll"
          >确认强化 {{ enhanceCount }} 件</button>
          <button class="btn btn-sm" @click="enhanceOpen = false">取消</button>
        </div>
      </div>
    </section>

    <!-- 一键销毁:行囊一多就点不过来。销毁不可逆,所以先给预览再让人确认 -->
    <section v-if="active === 'gear'" class="card" data-block="bulk-salvage">
      <button
        class="btn btn-danger btn-block"
        :disabled="!salvageTargets.length"
        data-open-salvage="1"
        @click="openSalvage"
      >一键销毁未装备({{ salvageTargets.length }} 件)</button>
      <GuideLink legend="salvage" />

      <!-- 预览:先看清「拆哪些、留哪些、为什么」,再决定 -->
      <div v-if="salvageOpen" class="space-y-2 pt-2" data-salvage-preview="1">
        <div class="gx-rule" />
        <div class="flex items-center justify-between">
          <span class="card-title">销毁预览 / SALVAGE</span>
          <button class="btn btn-ghost btn-xs" @click="salvageOpen = false">收起</button>
        </div>

        <div class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px]">
          <span class="text-sunset-soft">将销毁 {{ salvageTargets.length }} 件</span>
          <span class="text-breeze">将保留 {{ salvagePlan.kept.length }} 件</span>
          <span class="text-sunset-soft/80">
            返还 器灵尘 {{ salvagePlan.refund.dust }}
            <template v-if="salvagePlan.refund.stone > 0"> · 灵石 {{ fmtG(gnOf(salvagePlan.refund.stone)) }}</template>
          </span>
        </div>

        <!-- 口径二选一:默认「全部未装备」—— 点一键销毁就是要清空行囊,不是听我们挑三拣四 -->
        <div class="space-y-1.5">
          <div class="hub-tabs">
            <button
              class="hub-tab"
              role="tab"
              :aria-selected="salvageAll"
              data-mode-all="1" @click="salvageAll = true"
            >全部未装备</button>
            <button
              class="hub-tab"
              role="tab"
              :aria-selected="!salvageAll"
              data-mode-smart="1" @click="salvageAll = false"
            >智能保留</button>
          </div>
          <p class="gx-note">
            {{ salvageAll
              ? '未装备的一律拆,不再替你判断「值不值得留」;要留的先上锁。'
              : '只拆杂鱼:品质达线(≥3 品)、有强化投入、词条近满、含稀有词条、本槽位最强备用件一律保留。' }}
          </p>
          <template v-if="!salvageAll">
            <label class="flex items-start gap-1.5 text-[10px] text-mute">
              <input v-model="keepBestPerSlot" type="checkbox" class="mt-0.5 accent-sunset" data-toggle-keepbest="1">
              <span>每槽位保留最强的一件(免得把当前最好的备用件也拆了)</span>
            </label>
            <label class="flex items-start gap-1.5 text-[10px] text-mute">
              <input v-model="includeInvested" type="checkbox" class="mt-0.5 accent-sunset" data-toggle-invested="1">
              <span :class="includeInvested ? 'text-sunset-soft' : ''">
                连强化过的也拆
                <template v-if="includeInvested"> —— 注意:强化投入只返还八成,等于亏掉两成</template>
              </span>
            </label>
          </template>
        </div>

        <!-- 确认条提到明细之前:52 件的清单要滚很久,按钮不该埋在尽头 -->
        <div class="flex gap-2">
          <button
            class="btn btn-danger btn-sm flex-1"
            :disabled="!salvageTargets.length"
            data-confirm-salvage="1"
            @click="doSalvage"
          >确认销毁 {{ salvageTargets.length }} 件</button>
          <button class="btn btn-sm" @click="salvageOpen = false">取消</button>
        </div>

        <!-- 拆哪些 -->
        <div v-if="salvageTargets.length" class="space-y-0.5">
          <div class="text-[10px] text-mute">即将销毁</div>
          <div v-for="it in salvageTargets" :key="it.uid" class="flex justify-between text-[10px]">
            <span class="truncate" :style="{ color: qualityByRank(it.qualityRank).color }">
              {{ templateDef(it.templateId).name }}
              <QualityTag class="ml-1" :rank="it.qualityRank" :sign="it.sign" />
            </span>
            <span class="tnum shrink-0 font-mono text-mute">战力 {{ Math.round(equippablePower(it)) }}</span>
          </div>
        </div>
        <p v-else class="gx-note">没有可销毁的器物。</p>

        <!-- 留哪些、为什么 —— 让玩家看懂不是「随便留下」 -->
        <div v-if="salvagePlan.kept.length" class="space-y-0.5">
          <div class="text-[10px] text-mute">保留(及理由)</div>
          <div v-for="k in salvagePlan.kept.slice(0, 8)" :key="k.item.uid" class="flex justify-between gap-2 text-[10px]">
            <span class="truncate text-body">{{ templateDef(k.item.templateId).name }}</span>
            <span class="shrink-0 text-mute">{{ k.reason }}</span>
          </div>
          <div v-if="salvagePlan.kept.length > 8" class="text-[10px] text-mute">
            另有 {{ salvagePlan.kept.length - 8 }} 件未列出
          </div>
        </div>

      </div>
    </section>

    <!-- 品阶色阶原先在此排一整条;现归入指引「图例」栏,原处只留一行入口 -->
    <GuideLink v-if="active === 'gear'" legend="quality" />

    <!-- 法宝:独立于装备的一层。三槽位,论「主动效果」而非纯数值 -->
    <section v-if="active === 'artifact'" class="card" data-block="artifacts">
      <div class="flex items-center justify-between">
        <h3 class="card-title">法宝({{ eg.artifacts.length }})</h3>
        <span class="font-mono text-[10px] text-mute">可佩三件 · 已佩 {{ eg.equippedArtifacts.length }}/3</span>
      </div>
      <GuideLink legend="artifact" />

      <InkEmpty v-if="!eg.artifacts.length" text="尚无法宝 —— 击败各地首领,或可在其身上夺得。" class="gx-empty" />

      <div v-for="a in artifactRows" :key="a.def.id" class="gx-item space-y-1"
           :class="a.equipped ? 'is-on' : ''"
           data-artifact="1">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1.5">
            <span
              v-if="contentMotif('artifact', a.def.id)"
              class="grid h-6 w-6 shrink-0 place-items-center rounded border border-hairline bg-canvas"
              :style="{ color: qualityByRank(a.def.quality).color }"
            >
              <ContentMotif :name="contentMotif('artifact', a.def.id)!" :size="16" />
            </span>
            <span class="min-w-0 truncate text-sm" :style="{ color: qualityByRank(a.def.quality).color }">
              {{ a.def.name }}
              <QualityTag class="ml-1" :rank="a.def.quality" />
              <span v-if="a.equipped" class="ml-1 text-[10px] text-sunset-soft">· 已佩</span>
            </span>
          </div>
          <button class="btn shrink-0 btn-xs"
                  :disabled="a.equipped && false"
                  @click="a.equipped ? unequipArtifact(a.def.id) : equipArtifact(a.def.id)">
            {{ a.equipped ? '卸下' : '佩上' }}
          </button>
        </div>
        <div class="text-[10px] text-mute">{{ a.def.desc }}</div>
        <div class="flex flex-wrap gap-x-2 text-[10px]">
          <span class="text-sunset-soft">主动「{{ a.def.active.name }}」每 {{ a.def.active.interval }} 回合 {{ ARTIFACT_EFFECT_TEXT[a.def.active.effect] }}</span>
          <span class="text-mute">强度 {{ pct(a.def.active.power, 0) }}</span>
        </div>
        <div class="flex flex-wrap gap-x-2 text-[10px] text-mute">
          <span v-for="(v, k) in a.def.passive" :key="k">被动 {{ statLabel(String(k)) }} {{ statValueText(String(k), v as number) }}</span>
        </div>
        <div v-if="a.equipped" class="text-[10px] text-mute">{{ a.def.active.desc }}</div>
      </div>
    </section>

    <!-- 法宝成长(§6.2–6.5):核心法宝(法宝主技能)的养成 —— 等级 / 灌魔 / 配件 / 秘籍 / 血练 -->
    <TreasureGrowthPanel v-if="active === 'artifact'" />

    <!-- 古宝:上古遗物 —— 收集 / 供奉 / 养炼 / 套装(与装备套装、法宝各成一层) -->
    <GubaoPanel v-if="active === 'gubao'" />

    <!-- 宝石:胜战拾得原石,同级三合一;在中品以上器件的孔位里镶嵌(ItemOps) -->
    <section v-if="active === 'prop'" class="card" data-block="gems">
      <div class="flex items-center justify-between">
        <h3 class="card-title">宝石({{ gemTotal }})</h3>
        <span class="font-mono text-[10px] text-mute">同级 {{ GEM_COMBINE_NEED }} 合 1 · 五重为顶</span>
      </div>
      <GuideLink legend="gem" />
      <div v-if="!gemRows.length" class="gx-empty">
        囊中无石 —— 胜战偶得原石,首领更可能带出二重石。
      </div>
      <div v-for="g in gemRows" :key="g.id" class="gx-item gx-item--row flex items-center gap-2">
        <span
          v-if="contentMotif('gem', g.defId)"
          class="grid h-6 w-6 shrink-0 place-items-center rounded border border-hairline bg-canvas text-breeze"
        >
          <ContentMotif :name="contentMotif('gem', g.defId)!" :size="16" />
        </span>
        <span class="w-24 shrink-0 truncate text-xs text-sunset-soft">{{ gemFullName(g.id) }}</span>
        <span class="min-w-0 grow truncate text-[10px] text-mute">{{ gemText(g.id) }}</span>
        <span class="tnum shrink-0 font-mono text-[10px] text-mute">×{{ g.n }}</span>
        <button
          v-if="g.level < GEM_MAX_LEVEL"
          class="btn shrink-0 btn-xs"
          :disabled="g.n < GEM_COMBINE_NEED"
          @click="doCombine(g.id)"
        >三合一({{ Math.min(g.n, GEM_COMBINE_NEED) }}/{{ GEM_COMBINE_NEED }})</button>
        <span v-else class="shrink-0 text-[10px] text-sunset-soft/70">已到五重</span>
      </div>
    </section>

    <!-- 3 行囊:按槽位分类 -->
    <section v-if="active === 'gear'" class="card">
      <div class="flex items-center justify-between">
        <h3 class="card-title">行囊({{ spare.length }})</h3>
        <button class="chip-ink" :aria-pressed="!activeGroup" @click="activeGroup = ''">全部</button>
      </div>

      <div class="flex flex-wrap gap-1">
        <button
          v-for="g in groups" :key="g.meta.id"
          class="chip-ink"
          :aria-pressed="activeGroup === g.meta.id"
          @click="activeGroup = activeGroup === g.meta.id ? '' : g.meta.id"
        ><GlyphIcon :name="g.meta.id" :size="11" />{{ g.meta.name }} · {{ g.items.length }}</button>
      </div>

      <InkEmpty v-if="!spare.length" text="行囊空空 —— 历练可获装备。" class="gx-empty" />

      <div v-for="g in groups" :key="g.meta.id" class="space-y-1">
        <template v-if="!activeGroup || activeGroup === g.meta.id">
          <!-- 类名可点:点它切到该类;未展开的类在这里也看得到件数 -->
          <button class="flex w-full items-center justify-between text-[10px] active:opacity-60" @click="activeGroup = activeGroup === g.meta.id ? '' : g.meta.id">
            <span class="inline-flex items-center" :class="activeGroup === g.meta.id ? 'text-ink' : 'text-mute'"><GlyphIcon :name="g.meta.id" :size="11" class="mr-1" />{{ g.meta.name }}</span>
            <span class="text-mute">
              {{ g.items.length }} 件
              <template v-if="!activeGroup && g.meta.id !== openGroup">▸</template>
            </span>
          </button>
          <!-- 单行紧凑式:装备一多,两行卡片会把这一页堆到三千多像素。
               逐项错开(每行 28ms,上限 8 行)让列表像「摊开」而不是整块砸下来;
               封顶是为了长列表(展开后可有几十件)不出现「最后一件等半秒」 -->
          <div
            v-for="(it, ii) in shownItems(g)" :key="it.uid"
            class="rise-in gx-item gx-item--row"
            :style="{ animationDelay: Math.min(ii, 8) * 28 + 'ms' }"
          >
            <div class="flex items-center gap-2">
              <!-- 器物槽位:八槽图标本来就有(键名与 EquipSlot 对齐),这里只是给它一个位置。
                   扫长列表时先认图形、再读品质色、最后才落到名字,三条信息各走一条通道。 -->
              <ItemIconSlot :icon="templateDef(it.templateId).slot" :rank="it.qualityRank" :locked="it.locked" :inscribed="Boolean(it.sign?.inscription)" />
              <button class="min-w-0 grow truncate text-left text-xs" :style="{ color: qualityByRank(it.qualityRank).color }" @click="toggleDetail(it.uid)">
                <GlyphIcon v-if="it.locked" name="lock" :size="11" class="mr-0.5 text-sunset-soft" label="已上锁" />
                <GlyphIcon v-if="it.sealed" name="seal" :size="11" class="mr-0.5 text-sunset-soft" label="已封印" />
                {{ templateDef(it.templateId).name }}
                <QualityTag class="ml-1" :rank="it.qualityRank" :sign="it.sign" />
                <small v-if="setDef(it.setId)" :style="{ color: setDef(it.setId)!.color }">·{{ setDef(it.setId)!.name }}</small>
                <span v-if="it.invested?.times" class="ml-1 font-mono text-[10px] text-breeze">+{{ it.invested.times }}</span>
                <span v-if="isUpgrade(it)" class="ml-1 text-[10px] text-breeze">↑</span>
              </button>
              <span v-for="af in it.affixes" :key="af.affixId" class="max-w-24 shrink-0 truncate text-[10px] text-sunset-soft/80">
                {{ affixDef(af.affixId).name }}+{{ af.value }}
              </span>
              <span class="flex shrink-0 gap-1">
                <button
                  class="btn btn-xs"
                  :disabled="!canWear(it)"
                  :title="canWear(it) ? '' : '境界不足,须升至该器境界方可穿戴'"
                  @click="equipIt(it.uid)"
                >
                  <span v-if="canWear(it)">着</span>
                  <span v-else class="text-sunset-soft">境不符</span>
                </button>
                <button class="btn btn-xs" @click="toggleDetail(it.uid)">{{ detailUid === it.uid ? '收' : '详' }}</button>
              </span>
            </div>

            <!-- 详情:强化 / 重铸 / 上锁 —— 原先这套服务全套在后台,视图层零引用。
                 面板与装备栏共用 ItemOps,两边不会各写一份而后各自漂移。 -->
            <div v-if="detailUid === it.uid" class="mt-1.5 border-t border-hairline pt-1.5" data-item-detail="1">
              <ItemOps :item="it" />
            </div>
          </div>
          <!-- 收起的那些:一个按钮展开,不占高度 -->
          <button
            v-if="g.items.length > PREVIEW_PER_GROUP"
            class="btn btn-ghost btn-sm btn-block"
            @click="toggleGroup(g.meta.id)"
          >{{ expandedGroups[g.meta.id] ? '收起' : `还有 ${g.items.length - PREVIEW_PER_GROUP} 件 ▸` }}</button>
        </template>
      </div>
    </section>

    <!-- 材料:持有的灵材 / 药草 / 种子 / 灵土清单(只读;认知见图鉴,用药入炉在洞府) -->
    <section v-if="active === 'material'" class="card" data-block="materials">
      <div class="flex items-center justify-between">
        <h3 class="card-title">材料({{ materialRows.length }})</h3>
        <span class="font-mono text-[10px] text-mute">灵材持有 · 炼丹炼器之料</span>
      </div>
      <div v-if="!materialRows.length" class="gx-empty">
        囊中无材 —— 灵田所出与历练所得都汇于此。
      </div>
      <div v-for="m in materialRows" :key="m.id" class="gx-item gx-item--row flex items-center justify-between gap-2" :data-material="m.id">
        <span class="flex min-w-0 items-center gap-1.5">
          <span v-if="contentMotif('material', m.id)" class="grid h-6 w-6 shrink-0 place-items-center rounded border border-hairline bg-canvas" :style="{ color: qualityByRank(m.rank ?? 1).color }">
            <ContentMotif :name="contentMotif('material', m.id)!" :size="16" />
          </span>
          <span class="min-w-0">
            <span class="text-xs text-ink">{{ m.name }}</span>
            <small v-if="m.rank" class="ml-1 font-mono text-[10px] text-mute">{{ m.rank }} 品</small>
            <small v-if="m.desc" class="ml-1 text-[10px] text-mute">{{ m.desc }}</small>
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-1.5">
          <span v-if="m.use" class="text-[10px] text-mute">用于 {{ m.use }}</span>
          <button v-if="m.target" class="btn btn-xs" :data-use-go="m.id" @click="goUseTarget(m.use)">{{ m.target.label }}</button>
          <span v-else-if="m.use" class="text-[10px] text-mute">暂无入口</span>
          <span class="tnum font-mono text-xs text-body">×{{ m.n }}</span>
        </span>
      </div>
    </section>

    <!-- 丹药:持有的丹药清单(只读;炼制与服用在洞府·丹房) -->
    <section v-if="active === 'pill'" class="card" data-block="pills">
      <div class="flex items-center justify-between">
        <h3 class="card-title">丹药({{ pillRows.length }})</h3>
        <span class="font-mono text-[10px] text-mute">炼制与服用见洞府·丹房</span>
      </div>
      <InkEmpty v-if="!pillRows.length" text="尚无存丹 —— 丹房开炉可得。" class="gx-empty" />
      <div v-for="p in pillRows" :key="p.id" class="gx-item gx-item--row flex items-center justify-between gap-2" :data-pill="p.id">
        <span class="flex min-w-0 items-center gap-1.5">
          <span v-if="contentMotif('pill', p.id)" class="grid h-6 w-6 shrink-0 place-items-center rounded border border-hairline bg-canvas" :style="{ color: qualityByRank(p.def.quality).color }">
            <ContentMotif :name="contentMotif('pill', p.id)!" :size="16" />
          </span>
          <span class="min-w-0">
            <span class="text-xs" :style="{ color: qualityByRank(p.def.quality).color }">{{ p.def.name }}</span>
            <small class="ml-1 font-mono text-[10px] text-mute">{{ p.def.quality }} 品</small>
            <small class="ml-1 text-[10px] text-mute">{{ p.def.desc }}</small>
          </span>
        </span>
        <span class="flex shrink-0 items-center gap-1.5">
          <button class="btn btn-xs" :data-pill-go="p.id" @click="goAlchemy">去丹房</button>
          <span class="tnum font-mono text-xs text-body">×{{ p.n }}</span>
        </span>
      </div>
    </section>

      </template>
    </TabHub>
  </div>
</template>
