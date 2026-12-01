<script setup lang="ts">
/**
 * 横向对比条(图像化组件)。
 *
 * 同一口径的一列数(前十战力、行囊各类件数、双方气血……)铺成可比较的条:
 * 条长按最大值归一,右端保留精确读数 —— 图形给秩序,数字给准头。
 *
 * 负值不画条(条只表达大小),仍给出读数;loading 时整块压暗并标 aria-busy。
 */
import { computed } from 'vue'
import { VIZ_TONE, type VizTone } from './vizTone'

export type BarRow = {
  key?: string
  label: string
  value: number
  /** 右端读数(缺省按数值格式化) */
  display?: string
  tone?: VizTone
  hint?: string
}

const props = withDefaults(defineProps<{
  rows: BarRow[]
  label?: string
  max?: number
  loading?: boolean
}>(), { label: '对比条' })

const peak = computed(() => {
  const listed = props.rows.map((r) => (Number.isFinite(r.value) ? Math.max(0, r.value) : 0))
  return Math.max(1, props.max ?? Math.max(0, ...listed))
})
function widthOf(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '0%'
  return `${Math.min(100, (v / peak.value) * 100)}%`
}
const textOf = (r: BarRow) => r.display ?? Math.round(r.value).toLocaleString('en-US')
const ariaText = computed(() => `${props.label}:` + props.rows.map((r) => `${r.label} ${textOf(r)}`).join(','))
</script>

<template>
  <div class="gx-bars" :class="loading && 'is-loading'" role="group" :aria-label="ariaText" :aria-busy="loading || undefined">
    <!-- 载入态:轨道先摆出来,数字留空 —— 不播循环动画,不抢注意力 -->
    <template v-if="loading">
      <div v-for="i in Math.max(2, rows.length || 3)" :key="`s${i}`" class="gx-bar-row is-skeleton">
        <span class="gx-bar-label" />
        <span class="gx-bar-track" />
        <span class="gx-bar-value" />
      </div>
    </template>
    <template v-else>
      <div
        v-for="(r, i) in rows" :key="r.key ?? `${r.label}-${i}`"
        class="gx-bar-row"
        :title="r.hint"
      >
        <span class="gx-bar-label">{{ r.label }}</span>
        <span class="gx-bar-track">
          <span
            class="gx-bar-fill"
            :style="{ width: widthOf(r.value), background: VIZ_TONE[r.tone ?? 'ink'] }"
          />
        </span>
        <span class="gx-bar-value">{{ textOf(r) }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.gx-bars {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  transition: opacity 0.2s ease;
}
.gx-bars.is-loading { opacity: 0.5; }
.gx-bar-row {
  display: grid;
  grid-template-columns: minmax(48px, 5.5em) minmax(0, 1fr) minmax(44px, auto);
  align-items: center;
  gap: 6px;
  padding: 2px 4px;
  border-radius: var(--gx-radius);
  transition: background-color 0.15s ease;
}
.gx-bar-row:hover { background: var(--gx-surface-soft); }
.gx-bar-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: var(--gx-mute);
  transition: color 0.15s ease;
}
.gx-bar-row:hover .gx-bar-label { color: var(--gx-body); }
.gx-bar-track {
  position: relative;
  display: block;
  height: 7px;
  overflow: hidden;
  border-radius: var(--gx-pill);
  background: var(--gx-hairline);
}
.gx-bar-fill {
  display: block;
  height: 100%;
  border-radius: var(--gx-pill);
  transition: width 0.4s cubic-bezier(0.22, 1, 0.36, 1), filter 0.15s ease;
}
.gx-bar-row:hover .gx-bar-fill { filter: brightness(1.25); }
.gx-bar-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
  font-family: var(--gx-font-mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--gx-body);
}
.gx-bar-row.is-skeleton { opacity: 0.35; }
.gx-bar-row.is-skeleton .gx-bar-label,
.gx-bar-row.is-skeleton .gx-bar-value {
  height: 8px;
  border-radius: var(--gx-pill);
  background: var(--gx-hairline);
}
.gx-bar-row.is-skeleton .gx-bar-track { background: var(--gx-hairline); }
@media (max-width: 360px) {
  .gx-bar-row { grid-template-columns: minmax(40px, 4.5em) minmax(0, 1fr) minmax(38px, auto); }
  .gx-bar-label,
  .gx-bar-value { font-size: 9px; }
}
@media (prefers-reduced-motion: reduce) {
  .gx-bar-fill,
  .gx-bar-row,
  .gx-bar-label,
  .gx-bars { transition: none; }
}
:global(.fx-reduced) .gx-bar-fill,
:global(.fx-reduced) .gx-bar-row,
:global(.fx-reduced) .gx-bar-label,
:global(.fx-reduced) .gx-bars { transition: none !important; }
</style>
