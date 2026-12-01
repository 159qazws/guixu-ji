<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { fmt, fmtDuration, pct } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import { useSmoothNumber } from '@/composables/useSmoothNumber'
import { materialDef } from '@/data/materials'
import { pillDef } from '@/data/pills'
import { gemDef } from '@/data/gems'
import { qualityByRank } from '@/data/qualities'
import { mapById } from '@/data/tables/maps'
import { rewardedSupported, showRewardedVideo } from '@/core/ads'
import { grantOfflineBonus } from '@/core/offline'

const ui = useUi()

function close() { ui.offlineSummary = null }

// 激励视频:只认「完整看完」(showRewardedVideo 内部已判 res.isEnded)。
// 看完把本趟离线产出再加一倍补发,按钮随即锁死,杜绝重复领取。
const rewardedOn = rewardedSupported()
const claiming = ref(false)
const claimed = ref(false)

async function claimBonus() {
  if (claiming.value || claimed.value) return
  const s = ui.offlineSummary
  if (!s) return
  claiming.value = true
  const ok = await showRewardedVideo()
  claiming.value = false
  if (!ok) {
    ui.toast('需看完广告才可翻倍', 'info')
    return
  }
  grantOfflineBonus(s)
  claimed.value = true
  ui.toast('离线收益已翻倍补发', 'good')
}

// 归来的数字从 0 滚到实数:让「这一趟收获多少」被看见,而不是一下砸在脸上
const sExp = useSmoothNumber(computed(() => {
  const e = ui.offlineSummary?.exp
  return e ? e.m * 10 ** e.e : 0
}), { rate: 0.06, immediate: false, jumpAbove: 1e12 })
const sStone = useSmoothNumber(computed(() => {
  const g = ui.offlineSummary?.stone
  return g ? g.m * 10 ** g.e : 0
}), { rate: 0.08, immediate: false, jumpAbove: 1e12 })
const sQi = useSmoothNumber(computed(() => ui.offlineSummary?.qi ?? 0), { rate: 0.1, immediate: false, jumpAbove: 1e12 })
const sAge = useSmoothNumber(computed(() => ui.offlineSummary?.ageYears ?? 0), { rate: 0.12, immediate: false, jumpAbove: 1e6 })
// 按层结算挂机(§10.3):打怪所得修为与金币与闭关修为分列,让「打了一趟」看得见
const sBattleExp = useSmoothNumber(computed(() => {
  const e = ui.offlineSummary?.battleExp
  return e ? e.m * 10 ** e.e : 0
}), { rate: 0.06, immediate: false, jumpAbove: 1e12 })
const sCoin = useSmoothNumber(computed(() => ui.offlineSummary?.coin ?? 0), { rate: 0.08, immediate: false, jumpAbove: 1e12 })

/** 是否走了「按层挂机结算」(有地图名即视为成立) */
const onMapField = computed(() => !!ui.offlineSummary?.mapName)

/**
 * 折算每时:累计数字之外再给一条「单位时间产出」。
 *
 * 只按承载时长(cappedSeconds)折算 —— 超出洞府承载的部分本就没进账,
 * 若用真实离线时长去除,会把速率说低,反倒误导「挂这张图值不值」。
 */
const RATE_MIN_SECONDS = 600
const ratePerHour = computed(() => {
  const s = ui.offlineSummary
  if (!s || s.cappedSeconds < RATE_MIN_SECONDS) return null
  const hours = s.cappedSeconds / 3600
  const exp = (gnValue(s.exp) + gnValue(s.battleExp ?? { m: 0, e: 0 }) + gnValue(s.eventExp ?? { m: 0, e: 0 })) / hours
  const stone = gnValue(s.stone) / hours
  const battles = s.battles / hours
  if (exp < 1 && stone < 1 && battles < 1) return null
  return { exp: Math.round(exp), stone: Math.round(stone), battles: Math.round(battles) }
})

/** 逐行入场:一列收获依次出现,比整块砸下来更像「一样样清点」 */
function rowDelay(i: number) { return { animationDelay: `${i * 55}ms` } }

/** 离线灵材:取名字给玩家看(只列真有的,按品阶排) */
const matList = computed(() => bagList(ui.offlineSummary?.materials, (id) => materialDef(id)?.name)
  .sort((a, b) => (materialDef(b.id)?.rank ?? 0) - (materialDef(a.id)?.rank ?? 0)))

/** 战利袋(id -> 数量)→ 列表(取名、滤零值);灵材/丹药/宝石共用这一份口径 */
function bagList(bag: Record<string, number> | undefined, nameOf: (id: string) => string | undefined) {
  if (!bag) return [] as Array<{ id: string; name: string; n: number }>
  return Object.entries(bag)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, name: nameOf(id) ?? id, n }))
}

/** 离线拾得的丹药 / 宝石:此前只悄悄进背包,归来弹窗一件不列 —— 玩家不知道这趟出了什么 */
const pillList = computed(() => bagList(ui.offlineSummary?.pills, (id) => pillDef(id)?.name))
const gemList = computed(() => bagList(ui.offlineSummary?.gems, (id) => gemDef(id)?.name))

/**
 * 战利行折叠:一行最多点名 3 种,余下的并成「等 N 种」。
 * 灵材+丹药+宝石三行全展开时能把半屏占掉,归来弹窗挤成长列表 —— 玩家只关心
 * 「出了什么好东西」,前三种(已按品阶排好)就是答案,后面的不必逐条读。
 */
const LOOT_CLIP = 3
function clip<T>(list: T[]): { shown: T[]; extra: number } {
  return { shown: list.slice(0, LOOT_CLIP), extra: Math.max(0, list.length - LOOT_CLIP) }
}
const matClip = computed(() => clip(matList.value))
const pillClip = computed(() => clip(pillList.value))
const gemClip = computed(() => clip(gemList.value))

/** 离线拾得的装备:列件数,并标出最高品质那件的成色(成色才是「值不值得留」的判据) */
const gearCount = computed(() => ui.offlineSummary?.equipment?.length ?? 0)
const gearBest = computed(() => {
  const list = ui.offlineSummary?.equipment
  if (!list?.length) return null
  return list.reduce((best, e) => (e.qualityRank > best.qualityRank ? e : best), list[0])
})

/**
 * 地志:挂在哪张图就在归来时念一遍那里的来历。
 * 只认 mapId —— 在途历练(没挂图)不该借用别人家的地志。
 */
const mapLore = computed(() => {
  const id = ui.offlineSummary?.mapId
  return id ? (mapById(id)?.lore ?? '') : ''
})

/** 归途回响:际遇余波单独成块,最多 3 条,余下只报条数(与 notes 分开,不混进系统提示) */
const echoClip = computed(() => clip(ui.offlineSummary?.eventNotes ?? []))
</script>

<template>
  <Transition name="dialog">
    <div class="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4" @click.self="close">
      <div class="dialog-card card w-full max-w-sm">
        <h3 class="text-center text-bronze-bright">闭关归来</h3>
        <p class="text-center text-xs text-ink/50">
          此行 {{ fmtDuration(ui.offlineSummary!.seconds) }}<template v-if="ui.offlineSummary!.capped">(洞府承载 {{ fmtDuration(ui.offlineSummary!.cappedSeconds) }},余时散逸)</template>
        </p>
        <ul class="space-y-1 text-sm">
          <!-- value-flash 一律条件触发:静态类只在挂载那一刻闪一次,之后就再也不闪了 -->
          <li class="stagger-row flex justify-between" :style="rowDelay(0)">
            <span>修为</span>
            <span class="tnum" :class="sExp.changed.value && 'value-flash'">+{{ fmt(sExp.shown.value) }}</span>
          </li>
          <li class="stagger-row flex justify-between" :style="rowDelay(1)">
            <span>灵气</span>
            <span class="tnum" :class="sQi.changed.value && 'value-flash'">+{{ fmt(sQi.shown.value) }}</span>
          </li>
          <li v-if="ui.offlineSummary!.stone.m" class="stagger-row flex justify-between" :style="rowDelay(2)">
            <span>灵石</span>
            <span class="tnum" :class="sStone.changed.value && 'value-flash'">+{{ fmt(sStone.shown.value) }}</span>
          </li>
          <li v-if="ui.offlineSummary!.herb" class="stagger-row flex justify-between" :style="rowDelay(3)">
            <span>灵草/矿石</span><span class="tnum">{{ ui.offlineSummary!.herb }} / {{ ui.offlineSummary!.ore }}</span>
          </li>
          <li v-if="ui.offlineSummary!.wudao" class="stagger-row flex justify-between" :style="rowDelay(4)">
            <span>道韵</span><span class="tnum">+{{ fmt(ui.offlineSummary!.wudao) }}</span>
          </li>
          <!-- 灵材:离线也在长(灵田产出 + 战斗掉落),列名让玩家知道田里出了什么 -->
          <li v-if="matList.length" class="stagger-row flex justify-between" :style="rowDelay(5)">
            <span>灵材</span>
            <span class="tnum text-right">
              <span v-for="(m, i) in matClip.shown" :key="m.id">{{ i ? ' · ' : '' }}{{ m.name }} ×{{ m.n }}</span><span v-if="matClip.extra"> 等 {{ matList.length }} 种</span>
            </span>
          </li>
          <!-- 装备 / 丹药 / 宝石:战斗与镇压的掉落清点。此前只进背包不列名,玩家归来茫然 -->
          <li v-if="gearCount" class="stagger-row flex justify-between" :style="rowDelay(5)">
            <span>装备</span>
            <span class="tnum">×{{ gearCount }}<template v-if="gearBest"> · 最佳 <span :style="{ color: qualityByRank(gearBest.qualityRank).color }">{{ qualityByRank(gearBest.qualityRank).name }}</span></template></span>
          </li>
          <li v-if="pillList.length" class="stagger-row flex justify-between" :style="rowDelay(5)">
            <span>丹药</span>
            <span class="tnum text-right">
              <span v-for="(p, i) in pillClip.shown" :key="p.id">{{ i ? ' · ' : '' }}{{ p.name }} ×{{ p.n }}</span><span v-if="pillClip.extra"> 等 {{ pillList.length }} 种</span>
            </span>
          </li>
          <li v-if="gemList.length" class="stagger-row flex justify-between" :style="rowDelay(5)">
            <span>宝石</span>
            <span class="tnum text-right">
              <span v-for="(g, i) in gemClip.shown" :key="g.id">{{ i ? ' · ' : '' }}{{ g.name }} ×{{ g.n }}</span><span v-if="gemClip.extra"> 等 {{ gemList.length }} 种</span>
            </span>
          </li>
          <li v-if="ui.offlineSummary!.battles && !onMapField" class="stagger-row flex justify-between" :style="rowDelay(5)">
            <span>历练</span><span class="tnum">{{ ui.offlineSummary!.battles }} 战 {{ ui.offlineSummary!.wins }} 胜({{ pct(ui.offlineSummary!.wins / ui.offlineSummary!.battles, 0) }})</span>
          </li>
          <!-- 按层挂机结算(§10.3):挂在哪张图、第几层、打怪所得修为与金币 -->
          <li v-if="onMapField" class="stagger-row flex justify-between" :style="rowDelay(6)">
            <span>挂机</span><span class="tnum">{{ ui.offlineSummary!.mapName }} · 第 {{ ui.offlineSummary!.floor }} 层 · {{ ui.offlineSummary!.battles }} 场</span>
          </li>
          <li v-if="onMapField && sBattleExp.shown.value > 0" class="stagger-row flex justify-between" :style="rowDelay(6)">
            <span>斗法修为</span>
            <span class="tnum" :class="sBattleExp.changed.value && 'value-flash'">+{{ fmt(sBattleExp.shown.value) }}</span>
          </li>
          <li v-if="onMapField && sCoin.shown.value > 0" class="stagger-row flex justify-between" :style="rowDelay(6)">
            <span>金币</span>
            <span class="tnum" :class="sCoin.changed.value && 'value-flash'">+{{ fmt(sCoin.shown.value) }}</span>
          </li>
          <li v-if="ui.offlineSummary!.overflow" class="stagger-row flex justify-between text-amber-200" :style="rowDelay(6)">
            <span>日上限</span><span class="tnum">超日上限,{{ ui.offlineSummary!.overflow }} 场无收益</span>
          </li>
          <li class="stagger-row flex justify-between" :style="rowDelay(6)">
            <span>寿元</span>
            <span class="tnum" :class="sAge.changed.value && 'value-flash'">-{{ fmt(sAge.shown.value) }} 载</span>
          </li>
          <!-- 仙元力 / 藏经阁:入账了就得看得见;为 0 / 未通一门则整行不占屏 -->
          <li v-if="ui.offlineSummary!.yuan" data-offline-row="yuan" class="stagger-row flex justify-between" :style="rowDelay(7)">
            <span>仙元力</span><span class="tnum">+{{ fmt(ui.offlineSummary!.yuan) }}</span>
          </li>
          <li v-if="ui.offlineSummary!.studyCompleted" data-offline-row="library" class="stagger-row flex justify-between" :style="rowDelay(7)">
            <span>藏经阁</span><span class="tnum">通读 {{ ui.offlineSummary!.studyCompleted }} 门</span>
          </li>
        </ul>
        <!-- 折算每时:累计数之外给一条速率,让「这趟值不值」有比较的尺子 -->
        <p v-if="ratePerHour" data-offline-rate class="text-[11px] text-ink/40">
          按承载时长折算,每时约
          <span v-if="ratePerHour.exp" class="text-ink/60">修为 {{ fmt(ratePerHour.exp) }}</span>
          <template v-if="ratePerHour.stone"><span v-if="ratePerHour.exp"> · </span><span class="text-ink/60">灵石 {{ fmt(ratePerHour.stone) }}</span></template>
          <template v-if="ratePerHour.battles"><span v-if="ratePerHour.exp || ratePerHour.stone"> · </span><span class="text-ink/60">{{ fmt(ratePerHour.battles) }} 战</span></template>
        </p>
        <!-- 地志:与挂机页同一句来历,只在真的挂了图时念 -->
        <p v-if="mapLore" class="mt-1 border-l-2 border-bronze-bright/30 pl-2 text-[11px] leading-relaxed text-ink/50">
          {{ mapLore }}
        </p>
        <!-- 归途回响:际遇的余波单独成块,不与系统提示混在一起 -->
        <div v-if="echoClip.shown.length" class="mt-1 rounded bg-void-800/60 px-2 py-1">
          <div class="text-[10px] tracking-[0.15em] text-violet-200/70">归途回响</div>
          <p v-for="(n, i) in echoClip.shown" :key="`echo-${i}`" class="text-[11px] leading-relaxed text-ink/55">{{ n }}</p>
          <p v-if="echoClip.extra" class="text-[10px] text-ink/35">另有 {{ echoClip.extra }} 段际遇未列</p>
        </div>
        <p v-for="(n, i) in ui.offlineSummary!.notes.slice(0, 3)" :key="i" class="text-xs text-ink/50">{{ n }}</p>

        <!-- 激励视频入口:仅 TapTap 环境且配了广告位时露出,非 TapTap 环境整块消失 -->
        <button
          v-if="rewardedOn"
          class="btn btn-primary w-full"
          :disabled="claiming || claimed"
          @click="claimBonus"
        >
          {{ claimed ? '已翻倍补发' : claiming ? '广告播放中…' : '看广告 · 收益翻倍' }}
        </button>
        <button class="btn w-full" @click="close">收功</button>
      </div>
    </div>
  </Transition>
</template>
