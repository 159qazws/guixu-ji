<script setup lang="ts">
import { useUi } from '@/stores/ui'

/**
 * 轻提示。x.ai 语言:
 *   · 一条胶囊(tip 形),炭灰底 + 发丝描边,不用投影浮在页面之上;
 *   · 三种语气靠**左侧 2px 记号条**区分(白 = 寻常、落日橙 = 要紧、空心 = 成功),
 *     而不是三种底色 —— 一屏出现三条时,底色块会打架,记号条不会;
 *   · 最高 4 条(上限由 store 管),点一下即散。
 */
const ui = useUi()
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-16 z-50 flex flex-col items-center gap-1.5 px-4">
    <TransitionGroup name="toast">
      <div
        v-for="t in ui.toasts" :key="t.id"
        class="toast-line pointer-events-auto cursor-pointer"
        :data-tone="t.tone"
        role="status"
        @click="ui.dismiss(t.id)"
      >{{ t.text }}</div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
/* 胶囊、炭灰底、发丝描边:与卡片同一套「次级表面」,只是更小更薄 */
.toast-line {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 32rem;
  padding: 6px 12px 6px 10px;
  border: 1px solid var(--gx-hairline-strong);
  border-radius: var(--gx-pill);
  background: var(--gx-surface);
  color: var(--gx-body);
  font-size: 12px;
  line-height: 1.4;
  transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.12s ease;
}
/* 记号条:2px 竖条,三种语气只用它区分 */
.toast-line::before {
  content: '';
  flex: none;
  width: 2px;
  height: 12px;
  border-radius: var(--gx-pill);
  background: rgb(255 255 255 / 0.55);
}
.toast-line:hover {
  border-color: rgb(255 255 255 / 0.45);
  background: var(--gx-surface-soft);
}
.toast-line:active {
  transform: scale(0.985);
}
/* 成功:纯白记号条 + 更亮的文字 —— x.ai 用明度表达「好」,不用绿色 */
.toast-line[data-tone='good'] {
  color: var(--gx-ink);
  border-color: rgb(255 255 255 / 0.4);
}
.toast-line[data-tone='good']::before {
  background: var(--gx-ink);
}
/* 要紧:落日橙记号条与描边。全站唯一常驻强调色,只在这里吃一记 */
.toast-line[data-tone='bad'] {
  border-color: rgb(255 122 23 / 0.5);
}
.toast-line[data-tone='bad']::before {
  background: var(--gx-sunset);
}
</style>
