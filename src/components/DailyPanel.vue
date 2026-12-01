<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDaily } from '@/stores/daily'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { QUIZ_TOPIC_LABELS, quizReward, type QuizPaperItem } from '@/data/quiz'
import { riddleDef, coupletDef } from '@/data/loreGames'
import { paperReward, type PaperItem } from '@/core/loreGames'
import type { PaperAnswerResult } from '@/stores/daily'
import { signinScaled } from '@/data/signin'
import { memorialGivesExp, dailyQuestById } from '@/data/questDaily'
import { currencyDef } from '@/data/tables/currencies'
import { stoneByTier } from '@/core/formulas'
import { cfg } from '@/core/remoteConfig'
import { rewardedSupported, showRewardedVideo } from '@/core/ads'
import { gnValue } from '@/utils/gnum'
import { fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'
import CountMeter from '@/components/CountMeter.vue'
import XuYuanPanel from '@/components/XuYuanPanel.vue'

// 日常循环:上半七日签到,下半一卷五问的新科试炼,再下 §15 十八日常与膜拜。
// 跨日推进由 store.ensure() 统一处理;本组件只渲染与派发手势。

const daily = useDaily()
const player = usePlayer()
const ui = useUi()
const router = useRouter()

onMounted(() => { daily.ensure() })

// ---------- 签到 ----------

const lastLines = ref<string[]>([])

/** 各格预读(灵石按当阶折成数,小额资源显示微放后的份) */
function cellPreview(slot: number): string {
  const cell = daily.signinCells[slot]
  if (!cell) return ''
  const d = cell.def
  const parts: string[] = []
  if (d.stoneN) parts.push(`灵石×${Math.round(gnValue(stoneByTier(daily.tier, d.stoneN)))}`)
  if (d.herb) parts.push(`灵草×${signinScaled(d.herb, daily.tier)}`)
  if (d.ore) parts.push(`矿石×${signinScaled(d.ore, daily.tier)}`)
  if (d.wudao) parts.push(`道韵×${signinScaled(d.wudao, daily.tier)}`)
  if (d.equip) parts.unshift('法器')
  return parts.join(' ')
}

function doClaim() {
  const r = daily.claimSignin()
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('marketDeal')
  lastLines.value = r.reward?.lines ?? []
  ui.toast('签到已成', 'good')
}

// ---------- 新科试炼 ----------

const pickedPos = ref<number | null>(null)
const justCorrect = ref(false)
/** 已答但尚未翻页的那道题:store 的游标已前进,反馈要钉在原题上 */
const locked = ref<QuizPaperItem | null>(null)

const current = computed(() => daily.quizCurrent)
const shown = computed<QuizPaperItem | null>(() => (pickedPos.value === null ? current.value : locked.value))
const position = computed(() => (pickedPos.value === null ? daily.quizIndex + 1 : daily.quizIndex))
/** 刚答这题的正解文案(锁题期间显示对错与正解) */
const rightText = computed(() => {
  const it = shown.value
  return it ? (it.options.find((o) => o.key === it.answer)?.text ?? '') : ''
})

/** 结算预览(与 store 实发同源函数) */
const settle = computed(() =>
  daily.quizFinished ? quizReward(daily.quizCorrect, daily.quizOrder.length, daily.tier) : null
)
const settleLines = computed(() => {
  const r = settle.value
  if (!r) return []
  return [
    `灵石 +${Math.round(gnValue(r.stone))}`,
    `道韵 +${r.wudao}`
  ]
})

function choose(pos: number) {
  if (pickedPos.value !== null) return
  locked.value = current.value // 先钉住原题,答完游标即前进
  const r = daily.answerQuiz(pos)
  if (!r.ok) {
    locked.value = null
    ui.toast(r.reason, 'info')
    return
  }
  pickedPos.value = pos
  justCorrect.value = !!r.correct
  playSfx(r.correct ? 'eventPick' : 'click')
  if (r.finished) {
    if (r.rewarded?.perfect) playSfx('breakthroughOk')
    ui.toast(r.rewarded?.perfect ? '五问全中,才思通明' : '卷已交,明日再来', r.rewarded?.perfect ? 'good' : 'info')
  }
}

function goNext() {
  pickedPos.value = null
  locked.value = null
}

function optionClass(pos: number, answerKey: string): string {
  if (pickedPos.value === null) return 'quiz-opt'
  const key = shown.value?.options[pos]?.key
  if (key === answerKey) return 'quiz-opt opt-right'
  if (pickedPos.value === pos) return 'quiz-opt opt-wrong'
  return 'quiz-opt opt-dim'
}

/** 文会两份卷共用的选项着色(picked 为 null 表示尚未作答) */
function optClass(picked: number | null, item: PaperItem | null, pos: number): string {
  if (picked === null) return 'quiz-opt'
  const key = item?.options[pos]?.key
  if (key === item?.answer) return 'quiz-opt opt-right'
  if (picked === pos) return 'quiz-opt opt-wrong'
  return 'quiz-opt opt-dim'
}

// ---------- 文会三雅:灯谜 / 对句 / 求签 ----------
// 与新科试炼同一交互:翻页前钉住原题(游标已前进),答完显示对错与正解。
// 判据只认选项 key(位置互不相关),背「永远点第一个」作不了弊。

/** 一份卷的小状态机(灯谜与对句同律,故不写两遍) */
function paperGame(
  current: () => PaperItem | null,
  orderLen: () => number,
  index: () => number,
  answer: (pos: number) => PaperAnswerResult
) {
  const picked = ref<number | null>(null)
  const locked = ref<PaperItem | null>(null)
  const correct = ref(false)
  const shown = computed<PaperItem | null>(() => (picked.value === null ? current() : locked.value))
  const position = computed(() => (picked.value === null ? index() + 1 : index()))
  const rightText = computed(() => {
    const it = shown.value
    return it ? (it.options.find((o) => o.key === it.answer)?.text ?? '') : ''
  })
  const settled = computed(() => picked.value === null && orderLen() > 0 && index() >= orderLen())
  function choose(pos: number): PaperAnswerResult {
    if (picked.value !== null) return { ok: false, reason: '' }
    locked.value = current() // 先钉住原题,答完游标即前进
    const r = answer(pos)
    if (!r.ok) { locked.value = null; return r }
    picked.value = pos
    correct.value = !!r.correct
    return r
  }
  function next() { picked.value = null; locked.value = null }
  return { picked, shown, position, rightText, correct, settled, choose, next }
}

const {
  picked: rPicked, shown: rShown, position: rPosition, rightText: rRightText,
  correct: rCorrect, settled: rSettled, choose: rChoose, next: rNext
} = paperGame(
  () => daily.riddleCurrent, () => daily.riddleOrder.length, () => daily.riddleIndex,
  (pos) => daily.answerRiddle(pos)
)
const {
  picked: cPicked, shown: cShown, position: cPosition, rightText: cRightText,
  correct: cCorrect, settled: cSettled, choose: cChoose, next: cNext
} = paperGame(
  () => daily.coupletCurrent, () => daily.coupletOrder.length, () => daily.coupletIndex,
  (pos) => daily.answerCouplet(pos)
)

const rTheme = computed(() => (rShown.value ? riddleDef(rShown.value.id)?.theme ?? '打一字' : ''))
const cFrom = computed(() => (cShown.value ? coupletDef(cShown.value.id)?.from ?? '' : ''))

/** 结算预览(与 store 实发同源函数,所见即所得) */
const rSettle = computed(() => (rSettled.value ? paperReward(daily.riddleCorrect, daily.riddleOrder.length, daily.tier) : null))
const cSettle = computed(() => (cSettled.value ? paperReward(daily.coupletCorrect, daily.coupletOrder.length, daily.tier) : null))
function paperSettleLines(r: ReturnType<typeof paperReward> | null): string[] {
  if (!r) return []
  return [`灵石 +${Math.round(gnValue(r.stone))}`, `道韵 +${r.wudao}`, `文采值 +${r.wencai}`]
}

function pickRiddle(pos: number) {
  const r = rChoose(pos)
  if (!r.ok) { ui.toast(r.reason, 'info'); return }
  playSfx(r.correct ? 'eventPick' : 'click')
  if (r.finished) {
    if (r.rewarded?.perfect) playSfx('breakthroughOk')
    ui.toast(r.rewarded?.perfect ? '三谜全中,心思玲珑' : '谜卷已交,明日再来', r.rewarded?.perfect ? 'good' : 'info')
  }
}
function pickCouplet(pos: number) {
  const r = cChoose(pos)
  if (!r.ok) { ui.toast(r.reason, 'info'); return }
  playSfx(r.correct ? 'eventPick' : 'click')
  if (r.finished) {
    if (r.rewarded?.perfect) playSfx('breakthroughOk')
    ui.toast(r.rewarded?.perfect ? '三句皆工,文思泉涌' : '对句已毕,明日再来', r.rewarded?.perfect ? 'good' : 'info')
  }
}

/** 求签:一日一签,签面由日号定(所见即所得);只给道韵与阅历,不转战力 */
const fortuneLine = ref('')
function doDrawFortune() {
  const r = daily.drawFortune()
  if (!r.ok) { ui.toast(r.reason, 'info'); return }
  playSfx('eventPick')
  fortuneLine.value = `道韵 +${r.wudao} · 阅历 +${r.yueli}`
  const good = r.fortune?.level === '上' || r.fortune?.level === '上上'
  ui.toast(`${r.fortune?.level}签 · ${r.fortune?.title}`, good ? 'good' : 'info')
}

// ---------- §15 膜拜 / 十八日常 ----------

/** 膜拜等级:大境界×10 + 小境界 + 1(与 stores/daily 的领取口径同式) */
const memorialLevel = computed(() => player.major * 10 + player.sub + 1)
const memorialGives = computed(() => memorialGivesExp(memorialLevel.value))
const memorialLine = ref('')

function doMemorial() {
  const r = daily.memorialize()
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('eventPick')
  memorialLine.value = r.givesExp ? `经验 +${fmtG(r.exp)}(当前升级所需的两成)` : '境界已高,仅赐法宝/装备'
  ui.toast('膜拜已毕', 'good')
}

// ---------- 看广告得灵石(IAA) ----------

/** 激励视频入口:非 TapTap 容器整块不露出(与闭关归来同一套降级纪律) */
const rewardedOn = rewardedSupported()
const adBusy = ref(false)
/** 一条广告给多少:按当阶折算后取整(与 store 实发同源函数,所见即所得) */
const adStoneText = computed(() => fmtG(stoneByTier(daily.tier, cfg('adStoneN'))))

async function doWatchAd() {
  if (adBusy.value) return
  if (daily.adRemaining <= 0) {
    ui.toast(`今日已领满 ${cfg('adDailyLimit')} 次 —— 明日再来`, 'info')
    return
  }
  // 次数检查放在播之前:已领满就不该让玩家白看一条
  adBusy.value = true
  const ok = await showRewardedVideo()
  adBusy.value = false
  if (!ok) {
    ui.toast('需看完广告方可得灵石', 'info')
    return
  }
  const r = daily.claimAdStone()
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('marketDeal')
  ui.toast(`灵石 +${fmtG(r.stone)}`, 'good')
}

function doClaimQuest(id: string) {
  const r = daily.claimQuest(id)
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('marketDeal')
  // 附加奖励随表而定(§15.4);未登记的项只有灵石
  const extras = Object.entries(r.bonus ?? {})
    .map(([cid, n]) => `${currencyDef(cid)?.name ?? cid} +${n}`)
    .join(' · ')
  ui.toast(`灵石 +${r.stone ?? 0}${extras ? ' · ' + extras : ''}`, 'good')
}

/**
 * 一键前往:落点写在日常表里(与获取教程同一套 `to` 约定),这里只管跳 ——
 * 动作仍由目的地的界面派发,不在此夹带。BOSS 类再带 `?boss=` 直接落到该类专页。
 */
function goQuest(id: string) {
  const to = dailyQuestById(id)?.to
  if (!to) return
  playSfx('click')
  router.push({
    name: to.name,
    query: {
      ...(to.tab ? { tab: to.tab } : {}),
      ...(to.boss ? { boss: to.boss } : {})
    }
  })
}
</script>

<template>
  <section class="card" data-block="daily">
    <!-- 上半:七日签到 -->
    <div class="flex items-center justify-between">
      <h3 class="ink-title card-title">日常 · 签到</h3>
      <span class="text-[10px] text-ink/40">七日一轮,晦日得法器</span>
    </div>
    <div class="grid grid-cols-7 gap-1">
      <div
        v-for="cell in daily.signinCells" :key="cell.slot"
        class="signin-cell"
        :class="{
          'is-claimed': cell.claimed,
          'is-today': cell.isNext && daily.signinCanClaim,
          'is-done': cell.isNext && !daily.signinCanClaim
        }"
      >
        <div class="text-[10px] text-ink/45">{{ cell.slot === 6 ? '晦' : cell.slot + 1 }}</div>
        <div class="mt-0.5 truncate text-[10px]" :class="cell.def.equip ? 'text-amber-200' : 'text-ink/70'">{{ cell.def.title }}</div>
        <div class="truncate text-[9px] text-ink/35">{{ cellPreview(cell.slot) }}</div>
        <div v-if="cell.claimed" class="signin-seal">领</div>
      </div>
    </div>
    <div class="flex items-center justify-between gap-2">
      <p class="text-[10px] leading-relaxed text-ink/40">
        断签不罚,按累计领取;领过今日,明日再来。
        <span v-if="lastLines.length" class="text-emerald-300/80">{{ lastLines.join(' · ') }}</span>
      </p>
      <button
        class="btn btn-primary shrink-0 btn-sm"
        :disabled="!daily.signinCanClaim"
        @click="doClaim"
      >{{ daily.signinCanClaim ? '签到' : '已签' }}</button>
    </div>

    <div class="ink-divider" />

    <!-- 下半:新科试炼 -->
    <div class="flex items-center justify-between">
      <h3 class="ink-title card-title">新科试炼</h3>
      <span class="text-[10px] text-ink/40">每日五问 · 同日不换卷</span>
    </div>

    <!-- 交卷结算(末问反馈点过「看结算」后才盖上来) -->
    <div v-if="daily.quizFinished && pickedPos === null" class="space-y-2 rounded border border-void-700 bg-void-800/50 p-2.5">
      <div class="flex items-baseline justify-between">
        <span class="text-sm" :class="settle?.perfect ? 'text-amber-200' : 'text-ink/80'">
          {{ settle?.perfect ? '五问全中,才思通明' : '五问已毕' }}
        </span>
        <span class="tnum text-xs text-bronze-bright">{{ daily.quizCorrect }}/{{ daily.quizOrder.length }}</span>
      </div>
      <div class="text-[11px] text-emerald-300/85">{{ settleLines.join(' · ') }}</div>
      <p v-if="!settle?.perfect" class="text-[10px] leading-relaxed text-ink/40">
        对错无妨,明日一份新卷再来。
      </p>
      <p v-else class="text-[10px] leading-relaxed text-ink/40">
        全对厚赏已入账 —— 这方天地的门道,你已摸得七分。
      </p>
    </div>

    <!-- 逐题作答 -->
    <div v-else-if="shown" class="space-y-2">
      <div class="flex items-center justify-between text-[10px] text-ink/45">
        <span class="rounded border border-bronze/30 px-1.5 py-0.5 text-bronze-bright">{{ QUIZ_TOPIC_LABELS[shown.topic] }}</span>
        <span class="tnum">第 {{ position }} / {{ daily.quizOrder.length }} 问 · 已中 {{ daily.quizCorrect }}</span>
      </div>
      <p class="text-sm leading-relaxed text-ink/85">{{ shown.q }}</p>
      <div class="space-y-1.5">
        <button
          v-for="(opt, pos) in shown.options" :key="opt.key"
          class="block w-full rounded border px-2.5 py-1.5 text-left text-xs transition"
          :class="optionClass(pos, shown.answer)"
          :disabled="pickedPos !== null"
          @click="choose(pos)"
        >
          <span class="mr-1.5 text-[10px] text-ink/40">{{ opt.key }}</span>{{ opt.text }}
        </button>
      </div>
      <div v-if="pickedPos !== null" class="flex items-center justify-between pt-0.5">
        <span class="text-[11px]" :class="justCorrect ? 'text-emerald-300' : 'text-amber-200/90'">
          {{ justCorrect ? '◆ 正是此理' : `◇ 正解:${rightText}` }}
        </span>
        <button class="btn btn-xs" @click="goNext">
          {{ daily.quizIndex >= daily.quizOrder.length ? '看结算' : '下一问' }}
        </button>
      </div>
    </div>

    <p class="text-[10px] leading-relaxed text-ink/40">
      答对有灵石与道韵,五问全中另有厚赏;随时可走,进度留着,回来自续。
    </p>

    <div class="ink-divider" />

    <!-- 文会 · 灯谜(每日三谜) -->
    <div class="flex items-center justify-between">
      <h3 class="ink-title card-title">文会 · 灯谜</h3>
      <span class="text-[10px] text-ink/40">每日三谜 · 同日不换</span>
    </div>
    <div v-if="rSettled && rPicked === null" class="space-y-2 rounded border border-void-700 bg-void-800/50 p-2.5">
      <div class="flex items-baseline justify-between">
        <span class="text-sm" :class="rSettle?.perfect ? 'text-amber-200' : 'text-ink/80'">
          {{ rSettle?.perfect ? '三谜全中,心思玲珑' : '谜卷已毕' }}
        </span>
        <span class="tnum text-xs text-bronze-bright">{{ daily.riddleCorrect }}/{{ daily.riddleOrder.length }}</span>
      </div>
      <div class="text-[11px] text-emerald-300/85">{{ paperSettleLines(rSettle).join(' · ') }}</div>
      <p class="text-[10px] leading-relaxed text-ink/40">对错无妨,明日一份新谜再来。</p>
    </div>
    <div v-else-if="rShown" class="space-y-2">
      <div class="flex items-center justify-between text-[10px] text-ink/45">
        <span class="rounded border border-bronze/30 px-1.5 py-0.5 text-bronze-bright">{{ rTheme }}</span>
        <span class="tnum">第 {{ rPosition }} / {{ daily.riddleOrder.length }} 谜 · 已中 {{ daily.riddleCorrect }}</span>
      </div>
      <p class="text-sm leading-relaxed text-ink/85">{{ rShown.prompt }}</p>
      <div class="space-y-1.5">
        <button
          v-for="(opt, pos) in rShown.options" :key="opt.key"
          class="block w-full rounded border px-2.5 py-1.5 text-left text-xs transition"
          :class="optClass(rPicked, rShown, pos)"
          :disabled="rPicked !== null"
          @click="pickRiddle(pos)"
        >
          <span class="mr-1.5 text-[10px] text-ink/40">{{ opt.key }}</span>{{ opt.text }}
        </button>
      </div>
      <div v-if="rPicked !== null" class="flex items-center justify-between pt-0.5">
        <span class="text-[11px]" :class="rCorrect ? 'text-emerald-300' : 'text-amber-200/90'">
          {{ rCorrect ? '◆ 正是此谜' : `◇ 谜底:${rRightText}` }}
        </span>
        <button class="btn btn-xs" @click="rNext">
          {{ daily.riddleIndex >= daily.riddleOrder.length ? '看结算' : '下一谜' }}
        </button>
      </div>
    </div>

    <div class="ink-divider" />

    <!-- 文会 · 对句(每日三句) -->
    <div class="flex items-center justify-between">
      <h3 class="ink-title card-title">文会 · 对句</h3>
      <span class="text-[10px] text-ink/40">每日三句 · 同日不换</span>
    </div>
    <div v-if="cSettled && cPicked === null" class="space-y-2 rounded border border-void-700 bg-void-800/50 p-2.5">
      <div class="flex items-baseline justify-between">
        <span class="text-sm" :class="cSettle?.perfect ? 'text-amber-200' : 'text-ink/80'">
          {{ cSettle?.perfect ? '三句皆工,文思泉涌' : '对句已毕' }}
        </span>
        <span class="tnum text-xs text-bronze-bright">{{ daily.coupletCorrect }}/{{ daily.coupletOrder.length }}</span>
      </div>
      <div class="text-[11px] text-emerald-300/85">{{ paperSettleLines(cSettle).join(' · ') }}</div>
      <p class="text-[10px] leading-relaxed text-ink/40">对错无妨,明日一份新句再来。</p>
    </div>
    <div v-else-if="cShown" class="space-y-2">
      <div class="flex items-center justify-between text-[10px] text-ink/45">
        <span class="rounded border border-bronze/30 px-1.5 py-0.5 text-bronze-bright">对下句</span>
        <span class="tnum">第 {{ cPosition }} / {{ daily.coupletOrder.length }} 句 · 已中 {{ daily.coupletCorrect }}</span>
      </div>
      <p class="text-sm leading-relaxed text-ink/85">{{ cShown.prompt }},</p>
      <div class="space-y-1.5">
        <button
          v-for="(opt, pos) in cShown.options" :key="opt.key"
          class="block w-full rounded border px-2.5 py-1.5 text-left text-xs transition"
          :class="optClass(cPicked, cShown, pos)"
          :disabled="cPicked !== null"
          @click="pickCouplet(pos)"
        >
          <span class="mr-1.5 text-[10px] text-ink/40">{{ opt.key }}</span>{{ opt.text }}
        </button>
      </div>
      <div v-if="cPicked !== null" class="flex items-center justify-between pt-0.5">
        <span class="text-[11px]" :class="cCorrect ? 'text-emerald-300' : 'text-amber-200/90'">
          {{ cCorrect ? '◆ 工整' : `◇ 原句:${cRightText}` }}
          <template v-if="cFrom">· {{ cFrom }}</template>
        </span>
        <button class="btn btn-xs" @click="cNext">
          {{ daily.coupletIndex >= daily.coupletOrder.length ? '看结算' : '下一句' }}
        </button>
      </div>
      <p v-else-if="cFrom" class="text-[10px] text-ink/35">出自 {{ cFrom }}</p>
    </div>

    <div class="ink-divider" />

    <!-- 文会 · 求签(一日一签) -->
    <div class="flex items-center justify-between">
      <h3 class="ink-title card-title">文会 · 求签</h3>
      <span class="text-[10px] text-ink/40">一日一签 · 签不掌命</span>
    </div>
    <div class="rounded border border-void-700 bg-void-800/40 p-2.5">
      <template v-if="daily.fortuneDrawn">
        <div class="flex items-center justify-between">
          <span class="text-sm text-bronze-bright">{{ daily.fortuneToday?.level }}签 · {{ daily.fortuneToday?.title }}</span>
          <span v-if="fortuneLine" class="text-[10px] text-emerald-300/85">{{ fortuneLine }}</span>
        </div>
        <p class="mt-1 text-[11px] leading-relaxed text-ink/70">
          {{ daily.fortuneToday?.verse[0] }}<br>{{ daily.fortuneToday?.verse[1] }}
        </p>
        <p class="mt-0.5 text-[10px] leading-relaxed text-ink/40">{{ daily.fortuneToday?.explain }}</p>
      </template>
      <div v-else class="flex items-center justify-between gap-2">
        <p class="text-[10px] leading-relaxed text-ink/40">摇一支签,观今日气运。签只给道韵与阅历,不转战力。</p>
        <button class="btn btn-primary shrink-0 btn-sm" @click="doDrawFortune">求签</button>
      </div>
    </div>

    <div class="ink-divider" />

    <!-- 膜拜(§15.2):每日一次,低境界给当前升级所需经验的两成 -->
    <div class="flex items-center justify-between">
      <h3 class="ink-title card-title">膜拜</h3>
      <span class="text-[10px] text-ink/40">{{ memorialLevel }} 级 · 每日一次</span>
    </div>
    <div class="flex items-center justify-between gap-2">
      <p class="text-[10px] leading-relaxed text-ink/40">
        <template v-if="memorialGives">叩首一次,赐当前升级所需经验的两成。</template>
        <template v-else>境界已高,膜拜不再授经验,仅赐法宝/装备。</template>
        <span v-if="memorialLine" class="text-emerald-300/80">{{ memorialLine }}</span>
      </p>
      <button
        class="btn btn-primary shrink-0 btn-sm"
        :disabled="daily.memorialDay === daily.questDay && daily.memorialDay !== 0"
        @click="doMemorial"
      >膜拜</button>
    </div>

    <div class="ink-divider" />

    <!-- 看广告得灵石(IAA):仅 TapTap 容器且配了广告位时露出,非容器环境整块消失 -->
    <template v-if="rewardedOn">
      <div class="flex items-center justify-between">
        <h3 class="ink-title card-title">看广告 · 灵石</h3>
        <span class="text-[10px]" :class="daily.adRemaining > 0 ? 'text-ink/40' : 'text-ink/25'">
          今日余 {{ daily.adRemaining }}/{{ cfg('adDailyLimit') }} 次
        </span>
      </div>
      <div class="flex items-center justify-between gap-2">
        <p class="text-[10px] leading-relaxed text-ink/40">
          看完一条激励视频,得灵石 {{ adStoneText }}。
        </p>
        <button
          class="btn btn-primary shrink-0 btn-sm"
          :disabled="adBusy || daily.adRemaining <= 0"
          @click="doWatchAd"
        >{{ adBusy ? '广告播放中…' : daily.adRemaining > 0 ? '看广告' : '今日已领满' }}</button>
      </div>

      <div class="ink-divider" />
    </template>

    <!-- 十八日常(§15.1):进度从开日基线起算,达成即可领 -->
    <div class="flex items-center justify-between">
      <h3 class="ink-title card-title">每日任务</h3>
      <span class="text-[10px]" :class="daily.questClaimable > 0 ? 'text-amber-200' : 'text-ink/40'">
        <template v-if="daily.questClaimable > 0">可领 {{ daily.questClaimable }} 项</template>
        <template v-else>十八日常 · 达成自动记进度</template>
      </span>
    </div>
    <div class="space-y-1">
      <div
        v-for="row in daily.questRows" :key="row.def.id"
        class="rounded border px-2 py-1"
        :class="row.legacy ? 'border-void-800 opacity-50' : row.claimed ? 'border-void-800 opacity-50' : row.done ? 'border-emerald-600/40' : 'border-void-700'"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="min-w-0 truncate text-xs" :class="row.done && !row.claimed && !row.legacy ? 'text-emerald-200' : ''">
            {{ row.def.name }}
            <small class="ml-1 text-[10px] text-ink/40">{{ row.def.entry }}</small>
          </span>
          <div class="flex shrink-0 items-center gap-1">
            <span v-if="row.legacy" class="text-[10px] text-ink/40">未开放</span>
            <span v-else-if="row.claimed" class="text-[10px] text-ink/40">已领</span>
            <button
              v-else-if="row.done"
              class="btn btn-primary btn-xs"
              @click="doClaimQuest(row.def.id)"
            >领</button>
            <template v-else>
              <CountMeter
                :value="row.progress" :max="row.target"
                :label="`${row.def.name}进度`"
              />
              <!-- 快捷跳转:只有真去别处做的任务才有落点(留本页可做的则不显按钮) -->
              <button
                v-if="row.def.to"
                class="btn btn-xs"
                :data-quest-go="row.def.id"
                @click="goQuest(row.def.id)"
              >前往 ▸</button>
            </template>
          </div>
        </div>
        <div class="text-[10px] text-ink/40">{{ row.def.requirement }} · 赏 {{ row.def.reward }}</div>
      </div>
    </div>
  </section>

  <!-- 心愿:自许的愿,押灵石许下、达成后还愿得小额常驻词条 -->
  <XuYuanPanel />
</template>

<style scoped>
.signin-cell {
  position: relative;
  @apply rounded border border-void-700 bg-void-800/40 px-1 py-1.5 text-center;
  min-height: 3.4rem;
}
.signin-cell.is-today {
  @apply border-bronze/70 bg-bronze/10;
  box-shadow: inset 0 0 0 1px rgb(183 212 232 / 0.18);
}
.signin-cell.is-done {
  @apply border-emerald-600/40;
}
.signin-cell.is-claimed {
  @apply opacity-55;
}
/* 已领印章:一方压在角上的朱印,纯 CSS 无图 */
.signin-seal {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 2px;
  border: 1px solid rgb(216 122 122 / 0.75);
  color: rgb(216 122 122 / 0.85);
  font-size: 9px;
  line-height: 1;
  transform: rotate(-8deg);
  pointer-events: none;
}
.quiz-opt {
  @apply border-void-600 text-ink/80;
}
.quiz-opt:disabled {
  @apply cursor-default opacity-100;
}
.quiz-opt:not(:disabled):hover {
  @apply border-bronze/60 bg-void-700/70;
}
.quiz-opt.opt-right {
  @apply border-emerald-500/70 bg-emerald-900/25 text-emerald-200;
}
.quiz-opt.opt-wrong {
  @apply border-red-500/60 bg-red-900/20 text-red-200/90;
}
.quiz-opt.opt-dim {
  @apply opacity-45;
}
</style>
