<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useShentai } from '@/stores/shentai'
import { SHENTAI_SLOT_MAX, SHENTONG, shentongDef } from '@/data/shentai'
import { shentongItemMods, shentongUpgradeCost } from '@/core/shentai'
import { gnValue } from '@/utils/gnum'
import GlyphIcon from '@/components/GlyphIcon.vue'
import InkEmpty from '@/components/InkEmpty.vue'

/**
 * 神台·神通面板:神通的收集(库)、安台(台位)、升级、组合。
 *
 * 只读 useShentai 的 owned / placed / levels;「升级价」「本体词条(含升级)」
 * 一律问 core/shentai 的唯一出口(不自算);
 * 台上的合计词条经 player 注入位进 finalStats —— 本面板只展示,不落地加成。
 */
const ui = useUi()
const shen = useShentai()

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

const owned = computed(() => new Set(shen.owned))
const placed = computed(() => new Set(shen.placed))
const slotUsed = computed(() => shen.placed.length)

const rows = computed(() =>
  SHENTONG.map((def) => {
    const isOwned = owned.value.has(def.id)
    const isOn = placed.value.has(def.id)
    const lv = shen.levelOf(def.id)
    const atMax = lv >= def.maxLevel
    return {
      def,
      isOwned,
      isOn,
      lv,
      atMax,
      modText: modText(shentongItemMods(def, lv) as Record<string, number>),
      nextCost: atMax ? 0 : Math.round(gnValue(shentongUpgradeCost(def, lv)))
    }
  })
)
const ownedRows = computed(() => rows.value.filter((r) => r.isOwned))
const comboRows = computed(() => shen.comboRows)

const busy = ref(false)
function doPlace(id: string) {
  busy.value = true
  try {
    const r = shen.place(id)
    if (!r.ok) { ui.toast(r.reason || '安台未成', 'bad'); return }
    ui.toast('已安于神台', 'good')
  } finally { busy.value = false }
}
function doUnplace(id: string) {
  shen.unplace(id)
  ui.toast('已撤下神台', 'info')
}
function doUpgrade(id: string) {
  busy.value = true
  try {
    const r = shen.upgrade(id)
    if (!r.ok) { ui.toast(r.reason || '升级未成', 'bad'); return }
    ui.toast('神通更进一层', 'good')
  } finally { busy.value = false }
}
function doBest() {
  const n = shen.placeBest()
  ui.toast(n > 0 ? `安台 ${n} 门` : '台位已满或无可安', n > 0 ? 'good' : 'info')
}
</script>

<template>
  <section class="card" data-block="shentai" data-shentai-panel="1">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <GlyphIcon name="scroll" :size="14" />
        <span class="text-sm text-sunset-soft">神台 · 神通</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">
          台位 {{ slotUsed }} / {{ SHENTAI_SLOT_MAX }}
        </span>
        <button class="btn btn-xs" :disabled="busy" @click="doBest">一键安台</button>
      </div>
    </div>
    <div class="mt-0.5 text-[11px] text-ink/55">
      神通只从各地首领身上夺得;安于神台方计面板,可升级,台上凑齐组合再得一层加成。
    </div>

    <InkEmpty
      v-if="!ownedRows.length"
      text="尚无神通 —— 击败各地首领,或可在其身上夺得。"
      class="mt-2 rounded border border-dashed border-hairline-strong"
    />

    <div v-if="ownedRows.length" class="mt-2 space-y-2">
      <div
        v-for="row in ownedRows"
        :key="row.def.id"
        class="rounded border border-hairline-strong/40 px-2 py-1.5"
        :data-shentong="row.def.id"
        :data-shentong-state="row.isOn ? 'on' : 'off'"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-[12px]" :class="row.isOn ? 'text-sunset-soft' : 'text-ink/85'">「{{ row.def.name }}」</span>
              <span class="rounded bg-hairline/50 px-1 text-[9px] text-ink/50">{{ row.lv }} / {{ row.def.maxLevel }} 级</span>
            </div>
            <div class="mt-0.5 text-[10px] text-ink/45">{{ row.def.lore }}</div>
            <div class="mt-0.5 text-[10px] text-breeze/80">本体+升级:{{ row.modText }}</div>
          </div>

          <div class="shrink-0 text-right">
            <button v-if="!row.isOn" class="btn btn-xs" :disabled="busy" @click="doPlace(row.def.id)">安台</button>
            <button v-else class="btn btn-xs" @click="doUnplace(row.def.id)">撤下</button>
            <div class="mt-1">
              <button v-if="!row.atMax" class="btn btn-primary btn-xs" :disabled="busy" @click="doUpgrade(row.def.id)">升级 {{ row.nextCost }}</button>
              <span v-else class="text-[10px] text-sunset-soft">已升至顶</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- 组合:台上凑齐成员即激活 -->
  <section class="card" data-block="shentai-combos">
    <h3 class="card-title">神通组合</h3>
    <div class="mt-1 space-y-2">
      <div
        v-for="c in comboRows"
        :key="c.id"
        class="rounded border px-2 py-1.5"
        :class="c.active ? 'border-sunset/50' : 'border-hairline-strong/40'"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-[12px]" :class="c.active ? 'text-sunset-soft' : 'text-ink/60'">{{ c.name }}</span>
          <span v-if="c.active" class="shrink-0 text-[10px] text-sunset-soft">已激活</span>
          <span v-else class="shrink-0 text-[10px] text-ink/35">未成</span>
        </div>
        <div class="mt-0.5 text-[10px] text-ink/45">{{ c.lore }}</div>
        <div class="mt-1 flex flex-wrap gap-1">
          <span
            v-for="m in c.members"
            :key="m"
            class="rounded px-1 text-[9px]"
            :class="placed.has(m) ? 'bg-sunset/25 text-sunset-soft' : 'bg-hairline/40 text-ink/40'"
          >{{ shentongDef(m)?.name ?? m }}</span>
        </div>
        <div class="mt-1 text-[10px] text-breeze/80">{{ modText(c.mods as Record<string, number>) }}</div>
      </div>
    </div>
  </section>
</template>
