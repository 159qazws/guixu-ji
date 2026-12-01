<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useXuYuan } from '@/stores/xuYuan'
import { xuYuanCost } from '@/core/xuYuan'
import { gnValue } from '@/utils/gnum'
import GlyphIcon from '@/components/GlyphIcon.vue'
import InkEmpty from '@/components/InkEmpty.vue'

/**
 * 心愿面板:自许的愿 —— 许愿押灵石,达成后还愿得小额常驻词条。
 *
 * 只读 useXuYuan 的 rows;还愿词条经 player 注入位进 finalStats —— 本面板只展示,不落地加成。
 */
const ui = useUi()
const xy = useXuYuan()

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

const rows = computed(() => xy.rows)
const doneCount = computed(() => xy.fulfilledCount)

const busy = ref(false)
function doWish(id: string) {
  busy.value = true
  try {
    const r = xy.makeWish(id)
    if (!r.ok) { ui.toast(r.reason || '许愿未成', 'bad'); return }
    ui.toast('此愿已许下', 'good')
  } finally { busy.value = false }
}
function doClaim(id: string) {
  const r = xy.claimWish(id)
  if (!r.ok) { ui.toast(r.reason || '还愿未成', 'bad'); return }
  ui.toast('心愿已还,道行更进', 'good')
}
function costOf(id: string): number {
  const def = xy.rows.find((x) => x.def.id === id)?.def
  return def ? Math.round(gnValue(xuYuanCost(def))) : 0
}
</script>

<template>
  <section class="card" data-block="xuyuan" data-xuyuan-panel="1">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <GlyphIcon name="scroll" :size="14" />
        <span class="text-sm text-sunset-soft">心愿</span>
      </div>
      <span class="shrink-0 text-[10px] text-ink/40">已还 {{ doneCount }} 愿</span>
    </div>
    <div class="mt-0.5 text-[11px] text-ink/55">
      自许一桩愿:花灵石押下,条件达成后亲手还愿,得一份常驻词条。
    </div>

    <InkEmpty
      v-if="!rows.length"
      text="心愿簿空着 —— 有想求的,自可许下。"
      class="mt-2 rounded border border-dashed border-hairline-strong"
    />

    <div v-else class="mt-2 space-y-2">
      <div
        v-for="row in rows"
        :key="row.def.id"
        class="rounded border px-2 py-1.5"
        :class="row.fulfilled ? 'border-sunset/45' : 'border-hairline-strong/40'"
        :data-xuyuan="row.def.id"
        :data-xuyuan-state="row.fulfilled ? 'fulfilled' : (row.wished ? (row.done ? 'done' : 'wished') : 'none')"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-[12px]" :class="row.fulfilled ? 'text-sunset-soft' : 'text-ink/85'">「{{ row.def.name }}」</span>
              <span class="rounded bg-hairline/50 px-1 text-[9px] text-ink/50">{{ row.cur }} / {{ row.def.target }}</span>
            </div>
            <div class="mt-0.5 text-[10px] text-ink/45">{{ row.def.desc }}</div>
            <div class="mt-0.5 text-[10px] text-breeze/80">还愿得:{{ modText(row.def.rewardMods as Record<string, number>) }}</div>
            <div class="mt-0.5 text-[10px] text-ink/35">{{ row.def.lore }}</div>
          </div>

          <div class="shrink-0 text-right">
            <template v-if="row.fulfilled">
              <span class="text-[10px] text-sunset-soft">已还愿</span>
            </template>
            <template v-else-if="!row.wished">
              <button class="btn btn-primary btn-xs" :disabled="busy" @click="doWish(row.def.id)">许愿 {{ costOf(row.def.id) }}</button>
            </template>
            <template v-else-if="row.done">
              <button class="btn btn-primary btn-xs" @click="doClaim(row.def.id)">还愿</button>
            </template>
            <template v-else>
              <span class="text-[10px] text-ink/40">愿尚未成</span>
            </template>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
