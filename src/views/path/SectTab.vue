<script setup lang="ts">
/**
 * 宗门页签:拜入 / 捐纳 / 贡献兑换 / 资源点 / 名声门派 / 禁地 · 任务。
 *
 * 从 PathView 抽成独立组件(与 views/character/* 同一手法)——
 * 内联进来会把 PathView 推到 700 行,比 P6 刚拆掉的还长。
 *
 * 二级菜单(2026-10 归置):
 *   · 本门 —— 拜入四门、本门经营(贡献兑换、资源点)
 *   · 名声门派 —— 名声双阈值:固定门派、机缘八槽、机缘门派表、洗槽
 *   · 禁地 · 任务 —— 威望与门派技能、门派禁地、门派任务(**入门后才铺此页签**)
 * 未入门时威望恒 0、禁地无门可闯、任务也无从谈起 —— 摊在首页只是噪音。
 */
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TabHub from '@/components/TabHub.vue'
import CountMeter from '@/components/CountMeter.vue'
import GuideLink from '@/components/GuideLink.vue'
import type { HubTab } from '@/components/tabHub'
import { fmt, pct } from '@/utils/format'
import {
  SECTS, SECT_TASKS, SECT_DONATE_STEPS, claimCost, gateBlockedReason, gateSectDef, pointYieldPerHour
} from '@/data/sects'
import { GATE_SECTS, MECHANISM_SLOT_CAP, canEnterMechanism } from '@/data/sects'
import { schoolDef, sectCounters, type SchoolId } from '@/data/bossSchools'
import { regionDef } from '@/data/regions'
import { materialDef } from '@/data/materials'
import { daoistDef } from '@/data/companions'
import { useSect } from '@/stores/sect'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { useCombat } from '@/stores/combat'
import {
  joinSect, leaveSect, donateStone, redeemReward, claimPoint, abandonPoint,
  sectYieldPerHour, canRedeem, tierOfRegion,
  acceptSectTask, claimSectTask, clearForbiddenFloor, currentFame, enterForbiddenDungeon,
  forbiddenFloorPreview, resetForbiddenDungeon, leaveForbiddenDungeon,
  enterMechanismSect, joinFixedSect, refreshSectTasks, sectTaskProgress, washMechanismSlot
} from '@/core/sectService'

const sect = useSect()
const adv = useAdventure()
const player = usePlayer()
const ui = useUi()
const combat = useCombat()
const route = useRoute()
const router = useRouter()

// 门派任务:周二/周六刷新(接取制)。每次进入页签对齐一次周期。
refreshSectTasks()

/** 脱离是不可逆的重代价操作,先确认 */
const confirmLeave = ref(false)
/** 捐纳数额档位(每档每日各一次;高阶档是后期的灵石出口) */
const DONATE_STEPS = SECT_DONATE_STEPS

// ---------- §8.4 门派:名声双阈值 / 机缘 8 槽 / 禁地 / 任务 ----------

const fame = computed(() => currentFame())

/** 固定门派候选(性别/种族专属,不占机缘位) */
const fixedSects = computed(() => GATE_SECTS.filter((s) => s.slotType === '固定'))

/** 机缘门派全表:标明当前名声能否触发、差什么、是否已入主(不藏门槛) */
const mechanismSects = computed(() => GATE_SECTS.filter((s) => s.slotType === '机缘').map((d) => ({
  def: d,
  open: canEnterMechanism(d, fame.value, player.major),
  reason: gateBlockedReason(d, fame.value, player.major),
  joined: sect.isMechanismSect(d.id)
})))

/** 机缘 8 槽 */
const slots = computed(() => Array.from({ length: MECHANISM_SLOT_CAP }, (_, i) => {
  const id = sect.mechanismOf(i)
  return { idx: i, id, def: id ? gateSectDef(id) : undefined }
}))

/** 当前禁地所属门派 */
const dungeonDef = computed(() => (sect.forbiddenSectId ? gateSectDef(sect.forbiddenSectId) : undefined))
const dungeonCooldown = computed(() => sect.onDungeonCooldown())

/**
 * 当前这一层的守层者战力对比(与实战同一条造敌出口,所见即所打)。
 * 未在禁地/已到底层/冷却中时 state 会自报家门,按钮据此禁用并换文案。
 */
const floorPreview = computed(() => (dungeonDef.value ? forbiddenFloorPreview(dungeonDef.value.id) : null))

/** 「闯过此层」按钮的文案:门禁因何不放行,就写什么 —— 不拿一句「不可战」糊弄 */
const clearLabel = computed(() => {
  switch (floorPreview.value?.state) {
    case 'weak': return '战力不足'
    case 'bottom': return '已至底层'
    case 'closed': return '禁地闭门'
    default: return '闯过此层'
  }
})

/** 已入主、且有禁地的门派(固定 + 机缘)—— 换禁地就从此表选 */
const joinedDungeons = computed(() => GATE_SECTS.filter(
  (d) => d.dungeon.maxFloor > 0 && (sect.fixedSectId === d.id || sect.isMechanismSect(d.id))
))
/** 当前禁地之外还能换过去的门(换门不丢进度,层数各记各的) */
const otherDungeons = computed(() => joinedDungeons.value.filter((d) => d.id !== sect.forbiddenSectId))

/** 门派任务三件 */
const taskRows = computed(() => SECT_TASKS.map((t) => ({
  def: t, accepted: sect.isTaskAccepted(t.id), progress: sectTaskProgress(t.id)
})))

function doEnterMechanism(id: string) {
  const r = enterMechanismSect(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doWashSlot(idx: number) {
  const r = washMechanismSlot(idx)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doJoinFixed(id: string) {
  const r = joinFixedSect(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doEnterDungeon(id: string) {
  const r = enterForbiddenDungeon(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doResetDungeon(id: string) {
  const r = resetForbiddenDungeon(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doLeaveDungeon() {
  const r = leaveForbiddenDungeon()
  if (!r.ok) ui.toast(r.reason, 'bad')
}

/**
 * 闯过此层:禁地这一战同样「一律进独立页播」——
 * 解算由 core/sectService.clearForbiddenFloor 一次完成,这里只把成品战报搬进
 * stores/combat 再跳回放页;退出 / 战败都回到门派页重地页签(route.fullPath 带 ?tab=duty)。
 */
function doClearFloor(id: string) {
  const r = clearForbiddenFloor(id)
  // 服务层已把败因/战果讲了一遍;这里只负责把战报搬到独立战斗页(门禁被拦时不产战报)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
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
function doAcceptTask(id: string) {
  const r = acceptSectTask(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doClaimTask(id: string) {
  const r = claimSectTask(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

const def = computed(() => sect.def)

/**
 * 二级菜单。第三项「禁地 · 任务」是**入门才铺**的:
 * 未入门时威望恒 0、禁地无门可闯、任务也无从谈起。
 */
const tabs = computed<HubTab[]>(() => {
  const base: HubTab[] = [
    { key: 'sect', label: '本门' },
    { key: 'gate', label: '名声门派' }
  ]
  if (sect.hasAnySect) base.push({ key: 'duty', label: '禁地 · 任务' })
  return base
})

/** 四门:门槛不够的也列出来,但写明差什么 —— 不是灰一片 */
const sectRows = computed(() =>
  SECTS.map((s) => ({
    def: s,
    open: player.major >= s.minMajor,
    reason: player.major >= s.minMajor ? '' : `需大境界 ${s.minMajor}(现 ${player.major})`
  }))
)

/** 门派克制一行文案:克哪路渊源、临阵给什么(reads data/bossSchools,不算数) */
function counterLine(id: string): string {
  const sid = sectCounters(id)
  const s = sid ? schoolDef(sid) : undefined
  return s ? `${s.name} —— 首领战敌锋 −8%、我刃 +6%` : '不克一脉,以门规立身'
}
/** 本门克制的渊源 id(我的宗门卡用) */
const myCounter = computed<SchoolId | undefined>(() => (sect.sectId ? sectCounters(sect.sectId) : undefined))

/** 资源点:本门可占的全部点位 + 是否已通关 + 是否已占 */
const pointRows = computed(() => {
  const d = def.value
  if (!d) return []
  return d.resourcePoints.map((rid) => {
    const region = regionDef(rid)
    const tier = region?.tier ?? 1
    return {
      id: rid,
      name: region?.name ?? rid,
      tier,
      cleared: adv.cleared.includes(rid),
      held: sect.holds(rid),
      cost: claimCost(tier),
      perHour: pointYieldPerHour(tier)
    }
  })
})

const perHour = computed(() => sectYieldPerHour())
const nextRank = computed(() => sect.nextRank)

function doJoin(id: string) {
  const r = joinSect(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doLeave() {
  const r = leaveSect()
  confirmLeave.value = false
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doDonate(n: number) {
  const r = donateStone(n)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doRedeem(id: string) {
  const r = redeemReward(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doClaim(rid: string) {
  const r = claimPoint(rid)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function doAbandon(rid: string) { abandonPoint(rid) }

/** 兑换项显示名:功法取书名号里的名字,道侣灵魂取道侣名,材料取材料名 */
function rewardName(r: { kind: string; target: string; desc: string }): string {
  if (r.kind === 'gongfa') return r.desc.match(/《([^》]+)》/)?.[1] ?? '功法'
  if (r.kind === 'soul') return daoistDef(r.target)?.name ?? r.target
  return materialDef(r.target)?.name ?? r.target
}
</script>

<template>
  <TabHub :tabs="tabs" sync>
    <template #default="{ active }">
      <div class="space-y-4">
        <!-- 禁地 · 任务:威望/技能 + 禁地 + 任务。入门后才铺此页签 -->
        <template v-if="active === 'duty' && sect.hasAnySect">
          <section class="card" data-block="sect-duty">
            <div class="flex items-center justify-between">
              <h3 class="card-title">门中事</h3>
              <span class="text-[10px] text-ink/45">威望 <b class="tnum text-sunset-soft" data-prestige="1">{{ sect.prestige }}</b></span>
            </div>
            <GuideLink legend="s_prestige" />
            <p v-if="dungeonCooldown" class="rounded bg-sunset/10 px-2 py-1 text-[10px] text-sunset-soft/90" data-dungeon-cd="1">
              叛门余威未消 —— 禁地 BOSS 冷却中。
            </p>

            <!-- 门派技能(威望累计解锁) -->
            <div class="space-y-1 border-t border-hairline pt-1.5">
              <div class="text-[10px] text-ink/45">门派技能</div>
              <div class="text-[10px] text-ink/45">
                已解锁:
                <span v-if="!sect.unlockedSkills.length" class="text-ink/35">暂无</span>
                <span v-for="sk in sect.unlockedSkills" :key="sk.id" class="ml-1 text-sunset/85">{{ sk.name }}</span>
              </div>
              <div v-if="sect.nextSkill" class="text-[10px] text-ink/40">
                再积 {{ sect.nextSkill.prestigeReq - sect.prestige }} 威望解锁「{{ sect.nextSkill.name }}」
              </div>
            </div>

            <!-- 禁地:当前这一门 + 可换的其它门(换门不丢进度) -->
            <div class="space-y-1 border-t border-hairline pt-1.5" data-block="forbidden">
              <div class="text-[10px] text-ink/45">门派禁地</div>
              <template v-if="dungeonDef">
                <div class="flex items-center gap-2 text-xs text-ink/75">
                  <span>{{ dungeonDef.name }}</span>
                  <CountMeter
                    :value="sect.forbiddenFloor + 1" :max="dungeonDef.dungeon.maxFloor"
                    variant="bar" :label="`${dungeonDef.name}层数`"
                  />
                </div>

                <!-- 守层者战力对比:门禁不够就别让玩家白点一下 -->
                <div v-if="floorPreview" class="rounded bg-canvas-card/60 px-2 py-1 text-[10px] leading-relaxed" data-floor-preview="1">
                  <div class="flex flex-wrap gap-x-3 gap-y-0.5">
                    <span class="text-ink/50">守层者 <b class="text-ink/75">{{ floorPreview.foeName }}</b></span>
                    <span class="text-ink/50">其战力 <b class="tnum text-sunset-soft/90">{{ fmt(floorPreview.foePower) }}</b></span>
                    <span class="text-ink/50">你战力 <b class="tnum text-sunset-soft">{{ fmt(floorPreview.playerPower) }}</b></span>
                    <span :class="floorPreview.ok ? 'text-breeze/80' : 'text-sunset-soft'" data-floor-rate="1">
                      实测胜率 {{ pct(floorPreview.winChance) }}
                    </span>
                  </div>
                  <div v-if="floorPreview.reason" class="mt-0.5 text-sunset-soft/90">{{ floorPreview.reason }}</div>
                  <div v-else class="mt-0.5 text-ink/35">胜率取自同一套解算的实测取样;层数由这一场真打的结果定。</div>
                </div>

                <div class="flex flex-wrap gap-1.5">
                  <button
                    class="btn btn-xs"
                    :disabled="dungeonCooldown || !floorPreview?.ok"
                    data-clear-floor="1" @click="doClearFloor(dungeonDef.id)"
                  >{{ clearLabel }}</button>
                  <button
                    class="btn btn-xs"
                    :disabled="dungeonCooldown || !sect.canResetForbiddenToday(dungeonDef.id)"
                    data-reset-floor="1" @click="doResetDungeon(dungeonDef.id)"
                  >重置进度<span v-if="!sect.canResetForbiddenToday(dungeonDef.id)" class="ml-1 text-sunset-soft">今日已重置</span></button>
                  <button class="btn btn-xs" data-leave-dungeon="1" @click="doLeaveDungeon">退出禁地</button>
                </div>
                <div class="text-[10px] text-ink/35">每门每日可重置一次;退出后换别的禁地,各门层数分别留着。</div>
              </template>
              <div v-if="otherDungeons.length" class="flex flex-wrap gap-1.5">
                <button
                  v-for="d in otherDungeons" :key="d.id"
                  class="btn btn-xs" :disabled="dungeonCooldown"
                  data-enter-dungeon="1" @click="doEnterDungeon(d.id)"
                >入 {{ d.name }} 禁地(第 {{ sect.floorOf(d.id) + 1 }} 层起)</button>
              </div>
              <span v-else-if="!dungeonDef" class="text-[10px] text-ink/35">
                入主一个机缘门派后,方可闯其禁地。
              </span>
            </div>

            <!-- 门派任务 -->
            <div class="space-y-1 border-t border-hairline pt-1.5" data-block="sect-tasks">
              <div class="text-[10px] text-ink/45">门派任务 · 周二 / 周六刷新</div>
              <div
                v-for="t in taskRows" :key="t.def.id"
                class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1.5"
              >
                <div class="min-w-0">
                  <div class="text-xs text-ink/80">{{ t.def.name }}</div>
                  <div class="flex items-center gap-1.5 text-[10px] text-ink/45">
                    <CountMeter :value="t.progress.cur" :max="t.progress.need" variant="bar" :label="`${t.def.name}进度`" />
                    <span>奖 威望+{{ t.def.rewardPrestige }} · 名声+{{ t.def.rewardFame }}</span>
                  </div>
                </div>
                <button
                  v-if="t.accepted" class="btn shrink-0 btn-xs"
                  :disabled="!t.progress.done" data-claim-task="1" @click="doClaimTask(t.def.id)"
                >领奖</button>
                <button v-else class="btn shrink-0 btn-xs" data-accept-task="1" @click="doAcceptTask(t.def.id)">接取</button>
              </div>
            </div>
          </section>
        </template>

        <!-- 名声门派:固定 / 机缘八槽 / 机缘门派表 / 洗槽(入门与结缘的入口) -->
        <template v-else-if="active === 'gate'">
          <section class="card" data-block="gate-sect">
            <div class="flex items-center justify-between">
              <h3 class="card-title">门派 · 名声双阈值</h3>
              <span class="text-[10px] text-ink/45">名声 <b class="tnum text-sunset-soft" data-fame="1">{{ fame }}</b></span>
            </div>
            <GuideLink legend="s_fame" />

            <!-- 固定门派(不占机缘位) -->
            <div class="space-y-1 border-t border-hairline pt-1.5">
              <div class="text-[10px] text-ink/45">固定门派 · 不占机缘位</div>
              <div class="flex flex-wrap gap-1.5">
                <template v-for="s in fixedSects" :key="s.id">
                  <span v-if="sect.fixedSectId === s.id" class="rounded bg-sunset/15 px-2 py-0.5 text-[10px] text-sunset-soft" data-fixed-joined="1">{{ s.name }} · 已入</span>
                  <button v-else class="btn btn-xs" data-join-fixed="1" @click="doJoinFixed(s.id)">{{ s.name }}({{ s.trigger }})</button>
                </template>
              </div>
            </div>

            <!-- 机缘 8 槽 -->
            <div class="space-y-1 border-t border-hairline pt-1.5">
              <div class="flex items-center gap-1.5 text-[10px] text-ink/45">
                机缘门派 · <CountMeter :value="sect.mechanismCount" :max="MECHANISM_SLOT_CAP" label="机缘门派占用" />
              </div>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="sl in slots" :key="sl.idx" class="rounded px-2 py-0.5 text-[10px]"
                  :class="sl.id ? 'bg-sunset/12 text-sunset-soft' : 'bg-canvas-card/70 text-ink/30'"
                >{{ sl.def?.name ?? '空' }}</span>
              </div>
              <div
                v-for="s in mechanismSects" :key="s.def.id"
                class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1.5"
              >
                <div class="min-w-0">
                  <div class="text-xs" :class="s.open ? 'text-ink/80' : 'text-ink/45'">
                    {{ s.def.name }}
                    <small class="ml-1 text-[10px] text-ink/40">{{ s.def.tier }} · {{ s.def.trigger }}</small>
                  </div>
                  <div v-if="!s.open" class="text-[10px] text-ink/40">{{ s.reason }}</div>
                  <div v-else class="text-[10px] text-ink/45">禁地 {{ s.def.dungeon.maxFloor }} 层 · 每层威望 {{ s.def.dungeon.prestigePerFloor }}</div>
                </div>
                <span v-if="s.joined" class="shrink-0 text-[10px] text-sunset-soft">已入主</span>
                <button v-else-if="s.open" class="btn shrink-0 btn-xs" data-enter-mechanism="1" @click="doEnterMechanism(s.def.id)">入主</button>
              </div>
            </div>

            <!-- 洗槽 -->
            <div v-if="sect.mechanismCount" class="space-y-1 border-t border-hairline pt-1.5">
              <div class="text-[10px] text-ink/45">洗槽 · 腾出机缘位</div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="sl in slots.filter((x) => x.id)" :key="sl.idx"
                  class="btn btn-xs" data-wash="1" @click="doWashSlot(sl.idx)"
                >洗去 {{ sl.def?.name }}</button>
              </div>
            </div>
          </section>
        </template>

        <!-- 本门:拜入 / 本门经营 -->
        <template v-else>
          <!-- 未拜入:列出四门 -->
          <template v-if="!sect.joined">
            <section class="card text-xs text-ink/50">
              拜入一门,得它的理念与常驻词条,并可在其势力范围内争夺资源点。
              <b class="text-ink/70">一次只能入一门</b>;脱离代价极重(贡献清零、资源点尽失),故要想清再入。
            </section>

            <div v-for="row in sectRows" :key="row.def.id" class="card" :class="!row.open && 'opacity-60'" data-sect="1">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <span class="text-sm text-sunset-soft">{{ row.def.name }}</span>
                  <span class="ml-1 text-[10px] text-ink/45">{{ row.def.doctrine }}</span>
                </div>
                <button
                  v-if="row.open" class="btn shrink-0 btn-xs"
                  data-join-sect="1" @click="doJoin(row.def.id)"
                >拜入</button>
                <span v-else class="shrink-0 text-[10px] text-ink/40">{{ row.reason }}</span>
              </div>

              <p class="text-[11px] leading-relaxed text-ink/50">{{ row.def.desc }}</p>
              <p class="text-[10px] leading-relaxed text-ink/40">{{ row.def.lore }}</p>

              <div class="rounded bg-canvas-card/60 px-2 py-1 text-[10px] text-sunset/85">
                <span class="text-ink/45">拜入即得:</span>{{ row.def.modDesc }}
              </div>

              <div class="flex flex-wrap gap-x-2 text-[10px]">
                <span class="text-ink/40">门规:</span>
                <span v-for="p in row.def.precepts" :key="p" class="text-ink/55">{{ p }}</span>
              </div>

              <div class="flex flex-wrap gap-x-2 text-[10px]">
                <span class="text-ink/40">克制:</span>
                <span class="text-ink/55">{{ counterLine(row.def.id) }}</span>
              </div>

              <div class="flex flex-wrap gap-x-2 text-[10px] text-ink/40">
                <span>势力范围:</span>
                <span v-for="rid in row.def.resourcePoints" :key="rid" class="text-ink/55">
                  {{ regionDef(rid)?.name ?? rid }}({{ tierOfRegion(rid) }} 阶)
                </span>
              </div>
            </div>
          </template>

          <!-- 已拜入 -->
          <template v-else>
            <!-- 本门 -->
            <section class="card" data-block="my-sect">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <span class="text-sm text-sunset-soft">{{ def?.name }}</span>
                  <span class="ml-1 text-[10px] text-ink/45">{{ def?.doctrine }}</span>
                </div>
                <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">{{ sect.rankName }}</span>
              </div>

              <div class="flex items-baseline justify-between text-xs">
                <span class="text-ink/60">贡献</span>
                <span class="tnum text-sunset-soft" data-contribution="1">{{ sect.contribution }}</span>
              </div>
              <div v-if="nextRank !== null" class="h-1.5 overflow-hidden rounded bg-hairline">
                <div class="bar-fill h-full bg-sunset/70" :style="{ width: Math.min(100, (sect.contribution / nextRank) * 100) + '%' }" />
              </div>
              <p v-if="nextRank !== null" class="text-[10px] text-ink/40">再积 {{ nextRank - sect.contribution }} 贡献可晋阶</p>
              <p v-else class="text-[10px] text-sunset/70">已至本门最高阶</p>

              <div class="rounded bg-canvas-card/60 px-2 py-1 text-[10px] text-sunset/85">
                <span class="text-ink/45">常驻词条:</span>{{ def?.modDesc }}
              </div>
              <div v-if="myCounter" class="rounded bg-canvas-card/60 px-2 py-1 text-[10px] text-breeze/80">
                <span class="text-ink/45">本门克制:</span>{{ counterLine(sect.sectId) }}
              </div>

              <div class="flex flex-wrap gap-x-3 text-[10px] text-ink/45">
                <span>占据点 {{ sect.heldCount }}</span>
                <span v-if="perHour > 0" class="text-breeze/80">每时 +{{ perHour.toFixed(1) }} 贡献</span>
              </div>

              <!-- 捐纳:灵石换贡献。每档每日各一次,五档互不影响 -->
              <div class="space-y-1 border-t border-hairline pt-1.5">
                <div class="flex items-center justify-between text-[10px] text-ink/40">
                  <span>捐纳灵石(价随境界涨,与掉落同一把尺)</span>
                  <span class="text-ink/35">每档每日各一次</span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="n in DONATE_STEPS" :key="n"
                    class="btn btn-xs"
                    :disabled="!sect.canDonateToday(n)"
                    data-donate="1" @click="doDonate(n)"
                  >捐 {{ n }}<span v-if="!sect.canDonateToday(n)" class="ml-1 text-sunset-soft">已捐</span></button>
                </div>
                <GuideLink legend="s_donate" />
              </div>

              <!-- 脱离:重代价,先确认 -->
              <div class="border-t border-hairline pt-1.5">
                <template v-if="!confirmLeave">
                  <button class="btn btn-xs !text-sunset-soft" @click="confirmLeave = true">脱离宗门</button>
                </template>
                <div v-else class="space-y-1 rounded border border-sunset/40 bg-sunset/10 px-2 py-1.5" data-confirm="leave">
                  <p class="text-[10px] leading-relaxed text-sunset-soft/90">
                    脱离将<b>清空全部 {{ sect.contribution }} 点贡献</b>,并失去所有资源点。此举不可撤回。
                  </p>
                  <div class="flex gap-1.5">
                    <button class="btn btn-xs !text-sunset-soft" data-confirm-leave="1" @click="doLeave">确认脱离</button>
                    <button class="btn btn-xs" @click="confirmLeave = false">再想想</button>
                  </div>
                </div>
              </div>
            </section>

            <!-- 贡献兑换 -->
            <section class="card">
              <h3 class="card-title">贡献兑换</h3>
              <GuideLink legend="s_redeem" />

              <div v-if="!sect.availableRewards.length" class="text-[11px] text-ink/35">本门可换之物都已换过。</div>
              <div v-for="r in sect.availableRewards" :key="r.id" class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1.5" data-reward="1">
                <div class="min-w-0">
                  <div class="text-xs text-ink/80">{{ rewardName(r) }}
                    <small class="ml-1 text-[10px] text-ink/40">{{ r.kind === 'gongfa' ? '功法' : r.kind === 'soul' ? '道侣灵魂' : '材料' }}</small>
                  </div>
                  <div class="text-[10px] text-ink/45">{{ r.desc }}</div>
                </div>
                <button
                  class="btn shrink-0 btn-xs"
                  :disabled="!canRedeem(r.id).ok"
                  data-redeem="1" @click="doRedeem(r.id)"
                >{{ r.cost }} 贡献</button>
              </div>
            </section>

            <!-- 资源点 -->
            <section class="card" data-block="sect-points">
              <h3 class="card-title">资源点</h3>
              <GuideLink legend="s_points" />

              <div v-for="p in pointRows" :key="p.id" class="flex items-center justify-between gap-2 rounded border px-2 py-1.5"
                   :class="p.held ? 'border-sunset/50 bg-sunset/5' : 'border-hairline'" data-point="1">
                <div class="min-w-0">
                  <div class="text-xs" :class="p.held ? 'text-sunset-soft' : 'text-ink/75'">
                    {{ p.name }}
                    <small class="ml-1 text-[10px] text-ink/40">{{ p.tier }} 阶</small>
                    <span v-if="p.held" class="ml-1 text-[10px] text-sunset-soft">· 已据</span>
                  </div>
                  <div class="text-[10px] text-ink/45">
                    <template v-if="p.held">每时 +{{ p.perHour }} 贡献</template>
                    <template v-else-if="!p.cleared">须先通关此地</template>
                    <template v-else>占点 {{ p.cost }} 贡献 · 占后每时 +{{ p.perHour }}</template>
                  </div>
                </div>
                <button v-if="p.held" class="btn shrink-0 btn-xs" data-abandon="1" @click="doAbandon(p.id)">弃守</button>
                <button
                  v-else class="btn shrink-0 btn-xs"
                  :disabled="!p.cleared || sect.contribution < p.cost"
                  data-claim="1" @click="doClaim(p.id)"
                >占据</button>
              </div>
            </section>
          </template>
        </template>
      </div>
    </template>
  </TabHub>
</template>
