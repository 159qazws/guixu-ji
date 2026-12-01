<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useGubao } from '@/stores/gubao'
import { GUBAO, GUBAO_REFINE_MAX, GUBAO_SLOT_MAX, gubaoInSet } from '@/data/gubao'
import { gubaoItemMods, gubaoRefineCost } from '@/core/gubao'
import { gnValue } from '@/utils/gnum'
import GlyphIcon from '@/components/GlyphIcon.vue'
import InkEmpty from '@/components/InkEmpty.vue'

/**
 * 古宝面板:上古遗物的收集(库)、供奉(宝位)、养炼(升级)、套装(集齐激活)。
 *
 * 只读 useGubao 的 owned / equipped / refine;「养炼价」「本体词条(含养炼放大)」
 * 一律问 core/gubao 的唯一出口(不自算);
 * 供奉位上的合计词条经 player 注入位进 finalStats —— 本面板只展示,不落地加成。
 */
const ui = useUi()
const gubao = useGubao()

const MOD_LABELS: Record<string, string> = {
  attackPct: '攻击', defensePct: '防御', hpPct: '气血', critRate: '暴击', critDamage: '暴伤',
  luck: '气运', cultivationSpeed: '修速', dropRate: '掉落', damageReduction: '减伤', armorPen: '破防'
}
function modText(mods: Record<string, number>): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(mods)) {
    const n = Math.round((v as number) * 1000) / 10
    parts.push(`${MOD_LABELS[k] ?? k} +${n}%`)
  }
  return parts.join(' · ') || '——'
}

const owned = computed(() => new Set(gubao.owned))
const equipped = computed(() => new Set(gubao.equipped))
const slotUsed = computed(() => gubao.equipped.length)

/** 逐件状态:本体(含养炼)/额外属性/供奉态/养炼价 */
const rows = computed(() =>
  GUBAO.map((def) => {
    const isOwned = owned.value.has(def.id)
    const isOn = equipped.value.has(def.id)
    const lv = gubao.refineOf(def.id)
    const atMax = lv >= GUBAO_REFINE_MAX
    return {
      def,
      isOwned,
      isOn,
      lv,
      atMax,
      baseText: modText(gubaoItemMods(def, lv)),
      extraUnlocked: lv >= def.extraAt,
      extraText: modText(def.extra),
      nextCost: atMax ? 0 : Math.round(gnValue(gubaoRefineCost(def, lv)))
    }
  })
)

const ownedRows = computed(() => rows.value.filter((r) => r.isOwned))
const setRows = computed(() => gubao.setRows)
const setMembers = (setId: string) => gubaoInSet(setId)

const busy = ref(false)
function doActivate(id: string) {
  busy.value = true
  try {
    const r = gubao.activate(id)
    if (!r.ok) { ui.toast(r.reason || '供奉未成', 'bad'); return }
    ui.toast('已供于宝位', 'good')
  } finally { busy.value = false }
}
function doDeactivate(id: string) {
  gubao.deactivate(id)
  ui.toast('已撤下宝位', 'info')
}
function doRefine(id: string) {
  busy.value = true
  try {
    const r = gubao.refineGubao(id)
    if (!r.ok) { ui.toast(r.reason || '养炼未成', 'bad'); return }
    ui.toast('养炼既成,古宝更沉', 'good')
  } finally { busy.value = false }
}
function doBest() {
  const n = gubao.activateBest()
  ui.toast(n > 0 ? `供奉 ${n} 件` : '宝位已满或无可供', n > 0 ? 'good' : 'info')
}
</script>

<template>
  <!-- 宝位总览:供奉位上的合计(仅展示,加成走核心唯一出口) -->
  <section class="card" data-block="gubao" data-gubao-panel="1">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <GlyphIcon name="scroll" :size="14" />
        <span class="text-sm text-sunset-soft">古宝</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">
          宝位 {{ slotUsed }} / {{ GUBAO_SLOT_MAX }}
        </span>
        <button class="btn btn-xs" :disabled="busy" @click="doBest">一键供奉</button>
      </div>
    </div>
    <div class="mt-0.5 text-[11px] text-ink/55">
      古宝只从各地首领身上夺得;供于宝位方计面板,养炼可放大本体,养到定层再开额外属性。
    </div>

    <InkEmpty
      v-if="!ownedRows.length"
      text="尚无古宝 —— 击败各地首领,或可在其身上夺得。"
      class="mt-2 rounded border border-dashed border-hairline-strong"
    />

    <!-- 逐件:本体 / 额外属性 / 养炼 / 供奉 -->
    <div v-if="ownedRows.length" class="mt-2 space-y-2">
      <div
        v-for="row in ownedRows"
        :key="row.def.id"
        class="rounded border border-hairline-strong/40 px-2 py-1.5"
        :data-gubao="row.def.id"
        :data-gubao-state="row.isOn ? 'on' : 'off'"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-[12px]" :class="row.isOn ? 'text-sunset-soft' : 'text-ink/85'">「{{ row.def.name }}」</span>
              <span class="rounded bg-hairline/50 px-1 text-[9px] text-ink/50">{{ row.lv }} / {{ GUBAO_REFINE_MAX }} 层</span>
            </div>
            <div class="mt-0.5 text-[10px] text-ink/45">{{ row.def.lore }}</div>
            <div class="mt-0.5 text-[10px] text-breeze/80">本体:{{ row.baseText }}</div>
            <div v-if="row.extraUnlocked" class="text-[10px] text-twilight/80">额外属性({{ row.def.extraAt }} 层启):{{ row.extraText }}</div>
            <div v-else class="text-[10px] text-ink/35">额外属性({{ row.def.extraAt }} 层启):{{ row.extraText }}</div>
          </div>

          <div class="shrink-0 text-right">
            <button
              v-if="!row.isOn"
              class="btn btn-xs"
              :disabled="busy"
              @click="doActivate(row.def.id)"
            >供奉</button>
            <button v-else class="btn btn-xs" @click="doDeactivate(row.def.id)">撤下</button>
            <div class="mt-1">
              <button
                v-if="!row.atMax"
                class="btn btn-primary btn-xs"
                :disabled="busy"
                @click="doRefine(row.def.id)"
              >养炼 {{ row.nextCost }}</button>
              <span v-else class="text-[10px] text-sunset-soft">已养至顶</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- 套装:集齐 2 / 4 件激活(按供奉位计,收库不计) -->
  <section class="card" data-block="gubao-sets">
    <h3 class="card-title">古宝套装</h3>
    <div class="mt-1 space-y-2">
      <div v-for="s in setRows" :key="s.def.id" class="rounded border border-hairline-strong/40 px-2 py-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[12px] text-sunset-soft">{{ s.def.name }}</span>
          <span class="shrink-0 text-[10px] text-ink/50">供奉 {{ s.equipped }} / 收集 {{ s.collected }} / {{ s.total }}</span>
        </div>
        <div class="mt-0.5 text-[10px] text-ink/45">{{ s.def.lore }}</div>
        <div class="mt-1 flex flex-wrap gap-1.5">
          <span
            v-for="(t, i) in s.def.tiers"
            :key="i"
            class="rounded px-1.5 py-0.5 text-[10px]"
            :class="s.tierActive[i] ? 'bg-sunset/20 text-sunset-soft' : 'bg-hairline/40 text-ink/40'"
          >
            {{ t.need }} 件:{{ modText(t.mods) }}
          </span>
        </div>
        <div class="mt-1 flex flex-wrap gap-1">
          <span
            v-for="m in setMembers(s.def.id)"
            :key="m.id"
            class="rounded px-1 text-[9px]"
            :class="owned.has(m.id) ? (equipped.has(m.id) ? 'bg-sunset/25 text-sunset-soft' : 'bg-hairline/50 text-ink/70') : 'bg-hairline/30 text-ink/30'"
          >{{ m.name }}</span>
        </div>
      </div>
    </div>
  </section>
</template>
