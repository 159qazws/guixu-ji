<script setup lang="ts">
import { useUi } from '@/stores/ui'
import { playSfx } from '@/core/sfx'

/**
 * 图例入口:说明段已收进指引的「图例」栏,原址只留这一行。
 * 点一下开指引、切到图例栏,并高亮 / 滚到 legend 指定的那一条 —— 说明没丢,只是挪了个整齐处。
 */
const props = defineProps<{
  /** 要定位的图例 id(data/guide 的 GUIDE_LEGENDS) */
  legend: string
}>()
const ui = useUi()

function open() {
  playSfx('click')
  ui.openGuide(props.legend)
}
</script>

<template>
  <button
    class="flex w-full items-center justify-between gap-2 rounded border border-dashed border-hairline-strong bg-canvas/30 px-2 py-1 text-left text-[10px] text-ink/40 transition active:translate-y-px"
    :data-guide-link="legend"
    @click="open"
  >
    <span>详见「指引 · 图例」</span>
    <span class="shrink-0 text-sunset-soft/80">打开 ▸</span>
  </button>
</template>
