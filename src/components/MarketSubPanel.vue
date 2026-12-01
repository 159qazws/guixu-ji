<script setup lang="ts">
/**
 * 坊市子功能(§13.2):聚宝阁 / 客栈 / 鉴宝楼 / 典当铺。
 *
 * IA 收敛后,坊市一级 tab 把这四子各铺成一个二级页签,由 `section` prop 决定渲染哪一块;
 * 原先的「算卦·三卦」已并入 MarketHexagramPanel(与八卦摊、问卦三合一),此处不再重复。
 * 每日次数账、扣费原子纪律、抽奖池全在 stores/market + core/market,这里只渲染与派发手势。
 */
import { computed, ref } from 'vue'
import { useMarket } from '@/stores/market'
import { useResources } from '@/stores/resources'
import { useCompanions } from '@/stores/companions'
import { useUi } from '@/stores/ui'
import {
  APPRAISAL_RANK_MAX, APPRAISAL_RANK_MIN, TREASURE_OFFERS, PAWN_YUELI_UNIT, XIAYI_TITLE_COST,
  appraisalPrice, innShardPrice, pawnStone, treasureStonePack
} from '@/core/market'
import { cardNameOf } from '@/data/companions'
import { gnValue } from '@/utils/gnum'
import { fmtG } from '@/utils/format'
import { playSfx } from '@/core/sfx'

const props = defineProps<{ section: string }>()

const market = useMarket()
const res = useResources()
const comp = useCompanions()
const ui = useUi()

const TITLES: Record<string, string> = { treasure: '聚宝阁', inn: '客栈', appraise: '鉴宝楼', pawn: '典当铺' }
const title = computed(() => TITLES[props.section] ?? '坊市')

const lastLine = ref('')

const lingshi = computed(() => fmtG(res.spiritStone))
const xiayi = computed(() => Math.round(gnValue(res.currencyOf('xiayi'))))
const wencai = computed(() => Math.round(gnValue(res.currencyOf('wencaizhi'))))
const zuanshi = computed(() => Math.round(gnValue(res.currencyOf('zuanshi'))))
const yueli = computed(() => Math.round(gnValue(res.currencyOf('yueli'))))
const shardPrice = computed(() => innShardPrice(market.tier))
const appraisePrice = computed(() => appraisalPrice(market.tier))
/** 钻石袋当前阶实际开出的灵石量(给「1 钻石」补个实数,免去猜) */
const stonePack = computed(() => treasureStonePack(market.tier))
/** 典当每档(PAWN_YUELI_UNIT 阅历)折得的灵石 —— 让「按当前阶折灵石」有个具体数 */
const pawnPerDeal = computed(() => pawnStone(market.tier, PAWN_YUELI_UNIT))

// ---------- 聚宝阁 ----------
function buyTreasure(id: string) {
  playSfx('click')
  const r = market.treasureBuy(id)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  playSfx('marketDeal')
  lastLine.value = `${r.gave ?? '兑换已成'}`
}

// ---------- 客栈 ----------
function doAid() {
  playSfx('click')
  const r = market.innAid()
  if (!r.ok) {
    ui.toast(r.reason, 'info')
    return
  }
  playSfx('marketDeal')
  lastLine.value = `帮道侣一次,侠义 +5,${cardNameOf(r.cardQuality ?? market.cardTier)} +${r.cards ?? 0}(今日免费帮道侣剩 ${market.innAidLeft})`
}
function doShard() {
  playSfx('click')
  const r = market.innShard()
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  playSfx('marketDeal')
  const card = cardNameOf(r.cardQuality ?? market.cardTier)
  lastLine.value = r.free
    ? `抽得碎片,阅历 +${r.yueli},${card} +${r.cards ?? 0}(今日免费抽剩 ${market.innShardLeft})`
    : `花 ${fmtG(shardPrice.value)} 抽得碎片,阅历 +${r.yueli}${r.cards ? `,${card} +${r.cards}` : ''}`
}

// ---------- 鉴宝楼 ----------
function doAppraise() {
  playSfx('click')
  const r = market.appraise()
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  playSfx('breakthroughOk')
  lastLine.value = `鉴得「${r.name ?? ''}」(${r.rank} 档)`
}

// ---------- 典当铺 ----------
const pawnAmount = ref(10)
function doPawn() {
  playSfx('click')
  const r = market.pawnDeal(pawnAmount.value)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  playSfx('marketDeal')
  lastLine.value = `典当 ${pawnAmount.value} 阅历,得灵石 +${r.stone}`
}

// ---------- 侠义兑称号 ----------
function doTitle() {
  playSfx('click')
  const r = market.exchangeXiayiTitle()
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  playSfx('breakthroughOk')
  lastLine.value = '以侠义换得称号「侠名远播」'
}
</script>

<template>
  <section class="card" data-block="market-subs">
    <div class="flex items-center justify-between">
      <h3 class="card-title">{{ title }}</h3>
      <span class="tnum text-[10px] text-ink/40">灵石 {{ lingshi }} · 侠义 {{ xiayi }} · 文采 {{ wencai }} · 钻石 {{ zuanshi }} · 阅历 {{ yueli }}</span>
    </div>
    <div class="gx-rule" />

    <p v-if="lastLine" class="log-line rounded border border-sunset/30 bg-sunset/5 px-2 py-1 text-[11px] text-ink/80">
      {{ lastLine }}
    </p>

    <!-- 一、聚宝阁(含侠义兑称号) -->
    <template v-if="section === 'treasure'">
      <div class="flex items-center justify-between">
        <span class="text-[11px] text-ink/60">每日限兑</span>
        <span class="tnum text-[10px] text-ink/40">今日剩 {{ market.treasureLeft }}</span>
      </div>
      <div
        v-for="o in TREASURE_OFFERS" :key="o.id"
        class="flex items-center justify-between gap-2 rounded border border-hairline px-2 py-1"
      >
        <span class="min-w-0">
          <span class="text-xs">{{ o.name }}</span>
          <small class="ml-1 text-[10px] text-ink/40">
            {{ o.desc }}<template v-if="o.id === 'stone_pack'">(当前约 {{ fmtG(stonePack) }} 灵石)</template>
          </small>
        </span>
        <button
          class="btn shrink-0 btn-xs"
          :disabled="market.treasureLeft <= 0"
          @click="buyTreasure(o.id)"
        >{{ o.cost }} {{ o.costKind === 'wencaizhi' ? '文采' : '钻石' }}</button>
      </div>

      <!-- 侠义兑称号 -->
      <div class="flex items-center justify-between border-t border-hairline pt-1.5">
        <span class="text-[11px] text-ink/60">侠义兑称号 · {{ XIAYI_TITLE_COST }} 侠义换「侠名远播」</span>
        <button
          class="btn btn-xs"
          :disabled="xiayi < XIAYI_TITLE_COST"
          @click="doTitle"
        >兑换</button>
      </div>
    </template>

    <!-- 二、客栈 -->
    <template v-else-if="section === 'inn'">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] text-ink/60">帮道侣 / 抽碎片</span>
        <span class="shrink-0 text-[10px] text-ink/45">
          {{ cardNameOf(market.cardTier) }} {{ comp.cardCountOf(market.cardTier) }} · 今日尚可产 {{ market.innCardsLeft }}
        </span>
      </div>
      <div class="flex gap-1">
        <button class="btn btn-xs" :disabled="market.innAidLeft <= 0" @click="doAid">
          帮道侣(免费 {{ market.innAidLeft }})
        </button>
        <button class="btn btn-xs" @click="doShard">
          抽碎片({{ market.innShardLeft > 0 ? `免费 ${market.innShardLeft}` : `灵石 ${fmtG(shardPrice)}` }})
        </button>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/40">
        客栈是市井里最寻常的去处:帮人一把积侠义,抽一枚碎片攒阅历 —— 两样都顺手带张人物卡(道侣激活料),品级随你的大境界走。
      </p>
    </template>

    <!-- 三、鉴宝楼 -->
    <template v-else-if="section === 'appraise'">
      <div class="flex items-center justify-between">
        <span class="text-[11px] text-ink/60">随机档器物</span>
        <button
          class="btn btn-xs"
          :disabled="gnValue(res.spiritStone) < gnValue(appraisePrice)"
          @click="doAppraise"
        >鉴宝 · {{ fmtG(appraisePrice) }} 灵石</button>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/40">
        付 {{ fmtG(appraisePrice) }} 灵石鉴一件器物,{{ APPRAISAL_RANK_MIN }}~{{ APPRAISAL_RANK_MAX }} 品档随机,成色看运气。
      </p>
    </template>

    <!-- 四、典当铺 -->
    <template v-else>
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] text-ink/60">阅历换钱</span>
        <span class="flex shrink-0 items-center gap-1">
          <input
            v-model.number="pawnAmount"
            type="number"
            :min="PAWN_YUELI_UNIT"
            class="w-16 rounded border border-hairline-strong bg-canvas-card/60 px-1.5 py-0.5 text-right text-xs tnum"
          />
          <button
            class="btn btn-xs"
            :disabled="pawnAmount < PAWN_YUELI_UNIT || yueli < pawnAmount"
            @click="doPawn"
          >典当得 {{ fmtG(pawnStone(market.tier, pawnAmount)) }} 灵石</button>
        </span>
      </div>
      <p class="text-[10px] text-ink/35">
        以阅历折灵石:每 {{ PAWN_YUELI_UNIT }} 阅历折一档,当前阶每档约 {{ fmtG(pawnPerDeal) }} 灵石。
      </p>
    </template>
  </section>
</template>
