<script setup lang="ts">
/**
 * 一世总结:转世确认后的收束页。
 *
 * 顶部是派生结局(大字 + 收束短句 —— 短句、动作收束、忌说教),
 * 下面把这一生折成几行真值。数据在 confirmReincarnation 清场**之前**抄好,
 * 这里只负责呈现,不做任何结算。
 */
import type { LifeSummary } from '@/data/endings'
import { endingDef } from '@/data/endings'

const props = defineProps<{ summary: LifeSummary }>()

const ending = endingDef(props.summary.endingId)

/** 两位数往上就不再追零头:总结是回望,不是账本 */
const stonesText = formatStones(props.summary.stonesEarned)
function formatStones(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(1).replace(/\.0$/, '')} 亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(1).replace(/\.0$/, '')} 万`
  return String(Math.floor(n))
}
</script>

<template>
  <div class="space-y-3" data-block="rebirth-summary">
    <!-- 结局大字 -->
    <div v-if="ending" class="text-center">
      <div class="pop-in text-3xl tracking-[0.5em] text-sunset-soft" data-ending-seal>{{ ending.seal }}</div>
      <div class="mt-1 text-xs text-ink/45">结局 · {{ ending.name }}</div>
      <p v-for="(line, i) in ending.lines" :key="i" class="stagger-row text-xs leading-relaxed text-ink/70" :style="{ animationDelay: `${200 + i * 180}ms` }">
        {{ line }}
      </p>
    </div>

    <div class="gx-rule" />

    <!-- 这一世的账 -->
    <div class="space-y-1 text-xs text-ink/60">
      <div class="flex justify-between"><span class="text-ink/40">此生</span><span>第 {{ summary.life }} 世 · 历时 {{ summary.days }} 日</span></div>
      <div class="flex justify-between"><span class="text-ink/40">止于</span><span>{{ summary.ageYears }} 岁 · {{ summary.realmName }}</span></div>
      <div class="flex justify-between"><span class="text-ink/40">斩关</span><span>{{ summary.bossKills }} 位首领</span></div>
      <div class="flex justify-between"><span class="text-ink/40">奇缘</span><span>走完 {{ summary.chainsDone }} 条链</span></div>
      <div class="flex justify-between"><span class="text-ink/40">入账</span><span>灵石 {{ stonesText }}</span></div>
      <div class="flex justify-between"><span class="text-ink/40">名场面</span><span>{{ summary.highlight }}</span></div>
    </div>

    <!-- 本世成就 -->
    <div v-if="summary.achievements.length" class="rounded border border-sunset/30 bg-canvas-card/40 px-2 py-1.5">
      <div class="text-[10px] text-ink/40">本世达成</div>
      <div class="mt-0.5 flex flex-wrap gap-1">
        <span v-for="nm in summary.achievements" :key="nm" class="rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">{{ nm }}</span>
      </div>
    </div>
  </div>
</template>
