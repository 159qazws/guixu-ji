<script setup lang="ts">
/**
 * 计数指标:把「x/y」这种纯文字进度换成看得见的形状。
 *
 * 全站原先约 15 处用「3/5」「4/8」表达进度,而同屏别处已经用上了进度条与点数格 ——
 * 不是能力缺失,是落地不彻底。这里收成一个组件,按上限自动选形:
 *   · 上限 ≤ 12 → 点数格(一格一件事,数一眼就够,不再需要数字);
 *   · 上限更大 → 细墨条 + 数字(层数/场次这类必须看准确值)。
 *
 * 无障碍:整组挂 role=progressbar 并给 aria-label / aria-valuenow / -max,
 * 读屏器念「灵田 2 / 2」;内部的格与条都是 aria-hidden,不重复播报。
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  value: number
  max: number
  /** auto:按 max 自动选形;也可是强制指定 */
  variant?: 'auto' | 'pips' | 'bar'
  tone?: 'bronze' | 'emerald' | 'sky'
  /** 无障碍名(必填):「灵田」「套装」「机缘」…… */
  label: string
  /** 条形时是否附上 x/y 数字 */
  showText?: boolean
}>(), { variant: 'auto', tone: 'bronze', showText: true })

/** 点数格上限:再多就不成「格」了,改用墨条 */
const PIPS_MAX = 12

const TONES = { bronze: '#c9a05e', emerald: '#5fbf8f', sky: '#7fb4d8' } as const

const kind = computed(() => props.variant === 'auto' ? (props.max <= PIPS_MAX ? 'pips' : 'bar') : props.variant)
const safeMax = computed(() => Math.max(1, Math.round(props.max)))
const safeVal = computed(() => Math.min(safeMax.value, Math.max(0, Math.round(props.value))))
const color = computed(() => TONES[props.tone])
const pct = computed(() => (safeVal.value / safeMax.value) * 100)
const cells = computed(() => Array.from({ length: safeMax.value }, (_, i) => i < safeVal.value))
</script>

<template>
  <span
    class="inline-flex items-center gap-1 align-middle"
    role="progressbar" :aria-label="label"
    :aria-valuenow="safeVal" aria-valuemin="0" :aria-valuemax="safeMax"
  >
    <span v-if="kind === 'pips'" class="inline-flex shrink-0 items-center gap-[2px]" aria-hidden="true">
      <i
        v-for="(on, i) in cells" :key="i"
        class="block h-[6px] w-[6px] rounded-[2px] border"
        :style="on
          ? { background: color, borderColor: color }
          : { borderColor: 'rgb(163 178 205 / 0.28)' }"
      />
    </span>
    <span v-else class="relative block h-[5px] w-14 shrink-0 overflow-hidden rounded-full" style="background: rgb(15 22 38 / 0.85)" aria-hidden="true">
      <i class="absolute inset-y-0 left-0 rounded-full" :style="{ width: pct + '%', background: color }" />
    </span>
    <b v-if="kind === 'bar' && showText" class="tnum text-[10px] font-normal" :style="{ color }">{{ safeVal }}/{{ safeMax }}</b>
  </span>
</template>
