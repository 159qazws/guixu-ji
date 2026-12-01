import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { createRandom, type RandomService } from '@/utils/random'
import { artifactDef } from '@/data/artifacts'
import { dayNumberOf } from '@/core/daily'
import {
  ESSENCE_CAP, canFreeDraw, canRedeemArtifact, divinePool, divinePrice,
  divineTierOf, drawArtifact, essenceCostOf, essenceForDuplicate
} from '@/core/divine'
import { usePlayer } from './player'
import { useResources } from './resources'
import { useEndgame } from './endgame'

// 八卦摊分片:只记两笔账 —— 上次免费卦的 UTC 日(lastFreeDay)与法宝精华(essences)。
// 法宝持有结构一个字段都不另建:抽到/兑到都走 endgame.addArtifact
// (首领掉落的同一个入口,自带去重),卦摊只是第二条**获取渠道**。
// 与 daily store 无关:日界共用 core/daily 的 UTC 口径,免费卦的账记在本分片。

export interface DivineOutcome {
  ok: boolean
  reason?: string
  /** 抽中的法宝 id(ok 时必有) */
  id?: string
  /** 是否重复件(重复不发第二件,转精华) */
  duplicate?: boolean
  /** 重复时化作的精华数 */
  essenceGained?: number
  /** 本卦是否用了每日免费 */
  free?: boolean
}

export const useDivine = defineStore('divine', () => {
  /** 上次用掉每日免费卦的 UTC 日编号;0 = 此生从未卜过(首日也算新一天) */
  const lastFreeDay = ref(0)
  /** 法宝精华:重复卦折成,可保底兑换池内已解锁法宝 */
  const essences = ref(0)

  /** 卦摊阶:与坊市同口径(major + 1,封顶 12) */
  const tier = computed(() => divineTierOf(usePlayer().major))
  /** 当前卦池:与首领掉落同源,随境界涨 */
  const pool = computed(() => divinePool(tier.value))
  /** 单卦价(随阶) */
  const price = computed(() => divinePrice(tier.value))
  /** 今日首卦是否还免费(UTC 日界) */
  const freeToday = computed(() => canFreeDraw(lastFreeDay.value, Date.now()))

  /**
   * 卜一卦。原子纪律:
   *   · 今日首卦免费,先落 lastFreeDay 再开卦 —— 免费资格的消费与出货同一只手;
   *   · 收费卦先 spendStone,不够一分不动、绝不出货(spendStone 既有的原子出口);
   *   · 抽中已拥有的法宝:不发第二件(addArtifact 自身也去重),当场折精;
   *   · 抽中新法宝:走 endgame.addArtifact —— 全游戏法宝获取的同一个入口。
   */
  function ask(now: number = Date.now(), rng: RandomService = createRandom()): DivineOutcome {
    const p = pool.value
    if (!p.length) return { ok: false, reason: '境界未到,摊中无宝可卜' }

    let free = false
    if (canFreeDraw(lastFreeDay.value, now)) {
      free = true
      lastFreeDay.value = dayNumberOf(now)
    } else {
      if (!useResources().spendStone(price.value)) return { ok: false, reason: '灵石不足' }
    }

    const def = drawArtifact(p, rng)
    if (!def) return { ok: false, reason: '卦象未成' } // 池非空时到不了,纯兜底

    const eg = useEndgame()
    if (eg.artifacts.includes(def.id)) {
      const gain = essenceForDuplicate(def.quality)
      essences.value = Math.min(ESSENCE_CAP, essences.value + gain)
      return { ok: true, id: def.id, duplicate: true, essenceGained: gain, free }
    }
    eg.addArtifact(def.id)
    return { ok: true, id: def.id, duplicate: false, free }
  }

  /**
   * 精华保底兑换:池内任意**已解锁 fromTier** 的法宝。
   * 三道闸(境界未到 / 已拥有 / 精华不足)任一不过都一分不动;
   * 过了就扣精华、走 endgame.addArtifact —— 与卜卦、首领掉落同一个获取入口。
   */
  function redeem(id: string): { ok: boolean; reason?: string } {
    const def = artifactDef(id)
    // 显式判空:canRedeemArtifact 内部的真值判断不会把 def 在这处收窄
    if (!def || !canRedeemArtifact(def, tier.value)) {
      return { ok: false, reason: !def ? '无此法宝' : '境界未到,此宝尚未入摊' }
    }
    const eg = useEndgame()
    if (eg.artifacts.includes(id)) return { ok: false, reason: '已拥有此宝' }
    const cost = essenceCostOf(def.quality)
    if (essences.value < cost) return { ok: false, reason: '法宝精华不足' }
    essences.value -= cost
    eg.addArtifact(id)
    return { ok: true }
  }

  /** 坏档自愈:日编号只留非负有限整数;精华只留 [0, 上限] 内的非负整数 */
  function sanitize() {
    if (!Number.isFinite(lastFreeDay.value)) lastFreeDay.value = 0
    lastFreeDay.value = Math.max(0, Math.floor(lastFreeDay.value))
    if (!Number.isFinite(essences.value) || essences.value < 0) essences.value = 0
    essences.value = Math.min(ESSENCE_CAP, Math.floor(essences.value))
  }

  return { lastFreeDay, essences, tier, pool, price, freeToday, ask, redeem, sanitize }
}, {
  persist: {
    ...persistConfig('divine'),
    // 读档即洗:精华/日编号被改坏不炸面板(与 daily/ui 分片同一挂钩点)
    afterHydrate: () => { useDivine().sanitize() }
  }
})
