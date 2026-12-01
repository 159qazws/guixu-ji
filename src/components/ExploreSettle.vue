<script setup lang="ts">
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import { cardNameOf } from '@/data/companions'
import { fmt, fmtDuration, pct } from '@/utils/format'
import { useSmoothNumber } from '@/composables/useSmoothNumber'
import { gnValue } from '@/utils/gnum'
import { showInterstitial } from '@/core/ads'

const ui = useUi()
const t = () => ui.settlement
function close() {
  ui.settlement = null
  // 结算收下后是天然的间隙:插屏在这里弹最不打断体验。
  // showInterstitial 自带 ≥2 分钟限频与非 TapTap 环境静默,这里无需再判。
  showInterstitial()
}

// 结算数字从 0 滚上来。
//
// 与 OfflineReturn 同一套范式,但修掉那里的一处隐患:它把 value-flash 写成静态类,
// 只在挂载那一刻闪一次;本组件是**常驻挂载**的(在 App 外壳里没有 v-if),
// 照抄的话一次都不会闪。所以这里一律用 changed 条件触发。
//
// rate 的取值规律:数额越大给越小的 rate,让大数滚得久一点、小数干脆利落 ——
// 「一大笔」和「一点点」在观感上就该不一样。
const sStone = useSmoothNumber(
  computed(() => (t() ? gnValue(t()!.stone) : 0)),
  { rate: 0.07, immediate: false, jumpAbove: 1e12 }
)
const sExp = useSmoothNumber(
  computed(() => (t() ? gnValue(t()!.exp) : 0)),
  { rate: 0.06, immediate: false, jumpAbove: 1e12 }
)
const sBattles = useSmoothNumber(computed(() => t()?.battles ?? 0), { rate: 0.14, immediate: false })
const sWins = useSmoothNumber(computed(() => t()?.wins ?? 0), { rate: 0.14, immediate: false })
const sEquip = useSmoothNumber(computed(() => t()?.equipmentCount ?? 0), { rate: 0.14, immediate: false })
const sPill = useSmoothNumber(computed(() => t()?.pillCount ?? 0), { rate: 0.14, immediate: false })
const sHerb = useSmoothNumber(computed(() => t()?.herb ?? 0), { rate: 0.14, immediate: false })
const sOre = useSmoothNumber(computed(() => t()?.ore ?? 0), { rate: 0.14, immediate: false })
const sCards = useSmoothNumber(computed(() => t()?.cards ?? 0), { rate: 0.14, immediate: false })
const sEvents = useSmoothNumber(computed(() => t()?.events ?? 0), { rate: 0.14, immediate: false })
const sCompanions = useSmoothNumber(computed(() => t()?.companions ?? 0), { rate: 0.14, immediate: false })

/** 实际会出现的行 —— 后四行是条件渲染,先过滤再逐行错开,免得编号里留空档 */
const rows = computed(() => {
  const v = t()
  if (!v) return [] as Array<{ label: string; key: string }>
  const out = [
    { label: '遭遇战斗', key: 'battles' },
    { label: '灵石', key: 'stone' },
    { label: '修为', key: 'exp' }
  ]
  if (v.equipmentCount) out.push({ label: '装备', key: 'equip' })
  if (v.pillCount) out.push({ label: '丹药', key: 'pill' })
  if (v.herb || v.ore) out.push({ label: '灵草/矿石', key: 'herb' })
  if (v.cards) out.push({ label: v.cardQuality ? cardNameOf(v.cardQuality) : '人物卡', key: 'cards' })
  // 途中遇见的人:原先只被累加、无处显示 —— 玩家不知道自己这趟遇见了谁
  if (v.companions) out.push({ label: '途中遇见', key: 'companions' })
  if (v.events) out.push({ label: '际遇', key: 'events' })
  return out
})

const winRate = computed(() => {
  const v = t()
  if (!v || !v.battles) return '0%'
  return pct(v.wins / v.battles, 0)
})

/** 逐行入场延迟:每行 55ms,总时长压在 0.4s 内,不让玩家等 */
function rowDelay(i: number) { return { animationDelay: `${i * 55}ms` } }
</script>

<template>
  <!--
    本组件在 App 外壳里是常驻挂载的(靠内部 v-if 自控显示),
    所以进场不能靠 onMounted —— 必须让 v-if 直接挂在 Transition 里面,
    由显示/隐藏本身触发过渡。
  -->
  <Transition name="dialog">
    <div
      v-if="t()"
      class="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
      @click.self="close"
    >
      <div class="dialog-card card w-full max-w-sm">
        <h3 class="text-center text-sunset-soft">历练结算</h3>
        <p class="text-center text-xs text-ink/50">历时 {{ fmtDuration(t()!.seconds) }}</p>
        <ul class="space-y-1 text-sm">
          <li
            v-for="(r, i) in rows" :key="r.key"
            class="stagger-row flex justify-between"
            :style="rowDelay(i)"
          >
            <span>{{ r.label }}</span>
            <span class="tnum">
              <template v-if="r.key === 'battles'">
                <span :class="sBattles.changed.value && 'value-flash'">{{ Math.round(sBattles.shown.value) }}</span> 战
                <span :class="sWins.changed.value && 'value-flash'">{{ Math.round(sWins.shown.value) }}</span> 胜({{ winRate }})
              </template>
              <template v-else-if="r.key === 'stone'">
                +<span :class="sStone.changed.value && 'value-flash'">{{ fmt(sStone.shown.value) }}</span>
              </template>
              <template v-else-if="r.key === 'exp'">
                +<span :class="sExp.changed.value && 'value-flash'">{{ fmt(sExp.shown.value) }}</span>
              </template>
              <template v-else-if="r.key === 'equip'">
                拾得 <span :class="sEquip.changed.value && 'value-flash'">{{ Math.round(sEquip.shown.value) }}</span> 件
              </template>
              <template v-else-if="r.key === 'pill'">
                <span :class="sPill.changed.value && 'value-flash'">{{ Math.round(sPill.shown.value) }}</span> 枚
              </template>
              <template v-else-if="r.key === 'herb'">
                <span :class="sHerb.changed.value && 'value-flash'">{{ Math.round(sHerb.shown.value) }}</span> /
                <span :class="sOre.changed.value && 'value-flash'">{{ Math.round(sOre.shown.value) }}</span>
              </template>
              <template v-else-if="r.key === 'cards'">
                <span :class="sCards.changed.value && 'value-flash'">{{ Math.round(sCards.shown.value) }}</span> 张
              </template>
              <template v-else-if="r.key === 'companions'">
                <span :class="sCompanions.changed.value && 'value-flash'">{{ Math.round(sCompanions.shown.value) }}</span> 人
              </template>
              <template v-else-if="r.key === 'events'">
                <span :class="sEvents.changed.value && 'value-flash'">{{ Math.round(sEvents.shown.value) }}</span> 桩
              </template>
            </span>
          </li>
        </ul>
        <p class="text-center text-xs text-ink/40">所获已并入本尊,不待领取。</p>
        <button class="btn btn-primary w-full" @click="close">收下</button>
      </div>
    </div>
  </Transition>
</template>
