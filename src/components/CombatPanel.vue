<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import type { CombatFoe, CombatResult } from '@/types'
import { useSettings } from '@/stores/settings'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { pillDef } from '@/data/pills'
import { usePill } from '@/core/pillService'
import { fmt } from '@/utils/format'
import GlyphIcon from '@/components/GlyphIcon.vue'
import { artOf, PLAYER_ART } from '@/data/art'
import { ENEMIES } from '@/data/enemies'
import { BOSS_FOES, SECT_FORBIDDEN_FOE } from '@/data/bossFoes'
import { PEAK_BEASTS } from '@/data/peakBeasts'
import { DAOISTS } from '@/data/companions'
import { PETS } from '@/data/pets'
import { animGovernor, ANIM_MS } from '@/core/anim'

// 回放器:只播 log 里的文本与 php/ehp 比例,不重算任何数值 ——
// 「解算在后台一次完成,前台逐行播」正是这套战斗的定义。
//
// 两种播法:
//   · 自动:按 battleSpeed 逐行推进(原有行为,保留给不想手动的人)
//   · 手动:玩家点「下一回合」才走一步 —— 想看清每一击时用它
//
// 「战斗中用药」的实质:战斗数值早已解算完毕,所以药不能改这一场的胜负 ——
// 那会让「回放」变成谎言。这里的服丹是**真实的、对背包与状态生效的**:
// 它回复你当前的气血/灵气(战斗之外的真实状态),并对下一场生效。
// 界面上明确这么写,不假装它能扭转已经打完的这一场。
//
// 版式:水墨对峙场景(宣纸底 + 墨染 + 远山)+ **两行头像阵位** + 贴地血条,战报与控制在下方。
// 为什么从人形剪影改成头像:一是剪影只有自己与单一对手两个位置,队伍一多就没处站;
// 二是群战要一眼看出「敌方还剩几个」。现在敌方一行、我方一行,各自铺头像格 ——
// 单挑是各一行一格,群战是敌方一行多格,队友将来只管往我方那行加格,版式不必再改。
// 头像一律内联(敌方用敌表的配图,我方用主角立绘),不外链任何远程位图。

const props = defineProps<{
  result: CombatResult
  title: string
  manualDefault?: boolean
  /** 战败后自动退回上一层(退到哪由宿主决定,见 defeat-ended) */
  autoReturnOnDefeat?: boolean
  /**
   * 回放播完即退 —— **不分胜负**。与 autoReturnOnDefeat 二选一(本页要的是「胜负都退」,
   * 历练页要的是「只败退」)。独立战斗页 /combat 用它:战报走到末行、结算与结果都已展示完毕,
   * 立刻请宿主把我们带走(见 ended),不留那 2.2 秒的败北停顿,也不让玩家在战胜后卡在战报前。
   */
  autoReturnOnEnd?: boolean
  /** 当前所在区域:有区域底图时铺到场景最底层,没有就沿用纯 CSS 墨景 */
  regionId?: string
}>()
const emit = defineEmits<{ 'defeat-ended': []; ended: [] }>()
const settings = useSettings()
const inv = useInventory()
const player = usePlayer()
const ui = useUi()

/** 我方队友阵位上限(主角之外):2 道侣 + 1 灵兽。版式按这个上限摆座位 */
const ALLY_RESERVED_SLOTS = 3
/** 我方头像下的名字 */
const playerName = computed(() => player.name || '我方')

/**
 * 敌方头像图源:战报里的 foes 只带名字(CombatFoe 没有 id),故按名字建索引 ——
 * 敌人表与 BOSS 身段表的命名两两不重,查得到就铺图,查不到回退 emoji。
 */
const FOE_ART: Record<string, string> = {}
for (const e of ENEMIES) { const a = artOf('enemy', e.id); if (a) FOE_ART[e.name] = a }
for (const b of BOSS_FOES) { const a = artOf('bossfoe', b.id); if (a) FOE_ART[b.name] = a }
for (const b of PEAK_BEASTS) { const a = artOf('peakbeast', b.id); if (a) FOE_ART[b.name] = a }
// 门派禁地守层者:身段刻意不进 BOSS_FOES(见 bossFoes 注释),但同属「禁地」一脉,
// 暂无专属立绘,先共用禁法之影那幅墨影 —— 免得战场上只剩一个 emoji。
{ const a = artOf('bossfoe', 'forbidden'); if (a) FOE_ART[SECT_FORBIDDEN_FOE.name] = a }
function foeArt(name: string): string | null {
  return FOE_ART[name] ?? null
}

/**
 * 我方队友头像图源:战报里的 squad 只带名字(CombatSquadUnit 没有 id),
 * 故与 FOE_ART 同一手法按名字建索引 —— 道侣取自道侣表,灵兽取自灵兽表,查不到回退首字。
 */
const SQUAD_ART: Record<string, string> = {}
for (const d of DAOISTS) { const a = artOf('daoist', d.id); if (a) SQUAD_ART[d.name] = a }
for (const p of PETS) { const a = artOf('pet', p.id); if (a) SQUAD_ART[p.name] = a }
function squadArt(name: string): string | null {
  return SQUAD_ART[name] ?? null
}

/** 区域底图:没传 regionId 或该区无图时返回 null,场景回落纯 CSS 墨景 */
const regionBg = computed(() => (props.regionId ? artOf('region', props.regionId) : null))

/** 主角立绘(全局唯一) */
const playerArt = PLAYER_ART

const cursor = ref(0)
const playing = ref(false)
/** 手动模式:一次只走一行,等玩家点 */
const manual = ref(!!props.manualDefault)
let timer: ReturnType<typeof setInterval> | null = null

function stepMs() {
  return Math.max(90, 460 / Math.max(1, settings.battleSpeed))
}

function play() {
  stop()
  playing.value = true
  timer = setInterval(() => {
    if (cursor.value >= props.result.log.length - 1) { stop(); return }
    cursor.value += 1
  }, stepMs())
}

function stop() {
  if (timer) clearInterval(timer)
  timer = null
  playing.value = false
}

/** 下一步:手动模式下逐行推进 */
function next() {
  stop()
  if (cursor.value < props.result.log.length - 1) cursor.value += 1
}

/** 直接跳到结尾 */
function toEnd() {
  stop()
  cursor.value = props.result.log.length - 1
}

function restart() {
  stop()
  cursor.value = 0
  if (!manual.value) play()
}

function toggleManual() {
  manual.value = !manual.value
  stop()
  if (!manual.value) play()
}

watch(() => props.result, () => { cursor.value = 0; stop(); if (!manual.value) play() }, { immediate: true })
onUnmounted(stop)

const lines = computed(() => props.result.log.slice(0, cursor.value + 1))
const atEnd = computed(() => cursor.value >= props.result.log.length - 1)

/**
 * 战报自动跟随(手感修复)。
 *
 * 战报框只有十来行高,一场久战动辄两三百行 —— 原先不滚,新行全落在折叠线以下,
 * 玩家看到的是「上半段卡住不动」,只有底下的行数在涨,像卡了。这里让它跟着最新一行走。
 *
 * 两条纪律:
 *   ① 只在「贴底」时跟随 —— 玩家往上翻看历史时不再把他拽回底部,翻回底部自动恢复;
 *   ② 跟随在 DOM 更新之后做(flush: 'post'),否则量到的还是上一帧的 scrollHeight。
 */
const logEl = ref<HTMLElement | null>(null)
let follow = true
/** 距底多少像素以内算「贴着底」(给亚像素与行高误差留余量) */
const FOLLOW_SLACK = 24

function onLogScroll() {
  const el = logEl.value
  if (!el) return
  follow = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_SLACK
}

function stickToBottom() {
  if (!follow) return
  nextTick(() => {
    const el = logEl.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

watch([cursor, () => props.result], stickToBottom, { flush: 'post' })
// 换一场(新战报)重新贴底;玩家上一场翻过历史不该影响这一场
watch(() => props.result, () => { follow = true })

/** 我方上阵队友名册(主角之外):战神道侣 / 随行灵兽。无编队时为空 —— 只摆空座 */
const squadSlots = computed(() => props.result.squad ?? [])
/** 还没填上的队友座(虚线空位):按上限补齐,版式不随编队长短跳 */
const emptySlots = computed(() =>
  Array.from({ length: Math.max(0, ALLY_RESERVED_SLOTS - squadSlots.value.length) }, (_, i) => i))
/**
 * 我方队友各员当下血线(与 squad 同序):回放走到哪一行,那一行记的 shp 就是当下。
 * 引擎每行都带 shp(见 combat 的 pair)—— 队友的血条因此是逐行推进的,不是拿终值糊过去。
 */
const squadHp = computed<number[]>(() => lines.value[lines.value.length - 1]?.shp ?? [])
function squadHpAt(i: number): number { return squadHp.value[i] ?? 1 }
/** 这一员是否已倒下(血条见底):倒下的格熄灯,与敌方被击破同一套观感 */
function squadDown(i: number): boolean { return squadHpAt(i) <= 0 }

/**
 * 战败自动返回:回放走到末行且这一场是败,停一拍就请宿主把我们带走。
 *
 * 为什么要停这一拍:败北是要被看见的 —— 一败就闪走,玩家只来得及瞥见画面换了。
 * 2.2 秒够读完「气血耗尽,败走……」那行字。且只在宿主显式开启时生效
 * (洞府/塔/秘境那些回放不接管导航)。
 */
const DEFEAT_RETURN_DELAY_MS = 2200
let returnTimer: ReturnType<typeof setTimeout> | null = null
function clearReturnTimer() {
  if (returnTimer) { clearTimeout(returnTimer); returnTimer = null }
}
watch([atEnd, () => props.result], () => {
  clearReturnTimer()
  if (!atEnd.value) return
  // 播完即退:战报走到末行、结果已展示完毕 —— 立即请宿主带走,无定时器、无额外延迟。
  // 胜败一视同仁(独立战斗页用它),故这条要排在下面那条「只败退」前面。
  if (props.autoReturnOnEnd) { emit('ended'); return }
  if (!props.autoReturnOnDefeat || props.result.win) return
  returnTimer = setTimeout(() => emit('defeat-ended'), DEFEAT_RETURN_DELAY_MS)
}, { immediate: true })
onUnmounted(clearReturnTimer)

/** 当前这一行若是一次伤害,取出它做浮字;没伤害就不显示 */
const lastDamage = computed(() => {
  const l = lines.value[lines.value.length - 1]
  if (!l || !l.dmg || l.dmg <= 0) return null
  return { dmg: l.dmg, side: l.side }
})

// ---------- 受击反馈 ----------
//
// 每一条带伤害的战报让**挨打的那一格**亮一枚细环;单次伤害超过目标气血两成时,
// 再让舞台短促位移一下。高频步进(最快 90ms 一行)交给 governor 合并:
// 普通受击 120ms 冷却、重击 560ms 冷却,绝不出现两层屏震叠在一起。
const hitSide = ref<'p' | 'e' | null>(null)
const hitSeq = ref(0)
/** 重击屏震只用一个开关;纯 CSS 动画,到点摘类 */
const impactOn = ref(false)
let impactTimer: ReturnType<typeof setTimeout> | null = null

function pulseImpact() {
  if (!animGovernor.request('battle-impact', { priority: 'feedback', duration: ANIM_MS.impact, cooldown: 560 })) return
  impactOn.value = true
  if (impactTimer) clearTimeout(impactTimer)
  impactTimer = setTimeout(() => {
    impactOn.value = false
    impactTimer = null
  }, ANIM_MS.impact)
}
onUnmounted(() => {
  if (impactTimer) clearTimeout(impactTimer)
  // 战场销毁时把占位收回:下一场不该被上一场的冷却挡一下
  animGovernor.release('battle-hit')
  animGovernor.release('battle-impact')
})

watch([cursor, () => props.result], () => {
  const d = lastDamage.value
  // side 是「谁出手」:我方出手 → 敌方挨打,反之亦然;系统提示行不参与
  if (!d || d.side !== 'p' && d.side !== 'e') return
  const target: 'p' | 'e' = d.side === 'p' ? 'e' : 'p'

  if (animGovernor.request('battle-hit', { priority: 'feedback', duration: ANIM_MS.hit, cooldown: 120 })) {
    hitSide.value = target
    hitSeq.value += 1
  }

  const max = target === 'e'
    ? (curFoe.value?.maxHp || props.result.maxHp?.enemy || 0)
    : (props.result.maxHp?.player || 0)
  if (max > 0 && d.dmg / max >= 0.2) pulseImpact()
}, { flush: 'post' })

// 换一场:上一场的受击环/屏震不该挂在新战场上
watch(() => props.result, () => {
  hitSide.value = null
  hitSeq.value = 0
  impactOn.value = false
  if (impactTimer) { clearTimeout(impactTimer); impactTimer = null }
})

/** 分段标记:敌方「阶段」是 log 里天然的大节点,用它做视觉分隔;
 *  log 没有逐回合标记(解算时就没记),故不假装有「第几回合」 */
const phaseCount = computed(() => props.result.log.filter((l) => l.t === 'phase').length)

/** 当前血量比例(0~1):最后一行记的就是此刻 */
const hp = computed(() => {
  const l = lines.value[lines.value.length - 1]
  return { player: l?.php ?? 1, enemy: l?.ehp ?? 1 }
})

/**
 * 敌方阵位名册。单挑与群战都走这一条:引擎随结果交来 `foes`(单挑一格、群战多格),
 * 界面只管把它铺成一行头像。旧战斗记录没有这个字段时退回一格(名字取自标题),不编数据。
 */
const foeSlots = computed<CombatFoe[]>(() => {
  const r = props.result.foes
  if (r && r.length) return r
  return [{ name: foeName.value, icon: '', maxHp: props.result.maxHp?.enemy ?? 0 }]
})

/** 当前打到第几个敌人:回放走到哪一行,那一行记的就是「正在跟谁打」 */
const currentFoeIdx = computed(() => lines.value[lines.value.length - 1]?.foeIdx ?? 0)

/**
 * 某个敌方阵位是否已被击破。
 * 两种口径:① 回放已经走到后面的敌人了 —— 前面那些自然是倒下的;
 *          ② 回放走到底且这一场是胜 —— 全部倒下了。
 */
function foeDefeated(i: number): boolean {
  if (atEnd.value && props.result.win) return true
  return i < currentFoeIdx.value
}

/** 当前正在打的敌人(血条与「敌方」标签读它) */
const curFoe = computed(() => foeSlots.value[Math.min(currentFoeIdx.value, foeSlots.value.length - 1)])

/**
 * 绝对值血量:上限 × 比例。
 * 上限由引擎随结果交出(`result.maxHp`)—— 旧档或旧战斗记录没有这个字段,
 * 那时退回只显示百分比,而不是编一个数出来。
 * 敌方那一栏用**当前敌人**的上限:群战里每只血量不同,用整份结果的单值会张冠李戴。
 */
const hpText = computed(() => {
  const m = props.result.maxHp
  if (!m) return null
  const foeMax = curFoe.value?.maxHp || m.enemy
  return {
    player: `${fmt(Math.max(0, m.player * hp.value.player))} / ${fmt(m.player)}`,
    enemy: `${fmt(Math.max(0, foeMax * hp.value.enemy))} / ${fmt(foeMax)}`
  }
})

/**
 * 「第 N 回」:log 里没有逐回合标记,故**不假装有回合数**。
 * 用已播行数当作「进度回次」——它是一个诚实的读数(走到第几行了),不是伪造的回合。
 */
const actNo = computed(() => Math.min(cursor.value + 1, props.result.log.length))

/** 敌方是否已显弱势(血量低于三成):当前敌人头像渐淡 —— 让「快打完了」看得见 */
const enemyWeak = computed(() => hp.value.enemy <= 0.3)
const playerWeak = computed(() => hp.value.player <= 0.3)

/** 群战时在血条上标出「第几/共几」,单挑不显示 */
const foeProgress = computed(() => (foeSlots.value.length > 1
  ? `${Math.min(currentFoeIdx.value + 1, foeSlots.value.length)}/${foeSlots.value.length}`
  : ''))

/** 战斗中可用的丹药:只列能即刻回气血/灵气的。
 *  用类型谓词把 `def` 收窄 —— 否则模板里每处都要再判一次 undefined。 */
const battlePills = computed(() =>
  Object.entries(inv.pills)
    .map(([id, count]) => ({ def: pillDef(id), count }))
    .filter((x): x is { def: NonNullable<typeof x.def>; count: number } =>
      !!x.def && x.count > 0 && !!(x.def.instant?.healPct || x.def.instant?.qiPct))
    .slice(0, 3)
)

function useInBattle(id: string) {
  if (usePill(id)) ui.toast('丹药入腹 —— 战后再战更有底气', 'good')
}

/**
 * 敌方名:title 的格式是「[首领 · ]敌方名 · 战利品」,而**战利品自己还含 `·`**
 * (如「灵石 +4 · 修为精进 · 拾得装备」)—— 所以名字只在前两段里,取倒数第二段会取到战利品。
 * 战场上面挂个名字是参考图的构图要点之一 —— 不挂的话玩家不知道在打谁。
 */
const foeName = computed(() => {
  const parts = props.title.split(' · ')
  return (parts[0] === '首领' ? parts[1] : parts[0]) ?? ''
})

/** 战报行的阵营色与是否为「我方出手」 */
function isAlly(l: { side: 'p' | 'e' | 'sys' }) { return l.side === 'p' }
</script>

<template>
  <div class="space-y-2" data-combat-scene="1">
    <!-- ============ 对峙场景(x.ai)============ -->
    <div class="duel-stage" :class="[result.win ? 'duel-win' : '', impactOn && 'anim-impact']">
      <!-- 区域底图:压到近黑并统一去饱和,让画面只做「地点提示」,不与头像抢视线 -->
      <div v-if="regionBg" class="duel-photo" :style="{ backgroundImage: `url(${regionBg})` }" aria-hidden="true" />
      <!-- 地平线:一条 1px 发丝把「天」与「地」切开 —— x.ai 的空间感全靠这条线,不靠雾气 -->
      <div class="duel-horizon" aria-hidden="true" />
      <!-- 敌方身后的单点亮斑:唯一的光源,给剪影一个可读的轮廓 -->
      <div class="duel-glow" aria-hidden="true" />
      <div class="duel-vignette" aria-hidden="true" />

      <!-- 回次:不是伪造的回合数,就是「已播到第几行」 -->
      <div class="duel-act">
        <span class="duel-act-label">行</span>
        <span class="duel-act-no">{{ actNo }}</span>
      </div>

      <!-- 敌方阵位:一行头像,靠右上。已击破的熄灯(灰 + 缩),
           还没轮到的一并亮着 —— 「还需击败几个」因此一眼看得见。
           群战几格、单挑一格,同一套渲染 -->
      <div class="duel-squad duel-squad-foe" data-combat-foes="1">
        <div
          v-for="(f, i) in foeSlots" :key="'foe' + i"
          class="duel-avatar duel-avatar-foe"
          :class="{
            'duel-avatar-cur': i === currentFoeIdx && !foeDefeated(i),
            'duel-avatar-down': foeDefeated(i),
            'duel-avatar-fade': i === currentFoeIdx && !foeDefeated(i) && enemyWeak
          }"
        >
          <span class="duel-avatar-face">
            <img v-if="foeArt(f.name)" class="duel-avatar-img" decoding="async" :src="foeArt(f.name)!" :alt="f.name" />
            <template v-else>{{ f.icon || '⚔' }}</template>
            <span
              v-if="i === currentFoeIdx && hitSide === 'e'"
              :key="'ehit' + hitSeq"
              class="duel-hit-mark duel-hit-mark--sunset"
              aria-hidden="true"
            />
          </span>
          <span class="duel-avatar-name">{{ f.name }}</span>
        </div>
      </div>

      <!-- 我方阵位:主角 + 上阵队友(战神道侣 / 随行灵兽)。主角一格最大,
           队友各一格并各带一条血条 —— 回放按战报里的 shp 逐行推进,所以队友
           是「会挨打、会倒下」的活单位,不是背景板。没填上的座仍旧留虚线空位,版式不动 -->
      <div class="duel-squad duel-squad-ally" data-combat-allies="1">
        <div class="duel-avatar duel-avatar-ally" :class="{ 'duel-avatar-fade': playerWeak }">
          <span class="duel-avatar-face">
            <img v-if="playerArt" class="duel-avatar-img" decoding="async" :src="playerArt" :alt="playerName" />
            <GlyphIcon v-else name="person" :size="22" />
            <span v-if="hitSide === 'p'" :key="'phit' + hitSeq" class="duel-hit-mark" aria-hidden="true" />
          </span>
          <span class="duel-avatar-name">{{ playerName }}</span>
        </div>
        <div
          v-for="(s, i) in squadSlots" :key="'squad' + i"
          class="duel-avatar duel-avatar-mate"
          :class="{ 'duel-avatar-down': squadDown(i) }"
        >
          <span class="duel-avatar-face">
            <img v-if="squadArt(s.name)" class="duel-avatar-img" decoding="async" :src="squadArt(s.name)!" :alt="s.name" />
            <template v-else>{{ s.icon || '友' }}</template>
          </span>
          <span class="duel-avatar-name">{{ s.name }}</span>
          <span class="duel-mate-hp" :aria-label="`${s.name}气血`">
            <i :style="{ width: Math.max(0, Math.min(1, squadHpAt(i))) * 100 + '%' }" />
          </span>
        </div>
        <div v-for="n in emptySlots" :key="'ally' + n" class="duel-avatar duel-avatar-empty">
          <span class="duel-avatar-face">?</span>
          <span class="duel-avatar-name">队友</span>
        </div>
      </div>

      <!-- 伤害浮字:贴在场景中央偏上,不挡头像 -->
      <span
        v-if="lastDamage"
        :key="cursor"
        class="float-up duel-float"
        :class="lastDamage.side === 'p' ? 'duel-float-right' : 'duel-float-left'"
        data-float-dmg="1"
      >−{{ fmt(lastDamage.dmg) }}</span>
    </div>

    <!-- 双方血条:贴在各自主场下方,数值为「当前 / 上限」。
         4px 白发丝轨 + 我方白填充 / 敌方落日橙填充 —— 阵营靠色相,血量靠长度。 -->
    <div class="flex gap-3 text-xs">
      <div class="min-w-0 flex-1">
        <div class="flex items-baseline justify-between gap-2">
          <span class="text-ink">我方</span>
          <span v-if="hpText" class="tnum font-mono text-[10px] text-mute">{{ hpText.player }}</span>
        </div>
        <div class="mt-1 h-1 overflow-hidden rounded-full bg-hairline">
          <div class="hp-fill hp-fill-ally" :style="{ width: hp.player * 100 + '%' }" />
        </div>
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-baseline justify-between gap-2">
          <span class="truncate text-sunset-soft">
            <span v-if="foeProgress" class="tnum font-mono text-[9px] text-mute">{{ foeProgress }} · </span>{{ curFoe?.name ?? '敌方' }}
          </span>
          <span v-if="hpText" class="tnum font-mono text-[10px] text-mute">{{ hpText.enemy }}</span>
        </div>
        <div class="mt-1 h-1 overflow-hidden rounded-full bg-hairline">
          <div class="hp-fill hp-fill-foe" :style="{ width: hp.enemy * 100 + '%' }" />
        </div>
      </div>
    </div>

    <!-- ============ 战报 ============ -->
    <div class="card">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="card-title">战报 / LOG</div>
          <div class="truncate text-sm text-ink">{{ title }}</div>
        </div>
        <div class="flex flex-wrap items-center justify-end gap-1">
          <button class="btn btn-xs" @click="restart">重播</button>
          <button class="btn btn-xs" @click="toggleManual" :aria-pressed="manual">
            {{ manual ? '手动' : '自动' }}
          </button>
          <template v-if="!manual">
            <button class="btn btn-xs" @click="playing ? stop() : play()">
              {{ playing ? '停' : '播' }}
            </button>
            <select v-model.number="settings.battleSpeed" class="field w-auto !min-h-0 !py-0.5 !px-2 text-xs">
              <option :value="1">1×</option>
              <option :value="2">2×</option>
              <option :value="4">4×</option>
            </select>
          </template>
          <template v-else>
            <button class="btn btn-primary btn-xs" :disabled="atEnd" @click="next">下一回合 →</button>
            <button class="btn btn-xs" :disabled="atEnd" @click="toEnd">到底</button>
          </template>
        </div>
      </div>

      <!-- 战报:单行紧凑,我方靠左、敌方靠右,伤害数字右对齐突出 -->
      <ul ref="logEl" class="max-h-52 space-y-0.5 overflow-y-auto text-xs leading-relaxed" data-battle-log="1" @scroll.passive="onLogScroll">
        <li
          v-for="(l, i) in lines" :key="i"
          class="log-line cv-row flex items-baseline gap-1.5"
          :class="{
            'text-ink/85': l.side === 'p',
            'text-body': l.side === 'e',
            'text-mute': l.side === 'sys',
            'text-sunset-soft': l.t === 'crit' || l.t === 'lose',
            'text-ink font-medium': l.t === 'win',
            'text-breeze': l.t === 'heal',
            'log-phase': l.t === 'phase'
          }"
        >
          <span v-if="isAlly(l)" class="log-tag">击</span>
          <span class="min-w-0">{{ l.text }}</span>
          <span v-if="l.dmg && l.dmg > 0" class="tnum ml-auto shrink-0 font-mono text-sunset-soft">−{{ fmt(l.dmg) }}</span>
        </li>
      </ul>

      <!-- 进度:走到第几行 / 共几行(手动模式下就是「打到哪了」) -->
      <div class="flex items-center justify-between gap-2 font-mono text-[10px] text-mute">
        <span>第 {{ Math.min(cursor + 1, result.log.length) }}/{{ result.log.length }} 行<template v-if="phaseCount"> · 敌势 {{ phaseCount }} 变</template></span>
        <span v-if="manual && !atEnd" class="text-ink">点「下一回合」继续</span>
      </div>

      <!-- 战斗中用药:说明白它不改变已解算的这一场,只补真实状态 -->
      <div v-if="battlePills.length" class="gx-rule" />
      <div v-if="battlePills.length" class="space-y-1">
        <div class="gx-note">临阵服丹(补真实气血/灵气,不改这一场已定的胜负)</div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="p in battlePills" :key="p.def.id"
            class="btn btn-xs"
            :disabled="!p.count"
            @click="useInBattle(p.def.id)"
          >{{ p.def.name }} ×{{ p.count }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ============ 对峙场景(x.ai 设计语言)============
 * 近黑舞台 + 一条地平线 + 一枚单点光斑。原先的宣纸纹理、墨染天幕、三层远山、
 * 山脚横雾、身后墨晕、呼吸月 —— 六层装饰里五层带 blur,在低端机上是持续的重绘开销。
 * 现在只保留「构图必需」的三件:地平线(空间)、光斑(轮廓)、暗角(收边),
 * 全部是纯 CSS 径向/线性渐变,不参与动画。
 */

.duel-stage {
  position: relative;
  height: 252px;
  overflow: hidden;
  border-radius: var(--gx-radius);
  border: var(--gx-hair) solid var(--gx-hairline);
  background: #0a0a0a;
}

/* 区域底图:统一压到 34% 不透明度并去饱和 —— 它是「地点提示」,不是画面主体 */
.duel-photo {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center 62%;
  opacity: 0.34;
  filter: saturate(0.5) contrast(1.05);
  pointer-events: none;
}

/* 地平线:从 62% 高度切过的一条 1px 白线。x.ai 用线划分空间,不用雾 */
.duel-horizon {
  position: absolute;
  left: 0;
  right: 0;
  top: 62%;
  height: 1px;
  background: linear-gradient(
    90deg,
    rgb(255 255 255 / 0) 0%,
    rgb(255 255 255 / 0.18) 18%,
    rgb(255 255 255 / 0.3) 50%,
    rgb(255 255 255 / 0.18) 82%,
    rgb(255 255 255 / 0) 100%
  );
  pointer-events: none;
}

/* 单点光斑:挂在敌方身后,给头像一个可读的轮廓。无模糊、无动画 */
.duel-glow {
  position: absolute;
  right: 4%;
  top: 26%;
  width: 200px;
  height: 130px;
  background: radial-gradient(
    ellipse 50% 50% at 50% 50%,
    rgb(255 255 255 / 0.09) 0%,
    rgb(255 255 255 / 0.03) 46%,
    transparent 72%
  );
  pointer-events: none;
}

/* 暗角:上下各压一道,把视线收进中间 —— 用渐变而非 box-shadow/滤镜 */
.duel-vignette {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgb(10 10 10 / 0.55) 0%, transparent 26%),
    linear-gradient(0deg, rgb(10 10 10 / 0.75) 0%, transparent 40%);
  pointer-events: none;
}

/* 胜利:地平线提亮,光斑略强 —— 只有这一处状态差,不做金光四射 */
.duel-win .duel-horizon {
  background: linear-gradient(
    90deg,
    rgb(255 255 255 / 0) 0%,
    rgb(255 255 255 / 0.4) 50%,
    rgb(255 255 255 / 0) 100%
  );
}
.duel-win .duel-glow {
  background: radial-gradient(
    ellipse 50% 50% at 50% 50%,
    rgb(255 194 133 / 0.16) 0%,
    rgb(255 122 23 / 0.06) 46%,
    transparent 72%
  );
}

/* 回次:左上角的等宽计数。x.ai 的计数一律「小眉标 + 大数字」 */
.duel-act {
  position: absolute;
  left: 10px;
  top: 8px;
  display: flex;
  align-items: baseline;
  gap: 4px;
}
.duel-act-label {
  font-family: var(--gx-font-mono);
  font-size: 10px;
  letter-spacing: 0.18em;
  color: var(--gx-mute);
}
.duel-act-no {
  font-family: var(--gx-font-mono);
  font-size: 15px;
  color: var(--gx-ink);
  font-variant-numeric: tabular-nums;
}

/* ============ 头像阵位 ============
   两行:敌方靠右上、我方靠左下。一行内的每一格是一枚圆框头像 + 名。
   单挑各一行一格;群战敌方一行多格 —— 队伍变长只是这一行多几格,版式不动。 */
.duel-squad {
  position: absolute;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
}
.duel-squad-foe { right: 10px; top: 40px; }
.duel-squad-ally { left: 10px; bottom: 10px; }

.duel-avatar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  width: 56px;
}
/* 头像圆框:深面 + 发丝描边。x.ai 的圆形件没有内阴影与高光球 */
.duel-avatar-face {
  position: relative;
  display: grid;
  place-items: center;
  width: 50px;
  height: 50px;
  overflow: hidden;
  border-radius: 9999px;
  font-size: 22px;
  line-height: 1;
  color: var(--gx-body);
  background: #17181a;
  border: 1px solid rgb(255 255 255 / 0.2);
  transition: opacity 0.28s ease, border-color 0.28s ease, transform 0.28s ease;
}
/* 敌方一格:描边偏冷(白 20%),与我方区分靠下面的名字色,不靠红边 */
.duel-avatar-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
/* 当前交手的那一格:描边提亮到纯白 + 一圈 2px 白环。
   「现在打的是谁」靠明度差,不用金色泛光 */
.duel-avatar-cur .duel-avatar-face {
  border-color: var(--gx-ink);
  box-shadow: 0 0 0 2px rgb(255 255 255 / 0.22);
}
/* 已被击破:熄灯(灰 + 缩) */
.duel-avatar-down { opacity: 0.3; }
.duel-avatar-down .duel-avatar-face { filter: grayscale(1); transform: scale(0.86); }
/* 血少的一方渐淡 —— 让「快打完了」看得见,而不必读数字 */
.duel-avatar-fade { opacity: 0.45; }
/* 我方主角:大一号,描边取落日橙 —— 战场唯一的位置强调色 */
.duel-avatar-ally .duel-avatar-face {
  width: 60px;
  height: 60px;
  border-color: rgb(255 122 23 / 0.7);
}
/* 预留队友位:虚线空座 */
.duel-avatar-empty .duel-avatar-face {
  border-style: dashed;
  border-color: var(--gx-hairline-strong);
  color: rgb(255 255 255 / 0.24);
  font-size: 14px;
  background: #121212;
}
.duel-avatar-empty { opacity: 0.8; }
/* 上阵队友:与敌方同尺寸,描边取落日橙淡一档 */
.duel-avatar-mate .duel-avatar-face { border-color: rgb(255 122 23 / 0.45); }
/* 队友血条:一格一条,宽度即当下血线(走战报的 shp) */
.duel-mate-hp {
  display: block;
  width: 42px;
  height: 2px;
  overflow: hidden;
  border-radius: 9999px;
  background: var(--gx-hairline);
}
.duel-mate-hp > i {
  display: block;
  height: 100%;
  border-radius: 9999px;
  background: rgb(255 255 255 / 0.85);
  transition: width 0.25s ease-out;
}
.duel-avatar-name {
  max-width: 62px;
  overflow: hidden;
  font-size: 10px;
  line-height: 1.2;
  color: rgb(255 255 255 / 0.62);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 伤害浮字:悬在场景中段,左右按出手方分侧。
   我方出手(打敌方)= 落日橙,敌方出手 = 白 —— 冷暖一眼分区 */
.duel-float {
  position: absolute;
  top: 42%;
  font-family: var(--gx-font-mono);
  font-size: 15px;
  font-weight: 600;
  pointer-events: none;
}
.duel-float-right { right: 20%; color: var(--gx-sunset-soft); }
.duel-float-left { left: 20%; color: var(--gx-ink); }

/* ---- 战场外的血条:4px 白发丝轨,填充只走宽度 ---- */
.hp-fill {
  height: 100%;
  border-radius: 9999px;
  transition: width 0.3s cubic-bezier(0.25, 0.8, 0.3, 1);
}
.hp-fill-ally { background: var(--gx-ink); }
.hp-fill-foe { background: var(--gx-sunset); }

/* ---- 战报行归属小签 ---- */
.log-tag {
  flex: none;
  padding: 0 4px;
  border: 1px solid rgb(255 122 23 / 0.45);
  border-radius: 4px;
  color: var(--gx-sunset-soft);
  font-size: 9px;
  line-height: 14px;
}
/* 敌势变化:一条发丝分隔,不用加粗或底色 */
.log-phase {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--gx-hairline);
}

@media (prefers-reduced-motion: reduce) {
  .duel-avatar-face { transition: none; }
  .duel-mate-hp > i { transition: none; }
  .hp-fill { transition: none; }
}

/*
 * 游戏内「减少动效」开关。全局的 .fx-reduced 收不到本组件的 scoped 样式
 * (scoped 会给选择器加 data 属性),故在这里用 :global 从祖先接进来。
 */
:global(.fx-reduced) .duel-avatar-face { transition: none; }
:global(.fx-reduced) .duel-mate-hp > i { transition: none; }
:global(.fx-reduced) .hp-fill { transition: none; }
</style>
