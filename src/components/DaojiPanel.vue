<script setup lang="ts">
/**
 * 角色页「道基」小格:陈列已刻道基(最多 3 枚)。
 * 只读 game.gateMarks 与 data/realmGates;规则词条实际由 player.finalStats 消费。
 */
import { computed } from 'vue'
import { useGame } from '@/stores/game'
import { gateMarkDef, gateMarkEffectText, GATE_MARK_MAX } from '@/data/realmGates'
import GlyphIcon from '@/components/GlyphIcon.vue'

const game = useGame()
const marks = computed(() => game.gateMarks.map((id) => gateMarkDef(id)).filter((m): m is NonNullable<typeof m> => !!m))
</script>

<template>
  <section class="card" data-block="gate-marks">
    <div class="flex items-center justify-between">
      <h3 class="card-title">道基 · 规则</h3>
      <span class="text-[10px] text-ink/40">{{ marks.length }}/{{ GATE_MARK_MAX }} · 到十层之数遇道关</span>
    </div>
    <div class="gx-rule"></div>
    <div v-if="!marks.length" class="text-[11px] leading-relaxed text-ink/45">
      尚未刻下道基。破境至第 10、20……120 层时,关前会有一道两难题;直面或借外物成功,可刻一枚。
    </div>
    <div v-else class="space-y-1">
      <div
        v-for="m in marks" :key="m.id"
        class="rounded border border-hairline px-2 py-1.5"
        :title="`${m.source}${m.side ? ` · ${m.side}` : ''}`"
      >
        <div class="flex items-baseline gap-1.5">
          <GlyphIcon name="seal" :size="11" />
          <span class="font-kai text-[12px] text-sunset-soft">{{ m.name }}</span>
          <span class="text-[10px] text-ink/35">{{ m.source }}</span>
        </div>
        <p class="text-[10px] leading-snug text-ink/60">{{ gateMarkEffectText(m) }}</p>
        <p v-if="m.side" class="text-[10px] leading-snug text-sunset-soft/75">{{ m.side }}</p>
      </div>
    </div>
  </section>
</template>
