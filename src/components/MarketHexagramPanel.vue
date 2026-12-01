<script setup lang="ts">
/**
 * 算卦(坊市一级 tab 的第一个二级页签):八卦摊 / 三卦 / 问卦 三合一。
 *
 * IA 收敛前,「算卦」散在三处:坊市的八卦摊(DivinationPanel,灵石抽已有法宝)、
 * 坊市五子里的「算卦·三卦」(market.castTrigram,灵石求法宝/配件/秘籍)、
 * 星命页的「问卦」(core/divination 三钱法六爻,耗悟道点)。三者同属卜算,现并为一处,
 * 内部再分三个子页签,坊市成为唯一入口。各自账本原封不动,只换承载与入口。
 */
import { computed, ref } from 'vue'
import { useNowTick } from '@/composables/useNowTick'
import TabHub from '@/components/TabHub.vue'
import type { HubTab } from '@/components/tabHub'
import DivinationPanel from '@/components/DivinationPanel.vue'
import { useMarket } from '@/stores/market'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { useDivine } from '@/stores/divine'
import { TRIGRAMS, type TrigramDef } from '@/core/market'
import { gnValue } from '@/utils/gnum'
import {
  DIVINATION_COST, drawHexagram, readingMods, readingCounsel, readingMinutes, drawLines,
  type HexagramReading
} from '@/core/divination'
import { HEXAGRAMS } from '@/data/yijing'
import { statLabel, statValueText } from '@/utils/statFormat'
import { fmtDuration, fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'

const market = useMarket()
const res = useResources()
const player = usePlayer()
const ui = useUi()
const divine = useDivine()

const TABS: HubTab[] = [
  { key: 'bagua', label: '八卦摊' },
  { key: 'trigram', label: '三卦' },
  { key: 'ask', label: '问卦' }
]

// ---------- 三卦(自 MarketSubPanel 并入) ----------
const lastTrigram = ref('')
function castTrigram(id: string) {
  playSfx('click')
  const r = market.castTrigram(id)
  if (!r.ok) {
    ui.toast(r.reason ?? '卦象未成', 'bad')
    return
  }
  playSfx('eventPick')
  if (r.kind === 'artifact') lastTrigram.value = `${r.trigram}:${r.name ?? '法宝'}${r.duplicate ? `(重复折精 +${r.essenceGained})` : ''}`
  else if (r.kind === 'accessory') lastTrigram.value = `${r.trigram}:得器物「${r.name ?? ''}」`
  else lastTrigram.value = `${r.trigram}:得 ${r.pageRank} 阶残页 ×${r.pages ?? 0}`
}

/** 三卦各主一类所求 —— 按钮尾注只标它求什么 */
const TRIGRAM_KIND_TEXT: Record<TrigramDef['kind'], string> = {
  artifact: '法宝', accessory: '配件', manual: '秘籍'
}
/** 三卦同价:走 divine 唯一卦资尺(stoneByTier,随境界涨) */
const trigramPrice = computed(() => divine.price)
/** 兑卦今日是否还在免费额度内(UTC 日界) */
const trigramFree = computed(() => divine.freeToday)
/** 该卦本次要付的卦资:兑卦首卦为 0,其余一律一份 */
function trigramCost(kind: TrigramDef['kind']): number {
  return kind === 'artifact' && trigramFree.value ? 0 : gnValue(trigramPrice.value)
}
/** 卦资说明文案 */
function trigramCostText(kind: TrigramDef['kind']): string {
  return trigramCost(kind) === 0 ? '今日首卦免费' : `灵石 ${fmtG(trigramPrice.value)}`
}
/** 灵石够不够点这一卦(兑卦首卦免费则恒可点) */
function canCast(kind: TrigramDef['kind']): boolean {
  return gnValue(res.spiritStone) >= trigramCost(kind)
}

// ---------- 问卦(自 AstrologyView 并入) ----------
const reading = ref<HexagramReading | null>(null)
const castAt = ref(0)

function castHexagram() {
  if (res.wudao < DIVINATION_COST) { ui.toast('悟道点不足', 'bad'); return }
  if (player.divinationActive) { ui.toast('一事不二卜:卦未过,不再受卦', 'bad'); return }
  res.wudao -= DIVINATION_COST
  const r = drawHexagram()
  reading.value = r
  castAt.value = Date.now()
  // 落身:卦力进面板,时限到点自散
  player.setDivination({
    hexagram: r.hexagram.name, upper: r.upper.id, lower: r.lower.id,
    changed: r.changed?.name ?? null, changing: r.changing,
    changingAt: r.changingAt, lines: r.lines,
    castAt: castAt.value, expiresAt: castAt.value + readingMinutes(r) * 60_000
  })
  ui.toast(`得${r.hexagram.name}卦`, 'good')
}

/**
 * 「余 N 分」必须跟着时间走:computed 只认响应式依赖,直接读 Date.now() 的话
 * 依赖里没有时间,这串字会停在起卦那一刻,直到重新起卦才跳。走共享 1s 表即可。
 */
const nowTick = useNowTick()

const expireText = computed(() => {
  if (!reading.value) return ''
  const left = (castAt.value + readingMinutes(reading.value) * 60_000 - nowTick.value) / 1000
  return left > 0 ? `余 ${fmtDuration(left)}` : '卦已散'
})

const mods = computed(() => reading.value ? readingMods(reading.value) : {})
const counsel = computed(() => reading.value ? readingCounsel(reading.value) : [])
const drawnLines = computed(() => reading.value ? drawLines(reading.value) : [])
</script>

<template>
  <TabHub :tabs="TABS">
    <template #default="{ active }">
      <div class="space-y-4">
        <!-- 八卦摊:灵石抽已有法宝,每日首卦免费,重复化精保底兑宝 -->
        <DivinationPanel v-if="active === 'bagua'" />

        <!-- 三卦:兑=法宝 / 巽=配件 / 离=秘籍 -->
        <template v-else-if="active === 'trigram'">
          <section class="card" data-block="trigram">
            <div class="flex items-center justify-between text-xs">
              <span class="text-sunset-soft">算卦 · 八卦摊三卦</span>
              <span class="text-ink/40">灵石 {{ fmtG(res.spiritStone) }}</span>
            </div>
            <div class="flex flex-col gap-1">
              <button
                v-for="tg in TRIGRAMS" :key="tg.id"
                class="btn flex items-center justify-between btn-sm"
                :disabled="!canCast(tg.kind)"
                @click="castTrigram(tg.id)"
              >
                <span>{{ tg.name }} · 求{{ TRIGRAM_KIND_TEXT[tg.kind] }}</span>
                <span class="ml-2 shrink-0 text-[10px]" :class="trigramCost(tg.kind) === 0 ? 'text-breeze' : 'text-sunset-soft/80'">
                  {{ trigramCostText(tg.kind) }}
                </span>
              </button>
            </div>
            <p v-if="lastTrigram" class="log-line rounded border border-sunset/30 bg-sunset/5 px-2 py-1 text-[11px] text-ink/80">
              {{ lastTrigram }}
            </p>
            <p class="text-[10px] leading-relaxed text-ink/40">
              兑卦求法宝、巽卦求配件、离卦求秘籍 —— 三卦卦资相同,随境界见涨;兑卦每日首卦免费,其余各付一份。灵石不足则点不动。
            </p>
          </section>
        </template>

        <!-- 问卦:三钱法 · 六爻(耗悟道点) -->
        <template v-else>
          <section class="card">
            <div class="flex items-center justify-between text-xs">
              <span class="text-sunset-soft">三钱法 · 六爻</span>
              <span class="text-ink/40">悟道点 {{ res.wudao }}</span>
            </div>
            <button class="btn btn-primary w-full" :disabled="!!reading || res.wudao < DIVINATION_COST" @click="castHexagram" data-act="cast">
              {{ reading ? '卦未过,不再受卦' : `摇卦(耗悟道点 ${DIVINATION_COST})` }}
            </button>
            <p class="text-[10px] text-ink/40">下三爻为内卦(己身),上三爻为外卦(境遇);动爻越多,卦力越盛而时限越短。</p>
          </section>

          <section v-if="reading" class="card">
            <div class="flex items-center justify-between">
              <span class="text-sm text-sunset-soft">{{ reading.hexagram.name }}卦</span>
              <span class="text-xs text-ink/40">{{ expireText }}</span>
            </div>
            <div class="space-y-0.5 font-mono text-xs text-ink/70">
              <div v-for="(l, i) in [...drawnLines].reverse()" :key="i">{{ l }}</div>
            </div>
            <div v-for="(c, i) in counsel" :key="i" class="text-[11px] text-ink/60">{{ c }}</div>
            <div class="flex flex-wrap gap-x-2 border-t border-hairline pt-1 text-[10px] text-sunset/80">
              <span v-for="(v, k) in mods" :key="k">{{ statLabel(String(k)) }} {{ statValueText(String(k), v as number) }}</span>
            </div>
          </section>

          <section class="card text-xs">
            <div class="text-sunset-soft">六十四卦({{ HEXAGRAMS.length }})</div>
            <div class="grid grid-cols-4 gap-1 text-[10px] text-ink/40">
              <span v-for="h in HEXAGRAMS" :key="h.order">{{ h.order }} {{ h.name }}</span>
            </div>
          </section>
        </template>
      </div>
    </template>
  </TabHub>
</template>
