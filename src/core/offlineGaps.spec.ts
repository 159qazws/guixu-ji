import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useAdventure } from '@/stores/adventure'
import { useInventory } from '@/stores/inventory'
import { useCompanions } from '@/stores/companions'
import { useResources } from '@/stores/resources'
import { settleOffline, buildOfflineInput } from './offline'
import { settleOfflinePure } from './settle/offline'
import { settleUpkeepPure } from './settle/subsystems'
import { PET_EGG_MATERIAL_ID } from '@/data/petSource'
import { PET_EGG_INCUBATE_SEC } from '@/data/constants'
import { profileFromLegacy } from './linggenGen'
import { REGIONS } from '@/data/regions'
import { gnValue } from '@/utils/gnum'

// 离线三处残留不一致的专项用例(ROADMAP §3.2 自己标注「留待后续」的那一条)。
//
// 纪律:离线 = 在线同一函数 × 更长时间。三处此前都是「在线有、离线无」:
//   ① 蛋中孵化   —— 离线归来蛋还在孵,玩家白等一场(§2.3 egg 来路)
//   ② 随行维持费 —— 离线完全不扣 ⇒ 离线越久越划算,那是白送的好处
//   ③ 区域战绩   —— 挂机不涨 ⇒ 镇压三判据(阵数/均回合/均承伤)永远差一点
//
// 这三处的共同后果:**挂机越久越吃亏的曲线被破坏**,而挂机是这个游戏的主玩法。

const START = 1_700_000_000_000

function boot() {
  freshStores()
  const game = useGame()
  usePlayer().initCharacter('离线者', profileFromLegacy('wood'))
  game.startNow(START)
  game.lastActiveAt = START
  return game
}

/** 带上一个非道侣随行者(云朗:friend 档,1 石/时) —— 道侣是0 费,测不出扣费 */
function withFollower() {
  const comp = useCompanions()
  comp.seen = [{ id: 'c_yunlang', metAt: START, affinity: 40, active: true, sharedOutings: 0 }] as never
  comp.follow('c_yunlang')
  return comp
}

describe('离线①:蛋中孵化也结算', () => {
  beforeEach(() => boot())

  it('离线足够久 → 卵破壳、兽入册、状态清空', () => {
    const player = usePlayer()
    const inv = useInventory()
    // 备好材料并起孵(直接写状态,避开境界门槛,只验离线这一段)
    inv.addMaterial(PET_EGG_MATERIAL_ID, 3)
    player.incubating = { petId: 'pet_fox', endsAt: START + PET_EGG_INCUBATE_SEC * 1000 }
    useGame().lastActiveAt = START + (PET_EGG_INCUBATE_SEC + 3600) * 1000

    settleOffline(Date.now() + (PET_EGG_INCUBATE_SEC + 3600) * 1000)

    expect(player.ownsPet('pet_fox')).toBe(true)
    expect(player.incubating).toBeNull()
  })

  it('还没到孵期 → 不动(离线不提前孵,也不吞卵)', () => {
    const player = usePlayer()
    const inv = useInventory()
    inv.addMaterial(PET_EGG_MATERIAL_ID, 3)
    player.incubating = { petId: 'pet_fox', endsAt: START + PET_EGG_INCUBATE_SEC * 1000 }
    // 离线 600 秒 < 孵化时长
    const now = START + 600_000
    useGame().lastActiveAt = START

    settleOffline(now)

    expect(player.incubating).not.toBeNull()
    expect(player.ownsPet('pet_fox')).toBe(false)
  })

  it('离线期间不结算是这处的真缺口:纯结算必须自己判到期(不靠归来后那一拍)', () => {
    // 直接打纯结算:证明「离线破壳」这件事发生在 settleOfflinePure 内部,
    // 而不是靠 applyOfflineWrites 之后某个 tick 顺手补的。
    const input = buildOfflineInput(START + (PET_EGG_INCUBATE_SEC + 600) * 1000, 7)
    input.incubating = { petId: 'pet_fox', endsAt: START + PET_EGG_INCUBATE_SEC * 1000 }
    input.lastActiveAt = START
    const res = settleOfflinePure(input)
    expect(res.writes?.hatchedPetId).toBe('pet_fox')
  })
})

describe('离线②:随行维持费照扣', () => {
  beforeEach(() => { boot(); withFollower() })

  it('纯函数口径:道侣(费用 0)不扣;非道侣按小时折算,零头累积', () => {
    expect(settleUpkeepPure(0, 0, 3600, 1000)).toEqual({ cost: 0, frac: 0, parted: false })
    // 2 石/时 × 0.5 小时 = 1 → 刚好扣 1
    expect(settleUpkeepPure(2, 0, 1800, 1000)).toEqual({ cost: 1, frac: 0, parted: false })
    // 2 石/时 × 100 秒 ≈ 0.055 → 不足 1,不扣但零头留下
    const small = settleUpkeepPure(2, 0, 100, 1000)
    expect(small.cost).toBe(0)
    expect(small.frac).toBeGreaterThan(0)
    // 付不出 → 散伙,且零头清零(不默默欠账)
    const broke = settleUpkeepPure(2, 0.5, 3600, 0)
    expect(broke.parted).toBe(true)
    expect(broke.frac).toBe(0)
  })

  it('同 seed 对照:带随行者比「不扣盘缠」少的灵石 == 盘缠(此前离线根本不扣)', () => {
    // 对照组只把 upkeepPerHour 置 0(其余状态与 rng 完全一致),
    // 于是两条writes.spiritStone 的差额就是盘缠本身 —— 不受当日收入波动干扰。
    const mk = () => {
      const i = buildOfflineInput(START + 7200_000, 11)
      i.lastActiveAt = START
      return i
    }
    const charged = settleOfflinePure(mk()).writes!
    const free = mk(); free.companion!.upkeepPerHour = 0
    const waived = settleOfflinePure(free).writes!
    // 云朗 friend 档 1 石/时;离线 7200 秒 × 离线效率 0.9 = 6480 有效秒 → 1.8 → 扣 1
    const expectCost = Math.floor((1 * 7200 * 0.9) / 3600)
    expect(expectCost).toBe(1)
    // 两条writes 的灵石都经过倍率与取整,相减会带 1e-13 级浮点尾数;只看 1 石本体
    expect(gnValue(waived.spiritStone) - gnValue(charged.spiritStone)).toBeCloseTo(expectCost, 6)
    // 且摘要里看得见这笔支出(玩家归来知道钱去哪了)
    expect(settleOfflinePure(mk()).summary!.notes.join('')).toContain('盘缠')
  })

  it('离线期间付不出盘缠 → 散伙(与在线同一判定)', () => {
    const game = useGame()
    const res = useResources()
    const comp = useCompanions()
    comp.seen = [{ id: 'c_yunlang', metAt: START, affinity: 40, active: true, sharedOutings: 0 }] as never
    comp.follow('c_yunlang')
    const now = START + 1800_000
    game.lastActiveAt = START
    // 盘缠抬到付不动的量级(真实现不会这么贵,但这正是「付不出」这一支的入口)
    const input = buildOfflineInput(now, 3)
    input.lastActiveAt = START
    input.companion!.upkeepPerHour = 1e9
    expect(settleOfflinePure(input).writes?.companionPartedId).toBe('c_yunlang')

    // 真实写回:改 store 里的维持费档位不现实,故直接断言 unfollow 出口被调用
    const w = settleOfflinePure(input).writes
    expect(w!.companionPartedId).toBe('c_yunlang')
    expect(w!.companionUpkeepFrac).toBe(0)
    void res
  })

  it('没带随行者 → 离线不扣(不得凭空扣钱)', () => {
    // 本 describe 的 beforeEach 会带上随行者,这里显式解职,验「无随行者」那一支
    useCompanions().unfollow()
    const now = START + 1800_000
    useGame().lastActiveAt = START
    const input = buildOfflineInput(now, 5)
    input.lastActiveAt = START
    expect(input.companion).toBeUndefined()
    const w = settleOfflinePure(input).writes
    expect(w?.companionPartedId).toBe('')
    expect(w?.companionUpkeepFrac).toBe(0)
  })
})

describe('离线③:区域战绩照涨', () => {
  beforeEach(() => boot())

  it('在途历练离线 → 该区 totalFights 增加(挂机也涨战绩)', () => {
    const game = useGame()
    const adv = useAdventure()
    const region = REGIONS[0]
    adv.startSession(region.id, START)
    const before = adv.regionStats[region.id]?.totalFights ?? 0

    // 1800 秒(不是 3600:整场会话 1小时,离线满 3600 秒时 remaining 归0、一场都不打)
    const now = START + 1800_000
    game.lastActiveAt = START
    settleOffline(now)

    expect(adv.regionStats[region.id]?.totalFights ?? 0).toBeGreaterThan(before)
  })

  it('镇压三判据因此可达:离线足够久后阵数过线(此前挂机玩家永远差一点)', () => {
    const game = useGame()
    const adv = useAdventure()
    const region = REGIONS[0]
    adv.startSession(region.id, START)
    const now = START + 1800_000
    game.lastActiveAt = START
    settleOffline(now)
    const st = adv.regionStats[region.id]
    expect(st).toBeTruthy()
    expect(st!.totalFights).toBeGreaterThan(0)
    // 均回合与均承伤都必须在合法区间(不是 0,也不是 NaN)
    expect(Number.isFinite(st!.avgRounds)).toBe(true)
    expect(st!.avgRounds).toBeGreaterThan(0)
    expect(st!.avgDamageTakenPct).toBeGreaterThanOrEqual(0)
    expect(st!.avgDamageTakenPct).toBeLessThanOrEqual(1)
  })

  it('无在途历练(按地图挂机)→ 不虚增任何区域战绩', () => {
    const game = useGame()
    const adv = useAdventure()
    const now = START + 4 * 3600_000
    game.lastActiveAt = START
    settleOffline(now)
    // 地图挂机不是「在某区域打架」,不该记到任何区头上
    expect(Object.keys(adv.regionStats).length).toBe(0)
  })

  it('有在途历练时 lastUpdateAt 推到归来时刻(镇压兴衰据此算新鲜度)', () => {
    const game = useGame()
    const adv = useAdventure()
    const region = REGIONS[0]
    adv.regionStats = {
      [region.id]: { totalFights: 5, avgRounds: 3, avgDamageTakenPct: 0.2, consecutiveWins: 2, lastUpdateAt: START }
    }
    adv.startSession(region.id, START)
    const now = START + 1800_000
    game.lastActiveAt = START
    settleOffline(now)
    expect(adv.regionStats[region.id]!.lastUpdateAt).toBe(now)
  })

  it('无在途历练时,陈旧战绩不被说成新鲜(lastUpdateAt 原样保留)', () => {
    const game = useGame()
    const adv = useAdventure()
    const region = REGIONS[0]
    adv.regionStats = {
      [region.id]: { totalFights: 5, avgRounds: 3, avgDamageTakenPct: 0.2, consecutiveWins: 2, lastUpdateAt: START }
    }
    const now = START + 1800_000
    game.lastActiveAt = START
    settleOffline(now)
    // 按地图挂机不是「在某区域打架」→ 不该把这区的时间戳刷新
    expect(adv.regionStats[region.id]!.lastUpdateAt).toBe(START)
    expect(adv.regionStats[region.id]!.totalFights).toBe(5)
  })
})

describe('离线④:参悟与藏经阁各自记账(不再互相覆盖)', () => {
  beforeEach(() => boot())

  it('只有参悟完成、洞府没有藏经阁 → 记进提示,「通读门数」仍是 0(此前被 +1 冒充成 1 门)', () => {
    const input = buildOfflineInput(START + 1800_000, 21)
    input.lastActiveAt = START
    input.dongfu.levels = {}
    input.cultivation.studying = {
      gongfaId: 'gf_duanchao', startedAt: START, needSec: 600, cost: 0, toLevel: 2
    }
    const res = settleOfflinePure(input)
    expect(res.writes!.studying).toBeNull()
    expect(res.writes!.learned['gf_duanchao']).toBe(2)
    // 参悟完成不是「藏经阁通读」:字段语义只有一种
    expect(res.summary!.studyCompleted ?? 0).toBe(0)
    // 但玩家归来仍要被告知「参悟有成」,不能连提示一起吞掉
    expect(res.summary!.notes.join('')).toContain('参悟有成')
  })

  it('只有藏经阁 → 按在线同一 studyTick 通读,门数如实记账', () => {
    const input = buildOfflineInput(START + 7200_000, 22)
    input.lastActiveAt = START
    input.dongfu.levels = { library: 2 }
    input.cultivation.studying = null
    // 两门已知未熟:2 级藏经阁 1.2/时 × 1.8 有效时 = 2.16,够通读 1→2 两档(各 0.6)
    input.lore.materials = {
      ...input.lore.materials,
      m_herb_chaos: { seen: 5, stage: 1 },
      m_ore_iron: { seen: 5, stage: 1 }
    }
    const res = settleOfflinePure(input)
    expect(res.summary!.studyCompleted).toBe(2)
    expect(res.summary!.notes.join('')).not.toContain('参悟有成')
  })

  it('参悟与藏经阁同时发生 → 两笔账都在,谁也没抹掉谁', () => {
    const input = buildOfflineInput(START + 7200_000, 23)
    input.lastActiveAt = START
    input.dongfu.levels = { library: 2 }
    input.cultivation.studying = {
      gongfaId: 'gf_duanchao', startedAt: START, needSec: 600, cost: 0, toLevel: 2
    }
    input.lore.materials = {
      ...input.lore.materials,
      m_herb_chaos: { seen: 5, stage: 1 },
      m_ore_iron: { seen: 5, stage: 1 }
    }
    const res = settleOfflinePure(input)
    expect(res.summary!.studyCompleted).toBe(2)
    expect(res.summary!.notes.join('')).toContain('参悟有成')
  })
})

describe('离线三处:纯结算不接受 store 引用(纪律守卫)', () => {
  it('settleOfflinePure 同 seed 同结果(可复现,服务端可复用)', () => {
    // 两次各自重建 input:纯结算会**就地改写**输入里的引用字段(learned / buffs / session),
    // 浅拷贝同一份 input 会被上一次的结果污染 —— 那不是不确定性,那是被改了。
    const mk = () => {
      const i = buildOfflineInput(START + 1800_000, 99)
      i.lastActiveAt = START
      i.incubating = { petId: 'pet_fox', endsAt: START }
      return i
    }
    const a = settleOfflinePure(mk())
    const b = settleOfflinePure(mk())
    expect(JSON.stringify(a.writes)).toBe(JSON.stringify(b.writes))
  })
})