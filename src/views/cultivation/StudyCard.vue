<script setup lang="ts">
/**
 * 闭关参悟 + 所修功法速览(自 CultivationView 拆出)。
 *
 * 把「点一下升一层」换成投入时间。报价一律来自 core/gongfaStudy,这一层只读不算 ——
 * 免得界面说的与结算做的分家;抄经走 core/transcribe,只改起点不改报价。
 * 参悟中与历练互斥(在闭关,出不去)。
 */
import { computed, ref } from 'vue'
import { useNowTick } from '@/composables/useNowTick'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useUi } from '@/stores/ui'
import { GONGFA } from '@/data/gongfa'
import { fmtDuration } from '@/utils/format'
import { quoteStudy, refundOnInterrupt, studyAffinity, studyProgress } from '@/core/gongfaStudy'
import { pageInventory, transcribe } from '@/core/transcribe'
import { tributePaperOptions } from '@/core/tributePaper'
import { TRIBUTE_SCRIBE_PAGE_NAMES, type TributeScribePageRank } from '@/data/regionTributes'
import InkEmpty from '@/components/InkEmpty.vue'

const player = usePlayer()
const res = useResources()
const cult = useCultivation()
const ui = useUi()
// 时间源与外壳同一条共享 1s 表:参悟进度与倒计时都要逐秒往前走
const nowTick = useNowTick()

/** 功法速览(详情在人物页) */
const mainDef = computed(() => GONGFA.find((g) => g.id === cult.mainGongfa))
const subDefs = computed(() => cult.subGongfa.map((id) => GONGFA.find((g) => g.id === id)).filter(Boolean))

const studyingDef = computed(() => (cult.studying ? GONGFA.find((g) => g.id === cult.studying!.gongfaId) : undefined))
const studyTo = computed(() => cult.studying?.toLevel ?? 0)
const studyLeft = computed(() => {
  const st = cult.studying
  if (!st) return 0
  return Math.max(0, st.needSec - (nowTick.value - st.startedAt) / 1000)
})
const studyRatio = computed(() => {
  const st = cult.studying
  if (!st) return 0
  return studyProgress((nowTick.value - st.startedAt) / 1000, st.needSec)
})

/** 可参悟的功法:主修 + 已装配的辅修 */
const studyRows = computed(() => {
  const ids: string[] = []
  if (cult.mainGongfa) ids.push(cult.mainGongfa)
  for (const id of cult.subGongfa) if (id) ids.push(id)
  return ids.map((id) => {
    const def = GONGFA.find((g) => g.id === id)
    if (!def) return null
    const level = cult.levelOf(id)
    return {
      id,
      name: def.name,
      level,
      maxLevel: def.maxLevel,
      isMain: cult.mainGongfa === id,
      aff: studyAffinity(def, player.linggen?.roots),
      quote: quoteStudy({
        def, level, wudao: res.wudao,
        roots: player.linggen?.roots,
        busy: !!cult.studying
      })
    }
  }).filter((x): x is NonNullable<typeof x> => x !== null)
})

const pages = computed(() => pageInventory())

/** 每阶残页当前可用的抄经土贡:只列囊中有货、资格未用尽的对应阶 */
const paperOptions = computed(() => {
  const out: Record<number, ReturnType<typeof tributePaperOptions>> = {}
  for (const pg of pages.value) {
    out[pg.rank] = tributePaperOptions(pg.rank as TributeScribePageRank)
  }
  return out
})
/** 正在选土贡代纸的残页阶;null = 收起 */
const paperRank = ref<TributeScribePageRank | null>(null)
const paperPick = computed(() => (paperRank.value === null ? [] : paperOptions.value[paperRank.value] ?? []))
const paperTitle = computed(() => (paperRank.value === null ? '' : TRIBUTE_SCRIBE_PAGE_NAMES[paperRank.value]))
const paperSecs = computed(() => pages.value.find((p) => p.rank === paperRank.value)?.secs ?? 0)

function openPaper(rank: number) {
  paperRank.value = rank as TributeScribePageRank
}
function closePaper() {
  paperRank.value = null
}
function doTranscribeWithTribute(materialId: string) {
  if (paperRank.value === null) return
  const r = transcribe(paperRank.value, materialId)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else closePaper()
}

function doStudy(id: string) {
  const def = GONGFA.find((g) => g.id === id)
  if (!def) return
  const q = quoteStudy({
    def, level: cult.levelOf(id), wudao: res.wudao,
    roots: player.linggen?.roots, busy: !!cult.studying
  })
  if (!q) return
  if (q.reason) { ui.toast(q.reason, 'bad'); return }
  if (res.wudao < q.cost) { ui.toast('道韵不足', 'bad'); return }
  res.wudao -= q.cost
  if (!cult.beginStudy({
    gongfaId: id, startedAt: Date.now(), needSec: q.seconds, cost: q.cost, toLevel: q.toLevel
  })) {
    // 起手失败要把刚扣的道韵退回去,不能白扣
    res.addWudao(q.cost)
    ui.toast('另有功法在参悟', 'bad')
    return
  }
  ui.toast(`闭关参悟「${def.name}」—— ${fmtDuration(q.seconds)}后见分晓`, 'good')
}

function doInterrupt() {
  const st = cult.studying
  if (!st) return
  const elapsed = (Date.now() - st.startedAt) / 1000
  const back = refundOnInterrupt(st.cost, elapsed, st.needSec)
  cult.interruptStudy()
  if (back > 0) res.addWudao(back)
  ui.toast(back > 0 ? `中断参悟,返还道韵 ${back}` : '中断参悟', 'info')
}

function doTranscribe(rank: number) {
  const r = transcribe(rank)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
</script>

<template>
  <!-- 闭关参悟:把「点一下升一层」换成投入时间。参悟中与历练互斥(在闭关,出不去) -->
  <section class="card" data-block="study">
    <div class="flex items-center justify-between">
      <span class="text-[11px] text-ink/55">闭关参悟</span>
      <span v-if="!cult.studying" class="text-[10px] text-ink/35">未在参悟</span>
    </div>

    <!-- 参悟中:进度 + 倒计时 + 中断 + 抄经 -->
    <template v-if="studyingDef">
      <div class="rounded border border-sunset/40 bg-sunset/5 p-2 space-y-1.5">
        <div class="flex items-baseline justify-between">
          <span class="text-xs text-sunset-soft">「{{ studyingDef.name }}」第 {{ studyTo }} 层</span>
          <span class="tabular text-[10px] text-ink/50">{{ fmtDuration(studyLeft) }}</span>
        </div>
        <div class="bar-gauge">
          <div class="bar-fill bar-sheen" :style="{ width: studyRatio * 100 + '%', '--bar-fill': '#8fb3c9' }" />
        </div>
        <div class="flex items-center justify-between text-[10px]">
          <span class="text-ink/40">闭关期间无法外出历练</span>
          <button class="btn btn-xs" @click="doInterrupt">中断参悟</button>
        </div>

        <!-- 抄经:残页换时间。只改起点不改报价,与 gongfaStudy 的分工见 core/transcribe -->
        <div class="border-t border-hairline pt-1.5 space-y-1">
          <div class="text-[10px] text-ink/40">抄经(残页换参悟时辰)</div>
          <div class="space-y-1.5">
            <div v-for="pg in pages" :key="pg.rank" class="flex flex-wrap items-center gap-1.5">
              <button
                class="chip-ink !py-1 text-[10px]"
                :disabled="pg.have <= 0"
                :title="pg.desc"
                @click="doTranscribe(pg.rank)"
              >{{ pg.name }} ×{{ pg.have }} <span class="text-ink/40">抵 {{ pg.secs }} 息</span></button>
              <button
                v-if="paperOptions[pg.rank]?.length"
                class="chip-ink !py-1 text-[10px] !text-breeze/85"
                data-tribute-paper-open="1"
                :data-tribute-paper-rank="pg.rank"
                @click="openPaper(pg.rank)"
              >土贡代纸 · {{ paperOptions[pg.rank]!.length }} 味</button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 未在参悟:列出可参悟的功法与报价 -->
    <template v-else>
      <InkEmpty v-if="!cult.mainGongfa && !cult.subGongfa.filter(Boolean).length" text="尚未修习功法 —— 去人物页习得后再来参悟。" class="rounded border border-dashed border-hairline-strong" />
      <template v-else>
        <div
          v-for="row in studyRows" :key="row.id"
          class="rounded border border-hairline px-2 py-1.5 space-y-1"
          :class="row.quote && !row.quote.reason ? '' : 'opacity-60'"
          data-study-row="1"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="min-w-0 truncate text-xs">
              {{ row.name }}
              <small class="ml-1 text-ink/40">{{ row.level }}/{{ row.maxLevel }} 层</small>
              <span v-if="row.isMain" class="ml-1 text-[10px] text-sunset-soft">主修</span>
            </span>
            <button
              class="btn shrink-0 btn-xs"
              :disabled="!row.quote || !!row.quote.reason"
              @click="doStudy(row.id)"
            >{{ row.quote && row.quote.reason ? '不可参' : '参悟' }}</button>
          </div>
          <div class="flex flex-wrap items-center gap-x-2 text-[10px] text-ink/45">
            <span :class="row.aff.kind === 'aligned' ? 'text-breeze/80' : ''">{{ row.aff.label }}</span>
            <span v-if="row.quote">耗时 {{ fmtDuration(row.quote.seconds) }}</span>
            <span v-if="row.quote">道韵 {{ row.quote.cost }}</span>
          </div>
          <p class="text-[10px] leading-relaxed text-ink/40">{{ row.aff.detail }}</p>
          <p v-if="row.quote && row.quote.reason" class="text-[10px] text-sunset-soft/70">{{ row.quote.reason }}</p>
        </div>
      </template>
    </template>
  </section>

  <!-- 土贡代纸:自底部升起,点一味即抄一张。只列对得上这一阶、且囊中有货/资格未尽的土贡 -->
  <Transition name="sheet">
    <div
      v-if="paperRank !== null"
      class="fixed inset-0 z-50 flex items-end justify-center bg-black/70"
      data-tribute-paper-sheet="1"
      @click.self="closePaper"
    >
      <div class="sheet-card w-full rounded-t-xl border-t border-sunset/40 bg-canvas pb-[env(safe-area-inset-bottom)]">
        <div class="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
          <span class="text-xs text-sunset-soft">
            以土贡代纸 · {{ paperTitle }}
            <small class="ml-1 text-ink/40">抵 {{ paperSecs }} 息 · 共 {{ paperPick.length }} 味</small>
          </span>
          <button class="btn btn-xs" @click="closePaper">收起 ▾</button>
        </div>

        <div class="max-h-[60dvh] space-y-1 overflow-y-auto overscroll-contain p-2.5">
          <p v-if="!paperPick.length" class="py-4 text-center text-[11px] text-ink/35">
            此阶暂无可代纸的抄经土贡 —— 去地脉荒驿问土可领，或先攒下对应土贡。
          </p>

          <button
            v-for="o in paperPick" :key="o.id"
            type="button"
            class="skill-card flex w-full items-start gap-2 rounded border border-hairline-strong bg-canvas-card/40 p-2 text-left hover:border-sunset/70 hover:bg-hairline/50"
            data-tribute-paper-option="1"
            :data-tribute-paper-id="o.id"
            :data-tribute-paper-name="o.name"
            @click="doTranscribeWithTribute(o.id)"
          >
            <span class="min-w-0 flex-1">
              <span class="block text-xs text-ink">「{{ o.name }}」<small class="ml-1 text-ink/40">{{ o.rank }} 品 · 土贡</small></span>
              <span class="mt-0.5 block text-[10px] text-ink/45">
                囊中 {{ o.owned }} · 余 {{ o.left }} 次 · 代 1 张{{ o.pageName }}
              </span>
            </span>
            <span class="shrink-0 self-center text-[10px] text-breeze/85">抄此张 ›</span>
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- 所修功法速览 -->
  <section class="card">
    <div class="text-[11px] text-ink/55">所修功法</div>
    <div v-if="mainDef" class="flex items-center justify-between text-xs">
      <span>主修 · {{ mainDef.name }}<small class="ml-1 text-ink/40">{{ cult.levelOf(mainDef.id) }}/{{ mainDef.maxLevel }} 层</small></span>
      <span v-if="cult.gongfaBranch[cult.mainGongfa]" class="text-[10px] text-sunset-soft">已悟道</span>
    </div>
    <div v-for="s in subDefs" :key="s!.id" class="flex items-center justify-between text-[11px] text-ink/55">
      <span>辅修 · {{ s!.name }}</span>
      <span class="text-ink/40">{{ cult.levelOf(s!.id) }}/{{ s!.maxLevel }}</span>
    </div>
    <p v-if="!mainDef" class="text-[10px] text-ink/35">尚未修习功法 —— 去人物页习得。</p>
  </section>
</template>
