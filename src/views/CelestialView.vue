<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { CombatResult } from '@/types'
import { usePlayer } from '@/stores/player'
import { useEndgame } from '@/stores/endgame'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useAdventure } from '@/stores/adventure'
import { DAO_PATHS, CELESTIAL_WORLDS, TRIALS, FURNACE_RATES, daoPathDef } from '@/data/endgame'
import { PACTS, pactDef } from '@/data/pacts'
import { MUTATORS } from '@/data/mutators'
import { RULESET_VERSION, RULESET_CHANGELOG, isStaleRuleset, rulesetChangesSince } from '@/data/ruleset'
import { runExpedition, runTrial, runMutation, expeditionReward, chooseDaoPath, meltIntoDaoSource, endgameUnlocked } from "@/core/expedition"
import { grantTrialGongfa } from '@/core/gongfaGain'
import { gainPetFrom } from '@/core/petGain'
import { PET_EXPEDITION_CHANCE } from '@/data/constants'
import { EXPEDITION_GONGFA_CHANCE } from '@/core/gongfaRoll'
import { todayChallenge, verifyChallenge, CHALLENGE_ENTRY_COST, type ChallengeDraft } from '@/core/challenge'
import { runGauntlet, celestialFoeCaliber, worldFoeSnap, mergeRules, type GauntletReport } from '@/core/gauntlet'
import { FINALE_TITLE, FINALE_DESC, FINALE_RULE_TEXT, FINALE_FOE, FINALE_ANCHOR_TIER } from '@/data/finale'
import { runFinale, completeFinale, finaleUnlocked, finaleMissing, finalePreIds, finalePostIds, finaleEndId, FINALE_REWARD_DAO_SOURCE } from '@/core/finale'
import { postFinaleAvailable, postFinaleHooks, playPostFinale } from '@/core/postfinale'
import { storyDef } from '@/data/story'
import { playSfx } from '@/core/sfx'
import CombatPanel from '@/components/CombatPanel.vue'
import { celestialWorldDef } from '@/data/endgame'
import { mutatorDef } from '@/data/mutators'
import { SIM_PROFILES, profileStatsAt } from '@/core/buildProfiles'
import { createRandom } from '@/utils/random'
import { fmt, fmtG } from '@/utils/format'
import { useSmoothNumber } from '@/composables/useSmoothNumber'

const player = usePlayer()
const eg = useEndgame()
const res = useResources()
const ui = useUi()
const adv = useAdventure()
const router = useRouter()

// 道源是这一页的主角(2xl 字号),凝结道果时会跳变 —— 闪一下让「进账」被看见
const sDao = useSmoothNumber(computed(() => eg.daoSource), { jumpAbove: 1e12 })

const tab = ref<'dao' | 'world' | 'trial' | 'rules' | 'finale'>('dao')
const pactSel = ref<string | null>(null)
const worldSel = ref<string>(CELESTIAL_WORLDS[0].id)
const mutSel = ref<string[]>([])
const lastReport = ref<string[]>([])
const daily = ref<{ draft: ChallengeDraft; verdict: { difficulty: string; reward: number; viable: number } } | null>(null)

/** 六流派实测校验:奖励只由「实测难度」定价,堵死最低难度最高奖励 */
function verifyBySimulation(draft: ChallengeDraft) {
  const world = celestialWorldDef(draft.worldId)
  if (!world) return { ok: false, reason: '无此界', difficulty: '-', viable: 0, reward: 0 }
  const shapes = Array.from({ length: world.fights - 1 }, (_, i) => world.foes[i % world.foes.length]).concat([world.guardian])
  return verifyChallenge(draft, {
    runForProfile: (idx, d, rng) => {
      const profile = SIM_PROFILES[idx % SIM_PROFILES.length]
      // 档案按本界锚点阶缩放:裁判要评的是「当界的一般玩家」,不是永远停在三阶的幽灵
      const st = profileStatsAt(profile, world.anchorTier)
      const snap = { name: '试', attack: { m: st.attack, e: 0 }, defense: { m: st.defense, e: 0 }, maxHp: { m: st.maxHp, e: 0 }, speed: 10, mods: profile.mods, skills: [] }
      const { ref, judgement } = celestialFoeCaliber(99, profile.mods, world.anchorTier)
      const foes = shapes.map((sh) => worldFoeSnap(sh, ref, 1, judgement))
      const r = runGauntlet(snap as never, foes, mergeForDraft(d), world.healBetweenPct, rng as never)
      return r.cleared
    }
  })
}

function mergeForDraft(draft: ChallengeDraft) {
  const world = celestialWorldDef(draft.worldId)
  const pact = draft.pactId ? pactDef(draft.pactId) : undefined
  let rules = mergeRules(eg.daoPath ? daoPathDef(eg.daoPath)?.rules : undefined, world?.rules)
  for (const id of draft.mutatorIds) rules = mergeRules(rules, mutatorDef(id)?.rules)
  return mergeRules(rules, pact?.rules)
}

function rollDaily() {
  const picked = todayChallenge(CELESTIAL_WORLDS.map(w => w.id), MUTATORS.map(m => m.id), PACTS.map(p => p.id), verifyBySimulation)
  if (!picked) { ui.toast('今日天道未能成局', 'bad'); return }
  daily.value = { draft: picked.draft, verdict: picked.verdict }
}

function takeDaily() {
  if (!daily.value) return
  const d = daily.value.draft
  // 本局的变数要真的带上:难度按「含变数的模拟」定价,实战就必须同规则
  const out = runExpedition(d.worldId, d.pactId, createRandom(), d.mutatorIds)
  if (!out) return
  if (out.report.cleared) {
    eg.addDaoSource(daily.value.verdict.reward)
    const lines = [`今日天道已破 · 道源 +${daily.value.verdict.reward}`]
    grantExpeditionGongfa(lines)
    // 秘境内得(§2.3):天界远征通关,界隙间的灵兽或肯相随
    const pet = gainPetFrom('secret', player.major, createRandom(), { trialKind: 'expedition', chance: PET_EXPEDITION_CHANCE })
    if (pet) lines.push(`界隙之兽相随:「${pet.name}」`)
    lastReport.value = lines
    ui.toast(`今日天道已破,道源 +${daily.value.verdict.reward}`, 'good')
  } else ui.toast('今日天道未破,明日再来', 'bad')
}

const unlocked = computed(() => endgameUnlocked())
const worlds = computed(() => CELESTIAL_WORLDS)

function pickDao(id: string) {
  const r = chooseDaoPath(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function doExpedition() {
  const out = runExpedition(worldSel.value, pactSel.value, createRandom())
  if (!out) { ui.toast('此界未开', 'bad'); return }
  const { report } = out
  const reward = report.cleared ? expeditionReward(worldSel.value, pactSel.value, 0, report.totalRounds, report.rows.length) : 0
  if (report.cleared) {
    eg.addDaoSource(reward)
    eg.recordWorldClear(worldSel.value)
    eg.addMark({
      ...eg.currentMarkBase(), targetId: worldSel.value, targetName: daoPathDef(worldSel.value)?.name ?? worldSel.value,
      cleared: true, rounds: report.totalRounds
    })
  }
  const lines = [
    `${out.world} · ${report.cleared ? '通关' : report.pactBroken ? '誓破' : '折戟'}`,
    ...report.rows.map((r) => `${r.win ? '✓' : '✗'} ${r.foeName} · ${r.rounds} 回合 · 余血 ${Math.round(r.hpLeftPct * 100)}%`),
    report.cleared ? `道源 +${reward}` : '未得道源'
  ]
  if (report.cleared) grantExpeditionGongfa(lines)
  // 秘境内得(§2.3):天界远征通关,界隙间的灵兽或肯相随(屡战屡掷,不至永久拿不到)
  if (report.cleared) {
    const pet = gainPetFrom('secret', player.major, createRandom(), { trialKind: 'expedition', chance: PET_EXPEDITION_CHANCE })
    if (pet) lines.push(`界隙之兽相随:「${pet.name}」`)
  }
  lastReport.value = lines
  ui.toast(report.cleared ? `远征功成,道源 +${reward}` : '此行未竟', report.cleared ? 'good' : 'bad')
}

/** 远征通关:道统自天界流出 —— 一趟一掷,可重复(故不至永久拿不到) */
function grantExpeditionGongfa(lines: string[]) {
  const rng = createRandom()
  if (!rng.chance(EXPEDITION_GONGFA_CHANCE)) return
  const name = grantTrialGongfa('expedition', player.major, rng)
  if (!name) return
  lines.push(`天界道统:「${name}」`)
  ui.toast(`天界道统流出:习得「${name}」`, 'good')
}

function doTrial(id: string) {
  const def = TRIALS.find((t) => t.id === id)!
  if (!eg.spendDaoSource(def.entryCost)) { ui.toast('道源不足', 'bad'); return }
  const r = runTrial(id, createRandom())
  if (!r) return
  const lines = [`${def.name}:${r.cleared ? '通关' : '失败'} · ${r.fightsWon}/${r.rows.length} 阵`]
  if (r.cleared) {
    eg.addDaoSource(def.rewardDaoSource)
    eg.recordTrial(id, r.totalRounds)
    // 试炼七阵全破 —— 镇荒之经自现(与远征同一条「天界道统」出口)
    grantExpeditionGongfa(lines)
    ui.toast(`${def.name} 功成,道源 +${def.rewardDaoSource}`, 'good')
  } else ui.toast(`${def.name} 未竟`, 'bad')
  lastReport.value = lines
}

function doMutation() {
  if (mutSel.value.length === 0) { ui.toast('先择至少一条变数', 'bad'); return }
  const r = runMutation(mutSel.value, createRandom())
  if (r.cleared) { eg.addDaoSource(55); ui.toast('变数连战功成,道源 +55', 'good') }
  else ui.toast('变数连战未竟', 'bad')
  lastReport.value = [
    ...(r.themeNote ? [`判词·${r.themeNote}`] : []),
    `变数连战:${r.cleared ? '通关' : '失败'} · ${r.fightsWon}/${r.rows.length} 阵`
  ]
}

function toggleMut(id: string) {
  mutSel.value = mutSel.value.includes(id) ? mutSel.value.filter((x) => x !== id) : [...mutSel.value, id].slice(0, 3)
}

// ---------- 终章 · 终局决战 ----------
//
// 阶段机:idle →(战前剧情)pre →(回放)battle →(战后剧情)post → done。
// 剧情走全局 ui.storyQueue + StoryModal(与主线同一出口),战斗走 core/finale.runFinale,
// 回放交给 CombatPanel —— 本页只做「什么时候推进到哪一阶段」。

const finaleStage = ref<'idle' | 'pre' | 'battle' | 'post' | 'done'>('idle')
const finaleResult = ref<CombatResult | null>(null)
const finaleReport = ref<GauntletReport | null>(null)
const finaleWin = ref(false)

const finaleReady = computed(() => finaleUnlocked())
const finaleMissingList = computed(() => finaleMissing())
const finaleCleared = computed(() => eg.finaleCleared)
const finaleEndBeat = computed(() => storyDef(finaleEndId()))

// 余波章(终章之后的内容延伸):终章既平才起 —— 走 core/postfinale 唯一出口。
// 可玩列表随「已看 / 未看」实时收缩;全部看完则入口整段淡出(半成品不暴露)。
const postFinaleNow = computed(() => postFinaleAvailable())
const postFinaleAll = computed(() => postFinaleHooks())

function playPost(id: string) {
  if (!playPostFinale(id)) ui.toast('此段余波未可开启', 'bad')
}

/** 余波已接成第六章 —— 终局页只留一个「往诸域」的门 */
function goPostgameChapter() {
  router.push({ name: 'adventure', query: { tab: 'region' } })
}

/** 踏入终章:先播战前剧情(未看过),队列空则直接开打 */
function enterFinale() {
  if (!finaleReady.value) { ui.toast('终章未至', 'bad'); return }
  playSfx('tribulation')
  const pre = finalePreIds(adv.seenStories)
  if (pre.length) { ui.pushStory(pre); finaleStage.value = 'pre' }
  else startFinaleBattle()
}

/** 解算这一场(单 foe),交给 CombatPanel 回放 */
function startFinaleBattle() {
  const out = runFinale(createRandom())
  if (!out) { ui.toast('终章未能成局', 'bad'); finaleStage.value = 'idle'; return }
  finaleResult.value = out.result
  finaleReport.value = out.report
  finaleWin.value = out.result.win
  finaleStage.value = 'battle'
}

/** 回放播完:胜则落账+突破音,败则闷响;随后接战后剧情 */
function onFinaleEnded() {
  if (finaleWin.value && finaleReport.value) {
    completeFinale(finaleReport.value)
    playSfx('breakthroughOk')
    ui.toast(`终章既平,道源 +${FINALE_REWARD_DAO_SOURCE}`, 'good')
  } else {
    playSfx('breakthroughFail')
  }
  const post = finalePostIds(finaleWin.value, adv.seenStories)
  if (post.length) { ui.pushStory(post); finaleStage.value = 'post' }
  else finaleStage.value = 'done'
}

/** 再战:回到入口(结局卡仍在,已被终章不重打则由界面决定) */
function resetFinale() {
  finaleResult.value = null
  finaleReport.value = null
  finaleWin.value = false
  finaleStage.value = 'idle'
}

// 剧情队列清空 = 一段剧情播完 —— 据当前阶段推进下一步。
// 只在「由有到无」这一跳触发:入队(0→1)时不动,免得一 push 就抢先开打。
watch(() => ui.storyQueue.length, (len, prev) => {
  if (len !== 0 || prev === 0) return
  if (finaleStage.value === 'pre') startFinaleBattle()
  else if (finaleStage.value === 'post') finaleStage.value = 'done'
})

function melt(which: 'ore' | 'page' | 'herb' | 'dust') {
  const r = meltIntoDaoSource(which)
  ui.toast(r.ok ? `熔出道源 +${r.gained}` : r.reason, r.ok ? 'good' : 'bad')
}

function condense() {
  const n = eg.condenseFruit()
  ui.toast(n > 0 ? `道源凝出 ${n} 颗道果` : '道源不足 100,尚未成丹', n > 0 ? 'good' : 'info')
}
</script>

<template>
  <div class="space-y-4">
    <section class="card text-center">
      <div class="text-xs text-ink/50">道源</div>
      <div class="tnum text-2xl text-sunset-soft" :class="sDao.changed.value && 'value-flash'">{{ fmt(eg.daoSource) }}</div>
      <div class="mt-1 flex justify-center gap-2 text-xs">
        <button class="btn btn-xs" @click="condense">凝聚道果(100)</button>
      </div>
      <p v-if="!unlocked" class="mt-2 text-xs text-sunset-soft">未至真仙,不可踏天。当前 {{ player.realmName }}</p>
    </section>

    <div class="flex gap-1">
      <button class="btn flex-1 btn-xs" :class="tab === 'dao' && 'btn-primary'" @click="tab = 'dao'">道途</button>
      <button class="btn flex-1 btn-xs" :class="tab === 'world' && 'btn-primary'" @click="tab = 'world'">天界</button>
      <button class="btn flex-1 btn-xs" :class="tab === 'trial' && 'btn-primary'" @click="tab = 'trial'">试炼</button>
      <button class="btn flex-1 btn-xs" :class="tab === 'rules' && 'btn-primary'" @click="tab = 'rules'">纪元</button>
      <button class="btn flex-1 btn-xs" :class="tab === 'finale' && 'btn-primary'" @click="tab = 'finale'">终章</button>
    </div>

    <!-- 道途 -->
    <template v-if="tab === 'dao'">
      <div v-if="eg.daoPath" class="card border-sunset/50">
        <div class="text-sm text-sunset-soft">已择:{{ daoPathDef(eg.daoPath)?.name }}</div>
        <div v-for="(t, i) in daoPathDef(eg.daoPath)?.ruleText" :key="i" class="text-xs text-ink/60">· {{ t }}</div>
        <div v-for="(t, i) in daoPathDef(eg.daoPath)?.deepText" :key="'d' + i" class="text-[11px] text-ink/40">{{ t }}</div>
        <p class="text-[10px] text-ink/40">道途一生一诺,转世方重置。</p>
      </div>
      <template v-else>
        <div v-for="d in DAO_PATHS" :key="d.id" class="card">
          <div class="flex items-center justify-between">
            <span class="text-sm">{{ d.seal }} {{ d.name }}</span>
            <button class="btn btn-xs" :disabled="!unlocked" @click="pickDao(d.id)">择此道</button>
          </div>
          <div class="text-xs text-ink/50">{{ d.desc }}</div>
          <div v-for="(t, i) in d.ruleText" :key="i" class="text-[11px] text-ink/60">· {{ t }}</div>
        </div>
      </template>
    </template>

    <!-- 天界远征 -->
    <template v-else-if="tab === 'world'">
      <section class="card">
        <div class="text-xs text-sunset-soft">立契(越苛,道源越多)</div>
        <div class="flex flex-wrap gap-1">
          <button class="btn btn-xs" :class="pactSel === null && 'btn-primary'" @click="pactSel = null">不立契</button>
          <button
            v-for="p in PACTS" :key="p.id" class="btn btn-xs"
            :class="pactSel === p.id && 'btn-primary'" @click="pactSel = p.id"
          >{{ p.seal }}{{ p.name }} ×{{ p.sourceMult }}</button>
        </div>
        <p v-if="pactSel" class="text-[10px] text-ink/50">{{ pactDef(pactSel)?.ruleText }}</p>
      </section>

      <div v-for="w in worlds" :key="w.id" class="card" :class="worldSel === w.id && 'border-sunset/60'">
        <div class="flex items-center justify-between">
          <span class="text-sm">{{ w.seal }} {{ w.name }}</span>
          <span class="flex gap-1">
            <button class="btn btn-xs" @click="worldSel = w.id">择界</button>
            <button class="btn btn-primary btn-xs" :disabled="!unlocked" @click="doExpedition">远征</button>
          </span>
        </div>
        <div class="text-xs text-ink/50">{{ w.desc }}</div>
        <div class="text-[10px] text-ink/40">{{ w.fights }} 战 · 锚点 {{ w.anchorTier }} · 入界 {{ w.entryCost }} 道源 · 通关 {{ w.rewardDaoSource }} 道源</div>
        <div v-for="(t, i) in w.ruleText" :key="i" class="text-[11px] text-sunset-soft/60">· {{ t }}</div>
      </div>

      <section class="card">
        <div class="text-xs text-sunset-soft">今日天道</div>
        <div v-if="daily" class="space-y-1 text-xs">
          <div class="text-ink/70">{{ CELESTIAL_WORLDS.find(w => w.id === daily!.draft.worldId)?.name }} ·
            {{ daily!.draft.mutatorIds.map(id => MUTATORS.find(m => m.id === id)?.name).join(' + ') }}
            <span v-if="daily!.draft.pactId"> · {{ PACTS.find(p => p.id === daily!.draft.pactId)?.name }}</span>
          </div>
          <div class="text-ink/50">实测难度:{{ daily!.verdict.difficulty }} · {{ daily!.verdict.viable }}/6 流派可解 · 赏 {{ daily!.verdict.reward }} 道源</div>
          <button class="btn btn-primary w-full !text-xs" :disabled="!unlocked" @click="takeDaily">应劫({{ CHALLENGE_ENTRY_COST }} 道源)</button>
          <p class="text-[10px] text-ink/40">同日刷新不换题 —— 按日期种子生成。</p>
        </div>
        <button v-else class="btn w-full !text-xs" @click="rollDaily">推演今日天道</button>
      </section>

      <section class="card">
        <div class="text-xs text-sunset-soft">变数连战(六阵混编)</div>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="m in MUTATORS" :key="m.id" class="btn btn-xs"
            :class="mutSel.includes(m.id) && 'btn-primary'" @click="toggleMut(m.id)"
          >{{ m.name }}</button>
        </div>
        <button class="btn w-full !text-xs" @click="doMutation">挑战(至多三变数)</button>
      </section>

      <section class="card">
        <div class="text-xs text-sunset-soft">天道熔炉(闲置资源熔作道源)</div>
        <div class="flex flex-wrap gap-1">
          <button v-for="f in FURNACE_RATES" :key="f.resource" class="btn btn-xs" @click="melt(f.resource)">
            {{ f.name }}({{ f.per }}→1)
          </button>
        </div>
      </section>
    </template>

    <!-- 试炼 -->
    <template v-else-if="tab === 'trial'">
      <div v-for="t in TRIALS" :key="t.id" class="card">
        <div class="flex items-center justify-between">
          <span class="text-sm">{{ t.seal }} {{ t.name }}</span>
          <button class="btn btn-xs" :disabled="!unlocked" @click="doTrial(t.id)">入试炼({{ t.entryCost }})</button>
        </div>
        <div class="text-xs text-ink/50">{{ t.desc }}</div>
        <div class="text-[10px] text-ink/40">{{ t.fights }} 阵 · 逐阵 ×{{ t.escalation }} · 通关 {{ t.rewardDaoSource }} 道源</div>
        <div v-for="(x, i) in t.ruleText" :key="i" class="text-[11px] text-sunset-soft/60">· {{ x }}</div>
      </div>
    </template>

    <!-- 规则纪元 + 道痕 -->
    <template v-else-if="tab === 'rules'">
      <section class="card text-xs">
        <div class="text-sunset-soft">当纪 {{ RULESET_VERSION }}</div>
        <div v-for="c in RULESET_CHANGELOG" :key="c.version" class="text-ink/50">· {{ c.version }} —— {{ c.note }}</div>
        <p class="pt-1 text-[10px] text-ink/40">道痕上带着「当年是哪一纪」,忆战时才不会拿今天的规则去解释旧战录。</p>
      </section>
      <section class="card text-xs">
        <div class="text-sunset-soft">道痕(最近 {{ eg.marks.length }} 条 / 至多 {{ eg.MAX_MARKS }})</div>
        <div v-for="(m, i) in eg.marks.slice(0, 12)" :key="i" class="flex justify-between text-ink/60">
          <span>{{ m.cleared ? '✓' : '✗' }} {{ m.targetName }} · {{ m.buildName }}</span>
          <span class="text-ink/40">{{ m.rounds }} 回合<span v-if="isStaleRuleset(m.ruleset)"> · 旧纪 {{ m.ruleset }}</span></span>
        </div>
        <p v-if="!eg.marks.length" class="text-ink/40">尚无道痕。</p>
        <p v-for="(c, i) in rulesetChangesSince(eg.marks[0]?.ruleset)" :key="'rc' + i" class="text-[10px] text-sunset-soft/60">
          自旧纪以来:{{ c.version }} —— {{ c.note }}
        </p>
      </section>
    </template>

    <!-- 终章 · 终局决战 -->
    <template v-else>
      <!-- 未解锁:逐条列出还差什么 -->
      <section v-if="!finaleReady" class="card">
        <div class="text-sm text-sunset-soft">{{ FINALE_TITLE }}</div>
        <div class="text-xs text-ink/50">{{ FINALE_DESC }}</div>
        <div class="mt-1 text-[11px] text-sunset-soft/70">尚未可入 —— 还差:</div>
        <div v-for="(m, i) in finaleMissingList" :key="i" class="text-[11px] text-ink/60">· {{ m }}</div>
      </section>

      <template v-else>
        <!-- 入口卡 + 舞台:未开打时常驻 -->
        <section v-if="finaleStage === 'idle' || finaleStage === 'pre'" class="finale-rise card finale-stage">
          <div class="text-sm text-sunset-soft">{{ FINALE_TITLE }}</div>
          <div class="text-xs text-ink/50">{{ FINALE_DESC }}</div>
          <div class="mt-1 text-[10px] text-ink/40">
            {{ FINALE_FOE.name }} · 锚点 {{ FINALE_ANCHOR_TIER }} · 通关 {{ FINALE_REWARD_DAO_SOURCE }} 道源
          </div>
          <div v-for="(r, i) in FINALE_RULE_TEXT" :key="i" class="text-[11px] text-sunset-soft/60">· {{ r }}</div>
          <Transition name="dialog">
            <p v-if="finaleStage === 'pre'" class="mt-1 text-[11px] text-sunset-soft">四道封印一同发了热 —— 归墟浮出水面。</p>
          </Transition>
          <button class="btn btn-primary mt-2 w-full !text-xs" @click="enterFinale">
            {{ finaleCleared ? '再入终章' : '踏入终章' }}
          </button>
        </section>

        <!-- 回放:真实战斗,播完即结算(胜负都走 onFinaleEnded) -->
        <CombatPanel
          v-else-if="finaleStage === 'battle' && finaleResult"
          :result="finaleResult"
          :title="`首领 · ${FINALE_FOE.name} · 终章决战`"
          region-id="r_guixu"
          auto-return-on-end
          @ended="onFinaleEnded"
        />

        <!-- 战后剧情播完的收束态 -->
        <section v-else class="finale-rise card">
          <div class="text-sm" :class="finaleWin ? 'text-sunset-soft' : 'text-sunset-soft'">
            {{ finaleWin ? '终章既平' : '终章未竟' }}
          </div>
          <div v-if="finaleWin && finaleEndBeat" class="space-y-1">
            <div v-for="(line, i) in finaleEndBeat.lines" :key="i" class="text-xs leading-relaxed text-ink/70">{{ line }}</div>
          </div>
          <div v-else class="text-xs text-ink/50">归墟退回了水里。你还在岸上 —— 它等得起,你也一样。</div>
          <button class="btn btn-xs mt-2" @click="resetFinale">{{ finaleCleared ? '再战' : '再战一场' }}</button>
        </section>

        <!-- 余波章 · 第六章:终章之后的内容延伸,现已接进诸域主线 -->
        <section v-if="finaleCleared" class="card border-sunset/40" data-postgame-entry>
          <div class="text-sm text-sunset-soft">余波章 · 第六章</div>
          <p class="text-[11px] text-ink/50">终章既平,帖背的字开始自己往外走。路从岸这边接了出去。</p>
          <button class="btn btn-xs mt-2" @click="goPostgameChapter">前往诸域 · 第六章</button>
          <template v-if="postFinaleNow.length">
            <div v-for="h in postFinaleNow" :key="h.id" class="mt-1 flex items-center justify-between">
              <span class="text-xs text-ink/70">{{ h.title }}</span>
              <button class="btn btn-xs" @click="playPost(h.id)">先看这段</button>
            </div>
            <p class="mt-1 text-[10px] text-ink/40">
              尚余 {{ postFinaleNow.length }} / {{ postFinaleAll.length }} 段可直接回看。
            </p>
          </template>
        </section>
      </template>
    </template>

    <section v-if="lastReport.length" class="card text-xs">
      <div class="text-sunset-soft">最近战报</div>
      <div v-for="(l, i) in lastReport" :key="i" class="text-ink/60">{{ l }}</div>
    </section>

    <p class="text-center text-[10px] text-ink/40">灵石 {{ fmtG(res.spiritStone) }}</p>
  </div>
</template>

<style scoped>
/* 终章舞台:一场独战的仪式感 —— 纯 CSS 深水色调,不引任何图片(单文件 H5 体积要紧)。 */
.finale-stage {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(ellipse 120% 80% at 50% -10%, rgb(94 122 176 / 0.22), transparent 62%),
    linear-gradient(180deg, #101a2e 0%, #0c1322 70%, #0a101c 100%);
  border-color: rgb(120 150 190 / 0.4);
}

/* 入场:终章卡片缓缓浮起 —— 与剧情弹窗同一套「dialog」过渡语汇。 */
.finale-rise {
  animation: finaleRise 0.42s ease-out both;
}
@keyframes finaleRise {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .finale-rise { animation: none; }
}
:global(.fx-reduced) .finale-rise { animation: none; }
</style>
