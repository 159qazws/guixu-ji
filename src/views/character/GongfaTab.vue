<script setup lang="ts">
/**
 * 功法页签:装配栏(主修/辅修)、悟道择支、已习得详情、功法库。
 *
 * 从 CharacterView 抽出(见 ROADMAP §5.1)。所有数值一律走 `gongfaModsAt`,
 * 与结算同源 —— 这里不另算一套(那是本项目反复强调的「口径单一出口」)。
 */
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { GONGFA, GONGFA_TIERS, branchesOf, gongfaDef, gongfaModsAt, tierOfMajor } from '@/data/gongfa'
import { pathsOf, sourceDef, priceOf, canObtainByInsight, obtainDifficulty } from '@/data/gongfaSource'
import { learnGongfa } from '@/core/pillService'
import { skillById, type SkillDef } from '@/data/tables/skills'
import { qualityByRank } from '@/data/qualities'
import { contentMotif } from '@/data/contentArt'
import ContentMotif from '@/components/ContentMotif.vue'
import { statLabel, statValueText } from '@/utils/statFormat'
import InkEmpty from '@/components/InkEmpty.vue'
import GuideLink from '@/components/GuideLink.vue'
import { playSfx } from '@/core/sfx'

/** 辅修位序号 → 中文,仅用于按钮文案 */
const SUB_SLOT_CN = ['一', '二', '三'] as const

const player = usePlayer()
const cult = useCultivation()
const ui = useUi()
const res = useResources()

/** 卸下某部辅修:把它占的那一位清空 */
function unequipSub(id: string) {
  const idx = cult.subGongfa.indexOf(id)
  if (idx >= 0) cult.subGongfa[idx] = ''
  ui.toast('已卸下', 'info')
}

/** 该功法的来路(供 UI 逐条列出) */
function pathsFor(id: string) {
  return pathsOf(id).map((p) => ({ ...p, meta: sourceDef(p.source) }))
}

/** 难度读数:0~6,越高越难得 */
function difficultyOf(id: string) {
  const def = GONGFA.find((g) => g.id === id)
  return def ? obtainDifficulty(def) : 6
}

/** 坊市购得:真扣灵石 */
function buyGongfa(id: string) {
  const def = GONGFA.find((g) => g.id === id)
  if (!def) return
  const price = priceOf(def)
  if (!res.spendStone({ m: price, e: 0 })) { ui.toast('灵石不足', 'bad'); return }
  if (!cult.learn(id)) { res.addStone({ m: price, e: 0 }); ui.toast('已习得此法', 'info'); return }
  ui.toast(`坊市购得《${def.name}》`, 'good')
}

/** 悟道所得:道韵够了才可悟 */
function learnByInsight(id: string) {
  const def = GONGFA.find((g) => g.id === id)
  if (!def) return
  if (!canObtainByInsight(def, player.major, res.wudao)) { ui.toast('尚无所悟 —— 境界或道韵不足', 'bad'); return }
  learnGongfa(id)
}

const mainBranches = computed(() => branchesOf(cult.mainGongfa))
const canBranch = computed(() => cult.mainGongfa && cult.isMaxed(cult.mainGongfa) && !cult.gongfaBranch[cult.mainGongfa])

/** 已习得 vs 可习得:分开展示,免得未学的把已学的淹了 */
const learnedGongfa = computed(() => GONGFA.filter((g) => cult.levelOf(g.id) > 0))
const learnableGongfa = computed(() => GONGFA.filter((g) => cult.levelOf(g.id) <= 0))
const showLearnable = ref(false)

// ---------- 装配栏与详情 ----------
//
// 「我在修哪几部」原来只能靠按钮的禁用态去猜(截图里就是这个问题)。
// 这里把装配关系、当前加成、下一层预告都摊开 —— 数值一律走 gongfaModsAt,
// 与结算同源,不在这里另算一套。

/** 主修位:一部 */
const mainMounted = computed(() => (cult.mainGongfa ? GONGFA.find((g) => g.id === cult.mainGongfa) : undefined))
/** 辅修位:按 subSlots 逐个给,空位显式画「空」 */
const subMounts = computed(() =>
  Array.from({ length: cult.subSlots }, (_, i) => {
    const id = cult.subGongfa[i]
    return { slot: i, name: SUB_SLOT_CN[i] ?? String(i + 1), def: id ? GONGFA.find((g) => g.id === id) : undefined }
  })
)

/**
 * 某部功法的装配状态。
 * 这是「一眼看出我修的是哪几部」的唯一判据 —— 主修优先,其次看在第几辅修位。
 */
function mountStateOf(id: string): { kind: 'main' | 'sub' | 'none'; label: string } {
  if (cult.mainGongfa === id) return { kind: 'main', label: '主修' }
  const idx = cult.subGongfa.indexOf(id)
  if (idx >= 0 && idx < cult.subSlots) return { kind: 'sub', label: `辅修${SUB_SLOT_CN[idx] ?? idx + 1}` }
  return { kind: 'none', label: '未装配' }
}

// ---------- 点槽位换功法 ----------
//
// 「所修(装配)」的主修/辅修卡本身就是切换入口:点哪一格,就在下方列出该格的候选功法,
// 选中即换 —— 不必再滚到底下的「已习得」列表里逐部点按钮。切换只改装配,不动功法等级。
const picking = ref<{ kind: 'main' | 'sub'; slot: number } | null>(null)

/** 当前所点槽位的候选功法(主修取主修类、辅修取辅修类,只列已习得) */
const candidates = computed(() => {
  const p = picking.value
  if (!p) return []
  const t = p.kind === 'main' ? 'main' : 'sub'
  return GONGFA.filter((g) => g.type === t && cult.levelOf(g.id) > 0)
})

function openPick(kind: 'main' | 'sub', slot = -1) {
  picking.value = { kind, slot }
}

/** 把某部功法装进当前正在选的槽 */
function pick(id: string) {
  const p = picking.value
  if (!p) return
  const ok = p.kind === 'main' ? cult.setMain(id) : cult.setSub(p.slot, id)
  if (!ok) { ui.toast('此功法尚不可用', 'bad'); return }
  playSfx('gongfaSwitch')
  ui.toast(p.kind === 'main' ? `主修改为「${gongfaDef(id)?.name ?? ''}」` : `辅修已换「${gongfaDef(id)?.name ?? ''}」`, 'good')
  picking.value = null
}

/** 卸下当前所点辅修位 */
function clearSlot() {
  const p = picking.value
  if (!p || p.kind !== 'sub') return
  const cur = subMounts.value[p.slot]?.def
  if (cur) unequipSub(cur.id)
  picking.value = null
}

/** 当前层已生效的加成(逐条可读) */
function currentModsOf(id: string) {
  const lv = cult.levelOf(id)
  return modRows(gongfaModsAt(id, lv))
}

/** 该功法当前练到第几层(模板里直接用) */
function levelOf(id: string) { return cult.levelOf(id) }

/** 该功法的秘术是否已领悟(层数够不够)—— UI 据此区分「已得」与「还要几层」 */
function mysticUnlocked(g: { id: string; mystic?: { unlockLevel: number } }) {
  return !!g.mystic && cult.levelOf(g.id) >= g.mystic.unlockLevel
}

/** 下一层会多出来的部分(与当前层的差)——「还要不要练」看的就是这个 */
function nextModsOf(id: string) {
  const lv = cult.levelOf(id)
  const def = GONGFA.find((g) => g.id === id)
  if (!def || lv >= def.maxLevel) return []
  const cur = gongfaModsAt(id, lv)
  const next = gongfaModsAt(id, lv + 1)
  const out: { key: string; label: string; delta: number }[] = []
  for (const [k, v] of Object.entries(next)) {
    const d = (v as number) - ((cur[k as never] as number) ?? 0)
    if (d > 0) out.push({ key: k, label: statLabel(k), delta: d })
  }
  return out
}

function modRows(mods: Record<string, unknown> | undefined) {
  if (!mods) return []
  return Object.entries(mods)
    .filter(([, v]) => (v as number) !== 0)
    .map(([k, v]) => ({ key: k, label: statLabel(k), text: statValueText(k, v as number) }))
}

/** 该功法可悟的分支(主修圆满后用) */
function branchRowsOf(id: string) {
  return branchesOf(id).map((b) => ({ id: b.id, name: b.name, desc: b.desc, mods: modRows(b.mods as never) }))
}

/** 功法库:按层归置。玩家当前的层只作标记,不做限制说明的替身 */
const myTier = computed(() => tierOfMajor(player.major))
const library = computed(() =>
  GONGFA_TIERS.map((t) => ({
    tier: t,
    open: myTier.value >= t.id,
    items: learnableGongfa.value.filter((g) => g.tier === t.id)
  })).filter((g) => g.items.length > 0)
)

// 功法库就地检索:按名/提要过滤,空层自动收起。
// 只筛「可习」这一段呈现,不影响已习得、装配、购买与结算。
const libQ = ref('')
const libView = computed(() => {
  const needle = libQ.value.trim().toLowerCase()
  if (!needle) return library.value
  return library.value
    .map((g) => ({
      ...g,
      items: g.items.filter((d) => d.name.toLowerCase().includes(needle) || d.desc.toLowerCase().includes(needle))
    }))
    .filter((g) => g.items.length > 0)
})
const libShown = computed(() => libView.value.reduce((n, g) => n + g.items.length, 0))

function choose(branchId: string) {
  if (cult.chooseBranch(cult.mainGongfa, branchId)) ui.toast('悟道落定,道途已择', 'good')
}

function toggleMain(id: string) {
  if (cult.setMain(id)) ui.toast(`主修改为「${GONGFA.find((g) => g.id === id)?.name}」`, 'info')
}

// ---------- 技能位 ----------
//
// 原先这套「上场招式」的选择器只在坊市·天机阁里,玩家满世界找「技能装配」找不到 ——
// 直觉上它该和功法/秘术同屏(都是「我出战带什么」)。故整体搬来此处,
// 天机阁只留「换书 / 参悟」两件事。数值与判定仍全走 cultivation store,不另记账。

/** 可上场的招式:技能书悟来的 + 法宝寻获的 */
const learnedOptions = computed(() => {
  const ids = [...cult.learnedSkills, ...cult.ownedArtifactSkills]
  return ids.map((id) => ({ id, name: skillById(id)?.name ?? id }))
})

/** 技能位逐格(空位也占一格,长度对齐当前位数) */
const slotRows = computed(() =>
  Array.from({ length: cult.skillSlotCount }, (_, i) => {
    const id = cult.skillSlots[i] ?? ''
    const def = id ? skillById(id) : undefined
    return { index: i, skillId: id, name: id ? (def?.name ?? id) : '（空位）', def }
  })
)
const equippedCount = computed(() => cult.skillSlots.filter((id) => !!id).length)

function onSlotChange(index: number, skillId: string) {
  if (!skillId) { cult.unequipSkill(index); return }
  if (!cult.equipSkill(index, skillId)) ui.toast('这一位装不下此招', 'bad')
}

// ---------- 技能位选择层 ----------
//
// 原先每格是一个浏览器原生 <select>(灰列表 + 蓝高亮),与整页水墨风格割裂。
// 改为「点某位 → 自底部升起选招浮层」:列招式卡片(战法读数 / 来源 / 战法色条),
// 点选即装配并收起。业务仍走上面那一个 onSlotChange,不另起一套判定。

/** 当前正在选招的技能位(null = 浮层收起) */
const skillPicking = ref<number | null>(null)
/** 该位已装的招式定义(供位按钮显示简短读数) */
const skillDefOf = (id: string) => (id ? skillById(id) : undefined)
/** 某招被装在哪个位(-1 = 未装),用于标注「装于第N位」 */
const slotOfSkill = (id: string) => cult.skillSlots.indexOf(id)

function openSkillPick(index: number) { skillPicking.value = index }
function closeSkillPick() { skillPicking.value = null }

/** 点选一招:装配 + 反馈 + 收起。业务仍走 onSlotChange,不另起一套 */
function pickSkill(skillId: string) {
  const i = skillPicking.value
  if (i == null) return
  if (!skillId) { onSlotChange(i, ''); playSfx('click'); closeSkillPick(); return }
  onSlotChange(i, skillId)
  playSfx('gongfaSwitch')
  ui.toast(`第 ${i + 1} 位已装「${skillById(skillId)?.name ?? ''}」`, 'good')
  closeSkillPick()
}

/** 一招的战法标签:伤害/发动/控制/封回血/连击 —— 只做展示,数值回读本表 */
function skillTags(def: SkillDef) {
  const t: { text: string; tone: string }[] = [
    { text: `伤害 ×${def.damageCoef}`, tone: 'text-sunset-soft' },
    { text: `发动 ${Math.round(def.rate * 100)}%`, tone: 'text-ink/55' }
  ]
  if (def.controlType) {
    t.push({ text: `${def.controlType} ${def.controlValue}${def.controlRounds && def.controlRounds > 1 ? `·${def.controlRounds}回` : ''}`, tone: 'text-twilight/80' })
  }
  if (def.sealHealChance) t.push({ text: `封回血 ${Math.round(def.sealHealChance * 100)}%`, tone: 'text-breeze/80' })
  if (def.subHits && def.subHits > 1) t.push({ text: `${def.subHits} 连`, tone: 'text-breeze/80' })
  return t
}

/** 卡片左侧战法色条:按主导战法取一枚主题色(不新造色板) */
function skillAccent(def: SkillDef): string {
  if (def.controlType) return 'bg-twilight/70'
  if (def.sealHealChance) return 'bg-breeze/70'
  if (def.subHits && def.subHits > 1) return 'bg-breeze/70'
  if (def.damageCoef >= 1.5) return 'bg-sunset-soft/70'
  return 'bg-sunset/60'
}
</script>

<template>
  <!-- 装配栏:主修一位 + 辅修 N 位,空位显式画出「空」。点某一格即换那一格的功法 -->
  <section class="card" data-block="mounts">
    <div class="flex items-center justify-between">
      <span class="text-xs text-sunset-soft">所修(装配)</span>
      <span class="text-[10px] text-ink/40">主修 1 位 · 辅修 {{ cult.subSlots }} 位 · 点卡片即换</span>
    </div>

    <!-- 主修位:点一下换主修 -->
    <button
      type="button"
      class="block w-full rounded border px-2 py-1.5 text-left transition-colors"
      :class="[
        mainMounted ? 'border-sunset/50 bg-sunset/5 hover:border-sunset' : 'border-dashed border-hairline-strong hover:border-sunset/50',
        picking?.kind === 'main' ? 'border-sunset' : ''
      ]"
      data-mount-main="1"
      @click="openPick('main')"
    >
      <div class="flex items-center justify-between">
        <span class="text-[10px] text-ink/45">主修</span>
        <span v-if="mainMounted" class="text-[10px] text-sunset/80">第 {{ cult.levelOf(mainMounted.id) }}/{{ mainMounted.maxLevel }} 层</span>
        <span v-else class="text-[10px] text-ink/35">点击装配</span>
      </div>
      <template v-if="mainMounted">
        <div class="mt-0.5 text-sm text-sunset-soft">
          {{ mainMounted.name }}
          <small class="text-ink/40">{{ mainMounted.quality }}品</small>
        </div>
        <div class="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-sunset/80">
          <span v-for="m in currentModsOf(mainMounted.id)" :key="m.key">{{ m.label }} {{ m.text }}</span>
        </div>
      </template>
      <p v-else class="mt-0.5 text-[11px] text-ink/35">空 —— 主修决定战法起手与悟道分支</p>
    </button>

    <!-- 辅修位:点某一格即换那一格的功法 -->
    <div class="grid grid-cols-1 gap-1.5" :class="cult.subSlots > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'">
      <button
        v-for="m in subMounts" :key="m.slot"
        type="button"
        class="block w-full rounded border px-2 py-1.5 text-left transition-colors"
        :class="[
          m.def ? 'border-hairline-strong bg-canvas-card/40 hover:border-sunset/50' : 'border-dashed border-hairline-strong hover:border-sunset/50',
          picking?.kind === 'sub' && picking?.slot === m.slot ? 'border-sunset' : ''
        ]"
        data-mount-sub="1"
        @click="openPick('sub', m.slot)"
      >
        <div class="flex items-center justify-between">
          <span class="text-[10px] text-ink/45">辅修{{ m.name }}</span>
          <span v-if="m.def" class="text-[10px] text-ink/40">{{ cult.levelOf(m.def.id) }}/{{ m.def.maxLevel }} 层</span>
          <span v-else class="text-[10px] text-ink/35">点击装配</span>
        </div>
        <template v-if="m.def">
          <div class="mt-0.5 truncate text-xs text-ink/85">{{ m.def.name }}</div>
          <div class="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-ink/50">
            <span v-for="x in currentModsOf(m.def.id)" :key="x.key">{{ x.label }} {{ x.text }}</span>
          </div>
        </template>
        <p v-else class="mt-0.5 text-[11px] text-ink/30">空</p>
      </button>
    </div>

    <!-- 选择面板:点开哪个槽,就列哪个槽的候选功法;选中即换 -->
    <div v-if="picking" class="space-y-1 rounded border border-sunset/40 bg-canvas-card/50 px-2 py-1.5" data-mount-picker="1">
      <div class="flex items-center justify-between">
        <span class="text-[10px] text-sunset/80">
          选择{{ picking.kind === 'main' ? '主修' : `辅修${SUB_SLOT_CN[picking.slot] ?? picking.slot + 1}` }} · 仅列已习得
        </span>
        <button class="btn btn-xs !text-ink/50" @click="picking = null">取消</button>
      </div>
      <p v-if="!candidates.length" class="text-[10px] text-ink/35">
        尚无已习得的{{ picking.kind === 'main' ? '主修类' : '辅修类' }}功法 —— 去下方「功法库」习得后即可装配。
      </p>
      <div v-else class="flex flex-wrap gap-1">
        <button
          v-for="g in candidates" :key="g.id"
          class="btn btn-xs" :style="{ color: qualityByRank(g.quality).color }"
          data-mount-option="1"
          @click="pick(g.id)"
        >{{ g.name }} <small class="text-ink/40">{{ g.quality }}品</small></button>
      </div>
      <button
        v-if="picking.kind === 'sub' && subMounts[picking.slot]?.def"
        class="btn btn-xs !text-ink/50" @click="clearSlot"
      >卸下此位</button>
    </div>

    <GuideLink legend="g_gongfa" />
  </section>

  <!-- 技能位:上场招式(技能书悟得 / 法宝寻获)。原先只在坊市·天机阁,现与功法/秘术同屏。 -->
  <section class="card" data-block="skill-slots">
    <div class="flex items-center justify-between">
      <span class="text-xs text-sunset-soft">技能位(上场招式)</span>
      <span class="text-[10px] text-ink/40">上场 {{ equippedCount }}/{{ cult.skillSlotCount }}</span>
    </div>
    <p class="text-[10px] leading-relaxed text-ink/40">
      读技能书悟得的招式、寻获法宝得来的主技能,在此上场 —— 与功法起手式、已悟秘术同池出招。
      <span class="text-ink/30">秘术不占技能位,随主修功法自动生效。</span>
    </p>
    <p v-if="!learnedOptions.length" class="text-[11px] text-ink/35">
      尚无招式 —— 坊市·天机阁以天机值(名声)换技能书,参悟后即可上场。
    </p>
    <div v-for="r in slotRows" :key="r.index" class="flex items-center gap-2">
      <span class="w-8 shrink-0 text-[10px] text-ink/40">位 {{ r.index + 1 }}</span>
      <button
        type="button"
        class="skill-slot block min-w-0 flex-1 rounded border px-2 py-1.5 text-left transition-colors"
        :class="r.skillId ? 'border-hairline-strong bg-canvas-card/40 hover:border-sunset/60'
                         : 'border-dashed border-hairline-strong hover:border-sunset/50'"
        data-skill-slot="1"
        @click="openSkillPick(r.index)"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="truncate text-xs" :class="r.skillId ? 'text-ink/90' : 'text-ink/35'">
            {{ r.skillId ? r.name : '（空位）点击选招' }}
          </span>
          <span v-if="r.def" class="shrink-0 text-[10px] text-sunset/70">
            伤害 ×{{ r.def.damageCoef }} · 发动 {{ Math.round(r.def.rate * 100) }}%
          </span>
        </div>
      </button>
    </div>

    <!-- 选招浮层:自底部升起,列出全部可上场招式;点选即装配并收起 -->
    <Transition name="sheet">
      <div
        v-if="skillPicking !== null"
        class="fixed inset-0 z-40 flex items-end justify-center bg-black/70"
        data-skill-picker="1"
        @click.self="closeSkillPick"
      >
        <div class="skill-sheet sheet-card w-full rounded-t-xl border-t border-sunset/40 bg-canvas pb-[env(safe-area-inset-bottom)]">
          <div class="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
            <span class="text-xs text-sunset-soft">
              第 {{ skillPicking + 1 }} 位 · 选择招式
              <small class="ml-1 text-ink/40">上场 {{ equippedCount }}/{{ cult.skillSlotCount }}</small>
            </span>
            <button class="btn btn-xs" @click="closeSkillPick">收起 ▾</button>
          </div>

          <div class="max-h-[60dvh] space-y-1 overflow-y-auto overscroll-contain p-2.5">
            <p v-if="!learnedOptions.length" class="py-4 text-center text-[11px] text-ink/35">
              尚无招式 —— 坊市·天机阁以天机值(名声)换技能书,参悟后即可上场。
            </p>

            <button
              v-for="(o, i) in learnedOptions" :key="o.id"
              type="button"
              class="skill-card stagger-row flex w-full items-stretch gap-2 rounded border p-2 text-left"
              :class="slotRows[skillPicking]?.skillId === o.id
                ? 'skill-card-on border-sunset bg-sunset/10'
                : 'border-hairline-strong bg-canvas-card/40 hover:border-sunset/70 hover:bg-hairline/50'"
              :style="{ animationDelay: `${i * 40}ms` }"
              @click="pickSkill(o.id)"
            >
              <span class="w-1 shrink-0 rounded-full" :class="skillDefOf(o.id) ? skillAccent(skillDefOf(o.id)!) : 'bg-ink/20'"></span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-1.5">
                  <span class="text-sm text-ink/90">{{ o.name }}</span>
                  <span
                    v-if="slotRows[skillPicking]?.skillId === o.id"
                    class="rounded bg-sunset/20 px-1 text-[10px] text-sunset-soft"
                  >已装</span>
                  <span
                    v-else-if="slotOfSkill(o.id) >= 0"
                    class="rounded bg-canvas-mid/60 px-1 text-[10px] text-ink/45"
                  >装于第 {{ slotOfSkill(o.id) + 1 }} 位</span>
                </span>
                <span v-if="skillDefOf(o.id)" class="mt-0.5 flex flex-wrap gap-x-2 text-[10px]">
                  <span v-for="t in skillTags(skillDefOf(o.id)!)" :key="t.text" :class="t.tone">{{ t.text }}</span>
                </span>
                <span v-if="skillDefOf(o.id)" class="mt-0.5 block truncate text-[10px] text-ink/35">{{ skillDefOf(o.id)!.source }}</span>
              </span>
            </button>

            <button
              v-if="slotRows[skillPicking]?.skillId"
              class="btn btn-xs mt-1 w-full !text-ink/55"
              @click="pickSkill('')"
            >卸下此位</button>
          </div>
        </div>
      </div>
    </Transition>
  </section>

  <div v-if="canBranch" class="card border-sunset/60">
    <div class="text-xs text-sunset-soft">主修已圆满 —— 悟道择支</div>
    <div v-for="b in mainBranches" :key="b.id" class="flex justify-between text-sm">
      <span>{{ b.name }}<small class="ml-1 text-ink/40">{{ b.desc }}</small></span>
      <button class="btn btn-xs" @click="choose(b.id)">择此</button>
    </div>
  </div>

  <!-- 已习得:装配状态 + 当前加成 + 下一层预告 + 技能 + 分支 -->
  <section v-if="learnedGongfa.length" class="space-y-1">
    <h3 class="card-title">已习得({{ learnedGongfa.length }})</h3>
    <div v-for="g in learnedGongfa" :key="g.id" class="card" data-gongfa="1">
      <!-- 抬头:装配印章 + 名 + 层数 -->
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <span class="grid h-5 w-5 shrink-0 place-items-center rounded font-kai text-[11px]"
                :class="mountStateOf(g.id).kind === 'main' ? 'bg-sunset/20 text-sunset-soft'
                  : mountStateOf(g.id).kind === 'sub' ? 'bg-jade/15 text-breeze'
                  : 'bg-ink/8 text-ink/40'"
                style="float: left; margin-right: 6px"
          >{{ mountStateOf(g.id).kind === 'main' ? '主' : mountStateOf(g.id).kind === 'sub' ? '辅' : '闲' }}</span>
          <span v-if="contentMotif('gongfa', g.id)" class="grid h-5 w-5 shrink-0 place-items-center rounded" style="float: left; margin-right: 4px" :style="{ color: qualityByRank(g.quality).color }">
            <ContentMotif :name="contentMotif('gongfa', g.id)!" :size="15" />
          </span>
          <span class="text-sm">{{ g.name }}</span>
          <small class="ml-1 text-ink/40">{{ g.quality }}品 · {{ g.type === 'main' ? '主修类' : g.type === 'sub' ? '辅修类' : '秘术' }}</small>
          <span class="ml-1 rounded px-1 text-[10px]"
                :class="mountStateOf(g.id).kind === 'none' ? 'text-ink/35' : 'text-sunset-soft'"
          >{{ mountStateOf(g.id).label }}</span>
        </div>
        <span class="shrink-0 text-xs text-sunset">{{ cult.levelOf(g.id) }}/{{ g.maxLevel }} 层</span>
      </div>

      <div class="text-xs text-ink/50">{{ g.desc }}</div>

      <!-- 当前加成:这一部此刻给你什么 -->
      <div v-if="currentModsOf(g.id).length" class="flex flex-wrap gap-x-2 gap-y-0.5 rounded bg-canvas-card/60 px-2 py-1 text-[10px]">
        <span class="text-ink/40">当前</span>
        <span v-for="m in currentModsOf(g.id)" :key="m.key" class="text-sunset/85">{{ m.label }} {{ m.text }}</span>
      </div>

      <!-- 下一层预告:只列会涨的那些 -->
      <div v-if="nextModsOf(g.id).length" class="flex flex-wrap gap-x-2 text-[10px] text-breeze/75">
        <span class="text-ink/35">下层 +</span>
        <span v-for="m in nextModsOf(g.id)" :key="m.key">{{ m.label }} {{ statValueText(m.key, m.delta) }}</span>
      </div>

      <!-- 起手式:战斗里真的会发动的那个技能 -->
      <div v-if="g.skill" class="rounded border border-hairline px-2 py-1 text-[10px]">
        <span class="text-ink/40">起手式</span>
        <span class="text-ink/75">「{{ g.skill.name }}」</span>
        <span class="text-ink/50">伤害 ×{{ g.skill.mult }} · 发动 {{ Math.round(g.skill.rate * 100) }}%</span>
        <span v-if="g.skill.stun" class="text-sunset-soft/70">· 震慑 {{ Math.round(g.skill.stun * 100) }}%</span>
        <span v-if="g.skill.heal" class="text-breeze/70">· 回春 {{ Math.round(g.skill.heal * 100) }}%</span>
        <span v-if="g.skill.shield" class="text-breeze/70">· 结盾 {{ Math.round(g.skill.shield * 100) }}%</span>
        <span v-if="g.skill.hits && g.skill.hits > 1" class="text-ink/50">· {{ g.skill.hits }} 连</span>
      </div>

      <!-- 秘术:练到 unlockLevel 层自悟的第二技能,与起手式同在战斗权重池里 -->
      <div v-if="g.mystic" class="rounded border px-2 py-1 text-[10px]"
           :class="mysticUnlocked(g) ? 'border-sunset/50 bg-sunset/5' : 'border-hairline'"
           data-block="mystic">
        <span :class="mysticUnlocked(g) ? 'text-sunset-soft' : 'text-ink/40'">秘术</span>
        <span class="text-ink/75">「{{ g.mystic.name }}」</span>
        <span v-if="mysticUnlocked(g)" class="text-ink/50">
          伤害 ×{{ g.mystic.skill.mult }} · 发动 {{ Math.round(g.mystic.skill.rate * 100) }}%
        </span>
        <span v-else class="text-sunset-soft/70">练至 {{ g.mystic.unlockLevel }} 层领悟(现 {{ levelOf(g.id) }} 层)</span>
        <template v-if="mysticUnlocked(g)">
          <span v-if="g.mystic.skill.stun" class="text-sunset-soft/70">· 震慑 {{ Math.round(g.mystic.skill.stun * 100) }}%</span>
          <span v-if="g.mystic.skill.heal" class="text-breeze/70">· 回春 {{ Math.round(g.mystic.skill.heal * 100) }}%</span>
          <span v-if="g.mystic.skill.shield" class="text-breeze/70">· 结盾 {{ Math.round(g.mystic.skill.shield * 100) }}%</span>
          <span v-if="g.mystic.skill.hits && g.mystic.skill.hits > 1" class="text-ink/50">· {{ g.mystic.skill.hits }} 连</span>
        </template>
        <div class="mt-0.5 text-ink/45">{{ g.mystic.desc }}</div>
        <!-- 玩家最常问的「秘术怎么装」:答案是没有「装」这个动作 —— 它随主修功法派生 -->
        <div class="mt-0.5 text-ink/35">秘术无装配步骤:设为主修后,练至 {{ g.mystic.unlockLevel }} 层即自动生效。</div>
      </div>

      <!-- 可悟分支:只对主修类显示(分支只对主修生效) -->
      <div v-if="g.type === 'main' && branchRowsOf(g.id).length" class="rounded border border-hairline px-2 py-1 text-[10px]">
        <span class="text-ink/40">悟道分支</span>
        <template v-if="cult.gongfaBranch[g.id]">
          <span class="text-gold-ink">
            {{ branchRowsOf(g.id).find(b => b.id === cult.gongfaBranch[g.id])?.name ?? '已择' }}
          </span>
          <span class="text-ink/45">(已定,不可改)</span>
        </template>
        <span v-else class="text-ink/40">
          圆满后可择:
          <span v-for="b in branchRowsOf(g.id)" :key="b.id" class="ml-1 text-ink/60">{{ b.name }}</span>
        </span>
      </div>

      <div class="flex flex-wrap gap-1">
        <button v-if="!cult.isMaxed(g.id)" class="btn btn-xs" @click="learnGongfa(g.id)">修炼</button>
        <span v-else class="rounded bg-sunset/10 px-2 py-0.5 text-[10px] text-sunset-soft">已圆满</span>
        <button v-if="g.type === 'main'" class="btn btn-xs" :disabled="cult.mainGongfa === g.id" @click="toggleMain(g.id)">
          {{ cult.mainGongfa === g.id ? '主修中' : '设为主修' }}
        </button>
        <!-- 辅修位随藏经阁解锁(默认 2;藏经阁 3 级开第 3)。按 subSlots 渲染,不再写死两个 -->
        <template v-if="g.type === 'sub'">
          <button
            v-for="slot in cult.subSlots" :key="'sub' + slot"
            class="btn btn-xs"
            :disabled="cult.subGongfa[slot - 1] === g.id"
            @click="cult.setSub(slot - 1, g.id)"
          >{{ cult.subGongfa[slot - 1] === g.id ? `在辅修${SUB_SLOT_CN[slot - 1] ?? slot}` : `装入辅修${SUB_SLOT_CN[slot - 1] ?? slot}` }}</button>
        </template>
        <!-- 已装配的可以卸下(空出位子给别人) -->
        <button
          v-if="mountStateOf(g.id).kind === 'sub'"
          class="btn btn-xs !text-ink/50"
          @click="unequipSub(g.id)"
        >卸下</button>
      </div>
    </div>
  </section>

  <InkEmpty v-else text="尚未习得功法。" class="card" />

  <!-- 功法库:按层归置。层未开则写明所需境界,而不是灰一片 -->
  <section class="card">
    <button class="flex w-full items-center justify-between text-xs" @click="showLearnable = !showLearnable">
      <span class="text-ink/55">功法库(可习 {{ learnableGongfa.length }})</span>
      <span class="text-ink/35">{{ showLearnable ? '收起 ▾' : '展开 ▸' }}</span>
    </button>
    <template v-if="showLearnable">
      <!-- 库长且按层折叠,先给一条按名检索的路 -->
      <div class="flex items-center gap-1.5">
        <input
          v-model="libQ"
          type="search"
          class="min-w-0 flex-1 rounded border border-hairline-strong bg-canvas/60 px-2 py-1 text-xs text-ink outline-none placeholder:text-ink/30 focus:border-sunset/60"
          placeholder="按名检索功法"
          aria-label="按名检索功法"
        />
        <span v-if="libQ.trim()" class="tnum shrink-0 text-[10px] text-ink/40">筛出 {{ libShown }} 部</span>
      </div>
      <p v-if="libQ.trim() && !libView.length" class="text-[11px] text-ink/40">功法库里没有匹配的功法。</p>
      <div v-for="g in libView" :key="g.tier.id" class="space-y-1 border-t border-hairline pt-1.5 first:border-t-0">
        <div class="flex items-center justify-between">
          <span class="text-[11px]" :class="g.open ? 'text-sunset-soft' : 'text-ink/40'">
            {{ g.tier.name }}层 <small class="text-ink/35">{{ g.items.length }} 部</small>
          </span>
          <span v-if="!g.open" class="text-[10px] text-sunset-soft/70">需更高境界</span>
        </div>
        <p class="text-[10px] text-ink/35">{{ g.tier.desc }}</p>
        <div v-for="d in g.items" :key="d.id" class="space-y-0.5 rounded border border-hairline px-2 py-1.5" :class="!g.open && 'opacity-50'">
          <div class="flex items-center gap-1.5 text-sm">
            <span v-if="contentMotif('gongfa', d.id)" class="grid h-5 w-5 shrink-0 place-items-center rounded" :style="{ color: qualityByRank(d.quality).color }">
              <ContentMotif :name="contentMotif('gongfa', d.id)!" :size="15" />
            </span>
            <span>
              {{ d.name }}
              <small class="ml-1 text-ink/40">{{ d.quality }} 品 · {{ d.type === 'main' ? '主修' : d.type === 'sub' ? '辅修' : '秘术' }}</small>
            </span>
          </div>
          <div class="text-[10px] text-ink/45">{{ d.desc }}</div>
          <div v-if="d.skill" class="text-[10px] text-sunset/70">起手式「{{ d.skill.name }}」×{{ d.skill.mult }}</div>

          <!-- 来路:品级越高,路越窄 —— 把「难得」讲清楚,而不是只灰一个按钮 -->
          <div class="space-y-0.5 rounded bg-canvas-card/50 px-1.5 py-1">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-ink/45">来路</span>
              <span class="text-ink/35">难度 {{ difficultyOf(d.id).toFixed(1) }}/6</span>
            </div>
            <div v-for="(pa, i) in pathsFor(d.id)" :key="i" class="flex items-start gap-1 text-[10px] text-ink/55">
              <span class="shrink-0 text-sunset/80">{{ pa.meta.glyph }} {{ pa.meta.name }}</span>
              <span class="min-w-0 text-ink/45">{{ pa.detail }}</span>
            </div>
          </div>

          <div class="flex flex-wrap gap-1">
            <!-- 坊市:有价之物 -->
            <button
              v-if="pathsFor(d.id).some(p => p.source === 'market')"
              class="btn btn-xs"
              :disabled="player.major < d.minMajor"
              @click="buyGongfa(d.id)"
            >买({{ priceOf(d).toLocaleString() }})</button>
            <!-- 悟道:境界与道韵都够才可悟 -->
            <button
              v-if="pathsFor(d.id).some(p => p.source === 'insight')"
              class="btn btn-xs"
              :disabled="!canObtainByInsight(d, player.major, res.wudao)"
              @click="learnByInsight(d.id)"
            >悟道</button>
            <!-- 掉落/际遇/试炼:给出条件,不能直接学 -->
            <span
              v-for="(pa, i) in pathsFor(d.id).filter(p => p.source === 'loot' || p.source === 'event' || p.source === 'trial')"
              :key="'w' + i"
              class="rounded border border-dashed border-hairline-strong px-1.5 py-0.5 text-[10px] text-ink/40"
            >{{ pa.meta.name }}可得</span>
          </div>
          <div class="text-[10px] text-ink/35">灵石 {{ res.spiritStone.m >= 1e4 ? (res.spiritStone.m / 1e4).toFixed(1) + '万' : Math.round(res.spiritStone.m) }} · 道韵 {{ Math.floor(res.wudao) }}</div>
        </div>
      </div>
    </template>
  </section>
</template>
