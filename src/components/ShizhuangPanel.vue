<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { useShizhuang } from '@/stores/shizhuang'
import { SHIZHUANG_SLOT_MAX, shizhuangCost } from '@/core/shizhuang'
import { gnValue } from '@/utils/gnum'
import GlyphIcon from '@/components/GlyphIcon.vue'

/**
 * 时装外观面板:逐槽添置与穿戴。
 *
 * 只读 useShizhuang 的 owned / worn;「添置价」「本体词条」一律问 core/shizhuang 的唯一出口(不自算);
 * 在穿的词条经 player 注入位进 finalStats —— 本面板只展示,不落地加成。
 */
const ui = useUi()
const player = usePlayer()
const sz = useShizhuang()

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

const slotRows = computed(() => sz.slotRows)
const wornCount = computed(() => sz.wornCount)

const busy = ref(false)
function doBuy(id: string) {
  busy.value = true
  try {
    const r = sz.buyOutfit(id)
    if (!r.ok) { ui.toast(r.reason || '添置未成', 'bad'); return }
    ui.toast('已添置此衣', 'good')
  } finally { busy.value = false }
}
function doWear(id: string) {
  const r = sz.wearOutfit(id)
  if (!r.ok) { ui.toast(r.reason || '穿戴未成', 'bad'); return }
  ui.toast('已着此衣', 'good')
}
function doUnwear(id: string) {
  const r = sz.unwearOutfit(id)
  if (!r.ok) { ui.toast(r.reason || '脱下未成', 'info'); return }
  ui.toast('已脱下', 'info')
}
/** 境界不足时给个准话(不落地) */
function gateText(reqMajor: number): string {
  return player.major >= reqMajor ? '' : `需 ${reqMajor} 境`
}
</script>

<template>
  <section class="card" data-block="shizhuang" data-shizhuang-panel="1">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <GlyphIcon name="scroll" :size="14" />
        <span class="text-sm text-sunset-soft">时装 · 衣冠</span>
      </div>
      <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">
        在着 {{ wornCount }} / {{ SHIZHUANG_SLOT_MAX }}
      </span>
    </div>
    <div class="mt-0.5 text-[11px] text-ink/55">
      衣袍 / 冠冕 / 披风各着一件,添置花灵石;在着的衣冠给小额常驻词条。
    </div>

    <div class="mt-2 space-y-2">
      <div
        v-for="row in slotRows"
        :key="row.slot.id"
        class="rounded border border-hairline-strong/40 px-2 py-1.5"
        :data-slot="row.slot.id"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-[12px] text-ink/85">{{ row.slot.name }}</span>
          <span class="text-[10px]" :class="row.wornId ? 'text-sunset-soft' : 'text-ink/35'">
            在着:{{ row.wornName }}
          </span>
        </div>

        <div class="mt-1 space-y-1">
          <div
            v-for="item in row.items"
            :key="item.def.id"
            class="flex items-center justify-between gap-2 rounded px-1 py-0.5"
            :class="item.on ? 'bg-sunset/10' : ''"
            :data-shizhuang="item.def.id"
            :data-shizhuang-state="item.on ? 'on' : (item.owned ? 'owned' : 'locked')"
          >
            <div class="min-w-0">
              <span class="text-[11px]" :class="item.on ? 'text-sunset-soft' : 'text-ink/80'">「{{ item.def.name }}」</span>
              <span class="ml-1 text-[10px] text-breeze/80">{{ modText(item.def.base as Record<string, number>) }}</span>
              <div class="text-[10px] text-ink/45">{{ item.def.lore }}</div>
            </div>
            <div class="shrink-0 text-right">
              <template v-if="item.on">
                <button class="btn btn-xs" @click="doUnwear(item.def.id)">脱下</button>
              </template>
              <template v-else-if="item.owned">
                <button class="btn btn-primary btn-xs" @click="doWear(item.def.id)">穿上</button>
              </template>
              <template v-else-if="player.major >= item.def.reqMajor">
                <button class="btn btn-primary btn-xs" :disabled="busy" @click="doBuy(item.def.id)">添置 {{ Math.round(gnValue(shizhuangCost(item.def))) }}</button>
              </template>
              <span v-else class="text-[10px] text-ink/35">{{ gateText(item.def.reqMajor) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
