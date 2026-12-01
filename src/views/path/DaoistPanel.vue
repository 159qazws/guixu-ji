<script setup lang="ts">
/**
 * 道侣:女神与战神名册(§7)(自 PathView 拆出)。
 *
 * 与「友人」页各论各的 —— 那边是路上遇见的人。这里:
 *   · 女神不出战,借力加主角全基础属性;战神出战,自身战力计入主体;
 *   · 上阵至多 COMPANION_DEPLOY_MAX 位,可各佩一件法宝,其主技能随道侣出手(§3.6);
 *   · 缘契靠双修(每日一次,耗灵石)与赠礼(每日一次,投其所好)养成,
 *     至 30 / 60 / 90 各开一段专属剧情并添一档借力加成;
 *     两位出战神态道侣缘契都过 DAOIST_DUO_MIN_BOND「同心」,战斗里多一记同心合击。
 *
 * 总加成直读 comp.daoistTotalPct 这唯一出口,面板不自己拼一套;
 * 三段专属剧情的展开交给父层的 LoreModal(经 `read-lore` 事件上报)。
 */
import { computed } from 'vue'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useCultivation } from '@/stores/cultivation'
import { useUi } from '@/stores/ui'
import { useCompanions } from '@/stores/companions'
import {
  CARD_COST_BY_QUALITY, COMPANION_DEPLOY_MAX, DAOISTS, DAOIST_QUALITIES, DAOIST_QUALITY_COLORS,
  DAOIST_BOND_MAX, DAOIST_DUO_MIN_BOND, DAOIST_STAR_MAX, DAOIST_STAR_PCT, DUAL_COST_BY_QUALITY,
  CARD_TO_STAR_RATIO, SOUL_TO_STAR, GOD_SKILL_MAX_LEVEL,
  REFINE_ODDS, REFINE_STEP, bondLabelOf, bondPctBonus, bondTierOf, cardNameOf, daoistDef, daoistDuoOf,
  daoistStarCostOf, daoistTotalPct, godSkillPctAt, levelUpCostOf, marrowPctBonus, warriorPower,
  canAscendToImmortal
} from '@/data/companions'
import { loreOfDaoist } from '@/data/daoistLore'
import { herbDef } from '@/data/herbs'
import { artifactSkillName } from '@/data/artifactSkills'
import { XISUI_DAN_ID } from '@/core/loot'
import type { DaoistQuality, DaoistState } from '@/data/companions'
import type { DaoistType } from '@/types'
import type { LoreModalData } from './LoreModal.vue'
import { artOf } from '@/data/art'
import { fmt } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import GuideLink from '@/components/GuideLink.vue'

const emit = defineEmits<{ (e: 'read-lore', data: LoreModalData): void }>()

const res = useResources()
const inv = useInventory()
const cult = useCultivation()
const ui = useUi()
const comp = useCompanions()

/** 激活卡量阶梯:下品 30 / 中品 50 / 上品 80 / 极品 120 —— 从表里生成,免得改价时文案跟不上 */
const cardCostLine = DAOIST_QUALITIES.map((q) => `${q} ${CARD_COST_BY_QUALITY[q]}`).join(' / ')

/** 道侣全表:未激活的也列出来(写明材料),不藏门槛 */
const daoistRows = computed(() => DAOISTS.map((def) => {
  const st = comp.daoistStateOf(def.id)
  // 总加成直读唯一出口(神通 + 洗练 + 缘契 + 洗髓),面板不再自己拼一套
  const totalPct = st ? daoistTotalPct(def, st) : 0
  const bond = st?.bond ?? 0
  const loreSeen = st?.loreSeen ?? 0
  const loreList = loreOfDaoist(def.id)
  const stars = st ? comp.daoistStarOf(def.id) : 0
  return {
    def,
    active: !!st?.active,
    mode: (st?.mode ?? 'goddess') as DaoistType,
    level: st?.level ?? 0,
    refine: st?.refine ?? 0,
    marrow: st?.marrow ?? 0,
    stars,
    starCost: st ? daoistStarCostOf(def, stars) : undefined,
    rebornCount: st?.rebornCount ?? 0,
    ascended: !!st?.ascended,
    totalPct,
    power: st ? warriorPower(def, st) : 0,
    soulHave: comp.soulCountOf(def.id),
    skillPct: st ? godSkillPctAt(def, st.level) : 0,
    ascendGate: st ? canAscendToImmortal(st) : { ok: false, reason: '尚未激活' },
    // §3.6 出战与佩戴:出战中 / 该道侣所佩法宝技能
    deployed: comp.isDeployed(def.id),
    artifactSkillId: comp.companionSkills[def.id] ?? '',
    // 缘契:阶位 / 数值 / 下一阶升阶价 / 今日名额 / 三段剧情状态
    bond,
    bondLabel: bondLabelOf(bond),
    bondTier: bondTierOf(bond),
    bondPct: bondPctBonus(bond),
    marrowPct: marrowPctBonus(st?.marrow ?? 0),
    dualCost: DUAL_COST_BY_QUALITY[def.quality],
    dualUsed: comp.dualUsedToday(def.id),
    giftUsed: comp.giftUsedToday(def.id),
    giftName: herbDef(def.gift.material)?.name ?? def.gift.material,
    giftHave: inv.materialCount(def.gift.material),
    levelCost: st ? levelUpCostOf(def, st.level) : levelUpCostOf(def, 0),
    loreSeen,
    loreList,
    nextLore: st ? comp.nextDaoistLore(def.id) : null
  }
}))

/** 同心合击是否已成型:两位出战神态道侣缘契都过「同心」 */
const duoReady = computed(() => !!daoistDuoOf(
  comp.deployed
    .map((id) => comp.daoistStateOf(id))
    .filter((s): s is DaoistState => !!s && s.active)
))

/** 可给道侣佩戴的法宝主技能集合:主角已寻获的那些(§6.1) */
const artifactSkillOptions = computed(() =>
  cult.ownedArtifactSkills.map((id) => ({ id, name: artifactSkillName(id) }))
)

function doActivateDaoist(id: string) {
  const r = comp.activateDaoist(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`${daoistDef(id)?.name ?? '道侣'}已入你门下`, 'good')
}

/** 道侣头像:圆底与描边按品阶上色。有立绘则铺图、无立绘回退名字首字 */
function avatarStyle(q: DaoistQuality, withArt = false) {
  const c = DAOIST_QUALITY_COLORS[q]
  // 有立绘时底色压成玄墨,让透明底的胸像衬得出来;品阶色只剩外圈那道光。
  return {
    backgroundColor: withArt ? '#141a24' : c,
    boxShadow: `inset 0 0 0 1px rgb(0 0 0 / 0.25), 0 0 0 1px ${c}, 0 0 10px -2px ${c}`
  }
}

/** 品阶徽标:与头像同色系,取代原先那块死灰底 */
function qualityStyle(q: DaoistQuality) {
  const c = DAOIST_QUALITY_COLORS[q]
  return { color: c, background: `${c}1a`, borderColor: `${c}66` }
}

/** 女神(不出战,借力加主角全基础属性)/ 战神(出战,自身战力计入)—— 随时可改 */
function doSetDaoistMode(id: string, mode: DaoistType) {
  const r = comp.setDaoistMode(id, mode)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
/** §3.6 上阵/下阵:至多 COMPANION_DEPLOY_MAX 位道侣可出战 */
function doDeploy(id: string, on: boolean) {
  const r = comp.deployCompanion(id, on)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
/** §3.6 给道侣佩戴法宝(其主技能随道侣出战);传空串即卸下 */
function doSetCompanionSkill(id: string, skillId: string) {
  const r = comp.setCompanionSkill(id, skillId)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(skillId ? `已佩「${artifactSkillName(skillId)}」` : '已卸下法宝', 'info')
}
function doLevelUp(id: string, cur: number) {
  if (cur >= GOD_SKILL_MAX_LEVEL) return
  const r = comp.levelUpDaoist(id, 1)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

// ---------- 缘契:双修 / 赠礼 / 专属剧情 ----------

function doDualCultivate(id: string) {
  const r = comp.dualCultivate(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  const st = comp.daoistStateOf(id)
  ui.toast(
    `双修有成:缘契 +${r.bondGain}${r.tierUp ? ` · 至「${bondLabelOf(st?.bond ?? 0)}」` : ''}`,
    'good'
  )
}

function doGiftDaoist(id: string) {
  const r = comp.giftDaoist(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  const st = comp.daoistStateOf(id)
  ui.toast(
    `礼已收下:缘契 +${r.bondGain}${r.tierUp ? ` · 至「${bondLabelOf(st?.bond ?? 0)}」` : ''}`,
    'good'
  )
}

function doReadDaoistLore(id: string, index: number) {
  const row = daoistRows.value.find((r) => r.def.id === id)
  const l = row?.loreList.find((x) => x.index === index)
  if (!l) return
  const r = comp.markDaoistLoreSeen(id, index)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  emit('read-lore', { title: l.title, text: l.text, closing: l.closing })
  if (r.expGain > 0) ui.toast(`得修为 ${fmt(r.expGain)}`, 'good')
}

// ---------- 洗练 / 洗髓 ----------
/** 洗练:概率明示(不做原作「降低不提示」的陷阱),结果随掷出即落 */
function doRefine(id: string) {
  const r = comp.refineDaoist(id)
  if (!r) { ui.toast('尚未激活此道侣', 'bad'); return }
  ui.toast(
    `洗练${r.improved ? '有成' : '走火'}:${(r.next * 100).toFixed(0)}%(${r.delta >= 0 ? '+' : ''}${(r.delta * 100).toFixed(0)}%)`,
    r.improved ? 'good' : 'bad'
  )
}
/** 投一颗洗髓丹,累一点洗髓值 */
function doMarrow(id: string) {
  if (!inv.spendMaterial(XISUI_DAN_ID, 1)) { ui.toast('没有洗髓丹', 'bad'); return }
  comp.marrowDaoist(id, 1)
}
function doReturnMarrow(id: string) {
  const back = comp.returnMarrow(id)
  ui.toast(back > 0 ? `归劫返还洗髓值 ${back}` : '无可返还的洗髓值', back > 0 ? 'good' : 'info')
}
function doRebornDaoist(id: string) {
  const r = comp.rebornDaoist(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`道侣转生:洗髓值全额返还 ${r.marrowReturned}`, 'good')
}
function doAscendDaoist(id: string) {
  const r = comp.ascendDaoist(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`${daoistDef(id)?.name ?? '道侣'}已接引仙界`, 'good')
}

// ---------- 重复卡转化 / 升星 ----------
/** 富余人物卡 → 星魂(按档位比值,先验后扣由 store 保证) */
function doConvertCards(q: DaoistQuality) {
  const r = comp.convertCards(q, 1)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`${cardNameOf(q)} ${r.converted} 张化星魂 +${r.gained}`, 'good')
}
/** 已激活道侣的多余灵魂 → 星魂 */
function doConvertSoul(id: string) {
  const r = comp.convertSoul(id, 1)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`余魂化星魂 +${r.gained}`, 'good')
}
/** 星魂 + 灵石 → 星阶(加成走 daoistTotalPct 唯一出口) */
function doStarUp(id: string) {
  const r = comp.starUpDaoist(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`星阶点亮 —— ${r.stars} 星`, 'good')
}
</script>

<template>
  <section class="card text-xs text-ink/50">
    道侣名册。<b class="text-ink/70">女神</b>不出战,借力加主角全基础属性;
    <b class="text-ink/70">战神</b>出战,自身战力计入主体。
    <div class="mt-1 text-ink/40">
      激活需人物卡与灵魂,来路各不相同(客栈 / 蟠桃园 等),每张卡上都写着。
    </div>
  </section>

  <!-- §7 道侣:激活 / 女神战神 / 神通 / 洗练洗髓 / 接引仙界 -->
  <section class="card" data-block="daoist">
    <div class="flex items-center justify-between">
      <h3 class="card-title">道侣 · 女神与战神</h3>
      <span class="text-[10px] text-ink/50">已激活 {{ comp.activeDaoists.length }}</span>
    </div>
    <div class="gx-rule" />
    <!-- 四档人物卡存量:人物品级分四档,卡也跟着分四档,各攒各的 -->
    <div class="flex flex-wrap gap-1.5" data-card-stock="1">
      <span v-for="q in DAOIST_QUALITIES" :key="q"
            class="rounded border px-1 text-[10px]" :style="qualityStyle(q)">
        {{ cardNameOf(q) }} ×{{ comp.cardCountOf(q) }}
      </span>
    </div>
    <!-- 重复卡转化:富余人物卡与多余灵魂 → 星魂,星魂只点亮星阶 -->
    <div class="mt-1 flex flex-wrap items-center gap-1.5" data-star-convert="1">
      <span class="rounded border border-sunset/40 bg-sunset/10 px-1 text-[10px] text-sunset-soft" data-star-souls="1">
        星魂 ×{{ comp.starSouls }}
      </span>
      <button v-for="q in DAOIST_QUALITIES" :key="q" class="btn btn-xs"
              :disabled="comp.cardCountOf(q) < CARD_TO_STAR_RATIO[q]"
              :data-convert-card="q" @click="doConvertCards(q)">
        化{{ q }}({{ CARD_TO_STAR_RATIO[q] }} 卡 → 1)
      </button>
    </div>
    <p class="text-[10px] leading-relaxed text-ink/45">
      激活后富余的<b class="text-ink/70">人物卡</b>(或已激活道侣的多余灵魂 ×{{ SOUL_TO_STAR }})
      可化为<b class="text-ink/70">星魂</b>;星魂只做一件事 —— 点亮道侣<b class="text-ink/70">星阶</b>,
      每星给神通总加成 +{{ (DAOIST_STAR_PCT * 100).toFixed(0) }}%,至 {{ DAOIST_STAR_MAX }} 星。
    </p>
    <p class="text-[10px] leading-relaxed text-ink/45">
      激活需<b class="text-ink/70">该道侣本档</b>的人物卡({{ cardCostLine }})+ 该道侣灵魂 ×1。二选一随时可改 ——
      <b class="text-ink/70">女神</b>不出战,借力加主角<b class="text-ink/70">全基础属性</b>;
      <b class="text-ink/70">战神</b>出战,<b class="text-ink/70">自身战力计入主体</b>。
      上阵至多 {{ COMPANION_DEPLOY_MAX }} 位,可各佩一件<b class="text-ink/70">法宝</b>,其主技能随道侣出手(§3.6)。
    </p>
    <p class="text-[10px] leading-relaxed text-ink/45">
      缘契靠<b class="text-ink/70">双修</b>(每日一次,耗灵石)与<b class="text-ink/70">赠礼</b>(每日一次,投其所好)
      养成,至 30 / 60 / 90 各开一段专属剧情,并添一档借力加成。
      两位出战神态道侣缘契都过 {{ DAOIST_DUO_MIN_BOND }}「同心」,战斗里多一记
      <b class="text-ink/70">同心合击</b>。
    </p>
    <div v-if="duoReady" class="rounded border border-sunset/40 bg-sunset/10 px-2 py-1 text-[10px] text-sunset-soft"
         data-duo="1">
      同心合击 · 已成型 —— 两位战神并肩,技能池多一记双人合招
    </div>
    <GuideLink legend="c_card" />
    <GuideLink legend="c_slot" />
  </section>

  <div v-for="row in daoistRows" :key="row.def.id" class="card"
       :class="row.active ? 'border-sunset/50' : 'opacity-70'" data-daoist="1">
    <div class="flex items-start justify-between gap-2">
      <div class="flex min-w-0 items-start gap-2">
        <span class="daoist-avatar font-kai"
              :class="{ 'daoist-avatar--art': !!artOf('daoist', row.def.id) }"
              :style="avatarStyle(row.def.quality, !!artOf('daoist', row.def.id))"
              :title="row.def.name" data-avatar="1">
          <img v-if="artOf('daoist', row.def.id)" class="daoist-avatar-img"
               loading="lazy" decoding="async"
               :src="artOf('daoist', row.def.id)!" :alt="row.def.name" />
          <template v-else>{{ row.def.name.slice(0, 1) }}</template>
        </span>
        <div class="min-w-0">
          <span class="text-sm" :class="row.active ? 'text-sunset-soft' : 'text-ink/60'">{{ row.def.name }}</span>
          <span class="ml-1 rounded border px-1 text-[10px]" :style="qualityStyle(row.def.quality)">{{ row.def.quality }}</span>
          <span class="ml-1 text-[10px] text-ink/40">神通 {{ row.def.godSkill.bonus }}</span>
          <span v-if="row.ascended" class="ml-1 rounded bg-sunset/15 px-1 text-[10px] text-sunset-soft" data-ascended="1">已接引</span>
        </div>
      </div>
      <span class="shrink-0 text-[10px] text-ink/45">{{ row.def.source }}</span>
    </div>
    <p class="text-[11px] leading-relaxed text-ink/55">{{ row.def.desc }}</p>

    <!-- 未激活:只列材料,不给「上阵」按钮 -->
    <div v-if="!row.active" class="flex flex-wrap items-center gap-1.5 border-t border-hairline pt-1.5">
      <span class="text-[10px] text-ink/40">
        需 {{ cardNameOf(row.def.quality) }} {{ row.def.activate.card }}(现 {{ comp.cardCountOf(row.def.quality) }}) ·
        灵魂 {{ row.def.activate.soul }}(现 {{ row.soulHave }})
      </span>
      <button class="btn btn-xs" @click="doActivateDaoist(row.def.id)" data-activate="1">激活</button>
    </div>

    <!-- 已激活:形态 / 神通 / 洗练 / 洗髓 / 接引 -->
    <template v-else>
      <div class="flex flex-wrap items-center gap-1.5 border-t border-hairline pt-1.5">
        <button class="btn btn-xs" :class="row.mode === 'goddess' ? 'btn-primary' : ''"
                @click="doSetDaoistMode(row.def.id, 'goddess')" data-mode="goddess">女神</button>
        <button class="btn btn-xs" :class="row.mode === 'warrior' ? 'btn-primary' : ''"
                @click="doSetDaoistMode(row.def.id, 'warrior')" data-mode="warrior">战神</button>
        <span class="text-[10px] text-ink/45">
          <template v-if="row.mode === 'goddess'">借力:全基础属性 +{{ (row.totalPct * 100).toFixed(1) }}%</template>
          <template v-else>出战:自身战力 {{ fmt(row.power) }}</template>
        </span>
      </div>

      <!-- §3.6 出战与佩戴法宝:出战中者所佩法宝的主技能才进战斗技能池 -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button class="btn btn-xs" :class="row.deployed ? 'btn-primary' : ''"
                @click="doDeploy(row.def.id, !row.deployed)" data-deploy="1">
          {{ row.deployed ? '下阵' : '上阵' }}
        </button>
        <span v-if="row.deployed" class="rounded bg-breeze/15 px-1 text-[10px] text-breeze" data-deployed="1">出战中</span>
        <span class="text-[10px] text-ink/45">至多 {{ COMPANION_DEPLOY_MAX }} 位出战</span>
        <select
          class="min-w-0 rounded border border-hairline bg-canvas/60 px-1.5 py-1 text-[11px] text-ink"
          :value="row.artifactSkillId"
          @change="doSetCompanionSkill(row.def.id, ($event.target as HTMLSelectElement).value)"
          data-companion-skill="1"
        >
          <option value="">（未佩法宝）</option>
          <option v-for="o in artifactSkillOptions" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
      </div>

      <div class="space-y-1">
        <div class="flex items-center justify-between text-[10px]">
          <span class="text-ink/45">
            神通 {{ row.level }}/{{ GOD_SKILL_MAX_LEVEL }} 阶 · 总加成 {{ (row.totalPct * 100).toFixed(1) }}%
            (18 阶上限 {{ (row.def.godSkill.capPct * 100).toFixed(0) }}%)
          </span>
          <button class="btn btn-xs" :disabled="row.level >= GOD_SKILL_MAX_LEVEL"
                  @click="doLevelUp(row.def.id, row.level)" data-levelup="1">
            升阶{{ row.level < GOD_SKILL_MAX_LEVEL ? `(${row.levelCost})` : '' }}
          </button>
        </div>
        <div class="h-1.5 overflow-hidden rounded bg-hairline">
          <div class="bar-fill h-full bg-sunset/70" :style="{ width: Math.min(100, row.level / GOD_SKILL_MAX_LEVEL * 100) + '%' }" />
        </div>
        <p class="text-[10px] text-ink/35" data-pct-breakdown="1">
          神通 {{ (row.skillPct * 100).toFixed(1) }}% + 洗练 {{ (row.refine * 100).toFixed(0) }}%
          + 缘契 {{ (row.bondPct * 100).toFixed(1) }}% + 洗髓 {{ (row.marrowPct * 100).toFixed(1) }}%
          + 星阶 {{ (row.stars * DAOIST_STAR_PCT * 100).toFixed(0) }}%
        </p>
      </div>

      <!-- 缘契:双修 / 赠礼每日各一次,门槛摆在明面上 -->
      <div class="space-y-1 rounded border border-hairline/70 bg-canvas-card/30 px-2 py-1" data-daoist-bond="1">
        <div class="flex items-center justify-between text-[10px]">
          <span class="text-ink/55">缘契 · {{ row.bondLabel }} {{ row.bond }}/{{ DAOIST_BOND_MAX }}</span>
          <span class="text-ink/35">阶 {{ row.bondTier }}/3 · 借力 +{{ (row.bondPct * 100).toFixed(0) }}%</span>
        </div>
        <div class="h-1.5 overflow-hidden rounded bg-hairline">
          <div class="bar-fill h-full bg-sunset/60" :style="{ width: row.bond + '%' }" />
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <button class="btn btn-xs" :disabled="row.dualUsed || gnValue(res.spiritStone) < row.dualCost"
                  @click="doDualCultivate(row.def.id)" data-dual="1">
            {{ row.dualUsed ? '今日已双修' : `双修(${row.dualCost} 灵石)` }}
          </button>
          <button class="btn btn-xs" :disabled="row.giftUsed || row.giftHave < row.def.gift.amount"
                  @click="doGiftDaoist(row.def.id)" data-gift="1">
            {{ row.giftUsed ? '今日已赠礼' : `赠礼(${row.giftName} ×${row.def.gift.amount})` }}
          </button>
          <span class="text-[10px] text-ink/35">现 {{ row.giftName }} {{ row.giftHave }}</span>
        </div>
        <!-- 三段专属剧情:缘契不到,话就不说 -->
        <div class="flex flex-wrap gap-1">
          <button v-for="l in row.loreList" :key="l.id" class="chip-ink !py-1 text-[10px]"
                  :class="row.loreSeen > l.index ? 'text-sunset/80' : (row.nextLore?.id === l.id ? '' : 'opacity-45')"
                  :disabled="row.loreSeen > l.index || row.nextLore?.id !== l.id"
                  @click="doReadDaoistLore(row.def.id, l.index)" data-daoist-lore="1">
            {{ row.loreSeen > l.index ? '已读 · ' : '' }}{{ l.title }}
            <span class="text-ink/30">(缘 {{ l.needBond }})</span>
          </button>
        </div>
      </div>

      <!-- 星阶:星魂点亮,每星 +1% 总加成(口径直读 daoistTotalPct) -->
      <div class="flex flex-wrap items-center gap-1.5" data-daoist-star="1">
        <span class="text-[10px] text-ink/45">
          星阶 {{ row.stars }}/{{ DAOIST_STAR_MAX }} · 总加成 +{{ (row.stars * DAOIST_STAR_PCT * 100).toFixed(0) }}%
        </span>
        <button v-if="row.starCost" class="btn btn-xs"
                :disabled="comp.starSouls < row.starCost.starSouls || gnValue(res.spiritStone) < row.starCost.stones"
                :data-starup="row.def.id" @click="doStarUp(row.def.id)">
          升星(魂 {{ row.starCost.starSouls }} + 灵石 {{ row.starCost.stones }})
        </button>
        <span v-else class="text-[10px] text-ink/35">已至满星</span>
        <button class="btn btn-xs" :disabled="row.soulHave <= 0"
                :data-convert-soul="row.def.id" @click="doConvertSoul(row.def.id)">
          化余魂({{ SOUL_TO_STAR }} 星魂)
        </button>
      </div>

      <!-- 洗练:概率明示,不做陷阱 UI -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button class="btn btn-xs" @click="doRefine(row.def.id)" data-refine="1">洗练</button>
        <span class="text-[10px] text-ink/45">
          洗练值 {{ (row.refine * 100).toFixed(0) }}% · 明示概率:提升 {{ (REFINE_ODDS.up * 100).toFixed(0) }}%
          / 双倍 {{ (REFINE_ODDS.double * 100).toFixed(0) }}% / 降低 {{ (REFINE_ODDS.down * 100).toFixed(0) }}%
          (每次 ±{{ (REFINE_STEP * 100).toFixed(0) }}%)
        </span>
      </div>

      <!-- 洗髓:累计 / 归劫返还 / 转生 -->
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-[10px] text-ink/45">
          洗髓值 {{ row.marrow }} · 借力 +{{ (row.marrowPct * 100).toFixed(1) }}%(封顶 10%) · 转生 {{ row.rebornCount }}
        </span>
        <button class="btn btn-xs" @click="doMarrow(row.def.id)" data-marrow="1">投洗髓丹</button>
        <button class="btn btn-xs" @click="doReturnMarrow(row.def.id)" data-return-marrow="1">归劫返还</button>
        <button class="btn btn-xs" @click="doRebornDaoist(row.def.id)" data-reborn="1">转生</button>
      </div>

      <!-- 接引仙界:一转 16 阶前置 -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button class="btn btn-xs" :disabled="!row.ascendGate.ok"
                @click="doAscendDaoist(row.def.id)" data-ascend="1">接引仙界</button>
        <span v-if="!row.ascendGate.ok && !row.ascended" class="text-[10px] text-ink/35">{{ row.ascendGate.reason }}</span>
      </div>
    </template>
  </div>
</template>
