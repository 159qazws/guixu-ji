<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useUi } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { useMarket } from '@/stores/market'
import { useCompanions } from '@/stores/companions'
import { useAdventure } from '@/stores/adventure'
import { repairInfo } from '@/core/cultivationView'
import { BUILDINGS } from '@/data/buildings'
import { nextHint, type HintSnapshot } from '@/data/hints'
import { gnValue } from '@/utils/gnum'
import { playSfx } from '@/core/sfx'
import GlyphIcon from '@/components/GlyphIcon.vue'

// 情境轻提示条:一次只出一条,点「知道了」永不再出。
// 条件全部由 store 现状派生(nextHint 纯函数判定),没有任何后台写入 ——
// 它只在玩家把条件撞出来的时候出现,不催、不弹窗、不挡操作。

const ui = useUi()
const player = usePlayer()
const res = useResources()
const dong = useDongfu()
const market = useMarket()
const comp = useCompanions()
const adv = useAdventure()

// 突破失败是一次性事件(弹窗关掉就没了状态),这里盯一眼 ui.breakthrough:
// 看到一次失败就把「安慰」那条点亮,直到它被看过为止。
const btFailed = ref(false)
watch(() => ui.breakthrough?.ok, (ok) => {
  if (ok === false) btFailed.value = true
})

/** 已解锁建筑里最便宜的下一次升级价(灵石数);没有可升的为 null */
const cheapestBuildingCost = computed<number | null>(() => {
  let min: number | null = null
  for (const b of BUILDINGS) {
    if (!dong.unlockedFor(b.id, player.major)) continue
    const cost = dong.upgradeCost(b.id)
    if (!cost) continue
    const v = gnValue(cost.stone)
    if (min === null || v < min) min = v
  }
  return min
})

const snap = computed<HintSnapshot>(() => ({
  major: player.major,
  expFull: player.expFull,
  btFailed: btFailed.value,
  injured: repairInfo().injured,
  rootsCount: player.linggen?.roots?.length ?? 1,
  stones: gnValue(res.spiritStone),
  cheapestBuildingCost: cheapestBuildingCost.value,
  marketUnlocked: market.unlocked,
  chainStarted: Object.values(adv.eventChains).some((v) => v >= 1),
  following: comp.followingId !== ''
}))

const current = computed(() => nextHint(snap.value, ui.seenHints))

function ack() {
  if (!current.value) return
  ui.markHint(current.value.id)
  playSfx('click')
}
</script>

<template>
  <!-- 外层不接事件(toasts 同款做法),只有条子本身可点 -->
  <div class="pointer-events-none fixed inset-x-0 bottom-28 z-30 flex justify-center px-4">
    <Transition name="toast">
      <div
        v-if="current"
        class="pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-lg border border-sunset/40 bg-canvas/95 p-2.5 shadow-lg"
        data-block="hint-bar"
      >
        <GlyphIcon class="mt-px shrink-0 text-sunset-soft" name="star" :size="12" />
        <p class="min-w-0 flex-1 text-xs leading-relaxed text-ink/85">{{ current.text }}</p>
        <button
          class="shrink-0 rounded border border-sunset/50 px-2 py-0.5 text-[11px] text-sunset-soft transition hover:bg-sunset/15"
          @click="ack"
        >知道了</button>
      </div>
    </Transition>
  </div>
</template>
