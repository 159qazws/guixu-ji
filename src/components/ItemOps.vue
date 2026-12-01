<script setup lang="ts">
/**
 * 单件器物的操作面板:强化 / 重铸 / 上锁 / 销毁。
 *
 * 抽出成组件的理由:这套操作原先只长在行囊里,而玩家最想强化的往往是
 * 「正穿着的那件」—— 它不在行囊里,于是最强的入口反而没有。现在装备栏
 * 点一下就用同一份面板,两边行为不可能漂移。
 */
import { computed, ref } from 'vue'
import type { EquipmentInstance } from '@/types'
import { useInventory, ENHANCE_STEP_PCT, ENHANCE_MAX_LEVEL, enhanceDustCost, canBeSealed, sealCostOf, heirloomCap } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { templateDef } from '@/data/equipment'
import { realmDef } from '@/data/realms'
import { affixDef } from '@/data/affixes'
import { setDef } from '@/data/setBonuses'
import QualityTag from '@/components/QualityTag.vue'
import { DRILL_ORE_ID, DRILL_SUCCESS_RATE, canDrill, drillOreQty, holesOf, maxHoles, socketsOf } from '@/core/gems'
import { GEM_DEFS, gemDef, gemFullName, gemValue, parseGemId } from '@/data/gems'
import { statLabel, statValueText } from '@/utils/statFormat'
import { fmtG } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import { TEMPER_CAP_MAX, TIANJI_STONE_ID, canReforgeTemper, temperCapOf, temperOf } from '@/data/temper'
import { HUNYUAN_CRYSTAL_ID, SIGN_MAX_LEVEL, SIGN_TEXT_MAX_LEN, signTributeOffers } from '@/data/sign'
import { useAdventure } from '@/stores/adventure'
import { SMELT_COLOR_NAME, SMELT_DAILY_LIMIT, smeltColorOf } from '@/data/smelt'
import { smeltStoneCostOf, smeltTargetColorOf } from '@/core/smeltService'
import { allSoulMarks, soulAwakened, soulMarkOf, soulMarkPreviewOf, soulWashedCount } from '@/core/soulMark'
import { soulMarkDef } from '@/data/soulMarks'
import { sealCapacity, washCost } from '@/core/inventoryServices'
import { stoneByTier } from '@/core/formulas'

const props = defineProps<{ item: EquipmentInstance }>()

const inv = useInventory()
const res = useResources()
const ui = useUi()
const player = usePlayer()
const adv = useAdventure()

const it = computed(() => props.item)

// ---------- 宝石孔 ----------
/** 孔槽视图随实例响应式派生(老装备无字段也显空孔) */
const sockets = computed(() => socketsOf(it.value))
/** 当前展开镶嵌选择的孔位(一次一孔) */
const openSocket = ref<number | null>(null)

/** 背包里**有货**的宝石,按品种、重数排好供镶嵌条选用 */
const ownedGems = computed(() =>
  Object.entries(inv.gems)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, n, parsed: parseGemId(id)! }))
    .filter((g) => !!g.parsed)
    .sort((a, b) =>
      GEM_DEFS.findIndex((d) => d.id === a.parsed.defId) - GEM_DEFS.findIndex((d) => d.id === b.parsed.defId)
      || a.parsed.level - b.parsed.level)
)

function gemEffectText(gemId: string): string {
  const p = parseGemId(gemId)
  if (!p) return ''
  const def = gemDef(p.defId)!
  return `${statLabel(def.key)} ${statValueText(def.key, gemValue(def, p.level))}`
}

function pickSocket(i: number) {
  const gemId = sockets.value[i]
  if (gemId) {
    // 有石:拆卸(免费返还)
    const r = inv.unsocketFrom(it.value.uid, i)
    if (!r.ok) ui.toast(r.reason, 'bad')
    else ui.toast('宝石已取回', 'info')
    openSocket.value = null
  } else {
    openSocket.value = openSocket.value === i ? null : i
  }
}

function doSocket(gemId: string) {
  if (openSocket.value === null) return
  const i = openSocket.value
  const r = inv.socketInto(it.value.uid, i, gemId)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast(`已嵌 ${gemFullName(gemId)}`, 'good')
  openSocket.value = null
}

/** 已占传世名额:库里旧件 + 本世已封件(取回不扣费,但名额在转世前一直占着) */
const sealUsed = computed(() =>
  inv.heirlooms.length + inv.items.reduce((n, x) => n + (x.sealed ? 1 : 0), 0))
const sealCap = computed(() => heirloomCap(player.reincarnation.count))
const sealEligible = computed(() => canBeSealed(it.value))

/**
 * 第几次强化要多少尘 —— **引用 store 的 `enhanceDustCost`,不在这里另写一份**。
 * 原先这里是自己算的 `4*1.35^(n-1)`,与 store 里那份重复;两处各写一份,
 * 改价时必然漂移(而且界面上显示的数与实际扣的会不一致)。
 */
function enhanceDustCostOf(item: EquipmentInstance): number {
  return enhanceDustCost((item.invested?.times ?? 0) + 1)
}

function doEnhance() {
  const r = inv.enhance(it.value.uid)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast('强化有成,三维各 +' + Math.round(ENHANCE_STEP_PCT * 100) + '%', 'good')
}

// ---------- 熔炼(§5.8) ----------
/** 当前熔炼色(品质档归并成四段色) */
const smeltColor = computed(() => smeltColorOf(it.value.qualityRank))
/** 熔炼后将达到的颜色;红品为 null(终点) */
const smeltTarget = computed(() => smeltTargetColorOf(it.value))
/** 本次熔炼的灵石成本 */
const smeltCost = computed(() => smeltStoneCostOf(it.value))
/** 今日剩余熔炼次数(跨日自动回满) */
const smeltLeft = computed(() => inv.smeltRemainingToday())

function doSmelt() {
  const r = inv.smelt(it.value.uid)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast(`熔炼有成,晋为${SMELT_COLOR_NAME[r.to!]}品`, 'good')
}

function doWash(idx: number) {
  // 洗炼值:在词条区间内均匀重掷(与掉落时的掷点同一区间)
  const r = inv.reforge(it.value.uid, idx, (def) => {
    const t = Math.random()
    return Number((def.min + t * (def.max - def.min)).toFixed(def.min < 0.01 ? 4 : 3))
  })
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  if (r.awakened) ui.toast(`通洗功成 —— 觉醒「${soulMarkName.value}」`, 'good')
  else ui.toast('词条已洗炼', 'info')
}

// ---------- 洗炼 · 逐条锁定 · 魂印(§5.4 扩) ----------
/** 已锁定条数 / 可锁上限(至少留一条可洗) */
const lockCount = computed(() => (it.value.affixLocks ?? []).filter(Boolean).length)
const lockCap = computed(() => sealCapacity(it.value))
/** 当前锁定条数下的洗炼单价(锁定越多越贵) —— 与 store 扣费同源,界面不另算 */
const washPrice = computed(() => washCost(it.value, lockCount.value, stoneByTier))
const washedCount = computed(() => soulWashedCount(it.value))
const awakened = computed(() => soulAwakened(it.value))
const soulMark = computed(() => soulMarkOf(it.value))
const soulMarkName = computed(() => (soulMark.value ? soulMarkDef(soulMark.value)?.name ?? '' : ''))
const soulMarkDesc = computed(() => (soulMark.value ? soulMarkDef(soulMark.value)?.desc ?? '' : ''))
/** 通洗前预览:该器通洗后将归口到哪个魂印 */
const previewMark = computed(() => soulMarkPreviewOf(it.value))
const previewMarkName = computed(() => (previewMark.value ? soulMarkDef(previewMark.value)?.name ?? '' : ''))
/** 魂印总览(取自数据表,界面告知玩家共有哪些印) */
const soulMarks = allSoulMarks()

function toggleAffixLock(i: number) {
  const next = !(it.value.affixLocks?.[i] ?? false)
  const r = inv.setAffixLock(it.value.uid, i, next)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function doLock(locked: boolean) {
  inv.setLocked(it.value.uid, locked)
  ui.toast(locked ? '已上锁' : '已解锁', 'info')
}

/** 封印 / 取消封印:动作免费可反悔,转世确认时才按阶一次性收灵石 */
function doSeal(seal: boolean) {
  const r = inv.setSealed(it.value.uid, seal, player.reincarnation.count)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(
    seal ? `已封印,转世时收灵石 ${fmtG(sealCostOf(it.value))} 带走` : '已取消封印',
    seal ? 'good' : 'info'
  )
}

function doSalvage() {
  // 返还走账本口径:底材 + 投入的八成(见 core/inventoryServices.salvageOf)。
  // 旧实现只看品质与词条数,强化过的器物拆了等于白砸。
  const back = inv.salvage(it.value.uid)
  if (back.dust > 0) res.addDust(back.dust)
  if (gnValue(back.stone) > 0) res.addStone(back.stone)
  const stoneTxt = gnValue(back.stone) > 0 ? ' · 灵石 ' + fmtG(back.stone) : ''
  if (back.dust > 0 || gnValue(back.stone) > 0) {
    ui.toast('销毁得器灵尘 ' + back.dust + stoneTxt, 'info')
  }
}

// ---------- 淬炼上限(§5.4) ----------
const temper = computed(() => temperOf(it.value))
const temperCap = computed(() => temperCapOf(it.value))
const canReforge = computed(() => canReforgeTemper(it.value))
const tianjiOwned = computed(() => inv.materialCount(TIANJI_STONE_ID))
const temperMaxed = computed(() => temperCap.value >= TEMPER_CAP_MAX)

function doReforgeTemper() {
  const nextCap = Math.min(TEMPER_CAP_MAX, temperCap.value + 1)
  const r = inv.reforgeTemper(it.value.uid)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast(`已重铸:淬炼清零,上限升至 ${nextCap} 级`, 'good')
}

// ---------- 境界归属(阶段二) ----------
const wantTier = computed(() => templateDef(it.value.templateId).tier)
const realmName = computed(() => realmDef(wantTier.value - 1).name)
const canEquipNow = computed(() => player.major + 1 >= wantTier.value)

// ---------- 打孔(阶段三) ----------
const holes = computed(() => holesOf(it.value))
const holesMax = computed(() => maxHoles(it.value.qualityRank))
const drillable = computed(() => canDrill(it.value))
const drillQty = computed(() => drillOreQty(it.value.qualityRank))
const oreOwned = computed(() => inv.materialCount(DRILL_ORE_ID))

function doDrill() {
  const r = inv.drill(it.value.uid)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast(`打孔成功,现有 ${r.holes} 孔`, 'good')
}

// ---------- 签名(§5.5,仙品专属) ----------
const crystalOwned = computed(() => inv.materialCount(HUNYUAN_CRYSTAL_ID))
const signState = computed(() => it.value.sign)
const signMaxed = computed(() => (signState.value?.level ?? 0) >= SIGN_MAX_LEVEL)
const signText = ref('')
/** 本世真问得的落签土贡;不靠材料数量猜来路 */
const signOffers = computed(() => signTributeOffers().filter((o) => adv.postTributes[o.regionId] === o.materialId))
const signOffer = computed(() => signOffers.value[0])
/** 已有器铭的落款;没记则空 */
const signInscriptionText = computed(() => {
  const ins = signState.value?.inscription
  if (!ins) return ''
  const offer = signTributeOffers().find((o) => o.regionId === ins.regionId)
  return offer ? `器铭 · 曾受${offer.regionName}土贡之晶` : ''
})
const signInscriptionRegion = computed(() => signState.value?.inscription?.regionId ?? '')
/** 默认记器铭;玩家可主动不记,但不会再扣第二颗天晶 */
const signInscribe = ref(true)

function doSign() {
  const offer = signInscribe.value ? signOffer.value : undefined
  const r = inv.sign(it.value.uid, signText.value, offer?.regionId)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else {
    ui.toast(offer ? `落签成,器铭已记「${offer.regionName}土贡之晶」` : '落签成,铭刻已永久绑定此器', 'good')
    signText.value = ''
  }
}

function doLevelUp() {
  const r = inv.levelUpSign(it.value.uid)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else ui.toast(`签名升至 +${r.level}`, 'good')
}
</script>

<template>
  <div class="space-y-1.5">
    <div class="flex flex-wrap gap-x-3 text-[10px] text-ink/50">
      <span>攻 {{ it.attack }} / 防 {{ it.defense }} / 血 {{ it.maxHp }}</span>
      <span v-if="it.speed">身法 {{ it.speed }}</span>
      <span v-if="it.invested?.times" class="text-breeze/80">+{{ it.invested.times }}/{{ ENHANCE_MAX_LEVEL }} · 已投 尘 {{ it.invested.dust }}</span>
    </div>

    <!-- 境界归属:装备绑定境界,需所在境界 ≤ 自身境界即可穿(向下兼容) -->
    <div class="flex flex-wrap items-center gap-x-2 text-[10px]">
      <span class="text-ink/45">所属境界:{{ realmName }}</span>
      <span :class="canEquipNow ? 'text-breeze/80' : 'text-sunset-soft/80'">
        {{ canEquipNow ? '可穿戴' : `需 ${realmName}境方可穿戴` }}
      </span>
    </div>

    <!-- 强化(+50):消耗器灵尘与灵石,投入记进账本;与淬炼相互独立 -->
    <div class="flex flex-wrap items-center gap-1.5">
      <button class="btn btn-xs" @click="doEnhance">强化(尘 {{ enhanceDustCostOf(it) }})</button>
      <span class="text-[10px] text-ink/35">+{{ it.invested?.times ?? 0 }}/{{ ENHANCE_MAX_LEVEL }} · 每级三维 +{{ Math.round(ENHANCE_STEP_PCT * 100) }}% · 拆解返还投入的八成</span>
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-[10px]" :class="temperMaxed ? 'text-sunset-soft/80' : 'text-ink/45'">淬炼 {{ temper }}/{{ temperCap }} 级</span>
      <button
        v-if="canReforge"
        class="btn btn-xs"
        :disabled="tianjiOwned < 1"
        data-reforge-temper="1"
        @click="doReforgeTemper"
      >天机重铸(石 {{ tianjiOwned }}/1)</button>
      <span v-if="!temperMaxed" class="text-[10px] text-ink/30">满级后可重铸:清零并把上限 +1,直至 {{ TEMPER_CAP_MAX }}</span>
      <span v-else class="text-[10px] text-ink/30">已至 {{ TEMPER_CAP_MAX }} 级极值</span>
    </div>
    <p class="text-[10px] text-ink/30">现有器灵尘 {{ res.dust }}</p>

    <!-- 熔炼(§5.8):花灵石沿色链升一档(蓝→绿→橙→红),每日次数有上限;红为终点 -->
    <div class="flex flex-wrap items-center gap-1.5" data-smelt="1">
      <span class="text-[10px]" :class="smeltTarget ? 'text-ink/45' : 'text-sunset-soft/80'">
        {{ SMELT_COLOR_NAME[smeltColor] }}品
        <template v-if="smeltTarget">→ {{ SMELT_COLOR_NAME[smeltTarget] }}品</template>
        <template v-else>(已至红品终点)</template>
      </span>
      <button
        v-if="smeltTarget"
        class="btn btn-xs"
        :disabled="smeltLeft < 1"
        data-smelt-btn="1"
        @click="doSmelt"
      >熔炼(石 {{ fmtG(smeltCost) }})</button>
      <span v-if="smeltTarget" class="text-[10px] text-ink/30">今日余 {{ smeltLeft }}/{{ SMELT_DAILY_LIMIT }} 次</span>
    </div>

    <!-- 洗炼 · 逐条锁定 · 魂印(§5.4 扩):锁住好条单洗其余,全词条通洗后觉醒魂印 -->
    <div v-if="it.affixes.length > 1" class="space-y-1" data-wash="1">
      <div class="flex flex-wrap items-center gap-x-2 text-[10px]">
        <span class="text-ink/40">洗炼 · 锁 {{ lockCount }}/{{ lockCap }} · 石 {{ fmtG(washPrice) }}</span>
        <span v-if="awakened" class="text-sunset-soft">已觉醒「{{ soulMarkName }}」</span>
        <span v-else class="text-ink/35">通洗 {{ washedCount }}/{{ it.affixes.length }} 后觉醒「{{ previewMarkName }}」</span>
      </div>
      <div class="space-y-0.5">
        <div
          v-for="(af, i) in it.affixes" :key="af.affixId"
          class="flex flex-wrap items-center gap-1 text-[10px]"
        >
          <span class="text-ink/55">{{ affixDef(af.affixId).name }}</span>
          <span class="text-ink/40">{{ statValueText(affixDef(af.affixId).key, af.value) }}</span>
          <span class="text-ink/25">洗 {{ it.washes?.[i] ?? 0 }}</span>
          <button
            class="rounded border px-1 py-0.5 active:opacity-60"
            :class="it.affixLocks?.[i] ? 'border-sunset/60 text-sunset-soft' : 'border-hairline-strong text-ink/45'"
            :data-affix-lock="i"
            @click="toggleAffixLock(i)"
          >{{ it.affixLocks?.[i] ? '已锁' : '锁定' }}</button>
          <button
            class="rounded border border-hairline-strong px-1 py-0.5 text-ink/55 active:opacity-60"
            :disabled="it.affixLocks?.[i]"
            :data-affix-wash="i"
            @click="doWash(i)"
          >洗炼</button>
        </div>
      </div>
      <p v-if="awakened && soulMarkDesc" class="text-[10px] text-sunset-soft/80">魂印 · {{ soulMarkDesc }}</p>
      <p v-else class="text-[10px] text-ink/30">锁住的词条不被洗炼重掷;锁定条数越多单价越高</p>
      <p class="text-[10px] text-ink/25">魂印总览:{{ soulMarks.map((m) => m.name).join(' / ') }}</p>
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <button class="btn btn-xs" @click="doLock(!it.locked)">
        {{ it.locked ? '解锁' : '上锁' }}
      </button>
      <span class="text-[10px] text-ink/35">上锁后不会被自动裁决丢弃</span>
      <button class="btn ml-auto btn-xs !text-sunset-soft" @click="doSalvage">销毁</button>
    </div>

    <!-- 封器入道:与上锁并列的独立动作。转世确认时按阶一次性收费,可提前取消 -->
    <div class="flex flex-wrap items-center gap-1.5">
      <button
        v-if="sealEligible"
        class="btn btn-xs"
        :class="it.sealed ? '!text-sunset-soft' : ''"
        @click="doSeal(!it.sealed)"
      >{{ it.sealed ? '取消封印' : '封印 · 转世带走' }}</button>
      <span v-if="it.sealed" class="text-[10px] text-sunset-soft/80">已封 · 转世时收灵石 {{ fmtG(sealCostOf(it)) }}</span>
      <span v-else-if="sealEligible" class="text-[10px] text-ink/35">
        传世位 {{ sealUsed }}/{{ sealCap }} · 转世时一次性收灵石 {{ fmtG(sealCostOf(it)) }},可反悔
      </span>
      <span v-else class="text-[10px] text-ink/30">极品以上或套装器件方可封印</span>
    </div>

    <!-- 打孔 + 宝石孔:所有品质/境界皆可打孔(有成功率),空孔点孔弹镶嵌条,有石点石免费拆卸 -->
    <div class="space-y-1 border-t border-hairline pt-1.5" data-sockets="1">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-[10px] text-ink/40">宝石孔 {{ holes }}/{{ holesMax }}</span>
        <button
          v-if="drillable"
          class="btn btn-xs"
          :disabled="oreOwned < drillQty"
          data-drill="1"
          @click="doDrill"
        >打孔(矿 {{ oreOwned }}/{{ drillQty }} · 成功率 {{ Math.round(DRILL_SUCCESS_RATE * 100) }}%)</button>
        <span v-else class="text-[10px] text-ink/30">已打满 {{ holesMax }} 孔</span>
      </div>
      <div v-if="sockets.length" class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="(g, i) in sockets" :key="i"
          class="rounded-full border px-2 py-0.5 text-[10px] leading-tight active:opacity-60"
          :class="g
            ? 'border-sunset/60 bg-sunset/10 text-sunset-soft'
            : 'border-dashed border-hairline-strong text-ink/35'"
          :title="g ? gemEffectText(g) + ' · 点击拆卸返还' : '空孔 · 点击镶嵌'"
          @click="pickSocket(i)"
        >
          <template v-if="g">{{ gemFullName(g) }}</template>
          <template v-else>空孔</template>
        </button>
        <span v-if="sockets.some(Boolean)" class="text-[10px] text-ink/30">点石拆卸 · 免费返还</span>
      </div>
      <div v-if="openSocket !== null && !sockets[openSocket]" class="flex flex-wrap gap-1" data-socket-picker="1">
        <button
          v-for="g in ownedGems" :key="g.id"
          class="rounded border border-hairline-strong px-1.5 py-0.5 text-[10px] text-ink/65 active:opacity-60"
          @click="doSocket(g.id)"
        >{{ gemFullName(g.id) }} ×{{ g.n }} · {{ gemEffectText(g.id) }}</button>
        <span v-if="!ownedGems.length" class="text-[10px] text-ink/30">囊中无石 —— 历练胜战可拾得原石。</span>
      </div>
    </div>

    <!-- 签名(§5.5,仙品专属):落签自定义文字,永久绑定;耗混元天晶升阶至 +30 -->
    <div class="space-y-1 border-t border-hairline pt-1.5" data-sign="1">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-[10px] text-ink/40">签名</span>
        <span v-if="signState" class="text-[10px] text-sunset-soft">「{{ signState.text }}」 · +{{ signState.level }}/{{ SIGN_MAX_LEVEL }}</span>
        <span v-else class="text-[10px] text-ink/30">未签</span>
        <span class="text-[10px] text-ink/30">天晶 {{ crystalOwned }}</span>
      </div>
      <div
        v-if="signInscriptionText"
        class="text-[10px] text-breeze/75"
        data-sign-inscription="1"
        :data-sign-inscription-region="signInscriptionRegion"
      >{{ signInscriptionText }}</div>
      <template v-if="it.qualityRank >= 5">
        <div v-if="!signState" class="flex flex-wrap items-center gap-1">
          <input
            v-model="signText"
            :maxlength="SIGN_TEXT_MAX_LEN"
            placeholder="刻下你的名号"
            class="rounded border border-hairline-strong bg-canvas px-1.5 py-0.5 text-[10px] text-ink/75"
            data-sign-input="1"
          />
          <button class="btn btn-xs" :disabled="crystalOwned < 1" data-sign-apply="1" @click="doSign">落签(晶 1)</button>
          <span class="text-[10px] text-ink/30">一经落签,永久绑定此器,不可改不可删</span>
        </div>
        <label
          v-if="!signState && signOffer && crystalOwned > 0"
          class="flex w-fit items-center gap-1 text-[10px] text-breeze/75"
        >
          <input v-model="signInscribe" type="checkbox" class="h-3 w-3" data-sign-inscribe="1" />
          <span>器铭「{{ signOffer.regionName }}土贡之晶」· 不另扣料</span>
        </label>
        <div v-else class="flex flex-wrap items-center gap-1">
          <button
            class="btn btn-xs"
            :disabled="signMaxed || crystalOwned < 1"
            data-sign-levelup="1"
            @click="doLevelUp"
          >{{ signMaxed ? `已至 +${SIGN_MAX_LEVEL} 极值` : '升阶(晶 1)' }}</button>
          <span class="text-[10px] text-ink/30">每级三维 +1% · 签名不可传承</span>
        </div>
      </template>
      <span v-else class="text-[10px] text-ink/30">仅仙品装备可落签</span>
    </div>

    <p class="flex flex-wrap items-center gap-x-1 text-[10px] text-ink/30">
      <QualityTag :rank="it.qualityRank" :sign="it.sign" />
      <span>{{ templateDef(it.templateId).name }}</span>
      <template v-if="setDef(it.setId)">
        · <span :style="{ color: setDef(it.setId)!.color }">{{ setDef(it.setId)!.name }}之器</span>
      </template>
    </p>
  </div>
</template>
