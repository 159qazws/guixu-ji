<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDivine, type DivineOutcome } from '@/stores/divine'
import { useEndgame } from '@/stores/endgame'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { ARTIFACTS, ARTIFACT_EFFECT_TEXT, artifactDef, type ArtifactDef } from '@/data/artifacts'
import { qualityByRank } from '@/data/qualities'
import { ESSENCE_COST_BY_QUALITY } from '@/core/divine'
import { gnValue } from '@/utils/gnum'
import { fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'

// 八卦摊:坊市角落的卦摊,灵石抽**已有法宝**,完全单机。
// 本组件只渲染与派发手势;账本/去重/保底资格全在 stores/divine。
// 视觉语言与坊市同区:.card / .card-title / .gx-rule,零图片零依赖。

const divine = useDivine()
const eg = useEndgame()
const res = useResources()
const ui = useUi()

/** 最近一卦的结果(即时开,不做十连动画资产) */
const last = ref<DivineOutcome | null>(null)
const lastDef = computed<ArtifactDef | undefined>(() =>
  last.value?.id ? artifactDef(last.value.id) : undefined
)

const canAsk = computed(() =>
  divine.freeToday || gnValue(res.spiritStone) >= gnValue(divine.price)
)

function doAsk() {
  const r = divine.ask()
  if (!r.ok) {
    ui.toast(r.reason ?? '卦象未成', 'bad')
    return
  }
  last.value = r
  // 新宝到手 = 上扬琶音;重复折精 = 铜钱叮(精华也是钱)
  playSfx(r.duplicate ? 'marketDeal' : 'breakthroughOk')
}

function doRedeem(id: string) {
  const r = divine.redeem(id)
  if (!r.ok) {
    ui.toast(r.reason ?? '兑换不成', 'bad')
    return
  }
  playSfx('breakthroughOk')
  ui.toast(`法宝「${artifactDef(id)?.name ?? ''}」已入囊中`, 'good')
}

/** 兑换行:品质高者在前,同品按入摊阶;每件带解锁/持有/精华价状态 */
const redeemRows = computed(() =>
  [...ARTIFACTS]
    .sort((a, b) => (b.quality - a.quality) || (a.fromTier - b.fromTier) || a.name.localeCompare(b.name))
    .map((def) => ({
      def,
      color: qualityByRank(def.quality).color,
      qualityName: qualityByRank(def.quality).name,
      owned: eg.artifacts.includes(def.id),
      locked: def.fromTier > divine.tier,
      cost: ESSENCE_COST_BY_QUALITY[def.quality] ?? 0,
      affordable: divine.essences >= (ESSENCE_COST_BY_QUALITY[def.quality] ?? Infinity)
    }))
)
</script>

<template>
  <section class="card" data-block="divine">
    <div class="flex items-center justify-between">
      <h3 class="card-title">八卦摊</h3>
      <span class="text-[10px] text-ink/40">灵石 {{ fmtG(res.spiritStone) }} · 每日首卦免费</span>
    </div>

    <!-- 卜卦 -->
    <div class="flex items-center justify-between gap-2">
      <p class="text-[10px] leading-relaxed text-ink/45">
        摊中只摆首领身上掉得出的法宝,随境界铺货 —— 今日摊中
        <span class="tnum text-sunset-soft">{{ divine.pool.length }}</span> 件。
        重复的卦不发第二件,化作<span class="text-sunset-soft/80">法宝精华</span>,可直接兑宝。
      </p>
      <button
        class="btn btn-primary shrink-0 btn-sm"
        :disabled="!canAsk"
        @click="doAsk"
      >
        {{ divine.freeToday ? '免费卜卦' : `卜卦 · ${fmtG(divine.price)} 灵石` }}
      </button>
    </div>

    <!-- 即时开卦结果条:名/品质色/主动技;重复件显示化作精华 -->
    <div v-if="last && lastDef" class="rounded border px-2 py-1.5"
         :class="last.duplicate ? 'border-sunset/40 bg-sunset/10' : 'border-sunset/55 bg-sunset/5'">
      <div class="flex items-center justify-between gap-2 text-xs">
        <span class="min-w-0 truncate" :style="{ color: lastDef ? qualityByRank(lastDef.quality).color : '' }">
          {{ lastDef.name }}
          <small class="text-ink/40">{{ qualityByRank(lastDef.quality).name }}</small>
          <span v-if="last.free" class="ml-1 text-[10px] text-breeze/80">免费卦</span>
        </span>
        <span v-if="last.duplicate" class="shrink-0 text-[11px] text-sunset-soft">
          已在囊中 · 化作精华 +{{ last.essenceGained }}
        </span>
        <span v-else class="shrink-0 text-[10px] text-breeze">◆ 新宝入手</span>
      </div>
      <div v-if="!last.duplicate" class="mt-0.5 text-[10px] text-ink/50">
        主动「{{ lastDef.active.name }}」{{ lastDef.active.desc }} · {{ ARTIFACT_EFFECT_TEXT[lastDef.active.effect] }}
      </div>
    </div>

    <div class="gx-rule" />

    <!-- 精华保底兑换 -->
    <div class="flex items-center justify-between">
      <span class="text-[10px] text-ink/45">法宝精华</span>
      <span class="tnum text-[11px] text-sunset-soft">{{ divine.essences }}</span>
    </div>
    <div class="space-y-1">
      <div
        v-for="row in redeemRows" :key="row.def.id"
        class="flex items-center justify-between gap-2 rounded border px-2 py-1"
        :class="[
          row.owned ? 'border-hairline opacity-45' : row.locked ? 'border-dashed border-hairline opacity-60' : 'border-hairline'
        ]"
      >
        <span class="min-w-0 truncate text-xs" :style="{ color: row.color }">
          {{ row.def.name }}
          <small class="text-ink/40">{{ row.qualityName }}</small>
          <small class="ml-1 text-ink/35">{{ row.def.active.desc }}</small>
        </span>
        <span class="flex shrink-0 items-center gap-1.5">
          <span v-if="row.owned" class="text-[10px] text-ink/40">已得</span>
          <span v-else-if="row.locked" class="text-[10px] text-ink/35">{{ row.def.fromTier }} 阶入摊</span>
          <button
            v-else
            class="btn btn-xs"
            :disabled="!row.affordable"
            @click="doRedeem(row.def.id)"
          >兑 {{ row.cost }} 精</button>
        </span>
      </div>
    </div>
    <p class="text-[10px] leading-relaxed text-ink/40">
      兑价按各品期望卦数折算:q5 一宝约合二百六十卦的重复精华 —— 保底不改获取快慢,只把运气折成确定性。
    </p>
  </section>
</template>
