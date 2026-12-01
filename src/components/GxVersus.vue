<script setup lang="ts">
/**
 * 对峙对比(图像化组件):左我方 / 右敌方,两条镜像条从中间向外长。
 *
 * 与战斗页「左我右敌」的读法一致 —— 条从中间分开,谁更长一眼就知道。
 * 数值一律由调用方传入(引擎已算好),这里不重算战力。
 */
import { computed } from 'vue'
import { VIZ_TONE } from './vizTone'

const props = withDefaults(defineProps<{
  leftName: string
  rightName: string
  leftHp: number
  rightHp: number
  leftSpeed: number
  rightSpeed: number
  /** 我方残血比例(0..1),给了才显示「收场残血」 */
  playerHpPct?: number
  playerFirst?: boolean
  label?: string
}>(), { label: '双方对比' })

const hpPeak = computed(() => Math.max(1, props.leftHp, props.rightHp))
const speedPeak = computed(() => Math.max(1, props.leftSpeed, props.rightSpeed))
const hpPct = (v: number, peak: number) => `${Math.min(100, Math.max(0, (v / peak) * 100))}%`
const fmt = (n: number) => Math.round(n).toLocaleString('en-US')
const ariaText = computed(() =>
  `${props.label}:${props.leftName} 气血 ${fmt(props.leftHp)}、身法 ${props.leftSpeed};` +
  `${props.rightName} 气血 ${fmt(props.rightHp)}、身法 ${props.rightSpeed}`
)
</script>

<template>
  <section class="gx-versus" role="group" :aria-label="ariaText">
    <header class="gx-versus-head">
      <span class="gx-versus-name">{{ leftName }}</span>
      <span class="gx-versus-vs" aria-hidden="true">对</span>
      <span class="gx-versus-name is-right">{{ rightName }}</span>
    </header>

    <div class="gx-versus-row">
      <span class="gx-versus-val">{{ fmt(leftHp) }}</span>
      <span class="gx-versus-track">
        <span class="gx-versus-half is-left">
          <span class="gx-versus-fill" :style="{ width: hpPct(leftHp, hpPeak), background: VIZ_TONE.ink }" />
        </span>
        <span class="gx-versus-half is-right">
          <span class="gx-versus-fill" :style="{ width: hpPct(rightHp, hpPeak), background: VIZ_TONE.sunset }" />
        </span>
      </span>
      <span class="gx-versus-val is-right">{{ fmt(rightHp) }}</span>
    </div>

    <div class="gx-versus-row">
      <span class="gx-versus-val">{{ leftSpeed }}</span>
      <span class="gx-versus-track">
        <span class="gx-versus-half is-left">
          <span class="gx-versus-fill is-thin" :style="{ width: hpPct(leftSpeed, speedPeak), background: VIZ_TONE.ink }" />
        </span>
        <span class="gx-versus-half is-right">
          <span class="gx-versus-fill is-thin" :style="{ width: hpPct(rightSpeed, speedPeak), background: VIZ_TONE.sunset }" />
        </span>
      </span>
      <span class="gx-versus-val is-right">{{ rightSpeed }}</span>
    </div>

    <footer class="gx-versus-foot">
      <span class="gx-versus-key">气血 · 身法</span>
      <span v-if="playerFirst != null" class="gx-versus-chip">
        {{ playerFirst ? '我方先手' : '敌方先手' }}
      </span>
      <span v-if="playerHpPct != null" class="gx-versus-chip">
        收场 {{ Math.round(playerHpPct * 100) }}%
      </span>
    </footer>
  </section>
</template>

<style scoped>
.gx-versus {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}
.gx-versus-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  color: var(--gx-mute);
}
.gx-versus-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--gx-body);
}
.gx-versus-name.is-right { text-align: right; }
.gx-versus-vs {
  padding: 0 4px;
  font-size: 9px;
  letter-spacing: 0.08em;
  color: var(--gx-mute);
}
.gx-versus-row {
  display: grid;
  grid-template-columns: minmax(40px, 4.5em) minmax(0, 1fr) minmax(40px, 4.5em);
  align-items: center;
  gap: 6px;
}
.gx-versus-val {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--gx-font-mono);
  font-size: 9px;
  font-variant-numeric: tabular-nums;
  color: var(--gx-mute);
  transition: color 0.15s ease;
}
.gx-versus-val.is-right { text-align: right; }
.gx-versus-row:hover .gx-versus-val { color: var(--gx-body); }
/* 中缝分开:左右各占半,条从中间向外生长 */
.gx-versus-track {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  height: 6px;
}
.gx-versus-half {
  display: flex;
  height: 100%;
  background: var(--gx-hairline);
  overflow: hidden;
}
.gx-versus-half.is-left { border-radius: var(--gx-pill) 0 0 var(--gx-pill); justify-content: flex-end; }
.gx-versus-half.is-right { border-radius: 0 var(--gx-pill) var(--gx-pill) 0; }
.gx-versus-fill {
  display: block;
  height: 100%;
  transition: width 0.4s cubic-bezier(0.22, 1, 0.36, 1), filter 0.15s ease;
}
.gx-versus-fill.is-thin { opacity: 0.7; }
.gx-versus-row:hover .gx-versus-fill { filter: brightness(1.25); }
.gx-versus-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
  font-size: 9px;
  color: var(--gx-mute);
}
.gx-versus-key { letter-spacing: 0.02em; }
.gx-versus-chip {
  padding: 1px 5px;
  border: 1px solid var(--gx-hairline-strong);
  border-radius: var(--gx-pill);
  color: var(--gx-body);
}
@media (max-width: 360px) {
  .gx-versus-row { grid-template-columns: minmax(34px, 3.6em) minmax(0, 1fr) minmax(34px, 3.6em); }
  .gx-versus-val { font-size: 8px; }
}
@media (prefers-reduced-motion: reduce) {
  .gx-versus-fill,
  .gx-versus-val { transition: none; }
}
:global(.fx-reduced) .gx-versus-fill,
:global(.fx-reduced) .gx-versus-val { transition: none !important; }
</style>
