import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useSect } from '@/stores/sect'
import { useCompanions } from '@/stores/companions'
import { profileFromLegacy } from '@/core/linggenGen'
import { gn } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import { SECT_FORBIDDEN_FOE, bossAnchorTier, bossFoeShape } from '@/data/bossFoes'
import { FORBIDDEN_DEPTH_GROWTH, forbiddenFloorEscalation } from '@/core/bossTypes'
import { celestialFoeCaliber, worldFoeSnap } from '@/core/gauntlet'
import { resolveCombat } from '@/core/combat'
import { buildPlayerSnap } from '@/core/playerSnap'
import { generateEquipment } from '@/core/equipGen'
import { useInventory } from '@/stores/inventory'
import {
  MECHANISM_SLOT_CAP, auditGateSects, matchesFameGate, triggeredSects, gateSectDef
} from '@/data/sects'
import {
  CARD_COST_BY_QUALITY, REFINE_ODDS, REFINE_STEP, auditDaoists, cardQualityForMajor, daoistDef,
  godSkillPctAt, refineRoll
} from '@/data/companions'
import {
  acceptSectTask, claimSectTask, clearForbiddenFloor, currentFame, enterForbiddenDungeon,
  forbiddenFloorPreview, resetForbiddenDungeon, leaveForbiddenDungeon,
  enterMechanismSect, joinFixedSect, leaveSect, refreshSectTasks, sectTaskProgress, washMechanismSlot
} from '@/core/sectService'

// M5:门派「名声双阈值」分支 + 道侣「女神/战神」二选一。
//
// 这组用例盯住规格书 §7/§8 的验收点:
//   ① 名声双阈值:同一数值切多条路线(≥1000 / <1000 / <10000 / >10000);
//   ② 机缘 8 槽上限与可洗;固定门派不占槽;
//   ③ 叛门威望清零 + 3 天禁地冷却;
//   ④ 女神不出战但加全属性 / 战神出战自身战力计入主体;
//   ⑤ 神通 18 阶上限;洗练明示概率;洗髓值归劫全额返还;接引前置(一转 16 阶);
//   ⑥ 新增字段的 sanitize 自愈。

function boot(major = 3) {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  player.major = major
  return player
}

/**
 * 冻结时钟(逐用例还原,不污染同文件其它用例)。
 *
 * 为什么必须冻:`acceptSectTask` 内部会自己调一次 `refreshSectTasks()`,取的是**真实**
 * `Date.now()`。于是用例里写死的日期就与「今天真实是星期几」悄悄挂钩了 ——
 * 2026-10-10 恰好是周六,真实期键与用例写死的周六撞进同一期,
 * `refreshSectTasks(sat)` 变成同期的空操作,`toBe(true)` 随即反转。
 * 冻住时钟后,这一连串期键只由用例自己决定,跟运行日期再无关系。
 */
let realNow: (() => number) | null = null
afterEach(() => { if (realNow) { Date.now = realNow; realNow = null } })
function freezeNow(t: number) { if (!realNow) realNow = Date.now; Date.now = () => t }

/** 神装满身:需要「打得动」的用例靠它(装备走正常 acquire/equip 通道,与实战同一条)。
 *  装等按禁地锚定阶给 —— 低阶装备对上高阶锚定,必输。 */
function gearUp(tier: number) {
  const inv = useInventory()
  for (let i = 0; i < 12; i++) {
    const it = generateEquipment(tier, createRandom(100 + i), 9)
    inv.acquire(it)
    inv.equip(it.uid)
  }
}

/**
 * 禁地守层者快照 —— 与 sectService.buildFloorFoe 同一条造敌出口
 * (celestialFoeCaliber → worldFoeSnap)。测试在此复刻一遍,只为「先找 seed 再真打」
 * 时能拿到与实战逐字相同的那个敌人。
 */
function forbiddenFoe(id: string, floorIdx: number) {
  const player = usePlayer()
  const def = gateSectDef(id)!
  const tier = bossAnchorTier(player.major)
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, tier)
  const escalation = forbiddenFloorEscalation(floorIdx, def.dungeon.maxFloor, def.tier)
  return worldFoeSnap(bossFoeShape(SECT_FORBIDDEN_FOE), ref, escalation, judgement)
}

/**
 * 找一个「必胜 / 必败」seed —— 解算是纯函数,同 seed 必复现
 * (同 tower.spec / bossBattle.spec 的先例)。禁地每层真打一场,
 * 想断言「胜则过层」就必须先钉死胜负,不能靠掷骰。
 */
function seedFor(id: string, floorIdx: number, want: boolean, maxSeed = 300): number {
  for (let seed = 1; seed <= maxSeed; seed++) {
    const r = resolveCombat(buildPlayerSnap(), forbiddenFoe(id, floorIdx), createRandom(seed))
    if (r.win === want) return seed
  }
  throw new Error(`未能为禁地 ${id} 第 ${floorIdx} 层找到 want=${want} 的 seed`)
}

describe('M5 门派:数据自洽与名声双阈值', () => {
  beforeEach(() => freshStores())

  it('门派/道侣两张表都自洽(审计无错)', () => {
    expect(auditGateSects()).toEqual([])
    expect(auditDaoists()).toEqual([])
  })

  it('名声门槛按单条件判定', () => {
    expect(matchesFameGate({ gte: 1000 }, 999)).toBe(false)
    expect(matchesFameGate({ gte: 1000 }, 1000)).toBe(true)
    expect(matchesFameGate({ lt: 1000 }, 999)).toBe(true)
    expect(matchesFameGate({ lt: 1000 }, 1000)).toBe(false)
    expect(matchesFameGate({ gt: 10000 }, 10001)).toBe(true)
    expect(matchesFameGate(null, 0)).toBe(true)
  })

  it('双阈值:同一名声切出不同路线(500 / 5000 / 20000 各命中正确的门派)', () => {
    const at500 = triggeredSects(500).map((s) => s.id)
    const at5000 = triggeredSects(5000).map((s) => s.id)
    const at20000 = triggeredSects(20000).map((s) => s.id)

    expect(at500).toContain('gumo')      // <1000
    expect(at500).toContain('eren')      // <10000
    expect(at500).not.toContain('piaomiao')
    expect(at500).not.toContain('jubao')

    expect(at5000).toContain('piaomiao') // ≥1000
    expect(at5000).toContain('eren')     // 仍 <10000
    expect(at5000).not.toContain('gumo')
    expect(at5000).not.toContain('jubao')

    expect(at20000).toContain('jubao')   // >10000
    expect(at20000).not.toContain('eren')
  })

  it('固定门派不占机缘位', () => {
    expect(gateSectDef('chunyang')!.slotType).toBe('固定')
    expect(triggeredSects(50000).some((s) => s.slotType === '固定')).toBe(false)
  })
})

describe('M5 门派:机缘 8 槽与禁地', () => {
  beforeEach(() => freshStores())

  it('机缘槽上限 8,满槽即进不去;可洗一个再进', () => {
    boot(8)
    useResources().fame = gn(5000)
    const sect = useSect()

    // 名声 5000 + 大境界 8 时可触发的机缘门派(9 个)
    const pool = ['piaomiao', 'liudao', 'eren', 'jiuku', 'dadao', 'honghuang', 'fahua', 'shushan', 'longgong']
    for (let i = 0; i < MECHANISM_SLOT_CAP; i++) {
      expect(enterMechanismSect(pool[i]).ok, `第 ${i + 1} 个机缘门派应能入主`).toBe(true)
    }
    expect(sect.mechanismCount).toBe(MECHANISM_SLOT_CAP)
    expect(sect.mechanismSlots.length).toBe(MECHANISM_SLOT_CAP)

    // 第 9 个:满槽失败
    const full = enterMechanismSect(pool[8])
    expect(full.ok).toBe(false)
    expect(full.reason).toContain('满')

    // 洗去一个槽 → 腾出 → 再入
    expect(washMechanismSlot(0).ok).toBe(true)
    expect(sect.mechanismCount).toBe(MECHANISM_SLOT_CAP - 1)
    expect(enterMechanismSect(pool[8]).ok).toBe(true)
    expect(sect.mechanismCount).toBe(MECHANISM_SLOT_CAP)
  })

  it('名声不够时入主机缘门派失敗,且说清差什么', () => {
    boot(8)
    useResources().fame = gn(200) // 飘渺阁需 ≥1000
    const r = enterMechanismSect('piaomiao')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('名声')
  })

  it('叛门:威望清零 + 3 天内不能打禁地 BOSS(时间戳口径)', () => {
    boot(3)
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    sect.addPrestige(200)
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    // 每层真打一场:钉死一个必胜 seed,才谈得上「胜则层数 +1」
    const cleared = clearForbiddenFloor('chunyang', createRandom(seedFor('chunyang', 0, true)))
    expect(cleared.ok).toBe(true)
    expect(cleared.prestige).toBeGreaterThan(0)
    expect(sect.prestige).toBeGreaterThan(200)
    const floorAfter = sect.forbiddenFloor

    const now = Date.now()
    expect(leaveSect().ok).toBe(true)
    expect(sect.prestige, '叛门没有清零威望').toBe(0)
    expect(sect.forbiddenFloor, '叛门应退出禁地').toBe(0)
    expect(sect.onDungeonCooldown(now)).toBe(true)
    expect(sect.onDungeonCooldown(now + 3 * 86400000 + 1)).toBe(false)
    expect(floorAfter).toBeGreaterThan(0)

    // 冷却期内即便重新入主也进不去
    expect(joinFixedSect('chunyang').ok).toBe(true)
    const blocked = enterForbiddenDungeon('chunyang')
    expect(blocked.ok).toBe(false)
    expect(blocked.reason).toContain('3 天')
  })

  it('禁地层数封顶:到顶即不能再进', () => {
    boot(3)
    const sect = useSect()
    joinFixedSect('chunyang')
    enterForbiddenDungeon('chunyang')
    sect.setForbiddenFloor(gateSectDef('chunyang')!.dungeon.maxFloor)
    const r = clearForbiddenFloor('chunyang')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('底层')
  })

  it('禁地可重置进度:重置退回第一层,续闯才接原层数', () => {
    boot(3)
    const sect = useSect()
    joinFixedSect('chunyang')
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    sect.setForbiddenFloor(30)
    enterForbiddenDungeon('chunyang') // 续闯:同门再进接着上次层数
    expect(sect.forbiddenFloor).toBe(30)

    expect(resetForbiddenDungeon('chunyang').ok).toBe(true)
    expect(sect.forbiddenFloor).toBe(0)
    expect(sect.forbiddenSectId).toBe('chunyang') // 重置是就地打回起点,不退出禁地

    // 不在该门 → 重置不了
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    expect(resetForbiddenDungeon('piaomiao').ok).toBe(false)
  })

  it('禁地重置:每个禁地各自每日一次(北京时间日界)', () => {
    boot(3)
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    sect.setForbiddenFloor(9)

    const day1 = new Date('2026-10-06T10:00:00').getTime()
    expect(resetForbiddenDungeon('chunyang', day1).ok).toBe(true)
    expect(sect.forbiddenFloor).toBe(0)

    sect.setForbiddenFloor(9)
    const again = resetForbiddenDungeon('chunyang', day1)
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('今日已重置')
    expect(sect.forbiddenFloor, '被拒的重置不该动层数').toBe(9)

    // 次日(北京日界已翻)可再重置
    const day2 = new Date('2026-10-07T10:00:00').getTime()
    expect(resetForbiddenDungeon('chunyang', day2).ok).toBe(true)
    expect(sect.forbiddenFloor).toBe(0)
  })

  it('禁地可换门:各门层数分别留着,换回来接着爬', () => {
    boot(8)
    useResources().fame = gn(5000)
    // 恶人谷(中级)首层对空身玩家是必败墙(战力比 0.888 < 均势点 0.98)——
    // 这里先满装,才谈得上「换门后能爬」
    gearUp(bossAnchorTier(8))
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(enterMechanismSect('eren').ok).toBe(true)

    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    sect.setForbiddenFloor(12)

    // 换到恶人谷:从它自己的起点开始,纯阳的 12 层不跟着走
    expect(enterForbiddenDungeon('eren').ok).toBe(true)
    expect(sect.forbiddenSectId).toBe('eren')
    expect(sect.forbiddenFloor).toBe(0)
    expect(clearForbiddenFloor('eren', createRandom(seedFor('eren', 0, true))).ok).toBe(true)

    // 换回纯阳:接着 12 层;恶人谷那 1 层也各自留着
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    expect(sect.forbiddenFloor).toBe(12)
    expect(sect.floorOf('eren')).toBe(1)
  })

  it('退出禁地不丢进度,也不消耗每日重置次数', () => {
    boot(3)
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    sect.setForbiddenFloor(7)

    expect(leaveForbiddenDungeon().ok).toBe(true)
    expect(sect.forbiddenSectId).toBe('')
    expect(sect.floorOf('chunyang')).toBe(7)
    expect(leaveForbiddenDungeon().ok, '本就不在禁地时退出应被拒').toBe(false)

    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    expect(sect.forbiddenFloor).toBe(7)
    expect(sect.canResetForbiddenToday('chunyang'), '退出不等于重置,今日仍可重置一次').toBe(true)
  })

  it('门派技能按累计威望解锁,且累计不消耗', () => {
    boot(3)
    const sect = useSect()
    sect.addPrestige(150)
    expect(sect.unlockedSkills.map((s) => s.id)).toContain('sk_ningqi')
    expect(sect.prestige, '威望是累计口径,不该被扣').toBe(150)
    expect(sect.nextSkill?.id).toBe('sk_taibai')
  })
})

describe('M5 门派:禁地守层者(战力门槛 + 每层真打)', () => {
  beforeEach(() => freshStores())

  it('难度曲线:同梯队由浅入深递增,末层=首层×(1+增幅),且按层深归一(与总层数无关)', () => {
    // 同梯队内单调递增
    expect(forbiddenFloorEscalation(0, 20, '初级')).toBeLessThan(forbiddenFloorEscalation(10, 20, '初级'))
    expect(forbiddenFloorEscalation(10, 20, '初级')).toBeLessThan(forbiddenFloorEscalation(19, 20, '初级'))

    // 末层 = 首层 ×(1 + 增幅):与总层数无关(按层深归一),20 层与 60 层的末层同理
    const first = forbiddenFloorEscalation(0, 20, '初级')
    const last = forbiddenFloorEscalation(19, 20, '初级')
    expect(last / first).toBeCloseTo(1 + FORBIDDEN_DEPTH_GROWTH)
    expect(forbiddenFloorEscalation(54, 55, '中级')).toBeCloseTo(forbiddenFloorEscalation(59, 60, '中级'))

    // 梯队越硬基准越高
    expect(forbiddenFloorEscalation(0, 20, '初级')).toBeLessThan(forbiddenFloorEscalation(0, 20, '中级'))
    expect(forbiddenFloorEscalation(0, 20, '中级')).toBeLessThan(forbiddenFloorEscalation(0, 20, '高级'))

    // 越界夹紧:负层按首层,超末层按末层
    expect(forbiddenFloorEscalation(-5, 20, '初级')).toBe(first)
    expect(forbiddenFloorEscalation(999, 20, '初级')).toBe(last)
  })

  it('门禁预览:未进禁地 → outside;进禁地首层战力够 → ready', () => {
    boot(3)
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(forbiddenFloorPreview('chunyang').state).toBe('outside')

    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    const p = forbiddenFloorPreview('chunyang')
    expect(p.state).toBe('ready')
    expect(p.ok).toBe(true)
    expect(p.foeName).toBe(SECT_FORBIDDEN_FOE.name)
    expect(p.foePower).toBeGreaterThan(0)
    expect(p.playerPower).toBeGreaterThan(0)
    expect(p.shortfall).toBe(0)
  })

  it('门禁预览:末层战力不抵均势点 → weak,并明说还差多少', () => {
    boot(3)
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    sect.setForbiddenFloor(gateSectDef('chunyang')!.dungeon.maxFloor - 1)

    const p = forbiddenFloorPreview('chunyang')
    expect(p.state).toBe('weak')
    expect(p.ok).toBe(false)
    expect(p.shortfall).toBeGreaterThan(0)
    expect(p.reason).toContain('还差')
  })

  it('门禁预览:已至底层 → bottom;坏档里冷却与在禁地并存 → closed(防御)', () => {
    boot(3)
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    sect.setForbiddenFloor(gateSectDef('chunyang')!.dungeon.maxFloor)
    expect(forbiddenFloorPreview('chunyang').state).toBe('bottom')

    // 正常流程里叛门会清掉 forbiddenSectId,故 closed 只在坏档(两者并存)时出现 —— 这里直接构造该边界
    const raw = sect as unknown as Record<string, unknown>
    raw.forbiddenSectId = 'chunyang'
    raw.leaveCooldownUntil = Date.now() + 86400000
    expect(forbiddenFloorPreview('chunyang').state).toBe('closed')
  })

  it('闯层:胜则层数 +1、威望入账,并点亮每日任务计数 sectForbiddenClears', () => {
    boot(3)
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)

    const before = sect.prestige
    const r = clearForbiddenFloor('chunyang', createRandom(seedFor('chunyang', 0, true)))
    expect(r.ok).toBe(true)
    expect(r.feedback?.win).toBe(true)
    expect(sect.forbiddenFloor).toBe(1)
    expect(sect.prestige).toBeGreaterThan(before)
    expect(useGame().counters.sectForbiddenClears ?? 0).toBe(1)
  })

  it('闯层:过门禁但打输时,层数原地不动、不给威望(不再是点一下加一层)', () => {
    boot(3)
    const sect = useSect()
    expect(joinFixedSect('chunyang').ok).toBe(true)
    expect(enterForbiddenDungeon('chunyang').ok).toBe(true)
    // 第 3 层:过得了门禁(战力比 1.002 ≥ 均势点 0.98),却非稳赢(实测约八成)——
    // 恰好用来钉死「败则原地」这一支
    sect.setForbiddenFloor(2)

    const before = sect.prestige
    const r = clearForbiddenFloor('chunyang', createRandom(seedFor('chunyang', 2, false)))
    expect(r.ok).toBe(true)
    expect(r.feedback?.win).toBe(false)
    expect(r.prestige).toBe(0)
    expect(sect.forbiddenFloor).toBe(2)
    expect(sect.prestige).toBe(before)
    expect(useGame().counters.sectForbiddenClears ?? 0).toBe(0)
  })
})

describe('M5 门派:门派任务(周二/周六刷新,接取制)', () => {
  beforeEach(() => freshStores())

  it('周期键落在周二/周六;接取→做行为→领奖', () => {
    const tue = new Date('2026-10-06T10:00:00').getTime() // 周二
    const sat = new Date('2026-10-10T10:00:00').getTime() // 周六
    // 冻在周二:acceptSectTask 内部的 refreshSectTasks() 才会落在「周二期」,
    // 末步 refreshSectTasks(sat) 才是真正的「入新一期」。详见 freezeNow 注释。
    freezeNow(tue)
    boot(3)
    const sect = useSect()
    const game = useGame()

    expect(refreshSectTasks(tue)).toBe(true)
    expect(refreshSectTasks(tue), '同一期内不该重复刷新').toBe(false)

    game.setCounter('battleWins', 0)
    expect(acceptSectTask('st_battle').ok).toBe(true)
    expect(sectTaskProgress('st_battle').done).toBe(false)
    game.track('battleWins', 10)
    expect(sectTaskProgress('st_battle')).toMatchObject({ done: true, cur: 10, need: 10 })

    const fameBefore = currentFame()
    expect(claimSectTask('st_battle').ok).toBe(true)
    expect(sect.prestige).toBe(30)
    expect(currentFame()).toBeGreaterThan(fameBefore)
    expect(claimSectTask('st_battle').ok, '同一任务不该能领两次').toBe(false)

    // 新一期:接取记录清空
    expect(acceptSectTask('st_explore').ok).toBe(true)
    expect(refreshSectTasks(sat)).toBe(true)
    expect(sect.isTaskAccepted('st_explore')).toBe(false)
  })

  it('行为必须发生在接取之后(基线口径)', () => {
    boot(3)
    const game = useGame()
    game.setCounter('explores', 99) // 接取前就已超额
    refreshSectTasks(new Date('2026-10-06T10:00:00').getTime())
    acceptSectTask('st_explore')
    expect(sectTaskProgress('st_explore').done, '接取前的历史行为不该算数').toBe(false)
    game.track('explores', 5)
    expect(sectTaskProgress('st_explore').done).toBe(true)
  })
})

describe('M5 门派:自愈', () => {
  beforeEach(() => freshStores())

  it('坏档:假威望/假槽位/假固定门派/假掉落/假任务都被清理', () => {
    const sect = useSect()
    const raw = sect as unknown as Record<string, unknown>
    raw.prestige = -50
    raw.fixedSectId = 'piaomiao' // 不是固定门派
    raw.mechanismSlots = ['piaomiao', 'piaomiao', 'nope', 42, 'longgong', null, null, null, 'extra']
    raw.dungeonLoot = { 太一石: -3, 法宝附件: 2.6, '': 5 }
    raw.acceptedTasks = ['st_battle', 'bogus', 7]
    sect.sanitize()

    expect(sect.prestige).toBe(0)
    expect(sect.fixedSectId).toBe('')
    expect(sect.mechanismSlots.length).toBe(MECHANISM_SLOT_CAP)
    expect(sect.mechanismSlots.filter(Boolean)).toEqual(['piaomiao', 'longgong'])
    expect(sect.dungeonLoot).toEqual({ 法宝附件: 2 })
    expect(sect.acceptedTasks).toEqual(['st_battle'])
  })

  it('坏档:分门禁地层数/重置日号被清理,旧档的单一层数补进分表', () => {
    const sect = useSect()
    const raw = sect as unknown as Record<string, unknown>
    // 旧档口径:只有当前这一门的一个 forbiddenFloor,没有分表 —— 由 sanitize 自愈补进
    raw.forbiddenSectId = 'chunyang'
    raw.forbiddenFloor = 15
    raw.forbiddenFloors = { nope: 3, eren: -2, piaomiao: 4.7 }
    raw.forbiddenResetDays = { chunyang: 12345, bogus: 7, eren: -1 }
    sect.sanitize()

    // 假门派/非正数被剔;小数取整;旧档那 15 层补进分表
    expect(sect.forbiddenFloors).toEqual({ piaomiao: 4, chunyang: 15 })
    expect(sect.forbiddenFloor).toBe(15)
    expect(sect.forbiddenResetDays).toEqual({ chunyang: 12345 })

    // 层数超过该门上限 → 封顶(纯阳 20 层)
    raw.forbiddenFloors = { chunyang: 999 }
    sect.sanitize()
    expect(sect.forbiddenFloors.chunyang).toBe(20)
    expect(sect.forbiddenFloor).toBe(20)
  })
})

describe('M5 道侣:激活与女神/战神', () => {
  beforeEach(() => freshStores())

  it('激活材料:本档人物卡 ×CARD_COST_BY_QUALITY + 灵魂 ×1,不足则一分不动', () => {
    const comp = useCompanions()
    const need = CARD_COST_BY_QUALITY.中品
    comp.addCards('中品', need - 1)
    comp.addSoul('d_daji', 1)
    expect(comp.activateDaoist('d_daji').ok).toBe(false)
    expect(comp.cardCountOf('中品'), '激活失败却扣了人物卡').toBe(need - 1)
    expect(comp.soulCountOf('d_daji')).toBe(1)

    comp.addCards('中品', 1)
    expect(comp.activateDaoist('d_daji').ok).toBe(true)
    expect(comp.cardCountOf('中品')).toBe(0)
    expect(comp.soulCountOf('d_daji')).toBe(0)
    expect(comp.daoistStateOf('d_daji')!.active).toBe(true)
  })

  it('档位不通用:低档卡堆再多也换不来高档道侣', () => {
    const comp = useCompanions()
    comp.addCards('中品', 9999)
    comp.addSoul('d_nuwa', 1)
    expect(comp.activateDaoist('d_nuwa').ok).toBe(false)
    expect(comp.cardCountOf('中品'), '失败的激活不该动别的档').toBe(9999)

    comp.addCards('极品', CARD_COST_BY_QUALITY.极品)
    expect(comp.activateDaoist('d_nuwa').ok).toBe(true)
    expect(comp.cardCountOf('极品')).toBe(0)
  })

  it('卡档随大境界:每三境抬一档,封顶极品', () => {
    expect(cardQualityForMajor(0)).toBe('下品')
    expect(cardQualityForMajor(2)).toBe('下品')
    expect(cardQualityForMajor(3)).toBe('中品')
    expect(cardQualityForMajor(5)).toBe('中品')
    expect(cardQualityForMajor(6)).toBe('上品')
    expect(cardQualityForMajor(8)).toBe('上品')
    expect(cardQualityForMajor(9)).toBe('极品')
    expect(cardQualityForMajor(99), '越界应按顶档夹取').toBe('极品')
  })

  it('女神:不出战(自身战力不计),但给主角加全基础属性', () => {
    boot()
    const comp = useCompanions()
    const player = usePlayer()
    comp.addCards('极品', 120)
    comp.addSoul('d_nuwa', 1)
    comp.activateDaoist('d_nuwa')
    comp.setDaoistMode('d_nuwa', 'goddess')
    useResources().addStone(gn(1e9))
    comp.levelUpDaoist('d_nuwa', 18)

    const mods = comp.daoistMods()
    expect(mods.attackPct).toBeGreaterThan(0)
    expect(mods.defensePct).toBeGreaterThan(0)
    expect(mods.hpPct).toBeGreaterThan(0)
    expect(comp.warriorPowerOf(), '女神不该出战').toBe(0)
    // 加成真的进面板
    expect(player.finalStats.mods.attackPct ?? 0).toBeGreaterThan(0)
  })

  it('战神:出战,自身战力计入主角主体', () => {
    boot()
    const comp = useCompanions()
    const player = usePlayer()
    const before = player.power

    comp.addCards('极品', 120)
    comp.addSoul('d_xishi', 1)
    comp.activateDaoist('d_xishi')
    comp.setDaoistMode('d_xishi', 'warrior')
    useResources().addStone(gn(1e9))
    comp.levelUpDaoist('d_xishi', 18)

    expect(comp.daoistMods(), '战神不该加主角面板').toEqual({})
    expect(comp.warriorPowerOf()).toBeGreaterThan(0)
    expect(player.power, '战神战力没有计入主体').toBeGreaterThan(before)
  })

  it('形态可切换:改回女神即不再计战力', () => {
    const comp = useCompanions()
    comp.addCards('上品', 80)
    comp.addSoul('d_change', 1)
    comp.activateDaoist('d_change')
    comp.setDaoistMode('d_change', 'warrior')
    expect(comp.warriorPowerOf()).toBeGreaterThan(0)
    comp.setDaoistMode('d_change', 'goddess')
    expect(comp.warriorPowerOf()).toBe(0)
    expect(comp.daoistMods().attackPct).toBeGreaterThan(0)
  })
})

describe('M5 道侣:神通上限 / 洗练 / 洗髓 / 接引', () => {
  beforeEach(() => freshStores())

  it('神通阶数上限 18:封顶即达 capPct(女娲 150% / 王昭君 80%)', () => {
    expect(godSkillPctAt(daoistDef('d_nuwa')!, 18)).toBeCloseTo(1.5)
    expect(godSkillPctAt(daoistDef('d_wangzhaojun')!, 18)).toBeCloseTo(0.8)
    expect(godSkillPctAt(daoistDef('d_nuwa')!, 99), '越界应按上限夹取').toBeCloseTo(1.5)

    const comp = useCompanions()
    comp.addCards('极品', 120)
    comp.addSoul('d_nuwa', 1)
    comp.activateDaoist('d_nuwa')
    useResources().addStone(gn(1e9))
    comp.levelUpDaoist('d_nuwa', 99)
    expect(comp.daoistStateOf('d_nuwa')!.level).toBe(18)
  })

  it('洗练:概率明示,提升/降低/双倍都真发生', () => {
    const odds = REFINE_ODDS
    expect(odds.double + odds.down + odds.up).toBeCloseTo(1)

    const up = refineRoll(0.2, () => 0.5)
    expect(up.improved).toBe(true)
    expect(up.odds.up).toBe(odds.up)

    const down = refineRoll(0.2, () => 0.07)
    expect(down.improved).toBe(false)
    expect(down.next).toBeLessThan(0.2)

    const dbl = refineRoll(0.2, () => 0.01)
    expect(dbl.delta).toBeCloseTo(REFINE_STEP * 2)

    expect(refineRoll(0.01, () => 0.07).next, '洗练到 0 不越界').toBe(0)
  })

  it('洗髓:累积洗髓值,归劫全额返还;转生也全额返还', () => {
    const comp = useCompanions()
    comp.addCards('中品', 50)
    comp.addSoul('d_jingwei', 1)
    comp.activateDaoist('d_jingwei')

    expect(comp.marrowDaoist('d_jingwei', 490)).toBe(490)
    expect(comp.returnMarrow('d_jingwei'), '归劫应全额返还').toBe(490)
    expect(comp.daoistStateOf('d_jingwei')!.marrow).toBe(0)

    comp.marrowDaoist('d_jingwei', 100)
    const r = comp.rebornDaoist('d_jingwei')
    expect(r.ok).toBe(true)
    expect(r.marrowReturned, '转生应全额返还洗髓值').toBe(100)
    expect(comp.daoistStateOf('d_jingwei')!.rebornCount).toBe(1)
  })

  it('接引仙界:须一转(转生过)+ 神通 16 阶', () => {
    const comp = useCompanions()
    comp.addCards('上品', 80)
    comp.addSoul('d_change', 1)
    comp.activateDaoist('d_change')

    useResources().addStone(gn(1e9))
    comp.levelUpDaoist('d_change', 16)
    expect(comp.ascendDaoist('d_change').ok, '未转生不该能接引').toBe(false)

    comp.rebornDaoist('d_change')
    expect(comp.ascendDaoist('d_change').ok).toBe(true)
    expect(comp.daoistStateOf('d_change')!.ascended).toBe(true)

    // 一转但阶数不足 16
    comp.addCards('上品', 80)
    comp.addSoul('d_diaochan', 1)
    comp.activateDaoist('d_diaochan')
    comp.rebornDaoist('d_diaochan')
    // 激活即 1 阶,故只升 14 次 = 15 阶,差一阶到 16
    comp.levelUpDaoist('d_diaochan', 14)
    const low = comp.ascendDaoist('d_diaochan')
    expect(low.ok).toBe(false)
    expect(low.reason).toContain('16 阶')
  })

  it('坏档自愈:道侣名册/人物卡/灵魂被清理', () => {
    const comp = useCompanions()
    const raw = comp as unknown as Record<string, unknown>
    raw.daoists = [
      { id: 'd_nuwa', active: true, mode: 'x', level: 999, refine: -5, marrow: -3, rebornCount: -1, ascended: false },
      { id: 'bogus', active: true, mode: 'goddess', level: 1, refine: 0, marrow: 0, rebornCount: 0, ascended: false },
      { id: 'd_nuwa', active: false, mode: 'goddess', level: 1, refine: 0, marrow: 0, rebornCount: 0, ascended: false }
    ]
    raw.cards = -10
    raw.souls = { d_nuwa: 5, bogus: 3, d_daji: -1 }
    comp.sanitize()

    expect(comp.daoists.length, '非法/未激活的都应清掉').toBe(1)
    expect(comp.daoists[0].id).toBe('d_nuwa')
    expect(comp.daoists[0].mode).toBe('goddess')
    expect(comp.daoists[0].level).toBe(18)
    expect(comp.cardCountOf('中品')).toBe(0)
    expect(comp.souls).toEqual({ d_nuwa: 5 })
  })

  it('旧档迁移:单一「中品好人卡」的数量等值转入「中品人物卡」', () => {
    const comp = useCompanions()
    const raw = comp as unknown as Record<string, unknown>
    raw.cards = 37
    comp.sanitize()
    expect(comp.cardCountOf('中品'), '旧档存量不该丢').toBe(37)
    expect(comp.cardCountOf('下品')).toBe(0)
    expect(comp.cardCountOf('上品')).toBe(0)
    expect(comp.cardCountOf('极品')).toBe(0)

    // 已经是四档账本时,逐档夹取为非负整数
    raw.cards = { 下品: 3.9, 中品: -2, 上品: 'x', 极品: 8 }
    comp.sanitize()
    expect(comp.cards).toEqual({ 下品: 3, 中品: 0, 上品: 0, 极品: 8 })
  })
})
