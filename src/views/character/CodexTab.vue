<script setup lang="ts">
/**
 * 图鉴页签:成就 / 结局 / 敌人 / 法宝 / 奇缘 / 回响 / 风物 / 地脉 / 灵材谱 / 技艺。
 *
 * 全部「见过/未见过」派生自各 store 已有的照面记录(lore.enemies、endgame.artifacts、
 * eventChains、seenEchoEvents),本页只做聚合呈现 —— 不新增任何照面写入点。
 * 未解锁的一律剪影 + 问号:图鉴的乐趣在「还差几个格子」。
 *
 * 合并说明(IA 收敛):原先「图鉴」分散在两处 —— 人物页的 CodexTab(六节)与
 * PathView 的 codex 页签(灵材谱 / 百工技艺)。现合并为**唯一一处入口**:
 * 在既有六节之外并入那两节(并集),主页面「图鉴」即全。
 */
import { computed, ref } from 'vue'
import TabHub from '@/components/TabHub.vue'
import InkEmpty from '@/components/InkEmpty.vue'
import type { HubTab } from '@/components/tabHub'
import { useGame } from '@/stores/game'
import { useLore } from '@/stores/lore'
import { useEndgame } from '@/stores/endgame'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { ACHIEVEMENTS } from '@/data/achievements'
import { codexEnemies, codexArtifacts, codexChains, codexEchoes, codexEndings, codexTribulations, codexPets, habitatText } from '@/data/codex'
import { mapsDroppingItem } from '@/core/dropPool'
import { petPathsOf, petSourceDef } from '@/data/petSource'
import { artOf } from '@/data/art'
import { contentMotif } from '@/data/contentArt'
import { qualityByRank } from '@/data/qualities'
import { CRAFTS, MATERIALS } from '@/data/materials'
import { windLoreRows } from '@/data/windLore'
import { landmarkLoreRows } from '@/data/gridLandmarkLore'
import {
  materialRegionSources, tributeFurnaceUse, tributeScribePageRank, tributeUseLimit,
  TRIBUTE_SCRIBE_PAGE_NAMES
} from '@/data/regionTributes'
import { statLabel, statValueText } from '@/utils/statFormat'
import { fmt } from '@/utils/format'
import ContentMotif from '@/components/ContentMotif.vue'
import LandmarkAtlas from './LandmarkAtlas.vue'

const game = useGame()
const lore = useLore()
const eg = useEndgame()
const adv = useAdventure()
const player = usePlayer()
const res = useResources()

// ---------- 成就 ----------
const achvRows = computed(() => ACHIEVEMENTS.map((a) => {
  const cur = game.counters[a.counter] ?? 0
  const modsText = a.rewardMods
    ? Object.entries(a.rewardMods).map(([k, v]) => `${statLabel(k)} ${statValueText(k, v as number)}`).join(' · ')
    : ''
  return {
    ...a,
    unlocked: !!game.achieved[a.id],
    cur: Math.min(cur, a.target),
    rewardText: a.rewardStoneN ? `灵石 ×${a.rewardStoneN}` : modsText
  }
}))
const achvDone = computed(() => achvRows.value.filter((r) => r.unlocked).length)

// ---------- 结局 ----------
const endingRows = computed(() => codexEndings(game.endingsSeen))

// ---------- 敌人 ----------
const enemyRows = computed(() => codexEnemies(lore.enemies))
const enemySeen = computed(() => enemyRows.value.filter((r) => r.seen).length)

// ---------- 法宝 ----------
const artifactRows = computed(() => codexArtifacts(eg.artifacts))
const artifactOwned = computed(() => artifactRows.value.filter((r) => r.owned).length)

// ---------- 天劫 ----------
const tribRows = computed(() => codexTribulations(player.seenTribKinds, player.seenTribAugments))
const tribKindSeen = computed(() => tribRows.value.filter((r) => r.group === 'kind' && r.seen).length)
const tribKindTotal = computed(() => tribRows.value.filter((r) => r.group === 'kind').length)
const tribAugSeen = computed(() => tribRows.value.filter((r) => r.group === 'aug' && r.seen).length)
const tribAugTotal = computed(() => tribRows.value.filter((r) => r.group === 'aug').length)

// ---------- 奇缘 ----------
const chainRows = computed(() => codexChains(adv.eventChains))
const chainSeen = computed(() => chainRows.value.filter((r) => r.seen).length)

// ---------- 回响 ----------
const echoRows = computed(() => codexEchoes(adv.seenEchoEvents, adv.eventChains))
const echoSeen = computed(() => echoRows.value.filter((r) => r.seen).length)

// ---------- 风物志(通关地域后记住的地方余味) ----------
const windRows = computed(() => windLoreRows(adv.cleared))
const windSeen = computed(() => windRows.value.filter((r) => r.seen).length)

// ---------- 地脉册:通关地域后,六类地标才系成一处地方 ----------
//
// 与风物志同一解锁口径(adv.cleared);区别只在粒度:
// 风物是两段地方余味,地脉是六类地标的并置,让「同一座庙落在不同地域」可比。
const landmarkRows = computed(() => landmarkLoreRows(adv.cleared))
const landmarkSeen = computed(() => landmarkRows.value.filter((r) => r.seen).length)
const landmarkTributeSeen = computed(() => landmarkRows.value.reduce((n, r) => n + r.tributeCount, 0))
const landmarkTributeTotal = computed(() => landmarkRows.value.reduce((n, r) => n + r.tributes.length, 0))
const landmarkProgress = computed(() => Math.round((landmarkSeen.value / Math.max(1, landmarkRows.value.length)) * 100))
const landmarkFull = computed(() => landmarkRows.value.length > 0 && landmarkSeen.value === landmarkRows.value.length)
const nextLandmark = computed(() => landmarkRows.value.find((r) => !r.seen))
/** 全录纪念卷:只在 21/21 时开;只读,不写任何 store */
const landmarkAtlasOpen = ref(false)

// ---------- 灵材谱(自 PathView 并入) ----------
const materialRows = computed(() => MATERIALS.map((m) => {
  const e = lore.entryOf(m.id)
  const fuelLimit = tributeUseLimit(m.id)
  const fuelUsed = Math.min(fuelLimit, adv.tributeUses[m.id] ?? 0)
  const fuelUse = tributeFurnaceUse(m.id)
  const scribeRank = tributeScribePageRank(m.id)
  // 土贡账本两门共用;同味只可能属于一门,故同一 used 同时够用
  const scribeUsed = Math.min(fuelLimit, adv.tributeUses[m.id] ?? 0)
  // 来路:走 dropPool 的反向索引,和「真的含此物」的图对齐 —— 不另抄对照表
  return {
    id: m.id, name: m.name, rank: m.rank, stage: e.stage, seen: e.seen,
    produced: mapsDroppingItem(m.id).map((x) => x.name),
    regions: materialRegionSources(m.id),
    fuelUse,
    fuelLimit,
    fuelUsed,
    fuelLeft: Math.max(0, fuelLimit - fuelUsed),
    fuelNote: fuelUse === '炼丹' ? '代 1 株通用灵草' : fuelUse === '炼器' ? '代 1 枚矿石' : '',
    scribeRank,
    scribeUsed,
    scribeLeft: Math.max(0, fuelLimit - scribeUsed),
    scribePageName: scribeRank ? TRIBUTE_SCRIBE_PAGE_NAMES[scribeRank] : ''
  }
}))

/** 灵材谱顶部的只读小计:资格按「同味多产地各一次」累加,与实际入炉记账同一口径 */
const fuelStats = computed(() => {
  let limit = 0
  let used = 0
  for (const m of materialRows.value) {
    if (!m.fuelUse) continue
    limit += m.fuelLimit
    used += m.fuelUsed
  }
  return { limit, used, left: Math.max(0, limit - used) }
})

/** 抄经代纸的同类小计:3 类残页 × 3 处产地 = 9 次 */
const scribeStats = computed(() => {
  let limit = 0
  let used = 0
  for (const m of materialRows.value) {
    if (!m.scribeRank) continue
    limit += m.fuelLimit
    used += m.scribeUsed
  }
  return { limit, used, left: Math.max(0, limit - used) }
})

// ---------- 技艺(自 PathView 并入) ----------
const craftRows = computed(() => CRAFTS.map((c) => ({
  id: c.id, name: c.name, desc: c.desc, effect: c.effect, level: lore.craftLevel(c.id), maxLevel: c.maxLevel
})))

// ---------- 灵兽册(参照参考游戏 LingShouTuJianPanel) ----------
// 与法宝册同一口径:收得即入册,未收只给剪影。数据取自 player.ownedPetIds(收得写入点见 petGain)。
const petRows = computed(() => codexPets(player.ownedPetIds))
const petOwned = computed(() => petRows.value.filter((r) => r.owned).length)

/** 灵兽来路(供 UI 逐条列出):与 PetPanel 同一出口,不在图鉴里另抄一份 */
function petPathsFor(id: string) {
  return petPathsOf(id).map((p) => ({ ...p, meta: petSourceDef(p.source) }))
}

/** 未收得只给「哪几条路」,不展开细节 —— 细节里常带兽名,留给收得之后 */
function petSourceHint(id: string): string {
  const names = [...new Set(petPathsOf(id).map((p) => petSourceDef(p.source).name))]
  return names.length ? names.join(' / ') : '来路不明'
}

// ---------- 本册筛选:按名检索 + 只看未集 ----------
//
// 图鉴分册多、列表长,参照参考游戏的图鉴筛选补一条「就地找」的路。
// 只过滤当前视图,不动 store 与收集口径;未收集项按真名可检索,但行内仍只显示「？？？」,
// 检索不会把未收集的真名提前说破。
const q = ref('')
const onlyMissing = ref(false)
const filterActive = computed(() => q.value.trim() !== '' || onlyMissing.value)

function pick<T>(rows: T[], nameOf: (r: T) => string, missing: (r: T) => boolean): T[] {
  const needle = q.value.trim().toLowerCase()
  return rows.filter((r) => {
    if (onlyMissing.value && !missing(r)) return false
    return !needle || nameOf(r).toLowerCase().includes(needle)
  })
}

const petView = computed(() => pick(petRows.value, (p) => p.name, (p) => !p.owned))
const achvView = computed(() => pick(achvRows.value, (r) => r.name, (r) => !r.unlocked))
const endingView = computed(() => pick(endingRows.value, (e) => e.name, (e) => !e.seen))
const enemyView = computed(() => pick(enemyRows.value, (e) => e.name, (e) => !e.seen))
const artifactView = computed(() => pick(artifactRows.value, (a) => a.name, (a) => !a.owned))
const tribView = computed(() => pick(tribRows.value, (t) => t.name, (t) => !t.seen))
const chainView = computed(() => pick(chainRows.value, (c) => c.name, (c) => !c.seen))
const echoView = computed(() => pick(echoRows.value, (ev) => ev.title, (ev) => !ev.seen))
const windView = computed(() => pick(windRows.value, (w) => w.title, (w) => !w.seen))
const landmarkView = computed(() => pick(landmarkRows.value, (r) => r.regionName, (r) => !r.seen))
const materialView = computed(() => pick(materialRows.value, (m) => m.name, (m) => m.stage === 0))
const craftView = computed(() => pick(craftRows.value, (c) => c.name, (c) => c.level === 0))

/** 当前分册筛后条数(筛选条上的即时回执) */
function shownCount(key: string): number {
  switch (key) {
    case 'pet': return petView.value.length
    case 'achv': return achvView.value.length
    case 'ending': return endingView.value.length
    case 'enemy': return enemyView.value.length
    case 'artifact': return artifactView.value.length
    case 'trib': return tribView.value.length
    case 'chain': return chainView.value.length
    case 'echo': return echoView.value.length
    case 'wind': return windView.value.length
    case 'landmark': return landmarkView.value.length
    case 'material': return materialView.value.length
    default: return craftView.value.length
  }
}

// ---------- 分册页签(参照参考游戏的「分册」范式) ----------
//
// 由静态常量改为 computed:每册标签后带本册收集进度 —— 「还差几个格子」这件事
// 不必点进去才知道。口径一律取上面已算好的 seen/total,不新增第二套计数。
// 分册顺序:灵兽 / 法宝 / 敌人 / 结局 / 奇缘 / 成就(参考游戏的三册位),其余既有各节顺次保留。
const TABS = computed<HubTab[]>(() => [
  { key: 'pet', label: `灵兽 ${petOwned.value}/${petRows.value.length}` },
  { key: 'artifact', label: `法宝 ${artifactOwned.value}/${artifactRows.value.length}` },
  { key: 'enemy', label: `敌人 ${enemySeen.value}/${enemyRows.value.length}` },
  { key: 'ending', label: `结局 ${endingRows.value.filter((e) => e.seen).length}/${endingRows.value.length}` },
  { key: 'chain', label: `奇缘 ${chainSeen.value}/${chainRows.value.length}` },
  { key: 'achv', label: `成就 ${achvDone.value}/${achvRows.value.length}` },
  { key: 'echo', label: `回响 ${echoSeen.value}/${echoRows.value.length}` },
  { key: 'wind', label: `风物 ${windSeen.value}/${windRows.value.length}` },
  { key: 'landmark', label: `地脉 ${landmarkSeen.value}/${landmarkRows.value.length}` },
  { key: 'trib', label: `天劫 ${tribKindSeen.value + tribAugSeen.value}/${tribKindTotal.value + tribAugTotal.value}` },
  { key: 'material', label: `灵材 ${materialRows.value.filter((m) => m.stage > 0).length}/${materialRows.value.length}` },
  { key: 'craft', label: `技艺 ${craftRows.value.filter((c) => c.level > 0).length}/${craftRows.value.length}` }
])
</script>

<template>
  <TabHub :tabs="TABS">
    <template #default="{ active }">
      <div class="space-y-3">
        <!-- 本册筛选:按名检索 + 只看未集(只影响当前呈现,不改收集口径) -->
        <section class="card flex flex-wrap items-center gap-1.5 py-2" data-codex-filter>
          <input
            v-model="q"
            type="search"
            class="min-w-0 flex-1 rounded border border-hairline-strong bg-canvas/60 px-2 py-1 text-xs text-ink outline-none placeholder:text-ink/30 focus:border-sunset/60"
            placeholder="按名检索本册"
            aria-label="按名检索本册"
          />
          <button
            class="btn btn-sm shrink-0"
            :class="onlyMissing && 'btn-primary'"
            :aria-pressed="onlyMissing"
            @click="onlyMissing = !onlyMissing"
          >只看未集</button>
          <span v-if="filterActive" class="tnum shrink-0 text-[10px] text-ink/40">{{ shownCount(active) }} 条</span>
        </section>
        <!-- 灵兽册(参照参考游戏 LingShouTuJianPanel):收得即入册,未收只给剪影 -->
        <template v-if="active === 'pet'">
          <section class="card text-xs text-ink/50">收得 {{ petOwned }} / {{ petRows.length }} 只。灵兽由机缘孕化而来,收得即入册;未得只见剪影。</section>
          <div
            v-for="p in petView" :key="p.id"
            class="card"
            :class="!p.owned && 'opacity-45'"
            :data-pet="p.id"
          >
            <div class="flex items-center justify-between">
              <span class="flex min-w-0 items-center gap-1.5">
                <img
                  v-if="artOf('pet', p.id)"
                  class="h-6 w-6 shrink-0 rounded object-cover"
                  loading="lazy" decoding="async"
                  :class="!p.owned && 'select-none blur-[3px] brightness-50'"
                  :src="artOf('pet', p.id)!" :alt="p.owned ? p.name : '？？？'"
                />
                <span class="min-w-0 truncate text-sm" :class="p.owned ? 'text-bronze-bright' : 'text-ink/30'">{{ p.owned ? p.name : '？？？' }}</span>
              </span>
              <span class="text-[10px]" :style="{ color: p.owned ? qualityByRank(p.quality).color : '#6b7280' }">{{ p.owned ? `${p.quality} 品` : '未收' }}</span>
            </div>
            <div class="text-xs text-ink/50">{{ p.owned ? p.desc : '剪影未显 —— 由机缘孕化而来。' }}</div>
            <!-- 来路:收得后列全细节;未收只给「哪几条路」,不提前把兽名说破 -->
            <div class="space-y-0.5 border-t border-hairline pt-1 text-[10px]" :data-pet-source="p.id">
              <div class="text-ink/40">来路</div>
              <template v-if="p.owned">
                <div v-for="(path, i) in petPathsFor(p.id)" :key="i" class="flex items-start gap-1.5 leading-relaxed">
                  <span class="shrink-0 rounded bg-hairline px-1 text-sunset/80">{{ path.meta.glyph }}</span>
                  <span class="text-ink/50">
                    {{ path.meta.name }}
                    <span class="text-ink/35">· {{ path.detail }}</span>
                    <span v-if="path.reqMajor" class="text-ink/30">(需 {{ path.reqMajor + 1 }} 大境界)</span>
                  </span>
                </div>
              </template>
              <div v-else class="text-ink/30">可能来路:{{ petSourceHint(p.id) }}</div>
            </div>
          </div>
        </template>

        <!-- 成就 -->
        <template v-else-if="active === 'achv'">
          <section class="card text-xs text-ink/50">达成 {{ achvDone }} / {{ achvRows.length }}。词条奖励常驻,灵石奖励即时入账。</section>
          <div
            v-for="r in achvView" :key="r.id"
            class="card"
            :class="!r.unlocked && 'opacity-60'"
            :data-achv="r.id"
          >
            <div class="flex items-center justify-between">
              <span class="text-sm" :class="r.unlocked ? 'text-bronze-bright' : 'text-ink/60'">{{ r.unlocked ? '✦' : '·' }} {{ r.name }}</span>
              <span class="text-[10px] text-ink/40">{{ r.unlocked ? '已达成' : `${r.cur} / ${r.target}` }}</span>
            </div>
            <div class="text-xs text-ink/50">{{ r.desc }}</div>
            <div v-if="!r.unlocked" class="h-0.5 rounded bg-void-600"><div class="h-0.5 rounded bg-bronze/70" :style="{ width: `${Math.min(100, (r.cur / r.target) * 100)}%` }" /></div>
            <div class="text-[10px] text-bronze/80">奖励:{{ r.rewardText }}</div>
          </div>
        </template>

        <!-- 结局 -->
        <template v-else-if="active === 'ending'">
          <section class="card text-xs text-ink/50">结局由道途与积累派生,在一世总结里现形。见过 {{ endingRows.filter(e => e.seen).length }} / {{ endingRows.length }} 种收束。</section>
          <div
            v-for="e in endingView" :key="e.id"
            class="card flex items-center justify-between"
            :class="!e.seen && 'opacity-50'"
            :data-ending="e.id"
          >
            <span class="text-base tracking-[0.4em]" :class="e.seen ? 'text-bronze-bright' : 'text-ink/30'">{{ e.seen ? e.seal : '？？' }}</span>
            <span class="text-xs text-ink/50">{{ e.seen ? e.name : '尚未走到这一步' }}</span>
          </div>
          <!-- 最近一世:总结也是图鉴的一格 -->
          <section v-if="game.lastSummary" class="card" data-block="last-summary">
            <div class="text-sm text-bronze-bright">最近一世 · 第 {{ game.lastSummary.life }} 世</div>
            <div class="text-xs text-ink/50">{{ game.lastSummary.realmName }} · 历时 {{ game.lastSummary.days }} 日 · {{ game.lastSummary.highlight }}</div>
          </section>
        </template>

        <!-- 敌人 -->
        <template v-else-if="active === 'enemy'">
          <section class="card text-xs text-ink/50">照面 {{ enemySeen }} / {{ enemyRows.length }}。交过手才入册;认知越深,记得越牢。</section>
          <div class="grid grid-cols-3 gap-2">
            <div
              v-for="e in enemyView" :key="e.id"
              class="card flex flex-col items-center gap-0.5 py-2 text-center"
              :class="!e.seen && 'opacity-45'"
              :data-enemy="e.id"
            >
              <!-- 未见过:用同一张图压暗打糊当剪影,比一个问号更像「册子里有它」 -->
              <img v-if="artOf('enemy', e.id)" class="h-10 w-10 rounded object-cover" loading="lazy" decoding="async"
                   :class="!e.seen && 'select-none blur-[4px] brightness-50'"
                   :src="artOf('enemy', e.id)!" :alt="e.seen ? e.name : '？？？'" />
              <span v-else class="text-xl leading-none" :class="!e.seen && 'select-none blur-[3px]'">{{ e.seen ? e.icon : '❓' }}</span>
              <span class="text-[10px]" :class="e.seen ? 'text-ink/70' : 'text-ink/30'">{{ e.seen ? e.name : '？？？' }}</span>
              <span v-if="e.isBoss && e.seen" class="text-[9px] text-red-300/80">守关</span>
              <span v-else-if="e.seen" class="text-[9px] text-ink/35">{{ ['照面', '见过', '认得', '知根'][e.stage] }}</span>
              <!-- 何处遇:未照面也写来路 —— 寻敌比认名更急 -->
              <span class="text-[9px] text-ink/30" :data-enemy-habitat="e.id">何处 {{ habitatText(e.habitats) }}</span>
            </div>
          </div>
        </template>

        <!-- 法宝 -->
        <template v-else-if="active === 'artifact'">
          <section class="card text-xs text-ink/50">得手 {{ artifactOwned }} / {{ artifactRows.length }}。法宝从首领身上夺得,夺得即入册。</section>
          <div
            v-for="a in artifactView" :key="a.id"
            class="card"
            :class="!a.owned && 'opacity-45'"
            :data-artifact="a.id"
          >
            <div class="flex items-center justify-between">
              <span class="flex min-w-0 items-center gap-1.5">
                <!-- 未得:同一枚纹样压暗打糊当剪影,与「敌人」一节的未见图同一纪律 -->
                <span
                  v-if="contentMotif('artifact', a.id)"
                  class="grid h-6 w-6 shrink-0 place-items-center rounded border border-void-600 bg-void-800/60"
                  :class="!a.owned && 'select-none blur-[3px]'"
                  :style="{ color: a.owned ? qualityByRank(a.quality).color : '#6b7280' }"
                >
                  <ContentMotif :name="contentMotif('artifact', a.id)!" :size="16" />
                </span>
                <span class="min-w-0 truncate text-sm" :class="a.owned ? 'text-bronze-bright' : 'text-ink/30'">{{ a.owned ? a.name : '？？？' }}</span>
              </span>
              <span class="text-[10px] text-ink/40">{{ a.owned ? `${a.quality} 品` : '未得' }}</span>
            </div>
            <div class="text-xs text-ink/50">{{ a.owned ? a.desc : '剪影未显 —— 去首领身上找。' }}</div>
          </div>
        </template>

        <!-- 天劫:劫型 + 劫种附加层,引过 / 撞见过即入册(跨世保留) -->
        <template v-else-if="active === 'trib'">
          <section class="card text-xs text-ink/50">
            劫型 {{ tribKindSeen }} / {{ tribKindTotal }} · 劫种 {{ tribAugSeen }} / {{ tribAugTotal }}。引过什么劫、撞见过什么劫种,都会留册。
          </section>
          <div
            v-for="t in tribView" :key="`${t.group}-${t.id}`"
            class="card"
            :class="!t.seen && 'opacity-45'"
            :data-trib="`${t.group}-${t.id}`"
          >
            <div class="flex items-center justify-between">
              <span class="text-sm" :class="t.seen ? 'text-bronze-bright' : 'text-ink/30'">{{ t.seen ? t.name : '？？？' }}</span>
              <span class="text-[10px] text-ink/40">{{ t.group === 'kind' ? '劫型' : '劫种' }}</span>
            </div>
            <div class="text-xs text-ink/50">{{ t.seen ? t.desc : '尚未引动此劫。' }}</div>
          </div>
        </template>

        <!-- 奇缘 -->
        <template v-else-if="active === 'chain'">
          <section class="card text-xs text-ink/50">照面 {{ chainSeen }} / {{ chainRows.length }} 条链。缘分跨世保留,走到哪程都记着。</section>
          <div
            v-for="c in chainView" :key="c.id"
            class="card"
            :class="!c.seen && 'opacity-45'"
            :data-chain="c.id"
          >
            <div class="flex items-center justify-between">
              <span class="text-sm" :class="c.seen ? 'text-bronze-bright' : 'text-ink/30'">{{ c.seen ? c.name : '？？？' }}</span>
              <span class="text-[10px]" :class="c.done ? 'text-emerald-300/80' : 'text-ink/40'">{{ c.done ? '已走完' : c.seen ? `${c.stage} / ${c.total} 程` : '未起头' }}</span>
            </div>
            <div class="text-xs text-ink/50">{{ c.seen ? c.hint : '有一段缘分,还没开始。' }}</div>
            <div v-if="c.seen && !c.done" class="flex gap-0.5">
              <span v-for="i in c.total" :key="i" class="h-1 w-4 rounded" :class="i <= c.stage ? 'bg-bronze/80' : 'bg-void-600'" />
            </div>
          </div>
        </template>

        <!-- 回响 -->
        <template v-else-if="active === 'echo'">
          <section class="card text-xs text-ink/50">链走完,世界改变 —— 回响才入池。见过 {{ echoSeen }} / {{ echoRows.length }} 场。</section>
          <div
            v-for="ev in echoView" :key="ev.id"
            class="card"
            :class="!ev.seen && 'opacity-45'"
            :data-echo="ev.id"
          >
            <div class="flex items-center justify-between">
              <span class="text-sm" :class="ev.seen ? 'text-bronze-bright' : 'text-ink/30'">{{ ev.seen ? ev.title : '？？？' }}</span>
              <span class="text-[10px] text-ink/40">{{ ev.chainDone ? `「${ev.chainName}」已走完` : `须走完「${ev.chainName}」` }}</span>
            </div>
            <div class="text-xs text-ink/50">{{ ev.seen ? ev.text : '世界还没有变到这一步。' }}</div>
          </div>
        </template>

        <!-- 风物志:通关地域后才记得住的地方余味 -->
        <template v-else-if="active === 'wind'">
          <section class="card text-xs text-ink/50">
            亲历 {{ windSeen }} / {{ windRows.length }}。通关一处地域,才会记下那里的山、水、人与旧俗；只是路过,还看不见。
          </section>
          <div
            v-for="w in windView" :key="w.id"
            class="card"
            :class="!w.seen && 'opacity-45'"
            :data-wind-lore="w.id"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="min-w-0 truncate text-sm" :class="w.seen ? 'text-bronze-bright' : 'text-ink/30'">
                {{ w.seen ? w.title : '未记之风物' }}
              </span>
              <span class="shrink-0 rounded border border-hairline px-1.5 py-px text-[10px] text-ink/40">
                {{ w.regionName }} · {{ w.kind }}
              </span>
            </div>
            <div class="text-xs leading-relaxed" :class="w.seen ? 'text-ink/50' : 'text-ink/30'">
              {{ w.seen ? w.text : `通关「${w.regionName}」后，才会记下这里的风物。` }}
            </div>
          </div>
        </template>

        <!-- 地脉册:通关地域后,六类地标才系成一处地方 -->
        <template v-else-if="active === 'landmark'">
          <section
            class="card text-xs text-ink/50"
            :class="landmarkFull ? 'border-bronze/60 bg-bronze/5' : ''"
            data-landmark-summary
          >
            <div class="flex items-baseline justify-between gap-2">
              <span>亲历 {{ landmarkSeen }} / {{ landmarkRows.length }} 处地脉</span>
              <span class="shrink-0 text-[10px] text-ink/40">土贡 {{ landmarkTributeSeen }} / {{ landmarkTributeTotal }}</span>
            </div>
            <div class="mt-1.5 h-0.5 overflow-hidden rounded-full bg-void-600" role="progressbar" aria-label="地脉收录进度" :aria-valuenow="landmarkProgress" aria-valuemin="0" aria-valuemax="100">
              <div class="h-0.5 rounded-full bg-bronze/70 transition-[width] duration-300" :style="{ width: `${landmarkProgress}%` }" />
            </div>
            <div class="mt-1.5 text-[11px] leading-relaxed text-ink/40">
              <template v-if="nextLandmark">下一处未至：{{ nextLandmark.regionName }} · 第 {{ nextLandmark.chapter }} 章。通关后六类地标、两味土贡与地脉人物一并入册。</template>
              <template v-else>二十一处地脉已全录，土贡与地脉人物也尽在册中。支线与名场不记。</template>
            </div>
            <div
              v-if="landmarkFull"
              class="mt-1.5 inline-flex items-center rounded border border-bronze/50 bg-bronze/10 px-1.5 py-0.5 text-[10px] text-bronze-bright"
              data-landmark-complete="1"
            >
              地脉全录 · 二十一处
            </div>
            <div
              v-if="landmarkFull"
              class="mt-1.5 text-[10px] leading-relaxed text-bronze-bright/80"
              data-landmark-title="1"
            >
              称号「地脉全录」已入称号图鉴，可在「称号」页佩戴；不增属性，只记你走过。
            </div>
            <button
              v-if="landmarkFull"
              class="btn btn-sm mt-2"
              data-landmark-atlas-open="1"
              @click="landmarkAtlasOpen = true"
            >
              展卷 · 地脉全录
            </button>
          </section>
          <div
            v-for="r in landmarkView" :key="r.regionId"
            class="card"
            :class="!r.seen && 'border-dashed'"
            :data-landmark-book="r.regionId"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="min-w-0 truncate text-sm" :class="r.seen ? 'text-bronze-bright' : 'text-ink/50'">
                {{ r.regionName }}
              </span>
              <span class="shrink-0 rounded border border-hairline px-1.5 py-px text-[10px] text-ink/40">
                第 {{ r.chapter }} 章 · {{ r.seen ? `${r.seenCount}/6 已录` : '未至' }}
              </span>
            </div>
            <div v-if="r.seen" class="space-y-1.5">
              <div
                v-for="line in r.lines" :key="line.type"
                class="flex items-start gap-2"
                :data-landmark-line="line.type"
              >
                <span class="w-[3.2rem] shrink-0 rounded bg-hairline/60 px-1 text-center text-[10px] leading-4 text-sunset-soft">{{ line.name }}</span>
                <span class="text-[11px] leading-relaxed text-ink/55">{{ line.text }}</span>
              </div>
              <div v-if="r.tributes.length" class="mt-2 border-t border-hairline/60 pt-1.5" data-landmark-tributes>
                <div class="text-[10px] text-bronze-bright/80">土贡</div>
                <div class="mt-1 grid gap-1 sm:grid-cols-2">
                  <div
                    v-for="t in r.tributes" :key="t.id"
                    class="rounded bg-hairline/30 px-1.5 py-1"
                    :data-landmark-tribute="t.id"
                  >
                    <div class="flex items-baseline justify-between gap-2">
                      <span class="text-[10px] text-sunset-soft">{{ t.name }}</span>
                      <span class="shrink-0 text-[9px] text-ink/35">{{ t.rank }} 品 · {{ t.use }}</span>
                    </div>
                    <div class="mt-0.5 text-[10px] leading-relaxed text-ink/45">{{ t.note }}</div>
                  </div>
                </div>
              </div>
              <div v-if="r.keeper" class="mt-2 border-t border-hairline/60 pt-1.5" data-landmark-keeper>
                <div class="text-[10px] text-bronze-bright/80">地脉人物</div>
                <div class="mt-1 flex items-baseline gap-2">
                  <span class="text-[11px] text-sunset-soft">{{ r.keeper.name }}</span>
                  <span class="text-[9px] text-ink/35">{{ r.keeper.role }}</span>
                </div>
                <p class="mt-0.5 text-[10px] leading-relaxed text-ink/45">{{ r.keeper.line }}</p>
              </div>
            </div>
            <div v-else class="space-y-1.5">
              <div class="grid grid-cols-3 gap-1.5">
                <span
                  v-for="line in r.lines" :key="line.type"
                  class="rounded border border-dashed border-hairline py-1 text-center text-[10px] text-ink/25"
                  :data-landmark-line="line.type"
                >未录</span>
              </div>
              <div class="text-[11px] leading-relaxed text-ink/30">
                通关「{{ r.regionName }}」后，六类地标的风土才会记在这里。
              </div>
            </div>
          </div>
        </template>

        <!-- 灵材谱(自 PathView 并入) -->
        <template v-else-if="active === 'material'">
          <section class="card">
            <div class="text-xs text-bronze-bright">灵材谱(见过 → 认得 → 通途)</div>
            <div class="text-[10px] text-ink/40">认知不靠点按钮获得 —— 照面记「见过」,照面够多记「认得」,用过了才「通途」。失败反而记更牢。</div>
            <div v-if="fuelStats.limit" class="mt-1 rounded-sm border border-breeze/15 bg-breeze/[0.04] px-1.5 py-1 text-[10px] text-breeze/65" data-material-fuel-stats>
              土贡入炉小志 · 可入炉资格 {{ fuelStats.limit }} 次 · 已用 {{ fuelStats.used }} 次 · 余 {{ fuelStats.left }} 次
            </div>
            <div v-if="scribeStats.limit" class="mt-1 rounded-sm border border-sunset/15 bg-sunset/[0.04] px-1.5 py-1 text-[10px] text-sunset-soft/75" data-material-scribe-stats>
              土贡代纸小志 · 可代纸资格 {{ scribeStats.limit }} 次 · 已用 {{ scribeStats.used }} 次 · 余 {{ scribeStats.left }} 次
            </div>
            <div v-for="m in materialView" :key="m.id" class="border-b border-void-700/40 py-0.5 last:border-0">
              <div class="flex items-center justify-between text-[11px]">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span
                    v-if="contentMotif('material', m.id)"
                    class="grid h-5 w-5 shrink-0 place-items-center rounded border border-void-600 bg-void-800/60"
                    :class="m.stage === 0 && 'select-none blur-[2px]'"
                    :style="{ color: m.stage > 0 ? qualityByRank(m.rank ?? 1).color : '#6b7280' }"
                  >
                    <ContentMotif :name="contentMotif('material', m.id)!" :size="14" />
                  </span>
                  <span class="min-w-0 truncate" :class="m.stage > 0 ? 'text-ink/70' : 'text-ink/30'">
                    {{ m.stage > 0 ? m.name : `未识之材(${m.rank} 阶)` }}
                  </span>
                </span>
                <span class="text-ink/40">
                  {{ ['未见', '见过', '认得', '通途'][m.stage] }} · 照面 {{ m.seen }}
                </span>
              </div>
              <!-- 来路:反向索引点出「产于 某图」;查不到就如实写,不瞎指一处 -->
              <div class="text-[10px] text-ink/35">
                {{ m.produced.length ? `产于 ${m.produced.join(' / ')}` : '非地图所出' }}
              </div>
              <div v-if="m.regions.length && !m.fuelUse && !m.scribeRank" class="text-[10px] text-ink/30" :data-material-source="m.id">
                土贡产地 · {{ m.regions.join(' / ') }}
              </div>
              <!-- 可入炉土贡:只读小志,产地/门类/余次都在一处;抄经与签名不进两座炉 -->
              <div
                v-if="m.fuelUse"
                class="mt-1 rounded-sm border border-breeze/15 bg-breeze/[0.04] px-1.5 py-1"
                :data-material-fuel="m.id"
                :data-material-fuel-left="m.fuelLeft"
                :data-material-source="m.id"
              >
                <div class="flex items-baseline justify-between gap-2 text-[10px]">
                  <span class="text-breeze/80">土贡入炉小志 · {{ m.fuelUse }}门</span>
                  <span class="shrink-0 tabular-nums text-ink/45">
                    已用 {{ m.fuelUsed }}/{{ m.fuelLimit }} ·
                    <template v-if="m.fuelLeft > 0">余 {{ m.fuelLeft }}</template>
                    <template v-else>已用尽</template>
                  </span>
                </div>
                <div class="mt-0.5 text-[10px] leading-relaxed text-ink/40">
                  {{ m.regions.length ? `土贡产地 · ${m.regions.join(' / ')}。` : '' }}{{ m.fuelNote }}；每炉耗 1 件，转世重记。
                </div>
              </div>
              <!-- 抄经土贡:代对应阶残页一张;与丹炉器炉分门,不混算 -->
              <div
                v-if="m.scribeRank"
                class="mt-1 rounded-sm border border-sunset/15 bg-sunset/[0.04] px-1.5 py-1"
                :data-material-scribe="m.id"
                :data-material-scribe-left="m.scribeLeft"
                :data-material-source="m.id"
              >
                <div class="flex items-baseline justify-between gap-2 text-[10px]">
                  <span class="text-sunset-soft/85">土贡代纸小志 · 抄经门</span>
                  <span class="shrink-0 tabular-nums text-ink/45">
                    已用 {{ m.scribeUsed }}/{{ m.fuelLimit }} ·
                    <template v-if="m.scribeLeft > 0">余 {{ m.scribeLeft }}</template>
                    <template v-else>已用尽</template>
                  </span>
                </div>
                <div class="mt-0.5 text-[10px] leading-relaxed text-ink/40">
                  {{ m.regions.length ? `土贡产地 · ${m.regions.join(' / ')}。` : '' }}代 1 张{{ m.scribePageName }}；每抄 1 张耗 1 件，转世重记。
                </div>
              </div>
              <!-- 签名土贡:混元天晶本身就是落签料,不再叠“代朱”折扣 -->
              <div v-else-if="m.id === 'm_hunyuan_crystal' && m.regions.length" class="mt-1 rounded-sm border border-hairline px-1.5 py-1 text-[10px] leading-relaxed text-ink/35" data-material-sign="1">
                土贡原用 · 落签天晶；混元天晶本身就是落签料，不另开代朱，不重复记账。
              </div>
            </div>
          </section>
          <p class="text-center text-[10px] text-ink/40">悟道点 {{ fmt(res.wudao) }} · 认知跨世不灭</p>
        </template>

        <!-- 技艺(自 PathView 并入) -->
        <template v-else>
          <section class="card">
            <div class="text-xs text-bronze-bright">百工技艺</div>
            <div v-for="c in craftView" :key="c.id" class="border-b border-void-600/40 py-1 last:border-0">
              <div class="flex justify-between text-[11px] text-ink/60">
                <span>{{ c.name }}<small class="ml-1 text-ink/40">{{ c.desc }}</small></span>
                <span>{{ c.level }}/{{ c.maxLevel }}</span>
              </div>
              <div class="text-[10px] text-ink/40">{{ c.effect }}</div>
            </div>
          </section>
          <p class="text-center text-[10px] text-ink/40">认知跨世不灭</p>
        </template>

        <!-- 地脉全录:21/21 后从摘要展卷,只读纪念页 -->
        <LandmarkAtlas v-if="landmarkFull && landmarkAtlasOpen" @close="landmarkAtlasOpen = false" />

        <!-- 筛选后一条不剩:给一句为什么,而不是只剩标题 -->
        <InkEmpty
          v-if="filterActive && shownCount(active) === 0"
          text="本册没有匹配的条目 —— 换个词,或关掉「只看未集」。"
        />
      </div>
    </template>
  </TabHub>
</template>
