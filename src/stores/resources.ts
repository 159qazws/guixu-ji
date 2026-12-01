import { defineStore } from 'pinia'
import { ref } from 'vue'
import { gn, gnAdd, gnMulN, gnSubClamp, gnValue, type GNum } from '@/utils/gnum'
import { persistConfig } from '@/utils/storage'
import { cfg } from '@/core/remoteConfig'
import { useGame } from './game'
import { CURRENCIES } from '@/data/tables/currencies'

// 资源分片:灵石用 GNum(后期掉落的石量级会冲过 double 整数),
// 其余(灵气/灵草/矿石/道韵)按小时计产,普通数足够。
//
// §13.1 十一货币:灵石(spiritStone)/名声(fame)已是 GNum 字段;其余 9 种
// (钻石/金币/侠义/熔炼值/文采值/阅历/真元/修为/仙元力)统一落在 wallet 账本,
// 由 currencyOf/addCurrency/spendCurrency 三个出口统一收发 —— 不另开第二条通道。

/** 货币 id 白名单:对齐 tables/currencies.ts,未知 id 一概不入账 */
const CURRENCY_IDS = new Set(CURRENCIES.map((c) => c.id))
/** 走 GNum 字段的两种货币:量级会冲大,普通数接不住 */
const GNUM_CURRENCIES = new Set<string>(['lingshi', 'mingsheng'])

export const useResources = defineStore('resources', () => {
  const spiritStone = ref<GNum>({ m: 20, e: 0 })
  /**
   * 名声(§13.1 十一货币之一):无直接消耗,只作**门派准入门槛(双阈值)**。
   * 走 GNum 口径与灵石一致 —— 后期天机/世界 BOSS 产出的名声量级同样会冲大。
   */
  const fame = ref<GNum>({ m: 0, e: 0 })
  const qi = ref(0)
  const herb = ref(0)
  const ore = ref(0)
  const wudao = ref(0)
  const dust = ref(0)
  /**
   * 残页,按阶计(1 凡 / 2 真解 / 3 仙篆)。
   *
   * 原先 resources 里**根本没有 page 字段**,而 worldMemory 的产出表与 endgame 熔炉
   * 都会给 'page' —— 那些产出在 offline.ts 里被悄悄折成道韵,materials 里的
   * m_page_old / m_page_true / m_page_immortal 三件残页从头到尾无人引用。
   * 这里把它建成真资源:藏经阁抄经按阶把残页转成参悟助力。
   */
  const pages = ref<Record<number, number>>({ 1: 0, 2: 0, 3: 0 })

  /**
   * §13.1 十一货币的非 GNum 侧账本(钻石/金币/侠义/熔炼值/文采值/阅历/真元/修为/仙元力)。
   * 只走 currencyOf/addCurrency/spendCurrency,业务代码不直接改本对象。
   */
  const wallet = ref<Record<string, number>>({})

  const qiRatio = ref(0) // 由 player 每 tick 刷新:当前灵气/上限,面板与修行加成读它

  /**
   * 灵石入账唯一出口:成就「稍有积蓄」与结局「贾仙归墟」认这笔累计(含赏金/坊市转手/成就奖励)。
   *
   * 后台可调数值 `stoneRate` 的**唯一接入点** —— 全游戏所有灵石进项都从这里过，
   * 扣费走 spendStone，故一个倍率只压收益、不碰物价（那不是同一个旋钮）。
   */
  function addStone(g: GNum) {
    const rate = cfg('stoneRate')
    const gained = rate === 1 ? g : gnMulN(g, rate)
    spiritStone.value = gnAdd(spiritStone.value, gained)
    const v = Math.round(gnValue(gained))
    if (v > 0) useGame().track('stonesEarned', v)
  }
  /**
   * 扣费成功与否唯一出口:不够就一分不动(原作 breakthroughFlow 红线)。
   * 后台可调数值 `priceRate` 的**唯一接入点**（按倍率后的价判断「够不够」，不先扣再补）。
   */
  function spendStone(g: GNum): boolean {
    const rate = cfg('priceRate')
    const charge = rate === 1 ? g : gnMulN(g, rate)
    if (gnValue(charge) > gnValue(spiritStone.value)) return false
    spiritStone.value = gnSubClamp(spiritStone.value, charge)
    return true
  }

  /** 名声入账唯一出口(天机 / 世界 BOSS 产出) */
  function addFame(g: GNum) {
    fame.value = gnAdd(fame.value, g)
  }
  /**
   * 结算追缴(不算「消费」):走格撤退/深入失败时,把已经入袋的战利按比例收回。
   * 刻意绕开 spendStone 的 priceRate —— 那是物价旋钮,不是追缴倍率。
   */
  function deductStone(g: GNum) {
    const n = Math.min(gnValue(spiritStone.value), Math.max(0, gnValue(g)))
    if (n > 0) spiritStone.value = gnSubClamp(spiritStone.value, gn(n))
  }
  function deductHerb(n: number) {
    if (n > 0) herb.value = Math.max(0, herb.value - Math.floor(n))
  }
  function deductOre(n: number) {
    if (n > 0) ore.value = Math.max(0, ore.value - Math.floor(n))
  }
  /** 名声消耗:不足则一分不动(与 spendStone 同一条纪律) */
  function spendFame(g: GNum): boolean {
    if (gnValue(g) > gnValue(fame.value)) return false
    fame.value = gnSubClamp(fame.value, g)
    return true
  }

  // ---------- §13.1 十一货币统一出口 ----------

  /** 读某货币余额(未知 id 给 0;灵石/名声从 GNum 字段取,其余查 wallet) */
  function currencyOf(id: string): GNum {
    if (id === 'lingshi') return { ...spiritStone.value }
    if (id === 'mingsheng') return { ...fame.value }
    return gn(wallet.value[id] ?? 0)
  }

  /** 入账:灵石/名声走既有 addStone/addFame(成就账本一并认账),其余落 wallet */
  function addCurrency(id: string, amount: number | GNum) {
    if (!CURRENCY_IDS.has(id)) return
    if (GNUM_CURRENCIES.has(id)) {
      const g = typeof amount === 'number' ? gn(amount) : amount
      if (id === 'lingshi') addStone(g)
      else addFame(g)
      return
    }
    const n = typeof amount === 'number' ? amount : gnValue(amount)
    if (!Number.isFinite(n) || n === 0) return
    const cur = (wallet.value[id] ?? 0) + n
    wallet.value = { ...wallet.value, [id]: Math.max(0, cur) }
  }

  /** 扣费:不足则**一分不动**(与 spendStone 同一条纪律) */
  function spendCurrency(id: string, amount: number | GNum): boolean {
    if (!CURRENCY_IDS.has(id)) return false
    if (GNUM_CURRENCIES.has(id)) {
      const g = typeof amount === 'number' ? gn(amount) : amount
      return id === 'lingshi' ? spendStone(g) : spendFame(g)
    }
    const n = typeof amount === 'number' ? amount : gnValue(amount)
    if (!Number.isFinite(n) || n <= 0) return false
    const cur = wallet.value[id] ?? 0
    if (cur < n) return false
    wallet.value = { ...wallet.value, [id]: cur - n }
    return true
  }

  /** 坏档自愈:wallet 逐字段夹回非负有限数;未知货币 id 丢弃(零迁移) */
  function sanitize() {
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
    if (!wallet.value || typeof wallet.value !== 'object') wallet.value = {}
    const out: Record<string, number> = {}
    for (const [id, v] of Object.entries(wallet.value)) {
      if (CURRENCY_IDS.has(id) && !GNUM_CURRENCIES.has(id)) out[id] = num(v)
    }
    wallet.value = out
  }

  function setQi(n: number) { qi.value = Math.max(0, n) }
  function addQi(n: number) { qi.value += n }
  function spendQi(n: number): boolean {
    if (qi.value < n) return false
    qi.value -= n
    return true
  }

  function addHerb(n: number) { herb.value += n }
  function addOre(n: number) { ore.value += n }
  function addWudao(n: number) { wudao.value += n }
  function addDust(n: number) { dust.value += n }
  function spendHerb(n: number): boolean {
    if (herb.value < n) return false
    herb.value -= n
    return true
  }

  /** 残页:只认 1~3 阶;阶数越界按最近的合法阶收下,不吞玩家东西 */
  function addPage(rank: number, n = 1) {
    const r = Math.max(1, Math.min(3, Math.round(rank)))
    pages.value = { ...pages.value, [r]: (pages.value[r] ?? 0) + n }
  }

  function pageOf(rank: number): number {
    return pages.value[Math.max(1, Math.min(3, Math.round(rank)))] ?? 0
  }

  /** 花残页:不够则一分不动(与 spendStone 同一条纪律) */
  function spendPage(rank: number, n: number): boolean {
    const r = Math.max(1, Math.min(3, Math.round(rank)))
    if ((pages.value[r] ?? 0) < n) return false
    pages.value = { ...pages.value, [r]: (pages.value[r] ?? 0) - n }
    return true
  }

  function totalPages(): number {
    return (pages.value[1] ?? 0) + (pages.value[2] ?? 0) + (pages.value[3] ?? 0)
  }

  return { spiritStone, fame, qi, qiRatio, herb, ore, wudao, dust, pages, wallet,
    addStone, spendStone, addFame, spendFame, setQi, addQi, spendQi, addHerb, addOre, addWudao, addDust, spendHerb,
    deductStone, deductHerb, deductOre,
    currencyOf, addCurrency, spendCurrency,
    addPage, pageOf, spendPage, totalPages, sanitize }
}, {
  persist: {
    ...persistConfig('resources'),
    // 读档即洗:wallet 坏字段不炸面板(零迁移;灵石/名声是既有字段不动)
    afterHydrate: () => { useResources().sanitize() }
  }
})
