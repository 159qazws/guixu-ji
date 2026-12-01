<script setup lang="ts">
/**
 * 地脉全录 · 纪念卷
 *
 * 只在 21/21 后由图鉴全录摘要打开。它把已经入册的 21 处地脉重新排成一本
 * 可通读的“卷”:每处先见守人,再见两味土贡,最后六类题记。
 *
 * 纪律:
 *  · 只读 `landmarkLoreRows(adv.cleared)`,不写任何 store;
 *  · 不发灵石/土贡/道韵,不改战力;
 *  · 未全录时入口不出现,组件也不主动取 store 以外的数据。
 */
import { computed } from 'vue'
import { useAdventure } from '@/stores/adventure'
import {
  landmarkLoreRows,
  LANDMARK_BOOK_TYPES
} from '@/data/gridLandmarkLore'

const emit = defineEmits<{ (e: 'close'): void }>()

const adv = useAdventure()
const rows = computed(() => landmarkLoreRows(adv.cleared))

const regionTotal = computed(() => rows.value.length)
const keeperTotal = computed(() => rows.value.filter((r) => r.keeper).length)
const tributeTotal = computed(() => rows.value.reduce((n, r) => n + r.tributes.length, 0))
const lineTotal = computed(() => rows.value.reduce((n, r) => n + r.lines.length, 0))
const typeTotal = LANDMARK_BOOK_TYPES.length

function close() {
  emit('close')
}
</script>

<template>
  <div
    class="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-2 sm:p-4"
    data-landmark-atlas="1"
    role="dialog"
    aria-modal="true"
    aria-label="地脉全录纪念卷"
    @click.self="close"
  >
    <div class="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-bronze/40 bg-canvas shadow-2xl">
      <header class="flex shrink-0 items-start justify-between gap-3 border-b border-hairline px-3 py-2.5 sm:px-4">
        <div class="min-w-0">
          <div class="text-base font-medium text-bronze-bright sm:text-lg">地脉全录</div>
          <div class="mt-0.5 text-[10px] leading-relaxed text-ink/45 sm:text-[11px]">
            二十一处 · 纪念卷。只录守人、土贡与题记，不增属性，不发奖励。
          </div>
        </div>
        <button class="btn btn-sm shrink-0" data-landmark-atlas-close="1" @click="close">收卷</button>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4" data-landmark-atlas-scroll="1">
        <section class="grid grid-cols-2 gap-1.5 sm:grid-cols-4" data-landmark-atlas-stats>
          <div class="rounded border border-hairline bg-void-800/40 px-2 py-1.5">
            <div class="text-[10px] text-ink/40">地脉</div>
            <div class="text-sm text-bronze-bright"><span class="tnum">{{ regionTotal }}</span> 处</div>
          </div>
          <div class="rounded border border-hairline bg-void-800/40 px-2 py-1.5">
            <div class="text-[10px] text-ink/40">守人</div>
            <div class="text-sm text-bronze-bright"><span class="tnum">{{ keeperTotal }}</span> 位</div>
          </div>
          <div class="rounded border border-hairline bg-void-800/40 px-2 py-1.5">
            <div class="text-[10px] text-ink/40">土贡</div>
            <div class="text-sm text-bronze-bright"><span class="tnum">{{ tributeTotal }}</span> 味</div>
          </div>
          <div class="rounded border border-hairline bg-void-800/40 px-2 py-1.5">
            <div class="text-[10px] text-ink/40">题记</div>
            <div class="text-sm text-bronze-bright"><span class="tnum">{{ lineTotal }}</span> 条</div>
          </div>
        </section>

        <div class="mt-2 text-[10px] leading-relaxed text-ink/35">
          每处按「地脉人物 → 土贡 → 六类地标」排列；六类共 {{ typeTotal }} 目，支线与名场不记。
        </div>

        <section class="mt-3 space-y-2">
          <div
            v-for="r in rows"
            :key="r.regionId"
            class="rounded border border-hairline/70 bg-void-800/25 px-2.5 py-2"
            :data-landmark-atlas-region="r.regionId"
          >
            <div class="flex items-baseline justify-between gap-2 border-b border-hairline/50 pb-1.5">
              <span class="min-w-0 truncate text-sm text-bronze-bright">{{ r.regionName }}</span>
              <span class="shrink-0 text-[10px] text-ink/35">第 {{ r.chapter }} 章 · {{ r.seenCount }}/6</span>
            </div>

            <div v-if="r.keeper" class="mt-1.5" :data-landmark-atlas-keeper="r.regionId">
              <div class="flex items-baseline gap-2">
                <span class="text-[11px] text-sunset-soft">{{ r.keeper.name }}</span>
                <span class="text-[9px] text-ink/35">{{ r.keeper.role }}</span>
              </div>
              <p class="mt-0.5 text-[10px] leading-relaxed text-ink/45">{{ r.keeper.line }}</p>
            </div>

            <div v-if="r.tributes.length" class="mt-1.5 border-t border-hairline/50 pt-1.5">
              <div class="text-[9px] text-bronze-bright/70">土贡 · {{ r.tributes.length }} 味</div>
              <div class="mt-1 grid gap-1 sm:grid-cols-2">
                <div
                  v-for="t in r.tributes"
                  :key="`${r.regionId}:${t.id}`"
                  class="rounded bg-hairline/30 px-1.5 py-1"
                  data-landmark-atlas-tribute
                >
                  <div class="flex items-baseline justify-between gap-2">
                    <span class="text-[10px] text-sunset-soft">{{ t.name }}</span>
                    <span class="shrink-0 text-[9px] text-ink/35">{{ t.rank }} 品 · {{ t.use }}</span>
                  </div>
                  <div class="mt-0.5 text-[10px] leading-relaxed text-ink/40">{{ t.note }}</div>
                </div>
              </div>
            </div>

            <div class="mt-1.5 border-t border-hairline/50 pt-1.5">
              <div class="text-[9px] text-bronze-bright/70">六类题记</div>
              <div class="mt-1 grid gap-x-3 gap-y-1 sm:grid-cols-2">
                <div
                  v-for="line in r.lines"
                  :key="`${r.regionId}:${line.type}`"
                  class="flex items-start gap-1.5"
                  data-landmark-atlas-line
                >
                  <span class="w-[2.9rem] shrink-0 rounded bg-hairline/60 px-1 text-center text-[9px] leading-4 text-sunset-soft">{{ line.name }}</span>
                  <span class="text-[10px] leading-relaxed text-ink/50">{{ line.text }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div class="mt-3 border-t border-hairline/70 pt-2 text-center text-[10px] leading-relaxed text-ink/35">
          二十一处走遍，字与人都留在册里。<br>此卷不换战力，只证明你确实走过。
        </div>
      </div>
    </div>
  </div>
</template>
