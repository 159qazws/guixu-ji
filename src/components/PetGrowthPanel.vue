<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { useUi } from '@/stores/ui'
import { useResources } from '@/stores/resources'
import {
  PET_LEVEL_MAX, PET_RANK_MAX, PET_SKILL_MOD_CAP, PET_STAR_MAX, petDef, petSkillDef, petUnitStats
} from '@/data/pets'
import { PET_EGG_MATERIAL_ID, petObtainDifficulty, petPathsOf, petSourceDef } from '@/data/petSource'
import { materialDef } from '@/data/materials'
import { qualityByRank } from '@/data/qualities'
import { growthView, petStarCostOf } from '@/core/petTraining'
import { fuseCost as fuseCostOf } from '@/core/petFusion'
import { FUSE_MARK_MAX, FUSE_SCAR_MAX, FUSE_MARK_NOTES, fuseMarkMods } from '@/data/petFusion'
import { statLabel, statValueText } from '@/utils/statFormat'
import { fmtG, pct } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import type { StatMods } from '@/types'
import QualityTag from './QualityTag.vue'
import GlyphIcon from './GlyphIcon.vue'

/**
 * 灵兽养成面板(修炼 / 进化 / 神通)。
 *
 * 挂在道途 · 灵兽页:点一只已收服的兽进来,看它的属性 / 品质 / 来路,
 * 并做两件事 —— **吐纳**(逐层提折成比例)与 **升格**(提品阶,折成比例跳档),
 * 再替它**炼一门神通**。三者都真扣兽卵与灵石、真改档(见 stores/player)。
 *
 * 数值口径全部复用既有灵兽体系:三维取 petUnitStats(以主角为尺),
 * 神通词条并入 petMods —— 与本体 mods 同处合并,本页只做展示与触发。
 */
const props = defineProps<{ petId: string }>()
const emit = defineEmits<{ close: [] }>()

const player = usePlayer()
const inv = useInventory()
const ui = useUi()
const res = useResources()
const stonesHave = computed(() => gnValue(res.spiritStone))

const def = computed(() => petDef(props.petId))
const owned = computed(() => player.ownsPet(props.petId))
const rank = computed(() => player.petRankOf(props.petId))
const level = computed(() => player.petLevelOf(props.petId))
const stars = computed(() => player.petStarOf(props.petId))
const starCost = computed(() => (def.value ? petStarCostOf(def.value, stars.value) : undefined))
const view = computed(() => (def.value ? growthView(def.value, rank.value, level.value, stars.value) : null))
const step = computed(() => player.petNextStep(props.petId))
const equipped = computed(() => player.petSkillOf(props.petId))

const eggName = computed(() => materialDef(PET_EGG_MATERIAL_ID)?.name ?? '兽卵')
const eggHave = computed(() => inv.materialCount(PET_EGG_MATERIAL_ID))

/** 来路:谁给、从哪得、什么门槛 —— 与列表页同一份数据,不另抄一份文案 */
const paths = computed(() =>
  petPathsOf(props.petId).map((x) => ({ ...x, meta: petSourceDef(x.source) }))
)

/** 该兽自带的两条候选神通(至多装配其一) */
const candidates = computed(() =>
  (def.value ? def.value.skills.map((id) => petSkillDef(id)).filter((s): s is NonNullable<typeof s> => !!s) : [])
)

/** 出战三维:以主角为尺,按养成后的折成比例折算(与战斗快照同一把尺) */
const unit = computed(() => {
  const d = def.value
  if (!d) return null
  const hero = {
    attack: player.finalStats.attack,
    defense: player.finalStats.defense,
    maxHp: player.finalStats.maxHp,
    speed: player.finalStats.speed
  }
  return petUnitStats(d, hero, rank.value, level.value, stars.value)
})

function modLines(mods: StatMods): string[] {
  return Object.entries(mods)
    .filter(([, v]) => typeof v === 'number' && v !== 0)
    .map(([k, v]) => `${statLabel(k)} ${statValueText(k, v as number)}`)
}

/** 下一步:修炼一层 或 进化一次(消耗取 core/petTraining 的唯一算法) */
function doGrow() {
  const s = step.value
  if (!s) return
  const r = player.advancePetGrowth(props.petId)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(s.kind === 'rank' ? '形质升格 —— 品阶 +1' : `吐纳有成 —— 修为第 ${r.level} 层`, 'good')
}

// ---------- 升星:重复卡化灵魄,灵魄点亮星阶(每星 +1% 折算) ----------
function doStarUp() {
  const r = player.starUpPet(props.petId)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`星阶点亮 —— ${r.stars} 星`, 'good')
}

// ---------- 合契(参考 heChongRateData「合宠率」表) ----------
// 成率由这只兽**养成后的品阶**定,失败积「契痕」抬升下次成率(封顶);
// 契成得印记,印记词条并入既有灵兽面板出口 —— 单条 ≤4%,不新开注入路径。
const fuse = computed(() => player.petFuseInfo(props.petId))
const fuseCost = computed(() => (def.value ? fuseCostOf(def.value) : null))

function doFuse() {
  const r = player.fusePet(props.petId)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(
    r.success
      ? `契成 —— 得第 ${r.mark} 枚合契印记(耗卵 ${r.spentEggs}、灵石 ${r.spentStones})`
      : `契未成 —— 留一道契痕,下次更易(耗卵 ${r.spentEggs}、灵石 ${r.spentStones})`,
    r.success ? 'good' : 'info'
  )
}

// ---------- 神通:选择走共用底部选单(不用原生下拉) ----------
const picking = ref(false)
function pickSkill(id: string) {
  const ok = player.equipPetSkill(props.petId, id)
  picking.value = false
  if (!ok) { ui.toast('此兽学不得该神通', 'bad'); return }
  ui.toast(id ? '已炼成神通' : '已卸下神通', id ? 'good' : 'info')
}
</script>

<template>
  <section v-if="def" class="card" data-pet-growth="1">
    <div class="flex items-center justify-between gap-2">
      <span class="flex min-w-0 items-center gap-1.5">
        <GlyphIcon name="breath" :size="16" class="text-sunset" />
        <span class="truncate text-sm" :style="{ color: qualityByRank(view?.quality ?? def.quality).color }">
          {{ def.name }}
        </span>
        <QualityTag :rank="view?.quality ?? def.quality" compact />
      </span>
      <button class="btn btn-xs shrink-0" @click="emit('close')">返回</button>
    </div>

    <p class="mt-0.5 text-[11px] text-ink/55">{{ def.desc }}</p>

    <!-- 属性 / 出战折算(口径与战斗快照一致) -->
    <div class="mt-1.5 space-y-1 rounded border border-hairline px-2 py-1.5 text-[11px]">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-ink/70">
        <span>折成比例 {{ pct(view?.ratio ?? 0, 1) }}</span>
        <span class="text-ink/35">(未养成 {{ pct(view?.baseRatio ?? 0, 1) }})</span>
        <span>修行 {{ level }}/{{ PET_LEVEL_MAX }} 层</span>
        <span>升格 {{ rank }}/{{ PET_RANK_MAX }}</span>
        <span>星阶 {{ stars }}/{{ PET_STAR_MAX }}</span>
      </div>
      <div v-if="unit" class="flex flex-wrap gap-x-3 gap-y-0.5 text-ink/60" data-pet-unit="1">
        <span>攻 {{ fmtG(unit.attack) }}</span>
        <span>防 {{ fmtG(unit.defense) }}</span>
        <span>血 {{ fmtG(unit.maxHp) }}</span>
        <span>身法 {{ unit.speed }}</span>
      </div>
      <div class="text-[10px] text-ink/40">
        本体词条:{{ modLines(def.mods).join(' · ') || '无' }}
      </div>
      <div v-if="equipped" class="text-[10px] text-sunset/80">
        神通加成:{{ modLines(petSkillDef(equipped)?.mods ?? {}).join(' · ') }}
      </div>
      <div class="text-[10px] text-ink/35">
        随行时并入面板「灵兽」一路,不另开加成出口。
      </div>
    </div>

    <!-- 来路 -->
    <div class="mt-1.5 space-y-0.5 text-[10px] leading-relaxed">
      <div class="text-ink/40">来路 · 难度 {{ petObtainDifficulty(def).toFixed(1) }}/6</div>
      <div v-for="(path, i) in paths" :key="i" class="flex items-start gap-1.5">
        <span class="shrink-0 rounded bg-hairline px-1 text-sunset/80">{{ path.meta.glyph }}</span>
        <span class="text-ink/50">
          {{ path.meta.name }}<span class="text-ink/35"> · {{ path.detail }}</span>
        </span>
      </div>
    </div>

    <!-- 修炼 / 进化:一步一档,真扣兽卵与灵石 -->
    <div class="mt-1.5 rounded border border-hairline px-2 py-1.5 text-[11px]" data-pet-train="1">
      <template v-if="owned">
        <div v-if="step" class="flex items-center justify-between gap-2">
          <span class="min-w-0 truncate text-ink/60">
            {{ step.kind === 'rank' ? '升格:品阶 +1,折成比例跳档' : `吐纳:进第 ${step.nextLevel} 层` }}
            <span class="text-ink/35">
              · 耗 {{ eggName }} {{ step.cost.eggs }} 枚 + 灵石 {{ fmtG(step.cost.stones) }}
              (现有卵 {{ eggHave }})
            </span>
          </span>
          <button class="btn shrink-0 btn-xs" @click="doGrow" data-pet-grow-btn="1">
            {{ step.kind === 'rank' ? '升格' : '吐纳' }}
          </button>
        </div>
        <div v-else class="text-ink/45">已至化境 —— 此兽修为与形质俱满。</div>
        <div class="mt-0.5 text-[10px] text-ink/35">{{ step?.cost.note ?? '无可再进' }}</div>
      </template>
      <div v-else class="text-ink/45">尚未收服 —— 需先依来路取得,方可养成。</div>
    </div>

    <!-- 升星:重复获得的同种灵兽化作灵魄,灵魄只点亮这一根折成比例 -->
    <div class="mt-1.5 rounded border border-hairline px-2 py-1.5 text-[11px]" data-pet-star="1">
      <div class="flex items-center justify-between gap-2">
        <span class="flex items-center gap-1.5 text-ink/60">
          <GlyphIcon name="talisman" :size="13" />
          星阶 {{ stars }}/{{ PET_STAR_MAX }}
          <span class="text-ink/35">· 每星折成 +1%</span>
        </span>
        <span class="tnum text-ink/55" data-pet-essence="1">灵魄 {{ player.petEssence }}</span>
      </div>
      <div class="mt-0.5 text-[10px] text-ink/40">
        同种灵兽重复到手时自动化作灵魄(按品阶):一星 2 / 二星 4 / 三星 8。
      </div>
      <button
        v-if="owned && starCost"
        class="btn mt-1 w-full !text-xs"
        :disabled="player.petEssence < starCost.essence || stonesHave < starCost.stones"
        data-pet-star-btn="1" @click="doStarUp"
      >
        升星(灵魄 {{ starCost.essence }} + 灵石 {{ starCost.stones }})
      </button>
      <div v-else-if="owned" class="mt-0.5 text-[10px] text-ink/45">已至满星。</div>
      <div v-else class="mt-0.5 text-[10px] text-ink/45">尚未收服 —— 星阶无从点亮。</div>
    </div>

    <!-- 合契:以兽卵与灵石为礼,祈血脉相融(参考 heChongRateData) -->
    <div class="mt-1.5 rounded border border-hairline px-2 py-1.5 text-[11px]" data-pet-fuse="1">
      <div class="flex items-center justify-between gap-2">
        <span class="flex items-center gap-1.5 text-ink/60">
          <GlyphIcon name="talisman" :size="13" />
          合契 · {{ fuse.mark }}/{{ FUSE_MARK_MAX }} 印
          <span v-if="fuse.scar > 0" class="text-sunset-soft/85">· 契痕 {{ fuse.scar }}/{{ FUSE_SCAR_MAX }}</span>
        </span>
        <span class="tnum text-ink/55" data-pet-fuse-rate="1">成率 {{ pct(fuse.rate, 0) }}</span>
      </div>
      <div class="mt-0.5 text-[10px] text-ink/40">{{ FUSE_MARK_NOTES[fuse.mark] }}</div>
      <div v-if="fuseCost" class="mt-0.5 text-[10px] text-ink/35">
        礼:{{ eggName }} {{ fuseCost.eggs }} 枚 + 灵石 {{ fmtG(fuseCost.stones) }}(现有卵 {{ eggHave }})
        · 品阶越高越难契,屡败积契痕、下次更易
      </div>
      <div v-if="fuse.mark > 0" class="mt-0.5 text-[10px] text-breeze/80" data-pet-fuse-mods="1">
        印记加成:{{ modLines(fuseMarkMods(fuse.mark)).join(' · ') || '无' }}
      </div>
      <button
        class="btn mt-1 w-full !text-xs" :disabled="!fuse.canFuse"
        data-pet-fuse-btn="1" @click="doFuse"
      >
        {{ fuse.canFuse ? '行合契之礼' : fuse.reason }}
      </button>
    </div>

    <!-- 神通:自带两条候选,至多装配其一 -->
    <div class="mt-1.5 rounded border border-hairline px-2 py-1.5 text-[11px]" data-pet-skill="1">
      <div class="flex items-center justify-between gap-2">
        <span class="flex items-center gap-1.5 text-ink/60">
          <GlyphIcon name="talisman" :size="13" />
          神通 · {{ equipped ? (petSkillDef(equipped)?.name ?? equipped) : '未炼' }}
          <span class="text-ink/35">(单条 ≤{{ pct(PET_SKILL_MOD_CAP, 0) }})</span>
        </span>
        <button class="btn shrink-0 btn-xs" :disabled="!owned" @click="picking = true" data-pet-skills-btn="1">
          选择神通
        </button>
      </div>
      <div class="mt-0.5 text-[10px] text-ink/40">
        <template v-if="equipped">{{ petSkillDef(equipped)?.desc }}</template>
        <template v-else>此兽自带两条候选,炼其一即可 —— 词条随它并入你的面板。</template>
      </div>
    </div>

    <!-- 共用底部选单:选项 = 卸下 + 该兽自带候选 -->
    <Transition name="sheet">
      <div
        v-if="picking"
        class="fixed inset-0 z-40 flex items-end justify-center bg-black/70"
        data-pick-sheet="1"
        @click.self="picking = false"
      >
        <div class="sheet-card w-full rounded-t-xl border-t border-sunset/40 bg-canvas pb-[env(safe-area-inset-bottom)]">
          <div class="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
            <span class="text-xs text-sunset-soft">
              选择神通
              <small class="ml-1 text-ink/40">{{ def.name }}</small>
            </span>
            <button class="btn btn-xs" @click="picking = false">收起 ▾</button>
          </div>
          <div class="max-h-[60dvh] space-y-1 overflow-y-auto overscroll-contain p-2.5">
            <button
              type="button"
              class="skill-card flex w-full items-start gap-2 rounded border p-2 text-left"
              :class="equipped === '' ? 'skill-card-on border-sunset bg-sunset/10' : 'border-hairline-strong bg-canvas-card/40 hover:border-sunset/70'"
              data-pick-option="none"
              @click="pickSkill('')"
            >
              <span class="min-w-0 flex-1">
                <span class="text-xs text-ink/80">卸下神通</span>
                <span class="mt-0.5 block text-[10px] text-ink/45">不炼任何神通,只留本体词条。</span>
              </span>
              <GlyphIcon v-if="equipped === ''" name="check" :size="12" class="mt-0.5 shrink-0 text-sunset" />
            </button>

            <button
              v-for="s in candidates" :key="s.id"
              type="button"
              class="skill-card flex w-full items-start gap-2 rounded border p-2 text-left"
              :class="equipped === s.id
                ? 'skill-card-on border-sunset bg-sunset/10'
                : 'border-hairline-strong bg-canvas-card/40 hover:border-sunset/70 hover:bg-hairline/50'"
              :data-pick-option="s.id"
              @click="pickSkill(s.id)"
            >
              <span class="min-w-0 flex-1">
                <span class="truncate text-xs" :class="equipped === s.id ? 'text-sunset-soft' : 'text-ink/90'">
                  {{ s.name }}
                </span>
                <span class="mt-0.5 block text-[10px] text-ink/45">{{ s.desc }}</span>
                <span class="mt-0.5 block text-[10px] text-breeze/80">
                  {{ modLines(s.mods).join(' · ') }}
                </span>
              </span>
              <GlyphIcon v-if="equipped === s.id" name="check" :size="12" class="mt-0.5 shrink-0 text-sunset" />
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </section>
</template>
