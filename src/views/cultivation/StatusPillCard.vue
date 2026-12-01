<script setup lang="ts">
/**
 * 状态 + 以药辅道(自 CultivationView 拆出)。
 *
 * 状态:无增益时给空态而不是整段消失 —— 否则玩家以为没这功能。
 * 以药辅道:身上有存货的丹药,点丹交给父层开的详情弹窗,窗内确认才真服。
 */
import { computed } from 'vue'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { useNowTick } from '@/composables/useNowTick'
import { buffDef } from '@/data/buffs'
import { woundMods } from '@/core/defeatPenalty'
import { statModsText } from '@/utils/statFormat'
import { pillDef } from '@/data/pills'
import { qualityByRank } from '@/data/qualities'
import { fmtDuration } from '@/utils/format'
import { playSfx } from '@/core/sfx'

const emit = defineEmits<{ (e: 'open-pill', id: string): void }>()

const cult = useCultivation()
const inv = useInventory()
// 时间源与外壳同一条共享 1s 表,不自己开表
const nowTick = useNowTick()

// 状态行:名称与余时之外,还要写清「它到底加/减了什么」——
// 只挂个名字,玩家看不出这一败亏在哪、这枚丹补在哪。减益走 woundMods(与结算同源)。
const activeBuffs = computed(() =>
  cult.buffs.map((b) => ({
    def: buffDef(b.defId),
    left: Math.max(0, (b.endsAt - nowTick.value) / 1000),
    effect: statModsText(woundMods(b.defId))
  }))
    .filter((x) => x.def)
)

/** 丹药速服:身上有存货的即取即用 */
const quickPills = computed(() =>
  Object.entries(inv.pills)
    .map(([id, count]) => ({ def: pillDef(id), count }))
    .filter((x) => x.def && x.count > 0)
    .slice(0, 4)
)
</script>

<template>
  <!-- 状态:无增益时给空态,而不是整段消失(否则玩家以为没这功能) -->
  <section class="card">
    <div class="text-[11px] text-ink/55">状态</div>
    <div v-if="activeBuffs.length" class="flex flex-wrap gap-1.5">
      <span
        v-for="(b, i) in activeBuffs" :key="i"
        class="rounded border px-2 py-0.5 text-[10px]"
        :class="b.def!.kind === 'bad' ? 'border-sunset/50 text-sunset-soft' : 'border-breeze/50 text-breeze'"
        :data-buff="b.def!.id"
      >
        <span class="block">{{ b.def!.name }} · {{ fmtDuration(b.left) }}</span>
        <span
          v-if="b.effect"
          class="block text-[9px] leading-snug"
          :class="b.def!.kind === 'bad' ? 'text-sunset-soft/75' : 'text-breeze/75'"
          :data-buff-effect="b.def!.id"
        >{{ b.effect }}</span>
      </span>
    </div>
    <p v-else class="rounded border border-dashed border-hairline-strong px-2 py-1.5 text-[10px] leading-relaxed text-ink/35">
      暂无状态加身 —— 服丹药 · 修功法 · 遇奇缘,都会为这段道途续上状态。
    </p>
  </section>

  <!-- 以药辅道:身上有存货的丹药。点丹先看详情,窗内再确认服用 -->
  <section v-if="quickPills.length" class="space-y-1">
    <div class="text-[11px] text-ink/55">以药辅道</div>
    <p class="text-[9px] leading-relaxed text-ink/35">
      下列要点仅在服用对应丹药时适用;点丹药可查看详细说明与服用指导。
    </p>
    <div class="grid grid-cols-2 gap-1.5">
      <button
        v-for="p in quickPills" :key="p.def!.id"
        class="card flex items-center justify-between !p-2 text-left"
        :style="{ borderLeft: `2px solid ${qualityByRank(p.def!.quality).color}` }"
        @click="playSfx('click'); emit('open-pill', p.def!.id)"
      >
        <span class="min-w-0">
          <span class="block truncate text-xs">{{ p.def!.name }}</span>
          <span class="block text-[10px] text-ink/40">存 {{ p.count }}</span>
        </span>
        <span class="text-[10px] text-sunset-soft">详情 ›</span>
      </button>
    </div>
  </section>
</template>
