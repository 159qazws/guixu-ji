<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useActivities } from '@/stores/activities'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { gnValue } from '@/utils/gnum'
import { fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'
import { MYSTERY_DISCOUNT, type MysteryGood } from '@/core/mystery'

// 神秘商店(§17):周末开张、每日一批、卖完不补,另给三次手操刷新。
// 业务逻辑全在 stores/activities(货架确定性派生、售罄落盘),此处只渲染与派发手势。
const act = useActivities()
const res = useResources()
const ui = useUi()

onMounted(() => act.ensure())

const lastLine = ref('')
const discountLabel = `${Math.round(MYSTERY_DISCOUNT * 10)} 折`

function canAfford(g: MysteryGood): boolean {
  return gnValue(res.spiritStone) >= gnValue(g.price)
}

function doReroll() {
  const r = act.rerollMystery()
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('click')
  lastLine.value = ''
  ui.toast('换了新一批货', 'info')
}

function doBuy(g: MysteryGood) {
  const r = act.buyMystery(g.key)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  playSfx('marketDeal')
  lastLine.value = `购下「${g.name}」×${g.qty}`
  ui.toast('成交', 'good')
}
</script>

<template>
  <section class="card" data-block="mystery">
    <div class="flex items-center justify-between">
      <h3 class="card-title">神秘商店</h3>
      <span class="text-[10px] text-ink/40">周末开张 · 每日换货 · {{ discountLabel }}</span>
    </div>
    <div class="gx-rule" />

    <p v-if="!act.mysteryOpen" class="rounded border border-dashed border-hairline-strong px-2 py-3 text-[11px] leading-relaxed text-ink/40">
      神秘商店只在周末(周六 / 周日)开张。平日闭门谢客,静待辰光。
    </p>

    <template v-else>
      <p v-if="lastLine" class="log-line rounded border border-sunset/30 bg-sunset/5 px-2 py-1 text-[11px] text-ink/80">
        {{ lastLine }}
      </p>

      <div class="space-y-1">
        <div
          v-for="g in act.mysteryRows" :key="g.key"
          class="rounded border px-2 py-1.5"
          :class="act.isMysterySold(g.key) ? 'border-hairline opacity-45' : 'border-hairline'"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="min-w-0 truncate text-xs">
              {{ g.name }}<small class="ml-1 text-ink/40">×{{ g.qty }}</small>
              <span v-if="act.isMysterySold(g.key)" class="ml-1 text-[10px] text-ink/35">已售罄</span>
            </span>
            <div class="flex shrink-0 items-center gap-1.5">
              <span class="text-[10px] text-ink/35 line-through">{{ fmtG(g.fullPrice) }} 灵石</span>
              <button
                class="btn btn-xs"
                :disabled="act.isMysterySold(g.key) || !canAfford(g)"
                @click="doBuy(g)"
              >{{ fmtG(g.price) }} 灵石</button>
            </div>
          </div>
          <div class="text-[10px] text-ink/45">{{ g.desc }}</div>
        </div>
      </div>

      <div class="flex items-center justify-between gap-2">
        <p class="text-[10px] leading-relaxed text-ink/40">
          只摆三件,卖完不补;手操刷新可换一批(今日余 {{ act.mysteryRerollLeft }} 次)。当前余额 {{ fmtG(res.spiritStone) }} 灵石。
        </p>
        <button
          class="btn shrink-0 btn-sm"
          :disabled="act.mysteryRerollLeft <= 0"
          @click="doReroll"
        >刷新</button>
      </div>
    </template>
  </section>
</template>
