<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAdventure } from '@/stores/adventure'
import { useBosses } from '@/stores/bosses'
import { useCloud } from '@/stores/cloud'
import {
  bossTypeById, WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_OFFLINE_HINT, WORLD_BOSS_RANK_REWARD_N
} from '@/data/bossTypes'
import type { WorldBossView } from '@/core/worldBoss'
import { fmt } from '@/utils/format'
import { bossFoeById } from '@/data/bossFoes'
import { bossGate, fightBoss } from '@/core/bossBattle'
import { ARENA_DAILY_CHALLENGES, ARENA_MAX_RANK, ARENA_STARS_PER_RANK, arenaRankByIndex } from '@/data/tianjiArena'
import { arenaAnchorTier } from '@/core/tianjiArena'
import { usePlayer } from '@/stores/player'
import { regionDef } from '@/data/regions'
import { enemyDef } from '@/data/enemies'
import { bossThreatLine } from '@/data/tactics'
import { useUi } from '@/stores/ui'
import { useCombat } from '@/stores/combat'
import GlyphIcon from '@/components/GlyphIcon.vue'
import { artOf } from '@/data/art'

/**
 * 单类 BOSS 的二级页(?boss=<id>)。
 *
 * 六类各自的处置:
 *   · world / wild / tianji / forbidden —— 本页可直接开战(走 core/bossBattle,复用战斗管线);
 *   · personal —— 个人 BOSS 是历练里挂起的首领,给「前往应战」直路;
 *   · sect_forbidden —— 门派禁地 BOSS 的战场在门派页,给「前往门派」直路。
 * 天机值换技能书的「天机阁」原挂在本页(天机书阁),已按其归属搬进坊市(见 components/TianjiPanel);
 * 本页只留「天机榜」这场战斗,另给一条前往坊市的路标。
 */
const props = defineProps<{ bossId: string }>()
const router = useRouter()
const route = useRoute()
const ui = useUi()
const adv = useAdventure()
const bosses = useBosses()
const cloud = useCloud()
const combat = useCombat()
const player = usePlayer()

const def = computed(() => bossTypeById(props.bossId))
const foe = computed(() => bossFoeById(props.bossId))
/** 可开打的四类:本页直接开战 */
const fightable = computed(() => !!foe.value && !isWorld.value)
const gate = computed(() => bossGate(props.bossId))
/** 世界 BOSS 是全服合力讨伐:走独立的一段(共享血条 / 伤害榜 / 每期次数) */
const isWorld = computed(() => props.bossId === 'world')

// ---------- 世界 BOSS(全服合力讨伐 · 仅在线可用) ----------
//
// 血条 / 伤害榜 / 每日次数都是**全服账**,记在服务端;本页只读快照 + 递一次挑战意图。
// 战斗与发奖全由服务端裁定(走 stores/cloud.challengeWorldBoss),战报搬去独立战斗页播;
// 排名奖 / 参与奖在击杀或当日结束后经邮箱发放(本页只作说明)。

const worldView = ref<WorldBossView | null>(null)
const worldBusy = ref(false)
let worldTimer: ReturnType<typeof setInterval> | undefined
/** 在途锁:轮询与「切回来补采」可能撞在同一拍,只让一发过去 */
let worldFetching = false

async function refreshWorld() {
  if (!isWorld.value || worldFetching) return
  worldFetching = true
  try {
    worldView.value = await cloud.getWorldBoss()
  } finally {
    worldFetching = false
  }
}

/** 标签页切回来时补采一次:否则回到页面先看到的是 15s 前的旧血条 */
function onWorldVisible() {
  if (!document.hidden && isWorld.value) void refreshWorld()
}

function startWorldTimer() {
  if (worldTimer) clearInterval(worldTimer)
  void refreshWorld()
  // 后台不发请求 —— 隐藏页里的 15s 心跳只是在烧流量
  worldTimer = setInterval(() => { if (!document.hidden) void refreshWorld() }, 15000)
}

/** 血条宽度(%):服务端给的千分比除以 10 */
const worldHpPct = computed(() => (worldView.value ? worldView.value.hpPermille / 10 : 0))
/** 此刻能不能递挑战:在线 + 本期未被击败 + 还有剩余次数 */
const canWorldFight = computed(() =>
  cloud.requireOnline &&
  !!worldView.value &&
  !worldView.value.defeated &&
  worldView.value.me.attemptsLeft > 0 &&
  !worldBusy.value
)
const worldGateReason = computed(() => {
  if (!cloud.requireOnline || !worldView.value) return WORLD_BOSS_OFFLINE_HINT
  if (worldView.value.defeated) return '今日魔神已被全服击败,待明日再来'
  if (worldView.value.me.attemptsLeft <= 0) {
    return `今日 ${WORLD_BOSS_DAILY_ATTEMPTS} 次挑战已尽,待 0 点重置`
  }
  return ''
})

async function doWorldFight() {
  if (!cloud.requireOnline) { ui.toast(WORLD_BOSS_OFFLINE_HINT, 'bad'); return }
  if (!canWorldFight.value) { ui.toast(worldGateReason.value || '此刻不可战', 'bad'); return }
  worldBusy.value = true
  try {
    const r = await cloud.challengeWorldBoss()
    if (!r.ok) { ui.toast(r.reason ?? '讨伐未果', 'bad'); return }
    if (r.view) worldView.value = r.view
    else await refreshWorld()
    if (r.result) {
      combat.setReplay({
        at: Date.now(),
        result: r.result,
        title: `${r.foeName ?? foe.value?.name ?? '降临魔神'} · 伤害 ${fmt(r.damage ?? 0)}`,
        returnPath: route.fullPath
      })
      router.push({ name: 'combat' })
    }
  } finally {
    worldBusy.value = false
  }
}

// ---------- 天机阁已迁:本页只留「天机榜」这场战斗 ----------
// 「换技能书 → 参悟 → 上技能位」整条链路原挂在本页,现搬进坊市(见 components/TianjiPanel)。
// 本页下方只给一条前往坊市的路标,战斗仍在此开。

onMounted(() => {
  if (isWorld.value) {
    // 血条 / 伤害榜是全服态:15s 采一次,免得一直盯着旧数;隐藏页跳过
    startWorldTimer()
    document.addEventListener('visibilitychange', onWorldVisible)
  }
})
onUnmounted(() => {
  if (worldTimer) clearInterval(worldTimer)
  document.removeEventListener('visibilitychange', onWorldVisible)
})
watch(isWorld, (on) => {
  if (on) startWorldTimer()
  else if (worldTimer) { clearInterval(worldTimer); worldTimer = undefined }
})

const isTianji = computed(() => props.bossId === 'tianji')

/** 天机阁(换技能书)已搬进坊市 —— 本页只留路标,不重复挂一份换书处 */
function goMarketTianji() {
  router.push({ name: 'market', query: { tab: 'tianji' } })
}

// ---------- 天机之争:擂台段位赛(参考 TianJiZhiZhengData / tianJiCombatInfo) ----------
//
// 与上方「天机榜」那场不限次关卡是两回事:这里比的是**段位**。
// 敌影走既有唯一造敌出口(core/tianjiArena → gauntlet),故所见即所打;
// 段位只认净胜星(胜 +1 / 负 -1 星,满星升段),奖赏落名声(天机值)+ 灵石两把尺。

const arenaGate = computed(() => bosses.arenaGate())
const arenaLeft = computed(() => bosses.arenaLeft())
const arenaRank = computed(() => bosses.arenaRankDef())
const arenaNextRank = computed(() => (bosses.arenaRank < ARENA_MAX_RANK ? arenaRankByIndex(bosses.arenaRank + 1) : null))
/** 下一段敌影的锚点阶(界面预告难度用) */
const arenaNextTier = computed(() => arenaAnchorTier(player.major, bosses.arenaRank))

function doArenaFight() {
  const r = bosses.fightArena()
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  if (!r.result) return
  const tail = [
    r.win ? `名声 +${r.fame}` : '',
    r.win && r.stoneText ? `灵石 +${r.stoneText}` : '',
    r.promoted ? '升段' : r.atCeiling ? '已至天机之主' : ''
  ].filter(Boolean).join(' · ')
  combat.setReplay({
    at: Date.now(),
    result: r.result,
    title: `${r.foeName ?? '天机镜影'} · ${r.win ? '胜' : '负'}${tail ? ' · ' + tail : ''}`,
    returnPath: route.fullPath
  })
  router.push({ name: 'combat' })
}

/** 个人 BOSS:当前在途的诸域(走格子)区域;关主就在格子末尾 */
const pending = computed(() => {
  const g = adv.grid
  if (!g) return null
  const region = regionDef(g.regionId)
  return region ? { region, def: enemyDef(region.boss) } : null
})

/** 禁法当前强度倍率(界面展示用) */
const forbiddenPower = computed(() => bosses.forbiddenPower())

function back() {
  const q = { ...route.query }
  delete q.boss
  router.push({ query: q })
}

/**
 * 开战:解算在 core/bossBattle 一次完成,本页只把成品战报搬到**独立战斗页**去播
 * (「战斗一律进独立页」)。回放页退出 / 战败都回到本页当时的 fullPath(仍带 ?boss=)。
 */
function doFight() {
  const r = fightBoss(props.bossId)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  const fb = r.feedback
  if (!fb) return
  combat.setReplay({
    at: fb.at,
    result: fb.result,
    title: `${fb.foeName} · ${fb.lootText}`,
    returnPath: route.fullPath
  })
  router.push({ name: 'combat' })
}

function goAdventureBattle() {
  // 诸域走格子探索页:在途进度即在此,继续走到末尾即应战关主
  router.push({ name: 'adventure-grid' })
}
function goAdventure() {
  router.push({ name: 'adventure' })
}
function goSect() {
  router.push({ name: 'sect' })
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <button class="btn btn-xs" data-back="1" @click="back">← 返回一览</button>
      <span class="text-[10px] text-ink/40">入口:{{ def?.entry }}</span>
    </div>

    <section class="card">
      <div class="flex items-center gap-2">
        <span v-if="foe" class="art-avatar art-avatar-sm shrink-0" :title="foe.name">
          <img v-if="artOf('bossfoe', foe.id)" class="art-avatar-img" decoding="async"
               :src="artOf('bossfoe', foe.id)!" :alt="foe.name" />
          <template v-else>{{ foe.icon }}</template>
        </span>
        <span class="text-sm text-bronze-bright">{{ def?.name ?? '未知 BOSS' }}</span>
      </div>
      <div v-if="foe" class="text-[11px] text-ink/55">{{ foe.threat }}</div>
      <div class="text-[10px] text-ink/40">限次:{{ def?.limit }}</div>
      <div class="flex flex-wrap gap-x-2 text-[10px] text-bronze/75">
        <span v-for="(d, i) in def?.drops ?? []" :key="i">· {{ d }}</span>
      </div>
      <div v-if="props.bossId === 'forbidden'" class="text-[10px] text-amber-200/80">
        当前强度 ×{{ forbiddenPower.toFixed(1) }}(每破一次 ×1.1)
      </div>
    </section>

    <!-- ── 世界 BOSS:全服合力讨伐(共享血条 / 伤害榜 / 每日次数) ── -->
    <template v-if="isWorld">
      <section v-if="!cloud.requireOnline" class="card" data-world-offline="1">
        <div class="rounded border border-void-700 px-2 py-1 text-[11px] text-ink/55">{{ WORLD_BOSS_OFFLINE_HINT }}</div>
        <p class="text-[10px] leading-relaxed text-ink/40">
          世界 BOSS 是全服合力讨伐:共享血条、伤害榜与每日次数都记在服务器上,离线时无从推算。
          开启云同步并登录后即可参战。
        </p>
        <button class="btn w-full !text-sm" disabled data-world-engage="1">开战(需联网)</button>
      </section>

      <template v-else>
        <section class="card" data-world-panel="1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs text-bronze-bright">全服共享血条 · 固定 1000 亿</span>
            <span class="shrink-0 text-[10px] text-ink/40" data-world-online="1">
              在线 {{ worldView?.onlineCount ?? 0 }} 人 · 参战 {{ worldView?.participants ?? 0 }} 人
            </span>
          </div>
          <div class="mt-1 h-2.5 w-full overflow-hidden rounded bg-void-800">
            <div class="h-full bg-red-500/80 transition-all" data-world-hp="1" :style="{ width: worldHpPct + '%' }"></div>
          </div>
          <div class="mt-1 flex items-center justify-between text-[10px] text-ink/45">
            <span data-world-hp-text="1">{{ worldView ? `${fmt(worldView.hp)} / ${fmt(worldView.maxHp)} 伤害` : '——' }}</span>
            <span v-if="worldView?.defeated" class="text-bronze-bright">
              已被 {{ worldView.killerName || '某位道友' }} 击破
            </span>
          </div>
          <div class="mt-1 text-[10px] text-ink/40" data-world-attempts="1">
            每人每日 {{ WORLD_BOSS_DAILY_ATTEMPTS }} 次(0 点重置) · 今日剩余 {{ worldView?.me.attemptsLeft ?? 0 }} 次
          </div>
          <div class="text-[10px] text-ink/40" data-world-mine="1">
            今日我的伤害 {{ fmt(worldView?.me.damage ?? 0) }} ·
            {{ worldView?.me.rank ? `当前伤害排名 第 ${worldView.me.rank} 名` : '暂未上榜' }}
          </div>
          <button
            class="btn btn-primary w-full !text-sm" :disabled="!canWorldFight"
            data-world-fight="1" @click="doWorldFight"
          >
            {{ worldBusy ? '讨伐中…' : (worldView?.defeated ? '今日已讨平' : '挑战世界 BOSS') }}
          </button>
          <div v-if="worldGateReason" class="text-[10px] text-ink/45" data-world-gate="1">{{ worldGateReason }}</div>
          <div class="text-[10px] text-bronze/75" data-world-rewards="1">
            伤害榜前 {{ WORLD_BOSS_RANK_REWARD_N }} 名得专属战利品(道器/神品装备 + 混元天晶);
            参战者可获参与奖(中/下人物卡 + 道侣灵魂)。
          </div>
          <div class="text-[10px] text-bronze/75" data-world-rewards-mail="1">
            奖励于魔神被击破或当日活动结束后,自动经邮件发放。
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] text-ink/35">全服共享固定血条,合力打完即全服同庆。</span>
            <button class="btn btn-xs shrink-0" data-world-refresh="1" @click="refreshWorld">刷新战况</button>
          </div>
        </section>

        <section class="card" data-world-rank="1">
          <h3 class="ink-title card-title">伤害榜</h3>
          <p v-if="!worldView || worldView.top.length === 0" class="text-[10px] text-ink/40">今日尚无人出手。</p>
          <div
            v-for="e in worldView?.top ?? []" :key="e.userId"
            class="flex items-center justify-between gap-2 rounded border border-void-700 px-2 py-1" data-world-rank-row="1"
          >
            <span class="min-w-0 truncate text-xs">{{ e.rank }}. {{ e.name }}</span>
            <span class="shrink-0 text-[10px] text-bronze/80">{{ fmt(e.damage) }} 伤害</span>
          </div>
        </section>
      </template>
    </template>

    <!-- ── 可开打的四类:门禁 + 一键开战(战报在独立战斗页播) ── -->
    <template v-if="fightable">
      <section class="card">
        <div
          class="rounded border px-2 py-1 text-[11px]"
          :class="gate.ok ? 'border-bronze/40 text-bronze-bright' : 'border-red-500/40 text-red-300'"
          data-gate="1"
        >
          {{ gate.ok ? '此刻可战' : gate.reason }}
        </div>
        <button class="btn btn-primary w-full !text-sm" :disabled="!gate.ok" data-fight="1" @click="doFight">开战</button>
      </section>
    </template>

    <!-- ── 天机榜:换书处已迁往坊市,此处只留路标 ── -->
    <template v-if="isTianji">
      <section class="card" data-arena="1">
        <div class="flex items-center justify-between gap-2">
          <h3 class="ink-title card-title">天机之争 · 擂台</h3>
          <span class="text-[10px] text-ink/40" data-arena-left="1">今日剩余 {{ arenaLeft }} / {{ ARENA_DAILY_CHALLENGES }} 次</span>
        </div>
        <div class="mt-1 flex items-center justify-between gap-2">
          <span class="text-sm text-bronze-bright" data-arena-rank="1">{{ arenaRank.name }}</span>
          <span class="text-[10px] text-ink/45">
            {{ bosses.arenaStars }} / {{ ARENA_STARS_PER_RANK }} 星
            <template v-if="bosses.arenaStreak > 0"> · 连胜 {{ bosses.arenaStreak }}</template>
            <template v-if="bosses.arenaBest > bosses.arenaRank"> · 生涯最高 {{ arenaRankByIndex(bosses.arenaBest).name }}</template>
          </span>
        </div>
        <div class="mt-1 flex gap-1">
          <span
            v-for="i in ARENA_STARS_PER_RANK" :key="i"
            class="h-1.5 flex-1 rounded" :class="i <= bosses.arenaStars ? 'bg-bronze-bright' : 'bg-void-800'"
          ></span>
        </div>
        <p class="mt-1 text-[10px] leading-relaxed text-ink/50">{{ arenaRank.note }}</p>
        <div class="text-[10px] text-ink/40">
          镜中敌影与你同出一源(锚点 {{ arenaNextTier }} 阶),堆得越厚它越有备而来 ——
          换个方向而非继续堆,或再破一境,它自会退回去。
        </div>
        <div v-if="arenaNextRank" class="text-[10px] text-bronze/75">
          再胜 1 星可升「{{ arenaNextRank.name }}」· 升段另赏名声 + 灵石。
        </div>
        <button
          class="btn btn-primary w-full !text-sm" :disabled="!arenaGate.ok"
          data-arena-fight="1" @click="doArenaFight"
        >
          上台问影
        </button>
        <div v-if="!arenaGate.ok" class="text-[10px] text-ink/45" data-arena-gate="1">{{ arenaGate.reason }}</div>
        <div v-if="bosses.arenaLog.length" class="space-y-0.5" data-arena-log="1">
          <div v-for="(l, i) in bosses.arenaLog" :key="i" class="truncate text-[10px] text-ink/40">{{ l }}</div>
        </div>
      </section>

      <section class="card" data-tianji-moved="1">
        <div class="text-[11px] text-ink/55">天机值换技能书的「天机阁」已移至 坊市 · 天机阁。</div>
        <button class="btn w-full !text-sm" data-goto-market-tianji="1" @click="goMarketTianji">前往坊市 · 天机阁 →</button>
      </section>
    </template>

    <!-- ── 个人 BOSS:历练挂起的首领 ── -->
    <template v-else-if="props.bossId === 'personal'">
      <section v-if="pending" class="card border-violet-500/60 bg-violet-950/25">
        <div class="text-sm text-violet-200"><GlyphIcon name="boss" :size="13" class="mr-1 align-middle" />首领已至 · {{ pending.region.name }}</div>
        <div class="text-xs text-violet-200/70">{{ pending.def?.name }} —— {{ bossThreatLine(pending.def) }}</div>
        <button class="btn btn-primary w-full !text-sm" data-goto-battle="1" @click="goAdventureBattle">前往应战 →</button>
      </section>
      <section v-else class="card">
        <div class="text-xs text-ink/60">个人 BOSS 随历练积胜场出现:攒够胜场,它会挂起等你亲手应战。</div>
        <button class="btn w-full !text-sm" data-goto-adventure="1" @click="goAdventure">去地图历练 →</button>
      </section>
    </template>

    <!-- ── 门派禁地 BOSS:战场在门派页 ── -->
    <template v-else>
      <section class="card">
        <div
          class="rounded border px-2 py-1 text-[11px]"
          :class="gate.ok ? 'border-bronze/40 text-bronze-bright' : 'border-red-500/40 text-red-300'"
        >
          {{ gate.ok ? '禁地可闯(须已入主机缘门派)' : '叛门余威未消 —— 禁地闭门' }}
        </div>
        <div class="text-[11px] text-ink/50">门派禁地的闯层与首领会战在门派页内进行。</div>
        <button class="btn btn-primary w-full !text-sm" data-goto-sect="1" @click="goSect">前往门派 →</button>
      </section>
    </template>
  </div>
</template>
