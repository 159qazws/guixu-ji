<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useActivities } from '@/stores/activities'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { gnValue } from '@/utils/gnum'
import { fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'

// 节日活动(§17):现实日期驱动的档期 —— 档期内灵石产出加成 + 每日赐福 + 档期兑换。
// 非档期绝不出现(入口本身不渲染)。业务逻辑全在 stores/activities,此处只渲染与派发手势。
const act = useActivities()
const res = useResources()
const ui = useUi()

onMounted(() => act.ensure())

const lastLine = ref('')
const exchangeCost = computed(() => act.festivalExchangeCost())
const canExchange = computed(() => gnValue(res.spiritStone) >= gnValue(exchangeCost.value))

function doGift() {
  const r = act.claimFestivalGift()
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('eventPick')
  lastLine.value = `赐福:灵石 +${fmtG(r.stone!)} · 道韵 +${r.wudao}`
  ui.toast('赐福已领', 'good')
}

function doExchange() {
  const r = act.exchangeFestival()
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  playSfx('marketDeal')
  lastLine.value = `已兑「${r.name}」`
  ui.toast('档期之礼已入行囊', 'good')
}
</script>

<template>
  <section class="card" data-block="festival">
    <div class="flex items-center justify-between">
      <h3 class="card-title">节庆 · {{ act.festivalName }}</h3>
      <span class="text-[10px] text-ink/40">档期剩余 {{ act.festivalDaysLeft }} 天</span>
    </div>
    <div class="gx-rule" />

    <p v-if="!act.festivalActive" class="rounded border border-dashed border-hairline-strong px-2 py-3 text-[11px] leading-relaxed text-ink/40">
      眼下非节庆档期。四时流转,静候佳期。
    </p>

    <template v-else>
      <p class="text-[11px] leading-relaxed text-ink/60">{{ act.festivalDef?.desc }}</p>
      <p class="text-[10px] text-sunset-soft/80">
        档期内灵石产出 ×{{ act.festivalBonus.toFixed(1) }}(只加灵石,不加经验与掉落率)
      </p>

      <p v-if="lastLine" class="log-line rounded border border-sunset/30 bg-sunset/5 px-2 py-1 text-[11px] text-ink/80">
        {{ lastLine }}
      </p>

      <!-- 每日赐福 -->
      <div class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1.5">
        <div class="min-w-0">
          <div class="text-xs text-ink/85">每日赐福</div>
          <div class="text-[10px] text-ink/45">灵石 ×1 · 道韵 ×12 · 每日子时刷新</div>
        </div>
        <button
          class="btn btn-primary shrink-0 btn-sm"
          :disabled="!act.festivalGiftCanClaim"
          @click="doGift"
        >{{ act.festivalGiftCanClaim ? '领赐福' : '今日已领' }}</button>
      </div>

      <!-- 档期兑换 -->
      <div class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1.5">
        <div class="min-w-0">
          <div class="text-xs text-ink/85">{{ act.festivalDef?.exchange.name }}</div>
          <div class="text-[10px] text-ink/45">
            道韵 ×{{ act.festivalDef?.exchange.wudao }} · 残页 ×{{ act.festivalDef?.exchange.pages }}
            · 档期法器(保底第 {{ act.festivalDef?.exchange.equipRank }} 档)
          </div>
        </div>
        <button
          class="btn shrink-0 btn-sm"
          :disabled="!act.festivalExchangeCanDo || !canExchange"
          @click="doExchange"
        >{{ act.festivalExchangeCanDo ? `兑 · ${fmtG(exchangeCost)}` : '今日已兑' }}</button>
      </div>

      <p class="text-[10px] leading-relaxed text-ink/35">
        档期一过即收,兑换每日一次;当前余额 {{ fmtG(res.spiritStone) }}。
      </p>
    </template>
  </section>
</template>
