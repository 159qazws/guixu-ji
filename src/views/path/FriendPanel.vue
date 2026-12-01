<script setup lang="ts">
/**
 * 友人:路上遇见的人(同游)(自 PathView 拆出)。
 *
 * 与「道侣」页各论各的 —— 那边是女神与战神名册。这一页的核心纪律:
 *   情谊**本身不转成任何属性**,交谈只解锁对话与际遇里的说法;
 *   要战力得请他随行(同时只带一人,非道侣每时耗灵石维持);
 *   情谊至「生死与共」可结为道侣,道侣同行不耗盘缠,另有一份身份词条;
 *   随行者会在战斗里搭手:情谊越深越肯出手,但出手那一击的轻重固定、与情谊无关。
 *
 * 合籍(结契之后的同修与三段剧情)也在这里:只给修为与故事,不加属性。
 * 剧情的展开交给父层的 LoreModal(经 `read-lore` 事件上报)。
 */
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useCompanions } from '@/stores/companions'
import { useAdventure } from '@/stores/adventure'
import { useNowTick } from '@/composables/useNowTick'
import {
  AFFINITY_STEPS, BOND_NAMES, LOVER_PACT_COST, TEMPER_DESC, affinityLabel,
  assistChanceOf, canBondLover, companionDef, followBonus
} from '@/data/companions'
import { COMPANION_CHAINS } from '@/data/companionLore'
import { pactLoreOf } from '@/data/daoistLore'
import type { LoreModalData } from './LoreModal.vue'
import { artOf } from '@/data/art'
import { fmt, fmtDuration } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import InkEmpty from '@/components/InkEmpty.vue'

const emit = defineEmits<{ (e: 'read-lore', data: LoreModalData): void }>()

const player = usePlayer()
const res = useResources()
const ui = useUi()
const comp = useCompanions()
const adv = useAdventure()

const loreOf = (id: string) => COMPANION_CHAINS.find((c) => c.companion === id)

interface TalkTopic { id: string; name: string }

/** 可谈的话题。likes/dislikes 就是这几个 id —— 谈对谈错,反应不同 */
const TALK_TOPICS: TalkTopic[] = [
  { id: 'sword', name: '论剑' },
  { id: 'dao', name: '问道' },
  { id: 'world', name: '谈世' },
  { id: 'past', name: '叙旧' },
  { id: 'loot', name: '说宝' }
]

/** 每个人最近一句对话(不落存,刷新即散 —— 它是「刚才说了什么」而非记录) */
const lastLines = ref<Record<string, string>>({})

/**
 * 交谈冷却的走针。冷却剩余量是「时刻 − 现在」的差,而 Vue 看不见时间流逝,
 * 所以每秒把 now 推一格,名单里的「静候 N 刻」才会自己往下走。
 * 只在本页挂载时走;离开即清,不占后台。
 */
const nowTick = useNowTick()

const companionRows = computed(() =>
  comp.seen
    .map((st) => {
      const def = companionDef(st.id)
      if (!def) return null
      const lore = loreOf(st.id)
      return {
        id: st.id,
        name: def.name,
        bondName: BOND_NAMES[def.bond],
        intro: def.intro,
        from: def.from,
        past: def.past,
        temperDesc: TEMPER_DESC[def.temper] ?? '',
        likes: def.likes,
        affinity: st.affinity,
        active: st.active,
        sharedOutings: st.sharedOutings,
        label: affinityLabel(st.affinity),
        following: comp.followingId === st.id,
        isLover: comp.loverId === st.id,
        canBond: def.bond === 'lover' && st.active && st.affinity >= AFFINITY_STEPS.kin,
        bondReason: canBondLover(def, st).reason,
        /** 距下次可谈的剩余毫秒(0 = 现在就能谈) */
        talkLeft: comp.talkReadyIn(st.id, nowTick.value),
        lastLine: lastLines.value[st.id] ?? '',
        // 个人线:走完的给一句他/她如今会说的话,没走完的只报进度,不剧透后两程
        // 进度用链自己的 id 去查,不靠「c_ 前缀换成 cc_」这种字符串戏法
        lore,
        loreDone: lore ? (adv.eventChains[lore.id] ?? 0) : 0
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    // 还在身边的排前面,其次按情谊高低
    .sort((a, b) => (Number(b.active) - Number(a.active)) || (b.affinity - a.affinity))
)

function doTalk(id: string, topic: string) {
  const r = comp.talk(id, topic)
  if (!r) return
  lastLines.value = { ...lastLines.value, [id]: `${r.line}${r.delta > 0 ? `(情谊 +${r.delta})` : r.delta < 0 ? `(情谊 ${r.delta})` : ''}` }
}

function doDepart(id: string) {
  const line = comp.depart(id)
  if (line) ui.toast(line, 'info')
}

/** 请谁随行:占唯一槽位,再请即换人(见 store 的 follow) */
function doFollow(id: string) {
  const r = comp.follow(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  const def = companionDef(id)
  const upkeep = def ? followBonus(def).upkeepPerHour.stone : 0
  ui.toast(upkeep > 0
    ? `${def?.name}与你同行 —— 每时耗灵石 ${upkeep}`
    : `${def?.name}与你同行`, 'good')
}

function doUnfollow() {
  comp.unfollow()
  ui.toast('就此独行', 'info')
}

/** 结为道侣:情谊到「生死与共」才行 —— 是身份,不是兑换 */
function doBond(id: string) {
  const r = comp.bondLover(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`你与${companionDef(id)?.name ?? '他'}从此结为道侣`, 'good')
}

// ---------- 同游者合籍:同修与三段合籍剧情 ----------

const pactInfo = computed(() => {
  const def = comp.lover
  if (!def) return null
  return {
    def,
    lore: pactLoreOf(def.id),
    seen: comp.pactLoreSeen,
    days: comp.pactDays,
    used: comp.pactUsedToday()
  }
})

function doSameCultivate() {
  const r = comp.sameCultivateWithLover()
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`同修一场:累计 ${comp.pactDays} 次 · 得修为 ${fmt(r.expGain)}`, 'good')
}

function doReadPactLore(index: number) {
  const l = pactInfo.value?.lore.find((x) => x.index === index)
  if (!l) return
  const r = comp.markPactLoreSeen(index)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  emit('read-lore', { title: l.title, text: l.text, closing: l.closing })
  if (r.expGain > 0) ui.toast(`得修为 ${fmt(r.expGain)}`, 'good')
}
</script>

<template>
  <!-- 友人:路上遇见的人(同游)。与「道侣」页各论各的 —— 那边是女神与战神名册 -->
  <section class="card text-xs text-ink/50">
    路上遇见的人。情谊<b class="text-ink/70">本身不转成任何属性</b>
    —— 交谈只解锁对话与际遇里的说法。
    <div class="mt-1 text-ink/40">
      要战力,得<b class="text-ink/70">请他随行</b>:同时只带一人,非道侣每时耗灵石维持;
      情谊至「生死与共」可结为道侣,道侣同行不耗盘缠,另有一份身份词条。
    </div>
    <div class="mt-1 text-ink/40">
      随行者还会在战斗里搭手:情谊越深,越<b class="text-ink/70">肯出手</b>(补一记 / 替你挡一次);
      但出手那一击的<b class="text-ink/70">轻重固定,与情谊无关</b>。
    </div>
    <div class="mt-1 text-ink/40">
      已遇见 {{ comp.met }} 人 · 仍在同行 {{ comp.active.length }} 人
      <template v-if="comp.following">· 随行:{{ comp.following.name }}</template>
      <template v-if="comp.lover">· 道侣:{{ comp.lover.name }}</template>
    </div>
  </section>

  <InkEmpty v-if="!comp.seen.length" text="尚未遇见任何人 —— 在各处历练,途中自有相逢。" class="card" />

  <div v-for="c in companionRows" :key="c.id" class="card"
       :class="[c.active ? '' : 'opacity-60', player.mentorId ? '' : '']"
       data-companion="1">
    <div class="flex items-start justify-between gap-2">
      <div class="flex min-w-0 items-start gap-2">
        <span class="art-avatar" :title="c.name">
          <img v-if="artOf('companion', c.id)" class="art-avatar-img"
               loading="lazy" decoding="async"
               :src="artOf('companion', c.id)!" :alt="c.name" />
          <template v-else>{{ c.name.slice(0, 1) }}</template>
        </span>
        <div class="min-w-0">
          <span class="text-sm" :class="c.active ? 'text-sunset-soft' : 'text-ink/60'">{{ c.name }}</span>
          <span class="ml-1 text-[10px] text-ink/40">{{ c.bondName }}</span>
          <span v-if="!c.active" class="ml-1 text-[10px] text-ink/35">· 已作别</span>
          <span v-if="c.isLover" class="ml-1 rounded bg-sunset/20 px-1 text-[10px] text-sunset-soft" data-lover="1">道侣</span>
          <span v-if="c.following" class="ml-1 rounded bg-breeze/15 px-1 text-[10px] text-breeze" data-following="1">随行中</span>
        </div>
      </div>
      <span class="shrink-0 text-[10px] text-ink/45">{{ c.label }}</span>
    </div>

    <div class="flex items-center gap-1.5">
      <div class="h-1.5 grow overflow-hidden rounded bg-hairline">
        <div class="bar-fill h-full bg-sunset/70" :style="{ width: c.affinity + '%' }" />
      </div>
      <span class="tabular text-[10px] text-sunset/80">{{ c.affinity }}</span>
    </div>

    <p class="text-[11px] leading-relaxed text-ink/55">{{ c.intro }}</p>
    <p class="text-[10px] leading-relaxed text-ink/40">{{ c.from }}</p>
    <p class="text-[10px] leading-relaxed text-sunset-soft/60">{{ c.temperDesc }}</p>
    <p v-if="c.past" class="border-l-2 border-hairline-strong pl-2 text-[10px] leading-relaxed text-ink/45">{{ c.past }}</p>

    <!-- 个人线:三段,走完给一句随行台词(不给属性 —— 情谊不转数值) -->
    <div v-if="c.lore" class="rounded border border-hairline/70 bg-canvas-card/30 px-2 py-1" data-companion-lore="1">
      <div class="flex items-center justify-between gap-1 text-[10px]">
        <span class="min-w-0 truncate text-ink/55">{{ c.lore.name }}</span>
        <span class="tnum shrink-0" :class="c.loreDone >= 3 ? 'text-sunset/80' : 'text-ink/35'">
          {{ Math.min(c.loreDone, 3) }}/3
        </span>
      </div>
      <p v-if="c.loreDone >= 3" class="mt-0.5 text-[10px] leading-relaxed text-sunset/70">
        {{ c.lore.closing }}
      </p>
      <p v-else class="mt-0.5 text-[10px] leading-relaxed text-ink/40">{{ c.lore.hint }}</p>
    </div>

    <!-- 同行过几次:这一行是「同路」这件事唯一的量化 -->
    <div class="flex flex-wrap gap-x-3 text-[10px] text-ink/40">
      <span>同行 {{ c.sharedOutings }} 次</span>
      <span>偏爱 {{ c.likes.join('、') }}</span>
    </div>

    <!-- 随行与道侣:随行是「带谁上路」的选择,加成来自身份而非好感度数值 -->
    <div v-if="c.active" class="space-y-1 border-t border-hairline pt-1.5">
      <div class="flex flex-wrap items-center gap-1.5">
        <button v-if="!c.following" class="btn btn-xs" @click="doFollow(c.id)" data-follow="1">请其随行</button>
        <button v-else class="btn btn-xs" @click="doUnfollow" data-unfollow="1">就此独行</button>
        <span v-if="c.following" class="text-[10px] text-ink/40">
          <template v-if="comp.upkeepPerHour > 0">每时耗灵石 {{ comp.upkeepPerHour }}</template>
          <template v-else>道侣同行,不耗盘缠</template>
          · 助战 {{ (assistChanceOf(c.affinity) * 100).toFixed(0) }}%
        </span>
      </div>
      <!-- 结为道侣:情谊到「生死与共」才给按 —— 门槛摆在这儿,不藏 -->
      <div v-if="!c.isLover" class="flex flex-wrap items-center gap-1.5">
        <button
          class="btn btn-xs"
          :class="c.canBond ? '' : 'opacity-40'"
          :disabled="!c.canBond"
          @click="doBond(c.id)"
          data-bond="1"
        >结为道侣</button>
        <span v-if="!c.canBond" class="text-[10px] text-ink/35">{{ c.bondReason }}</span>
      </div>

      <!-- 合籍:结契之后的同修与三段专属剧情(只给修为与故事,不加属性) -->
      <div v-if="c.isLover && pactInfo" class="space-y-1 rounded border border-sunset/30 bg-sunset/5 px-2 py-1"
           data-pact="1">
        <div class="flex items-center justify-between text-[10px]">
          <span class="text-ink/55">合籍 · 累计同修 {{ pactInfo.days }} 次</span>
          <span class="text-ink/35">每修一次耗 {{ LOVER_PACT_COST }} 灵石</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <button class="btn btn-xs"
                  :disabled="pactInfo.used || gnValue(res.spiritStone) < LOVER_PACT_COST"
                  @click="doSameCultivate" data-same-cultivate="1">
            {{ pactInfo.used ? '今日已同修' : '同修' }}
          </button>
          <span class="text-[10px] text-ink/35">同修 1 / 3 / 7 次各开一段</span>
        </div>
        <div class="flex flex-wrap gap-1">
          <button v-for="l in pactInfo.lore" :key="l.id" class="chip-ink !py-1 text-[10px]"
                  :class="pactInfo.seen > l.index ? 'text-sunset/80' : (pactInfo.days >= l.needPactDays && pactInfo.seen === l.index ? '' : 'opacity-45')"
                  :disabled="pactInfo.seen > l.index || pactInfo.days < l.needPactDays || pactInfo.seen !== l.index"
                  @click="doReadPactLore(l.index)" data-pact-lore="1">
            {{ pactInfo.seen > l.index ? '已读 · ' : '' }}{{ l.title }}
            <span class="text-ink/30">(同修 {{ l.needPactDays }})</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 交谈:反应由脾气决定,不是固定台词;谈过一次要静候一阵,才谈得出深浅 -->
    <div v-if="c.active" class="space-y-1 border-t border-hairline pt-1.5">
      <div class="flex items-center justify-between text-[10px] text-ink/40">
        <span>与他说话</span>
        <span v-if="c.talkLeft > 0" class="tnum">静候 {{ fmtDuration(c.talkLeft / 1000) }}</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="t in TALK_TOPICS" :key="t.id"
          class="chip-ink !py-1 text-[10px]"
          :disabled="c.talkLeft > 0"
          @click="doTalk(c.id, t.id)"
        >{{ t.name }}</button>
        <button class="ml-auto rounded border border-hairline-strong px-2 py-1 text-[10px] text-ink/45 active:opacity-60" @click="doDepart(c.id)">作别</button>
      </div>
      <p v-if="c.lastLine" class="text-[11px] leading-relaxed text-ink/60">{{ c.lastLine }}</p>
    </div>
  </div>
</template>
