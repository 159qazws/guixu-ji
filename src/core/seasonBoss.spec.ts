import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { profileFromLegacy } from './linggenGen'
import { generateEquipment } from './equipGen'
import { applyFeatureFlags, clearFeatureFlags } from './featureFlags'
import { DAY_MS } from './daily'
import { SEASONS } from '@/data/season'
import { THEME_BOSS_DAILY, THEME_BOSSES, themeBossOfSeason, themeShopById } from '@/data/seasonBoss'
import {
  exchangeThemeBossItem, fightThemeBoss, readThemeBossView, seasonBossEnabled, themeBossGate,
} from './seasonBoss'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useSeason } from '@/stores/season'
import { useMail } from '@/stores/mail'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'

// 赛季主题讨伐 + 兑换铺的**行为**审计(数据审计在 data/seasonBoss.spec)。
//
// 这里守的是「真的能打、真的发得出、真的换得到」:
//   · 门禁拒绝时不许扣次数、不许产战报;
//   · 次数按北京日重置,耗尽即拒;
//   · 首通奖只发一次,战利品全部经邮件投递(与赛季领奖同一出口);
//   · 兑换先扣款后发货,限购与余额都要真的拦得住。

const S1 = SEASONS[0]
const IN_S1 = S1.startAt + DAY_MS
/** 第五季:主题 BOSS 门槛 8 境,用来验证境界门禁 */
const IN_S5 = SEASONS[SEASONS.length - 1].startAt + DAY_MS
/** 最后一季结束之后:非赛季时段 */
const OFF_SEASON = SEASONS[SEASONS.length - 1].endAt + 1

function char(major = 0) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试讨者', profileFromLegacy('fire'))
  p.major = major
  useGame().startNow(Date.now())
  return p
}

/** 神装满身:胜利路径需要一个打得动的玩家(装等按锚定阶给) */
function gearUp(tier = 1) {
  const inv = useInventory()
  for (let i = 0; i < 12; i++) {
    const it = generateEquipment(tier, createRandom(100 + i), 9)
    inv.acquire(it)
    inv.equip(it.uid)
  }
}

/** 解算是纯函数:同 seed 必复现,故可遍历 seed 找必胜局 */
function winSeed(major = 0): number {
  const tier = Math.max(1, Math.min(12, major + 1))
  for (let seed = 1; seed <= 200; seed++) {
    char(major)
    gearUp(tier)
    const r = fightThemeBoss(createRandom(seed), IN_S1)
    if (r.ok && r.feedback?.win) return seed
  }
  throw new Error('未能为赛季主题 BOSS 找到必胜 seed')
}

/** 裸装找必败局:验证战败也扣次数、且不发奖 */
function lossSeed(): number {
  for (let seed = 1; seed <= 400; seed++) {
    char(0)
    const r = fightThemeBoss(createRandom(seed), IN_S1)
    if (r.ok && r.feedback && !r.feedback.win) return seed
  }
  throw new Error('未能找到必败 seed')
}

describe('赛季主题讨伐 · 门禁', () => {
  beforeEach(() => { char() })
  afterEach(() => clearFeatureFlags())

  it('非赛季时段:门禁拒绝,开战不产战报', () => {
    expect(themeBossGate(OFF_SEASON).ok).toBe(false)
    expect(themeBossGate(OFF_SEASON).reason).toContain('非赛季')
    const r = fightThemeBoss(createRandom(1), OFF_SEASON)
    expect(r.ok).toBe(false)
    expect(r.feedback).toBeUndefined()
    expect(readThemeBossView(OFF_SEASON)).toBeNull()
  })

  it('境界不足:理由报出门槛,不扣次数', () => {
    const boss = themeBossOfSeason(SEASONS[SEASONS.length - 1].id)!
    const gate = themeBossGate(IN_S5)
    expect(gate.ok).toBe(false)
    expect(gate.reason).toContain(String(boss.minMajor))
    const r = fightThemeBoss(createRandom(1), IN_S5)
    expect(r.ok).toBe(false)
    expect(r.feedback).toBeUndefined()
    expect(useSeason().bossLeft, '门禁拒绝不该吃掉次数').toBe(0)
  })

  it('开关关闭:入口与视图一并消失', () => {
    applyFeatureFlags({ 'content.seasonBoss': false })
    expect(seasonBossEnabled()).toBe(false)
    expect(themeBossGate(IN_S1).ok).toBe(false)
    expect(readThemeBossView(IN_S1)).toBeNull()
    expect(fightThemeBoss(createRandom(1), IN_S1).ok).toBe(false)
  })
})

describe('赛季主题讨伐 · 次数账', () => {
  beforeEach(() => { char() })
  afterEach(() => clearFeatureFlags())

  it('打一场扣一次,耗尽后拒绝', () => {
    const s = useSeason()
    expect(s.ensureBoss(IN_S1)).toBe(THEME_BOSS_DAILY)
    expect(fightThemeBoss(createRandom(1), IN_S1).ok).toBe(true)
    expect(s.bossLeft).toBe(THEME_BOSS_DAILY - 1)
    expect(fightThemeBoss(createRandom(2), IN_S1).ok).toBe(true)
    expect(s.bossLeft).toBe(0)
    const r = fightThemeBoss(createRandom(3), IN_S1)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('次数已尽')
    expect(r.feedback).toBeUndefined()
  })

  it('跨北京日拨满', () => {
    const s = useSeason()
    fightThemeBoss(createRandom(1), IN_S1)
    fightThemeBoss(createRandom(2), IN_S1)
    expect(s.bossLeft).toBe(0)
    expect(s.ensureBoss(IN_S1 + DAY_MS)).toBe(THEME_BOSS_DAILY)
  })
})

describe('赛季主题讨伐 · 胜败结算', () => {
  beforeEach(() => { char() })
  afterEach(() => clearFeatureFlags())

  it('胜后记击杀、立首通,战利品经邮件投递', () => {
    const seed = winSeed()
    char(); gearUp()
    const r = fightThemeBoss(createRandom(seed), IN_S1)
    expect(r.feedback?.win).toBe(true)
    expect(r.feedback?.first).toBe(true)

    const s = useSeason()
    expect(s.bossWins).toBe(1)
    expect(s.bossFirstClear).toBe(true)

    const boss = themeBossOfSeason(S1.id)!
    const mail = useMail().localMails.find((m) => m.id === r.feedback!.mailId)
    expect(mail, '胜利必须投递一封战利品信').toBeTruthy()
    expect(mail!.attachments).toEqual([...boss.winReward, ...boss.firstReward])
  })

  it('连胜两场:首通奖只发一次', () => {
    const seed = winSeed()
    char(); gearUp()
    const first = fightThemeBoss(createRandom(seed), IN_S1)
    expect(first.feedback?.first).toBe(true)
    const second = fightThemeBoss(createRandom(seed), IN_S1)
    expect(second.feedback?.win).toBe(true)
    expect(second.feedback?.first, '第二场不该再算首通').toBe(false)

    const boss = themeBossOfSeason(S1.id)!
    expect(useSeason().bossWins).toBe(2)
    const mails = useMail().localMails
    expect(mails).toHaveLength(2)
    const secondMail = mails.find((m) => m.id === second.feedback!.mailId)!
    expect(secondMail.attachments, '常规胜奖照发,首通奖不再附').toEqual(boss.winReward)
  })

  it('败退也扣次数,且不发信', () => {
    const seed = lossSeed()
    char()
    const r = fightThemeBoss(createRandom(seed), IN_S1)
    expect(r.feedback?.win).toBe(false)
    expect(r.feedback?.first).toBe(false)
    expect(r.feedback?.mailId).toBeUndefined()
    expect(useSeason().bossWins).toBe(0)
    expect(useMail().localMails).toHaveLength(0)
    expect(useSeason().bossLeft).toBe(THEME_BOSS_DAILY - 1)
  })
})

describe('赛季兑换铺 · 打换闭环', () => {
  beforeEach(() => { char() })
  afterEach(() => clearFeatureFlags())

  it('余额不足:拒绝且一分不动', () => {
    const s = useSeason()
    const r = exchangeThemeBossItem('ts_s1_1', IN_S1)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('侠义不足')
    expect(s.shopBought['ts_s1_1']).toBeUndefined()
    expect(useMail().localMails).toHaveLength(0)
  })

  it('足额:先扣款、再投递、后记账', () => {
    const res = useResources()
    res.addCurrency('xiayi', 100)
    const r = exchangeThemeBossItem('ts_s1_1', IN_S1)
    expect(r.ok).toBe(true)
    expect(gnValue(res.currencyOf('xiayi'))).toBe(70)
    expect(useSeason().shopBought['ts_s1_1']).toBe(1)

    const item = themeShopById('ts_s1_1')!
    const mail = useMail().localMails.find((m) => m.id === 'theme_shop_ts_s1_1_1')!
    expect(mail.attachments).toEqual(item.grant)
  })

  it('限购兑尽后再买被拒,且不重复扣款', () => {
    const res = useResources()
    res.addCurrency('xiayi', 1000)
    expect(exchangeThemeBossItem('ts_s1_2', IN_S1).ok).toBe(true)
    const afterFirst = gnValue(res.currencyOf('xiayi'))
    const again = exchangeThemeBossItem('ts_s1_2', IN_S1)
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('兑换尽')
    expect(useSeason().shopBought['ts_s1_2']).toBe(1)
    expect(gnValue(res.currencyOf('xiayi'))).toBe(afterFirst)
    expect(useMail().localMails).toHaveLength(1)
  })

  it('不在本赛季的货不能换', () => {
    useResources().addCurrency('xiayi', 1000)
    const r = exchangeThemeBossItem('ts_s5_1', IN_S1)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不在本赛季')
    expect(useSeason().shopBought['ts_s5_1']).toBeUndefined()
  })

  it('视图把门禁 / 次数 / 战绩 / 货架一次拼好', () => {
    const v = readThemeBossView(IN_S1)!
    expect(v.season.id).toBe(S1.id)
    expect(v.boss.id).toBe(themeBossOfSeason(S1.id)!.id)
    expect(v.gate.ok).toBe(true)
    expect(v.left).toBe(THEME_BOSS_DAILY)
    expect(v.daily).toBe(THEME_BOSS_DAILY)
    expect(v.shop).toHaveLength(3)
    expect(v.shop[0].affordable).toBe(false)
    expect(v.purse).toBe(0)
  })
})

describe('赛季主题讨伐 · 存档自愈', () => {
  afterEach(() => clearFeatureFlags())

  it('坏值归一:次数夹回上限,表外货品丢弃,限购夹回表值', () => {
    char()
    const s = useSeason()
    s.align(IN_S1)
    s.bossLeft = 99
    s.bossWins = -3
    s.bossFirstClear = 'yes' as unknown as boolean
    s.shopBought = { ts_s1_1: 99, ts_s1_3: 1, no_such: 5 } as Record<string, number>
    s.sanitize()

    expect(s.bossLeft).toBe(THEME_BOSS_DAILY)
    expect(s.bossWins).toBe(0)
    expect(s.bossFirstClear).toBe(false)
    expect(s.shopBought).toEqual({ ts_s1_1: 5, ts_s1_3: 1 })
  })
})

describe('赛季主题讨伐 · 数据接入', () => {
  it('每尊主题 BOSS 都能在视图里被取到(没配等于没内容)', () => {
    for (const b of THEME_BOSSES) {
      expect(themeBossOfSeason(b.seasonId)?.id).toBe(b.id)
    }
  })
})
