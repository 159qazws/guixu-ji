<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAdventure } from '@/stores/adventure'
import { useUi } from '@/stores/ui'
import { regionDef } from '@/data/regions'
import { chapterDef } from '@/data/chapters'
import { regionCode } from '@/core/mainline'
import { buildGrid, moveTo, resetGridRegion, engageGridBoss, gridProgress, nextChoices,
  deepPromptFor, canExtract, landmarkChoices, resolveLandmark, continueDeep, retreatNow,
  gridLootPreview, deepBonusMult } from '@/core/gridExplore'
import { namedExploreMapId } from '@/data/namedMaps'
import { GRID_LANDMARKS } from '@/data/gridLandmarks'
import { gridLandmarkLore } from '@/data/gridLandmarkLore'
import { regionTributes } from '@/data/regionTributes'
import { fmt } from '@/utils/format'
import { fogStateOf } from '@/core/fogOfWar'
import { FOG_OPACITY_TIERS, clampOpacityIndex, type FogState } from '@/data/fog'
import { GRID_CELL_META, gridCols, gridCellCount } from '@/data/grid'
import { TACTICS, canPickTactic, bossThreatLine } from '@/data/tactics'
import { BOSS_SCHOOL, schoolDef, sectCounterRules } from '@/data/bossSchools'
import { useSect } from '@/stores/sect'
import { useSettings } from '@/stores/settings'
import { enemyDef } from '@/data/enemies'
import GlyphIcon from '@/components/GlyphIcon.vue'
import InkEmpty from '@/components/InkEmpty.vue'
import CombatPanel from '@/components/CombatPanel.vue'
import PixelQuestDialog from '@/components/PixelQuestDialog.vue'
import LampRecordDialog from '@/components/LampRecordDialog.vue'
import { PIXEL_QUEST_ENABLED, PIXEL_QUEST_TEXT, type PixelQuestAct } from '@/data/pixelQuest'
import { LAMP_RECORD_TOTAL, addLampSeen, lampEntryHint, normalizeLampSeen, type LampRecordId } from '@/data/lampRecord'
import { playSfx } from '@/core/sfx'

// 诸域·走格子探索页。
//
// 这里是主线玩法的**操作台**:读 adv.grid(在途进度,已持久化),把地图铺成 cols×rows,
// 玩家点相邻格移动 → moveTo 触发该格事件;走到末尾格挑战关主。
// 逻辑全在 core/gridExplore,本页只做「渲染 + 传意图」,不自己算数值。
// 战斗回放复用 CombatPanel(与全站同一套);历练结算复用全局 ExploreSettle。

const adv = useAdventure()
const ui = useUi()
const sect = useSect()
const settings = useSettings()
const router = useRouter()

/** 在途进度:null 说明开了一关又退了 / 已收尾 —— 回诸域列表 */
const run = computed(() => adv.grid)
const region = computed(() => (run.value ? regionDef(run.value.regionId) : undefined))
/** 名场可探索小图(regionId 为 `nm:<mapId>` 的伪区域):抬头与收尾文案另走一套 */
const namedMapId = computed(() => (run.value ? namedExploreMapId(run.value.regionId) : undefined))
const isNamed = computed(() => !!namedMapId.value)
/** 主线编号前缀(如「第一章 · 出山 · 1-1」);非章节区(挂机合成)为空串 */
const codeLabel = computed(() => {
  const r = region.value
  if (!r) return ''
  const code = regionCode(r.id)
  if (!code) return ''
  const ch = chapterDef(r.chapter)
  return ch ? `${ch.title} · ${code}` : code
})

const cols = computed(() => (region.value ? gridCols(region.value) : 0))
const total = computed(() => (region.value ? gridCellCount(region.value) : 0))
const cells = computed(() => (run.value && region.value ? buildGrid(run.value.regionId, run.value.seed) : []))
const progress = computed(() => (run.value ? gridProgress(run.value) : { visited: 0, total: 0, at: 0, ratio: 0 }))

// ---------- 战争迷雾 ----------
// 全格覆盖:开启迷雾时**每一格都盖一层雾**,走过的格子同样被盖住,只隐约透出底下的地形。
// 「已探索集合」只决定该格内容渲不渲染(走过的才透出轮廓),不决定盖不盖雾。
// 辨位靠边框:当前位置亮实线、可走的邻格虚线 —— 雾里也认得自己、看得见下一步。
// 纯表现层:不改任何移动/战斗判定。
const fogOn = computed(() => settings.fogOn)
const explored = computed<ReadonlySet<number>>(() => new Set(run.value?.explored ?? []))
const fogOpacityValue = computed(() => FOG_OPACITY_TIERS[clampOpacityIndex(settings.fogOpacity)].value)

/** 某格是否已探索(决定内容渲不渲染);关闭迷雾时一律当作已探索(全亮) */
function cellState(idx: number): FogState {
  if (!fogOn.value) return 'visible'
  return fogStateOf(idx, explored.value)
}

/** 关主(区域首领)面板读数 */
const bossFoe = computed(() => (region.value ? enemyDef(region.value.boss) : undefined))
const bossThreat = computed(() => bossThreatLine(bossFoe.value))

/** 关主渊源 + 本门克制:让玩家看见「这只关主是什么路数、本门克不克」 */
const bossSchool = computed(() => (region.value ? BOSS_SCHOOL[region.value.boss] : undefined))
const schoolLine = computed(() => {
  const s = bossSchool.value
  return s ? `渊源:${schoolDef(s)?.name ?? ''}` : ''
})
const counterHint = computed(() => {
  const r = region.value
  if (!r || !sect.sectId) return ''
  return sectCounterRules(sect.sectId, r.boss) ? '本门克制:敌锋受挫,我刃更利' : ''
})

/** 当前可走的 2—3 条「择路」候选:高亮 + 可点。pendingEvent / 地标 / 深入抉择未决时一律不可走 */
const choiceIdx = computed<number[]>(() => {
  const r = run.value
  if (!r || r.finished || adv.pendingEventId || r.pendingLandmark) return []
  if (deepPromptFor(r)) return []
  return nextChoices(r)
})
const movable = computed<Set<number>>(() => new Set(choiceIdx.value))
/** 战斗回放:任何一场战斗(遭遇/恶战/关主)开打后 lastBattle 即有值 */
const battle = computed(() => adv.lastBattle)
/** 把候选格翻成「格名 + 位置」给底部择路条 —— 只报格型,不剧透具体际遇 */
const choiceCards = computed(() => {
  const r = run.value
  if (!r) return []
  return choiceIdx.value.map((idx) => {
    const c = cells.value[idx]
    return { idx, type: c?.type ?? 'event', meta: c ? metaOf(c.type) : undefined }
  })
})

/** 待决地标:踩到后先停在这里,处置完才许继续走 */
const landmark = computed(() => run.value?.pendingLandmark ?? null)
const landmarkDef = computed(() => (landmark.value ? GRID_LANDMARKS[landmark.value.type] : undefined))
const landmarkRegionName = computed(() => {
  const id = run.value?.regionId
  return id ? regionDef(id)?.name ?? '' : ''
})
/** 主线地域取专属风土题记;支线/名场没有条目时回退通用面语 */
const landmarkLine = computed(() => {
  if (!landmark.value) return ''
  const regionId = run.value?.regionId
  return (regionId ? gridLandmarkLore(regionId, landmark.value.type) : undefined)
    ?? landmarkDef.value?.line
    ?? ''
})
const landmarkOpts = computed(() => (run.value ? landmarkChoices(run.value) : []))
/** 荒驿问土:只在荒驿地标显示本地两味土贡;一地一次,问过留痕 */
const landmarkTributes = computed(() => {
  if (landmark.value?.type !== 'post') return []
  const regionId = run.value?.regionId
  return regionId ? regionTributes(regionId) : []
})
const postAskedMaterialId = computed(() => {
  const regionId = run.value?.regionId
  return regionId ? (adv.postTributes[regionId] ?? '') : ''
})
const postAskedTribute = computed(() => landmarkTributes.value.find((t) => t.id === postAskedMaterialId.value))
const postCanAsk = computed(() =>
  landmark.value?.type === 'post' && !postAskedMaterialId.value && landmarkTributes.value.length > 0
)

/** 荒驿灯火:像素小样入口。只在荒驿问土后出现；纯口味、无奖励。 */
const pixelOpen = ref(false)
const pixelStartAct = ref<PixelQuestAct>(1)
const pixelEntry = ref<HTMLButtonElement | null>(null)
const pixelSnowEntry = ref<HTMLButtonElement | null>(null)
const pixelRainEntry = ref<HTMLButtonElement | null>(null)
const pixelLastEntry = ref<'main' | 'snow' | 'rain'>('main')
const pixelEntryVisible = computed(() =>
  PIXEL_QUEST_ENABLED && settings.pixelQuestOn && landmark.value?.type === 'post' && !!postAskedTribute.value
)
function openPixelQuest(act: PixelQuestAct = 1) {
  playSfx('click')
  pixelStartAct.value = act
  pixelLastEntry.value = act === 5 ? 'rain' : act === 3 || act === 4 ? 'snow' : 'main'
  pixelOpen.value = true
}
function closePixelQuest() {
  pixelOpen.value = false
  nextTick(() => {
    const target = pixelLastEntry.value === 'rain'
      ? pixelRainEntry.value
      : pixelLastEntry.value === 'snow' ? pixelSnowEntry.value : pixelEntry.value
    target?.focus()
  })
}

/** 灯录:只读灯盏记录;入口与两张小样卡共用 pixelQuestOn,不新增第三张卡。 */
const lampOpen = ref(false)
const lampEntry = ref<HTMLButtonElement | null>(null)
const lampSeenCount = computed(() => normalizeLampSeen(settings.lampSeen).length)
/** 入口那句“还差哪一夜”,随记录即时变化,不落存档。 */
const lampHint = computed(() => lampEntryHint(settings.lampSeen))
/** 雨夜是后加的一夜:没点亮前挂「新」,点亮后撤掉,不长期占位。 */
const rainIsNew = computed(() => !normalizeLampSeen(settings.lampSeen).includes('rain'))
function openLampRecord() {
  playSfx('click')
  lampOpen.value = true
}
function closeLampRecord() {
  lampOpen.value = false
  nextTick(() => lampEntry.value?.focus())
}
/** 一整局短梦走完时记一盏灯;重复完成、未知 id 都不会改数据。 */
function onPixelQuestDone(kind: LampRecordId) {
  const before = normalizeLampSeen(settings.lampSeen)
  const next = addLampSeen(before, kind)
  if (next.length !== before.length) settings.lampSeen = next
}

/** 深入 / 撤退:半图后每 3 格弹一次;战斗战报未关时先让战报,别两块浮层叠着 */
const deepOpen = computed(() => {
  const r = run.value
  if (!r || r.finished || r.pendingLandmark || adv.pendingEventId || battle.value) return false
  return deepPromptFor(r)
})
const deepLayer = computed(() => (run.value?.deep ?? 0) + 1)
const deepMult = computed(() => (run.value ? deepBonusMult(run.value) : 1))

/** 当前战利与撤退预览(走同一本 tally,不重算掉落) */
const loot = computed(() => (run.value ? gridLootPreview(run.value, 1) : { stone: 0, exp: 0, herb: 0, ore: 0, keepRate: 1, mult: 1 }))
const retreatLoot = computed(() => (run.value ? gridLootPreview(run.value, 0.8) : { stone: 0, exp: 0, herb: 0, ore: 0, keepRate: 0.8, mult: 1 }))
const canRetreat = computed(() => {
  const r = run.value
  return !!r && canExtract(r) && !adv.pendingEventId && !r.pendingLandmark && !battle.value
})
const pressure = computed(() => (region.value ? (adv.regionPressure[region.value.id] ?? 0) : 0))

/** 是否已在关主格、且尚未破关 —— 决定是否亮战术卡 */
const atBoss = computed(() => !!run.value && !run.value.finished && run.value.pos === total.value - 1)

/** 是否已通关本关(极短暂,推进后立刻换关/收尾) */
const finished = computed(() => run.value?.finished === true)

const battleTitle = computed(() => {
  const b = battle.value
  if (!b) return ''
  return `${b.isBoss ? '首领 · ' : ''}${b.enemyName}${b.lootText ? ` · ${b.lootText}` : ''}`
})

function cellClass(idx: number, type: string): Record<string, boolean> {
  const r = run.value
  if (!r) return {}
  const st = cellState(idx)
  const seen = st === 'visible'
  return {
    'grid-cell': true,
    'grid-cell-cur': seen && idx === r.pos,
    'grid-cell-visited': seen && r.visited.includes(idx) && idx !== r.pos,
    // 可走提示与迷雾解耦:邻格即便还在雾里,也要看得见「这步能走」
    'grid-cell-movable': movable.value.has(idx),
    'grid-cell-boss': seen && type === 'boss',
    'grid-cell-start': seen && type === 'start',
    // 迷雾全格覆盖:开启时每一格都盖雾(走过的也盖),未探索的更深一档
    'grid-cell-fogged': fogOn.value,
    'grid-cell-fog-hidden': st === 'unexplored'
  }
}

const META = GRID_CELL_META
function metaOf(type: string) {
  return META[type as keyof typeof META]
}

function onMove(idx: number) {
  const r = moveTo(idx)
  if (!r.ok) {
    // 相邻但被际遇拦住 / 走不动 —— 说清原因,不静默
    if (r.reason && r.reason !== '不能走到那里') ui.toast(r.reason, 'info')
    return
  }
  playSfx('click')
}

/** 地标处置:扣费与发放都在 core,页面只传选择;问土再传所取的那味土贡 */
function onLandmark(id: string, tributeId?: string) {
  playSfx('click')
  const r = resolveLandmark(id, tributeId)
  if (!r.ok) ui.toast(r.reason || '此刻不可行', 'info')
}

/** 深入 / 撤退 */
function onContinueDeep() {
  playSfx('click')
  const r = continueDeep()
  if (!r.ok) ui.toast(r.reason, 'info')
}
function onRetreat() {
  playSfx('click')
  const r = retreatNow()
  if (!r.ok) ui.toast(r.reason, 'info')
}

/** 关主战战术选择 */
const tactics = computed(() =>
  TACTICS.map((t) => ({ def: t, gate: canPickTactic(t.id) }))
)
function onEngage(tacticId: string) {
  playSfx('click')
  const r = engageGridBoss(tacticId)
  if (!r.ok) { ui.toast(r.reason || '此刻不可战', 'bad'); return }
}

/**
 * 战斗回放收尾:只清 lastBattle,不动别的。
 *
 * 破关收尾(grid 已置空)时同样走这一条 —— 清掉它,浮层自然消失,
 * 于是「战报看完了 → 界面退回『当前不在诸域』空态 + 回诸域按钮」,
 * 不需要额外再写一个路由跳转或延时。
 */
function dismissBattle() {
  adv.lastBattle = null
}

function exitGrid() {
  // 进度已持久化在 adv.grid —— 退出即回列表,重进可续走
  router.push({ name: 'adventure' })
}
function reopen() {
  resetGridRegion()
  ui.toast('已换一张新图,重走本关', 'info')
}
</script>

<template>
  <div class="space-y-3">
    <InkEmpty
      v-if="!run || !region"
      text="当前不在诸域 —— 回诸域选一处启程。"
      class="rounded border border-dashed border-hairline-strong"
    >
      <button class="btn btn-sm btn-primary" @click="exitGrid">回诸域</button>
    </InkEmpty>

    <template v-else>
      <!-- 顶部:区域名 / 阶与凶险 / 进度 / 出关与重开 -->
      <section class="card border-sunset/40">
        <div class="flex items-center justify-between">
          <div class="min-w-0">
            <div class="text-sm text-sunset-soft">
              <span v-if="codeLabel" class="text-ink/50">{{ codeLabel }} </span>{{ region.name }} · {{ isNamed ? '名场探索' : '走格子探索' }}
            </div>
            <div class="text-xs text-ink/50">
              阶 {{ region.tier }} · 凶
              <span class="ml-0.5 inline-flex items-center gap-[2px] align-middle">
                <GlyphIcon v-for="n in region.danger" :key="n" name="danger" :size="10" class="text-sunset-soft/75" />
              </span>
              · 已战 {{ run.battles }} 胜 {{ run.wins }}
            </div>
            <div v-if="region.terrain" class="text-[10px] text-ink/40">地形 · {{ region.terrain }}</div>
            <div v-if="pressure" class="text-[10px] text-sunset-soft/70" data-grid-pressure="1">
              本地凶名 +{{ pressure }} · 敌势 +{{ pressure * 3 }}%
            </div>
          </div>
          <div class="flex shrink-0 gap-1.5">
            <button v-if="!(isNamed && finished)" class="btn btn-sm" @click="reopen">重开本关</button>
            <button class="btn btn-sm" @click="exitGrid">{{ isNamed && finished ? '返回名场' : '退出' }}</button>
          </div>
        </div>
        <div class="mt-1 space-y-0.5">
          <div class="flex justify-between text-[11px] text-ink/60">
            <span>探索进度</span>
            <span class="tnum">{{ progress.at }}/{{ total }} 格</span>
          </div>
          <div class="h-1.5 overflow-hidden rounded bg-hairline">
            <div class="bar-fill h-full bg-sunset" :style="{ width: progress.ratio * 100 + '%' }" />
          </div>
        </div>
      </section>

      <!-- 格子地图 -->
      <section class="card">
        <div
          class="grid gap-1.5"
          :style="{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            '--fog-opacity': String(fogOpacityValue),
            '--fog-ms': settings.fogRefreshMs + 'ms'
          }"
          data-grid-map="1"
        >
          <button
            v-for="c in cells" :key="c.idx"
            class="relative flex aspect-square flex-col items-center justify-center rounded border text-center transition"
            :class="cellClass(c.idx, c.type)"
            :disabled="!movable.has(c.idx)"
            @click="onMove(c.idx)"
          >
            <!-- 未探索:不渲染任何内容(地形、单位、建筑信息全隐去);走过的格内容渲染但被雾罩住 -->
            <template v-if="cellState(c.idx) !== 'unexplored'">
              <GlyphIcon :name="metaOf(c.type).glyph" :size="18" class="opacity-90" />
              <span class="mt-0.5 text-[9px] leading-none opacity-80">{{ metaOf(c.type).name }}</span>
            </template>
            <span v-if="movable.has(c.idx)" class="grid-cell-hint">·</span>
          </button>
        </div>
        <p v-if="adv.pendingEventId" class="mt-1 text-[10px] text-sunset-soft/70">尚有际遇未决 —— 处置后方可继续前行。</p>
      </section>

      <!-- 走格 2.0 · 择路条:只亮 2—3 个前程候选,点哪格走哪格(与地图高亮同源) -->
      <section v-if="choiceCards.length" class="card border-hairline-strong/70">
        <div class="flex items-center justify-between text-[11px] text-ink/60">
          <span>择路 · {{ choiceCards.length > 1 ? `下一步 ${choiceCards.length} 选 1` : '仅一条前程' }}</span>
          <span class="text-ink/40">只报格型,不剧透际遇</span>
        </div>
        <div class="mt-1.5 grid gap-1.5" :style="{ gridTemplateColumns: `repeat(${Math.min(choiceCards.length, 3)}, minmax(0, 1fr))` }">
          <button
            v-for="c in choiceCards" :key="c.idx"
            class="rounded border border-hairline-strong bg-canvas-card/50 px-2 py-1.5 text-left transition hover:bg-canvas-card/80"
            data-grid-choice="1"
            @click="onMove(c.idx)"
          >
            <GlyphIcon :name="c.meta?.glyph ?? 'star'" :size="14" class="align-middle opacity-90" />
            <span class="ml-1 text-xs text-sunset-soft">{{ c.meta?.name ?? '前方' }}</span>
            <div class="mt-0.5 truncate text-[10px] text-ink/45">{{ c.meta?.desc ?? '雾里前程,走过去才知道。' }}</div>
          </button>
        </div>
      </section>

      <!-- 走格 2.0 · 战利与撤退:半图后一直开着,让玩家随时看见「再走一步值不值」 -->
      <section v-if="canRetreat" class="card border-hairline-strong/70" data-grid-loot="1">
        <div class="flex items-center justify-between text-[11px] text-ink/60">
          <span>战利 · 探幽 ×{{ deepMult.toFixed(1) }}</span>
          <span class="text-ink/40">器物与人物卡已入袋,不折价</span>
        </div>
        <div class="mt-1 text-xs text-sunset-soft/90">
          已得 灵石 {{ fmt(loot.stone) }} · 修为 {{ fmt(loot.exp) }} · 灵草 {{ loot.herb }} / 矿石 {{ loot.ore }}
        </div>
        <div class="mt-0.5 text-[10px] text-ink/50">
          此刻撤退可带走 80%:灵石 {{ fmt(retreatLoot.stone) }} · 修为 {{ fmt(retreatLoot.exp) }} · 灵草 {{ retreatLoot.herb }} / 矿石 {{ retreatLoot.ore }}
        </div>
        <button class="btn btn-sm mt-1.5 w-full" data-grid-retreat="1" @click="onRetreat">携宝撤退</button>
      </section>

      <!-- 关主:到达末格亮战术卡 -->
      <section v-if="atBoss" class="card border-dusk/50 bg-dusk/10">
        <div class="flex items-center justify-between">
          <div class="min-w-0">
            <div class="text-sm text-twilight">
              <GlyphIcon name="boss" :size="13" class="mr-1 align-middle" />关主已至 · {{ bossFoe?.name ?? '此地之主' }}
            </div>
            <div class="mt-0.5 truncate text-xs text-twilight/70">{{ bossThreat }}</div>
            <div v-if="schoolLine" class="mt-0.5 text-[10px] text-twilight/55">
              {{ schoolLine }}
              <span v-if="counterHint" class="ml-1 text-breeze/75">{{ counterHint }}</span>
            </div>
          </div>
        </div>
        <p class="mt-1 text-[10px] leading-relaxed text-twilight/55">
          选一门打法应战;胜则此地通关、下一域开启,败可重整再战。
        </p>
        <div class="mt-1.5 grid grid-cols-2 gap-1.5">
          <button
            v-for="t in tactics" :key="t.def.id"
            class="rounded border border-hairline-strong bg-canvas-card/50 px-2 py-1.5 text-left transition disabled:opacity-45"
            :disabled="!t.gate.ok"
            @click="onEngage(t.def.id)"
          >
            <div class="text-xs text-sunset-soft">{{ t.def.name }}</div>
            <div class="text-[10px] text-ink/50">{{ t.def.desc }}</div>
            <div class="text-[9px] text-sunset-soft/60">{{ t.gate.ok ? t.def.cost : t.gate.reason }}</div>
          </button>
        </div>
      </section>

      <section v-else-if="finished" class="card text-xs text-breeze/80">
        <template v-if="isNamed">此地已探明 —— 可点右上角「返回名场」。</template>
        <template v-else>本关已破 —— 正在为你开启下一域……</template>
      </section>
    </template>

    <!-- 地标抉择:踩到就停住,选项写清代价;战斗战报开着时先让战报 -->
    <Teleport to="body">
      <div
        v-if="landmark && landmarkDef && !battle"
        class="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4"
        data-grid-landmark-modal="1"
      >
        <div class="dialog-card card w-full max-w-sm">
          <div class="flex items-center justify-between">
            <h3 class="text-sm text-sunset-soft">
              <GlyphIcon :name="landmarkDef.glyph" :size="14" class="mr-1 align-middle" />{{ landmarkDef.name }}
            </h3>
            <span class="text-[10px] text-ink/40">{{ landmarkRegionName ? `${landmarkRegionName} · 地标` : '地标 · 一格一抉择' }}</span>
          </div>
          <p class="mt-1 text-xs leading-relaxed text-ink/65" data-grid-landmark-lore="1">{{ landmarkLine }}</p>
          <div
            v-if="landmarkTributes.length"
            class="mt-2 rounded border border-hairline/70 bg-canvas-card/40 px-2 py-1.5"
            data-grid-landmark-ask-soil="1"
          >
            <div class="flex items-baseline justify-between gap-2">
              <span class="text-[10px] text-bronze-bright/80">荒驿问土</span>
              <span class="shrink-0 text-[9px] text-ink/35">土贡 {{ landmarkTributes.length }} 味{{ postCanAsk ? ' · 二选一' : ' · 已问' }}</span>
            </div>
            <template v-if="postCanAsk">
              <button
                v-for="t in landmarkTributes" :key="t.id"
                class="mt-1 block w-full rounded border border-bronze-bright/40 bg-bronze-bright/[0.06] px-2 py-1.5 text-left transition hover:bg-bronze-bright/[0.12]"
                :data-grid-landmark-ask-action="t.id"
                :data-grid-landmark-tribute="t.id"
                @click="onLandmark('ask_soil', t.id)"
              >
                <span class="flex items-baseline justify-between gap-2">
                  <span class="min-w-0 truncate text-[10px] text-sunset-soft">{{ t.name }}</span>
                  <span class="shrink-0 text-[9px] text-ink/40">{{ t.rank }} 品 · {{ t.use }}</span>
                </span>
                <span class="mt-0.5 block text-[9px] text-bronze-bright/70">问土取此味 ×1 · 只取一味，问过不再补</span>
              </button>
            </template>
            <template v-else>
              <div
                v-for="t in landmarkTributes" :key="t.id"
                class="mt-1 flex items-baseline justify-between gap-2"
                :data-grid-landmark-tribute="t.id"
              >
                <span class="min-w-0 truncate text-[10px] text-sunset-soft">{{ t.name }}</span>
                <span class="shrink-0 text-[9px] text-ink/40">{{ t.rank }} 品 · {{ t.use }}</span>
              </div>
              <div
                v-if="postAskedTribute"
                class="mt-1.5 rounded border border-hairline/60 bg-canvas-card/50 px-2 py-1.5 text-[10px] text-ink/55"
                data-grid-landmark-asked="1"
              >
                已问过 · 得「{{ postAskedTribute.name }}」×1 · 此地不再重复
              </div>
            </template>
            <div class="mt-1 text-[9px] leading-relaxed text-ink/30">
              {{ postAskedTribute ? '此地的土产已问过一次，驿卒不再多说。' : '驿卒只报土产，不问来路；只取一味，问过不再补。' }}
            </div>
          </div>
          <button
            v-if="pixelEntryVisible"
            ref="pixelEntry"
            class="mt-2 w-full rounded border border-sunset/35 bg-sunset/[0.06] px-2 py-1.5 text-left transition hover:bg-sunset/[0.12]"
            data-pixel-quest-entry="1"
            @click="openPixelQuest(1)"
          >
            <span class="flex items-baseline justify-between gap-2">
              <span class="text-xs text-sunset-soft">夜宿荒驿</span>
              <span class="shrink-0 text-[9px] text-ink/35">约 10 分钟 · 无奖励</span>
            </span>
            <span class="mt-0.5 block text-[9px] text-ink/45">灯下有一场旧梦；只是看看，不取一物。</span>
          </button>
          <button
            v-if="pixelEntryVisible"
            ref="pixelSnowEntry"
            class="mt-1.5 w-full rounded border border-hairline-strong bg-canvas-card/45 px-2 py-1.5 text-left transition hover:bg-canvas-card/70"
            data-pixel-quest-snow-entry="1"
            @click="openPixelQuest(3)"
          >
            <span class="flex items-baseline justify-between gap-2">
              <span class="text-xs text-sunset-soft">{{ PIXEL_QUEST_TEXT.snowEntry }}</span>
              <span class="shrink-0 text-[9px] text-ink/35">{{ PIXEL_QUEST_TEXT.snowEntryMeta }}</span>
            </span>
            <span class="mt-0.5 block text-[9px] text-ink/45">{{ PIXEL_QUEST_TEXT.snowEntrySub }}</span>
          </button>
          <p
            v-if="pixelEntryVisible"
            class="mt-1.5 text-[9px] leading-relaxed text-ink/35"
            data-lamp-entry-hint="1"
            :data-lamp-seen="lampSeenCount"
          >{{ lampHint }}</p>
          <div v-if="pixelEntryVisible" class="mt-1 flex items-center gap-2">
            <button
              ref="pixelRainEntry"
              class="min-w-0 flex-1 rounded px-1 py-1.5 text-left transition hover:bg-sunset/[0.08]"
              data-pixel-quest-rain-entry="1"
              :data-rain-new="rainIsNew ? '1' : '0'"
              @click="openPixelQuest(5)"
            >
              <span class="block truncate text-[10px] text-ink/55">
                {{ PIXEL_QUEST_TEXT.rainEntry }} <span class="text-ink/30">· 第四梦</span>
                <span
                  v-if="rainIsNew"
                  class="ml-0.5 rounded border border-sunset/40 px-1 py-px align-middle text-[8px] leading-none text-sunset-soft/85"
                  data-pixel-rain-new="1"
                >{{ PIXEL_QUEST_TEXT.rainEntryNew }}</span>
              </span>
              <span class="mt-0.5 block truncate text-[9px] text-ink/30">{{ PIXEL_QUEST_TEXT.rainEntrySub }}</span>
            </button>
            <span class="h-7 w-px shrink-0 bg-hairline/60" aria-hidden="true"></span>
            <button
              ref="lampEntry"
              class="shrink-0 rounded px-1 py-1.5 text-right transition hover:bg-sunset/[0.08]"
              data-lamp-record-entry="1"
              :data-lamp-seen="lampSeenCount"
              @click="openLampRecord"
            >
              <span class="block whitespace-nowrap text-[10px] text-ink/55">灯录 · 已亮 <b class="text-sunset-soft">{{ lampSeenCount }}/{{ LAMP_RECORD_TOTAL }}</b></span>
              <span class="mt-0.5 block text-[9px] text-ink/30">只记梦，不取物</span>
            </button>
          </div>
          <div class="mt-2 space-y-1.5">
            <button
              v-for="opt in landmarkOpts" :key="opt.id"
              class="w-full rounded border border-hairline-strong bg-canvas-card/55 px-2 py-1.5 text-left transition disabled:opacity-45"
              :disabled="!!opt.disabledReason"
              :data-grid-landmark-choice="opt.id"
              @click="onLandmark(opt.id)"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs text-sunset-soft">{{ opt.label }}</span>
                <span v-if="opt.costStone" class="text-[10px] text-ink/50">灵石 {{ opt.costStone }}</span>
                <span v-else-if="opt.costHerb" class="text-[10px] text-ink/50">灵草 {{ opt.costHerb }}</span>
              </div>
              <div class="mt-0.5 text-[10px] text-ink/50">{{ opt.disabledReason || opt.desc }}</div>
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 深入 / 撤退:半图后每 3 格一次;继续深入加探幽倍率,撤退按 80% 收账 -->
    <Teleport to="body">
      <div
        v-if="deepOpen"
        class="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4"
        data-grid-deep-modal="1"
      >
        <div class="dialog-card card w-full max-w-sm">
          <h3 class="text-sm text-sunset-soft">探幽 · 第 {{ deepLayer }} 层</h3>
          <p class="mt-1 text-xs leading-relaxed text-ink/65">
            再往前，战利倍率再抬一档；若在关主处失手，只保留四成。
          </p>
          <div class="mt-2 rounded border border-hairline bg-canvas-card/45 px-2 py-1.5 text-[10px] leading-relaxed text-ink/55">
            <div>当前探幽 ×{{ deepMult.toFixed(1) }} · 上限 ×1.5</div>
            <div>已得 灵石 {{ fmt(loot.stone) }} · 修为 {{ fmt(loot.exp) }} · 灵草 {{ loot.herb }} / 矿石 {{ loot.ore }}</div>
            <div>此刻撤退带走 80%:灵石 {{ fmt(retreatLoot.stone) }} · 修为 {{ fmt(retreatLoot.exp) }}</div>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-1.5">
            <button class="btn btn-sm" data-grid-deep-retreat="1" @click="onRetreat">携宝撤退</button>
            <button class="btn btn-sm btn-primary" data-grid-deep-go="1" @click="onContinueDeep">继续深入</button>
          </div>
        </div>
      </div>
    </Teleport>

    <!--
      战斗回放:整屏浮层,播完(或点关闭)即散。
      刻意挂在根层、不放进上面那个 v-else —— 破关收尾时 advanceGridAfterBoss 会把
      grid 置空(grid=null 表示「已回诸域」),若覆盖层还在 v-else 里,它就随地图一起
      消失:末关战斗的通报**一秒都看不到**。放在根层后:
        · 有下一域 → grid 换成新关,battle 照旧(关主战报由核心先存后还原),浮层照常;
        · 诸域已通关 → grid=null,这里再退一档:battle 有值就仍然渲染,
          只是 regionId 退回空串(CombatPanel 自己回落纯 CSS 墨景,不崩)。
      不新增计时器、不逐帧推进;关掉浮层(adv.lastBattle=null)才继续下一格。
    -->
    <Teleport to="body">
      <div
        v-if="battle"
        class="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/75 p-3"
        data-grid-battle-overlay="1"
      >
        <div class="w-full max-w-md space-y-2">
          <div class="flex items-center justify-between text-xs text-ink/60">
            <span>战报</span>
            <button class="btn btn-xs" data-grid-battle-close="1" @click="dismissBattle">关闭</button>
          </div>
          <!-- 残魂再现:再遇已雪耻宿敌时,以残魂入场白顶替常规开场(无则不占版面) -->
          <div
            v-if="battle?.leadIn"
            class="rounded border border-dusk/40 bg-dusk/10 px-3 py-2 text-xs leading-relaxed text-dusk/85"
            data-grid-ghost-lead="1"
          >
            {{ battle.leadIn }}
          </div>
          <CombatPanel
            :result="battle.result"
            :title="battleTitle"
            :region-id="run?.regionId ?? ''"
            auto-return-on-end
            @ended="dismissBattle"
          />
        </div>
      </div>
    </Teleport>

    <PixelQuestDialog :open="pixelOpen" :start-act="pixelStartAct" @close="closePixelQuest" @done="onPixelQuestDone" />
    <LampRecordDialog :open="lampOpen" :seen="settings.lampSeen" @close="closeLampRecord" />
  </div>
</template>

<style scoped>
/* 格子地图:各类格型共用一档底色,当前格金边、可走格虚边微光、已踩格降透 */
.grid-cell {
  border-color: rgb(43 58 92 / 0.7);
  background: rgb(17 25 43 / 0.7);
  color: rgb(210 220 236 / 0.8);
}
.grid-cell-start { color: rgb(180 200 225 / 0.6); }
.grid-cell-visited { opacity: 0.5; }
.grid-cell-cur {
  border-color: rgb(216 176 106 / 0.95);
  background: rgb(52 42 24 / 0.55);
  box-shadow: 0 0 10px rgb(216 176 106 / 0.28);
}
.grid-cell-movable {
  border-style: dashed;
  border-color: rgb(150 175 210 / 0.6);
  cursor: pointer;
}
.grid-cell-movable:hover { background: rgb(30 44 72 / 0.85); }
.grid-cell-boss {
  border-color: rgb(196 120 120 / 0.7);
  background: rgb(46 20 26 / 0.55);
  color: rgb(240 200 200 / 0.9);
}
.grid-cell-hint {
  position: absolute;
  right: 3px;
  top: 1px;
  z-index: 1;
  font-size: 12px;
  line-height: 1;
  color: rgb(216 176 106 / 0.9);
}
/* 迷雾全格覆盖:开启时每一格都盖雾(走过的也盖) —— 底色压暗,走过的只隐约透出轮廓 */
.grid-cell-fogged {
  background: rgb(6 9 16 / 0.82);
  border-color: rgb(24 32 50 / 0.8);
}
.grid-cell-fogged::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: rgb(6 9 16);
  opacity: var(--fog-opacity, 0.62);
  pointer-events: none;
  transition: opacity var(--fog-ms, 160ms) ease;
}
/* 未探索:比走过的更沉一档(内容本就未渲染,故纯雾一片) */
.grid-cell-fog-hidden::after {
  opacity: calc(var(--fog-opacity, 0.62) + 0.22);
}
/* 雾里也得认得自己:当前位置亮实线 + 外发光,压过雾层 */
.grid-cell-fogged.grid-cell-cur {
  border-color: rgb(216 176 106 / 0.95);
  box-shadow: 0 0 0 1px rgb(216 176 106 / 0.5), 0 0 10px rgb(216 176 106 / 0.35);
}
/* 雾里也能看见「这步能走」:可走虚边压过迷雾底色(双类选择器,优先级更高) */
.grid-cell-fogged.grid-cell-movable {
  border-style: dashed;
  border-color: rgb(150 175 210 / 0.6);
  cursor: pointer;
}
@media (prefers-reduced-motion: reduce) {
  .grid-cell-movable { transition: none; }
  .grid-cell-fogged::after { transition: none; }
}
</style>
