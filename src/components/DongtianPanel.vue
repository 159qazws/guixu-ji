<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { useDongtian } from '@/stores/dongtian'
import { DONGTIAN_SLOT_MAX, dongtianCost } from '@/core/dongtian'
import { gnValue } from '@/utils/gnum'
import GlyphIcon from '@/components/GlyphIcon.vue'
import InkEmpty from '@/components/InkEmpty.vue'

/**
 * 洞天福地面板:域外一方小世界的开辟与安府。
 *
 * 只读 useDongtian 的 owned / housed;「开辟价」「本体词条」一律问 core/dongtian 的唯一出口(不自算);
 * 府中洞天的词条经 player 注入位进 finalStats —— 本面板只展示,不落地加成。
 */
const ui = useUi()
const player = usePlayer()
const dt = useDongtian()

const MOD_LABELS: Record<string, number | string> = {
  attackPct: '攻击', defensePct: '防御', hpPct: '气血', critRate: '暴击', critDamage: '暴伤',
  luck: '气运', cultivationSpeed: '修速', dropRate: '掉落', damageReduction: '减伤',
  armorPen: '破防', speed: '身法'
}
function modText(mods: Record<string, number>): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(mods)) {
    const n = Math.round((v as number) * 1000) / 10
    const suffix = k === 'speed' ? '' : '%'
    parts.push(`${MOD_LABELS[k] ?? k} +${n}${suffix}`)
  }
  return parts.join(' · ') || '——'
}

const rows = computed(() => dt.rows)
const housedCount = computed(() => dt.housedCount)

const busy = ref(false)
function doOpen(id: string) {
  busy.value = true
  try {
    const r = dt.openDongtian(id)
    if (!r.ok) { ui.toast(r.reason || '开辟未成', 'bad'); return }
    ui.toast('已开辟一方洞天', 'good')
  } finally { busy.value = false }
}
function doHouse(id: string) {
  const r = dt.house(id)
  if (!r.ok) { ui.toast(r.reason || '安府未成', 'bad'); return }
  ui.toast('已安入府中', 'good')
}
function doUnhouse(id: string) {
  const r = dt.unhouse(id)
  if (!r.ok) { ui.toast(r.reason || '撤出未成', 'info'); return }
  ui.toast('已撤出府中', 'info')
}
function doBest() {
  const n = dt.houseBest()
  ui.toast(n > 0 ? `安府 ${n} 处` : '府位已满或无可安', n > 0 ? 'good' : 'info')
}
</script>

<template>
  <section class="card" data-block="dongtian" data-dongtian-panel="1">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <GlyphIcon name="scroll" :size="14" />
        <span class="text-sm text-sunset-soft">洞天 · 府中</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">
          府中 {{ housedCount }} / {{ DONGTIAN_SLOT_MAX }}
        </span>
        <button class="btn btn-xs" :disabled="busy" @click="doBest">一键安府</button>
      </div>
    </div>
    <div class="mt-0.5 text-[11px] text-ink/55">
      域外一方小世界,开辟需灵石与境界;安入府中方计面板,府中至多安 {{ DONGTIAN_SLOT_MAX }} 处。
    </div>

    <InkEmpty
      v-if="!rows.length"
      text="尚无洞天可开辟 —— 境界更进,自有去处。"
      class="mt-2 rounded border border-dashed border-hairline-strong"
    />

    <div v-else class="mt-2 space-y-2">
      <div
        v-for="row in rows"
        :key="row.def.id"
        class="rounded border px-2 py-1.5"
        :class="row.housed ? 'border-sunset/45' : 'border-hairline-strong/40'"
        :data-dongtian="row.def.id"
        :data-dongtian-state="row.housed ? 'housed' : (row.owned ? 'owned' : 'locked')"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-[12px]" :class="row.housed ? 'text-sunset-soft' : 'text-ink/85'">「{{ row.def.name }}」</span>
              <span class="rounded bg-hairline/50 px-1 text-[9px] text-ink/50">{{ row.def.reqMajor }} 境</span>
            </div>
            <div class="mt-0.5 text-[10px] text-ink/45">{{ row.def.lore }}</div>
            <div class="mt-0.5 text-[10px] text-breeze/80">安府得:{{ modText(row.def.mods as Record<string, number>) }}</div>
          </div>

          <div class="shrink-0 text-right">
            <template v-if="row.housed">
              <button class="btn btn-xs" @click="doUnhouse(row.def.id)">撤出</button>
            </template>
            <template v-else-if="row.owned">
              <button class="btn btn-primary btn-xs" @click="doHouse(row.def.id)">安府</button>
            </template>
            <template v-else-if="player.major >= row.def.reqMajor">
              <button class="btn btn-primary btn-xs" :disabled="busy" @click="doOpen(row.def.id)">开辟 {{ Math.round(gnValue(dongtianCost(row.def))) }}</button>
            </template>
            <span v-else class="text-[10px] text-ink/35">需 {{ row.def.reqMajor }} 境</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
