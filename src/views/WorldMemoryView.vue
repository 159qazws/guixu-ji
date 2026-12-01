<script setup lang="ts">
import { computed } from 'vue'
import { useNowTick } from '@/composables/useNowTick'
import { useAdventure } from '@/stores/adventure'
import { REGIONS, regionDef } from '@/data/regions'
import {
  deriveProsperity, ghostTitle, hoursUntilRevive, isNemesis, memorialLine,
  prosperityName, prosperityYieldMult, suppressionProgress, suppressRateFor,
  NEMESIS_THRESHOLD
} from '@/core/worldMemory'
import { stoneByTier } from '@/core/formulas'
import { fmtG } from '@/utils/format'
import InkEmpty from '@/components/InkEmpty.vue'
import GuideLink from '@/components/GuideLink.vue'

// 世界记忆(独立页):镇压 / 宿敌 / 区域战绩。
// core/worldMemory.ts 有完整服务(镇压收益/兴衰/宿敌/追忆),且早已接进在线与离线结算,
// 这一页把它露出来 —— 玩家能看到自己镇压了哪片地、谁是宿敌、各区域战绩如何。
// 原先是「地图历练」页里的一节,现拆成独立页,从战斗页顶部页签进入。

const adv = useAdventure()

/**
 * 「还有 N 时复起」按小时计,30s 一拍足够 —— 单独一档表(不与 1s 表并),
 * 页面一关引用归零即停。写成 Date.now() 的话这串字会一直停在上次重算时的读数。
 */
const nowTick = useNowTick(30000)

/** 已镇压之地:产率、兴衰、抚存倒计时 */
const suppressedRows = computed(() => {
  const now = nowTick.value
  return adv.suppressedRegions
    .map((rid) => {
      const r = regionDef(rid)
      if (!r) return null
      const since = adv.suppressedSince[rid]
      const recall = deriveProsperity({
        totalWins: adv.regionStats[rid]?.totalFights ?? 0,
        hasSuppressed: true,
        suppressedAt: since,
        lastActivityAt: adv.regionStats[rid]?.lastUpdateAt ?? now,
        now
      })
      const rate = suppressRateFor(r.tier, r.eventTags, stoneByTier)
      return {
        id: rid,
        name: r.name,
        prosperity: prosperityName(recall.prosperity),
        mult: prosperityYieldMult(recall.prosperity),
        stone: rate.stonePerHour,
        resource: rate.resource,
        hoursLeft: hoursUntilRevive(since, now),
        memorial: memorialLine(since, r.name, now)
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
})

/** 可镇压但尚未镇压的地方:缺口一眼可见 */
const suppressibleRows = computed(() => {
  const now = Date.now()
  return REGIONS
    .filter((r) => !adv.suppressedRegions.includes(r.id))
    .map((r) => ({ id: r.id, name: r.name, p: suppressionProgress(adv.regionStats[r.id]) }))
    .filter((x) => x.p.hasStats)
    .map((x) => ({ ...x, now }))
})

/** 宿敌:未雪耻的在前,已雪耻的以残魂列在后面 */
const nemesisRows = computed(() => {
  const active = adv.nemeses.filter((n) => isNemesis(adv.nemeses, n.enemyId))
  const ghosts = adv.nemeses.filter((n) => n.avengedAt !== undefined)
  return {
    active: active.map((n) => ({ ...n, regionName: regionDef(n.regionId)?.name ?? n.regionId })),
    ghosts: ghosts.map((n) => ({ ...n, regionName: regionDef(n.regionId)?.name ?? n.regionId, title: ghostTitle(n) }))
  }
})

/** 区域战绩:打过的地方才列 */
const recordRows = computed(() =>
  Object.entries(adv.regionStats)
    .map(([rid, st]) => ({
      id: rid,
      name: regionDef(rid)?.name ?? rid,
      fights: st.totalFights,
      avgRounds: st.avgRounds,
      avgDamage: st.avgDamageTakenPct,
      streak: st.consecutiveWins
    }))
    .filter((x) => x.fights > 0)
    .sort((a, b) => b.fights - a.fights)
    .slice(0, 8)
)

/** 未达标时指名差在哪一条 —— 「未达标」三个字对玩家没有任何指导价值 */
function missingOf(p: { fightsOk: boolean; roundsOk: boolean; damageOk: boolean }): string {
  const miss: string[] = []
  if (!p.fightsOk) miss.push('阵数')
  if (!p.roundsOk) miss.push('回合')
  if (!p.damageOk) miss.push('承伤')
  return miss.length ? `差 ${miss.join('、')}` : '未达标'
}

/** 有没有任何记忆可看 —— 全空时给一句空态,而不是摊开三个空盒子 */
const hasMemory = computed(() =>
  adv.suppressedRegions.length > 0 || adv.nemeses.length > 0 || recordRows.value.length > 0
)
</script>

<template>
  <div class="space-y-3">
    <section class="card border-sunset/40">
      <div class="text-xs text-ink/50">世界记忆 · 镇压 / 宿敌 / 战绩</div>
    </section>

    <InkEmpty v-if="!hasMemory" text="尚无记忆可溯 —— 在一地多打几场、败给同一个对手几次,这片天地就会开始记着你。" class="rounded border border-dashed border-hairline-strong" />

    <template v-else>
      <!-- ① 已镇压之地 -->
      <div v-if="suppressedRows.length" class="space-y-1">
        <div class="text-[10px] text-sunset/85">已镇压({{ suppressedRows.length }})</div>
        <div v-for="s in suppressedRows" :key="s.id" class="rounded border border-sunset/35 bg-canvas-card/40 px-2 py-1.5" data-suppressed="1">
          <div class="flex items-center justify-between">
            <span class="text-xs text-sunset-soft">{{ s.name }}</span>
            <span class="rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">{{ s.prosperity }}</span>
          </div>
          <div class="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-ink/50">
            <span>灵石 {{ fmtG(s.stone) }}/时</span>
            <span v-if="s.resource">{{ s.resource.name }} {{ s.resource.perHour }}/时</span>
            <span v-if="s.mult > 1" class="text-breeze/80">兴衰 ×{{ s.mult }}</span>
          </div>
          <div class="mt-0.5 text-[10px] text-ink/35">
            {{ s.hoursLeft > 0 ? `${Math.ceil(s.hoursLeft)} 时辰后自行解除` : '即将解除' }}
          </div>
          <p v-if="s.memorial" class="mt-1 border-l-2 border-hairline-strong pl-2 text-[10px] leading-relaxed text-ink/45">{{ s.memorial }}</p>
        </div>
      </div>

      <!-- ② 可镇压:还差什么,逐条列出 -->
      <div v-if="suppressibleRows.length" class="space-y-1">
        <div class="text-[10px] text-ink/40">可镇压之地</div>
        <div v-for="s in suppressibleRows" :key="s.id" class="rounded border px-2 py-1.5"
             :class="s.p.qualified ? 'border-breeze/40' : 'border-hairline'">
          <div class="flex items-center justify-between">
            <span class="text-xs" :class="s.p.qualified ? 'text-breeze' : 'text-ink/65'">{{ s.name }}</span>
            <span class="text-[10px]" :class="s.p.qualified ? 'text-breeze' : 'text-sunset-soft/70'">
              {{ s.p.qualified ? '可镇压' : missingOf(s.p) }}
            </span>
          </div>
          <div class="mt-0.5 flex flex-wrap gap-x-2 text-[10px]">
            <span :class="s.p.fightsOk ? 'text-breeze/70' : 'text-ink/40'">阵数 {{ s.p.fights }}/{{ s.p.needFights }}</span>
            <!--
              均回合向上取整(而不是 toFixed 的四舍五入):
              实测踩到过 avgRounds=3.0424 却显示成「3.0≤3」——
              看起来达标、实际不达标,玩家会以为自己被亏待了。
              取整取「对玩家不利」的方向,失败就不会长得像通过。
            -->
            <span class="text-ink/25">·</span>
            <span :class="s.p.roundsOk ? 'text-breeze/70' : 'text-ink/40'">均回合 {{ Math.ceil(s.p.avgRounds * 10) / 10 }}≤{{ s.p.maxAvgRounds }}</span>
            <span class="text-ink/25">·</span>
            <span :class="s.p.damageOk ? 'text-breeze/70' : 'text-ink/40'">均承伤 {{ Math.ceil(s.p.avgDamagePct * 1000) / 10 }}%≤{{ Math.round(s.p.maxDamagePct * 100) }}%</span>
          </div>
        </div>
        <GuideLink legend="b_suppress" />
      </div>

      <!-- ③ 宿敌 -->
      <div v-if="nemesisRows.active.length || nemesisRows.ghosts.length" class="space-y-1">
        <div class="text-[10px] text-ink/40">宿敌</div>
        <div v-for="n in nemesisRows.active" :key="n.enemyId + n.regionId" class="rounded border border-sunset/35 bg-sunset/10 px-2 py-1.5" data-nemesis="1">
          <div class="flex items-center justify-between">
            <span class="text-xs text-sunset-soft">{{ n.enemyName }}</span>
            <span class="text-[10px] text-sunset-soft/80">已败 {{ n.lossCount }} 阵</span>
          </div>
          <div class="mt-0.5 text-[10px] text-ink/45">
            {{ n.regionName }} · 败满 {{ NEMESIS_THRESHOLD }} 阵即成宿敌;胜它一次即可雪耻
          </div>
        </div>
        <div v-for="n in nemesisRows.ghosts" :key="'g' + n.enemyId + n.regionId" class="rounded border border-dusk/30 bg-dusk/10 px-2 py-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs text-twilight">{{ n.title }}</span>
            <span class="text-[10px] text-twilight/70">已雪耻</span>
          </div>
          <div class="mt-0.5 text-[10px] text-ink/45">{{ n.regionName }} · 曾败 {{ n.lossCount }} 阵</div>
        </div>
      </div>

      <!-- ④ 区域战绩 -->
      <div v-if="recordRows.length" class="space-y-1">
        <div class="text-[10px] text-ink/40">区域战绩</div>
        <div v-for="r in recordRows" :key="r.id" class="flex items-center justify-between text-[10px]" data-record="1">
          <span class="text-ink/60">{{ r.name }}</span>
          <span class="flex gap-x-2 text-ink/40">
            <span>{{ r.fights }} 阵</span>
            <span>均 {{ r.avgRounds.toFixed(1) }} 合</span>
            <span>承伤 {{ Math.round(r.avgDamage * 100) }}%</span>
            <span v-if="r.streak > 0" class="text-sunset/80">连胜 {{ r.streak }}</span>
          </span>
        </div>
      </div>
    </template>
  </div>
</template>
