<script setup lang="ts">
import { computed, ref } from 'vue'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { useUi } from '@/stores/ui'
import { artifactSkillById, artifactSkillName } from '@/data/artifactSkills'
import { skillById } from '@/data/tables/skills'
import { materialDef } from '@/data/materials'
import { affixDef } from '@/data/affixes'
import {
  BLOOD_DIRS, GUIYUAN_JADE_ID, MIWEN_STONE_ID, TAIYI_STONE_ID, TREASURE_BLOOD_CAP,
  TREASURE_FUJIAN_ID, TREASURE_LV_DMG_PER_LV, TREASURE_LV_MAX, TREASURE_LV_STONE_N,
  TREASURE_MAIN_LV_CAP, TREASURE_MAIN_LV_MAX, TREASURE_MANUAL_YUAN_PER_LV,
  TREASURE_MIWEN_GUARANTEE, TREASURE_PART_HP_PCT_PER_LV, TREASURE_REFINE_FUJIAN_COST,
  TREASURE_SHAHUA_ID, TREASURE_SOUL_ID, TREASURE_TEMPER_CAP_MAX, TREASURE_TEMPER_HIDDEN_STEPS,
  TREASURE_ZHICHI_ID, XUANZHEN_STONE_ID, freshTreasureGrowth, type BloodDir, type TreasureGrowth
} from '@/data/treasureGrowth'
import { attachmentHiddenAffixes, subSkillPool } from '@/core/treasureGrowth'
import { stoneByTier } from '@/core/formulas'
import { fmtG, pct } from '@/utils/format'
import InkEmpty from './InkEmpty.vue'

/**
 * 法宝成长链面板(§6.2–6.5)。
 *
 * 挂在行囊 · 法宝页:上面是「佩在身上的法宝」(主动效果那一层),这里是
 * 「已寻获的核心法宝(法宝主技能)」的**养成** —— 等级 / 灌魔 / 配件 / 秘籍 / 血练。
 * 数值与扣减都在 data/treasureGrowth 与 stores/cultivation,这里只做展示与触发(先问后扣)。
 *
 * 一件法宝一张折叠卡:默认收起,展开才看全套操作 —— 免得十来个按钮同时铺满一屏。
 */
const cult = useCultivation()
const inv = useInventory()
const ui = useUi()

/** 已寻获的核心法宝 + 它的成长账(账由 store 的 sanitize / grant 保证存在;
 *  极端坏档缺账时按「新账」显示 —— 任一动作都会在 store 里补上并持久化) */
const rows = computed(() =>
  cult.ownedArtifactSkills.map((id) => ({
    id,
    name: artifactSkillName(id),
    g: cult.treasureGrowth[id] ?? freshTreasureGrowth(),
    mainLv: cult.treasureMainLv(id)
  }))
)

/** 可灌入的子技能池(名称随 id 现取,表只此一处) */
const subPool = computed(() =>
  subSkillPool().map((id) => ({ id, name: skillById(id)?.name ?? id }))
)

// ---------- 逐件的临时输入(密文投入数 / 灌魔2 目标 / 血练目标向) ----------
const miwenN = ref<Record<string, number>>({})
const gumo2Pick = ref<Record<string, string>>({})
const bloodPick = ref<Record<string, BloodDir>>({})
function miwenNOf(id: string): number { return miwenN.value[id] ?? 1 }
function setMiwenN(id: string, v: string) {
  miwenN.value = { ...miwenN.value, [id]: Math.max(1, Math.floor(Number(v) || 1)) }
}
function gumo2Of(id: string): string { return gumo2Pick.value[id] ?? subPool.value[0]?.id ?? '' }
function setGumo2(id: string, v: string) { gumo2Pick.value = { ...gumo2Pick.value, [id]: v } }
function bloodOf(id: string, cur: BloodDir): BloodDir { return bloodPick.value[id] ?? cur }
function setBlood(id: string, v: string) { bloodPick.value = { ...bloodPick.value, [id]: v as BloodDir } }

const matName = (id: string) => materialDef(id)?.name ?? id
/** 各耗材现存量(显示用) */
const have = (id: string) => inv.materialCount(id)

/** 统一出口:调 store 动作,失败弹原因 —— 视图不写业务判定 */
function act(r: { ok: boolean; reason: string }, good: string) {
  if (!r.ok) ui.toast(r.reason, 'bad')
  else if (good) ui.toast(good, 'good')
}

// ---------- 炼魂(§6.5):法宝附件 → 法宝魂魄 ----------
function doRefine() {
  act(cult.refineSoul(1), '炼成法宝魂魄 ×1')
}

// ---------- 等级 ----------
/** 升级一次的石价(与 store 的扣减同一把尺:stoneByTier) */
function lvCost(id: string, lv: number) {
  return stoneByTier(artifactSkillById(id)?.fromTier ?? 1, TREASURE_LV_STONE_N * lv)
}
function doLevelUp(id: string) {
  act(cult.treasureLevelUp(id), '法宝等级 +1')
}

// ---------- 灌魔 ----------
function doGumo1(id: string) {
  const r = cult.gumo1(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(r.kind === 'sub' ? '子技能 +1' : '主技能 +1', 'good')
}
function doMiwen(id: string) {
  const r = cult.miwen(id, miwenNOf(id))
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(r.leveled ? '密文有成 —— 主技能 +1' : '密文石已投入,主技能未动', r.leveled ? 'good' : 'info')
}
function doGumo2(id: string) {
  const r = cult.gumo2(id, gumo2Of(id))
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(r.replaced ? '子技能已换一门' : '子技能 +1', 'good')
}
function doRemoveSub(id: string, sub: string) {
  act(cult.removeSub(id, sub), '已卸下一门子技能')
}

// ---------- 配件 / 秘籍 ----------
function doEquip(id: string, kind: 'part' | 'manual', on: boolean) {
  act(cult.equipAttachment(id, kind, on), on ? '已装备' : '已卸下')
}
function doTemper(id: string, kind: 'part' | 'manual') {
  act(cult.temperAttachment(id, kind), '淬炼 +1')
}
function doReforge(id: string, kind: 'part' | 'manual') {
  act(cult.reforgeAttachment(id, kind), '已重铸:淬炼清零,上限 +1')
}
function doGuiyuan(id: string, kind: 'part' | 'manual') {
  act(cult.guiyuan(id, kind), '已归元:淬炼清零,隐藏属性重刷')
}

// ---------- 血练 ----------
function doBloodTrain(id: string) {
  const r = cult.bloodTrain(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(r.gained ? '血练有成' : '血练未成,材料尽费', r.gained ? 'good' : 'bad')
}
function doBloodSwitch(id: string, cur: BloodDir) {
  act(cult.bloodSwitch(id, bloodOf(id, cur)), '已换培养方向')
}

const hiddenText = (temper: number) =>
  attachmentHiddenAffixes(temper).map((a) => affixDef(a)?.name ?? a).join(' · ') || '未激活'

/** 配件 / 秘籍两张同构小卡:取账本里对应的那一份 */
const KINDS = ['part', 'manual'] as const
function attOf(g: TreasureGrowth, kind: 'part' | 'manual') {
  return kind === 'part' ? g.part : g.manual
}
</script>

<template>
  <section class="card" data-block="treasure-growth">
    <div class="flex items-center justify-between">
      <h3 class="card-title">法宝成长({{ rows.length }})</h3>
      <span class="text-[10px] text-ink/40">
        佩于技能位者,成长计入你的面板
      </span>
    </div>
    <p class="text-[10px] leading-relaxed text-ink/45">
      已寻获的核心法宝可养:等级抬伤害,灌魔与配件 / 秘籍抬主技能,血练长练长成。
      数值皆随法宝保留 —— 转世不散。
    </p>

    <!-- 炼魂:附件 → 魂魄,血练的入口 -->
    <div class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1.5 text-[11px]"
         data-treasure-refine="1">
      <span class="min-w-0 truncate text-ink/70">
        炼魂:{{ matName(TREASURE_FUJIAN_ID) }} ×{{ have(TREASURE_FUJIAN_ID) }}
        → {{ matName(TREASURE_SOUL_ID) }} ×{{ have(TREASURE_SOUL_ID) }}
        <span class="text-ink/35">(每 {{ TREASURE_REFINE_FUJIAN_COST }} 附件炼 1 魂魄)</span>
      </span>
      <button class="btn shrink-0 btn-xs" data-treasure-refine-btn="1" @click="doRefine">炼魂</button>
    </div>

    <InkEmpty v-if="!rows.length" text="尚无法宝主技能 —— 击败各地首领,或可在其身上寻获。" class="rounded border border-dashed border-hairline-strong" />

    <details v-for="r in rows" :key="r.id" class="rounded border border-hairline px-2 py-1.5"
             :data-treasure="r.id">
      <summary class="cursor-pointer list-none text-sm text-sunset-soft">
        {{ r.name }}
        <span class="ml-1 text-[10px] text-ink/45">
          法宝 Lv {{ r.g.lv }}/{{ TREASURE_LV_MAX }} · 主技能 {{ r.mainLv }}/{{ TREASURE_MAIN_LV_CAP }}
        </span>
      </summary>

      <div class="mt-1.5 space-y-2">
        <!-- 等级 -->
        <div class="flex items-center justify-between gap-2 text-[11px]">
          <span class="text-ink/60">
            法宝等级 {{ r.g.lv }}/{{ TREASURE_LV_MAX }}
            <span class="text-ink/35">(每级主技能伤害 +{{ pct(TREASURE_LV_DMG_PER_LV, 0) }})</span>
          </span>
          <button class="btn shrink-0 btn-xs" :disabled="r.g.lv >= TREASURE_LV_MAX"
                  @click="doLevelUp(r.id)">
            升级 · 灵石 {{ fmtG(lvCost(r.id, r.g.lv)) }}
          </button>
        </div>

        <!-- 灌魔:主技能 + 子技能 -->
        <div class="rounded border border-hairline px-2 py-1.5 space-y-1 text-[11px]">
          <div class="text-ink/55">
            灌魔 · 主技能 {{ r.g.mainLv }}/{{ TREASURE_MAIN_LV_MAX }}
            <span class="text-ink/35">(实装 {{ r.mainLv }}/{{ TREASURE_MAIN_LV_CAP }},含配件 / 秘籍)</span>
            <span class="ml-1 text-ink/35">密文 {{ r.g.miwenCount }}/{{ TREASURE_MIWEN_GUARANTEE }}</span>
          </div>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button class="btn btn-xs" data-gumo1="1" @click="doGumo1(r.id)">
              灌魔1 · {{ matName(TAIYI_STONE_ID) }}({{ have(TAIYI_STONE_ID) }})
            </button>
            <span class="inline-flex items-center gap-1">
              <input class="w-12 rounded border border-hairline bg-canvas px-1 py-0.5 text-[11px]"
                     type="number" min="1" :value="miwenNOf(r.id)"
                     @input="setMiwenN(r.id, ($event.target as HTMLInputElement).value)">
              <button class="btn btn-xs" @click="doMiwen(r.id)">
                投密文石({{ have(MIWEN_STONE_ID) }})
              </button>
            </span>
          </div>
          <div class="flex flex-wrap gap-1">
            <span v-for="s in r.g.subs" :key="s"
                  class="inline-flex items-center gap-1 rounded border border-hairline px-1.5 py-0.5 text-[10px]">
              {{ skillById(s)?.name ?? s }}
              <button class="text-ink/35 hover:text-ink/70" @click="doRemoveSub(r.id, s)">✕</button>
            </span>
            <span v-if="!r.g.subs.length" class="text-[10px] text-ink/30">尚无子技能</span>
          </div>
          <div class="flex items-center gap-1">
            <select class="min-w-0 flex-1 rounded border border-hairline bg-canvas px-1 py-0.5 text-[11px]"
                    :value="gumo2Of(r.id)" @change="setGumo2(r.id, ($event.target as HTMLSelectElement).value)">
              <option v-for="s in subPool" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
            <button class="btn shrink-0 btn-xs" @click="doGumo2(r.id)">
              灌魔2 · {{ matName(XUANZHEN_STONE_ID) }}({{ have(XUANZHEN_STONE_ID) }})
            </button>
          </div>
        </div>

        <!-- 配件 / 秘籍:两张同构的小卡 -->
        <div v-for="kind in KINDS" :key="kind"
             class="rounded border border-hairline px-2 py-1.5 space-y-1 text-[11px]">
          <div class="flex items-center justify-between gap-2">
            <span class="text-ink/55">
              {{ kind === 'part' ? '配件' : '秘籍' }} · 淬炼 {{ attOf(r.g, kind).temper }}/{{ attOf(r.g, kind).cap }}
              <span class="text-ink/35">
                {{ kind === 'part'
                  ? `(每级气血 +${pct(TREASURE_PART_HP_PCT_PER_LV, 1)})`
                  : `(每级真元 +${TREASURE_MANUAL_YUAN_PER_LV})` }}
              </span>
            </span>
            <button class="btn shrink-0 btn-xs"
                    :class="{ 'border-sunset/60 text-sunset-soft': attOf(r.g, kind).on }"
                    @click="doEquip(r.id, kind, !attOf(r.g, kind).on)">
              {{ attOf(r.g, kind).on ? '卸下' : '装备(+1 主技能)' }}
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button class="btn btn-xs" :disabled="attOf(r.g, kind).temper >= attOf(r.g, kind).cap"
                    @click="doTemper(r.id, kind)">淬炼</button>
            <button class="btn btn-xs"
                    :disabled="attOf(r.g, kind).temper < attOf(r.g, kind).cap || attOf(r.g, kind).cap >= TREASURE_TEMPER_CAP_MAX"
                    @click="doReforge(r.id, kind)">重铸(上限 +1)</button>
            <button class="btn btn-xs" :disabled="attOf(r.g, kind).temper <= 0"
                    @click="doGuiyuan(r.id, kind)">
              归元 · {{ matName(GUIYUAN_JADE_ID) }}({{ have(GUIYUAN_JADE_ID) }})
            </button>
          </div>
          <div class="text-[10px] text-ink/40">
            隐藏属性:{{ hiddenText(attOf(r.g, kind).temper) }}
            <span class="text-ink/25">(淬炼 {{ TREASURE_TEMPER_HIDDEN_STEPS.map((s) => s.level).join(' / ') }} 各亮一条)</span>
          </div>
        </div>

        <!-- 血练 -->
        <div class="rounded border border-hairline px-2 py-1.5 space-y-1 text-[11px]">
          <div class="text-ink/55">
            血练 · {{ BLOOD_DIRS.find((d) => d.id === r.g.bloodDir)?.name }}
            {{ r.g.blood[r.g.bloodDir] }}/{{ TREASURE_BLOOD_CAP }}
          </div>
          <div class="flex items-center gap-1">
            <button class="btn shrink-0 btn-xs" @click="doBloodTrain(r.id)">
              提升 · 魂魄({{ have(TREASURE_SOUL_ID) }}) + {{ matName(TREASURE_ZHICHI_ID) }}({{ have(TREASURE_ZHICHI_ID) }})
            </button>
          </div>
          <div class="flex items-center gap-1">
            <select class="min-w-0 flex-1 rounded border border-hairline bg-canvas px-1 py-0.5 text-[11px]"
                    :value="bloodOf(r.id, r.g.bloodDir)"
                    @change="setBlood(r.id, ($event.target as HTMLSelectElement).value)">
              <option v-for="d in BLOOD_DIRS" :key="d.id" :value="d.id">
                {{ d.name }}({{ r.g.blood[d.id] }}/{{ TREASURE_BLOOD_CAP }})
              </option>
            </select>
            <button class="btn shrink-0 btn-xs" @click="doBloodSwitch(r.id, r.g.bloodDir)">
              换向 · 魂魄 + {{ matName(TREASURE_SHAHUA_ID) }}({{ have(TREASURE_SHAHUA_ID) }})
            </button>
          </div>
        </div>
      </div>
    </details>
  </section>
</template>
