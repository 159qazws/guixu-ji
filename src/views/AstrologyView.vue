<script setup lang="ts">
/**
 * 星命:星象 / 紫微 / 八门 三个页签。
 *
 * 「问卦」已按 IA 收敛并入坊市一级 tab 的算卦面板(坊市为唯一入口),
 * 此处不再重复;六十四卦一览随问卦一同移入坊市算卦面板。
 * 页签统一交给 TabHub 铺开。
 */
import { computed } from 'vue'
import TabHub from '@/components/TabHub.vue'
import GxWheel from '@/components/GxWheel.vue'
import GuideLink from '@/components/GuideLink.vue'
import type { HubTab } from '@/components/tabHub'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { IMAGES, MANSIONS } from '@/data/xiangxiu'
import { todayMansion, todayMansionLine, isFavoredRegion, favoredWorld } from '@/core/astronomy'
import { PALACES, STARS } from '@/data/ziwei'
import { lifePalaceIndex, lifeStarFor } from '@/core/ziwei'
import { GATES, gateDef, type GateId } from '@/data/qimen'
import { useEndgame } from '@/stores/endgame'
import { statLabel, statValueText } from '@/utils/statFormat'
import { REGIONS } from '@/data/regions'

const player = usePlayer()
const ui = useUi()

const TABS: HubTab[] = [
  { key: 'astro', label: '星象', icon: 'star' },
  { key: 'ziwei', label: '紫微', icon: 'gem' },
  { key: 'gate', label: '八门', icon: 'formation' }
]

const mansion = computed(() => todayMansion())
const line = computed(() => todayMansionLine())
const favored = computed(() => favoredWorld(mansion.value))
const favoredRegions = computed(() => REGIONS.filter((r) => isFavoredRegion(r.id)))

/** 四象配一色:环上分得清是哪一方,不另造第二套色 */
const IMAGE_TONE = { qinglong: 'breeze', zhuque: 'sunset', baihu: 'ink', xuanwu: 'twilight' } as const

const mansionSegments = computed(() => MANSIONS.map((m) => ({
  key: m.name,
  label: m.name,
  tone: IMAGE_TONE[m.image],
  hint: m.fullName
})))

/** 四象七宿一览:环外再给一份「哪七宿属哪一方」的文字底,图形不至于看不懂 */
const imageGroups = computed(() => IMAGES.map((img) => ({
  ...img,
  names: MANSIONS.filter((m) => m.image === img.id).map((m) => m.name).join('')
})))

// ---------- 奇门八门 ----------
//
// 这套数据早就写全(八门各自的 CombatRules 都有取舍),但**从未被引擎消费** ——
// 界面只能看、选不了,选了也不生效。现在择门真的会进战斗规则链。

const eg = useEndgame()

// 此世命星:与面板同源(core/ziwei 是唯一出口,界面不另算一套)
const myStar = computed(() => lifeStarFor(player.linggen?.roots, player.reincarnation.count, player.daoName))
const myPalaceIndex = computed(() => lifePalaceIndex(player.reincarnation.count))
const myPalace = computed(() => PALACES[myPalaceIndex.value] ?? PALACES[0])
const currentGate = computed(() => (eg.gateId ? gateDef(eg.gateId) : undefined))

/** 十二宫盘:环上只留宫名,宫职留在列表里;命宫按转世轮转 */
const palaceSegments = computed(() => PALACES.map((p) => ({
  key: p.id,
  label: p.name.replace(/宫$/, ''),
  hint: p.channel
})))

function chooseGate(id: GateId | null) {
  eg.setGate(id)
  const g = id ? gateDef(id) : undefined
  ui.toast(g ? `入${g.fullName} —— ${g.gist}` : '回常道,不择门', 'good')
}

/**
 * 把一门的 CombatRules 摊成人话。
 * 界面不该只给一句 gist 让人猜 —— 规则里写了什么就显示什么。
 */
function gateRuleTexts(id: GateId): string[] {
  const r = gateDef(id)?.rules
  if (!r) return []
  const out: string[] = []
  if (r.playerAtkMult && r.playerAtkMult !== 1) out.push(`我攻 ${signed(r.playerAtkMult - 1)}`)
  if (r.enemyAtkMult && r.enemyAtkMult !== 1) out.push(`敌攻 ${signed(r.enemyAtkMult - 1)}`)
  if (r.enemyHpMult && r.enemyHpMult !== 1) out.push(`敌血 ${signed(r.enemyHpMult - 1)}`)
  if (r.healMult && r.healMult !== 1) out.push(`治疗 ${signed(r.healMult - 1)}`)
  if (r.playerStartHpPct !== undefined && r.playerStartHpPct !== 1) out.push(`开局气血 ${Math.round(r.playerStartHpPct * 100)}%`)
  if (r.maxRounds !== undefined) out.push(`回合上限 ${r.maxRounds}`)
  if (r.playerExtraMods) {
    for (const [k, v] of Object.entries(r.playerExtraMods)) out.push(`${statLabel(k)} ${signed(v as number)}`)
  }
  if (r.perRounds) {
    out.push(`每 ${r.perRounds.interval} 回合回血 ${Math.round((r.perRounds.playerHealPct ?? 0) * 100)}%`)
    if (r.perRounds.enemyAtkGrowth) out.push(`敌势每轮 +${Math.round(r.perRounds.enemyAtkGrowth * 100)}%`)
  }
  return out
}

function signed(v: number): string {
  return `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`
}
</script>

<template>
  <TabHub :tabs="TABS">
    <template #default="{ active }">
      <div class="space-y-4">
        <!-- 星象 -->
        <template v-if="active === 'astro'">
          <section class="card text-center">
            <div class="text-2xl text-sunset-soft">{{ mansion.fullName }}</div>
            <p class="text-xs text-ink/60">{{ line }}</p>
            <p class="text-[10px] text-ink/40">值日宿所配之地,今日际遇更密({{ favored === 'mortal' ? '人间界' : '仙界' }})</p>
          </section>
          <section class="card text-xs">
            <div class="text-sunset-soft">今日得利之地</div>
            <div v-if="favoredRegions.length" class="flex flex-wrap gap-1">
              <span v-for="r in favoredRegions" :key="r.id" class="rounded border border-sunset/40 px-2 py-0.5 text-[10px]">{{ r.name }}</span>
            </div>
            <p v-else class="text-ink/40">今日所利之地尚未解锁。</p>
          </section>
          <section class="card">
            <div class="flex items-center justify-between text-xs">
              <span class="text-sunset-soft">二十八宿环</span>
              <span class="text-[10px] text-ink/40">一轮廿八日 · 值日宿加际遇</span>
            </div>
            <GxWheel
              class="mt-1"
              :segments="mansionSegments"
              label="二十八宿环"
              :active-key="mansion.name"
              :size="292"
              :center-text="mansion.name"
              :center-sub="mansion.fullName"
            />
            <div class="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-ink/45">
              <span v-for="g in imageGroups" :key="g.id" :class="g.id === mansion.image && 'text-sunset-soft'">
                <b :class="g.id === mansion.image ? 'text-sunset-soft' : 'text-ink/65'">{{ g.name }}{{ g.direction }}</b> · {{ g.names }}
              </span>
            </div>
          </section>
        </template>

        <!-- 紫微 -->
        <template v-else-if="active === 'ziwei'">
          <section class="card text-xs text-ink/50">
            紫微<b class="text-ink/70">不是排盘</b> —— 没有生辰,主星按灵根与轮回归属安星,只给这一世定底色。数值刻意低于卦。
          </section>

          <!-- 命星:这一世实际安的星,以及它给什么(原先只展示 14 星,一颗都不生效) -->
          <section class="card border-sunset/40" data-block="lifestar">
            <div class="flex items-center justify-between">
              <span class="text-xs text-sunset-soft">此世命星</span>
              <span class="text-[10px] text-ink/40">一世不移 · 随转世重定</span>
            </div>
            <div class="flex items-baseline gap-2">
              <span class="text-base text-sunset-soft">{{ myStar.name }}</span>
              <span class="text-[11px] text-ink/50">{{ myStar.nature }} · 居{{ myPalace.name }}</span>
            </div>
            <p class="text-[11px] leading-relaxed text-ink/55">{{ myStar.gist }}</p>
            <div class="flex flex-wrap gap-x-2 text-[10px] text-sunset/85">
              <span v-for="(v, k) in myStar.mods" :key="k">{{ statLabel(String(k)) }} {{ statValueText(String(k), v as number) }}</span>
            </div>
            <GuideLink legend="c_star" />
          </section>

          <section class="card">
            <div class="flex items-center justify-between text-xs">
              <span class="text-sunset-soft">十二宫盘</span>
              <span class="text-[10px] text-ink/40">命宫随转世轮转</span>
            </div>
            <GxWheel
              class="mt-1"
              :segments="palaceSegments"
              label="紫微十二宫"
              :active-key="myPalace.id"
              :size="272"
              :center-text="myStar.name"
              :center-sub="myPalace.name"
            />
          </section>

          <section class="card">
            <div class="text-xs text-sunset-soft">十二宫({{ PALACES.length }})</div>
            <div v-for="(p, i) in PALACES" :key="p.id" class="text-[11px]" :class="i === myPalaceIndex ? 'text-sunset-soft' : 'text-ink/50'">
              <b :class="i === myPalaceIndex ? 'text-sunset-soft' : 'text-ink/70'">{{ p.name }}</b>
              <span v-if="i === myPalaceIndex" class="ml-1 text-[10px]">· 命宫</span>
              · {{ p.domain }} —— {{ p.use }}
            </div>
          </section>
          <section class="card">
            <div class="text-xs text-sunset-soft">十四主星</div>
            <div v-for="s in STARS" :key="s.id" class="flex justify-between text-[11px]" :class="s.id === myStar.id ? 'text-sunset-soft' : 'text-ink/50'">
              <span :class="s.id === myStar.id ? '' : ''"><b :class="s.id === myStar.id ? 'text-sunset-soft' : 'text-ink/70'">{{ s.name }}</b>({{ s.nature }})</span>
              <span class="text-ink/40">{{ s.gist }}</span>
            </div>
          </section>
        </template>

        <!-- 八门 -->
        <template v-else>
          <section class="card text-xs text-ink/50">
            远征启程前择一门而入,改的是这一趟的打法。八门不含任何道源倍数 —— 门改战术,契约改经济。
            <div class="mt-1 text-ink/40">
              当前:
              <b class="text-sunset-soft">{{ currentGate ? currentGate.fullName : '常道(不择门)' }}</b>
              <button v-if="currentGate" class="btn ml-2 btn-xs" @click="chooseGate(null)">回常道</button>
            </div>
          </section>
          <div
            v-for="g in GATES" :key="g.id"
            class="card"
            :class="eg.gateId === g.id ? 'border-sunset/60' : ''"
            data-gate="1"
          >
            <div class="flex items-center justify-between text-sm">
              <span :class="eg.gateId === g.id ? 'text-sunset-soft' : ''">
                {{ g.gua }}·{{ g.fullName }}
                <span v-if="eg.gateId === g.id" class="ml-1 text-[10px] text-sunset-soft">· 已择</span>
              </span>
              <span class="flex items-center gap-2">
                <span class="text-xs" :class="g.kind === '吉' ? 'text-breeze' : g.kind === '凶' ? 'text-sunset-soft' : 'text-ink/50'">
                  {{ g.kind }}门 · {{ g.direction }} · 宫 {{ g.palace }}
                </span>
                <button
                  class="btn btn-xs"
                  :disabled="eg.gateId === g.id"
                  @click="chooseGate(g.id)"
                >{{ eg.gateId === g.id ? '已入此门' : '入此门' }}</button>
              </span>
            </div>
            <div class="text-xs text-ink/50">{{ g.desc }}</div>
            <div class="text-[10px] text-sunset-soft/60">{{ g.gist }}</div>
            <!-- 把 rules 摊成可读的增减,别让人只能靠 gist 猜 -->
            <div class="flex flex-wrap gap-x-2 text-[10px] text-sunset/80">
              <span v-for="(r, i) in gateRuleTexts(g.id)" :key="i">{{ r }}</span>
            </div>
          </div>
        </template>

        <p class="text-center text-[10px] text-ink/40">当前修行 {{ player.realmName }}</p>
      </div>
    </template>
  </TabHub>
</template>
