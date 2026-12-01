<script setup lang="ts">
/**
 * 层阶图(图像化组件):把「一层一层往上爬」的过程竖着摆出来。
 *
 * 用于镇虚塔这类无尽阶梯:已过实心、当前带环、未至空心;
 * 守将层改方点并染朱色 —— 一眼看出下一个硬关口在哪。
 *
 * 只读,不占 Tab 焦点;整组 role=list,当前行挂 aria-current="step",
 * 读屏器念「第 12 层 当前」而不是一串没有归属的数字。
 */
import { computed } from 'vue'

export type LadderState = 'done' | 'current' | 'todo'
export type LadderStep = {
  key: string | number
  label: string
  state: LadderState
  hint?: string
  /** 守将层:方点 + 朱色 */
  guardian?: boolean
}

const props = withDefaults(defineProps<{
  steps: LadderStep[]
  label: string
  /** 超出高度后内部滚动,不把整张卡拉长 */
  maxHeight?: number
}>(), { maxHeight: 200 })

const ariaText = computed(() =>
  `${props.label}:` + props.steps.map((s) =>
    `${s.label} ${s.state === 'done' ? '已过' : s.state === 'current' ? '当前' : '未至'}${s.guardian ? '，守将' : ''}`
  ).join(',')
)
</script>

<template>
  <div
    class="gx-ladder"
    role="list"
    :aria-label="ariaText"
    :style="{ maxHeight: `${maxHeight}px` }"
  >
    <div
      v-for="(s, i) in steps" :key="s.key"
      class="gx-ladder-row"
      :class="[`is-${s.state}`, s.guardian && 'is-guardian', i === 0 && 'is-first', i === steps.length - 1 && 'is-last']"
      role="listitem"
      :aria-current="s.state === 'current' ? 'step' : undefined"
    >
      <span class="gx-ladder-rail" aria-hidden="true">
        <span class="gx-ladder-node" />
      </span>
      <span class="gx-ladder-text">
        <span class="gx-ladder-label">{{ s.label }}</span>
        <span v-if="s.hint" class="gx-ladder-hint">{{ s.hint }}</span>
      </span>
    </div>
  </div>
</template>

<style scoped>
.gx-ladder {
  display: flex;
  flex-direction: column;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 2px 0;
  scrollbar-width: thin;
  scrollbar-color: var(--gx-hairline-strong) transparent;
}
.gx-ladder::-webkit-scrollbar { width: 4px; }
.gx-ladder::-webkit-scrollbar-thumb { background: var(--gx-hairline-strong); border-radius: var(--gx-pill); }
.gx-ladder-row {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  align-items: start;
  gap: 6px;
  min-height: 26px;
}
.gx-ladder-rail {
  position: relative;
  display: flex;
  justify-content: center;
  align-self: stretch;
}
/* 发丝连线:上半截接上一层,下半截接下一层;首尾各断一截 */
.gx-ladder-rail::before,
.gx-ladder-rail::after {
  content: '';
  position: absolute;
  left: 50%;
  width: 1px;
  background: var(--gx-hairline-strong);
  transform: translateX(-50%);
}
.gx-ladder-rail::before { top: 0; bottom: 50%; }
.gx-ladder-rail::after { top: 50%; bottom: 0; }
.gx-ladder-row.is-first .gx-ladder-rail::before,
.gx-ladder-row.is-last .gx-ladder-rail::after { content: none; }
/* 已过这段的连线提亮一档:走过的路看得见 */
.gx-ladder-row.is-done .gx-ladder-rail::after {
  background: color-mix(in srgb, var(--gx-ink) 45%, transparent);
}
.gx-ladder-node {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  width: 8px;
  height: 8px;
  margin-top: 8px;
  border: 1px solid var(--gx-hairline-strong);
  border-radius: 50%;
  background: var(--gx-canvas);
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.gx-ladder-row.is-done .gx-ladder-node {
  border-color: var(--gx-ink);
  background: var(--gx-ink);
}
.gx-ladder-row.is-current .gx-ladder-node {
  border-color: var(--gx-ink);
  box-shadow: 0 0 0 3px rgb(255 255 255 / 0.08);
}
.gx-ladder-row.is-current .gx-ladder-node::after {
  content: '';
  position: absolute;
  inset: 2px;
  border-radius: 50%;
  background: var(--gx-ink);
}
/* 守将层:方点 + 朱色,和普通层分开 */
.gx-ladder-row.is-guardian .gx-ladder-node { border-radius: 2px; }
.gx-ladder-row.is-guardian.is-done .gx-ladder-node {
  border-color: var(--gx-sunset);
  background: var(--gx-sunset);
}
.gx-ladder-row.is-guardian.is-current .gx-ladder-node { border-color: var(--gx-sunset); }
.gx-ladder-row.is-guardian.is-current .gx-ladder-node::after { background: var(--gx-sunset); }

.gx-ladder-text {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  padding: 4px 2px 4px 0;
}
.gx-ladder-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: var(--gx-mute);
  transition: color 0.15s ease;
}
.gx-ladder-row.is-done .gx-ladder-label { color: var(--gx-body); }
.gx-ladder-row.is-current .gx-ladder-label { color: var(--gx-ink); font-weight: 600; }
.gx-ladder-hint {
  flex: none;
  font-size: 9px;
  color: var(--gx-mute);
}
.gx-ladder-row.is-guardian .gx-ladder-hint { color: var(--gx-sunset-soft); }
@media (prefers-reduced-motion: reduce) {
  .gx-ladder-node,
  .gx-ladder-label { transition: none; }
}
:global(.fx-reduced) .gx-ladder-node,
:global(.fx-reduced) .gx-ladder-label { transition: none !important; }
</style>
