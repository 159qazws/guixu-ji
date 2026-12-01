<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useWorld } from '@/stores/world'
import { useUi } from '@/stores/ui'
import { fmt } from '@/utils/format'
import { resolveDropPoolItems, sectTriggersOf } from '@/core/dropPool'
import { gateSectDef } from '@/data/sects'
import { materialDef } from '@/data/materials'
import { herbDef, seedDef } from '@/data/herbs'
import { qualityByRank } from '@/data/qualities'
import { MAPS, type MapDef } from '@/data/tables/maps'
import { mapEncounterOf, EVENT_TAG_LABELS } from '@/data/tables/mapEncounters'
import { MAP_LORE_EVENTS } from '@/data/mapLoreEvents'
import { enemyNameOf } from '@/data/codex'
import { floorRewardMult, effectiveBattleYield } from '@/core/offline'

// 挂机地(独立页,§10.3):离线按此处逐层逐场结算。首通区域按阶开放四图,选一张即换地。
// 原先是「地图历练」页里的一节,现拆成独立页,从战斗页顶部页签进入。
//
// 三层钻取(参照参考游戏的 WorldMapPanel → MapInfoPanel → TileMapPanel 范式):
//   一层「世界图」—— 凡界 / 仙界 切换,只列本界已解锁的地图;
//   二层「地图信息」—— 点卡片展开本图详情(阶/等级/层数/每场收益/首领/际遇/门派机缘/挂机可用性);
//   三层「落地」—— 选为挂机地(离线结算)或去诸域走格子(手动探索)。
//   第三层是**跨视图跳转**而非新玩法:地图是挂机位、区域是关卡链,两者在数据上本就解耦
//   (见 stores/world 顶部注释),故此处只做「两条路摆清楚」,不硬造 map→region 的映射。

const world = useWorld()
const ui = useUi()
const router = useRouter()

const idleMaps = computed(() => world.unlockedMapList())

/** 一层:世界图当前所属界。初值随当前挂机地,免得进页先看到空的一界。 */
const realmTab = ref<'凡界' | '仙界'>(world.mapDef().realm)
const REALM_ORDER: Array<'凡界' | '仙界'> = ['凡界', '仙界']

/** 本界已解锁地图(一层 → 二层的过滤) */
const realmMaps = computed(() => idleMaps.value.filter((m) => m.realm === realmTab.value))

/** 每界「已解锁 / 全部」:让玩家一眼看出这一界还差多少张没踏足 */
const realmCounts = computed(() => {
  const out = {
    凡界: { unlocked: 0, total: MAPS.filter((m) => m.realm === '凡界').length },
    仙界: { unlocked: 0, total: MAPS.filter((m) => m.realm === '仙界').length }
  }
  for (const m of idleMaps.value) out[m.realm].unlocked += 1
  return out
})

/** 二层:当前展开「地图信息」的那张图(单开,免得一屏全是展开的详情) */
const openId = ref<string | null>(null)
function toggleInfo(id: string) {
  openId.value = openId.value === id ? null : id
}

/** 三层:去诸域走格子(手动探索)。地图与区域解耦,故这是页级跳转,不指向某一张图。 */
function goRegions() {
  router.push({ name: 'adventure', query: { tab: 'region' } })
}

/**
 * 际遇标签:本图抽事件的口径(与离线挂机同一份数据)。
 *
 * 读的是 MAP_ENCOUNTERS(真实来源)—— MapDef 上的同名可选字段从未被填写,
 * 早先这一行据此恒为空,等于一条永远不会出现的死文案。
 * 标签转成中文后再显示;`lore_*` 不露内部 id,归到下面的「本土际遇 N 条」。
 */
function eventTagText(m: MapDef): string {
  const tags = mapEncounterOf(m.id)?.tags ?? []
  return tags
    .filter((t) => !t.startsWith('lore_'))
    .map((t) => EVENT_TAG_LABELS[t] ?? '')
    .filter(Boolean)
    .join(' · ')
}

/** 本图专属际遇(地志事件)的条数:第八轮把它们接进了挂机池,这里让玩家知道有几条 */
function loreEventCount(m: MapDef): number {
  const loreTags = (mapEncounterOf(m.id)?.tags ?? []).filter((t) => t.startsWith('lore_'))
  if (loreTags.length === 0) return 0
  return MAP_LORE_EVENTS.filter((e) => e.tags.some((t) => loreTags.includes(t))).length
}

/**
 * 该地图能否作挂机地:地图表里 `offlineSettle: false` 的图(忘川渡/沉船墓场/药王谷/
 * 北冥墟/诸天之眼)不参与离线结算 —— 选了也是整趟零产出(`settleMapFieldPure` 首行早退)。
 * 这类图仍列在列表里(让玩家知道它已解锁),但按钮置灰并把原因写在脸上,不做「灰了不解释」。
 *
 * 原因读地图表的 `idleBlockReason`(每张图按自己的地志写一句):
 * 五张灰图原先共用「此地动荡」,读完仍不知道为什么不能挂。缺省时才回落通用文案。
 */
function idleBlockReason(m: MapDef): string {
  return m.offlineSettle ? '' : (m.idleBlockReason ?? '此地动荡,不宜挂机(不参与离线结算)')
}

/**
 * 此地机缘(§19.1 门派触发物):dropPool 里声明的门派在卡片上点名。
 * 触发物不占掉落(它是地图元数据),但「这图连着哪个门派」是玩家选挂机地时
 * 真正想知道的事 —— 解析出来却不显示,等于又造了一个没人读的死字段。
 */
function sectTriggerNames(m: { dropPool: string[] }): string {
  return sectTriggersOf(m.dropPool).map((id) => gateSectDef(id)?.name ?? id).join(' · ')
}

/**
 * 本图特产(§19.1 dropPool):解析成玩家认得的名字。
 *
 * 原先详情只写「掉落 N 类」—— 玩家换地时能比的只有经验与灵石两个数字,
 * 这图长什么、打得出什么,一个字都没有。解析器(core/dropPool)早就能翻成
 * 灵材 / 药草 / 种子 / 装备品种,不经这里露一次仍是死数据。
 * 装备按 `qualityByRank` 的品名写(与 equipGen 的 forceRank 同一个口径:越档按顶阶算),
 * 门派机缘不在此列 —— 它不占掉落注,另有「此地机缘」一行。
 */
function dropPoolNames(m: { dropPool: string[] }): string {
  const names = resolveDropPoolItems(m.dropPool).map((e) => {
    if (e.kind === 'equipment') return `${qualityByRank(e.rank).name}装备`
    if (e.kind === 'material') return materialDef(e.id)?.name ?? ''
    return herbDef(e.id)?.name ?? seedDef(e.id)?.name ?? ''
  })
  return [...new Set(names.filter((x) => x.length > 0))].join(' · ')
}

/**
 * 层深加成:该图当前层对应的离线收益倍率。
 * 直接读 core 的真实公式(不自抄系数):地图表 floors 不同,满层都恰为 ×3。
 */
function floorBonus(m: { id: string; floors: number }): number {
  return floorRewardMult(world.floorOf(m.id), m.floors)
}

/**
 * 该图在当前层数的每场实际产出(已含层深加成):与离线结算共用 `effectiveBattleYield`,
 * 卡片上写的数就是到账口径 —— 不再显示「未乘层深」的基值(预览≠结算的旧口径)。
 */
function perBattle(m: MapDef): { expPerBattle: number; coinPerBattle: number } {
  return effectiveBattleYield(m, world.floorOf(m.id))
}

/**
 * 本图人家(§10.2):MAP_ENCOUNTERS 点名的驻守小怪。
 *
 * 这些名字决定挂机照面会记进图鉴的是谁(见 settleMapFieldPure 的均分口径)——
 * 此前详情里只有一位首领(阶 1~11 同阶四图共用一位,阶 12 四图各一位),
 * 玩家看不见「这地方住着什么」,换图只剩数字在变。
 */
function mapMobNames(m: MapDef): string {
  const ids = mapEncounterOf(m.id)?.enemies ?? []
  return ids.map((id) => enemyNameOf(id) || id).join(' · ')
}

function chooseMap(id: string) {
  if (id === world.currentMapId) return
  const m = idleMaps.value.find((x) => x.id === id)
  if (m && !m.offlineSettle) { ui.toast(idleBlockReason(m), 'bad'); return }
  if (!world.enterMap(id)) { ui.toast('此地尚未解锁', 'bad'); return }
  ui.toast(`离线挂机地已改:${m?.name ?? id}`, 'good')
}
</script>

<template>
  <div class="space-y-2">
    <!-- 一层 · 世界图:凡界 / 仙界 切换(只列本界已解锁的地图) -->
    <section class="card border-sunset/40">
      <div class="flex items-center justify-between">
        <div class="text-xs text-ink/50">世界图 · 离线按此处结算</div>
        <span class="tnum text-[10px] text-ink/35">今日余 {{ world.remainingCap() }} 场 (计入上限)</span>
      </div>
      <div class="flex gap-1.5">
        <button
          v-for="r in REALM_ORDER" :key="r"
          class="btn btn-sm flex-1"
          :class="realmTab === r ? 'btn-primary' : ''"
          :data-world="r"
          @click="realmTab = r"
        >
          {{ r }}
          <span class="ml-0.5 text-[10px] text-ink/45">{{ realmCounts[r].unlocked }}/{{ realmCounts[r].total }}</span>
        </button>
      </div>
      <!-- 三层 · 落地:手动探索走诸域(地图＝挂机位,区域＝关卡链,两条路各自摆明) -->
      <button class="btn btn-xs w-full" data-goto-region @click="goRegions">去诸域走格子(手动探索)</button>
    </section>

    <!-- 二层 · 地图信息:卡片头 + 可展开的本图详情 -->
    <p v-if="realmMaps.length === 0" class="card text-[11px] text-ink/40">
      此界尚未踏足 —— 在上一界挑战首领,可逐张解锁本界地图。
    </p>

    <div
      v-for="m in realmMaps" :key="m.id"
      class="card"
      :class="m.id === world.currentMapId ? 'border-sunset/60 bg-canvas-card/40' : ''"
      :data-idle-map="m.id"
    >
      <div class="flex items-center justify-between">
        <div class="min-w-0">
          <div class="text-sm">
            {{ m.name }}
            <span v-if="m.id === world.currentMapId" class="ml-1 text-xs text-sunset-soft">· 挂机中</span>
          </div>
          <div class="text-xs text-ink/50">
            {{ m.realm }} · 阶 {{ m.tier }} · 等级 {{ m.levelRange[0] }}~{{ m.levelRange[1] }}
          </div>
          <!-- 地志:一句话写「这里发生过什么」。选挂机地时,收益之外还有个记得住的理由 -->
          <div class="mt-1 border-l border-hairline-strong/60 pl-2 text-[11px] leading-relaxed text-ink/45">{{ m.lore }}</div>
        </div>
        <button
          class="btn btn-sm shrink-0"
          :disabled="m.id === world.currentMapId || !m.offlineSettle"
          @click="chooseMap(m.id)"
        >{{ m.id === world.currentMapId ? '已选' : (m.offlineSettle ? '选为挂机地' : '不可挂机') }}</button>
      </div>

      <!-- 卡片面保留「选地时真要比」的三行:层数/每场收益、门派机缘、以及为何不能挂机 -->
      <div class="text-[10px] text-ink/40">
        层 {{ world.floorOf(m.id) }}/{{ m.floors }} · 层深加成 ×{{ floorBonus(m).toFixed(2) }} · 每场经验 {{ fmt(perBattle(m).expPerBattle) }} · 灵石 {{ fmt(perBattle(m).coinPerBattle) }}
      </div>
      <div v-if="sectTriggerNames(m)" class="text-[10px] text-sunset/70">此地机缘 · {{ sectTriggerNames(m) }}</div>
      <div v-if="idleBlockReason(m)" class="text-[10px] text-sunset-soft/70">{{ idleBlockReason(m) }}</div>

      <!-- 二层详情:点开才看的东西(首领/际遇/掉落规模/日上限口径) -->
      <button class="w-full text-left text-[11px] text-ink/50" :data-map-info-toggle="m.id" @click="toggleInfo(m.id)">
        {{ openId === m.id ? '收起地图信息 ▾' : '地图信息 ▸' }}
      </button>

      <div v-if="openId === m.id" class="space-y-0.5" :data-map-info="m.id">
        <div v-if="mapEncounterOf(m.id)?.boss" class="text-[10px] text-sunset-soft/70">
          首领 · {{ enemyNameOf(mapEncounterOf(m.id)?.boss ?? '') || mapEncounterOf(m.id)?.boss }}
        </div>
        <div v-if="mapMobNames(m)" class="text-[10px] text-ink/40">常见敌 · {{ mapMobNames(m) }}</div>
        <div v-if="eventTagText(m)" class="text-[10px] text-ink/40">际遇 · {{ eventTagText(m) }}</div>
        <div v-if="loreEventCount(m)" class="text-[10px] text-ink/40">本土际遇 · {{ loreEventCount(m) }} 条(只在此图抽得到)</div>
        <div class="text-[10px] text-ink/40" :data-map-drops="m.id">
          特产 · {{ dropPoolNames(m) }} · {{ m.countsTowardDailyCap ? '计入每日打怪上限' : '不占每日上限' }}
        </div>
        <div class="text-[10px] text-ink/35">离线按本图已推层数逐场结算;挂机越久探得越深(满层 ×3),换地即改收益。</div>
      </div>
    </div>

    <p v-if="idleMaps.length <= 1" class="text-[10px] text-ink/35">
      首通一处地域即开放该阶四张地图 —— 解锁后在此换地,离线收益随之改换。
    </p>
  </div>
</template>
