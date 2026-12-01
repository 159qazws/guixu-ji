<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useMarket } from '@/stores/market'
import type { MarketGood } from '@/core/market'
import { gnValue } from '@/utils/gnum'
import { fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'
import TabHub from '@/components/TabHub.vue'
import type { HubTab } from '@/components/tabHub'
import MarketHexagramPanel from '@/components/MarketHexagramPanel.vue'
import MarketSubPanel from '@/components/MarketSubPanel.vue'
import MysteryPanel from '@/components/MysteryPanel.vue'
import TianjiPanel from '@/components/TianjiPanel.vue'
import PiggyPanel from '@/components/PiggyPanel.vue'
import GuideLink from '@/components/GuideLink.vue'
import ContentMotif from '@/components/ContentMotif.vue'
import { contentMotif, type MotifName } from '@/data/contentArt'
import { qualityByRank } from '@/data/qualities'
import { PILLS } from '@/data/pills'

/**
 * 坊市(§1.2):货架 + 二级页签(算卦 / 聚宝阁 / 客栈 / 鉴宝楼 / 典当铺 / 天机阁 / 神秘商店 / 福猪)。
 * 这块原先挂在洞府页里,7-tab 骨架把它独立成一级 tab。
 *
 * 收敛说明:
 *  · 货架(灵石的大出口)是坊市的本体,不占页签,常驻页首。
 *  · 「算卦」是唯一入口:原坊市八卦摊(DivinationPanel)、坊市五子里的「算卦·三卦」、
 *    星命页的「问卦」三处合并为 MarketHexagramPanel(内部再分八卦摊/三卦/问卦)。
 *  · 聚宝阁/客栈/鉴宝楼/典当铺四子由 MarketSubPanel 按 `section` 分派。
 *  · 「天机阁」(换技能书 → 参悟 → 上技能位)原挂在 BOSS 页的「天机榜」二级页里,
 *    按其归属(以名声换书,是铺子而不是战斗)搬进坊市,见 TianjiPanel。
 * 业务逻辑一行未动,只是换了承载与入口。
 */
const TABS: HubTab[] = [
  { key: 'divine', label: '算卦', icon: 'star' },
  { key: 'treasure', label: '聚宝阁', icon: 'gem' },
  { key: 'inn', label: '客栈', icon: 'person' },
  { key: 'appraise', label: '鉴宝楼', icon: 'seal' },
  { key: 'pawn', label: '典当铺', icon: 'coin' },
  { key: 'tianji', label: '天机阁', icon: 'formation' },
  // §17 活动系统:神秘商店与福猪储蓄挂在坊市,与坊市同开
  { key: 'mystery', label: '神秘商店', icon: 'jade' },
  { key: 'piggy', label: '福猪', icon: 'stone' }
]

const res = useResources()
const ui = useUi()

// 货随辰走,买走即空格。紧俏货是溢价买断 —— 刷得出来就别花这个冤枉钱。
const market = useMarket()
const marketRows = computed(() => market.rows)
const marketUnlocked = computed(() => market.unlocked)
function canAfford(g: MarketGood): boolean {
  return gnValue(res.spiritStone) >= gnValue(g.price)
}

/**
 * 货架纹样:材料/紧俏货走灵材纹样,丹药走丹药纹样(与行囊/图鉴同一枚徽记)。
 * 装备、道侣卡没有内容纹样,返回 null —— 行首就不占那一格,由文字补上。
 */
function goodMotif(g: MarketGood): MotifName | null {
  if (g.materialId) return contentMotif('material', g.materialId)
  if (g.pillId) return contentMotif('pill', g.pillId)
  return null
}
/** 纹样配色:丹药按品阶色(与行囊一致),材料给一抹青铜 —— 坊市不逐件评品阶 */
function goodMotifColor(g: MarketGood): string {
  if (g.pillId) {
    const p = PILLS.find((x) => x.id === g.pillId)
    if (p) return qualityByRank(p.quality).color
  }
  return '#9fb0c8'
}

// 成交特效:铜钱从成交那行蹦起。只记「刚成交的是哪一行」,纯表现层状态,
// 不碰 market 的账;0.8s 后自行收场。连购时以最后一单为准,定时器重置即可。
const buyFxKey = ref('')
let buyFxTimer: ReturnType<typeof setTimeout> | null = null
function doBuy(g: MarketGood) {
  const r = market.buy(g.key)
  if (!r.ok) ui.toast(r.reason, 'bad')
  else {
    playSfx('marketDeal') // 铜钱叮:只在真的成交那一下响
    ui.toast(`购下「${g.name}」×${g.qty}`, 'good')
    buyFxKey.value = g.key
    if (buyFxTimer) clearTimeout(buyFxTimer)
    buyFxTimer = setTimeout(() => { buyFxKey.value = '' }, 800)
  }
}
onUnmounted(() => { if (buyFxTimer) clearTimeout(buyFxTimer) })
</script>

<template>
  <div class="space-y-4">
    <!-- 坊市首屏横幅:掌灯夜坊水墨图,叠市名与成交口径 -->
    <section class="page-hero page-hero-market" data-block="market-hero">
      <div class="page-hero-veil" aria-hidden="true" />
      <div class="page-hero-body">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="page-hero-title">坊市</div>
            <div class="page-hero-sub">百业辐辏 · 皆以灵石相易</div>
          </div>
          <span v-if="marketUnlocked" class="rh-chip shrink-0 tnum">灵石 {{ fmtG(res.spiritStone) }}</span>
        </div>
        <div class="page-hero-sub">
          <template v-if="marketUnlocked">一时辰换一批 · 卖完不补</template>
          <template v-else>筑基之后,行囊里有了东西,方才开市</template>
        </div>
      </div>
    </section>

    <!-- 坊市:灵石的大出口 —— 货架一时辰一换,价格随阶走同一把尺 -->
    <section class="card" data-block="market">
      <div class="flex items-center justify-between">
        <h3 class="card-title">坊市</h3>
        <span class="tnum text-[10px] text-ink/40">灵石 {{ fmtG(res.spiritStone) }} · 一时辰换一批 · 卖完不补</span>
      </div>
      <p v-if="!marketUnlocked" class="rounded border border-dashed border-hairline-strong px-2 py-2 text-[11px] leading-relaxed text-ink/40">
        坊市未开 —— 筑基之后,行囊里有了东西,才谈得上买卖。
      </p>
      <div v-else class="space-y-1">
        <div
          v-for="g in marketRows" :key="g.key"
          class="relative rounded border px-2 py-1.5"
          :class="market.isSold(g.key) ? 'border-hairline opacity-45' : g.hot ? 'border-sunset/40' : 'border-hairline'"
        >
          <!-- 成交特效:铜钱自成交那行蹦起散开(纯装饰,不接事件) -->
          <span v-if="buyFxKey === g.key" :key="'fx' + buyFxKey" class="coin-fly" aria-hidden="true">
            <i v-for="n in 6" :key="n" />
          </span>
          <div class="flex items-center justify-between">
            <span class="flex min-w-0 items-center gap-1.5">
              <span
                v-if="goodMotif(g)"
                class="grid h-6 w-6 shrink-0 place-items-center rounded border border-hairline-strong bg-canvas-card/60"
                :style="{ color: goodMotifColor(g) }"
              >
                <ContentMotif :name="goodMotif(g)!" :size="16" />
              </span>
              <span class="min-w-0 truncate text-xs" :class="g.hot ? 'text-sunset-soft' : ''">
                {{ g.name }}<small class="ml-1 text-ink/40">×{{ g.qty }}</small>
                <span v-if="g.hot" class="ml-1 text-[10px] text-sunset-soft/80">紧俏</span>
                <span v-if="market.isSold(g.key)" class="ml-1 text-[10px] text-ink/35">已售出</span>
              </span>
            </span>
            <button
              class="btn btn-xs"
              :disabled="market.isSold(g.key) || !canAfford(g)"
              @click="doBuy(g)"
            >{{ fmtG(g.price) }} 灵石</button>
          </div>
          <div class="text-[10px] text-ink/45">{{ g.desc }}</div>
        </div>
        <GuideLink legend="m_market" />
      </div>
    </section>

    <!-- 坊市五子功能(§13.2):算卦 / 聚宝阁 / 客栈 / 鉴宝楼 / 典当铺,与坊市同开。
         货架之上铺一条二级页签栏 —— 拥挤的平铺收进分页。 -->
    <TabHub v-if="marketUnlocked" :tabs="TABS" sync>
      <template #default="{ active }">
        <MarketHexagramPanel v-if="active === 'divine'" />
        <MarketSubPanel v-else-if="active === 'treasure'" section="treasure" />
        <MarketSubPanel v-else-if="active === 'inn'" section="inn" />
        <MarketSubPanel v-else-if="active === 'appraise'" section="appraise" />
        <MarketSubPanel v-else-if="active === 'pawn'" section="pawn" />
        <TianjiPanel v-else-if="active === 'tianji'" />
        <MysteryPanel v-else-if="active === 'mystery'" />
        <PiggyPanel v-else />
      </template>
    </TabHub>
  </div>
</template>
