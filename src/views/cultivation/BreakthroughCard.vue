<script setup lang="ts">
/**
 * 突破卡(自 CultivationView 拆出):一切与「破境」有关的交互都收在这一张卡里。
 *
 * 读数为零自算 —— 劫势四维 / 破境三途 / 劫前试炼 / 劫中抉择一律读 core 的现成出口:
 *   breakthroughInfo()、tribulationPlan()、resolveTribDecision()、PREP_NAMES…
 * 面板只负责把它们摆出来,以及把玩家的选择转发给既有的写命令(store / core)。
 *
 * 引劫读条用 250ms 的本组件计时器(读条只有几十秒,要顺滑),读条一停立即摘掉,
 * 免得整页白重渲 —— 这个计时器属于本卡,不污染外壳。
 */
import { computed, onUnmounted, ref, watch } from 'vue'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useGame } from '@/stores/game'
import { artOf } from '@/data/art'
import GlyphIcon from '@/components/GlyphIcon.vue'
import RealmGateCard from '@/components/RealmGateCard.vue'
import { TRIB_DECISIONS, resolveTribDecision, type TribDecisionId } from '@/data/tribulationDecisions'
import type { BtPathId } from '@/data/breakthroughPaths'
import {
  breakthroughInfo, attemptBreakthrough, attemptGuaranteedBreakthrough, breakthroughViewOf,
  startTribChannel, abortTribChannel
} from '@/core/breakthrough'
import { rewardedSupported, showRewardedVideo } from '@/core/ads'
import { channelLeftSec, channelProgress } from '@/core/tribulationChannel'
import { currentBeast, fightPeakBeast } from '@/core/peakBeastBattle'
import { runBtTrial } from '@/core/btTrial'
import { btTrialPoolBonus, btTrialResistBonus } from '@/core/btTrial'
import { claimConsolidation } from '@/core/btConsolidate'
import { buildTribulationPanel, tribulationKind } from '@/core/tribulation'
import { tribulationRelief } from '@/core/linggenAffinity'
import { PREP_NAMES, tribulationPlan, verdictLabel, type TribPlan } from '@/core/tribulationDecision'
import { TRIB_PREPS, tribPrepCost, type TribPrepId } from '@/data/tribPreps'
import { prepActive, usePrep } from '@/core/tribulationPrep'
import { fmt, fmtG, fmtDuration, pct } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import { playSfx } from '@/core/sfx'

const player = usePlayer()
const res = useResources()
const ui = useUi()
const game = useGame()

const info = computed(() => breakthroughInfo())

/** 劫势四维:只有大关才有 —— 小进阶不渡劫,摆星槽只会让人以为漏了什么 */
const PLAN_COLOR: Record<TribPlan['verdict'], string> = {
  danger: 'text-sunset-soft',
  hard: 'text-sunset-soft',
  ok: 'text-breeze',
  easy: 'text-breeze'
}
const plan = computed<TribPlan | null>(() => {
  if (!info.value.majorStep) return null
  // 劫型取自「这一境固定吃什么劫」,与结算同一个 tribulationKind(major)
  const kind = tribulationKind(player.major)
  const relief = tribulationRelief(player.linggen?.roots ?? [], kind.id)
  return tribulationPlan(
    buildTribulationPanel(
      player.finalStats, relief, player.major, 0, btTrialPoolBonus(), btTrialResistBonus()
    ), player.major
  )
})

// ---------- 劫中抉择:接劫姿态(standing order) ----------
// 四枚 chip 只读 TRIB_DECISIONS 表与 resolveTribDecision 读数 —— 界面不自己算代价。
const decisionChips = computed(() => {
  if (!info.value.tribulation) return []
  return TRIB_DECISIONS.map((d) => {
    const r = resolveTribDecision(d.id, player.major, res)
    const costText = d.id === 'burn_charm' && r.stoneCost
      ? `耗灵石 ${fmtG(r.stoneCost)}`
      : d.id === 'seal_wudao' && r.wudaoCost
        ? `耗道韵 ${r.wudaoCost}`
        : ''
    return { def: d, affordable: r.affordable, costText }
  })
})
const currentDecision = computed(() => game.tribDecision || 'endure')

function pickDecision(id: TribDecisionId) {
  playSfx('click')
  const d = TRIB_DECISIONS.find((x) => x.id === id)
  if (!d) return
  game.setTribDecision(id)
  // 姿态是预置,临劫再验:付不起仍可选中,只是要说清楚现在备不下
  const r = resolveTribDecision(id, player.major, res)
  if (!r.affordable) {
    ui.toast(`${d.name}:资粮不够(${id === 'burn_charm' ? '灵石' : '道韵'}不足),仍可备下此姿态`, 'info')
    return
  }
  ui.toast(`接劫姿态:${d.name}——${d.desc}`, 'info')
}

// 破境三途:读数全部来自 breakthroughInfo().path(面板不自己再算一遍,同源红线)
const pathOptions = computed(() => info.value.path?.options ?? [])

function pickPath(id: BtPathId) {
  playSfx('click')
  const o = pathOptions.value.find((x) => x.id === id)
  if (!o) return
  game.setBtPath(id)
  // 路是**预置**、不是承诺:选的时候资源不够也允许,但要把「现在走不了」说清楚
  if (!o.ok) {
    ui.toast(`${o.name}:${o.reason},可先择此路,凑齐再叩关`, 'info')
    return
  }
  ui.toast(`破境之路:${o.name}——${o.motto}`, 'info')
}

function doBreakthrough() {
  playSfx('click')
  const outcome = attemptBreakthrough()
  if (!outcome) return
  // 渡劫的雷只在大关响;成与败再各给一句定音
  if (outcome.tribulation) playSfx('tribulation')
  playSfx(outcome.ok ? 'breakthroughOk' : 'breakthroughFail')
  ui.breakthrough = breakthroughViewOf(outcome)
}

// ---------- 引劫读条(仅大关) ----------
// 大关不再「点一下即渡」:先入定引劫,读条满才自动渡。可中断、中断全额退回。

const channel = computed(() => player.tribulationChannel)
const chanNow = ref(Date.now())
let chanTimer: ReturnType<typeof setInterval> | null = null
/** 仅读条进行时才起 250ms 计时器(读条只有几十秒,要顺滑);读条一停立即摘掉,免得整页白重渲 */
watch(channel, (ch) => {
  if (ch && !chanTimer) chanTimer = setInterval(() => { chanNow.value = Date.now() }, 250)
  else if (!ch && chanTimer) { clearInterval(chanTimer); chanTimer = null }
}, { immediate: true })
onUnmounted(() => { if (chanTimer) clearInterval(chanTimer) })

const channelLeft = computed(() => (channel.value ? channelLeftSec(channel.value, chanNow.value) : 0))
const channelRatio = computed(() => (channel.value ? channelProgress(channel.value, chanNow.value) : 0))

/** 按钮分发:大关走引劫读条,小关即时尝试 */
function onBreakthroughClick() {
  if (info.value.majorStep && info.value.can) { doStartChannel(); return }
  doBreakthrough()
}

function doStartChannel() {
  playSfx('click')
  if (!startTribChannel(Date.now())) { ui.toast('此刻不可引劫', 'bad'); return }
  ui.toast('入定引劫,静待劫云汇聚……', 'info')
}

function doAbortChannel() {
  playSfx('click')
  abortTribChannel()
  ui.toast('收势止劫,资粮已退', 'info')
}

// ---------- 看广告保过(IAA) ----------
// 激励视频入口:非 TapTap 容器整块不露出(与日常/离线翻倍同一套降级纪律)。
// 看完一条广告即调 attemptGuaranteedBreakthrough —— 门槛/扣费与常规突破同源,
// 只是把「成/败」钉死在「成」;没看完(中途退出/加载失败)一律不落账。

const rewardedOn = rewardedSupported()
const adBusy = ref(false)

async function doAdBreakthrough() {
  if (adBusy.value) return
  playSfx('click')
  adBusy.value = true
  const watched = await showRewardedVideo()
  adBusy.value = false
  if (!watched) { ui.toast('需看完广告方可保过此劫', 'info'); return }
  const outcome = attemptGuaranteedBreakthrough()
  if (!outcome) { ui.toast('此刻不可保过', 'bad'); return }
  if (outcome.tribulation) playSfx('tribulation')
  playSfx('breakthroughOk')
  ui.breakthrough = breakthroughViewOf(outcome)
}

// ---------- 劫前准备:备劫物直购 ----------
// 只在临大关、且尚未引劫/开劫时可备 —— 面板在「开劫」那一刻定型,过后再买就来不及了。
// 价格与「是否已备下」一律读 data/tribPreps 与 core/tribulationPrep,界面不自己算。

const prepChips = computed(() => {
  if (!info.value.majorStep || channel.value || player.tribRun) return []
  return TRIB_PREPS.map((def) => {
    const active = prepActive(def.id)
    const cost = tribPrepCost(def.id, player.major)
    const affordable = gnValue(res.spiritStone) >= gnValue(cost)
    return {
      def, active, affordable,
      label: active ? `${def.name} 已备` : `${def.name} ${fmtG(cost)}`
    }
  })
})

function doPrep(id: TribPrepId) {
  playSfx('click')
  const r = usePrep(id, player.major)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

// ---------- 破境兽关 ----------
//
// 大境界破境的第一道关:先斩本境界巅峰妖兽,才能引天劫。
// 妖兽考战力,天劫考护持/减伤/抗性 —— 两道关的维度不同。

/** 当前该面对的那只(只有大关且未到界尽头时才有) */
const beast = computed(() => (info.value.majorStep && !player.atMaxRealm ? currentBeast() : undefined))
const canFightBeast = computed(() => !player.dead)

function doFightBeast() {
  playSfx('click')
  const out = fightPeakBeast()
  if (!out) return
  playSfx(out.win ? 'breakthroughOk' : 'breakthroughFail')
  // 战报送进回放面板,与历练/秘境共用同一套展示
  ui.breakthrough = {
    majorStep: info.value.majorStep,
    ok: out.win,
    rate: info.value.rate,
    targetName: info.value.targetName,
    rewards: info.value.rewards,
    failure: info.value.failure,
    hint: out.win ? undefined : '妖兽变强了;练上去再来 —— 每败一次你也更强一分',
    tribulation: {
      kind: out.win ? '兽关' : '兽关失利',
      waves: out.result.rounds,
      lines: out.result.log.map((l) => l.text),
      minPool: out.result.playerHpPct
    }
  }
  // 胜负已由 fightPeakBeast 内部 toast 过,这里只把战报送进回放面板
}

// ---------- 劫前试炼 ----------
// 与兽关同一套展示:战报送进回放面板,不另造一个新界面
const trial = computed(() => info.value.trial)

function doBtTrial() {
  playSfx('click')
  const out = runBtTrial()
  if (!out) return
  playSfx(out.win ? 'breakthroughOk' : 'breakthroughFail')
  ui.breakthrough = {
    majorStep: true,
    ok: out.win,
    rate: info.value.rate,
    targetName: info.value.targetName,
    rewards: info.value.rewards,
    failure: info.value.failure,
    hint: out.win ? '劫影照过面了 —— 这一劫的池与减免各厚一档' : out.enrageNote,
    tribulation: {
      kind: out.win ? '劫前试炼' : '试炼失利',
      waves: out.result.rounds,
      lines: out.result.log.map((l) => l.text),
      minPool: out.result.playerHpPct
    }
  }
}

// ---------- 境界巩固 ----------
function doClaimConsolidation() {
  playSfx('click')
  const r = claimConsolidation()
  ui.toast(r.ok ? '新境已稳,犒赏已送进邮箱' : r.reason, r.ok ? 'good' : 'bad')
}
</script>

<template>
  <!-- 突破:决意之前先把信息给足(劫势四维 / 风险 / 建议),再让玩家按下去 -->
  <section class="card">
    <div class="flex items-baseline justify-between text-[11px] text-ink/55">
      <span>下一步:{{ info.targetName }}</span>
      <span v-if="info.majorStep" class="rounded bg-dusk/15 px-1.5 py-0.5 text-[10px] text-twilight">大关 · 渡劫</span>
      <span v-else class="rounded bg-ink/6 px-1.5 py-0.5 text-[10px] text-ink/45">小进阶</span>
    </div>

    <!-- 破境进度:把「卡在哪一步」摊成一条看得见的路(读 info.stages,零自算) -->
    <ol class="space-y-0.5" data-block="bt-stages" aria-label="破境进度">
      <li
        v-for="s in info.stages" :key="s.key"
        class="flex items-center gap-1.5 text-[11px] leading-snug"
        :class="[
          s.state === 'done' ? 'text-breeze/90'
            : s.state === 'current' ? 'text-sunset-soft'
              : s.state === 'optional' ? 'text-ink/45' : 'text-ink/30'
        ]"
      >
        <GlyphIcon v-if="s.state === 'done'" name="check" :size="10" />
        <span
          v-else class="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
          :class="s.state === 'current' ? 'bg-sunset-soft' : s.state === 'optional' ? 'bg-ink/30' : 'bg-ink/20'"
        />
        <span class="font-kai">{{ s.label }}</span>
        <span v-if="s.state === 'current'" class="text-[10px] text-ink/50">
          · {{ s.gap }}<template v-if="s.to"> → {{ s.to }}</template>
        </span>
        <span v-else-if="s.state === 'optional'" class="text-[10px] text-ink/40">临劫再定</span>
      </li>
    </ol>

    <!-- 道关:每十层末尾的可选两难题;不挡破境,只决定能否多刻一枚道基 -->
    <RealmGateCard />

    <!-- 兽关:大境界破境的第一道关,必须先斩本境界巅峰妖兽,才能引劫 -->
    <div v-if="beast" class="space-y-1.5 rounded border px-2 py-1.5"
         :class="beast.slain ? 'border-breeze/35 bg-midnight/15' : 'border-sunset/40 bg-sunset/10'"
         data-block="peakbeast">
      <div class="flex items-center gap-2">
        <span class="art-avatar art-avatar-sm shrink-0" :title="beast.def.name">
          <img v-if="artOf('peakbeast', beast.def.id)" class="art-avatar-img"
               loading="lazy" decoding="async"
               :src="artOf('peakbeast', beast.def.id)!" :alt="beast.def.name" />
          <template v-else>{{ beast.def.icon }}</template>
        </span>
        <span class="grow text-[11px] font-kai" :class="beast.slain ? 'text-breeze' : 'text-sunset-soft'">
          {{ beast.slain ? '兽关已过' : '破境之前:先斩' }}{{ beast.slain ? '' : `「${beast.def.name}」` }}
        </span>
        <span v-if="beast.slain" class="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-breeze/80"><GlyphIcon name="check" :size="10" />已斩</span>
        <span v-else-if="beast.lossCount > 0" class="shrink-0 text-[10px] text-sunset-soft/80">
          已败 {{ beast.lossCount }} 次 · 它现在 ×{{ beast.enrageMult.toFixed(2) }}
        </span>
      </div>
      <p v-if="!beast.slain" class="text-[10px] leading-relaxed text-ink/55">{{ beast.def.intro }}</p>
      <p v-if="!beast.slain && beast.lossCount > 0" class="text-[10px] leading-relaxed text-sunset-soft/70">
        它记得你 —— 每败一次它更强一分,你也更强一分。练上去再来。
      </p>
      <button
        v-if="!beast.slain"
        class="btn btn-primary w-full !py-2 text-xs"
        :disabled="!canFightBeast"
        @click="doFightBeast"
      >{{ canFightBeast ? `挑战${beast.def.name}` : '身死道消,不可再战' }}</button>
    </div>

    <!-- 劫前试炼:大关可先与「劫影」斗一场 —— 打过了,这一劫的池与减免各厚一档 -->
    <div
      v-if="info.majorStep && !player.atMaxRealm && trial.available"
      class="space-y-1 rounded bg-canvas-card/70 px-2 py-1.5" data-block="bt-trial"
    >
      <div class="flex items-baseline justify-between">
        <span class="text-[10px] font-kai text-ink/70">劫前试炼 · 劫影</span>
        <span v-if="trial.cleared" class="text-[10px] text-breeze">已照面</span>
        <span v-else-if="trial.fails > 0" class="text-[10px] text-sunset-soft/80">劫影 ×{{ trial.enrage.toFixed(2) }}</span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/55">{{ trial.intro }}</p>
      <p class="text-[10px] text-ink/45">
        过关:劫初气血池 +{{ pct(trial.poolBonus) }} · 减免 +{{ pct(trial.resistBonus) }} —— 只对渡这一劫有效
      </p>
      <button
        class="btn w-full !py-2 text-xs"
        :class="trial.cleared ? 'btn-ghost' : 'btn-primary'"
        :disabled="trial.cleared || player.dead"
        @click="doBtTrial"
      >{{ player.dead ? '身死道消,不可再战' : trial.cleared ? '这一劫的影已照过' : '与劫影一战' }}</button>
    </div>

    <!-- 境中四途(§5.2):先择路,再叩关。四条路付的灵气不同、赢面也不同 ——
         选择本身就是这一层的内容,所以摆在成功率**之上** -->
    <div v-if="pathOptions.length" class="rounded bg-canvas-card/70 px-2 py-1.5" data-block="bt-paths">
      <p class="text-[9px] text-ink/40">破境四途 —— 灵气价与赢面各不相同,先择其一:</p>
      <div class="mt-1 grid grid-cols-2 gap-1">
        <button
          v-for="p in pathOptions" :key="p.id"
          class="rounded border px-1 py-1 text-left text-[10px] leading-snug transition-colors"
          :class="[
            info.path?.current === p.id
              ? 'border-sunset-soft/70 bg-hairline text-ink/85'
              : 'border-hairline-strong bg-canvas/60 text-ink/55',
            !p.ok ? 'opacity-45' : ''
          ]"
          :data-path="p.id"
          @click="pickPath(p.id)"
        >
          <span class="flex items-baseline justify-between gap-1">
            <b class="font-kai">{{ p.name }}</b>
            <span class="text-[9px]" :class="info.path?.current === p.id ? 'text-sunset-soft' : 'text-ink/40'">
              {{ p.rate >= 1 ? '必成' : pct(p.rate) }}
            </span>
          </span>
          <span class="block text-[9px] text-ink/40">{{ p.motto }}</span>
          <span class="block text-[9px] text-ink/45">
            灵气 {{ Math.round((p.qiCost / Math.max(1, player.qiCapValue)) * 100) }}%<template v-if="p.wudaoCost"> · 道韵 {{ p.wudaoCost }}</template><template v-else-if="p.wudaoGain"> · 得道韵 {{ p.wudaoGain }}</template><template v-if="p.contributionCost"> · 贡献 {{ p.contributionCost }}</template>
          </span>
          <span v-if="!p.ok" class="block text-[9px] text-sunset-soft/80">{{ p.reason }}</span>
        </button>
      </div>
    </div>

    <!-- 境界巩固:新境未稳。不做硬门 —— 没做完照样能破境,只是赢面少一档 -->
    <div
      v-if="info.consolidation.unstable"
      class="space-y-1 rounded border border-sunset/25 bg-sunset/10 px-2 py-1.5" data-block="bt-consolidate"
    >
      <div class="flex items-baseline justify-between">
        <span class="text-[10px] font-kai text-sunset-soft/90">新境未稳 · 坐稳道基</span>
        <span class="text-[10px] text-ink/50">{{ info.consolidation.done }}/{{ info.consolidation.need }} 件</span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/55">
        未坐稳之前,小关破境赢面少 {{ pct(info.consolidation.penalty) }} —— 稳了便回来。
      </p>
      <div class="space-y-0.5">
        <div
          v-for="r in info.consolidation.rows" :key="r.id"
          class="flex items-center justify-between text-[10px]"
          :class="r.done ? 'text-breeze/80' : 'text-ink/55'"
        >
          <span>{{ r.name }}<span class="ml-1 text-ink/35">{{ r.desc }}</span></span>
          <span class="tabular shrink-0">{{ r.progress }}/{{ r.target }}</span>
        </div>
      </div>
      <button
        class="btn btn-primary w-full !py-2 text-xs"
        :disabled="info.consolidation.done < info.consolidation.need"
        @click="doClaimConsolidation"
      >{{ info.consolidation.done < info.consolidation.need
          ? `尚差 ${info.consolidation.need - info.consolidation.done} 件`
          : '坐稳道基 · 领犒赏' }}</button>
    </div>

    <!-- 小进阶:概率是一个可以堆的骰子,摆出来 -->
    <div v-if="!info.majorStep" class="flex items-center justify-between rounded bg-canvas-card/60 px-2 py-1.5 text-[11px]">
      <span class="text-ink/50">进阶成功率<template v-if="info.path">（{{ pathOptions.find((p) => p.id === info.path!.current)?.name }}）</template></span>
      <span class="tabular" :class="info.rate >= 0.7 ? 'text-breeze' : 'text-sunset-soft'">
        {{ info.rate >= 1 ? '必成' : pct(info.rate) }}
      </span>
    </div>

    <!-- 大关:劫型 + 四维星槽 + 劫势评语。天劫不掷概率,故这里不摆成功率。
         卡面做一层极缓的「劫云预兆」呼吸(opacity/box-shadow,周期 6s) -->
    <div v-if="plan" class="bt-omen space-y-1.5 rounded border border-dusk/25 bg-dusk/10 px-2 py-1.5">
      <div class="flex items-baseline gap-2">
        <span class="shrink-0 grid h-5 w-5 place-items-center rounded bg-dusk/20 text-[10px] text-twilight">{{ plan.kind.seal }}</span>
        <p class="grow text-[11px] leading-snug text-twilight">{{ plan.kind.name }}</p>
        <span class="shrink-0 text-[10px]" :class="PLAN_COLOR[plan.verdict]">
          劫势 {{ verdictLabel(plan.verdict) }}
        </span>
      </div>
      <div class="grid grid-cols-4 gap-1">
        <div v-for="(name, key) in PREP_NAMES" :key="key" class="rounded bg-canvas/60 px-0.5 py-1 text-center">
          <p class="text-[9px] text-ink/45">{{ name }}</p>
          <p
            class="flex items-center justify-center gap-[1px]"
            role="img" :aria-label="`${name} ${plan.prep[key]} 星`"
            :class="plan.prep[key] === 0 ? 'text-ink/25' : 'text-sunset-soft'"
          >
            <GlyphIcon
              v-for="n in 3" :key="n" name="star" :size="8"
              class="transition-opacity duration-700"
              :class="n <= plan.prep[key] ? 'opacity-100' : 'opacity-20'"
            />
          </p>
        </div>
      </div>
      <div class="flex justify-between text-[10px] text-ink/45">
        <span>共 {{ plan.waves }} 道 · {{ plan.waveShape === 'frontLoaded' ? '起手两道最重' : '逐道加重' }}</span>
        <span>减免 {{ pct(plan.raw.resist) }} · 池深 {{ (plan.raw.guard * 100).toFixed(0) }}%</span>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/50">{{ plan.kind.desc }}</p>
      <!-- 劫种附加层(心魔劫/幻境劫):这一境除了劫型,还多一层考验 —— 提前挑明,免得临劫被阴 -->
      <p v-if="info.tribulation?.augment" class="rounded bg-dusk/15 px-1.5 py-1 text-[10px] leading-relaxed text-twilight" data-block="bt-augment">
        <span class="font-kai">{{ info.tribulation.augment.name }}</span> · <span class="opacity-75">{{ info.tribulation.augment.desc }}</span>
      </p>
      <p class="text-[10px] leading-relaxed text-ink/50"><span class="text-ink/70">主要风险:</span>{{ plan.risks.join(';') }}</p>
      <p class="text-[10px] leading-relaxed text-ink/40">{{ plan.advice }}</p>
    </div>

    <!-- 备劫清单:把四维缺口翻成「能去哪补」,让准备成为看得见的一步(读 plan.checklist,零自算) -->
    <div v-if="plan" class="space-y-1 rounded border border-dusk/20 bg-canvas/40 px-2 py-1.5" data-block="bt-checklist">
      <p class="text-[9px] text-ink/40">备劫清单 —— 劫前把这几处补齐,比事后追悔便宜:</p>
      <div
        v-for="it in plan.checklist" :key="it.key"
        class="flex items-start gap-1.5 text-[10px] leading-snug"
      >
        <span
          class="mt-[3px] inline-block h-1.5 w-1.5 shrink-0 rounded-full"
          :class="it.state === 'ready' ? 'bg-breeze/90'
            : it.state === 'weak' ? 'bg-sunset-soft' : 'bg-sunset/80'"
        />
        <span class="w-8 shrink-0 text-ink/45">{{ PREP_NAMES[it.key] }}</span>
        <span class="grow" :class="it.state === 'ready' ? 'text-breeze/75' : 'text-ink/60'">{{ it.how }}</span>
      </div>
      <!-- 备劫物直购:一符一维,花灵石即得 buff;已备/付不起即置灰 -->
      <div v-if="prepChips.length" class="flex flex-wrap gap-1 pt-0.5">
        <button
          v-for="p in prepChips" :key="p.def.id"
          class="rounded border px-1.5 py-0.5 text-[9px] transition-colors"
          :class="p.active
            ? 'border-breeze/40 bg-midnight/20 text-breeze/80'
            : p.affordable
              ? 'border-sunset-soft/50 bg-canvas-card text-ink/80'
              : 'border-hairline bg-canvas/50 text-ink/30'"
          :disabled="p.active || !p.affordable"
          @click="doPrep(p.def.id)"
        >
          {{ p.label }}<span class="ml-1 opacity-60">{{ p.def.desc }}</span>
        </button>
      </div>
    </div>

    <!-- 劫中抉择:接劫姿态(standing order) —— 摆在按钮之上,先择姿态、再引劫 -->
    <div v-if="decisionChips.length" class="rounded bg-canvas-card/70 px-2 py-1.5" data-block="bt-decisions">
      <p class="text-[9px] text-ink/40">接劫姿态——临到气血将枯的那一道才兑现,只选一种:</p>
      <div class="mt-1 grid grid-cols-2 gap-1">
        <button
          v-for="c in decisionChips" :key="c.def.id"
          class="rounded border px-1.5 py-1 text-left text-[10px] leading-snug"
          :class="[
            currentDecision === c.def.id
              ? 'border-sunset-soft/70 bg-hairline text-ink/85'
              : 'border-hairline-strong bg-canvas/60 text-ink/50',
            !c.affordable ? 'opacity-40' : ''
          ]"
          @click="pickDecision(c.def.id)"
        >
          <span class="flex items-baseline justify-between gap-1">
            <b>{{ c.def.name }}</b>
            <span v-if="c.costText" class="text-[9px]" :class="c.affordable ? 'text-ink/45' : 'text-sunset-soft'">{{ c.costText }}</span>
          </span>
          <span class="mt-0.5 block text-[9px] opacity-70">{{ c.def.cost }}</span>
        </button>
      </div>
    </div>

    <!-- 奖励预告 + 代价预告:决意之前把这一把的账算清 -->
    <div class="flex flex-wrap justify-between gap-x-3 text-[11px]" data-block="bt-forecast">
      <span v-if="info.rewards.diamonds > 0" class="text-sunset-soft">
        成:钻石 +{{ info.rewards.diamonds }}<template v-if="info.rewards.gongfa"> · 渡劫得《{{ info.rewards.gongfa }}》</template>
      </span>
      <span class="text-sunset-soft/80">
        败:折损 {{ pct(info.failure.expLossPct) }} 修为 · 道伤 {{ info.failure.injurySec }}s<template v-if="info.majorStep"> · 弃劫折损 {{ pct(info.failure.yieldExpLossPct) }}</template>
      </span>
      <!-- 劫痕:大关渡劫连败的累积补偿,下次渡劫气血池厚一档 —— 让「败」也有可见的沉淀 -->
      <span v-if="info.majorStep && info.scar.count > 0" class="text-twilight/80">
        劫痕 {{ info.scar.count }} 道 · 下次劫初气血池 +{{ pct(info.scar.bonus) }}
      </span>
      <!-- 小关越败越耐受:连败既抬下次赢面,又压这次折损 —— 一次把两面说清 -->
      <span v-if="!info.majorStep && info.streak && info.streak.count > 0" class="text-sunset-soft/80">
        连败 {{ info.streak.count }} 次 · 成功率 +{{ pct(info.streak.bonus) }} · 折损已降至 {{ pct(info.failure.expLossPct) }}
      </span>
      <!-- 连渡/断连:本世当前连渡 + 生涯最高(长线纪录,跨世不清,详见修行簿) -->
      <span v-if="info.winStreak.best > 1" class="text-breeze/80">
        {{ info.winStreak.cur > 1 ? `连渡 ${info.winStreak.cur} 次` : '连渡已断' }} · 生涯最高 {{ info.winStreak.best }} 次
      </span>
    </div>

    <!-- 渡劫进行态:劫云已聚,逐道出招面板弹出盖屏(见 BreakthroughDialog)。
         这里只留一句落款,免得底下还摆着可点的「入定引劫」。 -->
    <div v-if="player.tribRun" class="rounded border border-dusk/40 bg-dusk/10 px-2 py-2 text-[11px] text-twilight" data-block="bt-run-hint">
      劫云压顶 —— 逐道承劫中,当场出招接它。
    </div>
    <!-- 引劫读条:大关入定引劫,读满自动渡;可中断、中断全额退回 -->
    <div v-else-if="channel" class="space-y-1.5 rounded border border-dusk/30 bg-dusk/10 px-2 py-2" data-block="bt-channel">
      <div class="flex items-baseline justify-between text-[11px] text-twilight">
        <span>入定引劫 · 劫云汇聚</span>
        <span class="tabular text-ink/60">剩 {{ fmtDuration(channelLeft) }}</span>
      </div>
      <div class="h-1.5 overflow-hidden rounded bg-canvas-card">
        <div class="bar-fill h-full rounded bg-twilight/70" :style="{ width: `${channelRatio * 100}%` }" />
      </div>
      <button class="btn w-full !py-1.5 text-xs" @click="doAbortChannel">收势止劫(全额退回资粮)</button>
    </div>
    <button v-else class="btn btn-primary w-full" :disabled="!info.can" @click="onBreakthroughClick">
      {{ info.can ? (info.majorStep ? `入定引劫 · ${info.targetName}` : `尝试突破 · ${info.targetName}`) : info.reason }}
    </button>
    <div v-if="info.can || info.yuanCost > 0" class="flex flex-wrap justify-between gap-x-3 text-xs text-ink/60">
      <span>耗灵气 {{ fmt(info.qiCost) }}</span>
      <!-- §13.1 仙人阶突破:仙界内大关另扣仙元力(灵泉台凝聚) -->
      <span v-if="info.yuanCost > 0" class="text-sunset-soft/80">耗仙元力 {{ info.yuanCost }}</span>
    </div>

    <!-- 看广告保过(IAA):仅 TapTap 容器且配了广告位时露出,非容器环境整块消失。
         看完一条激励视频即保过这一关(小关不再掷率、大关不再看天劫脸色) -->
    <div
      v-if="rewardedOn && info.can && !channel && !player.tribRun"
      class="flex items-center justify-between gap-2 rounded border border-sunset/35 bg-canvas/40 px-2 py-1.5"
      data-block="bt-ad-pass"
    >
      <p class="text-[10px] leading-relaxed text-ink/45">
        看完一条激励视频,此关保过 —— 必晋入 {{ info.targetName }}。
      </p>
      <button class="btn btn-sm shrink-0" :disabled="adBusy" @click="doAdBreakthrough">
        {{ adBusy ? '广告播放中…' : '看广告 · 保过' }}
      </button>
    </div>

    <!-- 旧版一行式劫况提要:静态预估承劫率(与 traceTribulation 同源) -->
    <div v-if="info.tribulation" class="rounded bg-canvas-card p-2 text-[11px] leading-relaxed text-ink/60">
      此行将渡<b class="text-sunset-soft">{{ info.tribulation.kind }}</b>,
      静态预估承劫率 {{ pct(info.tribulation.estimate) }}。
      <ul v-if="info.tribulation.parts.length" class="mt-1 list-inside list-disc">
        <li v-for="p in info.tribulation.parts" :key="p">{{ p }}</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
/* 大关「劫云预兆」呼吸:只动 opacity/box-shadow(不碰布局),周期 6s,含局部 paint 隔离。
   降级:prefers-reduced-motion 与游戏内减动效开关(.fx-reduced)各一行。 */
.bt-omen {
  animation: btOmen 6s ease-in-out infinite;
  contain: paint;
  will-change: opacity;
}
@keyframes btOmen {
  0%, 100% { opacity: 1; box-shadow: inset 0 0 0 1px rgb(167 139 250 / 0.14); }
  50% { opacity: 0.94; box-shadow: inset 0 0 22px 1px rgb(167 139 250 / 0.16); }
}
@media (prefers-reduced-motion: reduce) {
  .bt-omen { animation: none; }
}
:global(.fx-reduced) .bt-omen { animation: none !important; }
</style>
