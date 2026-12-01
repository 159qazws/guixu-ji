<script setup lang="ts">
/**
 * 修为与灵气两条主进度 + 灵气疗伤(自 CultivationView 拆出)。
 *
 * 读数同源:修为速率拆解走 core/cultivationView 的 cultBreakdown(),疗伤报价走 repairInfo(),
 * 这一层只读不算 —— 与人物页属性明细同一份口径,不另造第二套账。
 * 平滑数字(修为/灵气/修为速率)由外壳算一次后传入,避免两处各自缓动。
 */
import { computed, onMounted, ref, watch } from 'vue'
import type { SmoothValues } from './smoothTypes'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { useNowTick } from '@/composables/useNowTick'
import GxSparkline from '@/components/GxSparkline.vue'
import { cultBreakdown, repairInfo, repairWithQi } from '@/core/cultivationView'
import { fmt, fmtG, pct } from '@/utils/format'
import { gnValue } from '@/utils/gnum'

const props = defineProps<{
  smooth: {
    exp: SmoothValues
    expRatio: SmoothValues
    qi: SmoothValues
    qiRatio: SmoothValues
    cult: SmoothValues
  }
}>()

const player = usePlayer()
const ui = useUi()

/**
 * 修为总量走势:每 6 息采一点,保留近 48 点(约 5 分钟)。
 * 只读当前总量,不做任何推算 —— 走势图给「有没有在涨」,不替代精确读数。
 */
const SERIES_CAP = 48
const expSeries = ref<number[]>([])
const nowTick = useNowTick(6000)
function sampleExp() {
  const v = gnValue(player.exp)
  if (!Number.isFinite(v)) return
  const arr = expSeries.value
  // 同一值不重采:切后台回来不会在走势上砸出一条垂直台阶
  if (arr.length && arr[arr.length - 1] === v) return
  arr.push(v)
  if (arr.length > SERIES_CAP) arr.shift()
}
onMounted(sampleExp)
watch(nowTick, sampleExp)

const showBreakdown = ref(false)
const bd = computed(() => cultBreakdown())
const repair = computed(() => repairInfo())

function doRepair() {
  const r = repairWithQi()
  ui.toast(r.ok ? '以灵气洗去道伤' : r.reason, r.ok ? 'good' : 'bad')
}
</script>

<template>
  <!-- 修为与灵气:两条主进度 + 就地可展开来路 -->
  <section class="card">
    <div>
      <div class="mb-1 flex items-baseline justify-between text-[11px] text-mute">
        <button class="text-left" @click="showBreakdown = !showBreakdown">
          修为 +{{ fmt(props.smooth.cult.shown.value) }}/息
          <span class="ml-0.5 text-[9px] text-mute">{{ showBreakdown ? '▾' : '▸' }}来路</span>
        </button>
        <span :class="props.smooth.exp.changed.value && 'value-flash'">
          {{ fmt(props.smooth.exp.shown.value) }} / {{ fmtG(player.expReq) }}
          <span v-if="player.expFull && player.expOverflow.m > 0" class="font-mono text-breeze">
            · 积 {{ fmtG(player.expOverflow) }}
          </span>
        </span>
      </div>
      <!-- 8px 主进度条:纯 CSS 轨道(见 style.css 的 .bar-gauge),色值只走令牌 -->
      <div class="bar-gauge">
        <div
          class="bar-fill bar-sheen"
          :style="{
            width: props.smooth.expRatio.shown.value * 100 + '%',
            '--bar-fill': player.expFull ? 'var(--gx-sunset)' : 'var(--gx-ink)'
          }"
        />
      </div>
      <p v-if="player.expFull" class="mt-1 text-[10px] text-sunset-soft">
        修为已足 —— 溢出会积攒下来,带入下一境,不会白修。
      </p>

      <!-- 修为总量走势:近 5 分钟采样,悬停看任一点读数 -->
      <GxSparkline class="mt-1.5" :values="expSeries" label="修为总量 · 近 5 分钟" :height="44" :format="fmt" />

      <!-- 来路拆解:基础 × (1 + 各来源) —— 与人物页属性明细同源 -->
      <div v-if="showBreakdown" class="gx-inset mt-2 space-y-0.5 text-[10px]">
        <p class="text-mute">
          基础 {{ fmt(bd.base) }} × (1 +
          <span class="text-sunset-soft">{{ pct(bd.multiplier - 1, 0) }}</span>
          + 其他) = <span class="text-sunset-soft">{{ fmt(bd.total) }}</span>
        </p>
        <div v-for="row in bd.sources" :key="row.name" class="flex justify-between">
          <span class="text-mute">{{ row.name }}</span>
          <span :class="row.value > 0 ? 'font-mono text-breeze' : 'font-mono text-sunset-soft'">
            {{ row.value > 0 ? '+' : '' }}{{ pct(row.value, 1) }}
          </span>
        </div>
        <p v-for="(n, i) in bd.notes" :key="'n' + i" class="text-[9px] text-mute">{{ n }}</p>
        <p class="pt-0.5 text-[9px] text-mute">这些是修行速度的百分比加成,相加后乘在基础上 —— 与人物页同源。</p>
      </div>
    </div>

    <div>
      <div class="mb-1 flex items-baseline justify-between text-[11px] text-mute">
        <span>灵气 +{{ fmt(player.qiRegenPerSec) }}/息</span>
        <span :class="props.smooth.qi.changed.value && 'value-flash'">
          {{ fmt(props.smooth.qi.shown.value) }} / {{ fmt(player.qiCapValue) }}
        </span>
      </div>
      <div class="bar-gauge">
        <div class="bar-fill bar-sheen" :style="{ width: props.smooth.qiRatio.shown.value * 100 + '%', '--bar-fill': 'var(--gx-breeze)' }" />
      </div>
    </div>

    <!-- 灵气疗伤:积余灵气的用途 -->
    <div v-if="repair.injured" class="flex items-center justify-between rounded border border-sunset/35 bg-sunset/5 px-2 py-1.5 text-[11px]">
      <span class="text-sunset-soft">道伤未愈,修行受阻</span>
      <button class="btn btn-xs" :disabled="!repair.canAfford" @click="doRepair">
        以灵气疗伤({{ fmt(repair.needQi) }})
      </button>
    </div>
  </section>
</template>
