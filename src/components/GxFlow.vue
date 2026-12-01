<script setup lang="ts">
/**
 * 流程步进图(图像化组件)。
 *
 * 用于「这条路走到哪了」:主线章节的战斗/剧情节点、破境步骤、开荒顺序。
 * 横向排布 + 发丝连线;窄屏整条可横向滑动(带 snap),不压缩成看不清的小点。
 *
 * 状态只有四档:已过(done)/ 当前(current)/ 未至(todo)/ 可选(optional)。
 * 可点击的节点才渲染成 button —— 纯展示的节点不占 Tab 焦点。
 */
export type FlowState = 'done' | 'current' | 'todo' | 'optional'
export type FlowStep = {
  id: string
  label: string
  state: FlowState
  hint?: string
  clickable?: boolean
}

withDefaults(defineProps<{
  steps: FlowStep[]
  label?: string
}>(), { label: '流程' })

const emit = defineEmits<{ (e: 'select', id: string): void }>()
function pick(s: FlowStep) {
  if (s.clickable !== false) emit('select', s.id)
}
</script>

<template>
  <div class="gx-flow-scroll" role="group" :aria-label="label">
    <div class="gx-flow">
      <div
        v-for="(s, i) in steps" :key="s.id"
        class="gx-flow-step"
        :class="[`is-${s.state}`, i === 0 && 'is-first', i === steps.length - 1 && 'is-last']"
      >
        <component
          :is="s.clickable === false ? 'div' : 'button'"
          class="gx-flow-node"
          :type="s.clickable === false ? undefined : 'button'"
          :title="s.hint"
          :disabled="s.clickable === false ? undefined : false"
          @click="pick(s)"
        >
          <span class="gx-flow-mark" aria-hidden="true">
            <svg v-if="s.state === 'done'" viewBox="0 0 10 10" class="gx-flow-check">
              <path d="M2 5.2 L4.1 7.3 L8 3.2" fill="none" stroke="currentColor" stroke-width="1.4"
                    stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
          <span class="gx-flow-text">
            <span class="gx-flow-label">{{ s.label }}</span>
            <span v-if="s.hint" class="gx-flow-hint">{{ s.hint }}</span>
          </span>
        </component>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gx-flow-scroll {
  overflow-x: auto;
  overflow-y: hidden;
  padding: 2px 0 3px;
  scroll-snap-type: x proximity;
  scrollbar-width: thin;
  scrollbar-color: var(--gx-hairline-strong) transparent;
}
.gx-flow-scroll::-webkit-scrollbar { height: 4px; }
.gx-flow-scroll::-webkit-scrollbar-thumb { background: var(--gx-hairline-strong); border-radius: var(--gx-pill); }
.gx-flow {
  display: flex;
  align-items: flex-start;
  min-width: 100%;
  width: max-content;
}
.gx-flow-step {
  position: relative;
  flex: 1 0 76px;
  min-width: 76px;
  max-width: 150px;
  padding-top: 20px;
  scroll-snap-align: start;
}
/* 连线:发丝从上一节点中点到下一节点中点,首尾各留半截 */
.gx-flow-step::before,
.gx-flow-step::after {
  content: '';
  position: absolute;
  top: 9px;
  border-top: 1px solid var(--gx-hairline-strong);
}
.gx-flow-step::before { left: 0; right: 50%; }
.gx-flow-step::after { left: 50%; right: 0; }
.gx-flow-step.is-first::before,
.gx-flow-step.is-last::after { content: none; }
.gx-flow-step.is-done::before,
.gx-flow-step.is-current::before { border-top-color: var(--gx-ink); opacity: 0.5; }

.gx-flow-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 100%;
  padding: 0 2px 2px;
  border: 0;
  background: none;
  text-align: center;
  cursor: pointer;
  border-radius: var(--gx-radius);
  transition: background-color 0.15s ease;
}
.gx-flow-node:disabled { cursor: default; }
.gx-flow-node:hover { background: var(--gx-surface-soft); }
.gx-flow-node:focus-visible {
  outline: 2px solid var(--gx-ink);
  outline-offset: 1px;
}

/* 节点标记压在连线中点上:未至空心、当前白环、已过实心 */
.gx-flow-mark {
  position: absolute;
  top: 2px;
  left: 50%;
  transform: translateX(-50%);
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1px solid var(--gx-hairline-strong);
  background: var(--gx-canvas);
  color: var(--gx-canvas);
  transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.15s ease;
}
.gx-flow:hover .gx-flow-mark { transform: translateX(-50%) scale(1.06); }
.gx-flow-check { width: 9px; height: 9px; }
.gx-flow-step.is-done .gx-flow-mark {
  border-color: var(--gx-ink);
  background: var(--gx-ink);
  color: var(--gx-canvas);
}
.gx-flow-step.is-current .gx-flow-mark {
  border-color: var(--gx-ink);
  box-shadow: 0 0 0 3px rgb(255 255 255 / 0.1);
}
.gx-flow-step.is-current .gx-flow-mark::after {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--gx-ink);
}
.gx-flow-step.is-optional .gx-flow-mark { border-style: dashed; }

.gx-flow-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.gx-flow-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  line-height: 1.25;
  color: var(--gx-mute);
  transition: color 0.15s ease;
}
.gx-flow-step.is-done .gx-flow-label { color: var(--gx-body); }
.gx-flow-step.is-current .gx-flow-label { color: var(--gx-ink); }
.gx-flow-node:hover .gx-flow-label { color: var(--gx-ink); }
.gx-flow-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 8px;
  color: var(--gx-mute);
}
@media (max-width: 360px) {
  .gx-flow-step { flex-basis: 66px; min-width: 66px; }
  .gx-flow-label { font-size: 9px; }
}
@media (prefers-reduced-motion: reduce) {
  .gx-flow-node,
  .gx-flow-mark,
  .gx-flow-label { transition: none; }
  .gx-flow:hover .gx-flow-mark { transform: translateX(-50%); }
}
:global(.fx-reduced) .gx-flow-node,
:global(.fx-reduced) .gx-flow-mark,
:global(.fx-reduced) .gx-flow-label { transition: none !important; }
:global(.fx-reduced) .gx-flow:hover .gx-flow-mark { transform: translateX(-50%); }
</style>
