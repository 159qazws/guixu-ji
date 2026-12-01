<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useActivities } from '@/stores/activities'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { PIG_DAILY_CAP_N, PIG_DEPOSIT_RATE, PIG_STAGES } from '@/core/piggy'
import { stoneByTier } from '@/core/formulas'
import { fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'

// 福猪储蓄(§17 金猪送福的离线化改造):挂机灵石产出的极小一撮自动存入,
// 分档存满即可开启取回并获赠。业务逻辑全在 stores/activities,此处只渲染与派发手势。
const act = useActivities()
const res = useResources()
const ui = useUi()

onMounted(() => act.syncPig())

const lastLine = ref('')
const ratePct = Math.round(PIG_DEPOSIT_RATE * 100)

/** 各档门槛折算到本阶的石量(仅展示用) */
function stageStone(needN: number): string {
  return `${fmtG(stoneByTier(act.tier, needN))} 灵石`
}
/** 当前已存点数 → 本阶石量 */
const savedStone = computed(() => fmtG(stoneByTier(act.tier, act.pigSavedN)))
/** 距离下一档还差多少点(全满为 0) */
const nextGap = computed(() => {
  const stage = act.pigStage
  const next = PIG_STAGES[stage]
  return next ? Math.max(0, next.needN - act.pigSavedN) : 0
})

function doOpen() {
  const r = act.openPig()
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('marketDeal')
  lastLine.value = `开启「${PIG_STAGES[(r.stage ?? 1) - 1].name}」:本金 + 赠 ${r.bonusN} 点,共得灵石 ${fmtG(r.stone!)}`
  ui.toast('福猪已开', 'good')
}
</script>

<template>
  <section class="card" data-block="piggy">
    <div class="flex items-center justify-between">
      <h3 class="card-title">福猪储蓄</h3>
      <span class="text-[10px] text-ink/40">日产出的 {{ ratePct }}% 自动存入 · 每日上限 {{ PIG_DAILY_CAP_N }} 点</span>
    </div>
    <div class="gx-rule" />

    <p v-if="lastLine" class="log-line rounded border border-sunset/30 bg-sunset/5 px-2 py-1 text-[11px] text-ink/80">
      {{ lastLine }}
    </p>

    <div class="flex items-center justify-between text-[11px] text-ink/60">
      <span>今日已存 <span class="tnum text-sunset-soft">{{ act.pigDepositedTodayN }}</span> / {{ PIG_DAILY_CAP_N }} 点</span>
      <span class="tnum">余上限 {{ act.pigDailyLeftN }} 点(约 {{ fmtG(act.pigDailyCapStone) }} 灵石)</span>
    </div>

    <div class="grid grid-cols-3 gap-1">
      <div
        v-for="row in act.pigRows" :key="row.def.id"
        class="rounded border px-2 py-1.5 text-center"
        :class="row.filled ? 'border-sunset/50 bg-sunset/10' : row.isNext ? 'border-sunset/60 bg-sunset/5' : 'border-hairline'"
      >
        <div class="text-[11px]" :class="row.filled ? 'text-sunset-soft' : 'text-ink/70'">{{ row.def.name }}</div>
        <div class="tnum text-[10px] text-ink/45">{{ row.def.needN }} 点 / 赠 {{ Math.round(row.def.bonusRate * 100) }}%</div>
        <div class="text-[9px] text-ink/35">{{ stageStone(row.def.needN) }}</div>
      </div>
    </div>

    <div class="flex items-center justify-between gap-2">
      <p class="text-[10px] leading-relaxed text-ink/40">
        已存 <span class="tnum text-ink/70">{{ act.pigSavedN }}</span> 点(约 {{ savedStone }} 灵石)。
        <template v-if="act.pigStage > 0">已满一档,可开启取回并获赠。</template>
        <template v-else>距下一档还差 <span class="tnum">{{ nextGap }}</span> 点。</template>
      </p>
      <button
        class="btn btn-primary shrink-0 btn-sm"
        :disabled="act.pigStage <= 0"
        @click="doOpen"
      >{{ act.pigStage > 0 ? `开启 · 得 ${fmtG(act.pigPreviewStone)} 灵石` : '尚未存满' }}</button>
    </div>
    <p class="text-[10px] leading-relaxed text-ink/35">
      存入从行囊扣除等额灵石(存入 = 挪进猪肚子),开启时连本带赠一并归还。日上限到顶即不再累积。
      当前余额 {{ fmtG(res.spiritStone) }} 灵石。
    </p>
  </section>
</template>
