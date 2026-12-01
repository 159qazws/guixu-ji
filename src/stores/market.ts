import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { createRandom, type RandomService } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { MARKET_UNLOCK_MAJOR } from '@/data/constants'
import { artifactDef } from '@/data/artifacts'
import { templateDef } from '@/data/equipment'
import { dayNumberOf } from '@/core/daily'
import { divinePrice } from '@/core/divine'
import { generateEquipment } from '@/core/equipGen'
import { cardQualityForMajor, type DaoistQuality } from '@/data/companions'
import {
  INN_AID_CARDS, INN_AID_XIAYI, INN_DAILY_CARD_CAP, INN_FREE_AID_PER_DAY, INN_FREE_SHARD_PER_DAY,
  INN_SHARD_CARDS, INN_SHARD_YUELI,
  PAWN_YUELI_UNIT, TREASURE_DAILY_LIMIT, TRIGRAM_MANUAL_PAGES, XIAYI_TITLE_COST,
  appraisalPrice, appraisalRank, drawAccessory, innShardPrice, manualPageRank,
  marketGoods, marketSlotOf, pawnStone, treasureOfferById, treasureStonePack,
  trigramById, type MarketGood
} from '@/core/market'
import { usePlayer } from './player'
import { useResources } from './resources'
import { useInventory } from './inventory'
import { useGame } from './game'
import { useDivine } from './divine'
import { useTowers } from './towers'
import { useCompanions } from './companions'

// 坊市分片:只存「这一时辰买走了哪几格」—— 货架本身按时间戳派生(marketSlotOf),
// 不落盘、不需要迁移;坏档自愈靠 sanitize。离线归来 slot 自然落后,ensure 一推即换货。
// §13.2 五子功能(算卦/聚宝阁/客栈/鉴宝楼/典当铺)的每日次数与本片同落一盘。

/** 算卦结果(兑卦透传 divine 的法宝结果) */
export interface MarketTrigramOutcome {
  ok: boolean
  reason?: string
  trigram?: string
  kind?: 'artifact' | 'accessory' | 'manual'
  name?: string
  duplicate?: boolean
  essenceGained?: number
  free?: boolean
  pages?: number
  pageRank?: number
}

export const useMarket = defineStore('market', () => {
  /** 当前时辰号(派生值的落盘影子:只用来和 marketSlotOf(now) 对账) */
  const slot = ref(0)
  /** 本时辰已售格位键 */
  const sold = ref<string[]>([])

  // —— §13.2 五子功能:每日次数账(与货架同片) ——
  /** 五子功能次数所属日界(UTC 日号) */
  const subDay = ref(0)
  /** 客栈·今日已用免费帮道侣次数 */
  const innAidUsed = ref(0)
  /** 客栈·今日已用免费抽碎片次数 */
  const innShardUsed = ref(0)
  /** 客栈·今日已发出的人物卡(免费 + 付费合计,封顶 INN_DAILY_CARD_CAP) */
  const innCardsToday = ref(0)
  /** 聚宝阁·今日已兑换次数 */
  const treasureUsed = ref(0)
  /** 鉴宝楼·累计鉴宝次数(计数用) */
  const appraisals = ref(0)
  /** 典当铺·累计典当笔数(计数用) */
  const pawnDeals = ref(0)

  /** 跨日推进:五子功能每日次数归零 */
  function ensureSubs(now: number = Date.now()): boolean {
    const day = dayNumberOf(now)
    if (subDay.value === day) return false
    subDay.value = day
    innAidUsed.value = 0
    innShardUsed.value = 0
    innCardsToday.value = 0
    treasureUsed.value = 0
    return true
  }

  const innAidLeft = computed(() => Math.max(0, INN_FREE_AID_PER_DAY - innAidUsed.value))
  const innShardLeft = computed(() => Math.max(0, INN_FREE_SHARD_PER_DAY - innShardUsed.value))
  const innCardsLeft = computed(() => Math.max(0, INN_DAILY_CARD_CAP - innCardsToday.value))

  /** 本境界的人物卡档位 —— 客栈、货架、掉落三处共用同一把尺(见 data/companions) */
  const cardTier = computed<DaoistQuality>(() => cardQualityForMajor(usePlayer().major))

  /**
   * 客栈发卡:受「每日上限」封顶,返回实际发出的张数。
   * 免费次数外花灵石继续抽时,卡量不再随之增长 —— 付费买的是阅历,不是卡。
   */
  function grantInnCards(want: number): number {
    const give = Math.max(0, Math.min(want, innCardsLeft.value))
    if (give > 0) {
      innCardsToday.value += give
      useCompanions().addCards(cardTier.value, give)
    }
    return give
  }
  const treasureLeft = computed(() => Math.max(0, TREASURE_DAILY_LIMIT - treasureUsed.value))

  /** 推进货架:时辰号对不上就换货。返回是否换了(供 UI/toast 提示「换货了」) */
  function ensure(now: number): boolean {
    ensureSubs(now)
    const cur = marketSlotOf(now)
    if (slot.value === cur) return false
    slot.value = cur
    sold.value = []
    return true
  }

  const unlocked = computed(() => usePlayer().major >= MARKET_UNLOCK_MAJOR)
  /** 坊市看的是玩家当前阶(同灵脉 veinService 口径:阶 = 大境界 + 1,封顶 12) */
  const tier = computed(() => Math.min(12, usePlayer().major + 1))
  const rows = computed<MarketGood[]>(() =>
    unlocked.value ? marketGoods(slot.value, tier.value, usePlayer().major) : []
  )

  function isSold(key: string): boolean {
    return sold.value.includes(key)
  }

  /** 买入一格:不足则一分不动(spendStone 纪律);装备格拿的是货架上那件实物 */
  function buy(key: string): { ok: boolean; reason: string } {
    if (!unlocked.value) return { ok: false, reason: '坊市未开' }
    const good = rows.value.find((g) => g.key === key)
    if (!good) return { ok: false, reason: '无此货' }
    if (sold.value.includes(key)) return { ok: false, reason: '已售出,下个时辰请早' }
    const res = useResources()
    if (!res.spendStone(good.price)) return { ok: false, reason: '灵石不足' }
    const inv = useInventory()
    if ((good.kind === 'material' || good.kind === 'hot') && good.materialId) {
      inv.addMaterial(good.materialId, good.qty)
    } else if (good.kind === 'pill' && good.pillId) {
      inv.addPill(good.pillId, good.qty)
    } else if (good.kind === 'card') {
      useCompanions().addCards(good.cardQuality ?? cardTier.value, good.qty)
    } else if (good.kind === 'equip' && good.equip) {
      inv.acquire(good.equip)
    }
    sold.value = [...sold.value, key]
    // 坊市记账:灵石称号(贾仙)认这笔真实计数
    useGame().track('marketDeals')
    return { ok: true, reason: '' }
  }

  // ---------- §13.2 五子功能 ----------

  /**
   * 算卦:兑卦走既有 divine(法宝池与首领掉落同源),巽卦抽配件(器物),
   * 离卦抽秘籍(残页)。巽/离按当前阶付同尺卦资,不足一分不动。
   */
  function castTrigram(id: string, now: number = Date.now(), rng: RandomService = createRandom()): MarketTrigramOutcome {
    const tg = trigramById(id)
    if (!tg) return { ok: false, reason: '无此卦' }
    if (tg.kind === 'artifact') {
      const r = useDivine().ask(now, rng)
      if (!r.ok) return { ok: false, reason: r.reason }
      return {
        ok: true, trigram: tg.name, kind: 'artifact',
        name: r.id ? artifactDef(r.id)?.name : undefined,
        duplicate: r.duplicate, essenceGained: r.essenceGained, free: r.free
      }
    }
    const res = useResources()
    if (!res.spendStone(divinePrice(tier.value))) return { ok: false, reason: '灵石不足' }
    if (tg.kind === 'accessory') {
      const eq = drawAccessory(tier.value, rng)
      useInventory().acquire(eq)
      return { ok: true, trigram: tg.name, kind: 'accessory', name: templateDef(eq.templateId).name }
    }
    const rank = manualPageRank(tier.value)
    res.addPage(rank, TRIGRAM_MANUAL_PAGES)
    return { ok: true, trigram: tg.name, kind: 'manual', pages: TRIGRAM_MANUAL_PAGES, pageRank: rank }
  }

  /** 聚宝阁:文采值/钻石兑换,每日 TREASURE_DAILY_LIMIT 次封顶 */
  function treasureBuy(offerId: string, now: number = Date.now()): { ok: boolean; reason: string; gave?: string } {
    ensureSubs(now)
    const offer = treasureOfferById(offerId)
    if (!offer) return { ok: false, reason: '无此货' }
    if (treasureUsed.value >= TREASURE_DAILY_LIMIT) return { ok: false, reason: '今日兑换次数已尽' }
    const res = useResources()
    if (!res.spendCurrency(offer.costKind, offer.cost)) {
      return { ok: false, reason: offer.costKind === 'wencaizhi' ? '文采值不足' : '钻石不足' }
    }
    treasureUsed.value += 1
    if (offer.id === 'trial_ticket') {
      useTowers().addTicket(1)
      return { ok: true, reason: '', gave: '试剑涯门票 ×1' }
    }
    const pack = treasureStonePack(tier.value)
    res.addStone(pack)
    return { ok: true, reason: '', gave: `灵石 +${Math.round(gnValue(pack))}` }
  }

  /** 客栈·帮道侣:每日 3 次免费,给侠义 + 本境界档期的人物卡,计入援助/客栈计数 */
  function innAid(now: number = Date.now()): { ok: boolean; reason: string; free?: boolean; cards?: number; cardQuality?: DaoistQuality } {
    ensureSubs(now)
    if (innAidUsed.value >= INN_FREE_AID_PER_DAY) return { ok: false, reason: '今日免费帮道侣次数已尽' }
    innAidUsed.value += 1
    useResources().addCurrency('xiayi', INN_AID_XIAYI)
    const cards = grantInnCards(INN_AID_CARDS)
    const g = useGame()
    g.track('aidCount')
    g.track('innVisits')
    return { ok: true, reason: '', free: true, cards, cardQuality: cardTier.value }
  }

  /** 客栈·抽碎片:每日 3 次免费,过次按阶付灵石继续;碎片给阅历 + 本境界档期的人物卡 */
  function innShard(now: number = Date.now()): { ok: boolean; reason: string; free?: boolean; yueli?: number; cards?: number; cardQuality?: DaoistQuality } {
    ensureSubs(now)
    const res = useResources()
    let free = false
    if (innShardUsed.value < INN_FREE_SHARD_PER_DAY) {
      free = true
    } else if (!res.spendStone(innShardPrice(tier.value))) {
      return { ok: false, reason: '灵石不足' }
    }
    innShardUsed.value += 1
    res.addCurrency('yueli', INN_SHARD_YUELI)
    const cards = grantInnCards(INN_SHARD_CARDS)
    useGame().track('innVisits')
    return { ok: true, reason: '', free, yueli: INN_SHARD_YUELI, cards, cardQuality: cardTier.value }
  }

  /** 鉴宝楼:付灵石开一件随机档器物 */
  function appraise(_now: number = Date.now(), rng: RandomService = createRandom()): { ok: boolean; reason: string; name?: string; rank?: number } {
    const res = useResources()
    if (!res.spendStone(appraisalPrice(tier.value))) return { ok: false, reason: '灵石不足' }
    const rank = appraisalRank(rng)
    const eq = generateEquipment(tier.value, rng, rank)
    useInventory().acquire(eq)
    appraisals.value += 1
    useGame().track('appraisals')
    return { ok: true, reason: '', name: templateDef(eq.templateId).name, rank }
  }

  /** 典当铺:以阅历换灵石(以 PAWN_YUELI_UNIT 起当) */
  function pawnDeal(yueli: number, _now: number = Date.now()): { ok: boolean; reason: string; stone?: number } {
    const amount = Math.floor(yueli)
    if (!Number.isFinite(amount) || amount < PAWN_YUELI_UNIT) return { ok: false, reason: `至少 ${PAWN_YUELI_UNIT} 阅历起当` }
    const res = useResources()
    if (!res.spendCurrency('yueli', amount)) return { ok: false, reason: '阅历不足' }
    const s = pawnStone(tier.value, amount)
    res.addStone(s)
    pawnDeals.value += 1
    useGame().track('pawnDeals')
    return { ok: true, reason: '', stone: Math.round(gnValue(s)) }
  }

  /** 侠义兑称号:15000 侠义换 1 个(解锁「侠名远播」) */
  function exchangeXiayiTitle(): { ok: boolean; reason: string } {
    const res = useResources()
    if (!res.spendCurrency('xiayi', XIAYI_TITLE_COST)) return { ok: false, reason: `需 ${XIAYI_TITLE_COST} 侠义` }
    useGame().track('xiayiTitles')
    return { ok: true, reason: '' }
  }

  function sanitize() {
    if (!Number.isFinite(slot.value) || slot.value < 0) slot.value = marketSlotOf(Date.now())
    if (!Array.isArray(sold.value)) sold.value = []
    sold.value = sold.value.filter((k) => typeof k === 'string')
    const int0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    subDay.value = int0(subDay.value)
    innAidUsed.value = Math.min(INN_FREE_AID_PER_DAY, int0(innAidUsed.value))
    innShardUsed.value = int0(innShardUsed.value)
    innCardsToday.value = Math.min(INN_DAILY_CARD_CAP, int0(innCardsToday.value))
    treasureUsed.value = Math.min(TREASURE_DAILY_LIMIT, int0(treasureUsed.value))
    appraisals.value = int0(appraisals.value)
    pawnDeals.value = int0(pawnDeals.value)
  }

  function resetForRebirth() {
    sold.value = []
    slot.value = marketSlotOf(Date.now())
  }

  return {
    slot, sold, unlocked, tier, rows, isSold, ensure, buy, sanitize, resetForRebirth,
    // §13.2 五子功能
    subDay, innAidUsed, innShardUsed, innCardsToday, treasureUsed, appraisals, pawnDeals,
    innAidLeft, innShardLeft, innCardsLeft, treasureLeft, ensureSubs, cardTier,
    castTrigram, treasureBuy, innAid, innShard, appraise, pawnDeal, exchangeXiayiTitle
  }
}, {
  persist: {
    ...persistConfig('market'),
    // 读档即洗:五子功能次数被改坏不炸面板(与 ui/daily 分片同一挂钩点)
    afterHydrate: () => { useMarket().sanitize() }
  }
})
