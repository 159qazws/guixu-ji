<script setup lang="ts">
/**
 * 道关(F-02):破境面板上的「关帖」。
 *
 * 只在每十层末尾出现;三选一(直面/借外物/退让),成功刻一枚道基。
 * 这里不自己算成率与词条:成率/结果读 core/realmGate,道基词条读 data/realmGates,
 * 扣费走 resources 的既有出口 —— 界面只摆选项与把选择转成写命令。
 */
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { playSfx } from '@/core/sfx'
import { resolveGate, type GateOutcome } from '@/core/realmGate'
import {
  gateFor, gateMarkDef, gateMarkEffectText, GATE_MARK_MAX, type GateChoiceDef
} from '@/data/realmGates'
import { fmt, fmtG, pct } from '@/utils/format'
import { gn, gnValue } from '@/utils/gnum'

const player = usePlayer()
const game = useGame()
const res = useResources()
const ui = useUi()

/** 0-based 层号;major/sub 与破境面板同一口径 */
const layer = computed(() => player.major * 10 + player.sub)
const gate = computed(() => gateFor(layer.value))
const cleared = computed(() => !!gate.value && game.gateCleared.includes(gate.value.layer))

const result = ref<GateOutcome | null>(null)
const resultLayer = ref(0)
const resultReplaced = ref(false)
const visible = computed(() => !!gate.value && (!cleared.value || resultLayer.value === gate.value.layer))

const marks = computed(() => game.gateMarks.map((id) => gateMarkDef(id)).filter((m): m is NonNullable<typeof m> => !!m))

const choices = computed(() => {
  if (!gate.value) return []
  return gate.value.choices.map((c) => {
    const costText = c.cost.stone
      ? `耗灵石 ${fmtG(gn(c.cost.stone))}`
      : c.cost.wudao
        ? `耗道韵 ${fmt(c.cost.wudao)}`
        : '不耗资粮'
    const affordable = c.id === 'face'
      ? res.wudao >= (c.cost.wudao ?? 0)
      : c.id === 'borrow'
        ? gnValue(res.spiritStone) >= (c.cost.stone ?? 0)
        : true
    return { def: c, costText, affordable }
  })
})

function pay(c: GateChoiceDef): boolean {
  if (c.id === 'face') {
    const need = c.cost.wudao ?? 0
    if (res.wudao < need) return false
    res.wudao -= need
    return true
  }
  if (c.id === 'borrow') {
    const need = c.cost.stone ?? 0
    return res.spendStone(gn(need))
  }
  return true
}

function pick(c: GateChoiceDef) {
  if (!gate.value) return
  // 成功一次即关帖已了结;挡住极快的连点,避免同一关连扣两次资粮
  if (result.value?.ok) return
  playSfx('click')
  const view = choices.value.find((x) => x.def.id === c.id)
  if (!view) return
  if (!view.affordable) {
    ui.toast(`${c.name}:${c.id === 'face' ? '道韵不足' : '灵石不足'},凑齐再来叩关`, 'bad')
    return
  }
  if (!pay(c)) {
    ui.toast('资粮不足,此关未动', 'bad')
    return
  }
  const out = resolveGate(gate.value, c.id, game.createdAt || 1)
  if (!out) return
  result.value = out
  resultLayer.value = gate.value.layer
  resultReplaced.value = !!out.mark && game.gateMarks.length >= GATE_MARK_MAX && !game.gateMarks.includes(out.mark.id)
  if (out.ok) {
    game.clearRealmGate(gate.value.layer, out.mark?.id)
    playSfx('breakthroughOk')
    ui.toast(out.note, out.mark ? 'good' : 'info')
  } else {
    playSfx('breakthroughFail')
    ui.toast(out.note, 'bad')
  }
}

function closeResult() {
  result.value = null
}

const chanceText = (c: GateChoiceDef) => (c.chance >= 1 ? '必成' : pct(c.chance))
</script>

<template>
  <section v-if="visible && gate" class="card border-sunset/35" data-block="realm-gate">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-baseline gap-2">
        <span class="inline-flex h-7 w-7 items-center justify-center rounded-full border border-sunset/55 font-kai text-[15px] text-sunset-soft">
          关
        </span>
        <h3 class="card-title">{{ gate.name }}</h3>
        <span class="text-[10px] text-ink/40">第 {{ gate.layerNo }} 层 · 可选</span>
      </div>
      <span class="text-[10px] text-ink/40">道基 {{ marks.length }}/{{ GATE_MARK_MAX }}</span>
    </div>
    <div class="gx-rule"></div>

    <p class="font-kai text-[12px] leading-relaxed text-ink/70">{{ gate.question }}</p>
    <p class="text-[10px] leading-snug text-ink/40">
      不打也能继续破境;退让不取道基,失败只损投入、不降境。道基满三枚时,新的一枚替换最旧一枚。
    </p>

    <div class="space-y-1.5">
      <div
        v-for="item in choices" :key="item.def.id"
        class="rounded border px-2 py-1.5"
        :class="item.affordable ? 'border-hairline' : 'border-hairline/50 opacity-55'"
      >
        <div class="flex items-center gap-1.5">
          <span class="font-kai text-[12px] text-ink/85">{{ item.def.name }}</span>
          <span class="text-[10px] text-ink/40">{{ chanceText(item.def) }} · {{ item.costText }}</span>
          <button
            class="btn btn-xs ml-auto shrink-0"
            :class="item.def.id === 'yield' ? '' : 'btn-primary'"
            :disabled="!item.affordable || (!!result && result.ok)"
            @click="pick(item.def)"
          >{{ item.def.id === 'yield' ? '退让' : '叩关' }}</button>
        </div>
        <p class="mt-0.5 text-[10px] leading-snug text-ink/50">{{ item.def.desc }}</p>
        <p v-if="item.def.side" class="text-[10px] leading-snug text-sunset-soft/80">{{ item.def.side }}</p>
      </div>
    </div>

    <div v-if="result" class="rounded border border-hairline px-2 py-1.5" data-block="gate-result">
      <p class="text-[11px]" :class="result.ok ? 'text-breeze' : 'text-sunset-soft'">{{ result.note }}</p>
      <p v-if="result.mark" class="text-[10px] text-ink/55">
        {{ result.mark.name }} · {{ gateMarkEffectText(result.mark) }}
        <span v-if="resultReplaced" class="text-sunset-soft/80">(已满三枚,最旧一枚已让位)</span>
      </p>
      <button v-if="result.ok" class="btn btn-xs mt-1" @click="closeResult">收帖</button>
    </div>

    <!-- 已刻道基:关帖内也露一眼,免得「刚刻完就看不见」 -->
    <div v-if="marks.length" class="space-y-0.5">
      <p class="text-[10px] text-ink/35">已刻道基</p>
      <p v-for="m in marks" :key="m.id" class="text-[10px] leading-snug text-ink/55" :title="m.side || m.desc">
        <span class="text-sunset-soft/90">{{ m.name }}</span> · {{ gateMarkEffectText(m) }}
      </p>
    </div>
  </section>
</template>
