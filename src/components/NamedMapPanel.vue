<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAdventure } from '@/stores/adventure'
import { useUi } from '@/stores/ui'
import { enemyDef } from '@/data/enemies'
import {
  NAMED_MAPS, hellKey, hellLayerCount, hellLayerName, hellLayerOf,
  namedExploreRegionId, type NamedMapDef
} from '@/data/namedMaps'
import {
  challengeNamedHell, namedHellEntryCostText, namedHellGateReason,
  namedMapGateReason, visitNamedMap
} from '@/core/namedMap'
import { startGridRegion } from '@/core/gridExplore'

/**
 * 名场地图面板(规格书 §10.2 · 2026-11-05)。
 *
 * 六处主线节点场景:先走完所属章节,再游历;游历之后才开该地的「地狱难度层」。
 * 判定、扣费、发奖全在 core/namedMap —— 面板只做两件事:把门槛写成判词,把进度摆出来。
 */

const adv = useAdventure()
const ui = useUi()
const router = useRouter()

const visited = computed(() => adv.namedMaps.visited)
const hellCleared = computed(() => adv.namedMaps.hellCleared)
const explored = computed(() => adv.namedMaps.explored)
const maps = computed(() => [...NAMED_MAPS].sort((a, b) => a.chapter - b.chapter || a.tier - b.tier))

function visitGate(d: NamedMapDef): string {
  return visited.value.includes(d.id) ? '此地已游历' : namedMapGateReason(d)
}

/** 该地名下的三重地狱;层序与 hellKey 一致(0 = 一重) */
function hellLayers(d: NamedMapDef) {
  return Array.from({ length: hellLayerCount(d) }, (_, layer) => ({
    layer,
    name: hellLayerName(layer),
    hell: hellLayerOf(d, layer)!
  }))
}

function layerCleared(d: NamedMapDef, layer: number): boolean {
  return hellCleared.value.includes(hellKey(d.id, layer))
}

function clearedCount(d: NamedMapDef): number {
  return hellLayers(d).filter((row) => layerCleared(d, row.layer)).length
}

function hellGate(d: NamedMapDef, layer: number): string {
  return namedHellGateReason(d, layer, visited.value.includes(d.id), hellCleared.value)
}

function visit(d: NamedMapDef) {
  const r = visitNamedMap(d.id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function hell(d: NamedMapDef, layer: number) {
  const r = challengeNamedHell(d.id, layer)
  if (r.reason) ui.toast(r.reason, 'bad')
}

/** 名场可探索小图:关主取同阶既有首领,只换场地不换数值尺 */
function bossName(d: NamedMapDef): string {
  return enemyDef(d.explore.boss)?.name ?? '关主'
}

function inNamedRun(d: NamedMapDef): boolean {
  return adv.grid?.regionId === namedExploreRegionId(d.id)
}

function exploreLabel(d: NamedMapDef): string {
  if (explored.value.includes(d.id) || (inNamedRun(d) && adv.grid?.finished)) return '已探明'
  if (inNamedRun(d) && !adv.grid?.finished) return '继续探索'
  return '探索'
}

function exploreGate(d: NamedMapDef): string {
  if (!visited.value.includes(d.id) || explored.value.includes(d.id)) return ''
  if (adv.grid && !adv.grid.finished && !inNamedRun(d)) return '另一处探索在途,先退出那趟'
  return ''
}

function explore(d: NamedMapDef) {
  if (inNamedRun(d) && !adv.grid?.finished) {
    router?.push({ name: 'adventure-grid' })
    return
  }
  if (!startGridRegion(namedExploreRegionId(d.id))) {
    ui.toast(exploreGate(d) || '此地尚未游历', 'bad')
    return
  }
  router?.push({ name: 'adventure-grid' })
}
</script>

<template>
  <div class="space-y-2">
    <section class="card border-hairline/60">
      <div class="text-xs text-ink/50">名场地图(主线节点 · 地狱难度层)</div>
      <p class="text-[11px] text-ink/50">
        走完所属章节即可游历,游历发一份盘缠(一世一次);游历之后,该地才会显出
        一趟可探索小图与三重地狱 —— 小图各有地形与关主,地狱一重破过才开下一重,
        门票不退,每重一世只记一次。
      </p>
    </section>

    <div
      v-for="d in maps"
      :key="d.id"
      class="card"
      :data-named-map="d.id"
      :data-named-visited="visited.includes(d.id) ? '1' : '0'"
      :data-named-hell-cleared="layerCleared(d, 0) ? '1' : '0'"
      :data-named-explored="explored.includes(d.id) ? '1' : '0'"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-sm">{{ d.name }}</span>
            <span class="text-[10px] text-ink/35">第 {{ d.chapter }} 章 · 阶 {{ d.tier }}</span>
            <span v-if="clearedCount(d)" class="text-[10px] text-breeze/70">
              地狱 {{ clearedCount(d) }}/{{ hellLayerCount(d) }} 重已破
            </span>
          </div>
          <div class="text-xs text-ink/50">{{ d.desc }}</div>
          <div class="mt-0.5 text-[11px] text-ink/40">{{ d.lore }}</div>
          <div class="mt-0.5 text-[10px] text-ink/35">
            游历门槛:第 {{ d.chapter }} 章通关 · 境界 ≥ {{ d.minMajor }} 重
          </div>
          <div
            v-if="!visited.includes(d.id) && visitGate(d)"
            class="mt-0.5 text-[10px] text-sunset-soft/80"
          >{{ visitGate(d) }}</div>
        </div>
        <button
          v-if="!visited.includes(d.id)"
          class="btn btn-sm shrink-0"
          :disabled="!!visitGate(d)"
          @click="visit(d)"
        >游历</button>
        <span v-else class="shrink-0 text-[10px] text-breeze/70">已游历</span>
      </div>

      <div v-if="visited.includes(d.id)" class="mt-2 border-t border-hairline/50 pt-2">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs text-ink/70">可探索小图 · {{ d.explore.terrain }}</div>
            <div class="text-[10px] text-ink/40">
              {{ d.explore.cols }}×{{ d.explore.rows }} 格 · 凶 {{ d.explore.danger }} · 关主 {{ bossName(d) }}
            </div>
            <div v-if="exploreGate(d)" class="mt-0.5 text-[10px] text-sunset-soft/80">{{ exploreGate(d) }}</div>
          </div>
          <button
            class="btn btn-sm shrink-0"
            data-named-explore="1"
            :disabled="!!exploreGate(d) || exploreLabel(d) === '已探明'"
            @click="explore(d)"
          >{{ exploreLabel(d) }}</button>
        </div>
      </div>

      <div v-if="visited.includes(d.id)" class="mt-2 space-y-2 border-t border-hairline/50 pt-2">
        <div
          v-for="row in hellLayers(d)"
          :key="row.layer"
          class="flex items-center justify-between gap-2"
          :data-named-hell-row="row.layer"
        >
          <div class="min-w-0">
            <div class="text-xs text-sunset-soft/90">地狱{{ row.name }}</div>
            <div class="text-[10px] text-ink/40">
              敌人 ×{{ row.hell.dangerMult.toFixed(1) }} · 境界 ≥ {{ row.hell.minMajor }} 重 · 门票 {{ namedHellEntryCostText(d, row.layer) }}
            </div>
            <div v-if="hellGate(d, row.layer)" class="mt-0.5 text-[10px] text-sunset-soft/80">
              {{ hellGate(d, row.layer) }}
            </div>
          </div>
          <button
            class="btn btn-sm shrink-0"
            :data-named-hell="String(row.layer)"
            :data-named-hell-cleared="layerCleared(d, row.layer) ? '1' : '0'"
            :disabled="!!hellGate(d, row.layer)"
            @click="hell(d, row.layer)"
          >{{ layerCleared(d, row.layer) ? '已破' : '挑战' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
