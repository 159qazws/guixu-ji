<script setup lang="ts">
/**
 * 人物页:三个页签(道基 / 功法 / 称号)。
 *
 * 「图鉴」页签已按 IA 收敛上移到主页(CodexTab 现为唯一入口,并已合并灵材谱/技艺),
 * 此处不再重复。页签统一交给 TabHub 铺开。
 *
 * 拆分纪律:子组件各自 `useXxx()` 取 store(store 本身就是全局单例,
 * 不会分裂状态);但**同一份派生数据只在一处计算** —— 三维的平滑信号在这里算一次,
 * 传给 PanelTab,不在两边各算一遍。
 */
import { computed } from 'vue'
import TabHub from '@/components/TabHub.vue'
import GuideLink from '@/components/GuideLink.vue'
import type { HubTab } from '@/components/tabHub'
import { usePlayer } from '@/stores/player'
import { useMarrow } from '@/stores/marrow'
import { useInventory } from '@/stores/inventory'
import { useUi } from '@/stores/ui'
import { useSmoothNumber } from '@/composables/useSmoothNumber'
import { createRandom } from '@/utils/random'
import { statLabel, statValueText } from '@/utils/statFormat'
import { marrowAffixDef } from '@/data/marrow'
import { XISUI_DAN_ID } from '@/core/loot'
import { playSfx } from '@/core/sfx'
import PanelTab from './character/PanelTab.vue'
import GongfaTab from './character/GongfaTab.vue'
import TitlesTab from './character/TitlesTab.vue'
import ShizhuangPanel from '@/components/ShizhuangPanel.vue'
import DaojiPanel from '@/components/DaojiPanel.vue'

const player = usePlayer()
const marrow = useMarrow()
const inv = useInventory()
const ui = useUi()

const TABS = computed<HubTab[]>(() => [
  { key: 'panel', label: '道基', icon: 'person' },
  { key: 'gongfa', label: '功法', icon: 'scroll' },
  { key: 'titles', label: player.unlockedTitleList.length ? `称号 ${player.unlockedTitleList.length}` : '称号', icon: 'seal' }
])

const stats = computed(() => player.finalStats)

// ---------- 道体 · 洗髓 ----------
const xisuiCount = computed(() => inv.materialCount(XISUI_DAN_ID))

function entryText(key: string, value: number): string {
  return `${marrowAffixDef(key)?.name ?? statLabel(key)} ${statValueText(key, value)}`
}

/** 该槽是否正悬着候选(洗了还没拍板) */
function pendingAt(i: number) {
  return marrow.pending?.index === i ? marrow.pending.candidate : null
}

function wash(i: number) {
  const r = marrow.washSlot(i, createRandom())
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function acceptWash() {
  if (marrow.accept()) { ui.toast('道体已换骨', 'good'); playSfx('breakthroughOk') }
}
function rejectWash() {
  if (marrow.reject()) ui.toast('保留旧髓,洗髓丹已耗', 'info')
}

// 三维变化信号:换装/强化/换功法后用来闪一下(见 PanelTab 里的 value-flash)
const sAtk = useSmoothNumber(computed(() => stats.value.attack.m * 10 ** stats.value.attack.e), { jumpAbove: 1e13 })
const sDef = useSmoothNumber(computed(() => stats.value.defense.m * 10 ** stats.value.defense.e), { jumpAbove: 1e13 })
const sHp = useSmoothNumber(computed(() => stats.value.maxHp.m * 10 ** stats.value.maxHp.e), { jumpAbove: 1e13 })
</script>

<template>
  <TabHub :tabs="TABS">
    <template #default="{ active }">
      <!-- 页签切换:借全局 fade 过渡(淡入 + 轻微上浮)。三个页签组件都是多根节点,
           Transition 需要单根,故用带 key 的包装 div 接住 —— 间距类随包装层走。 -->
      <Transition name="fade" mode="out-in">
        <div :key="active" class="space-y-4">
          <template v-if="active === 'panel'">
            <PanelTab :stats="stats" :s-atk="sAtk" :s-def="sDef" :s-hp="sHp" />

            <!-- 道体 · 洗髓:三槽战斗向词条,洗髓丹洗髓、候选二选一(替换/保留)。
                 道体是凡身:转世清空,与灵根(天赋牌面)互不相干。 -->
            <section class="card" data-block="marrow">
              <div class="flex items-center justify-between">
                <h3 class="card-title">道体 · 洗髓</h3>
                <span class="text-[10px] text-ink/40">洗髓丹 ×{{ xisuiCount }} · 首领处可得</span>
              </div>
              <div class="gx-rule"></div>
              <div
                v-for="i in 3" :key="i"
                class="rounded border px-2 py-1.5"
                :class="pendingAt(i - 1) ? 'border-sunset/55 bg-sunset/5' : 'border-hairline'"
              >
                <div class="flex items-center gap-2">
                  <span class="w-8 shrink-0 text-[10px] text-ink/40">{{ ['一', '二', '三'][i - 1] }}窍</span>
                  <template v-if="pendingAt(i - 1)">
                    <!-- 新旧对比:旧髓划灰,候选亮 bronze -->
                    <span class="shrink-0 text-[11px] text-ink/35 line-through">
                      {{ marrow.slots[i - 1] ? entryText(marrow.slots[i - 1]!.key, marrow.slots[i - 1]!.value) : '空窍' }}
                    </span>
                    <span class="shrink-0 text-[11px] text-sunset-soft">
                      → {{ entryText(pendingAt(i - 1)!.key, pendingAt(i - 1)!.value) }}
                    </span>
                    <span class="ml-auto flex shrink-0 gap-1">
                      <button class="btn btn-primary btn-xs" @click="acceptWash">替换</button>
                      <button class="btn btn-xs" @click="rejectWash">保留</button>
                    </span>
                  </template>
                  <template v-else>
                    <span class="shrink-0 text-[11px]" :class="marrow.slots[i - 1] ? 'text-sunset-soft' : 'text-ink/30'">
                      {{ marrow.slots[i - 1] ? entryText(marrow.slots[i - 1]!.key, marrow.slots[i - 1]!.value) : '空窍 · 未洗' }}
                    </span>
                    <button
                      class="btn ml-auto shrink-0 btn-xs"
                      :disabled="xisuiCount < 1"
                      @click="wash(i - 1)"
                    >洗髓(丹 1)</button>
                  </template>
                </div>
              </div>
              <GuideLink legend="c_marrow" />
            </section>

            <!-- 道基:每十层道关所刻的规则型词条,最多 3 枚(见 data/realmGates) -->
            <DaojiPanel />

            <!-- 时装 · 衣冠:三槽外观,添置花灵石、在着给小额常驻词条(灵石的一条真出口) -->
            <ShizhuangPanel />
          </template>

          <TitlesTab v-else-if="active === 'titles'" />

          <GongfaTab v-else />
        </div>
      </Transition>
    </template>
  </TabHub>
</template>
