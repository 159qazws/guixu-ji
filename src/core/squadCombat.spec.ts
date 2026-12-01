import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCompanions } from '@/stores/companions'
import { profileFromLegacy } from '@/core/linggenGen'
import { buildPlayerSnap } from '@/core/playerSnap'
import { resolveCombat, resolveGroupCombat } from './combat'
import { createRandom } from '@/utils/random'
import { gn, gnValue } from '@/utils/gnum'
import { PETS, petDef, petUnitRatio, petUnitStats } from '@/data/pets'
import { daoistDef, warriorUnitRatio, warriorUnitStats } from '@/data/companions'
import type { CombatantSnap } from '@/types'

// 我方编队:上阵的战神道侣 + 随行灵兽,各成一格独立单位。
//
// 这组用例钉住四件事:
//   ① 无编队时引擎**短路即等价** —— 不生 shp、结果无 squad 名册,既有战斗一字不改;
//   ② 有编队时:名册带出、每行带 shp(队友血条逐行推进的依据)、队友真会出手、敌人真会打到队友;
//   ③ 连战接力:队友血线走 squadStartHpPct / squadHpPct,与主角的 playerStartHpPct 同一路数;
//   ④ 快照侧:只有「上阵 ∩ 战神」与「已收服 ∩ 随行」进编队,强度按主角折算(8~10 成)。

function boot() {
  freshStores()
  usePlayer().initCharacter('试法者', profileFromLegacy('fire'))
}

function snap(over: Partial<CombatantSnap> = {}): CombatantSnap {
  return {
    name: '试法者', attack: gn(1000), defense: gn(0), maxHp: gn(10000),
    speed: 20, mods: {}, skills: [], ...over
  }
}

const hero = (over: Partial<CombatantSnap> = {}) => snap(over)
const mate = (name: string) => snap({ name, attack: gn(800), defense: gn(0), maxHp: gn(8000), speed: 20 })
const foe = (over: Partial<CombatantSnap> = {}) => snap({ name: '敌', attack: gn(900), defense: gn(0), maxHp: gn(20000), speed: 10, ...over })

describe('我方编队:引擎侧', () => {
  beforeEach(() => freshStores())

  it('无编队时短路即等价:不生 shp、结果无 squad 名册', () => {
    const r = resolveCombat(snap(), foe(), createRandom(5))
    expect(r.squad).toBeUndefined()
    expect(r.squadHpPct).toBeUndefined()
    expect(r.log.every((l) => l.shp === undefined)).toBe(true)
    // 显式传空编队应与不传逐字相同 —— 「短路」不是一条特殊分支,是同一件事
    const empty = resolveCombat(snap({ squad: [] }), foe(), createRandom(5))
    expect(JSON.stringify(empty)).toBe(JSON.stringify(r))
  })

  it('名册带出、每行带 shp(与 squad 同序),且队友真会出手', () => {
    const r = resolveCombat(hero({ squad: [mate('甲'), mate('乙')] }), foe(), createRandom(11))
    expect(r.squad?.map((u) => u.name)).toEqual(['甲', '乙'])
    expect(r.squadHpPct?.length).toBe(2)
    // 每一行都带 shp(界面据此把队友那一格推到当下)
    expect(r.log.every((l) => Array.isArray(l.shp) && l.shp!.length === 2)).toBe(true)
    // 队友各出一手 —— 战报里必有我方阵营、点名队友的出手行
    expect(r.log.some((l) => l.side === 'p' && l.t === 'atk' && l.text.includes('甲'))).toBe(true)
    expect(r.log.some((l) => l.side === 'p' && l.t === 'atk' && l.text.includes('乙'))).toBe(true)
  })

  it('敌人会打到队友身上(上阵就得替你分摊火力)', () => {
    // 目标是在我方活口里等概率抽的,单个 seed 未必抽到队友 —— 故跨若干 seed 断言
    // 「确实发生过」,而不是把某一次抽签结果钉死(那会变成一碰引擎就红的脆测)。
    const hit = [1, 2, 3, 4, 5, 6, 7, 8].some((seed) => {
      const r = resolveCombat(hero({ squad: [mate('甲'), mate('乙')] }), foe(), createRandom(seed))
      // 读 shp 而非战报文本:出手行的文案用的是**出手方**名字(敌方打队友时那行是「敌出手」),
      // 队友名根本不在行里。队友血线掉下去,才是「火力真分摊出去了」的铁证。
      return r.log.some((l) => (l.shp?.[0] ?? 1) < 1 || (l.shp?.[1] ?? 1) < 1)
    })
    expect(hit, '编队上阵了却没人挨打,火力没分摊出去').toBe(true)
  })

  it('倒下的队友不再出手,血线恒为 0(接力带进来的 0 不复活)', () => {
    const r = resolveCombat(
      hero({ squad: [mate('甲'), mate('乙')] }), foe(), createRandom(3),
      { squadStartHpPct: [0, 1] }
    )
    expect(r.log.every((l) => l.shp![0] === 0)).toBe(true)
    expect(r.log.some((l) => l.side === 'p' && l.t === 'atk' && l.text.includes('甲'))).toBe(false)
    // 另一员照常出战
    expect(r.log.some((l) => l.side === 'p' && l.t === 'atk' && l.text.includes('乙'))).toBe(true)
  })

  it('群战接力:队友血线走 squadStartHpPct,与主角同一路数', () => {
    const r = resolveGroupCombat(hero({ squad: [mate('甲')] }), [foe(), foe()], createRandom(11), {
      squadStartHpPct: [0.5]
    })
    expect(r.squad?.map((u) => u.name)).toEqual(['甲'])
    // 开局那一行就带伤入场(不是满载)
    expect(r.log[0].shp![0]).toBeCloseTo(0.5, 5)
    // 第二场开局的血线 = 第一场收尾的血线
    const endFirst = [...r.log].reverse().find((l) => l.foeIdx === 0)!
    const startSecond = r.log.find((l) => l.foeIdx === 1)!
    expect(startSecond.shp![0]).toBeCloseTo(endFirst.shp![0], 5)
  })

  it('同一 seed 下有编队也逐位可复现', () => {
    const run = () => resolveCombat(hero({ squad: [mate('甲'), mate('乙')] }), foe(), createRandom(21))
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()))
  })
})

describe('我方编队:快照侧', () => {
  beforeEach(() => freshStores())

  it('未收服的灵兽不进编队(守「灵兽要获取后才能随行」的闸)', () => {
    boot()
    const player = usePlayer()
    const pet = PETS[0]
    expect(player.setPet(pet.id), '未收服竟然能设为随行').toBe(false)
    expect(buildPlayerSnap().squad, '未随行的兽竟然出战了').toBeUndefined()
  })

  it('已收服并随行 → 进编队,且三维走 petUnitStats(以主角为尺)', () => {
    boot()
    const player = usePlayer()
    const pet = PETS[0]
    player.acquirePet(pet.id)
    player.setPet(pet.id)

    const s = buildPlayerSnap()
    expect(s.squad?.length).toBe(1)
    expect(s.squad![0].name).toBe(pet.name)
    const def = petDef(pet.id)!
    const unit = petUnitStats(def, {
      attack: s.attack, defense: s.defense, maxHp: s.maxHp, speed: s.speed
    })
    expect(gnValue(s.squad![0].attack)).toBeCloseTo(gnValue(unit.attack), 3)
    expect(gnValue(s.squad![0].maxHp)).toBeCloseTo(gnValue(unit.maxHp), 3)
    // 品阶折算落在「8 成」上,封顶不超过主角
    expect(petUnitRatio(def)).toBeGreaterThanOrEqual(0.8)
    expect(petUnitRatio(def)).toBeLessThanOrEqual(1)
  })

  it('道侣:上阵 ∩ 战神才进编队;女神形态 / 未上阵都不进', () => {
    boot()
    const comp = useCompanions()
    comp.addCards('极品', 120)
    comp.addSoul('d_xishi', 1)
    comp.activateDaoist('d_xishi')
    comp.setDaoistMode('d_xishi', 'warrior')
    useResources().addStone(gn(1e9))
    comp.levelUpDaoist('d_xishi', 18)

    // 未上阵:不出战
    expect(buildPlayerSnap().squad, '没上阵却出战了').toBeUndefined()

    comp.deployCompanion('d_xishi', true)
    const s = buildPlayerSnap()
    expect(s.squad?.map((u) => u.name)).toEqual(['西施'])
    const def = daoistDef('d_xishi')!
    const unit = warriorUnitStats(def, comp.daoistStateOf('d_xishi')!, {
      attack: s.attack, defense: s.defense, maxHp: s.maxHp, speed: s.speed
    })
    expect(gnValue(s.squad![0].attack)).toBeCloseTo(gnValue(unit.attack), 3)

    // 改回女神:不再出战(走面板借力),编队里那一格随之消失
    comp.setDaoistMode('d_xishi', 'goddess')
    expect(buildPlayerSnap().squad, '女神竟然出战了').toBeUndefined()
  })

  it('未激活的道侣上不了阵,自然不进编队', () => {
    boot()
    const comp = useCompanions()
    expect(comp.deployCompanion('d_xishi', true).ok, '未激活竟然能上阵').toBe(false)
    expect(buildPlayerSnap().squad).toBeUndefined()
  })

  it('编队上限:2 道侣 + 1 灵兽,共 3 位', () => {
    boot()
    const player = usePlayer()
    const comp = useCompanions()
    comp.addCards('极品', 240)
    comp.addSoul('d_xishi', 1)
    comp.addSoul('d_nuwa', 1)
    comp.activateDaoist('d_xishi')
    comp.activateDaoist('d_nuwa')
    comp.setDaoistMode('d_xishi', 'warrior')
    comp.setDaoistMode('d_nuwa', 'warrior')
    comp.deployCompanion('d_xishi', true)
    comp.deployCompanion('d_nuwa', true)
    // 第三位上不了阵 —— 编队的道侣位就是 2
    comp.addSoul('d_change', 1)
    comp.addCards('上品', 80)
    comp.activateDaoist('d_change')
    comp.setDaoistMode('d_change', 'warrior')
    expect(comp.deployCompanion('d_change', true).ok).toBe(false)

    const pet = PETS[0]
    player.acquirePet(pet.id)
    player.setPet(pet.id)

    const s = buildPlayerSnap()
    expect(s.squad?.length).toBe(3)
    // 道侣先排、灵兽殿后(界面按这一序铺我方阵位)
    expect(s.squad?.map((u) => u.name)).toEqual(['西施', '女娲', pet.name])
    expect(warriorUnitRatio(daoistDef('d_xishi')!, comp.daoistStateOf('d_xishi')!)).toBeLessThanOrEqual(1)
  })

  it('队友各成一格独立单位:三维为正且不超过主角(8~10 成)', () => {
    boot()
    const player = usePlayer()
    const comp = useCompanions()
    comp.addCards('极品', 120)
    comp.addSoul('d_nuwa', 1)
    comp.activateDaoist('d_nuwa')
    comp.setDaoistMode('d_nuwa', 'warrior')
    useResources().addStone(gn(1e9))
    comp.levelUpDaoist('d_nuwa', 18)
    comp.deployCompanion('d_nuwa', true)
    const pet = PETS[0]
    player.acquirePet(pet.id)
    player.setPet(pet.id)

    const s = buildPlayerSnap()
    for (const u of s.squad!) {
      expect(gnValue(u.attack)).toBeGreaterThan(0)
      expect(gnValue(u.maxHp)).toBeGreaterThan(0)
      expect(gnValue(u.maxHp)).toBeLessThanOrEqual(gnValue(s.maxHp))
      expect(u.skills.length, '队友不该带技能池(只出手,不放招)').toBe(0)
    }
  })
})
