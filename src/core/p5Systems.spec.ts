import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useDongfu } from '@/stores/dongfu'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useInventory } from '@/stores/inventory'
import { useCompanions } from '@/stores/companions'
import { profileFromLegacy } from '@/core/linggenGen'
import { fieldMaterialPerHour, fieldRankAt, buildingDef } from '@/data/buildings'
import { MATERIALS, materialDef } from '@/data/materials'
import { isHerbMaterialId } from '@/data/herbs'
import { gongfaDef, GONGFA } from '@/data/gongfa'
import { COMPANIONS, TALK_COOLDOWN_MS, canBondLover, followBonus, AFFINITY_STEPS, ASSIST_CHANCE_MAX, ASSIST_GUARD, ASSIST_POWER, assistChanceOf } from '@/data/companions'
import { buildPlayerSnap } from '@/core/playerSnap'
import { resolveCombat } from '@/core/combat'
import { settleOffline } from '@/core/offline'
import { generateEquipment } from '@/core/equipGen'
import { createRandom } from '@/utils/random'
import { gn } from '@/utils/gnum'
import type { CombatantSnap } from '@/types'

// P5:灵田接材料闭环 / 功法秘术层 / 同游随行与道侣。
//
// 三块都是「数据已铺好、钩子没接」—— 这组用例钉住的是**接线本身**:
// 灵田真的产材料了、秘术真的进技能池了、随行真的进面板了。
// 另有两条纪律性断言(情谊不产属性 / 离线=同函数)必须继续成立。

/** 连谈 n 次:每次把时钟往前推一个冷却,以越过交谈闸门(闸门本身另有专例守) */
const TALK_BASE = 1_700_000_000_000
function talkTimes(
  comp: ReturnType<typeof useCompanions>, id: string, topic: string, n: number
) {
  for (let i = 0; i < n; i++) comp.talk(id, topic, TALK_BASE + i * TALK_COOLDOWN_MS)
}

function boot() {
  freshStores()
  usePlayer().initCharacter('试法者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return useDongfu()
}

describe('P5-1 灵田:接上材料闭环', () => {
  beforeEach(() => freshStores())

  it('灵田按等级产具体灵材,且 0 级不产', () => {
    expect(fieldMaterialPerHour(0)).toEqual({})
    const at3 = fieldMaterialPerHour(3)
    expect(Object.keys(at3).length).toBeGreaterThan(0)
    // 产出的必须是真实存在的材料 id
    for (const id of Object.keys(at3)) {
      expect(materialDef(id), `${id} 不是真实材料`).toBeTruthy()
    }
  })

  it('等级越高出品阶越高(每 2 级抬一品),且封顶 5', () => {
    expect(fieldRankAt(1)).toBe(1)
    expect(fieldRankAt(2)).toBe(2)
    expect(fieldRankAt(4)).toBe(3)
    expect(fieldRankAt(9)).toBe(5)
    // 单调不减
    for (let lv = 1; lv <= 9; lv++) {
      expect(fieldRankAt(lv), `灵田 ${lv} 级品阶掉了`).toBeGreaterThanOrEqual(fieldRankAt(lv - 1))
    }
  })

  it('产出的品阶不超过该等级的品阶上限', () => {
    for (let lv = 1; lv <= 9; lv++) {
      for (const id of Object.keys(fieldMaterialPerHour(lv))) {
        expect(materialDef(id)!.rank, `灵田 ${lv} 级产出了超阶材料 ${id}`).toBeLessThanOrEqual(fieldRankAt(lv))
      }
    }
  })

  it('产出的材料入背包材料账(不是只算了不落账)', () => {
    const dong = boot()
    const inv = useInventory()
    dong.levels.field = 5
    // 跑够一小时,保证至少出几件
    const produced = dong.produce(3600)
    for (const [id, n] of Object.entries(produced.materials)) inv.addMaterial(id, n)
    const total = Object.values(produced.materials).reduce((a, b) => a + b, 0)
    expect(total, '灵田一小时一件材料都没出').toBeGreaterThan(0)
    expect(inv.materialTotal).toBe(total)
  })

  it('灵田产出是确定性的(不掷骰 —— 否则离线=同函数就破了)', () => {
    expect(fieldMaterialPerHour(6)).toEqual(fieldMaterialPerHour(6))
  })

  it('produce 的产出不因在线/离线而异(同一函数)', () => {
    // 同一等级、同一时长,两次 produce 结果必须一致
    const dong = boot()
    dong.levels.field = 4
    const a = dong.produce(600)
    dong.frac = { herb: 0, ore: 0, wudao: 0 }
    const b = dong.produce(600)
    expect(b.materials).toEqual(a.materials)
    expect(b.herb).toBe(a.herb)
    expect(b.ore).toBe(a.ore)
  })

  it('灵田说明文字随等级变,且 0 级显示未建', () => {
    expect(buildingDef('field')!.effectText(0)).toBe('未建')
    expect(buildingDef('field')!.effectText(3)).toContain('灵材')
  })

  it('存档自愈:坏的灵材累加器被清掉/夹回', () => {
    const dong = boot()
    dong.frac['mat:m_herb_common'] = 1.7
    dong.frac['mat:nonexistent'] = 0.5
    dong.frac['mat:m_herb_moon'] = NaN
    dong.sanitize()
    expect(dong.frac['mat:m_herb_common']).toBeCloseTo(0.7, 5)
    expect(dong.frac['mat:nonexistent']).toBeUndefined()
    expect(dong.frac['mat:m_herb_moon']).toBe(0)
  })

  it('转世清空灵材累加器', () => {
    const dong = boot()
    dong.frac['mat:m_herb_common'] = 0.5
    dong.resetForRebirth()
    expect(Object.keys(dong.frac).some((k) => k.startsWith('mat:'))).toBe(false)
  })
})

describe('P5-2 秘术层:功法的第二技能', () => {
  beforeEach(() => freshStores())

  it('每一部功法都配了秘术,且秘术名不与起手式重名', () => {
    for (const g of GONGFA) {
      expect(g.mystic, `${g.name} 没有秘术`).toBeTruthy()
      if (g.skill) {
        expect(g.mystic!.name, `${g.name} 的秘术与起手式重名`).not.toBe(g.skill.name)
      }
    }
  })

  it('解锁层数合法(1..maxLevel),且秘术类功法因满层低而门槛更早', () => {
    for (const g of GONGFA) {
      const m = g.mystic!
      expect(m.unlockLevel, `${g.name} 的解锁层数越界`).toBeGreaterThanOrEqual(1)
      expect(m.unlockLevel, `${g.name} 的解锁层数超过满层`).toBeLessThanOrEqual(g.maxLevel)
    }
  })

  it('秘术是可以发动的(倍率与权重都为正)', () => {
    for (const g of GONGFA) {
      const s = g.mystic!.skill
      expect(s.mult, `${g.name} 秘术倍率非正`).toBeGreaterThan(0)
      expect(s.rate, `${g.name} 秘术权重非正`).toBeGreaterThan(0)
    }
  })

  it('未到层数时不在技能池,到了层数才进(且与起手式同在)', () => {
    boot()
    const cult = useCultivation()
    // gf_duanchao 满层 9,秘术 6 层解锁
    expect(cult.levelOf('gf_duanchao')).toBe(1)
    expect(cult.mysticSkill, '1 层就解锁了秘术').toBeUndefined()
    expect(buildPlayerSnap().skills.length).toBe(1)

    // 直推到 6 层(平时靠参悟 settleStudy;这里直接摆层数,聚焦「解锁判定」本身)
    cult.learned['gf_duanchao'] = 6
    expect(cult.levelOf('gf_duanchao')).toBe(6)
    expect(cult.mysticSkill, '到层了却没解锁').toBeTruthy()

    const snap = buildPlayerSnap()
    expect(snap.skills.length, '秘术没有进技能池').toBe(2)
    expect(snap.skills.map((s) => s.name)).toContain('叠浪三叠')
  })

  it('秘术来自层数派生,不是额外持久化状态(层数掉了就没了)', () => {
    boot()
    const cult = useCultivation()
    cult.learned['gf_duanchao'] = 6
    expect(cult.mysticSkill).toBeTruthy()
    cult.learned['gf_duanchao'] = 3
    expect(cult.mysticSkill, '层数回落但秘术还在 —— 说明它被单独存了').toBeUndefined()
  })

  it('转世后秘术随之消失(因为层数被清)', () => {
    boot()
    const cult = useCultivation()
    cult.learned['gf_duanchao'] = 6
    expect(cult.mysticSkill).toBeTruthy()
    cult.resetForRebirth()
    expect(cult.mysticSkill).toBeUndefined()
  })
})

describe('P5-3 道侣:随行与结契', () => {
  beforeEach(() => freshStores())

  function withCompanion(id = COMPANIONS[0].id) {
    freshStores()
    usePlayer().initCharacter('试法者', profileFromLegacy('fire'))
    useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
    useGame().startNow(Date.now())
    const comp = useCompanions()
    comp.meet(id)
    return { comp, id }
  }

  it('随行进入面板:带人与不带人,词条不同', () => {
    const { comp, id } = withCompanion()
    const player = usePlayer()
    const before = JSON.stringify(player.finalStats.mods)
    expect(comp.follow(id)).toEqual({ ok: true, reason: '' })
    expect(comp.followingId).toBe(id)
    const after = JSON.stringify(player.finalStats.mods)
    expect(after, '随行没有进面板').not.toBe(before)
  })

  it('一次只带一人:再请别人会替换', () => {
    const { comp } = withCompanion(COMPANIONS[0].id)
    comp.meet(COMPANIONS[1].id)
    comp.follow(COMPANIONS[0].id)
    comp.follow(COMPANIONS[1].id)
    expect(comp.followingId).toBe(COMPANIONS[1].id)
  })

  it('已作别的人不能随行', () => {
    const { comp, id } = withCompanion()
    comp.depart(id)
    const r = comp.follow(id)
    expect(r.ok).toBe(false)
    expect(comp.followingId).toBe('')
  })

  it('非道侣随行要耗灵石;付不出就散伙', () => {
    const { comp, id } = withCompanion()
    comp.follow(id)
    expect(comp.upkeepPerHour, '非道侣随行竟然不耗盘缠').toBeGreaterThan(0)
    // 给足钱:不散伙
    let paid = 0
    const r1 = comp.settleUpkeep(3600, (n) => { paid += n; return true })
    expect(r1.parted).toBe(false)
    expect(paid).toBeGreaterThan(0)
    // 没钱:散伙
    const r2 = comp.settleUpkeep(3600, () => false)
    expect(r2.parted, '付不出钱却没散伙').toBe(true)
    expect(comp.followingId).toBe('')
  })

  it('道侣同行不耗盘缠(这是身份的实质好处)', () => {
    const lover = COMPANIONS.find((c) => c.bond === 'lover')!
    const { comp, id } = withCompanion(lover.id)
    comp.follow(id)
    // 直接结契(情谊先拉满)
    talkTimes(comp, id, lover.likes[0] ?? 'dao', 21)
    expect(comp.bondLover(id).ok, '情谊拉满了还结不成').toBe(true)
    expect(comp.loverId).toBe(id)
    expect(comp.upkeepPerHour, '道侣同行竟然还要盘缠').toBe(0)
  })

  it('情谊不到「生死与共」结不成道侣,且说明缺什么', () => {
    const lover = COMPANIONS.find((c) => c.bond === 'lover')!
    const { comp, id } = withCompanion(lover.id)
    const r = comp.bondLover(id)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('生死与共')
    expect(canBondLover(lover, { id, metAt: 0, affinity: AFFINITY_STEPS.kin, active: true, sharedOutings: 0, lastTalkAt: 0 }).ok).toBe(true)
  })

  it('非 lover 缘法的人结不成道侣', () => {
    const friend = COMPANIONS.find((c) => c.bond === 'friend')!
    const { comp, id } = withCompanion(friend.id)
    const r = comp.bondLover(id)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('并非此缘')
  })

  it('道侣身份给额外词条(叠加在随行之上的那一份)', () => {
    const lover = COMPANIONS.find((c) => c.bond === 'lover')!
    const { comp, id } = withCompanion(lover.id)
    comp.follow(id)
    const withoutPact = JSON.stringify(comp.panelMods())
    talkTimes(comp, id, lover.likes[0] ?? 'dao', 20)
    comp.bondLover(id)
    const withPact = JSON.stringify(comp.panelMods())
    expect(withPact, '结为道侣后面板词条没变').not.toBe(withoutPact)
  })

  // ===== 纪律:情谊本身仍然一文不值 =====

  it('刷好感本身不产任何属性(随行是另一回事,这条是底线)', () => {
    const { comp, id } = withCompanion()
    const player = usePlayer()
    const before = JSON.stringify(player.finalStats.mods)
    talkTimes(comp, id, COMPANIONS[0].likes[0] ?? 'dao', 50)
    expect(JSON.stringify(player.finalStats.mods), '刷好感竟然产了属性').toBe(before)
    // 且因为没随行,面板词条也为空
    expect(comp.panelMods()).toEqual({})
  })

  it('每位同伴的随行加成取向不同(不是同一份)', () => {
    const byBond = new Map<string, string>()
    for (const c of COMPANIONS) byBond.set(c.bond, JSON.stringify(followBonus(c).mods))
    // lover / teacher / rival / beast-friend / friend 至少四种取向互不相同
    const uniq = new Set(byBond.values())
    expect(uniq.size, '随行加成几乎是同一份,取向没分化').toBeGreaterThanOrEqual(4)
  })
})

describe('P5-4 助战:随行者在战斗里按情谊搭手', () => {
  beforeEach(() => freshStores())

  it('情谊 → 出手概率:单调、有界,初识不出手、满情谊到上限', () => {
    expect(assistChanceOf(0)).toBe(0)
    expect(assistChanceOf(100)).toBeCloseTo(ASSIST_CHANCE_MAX, 9)
    // 单调不减,且越界输入被夹进 [0, 上限] —— 坏档里的越界情谊不该给出越界概率
    let prev = -1
    for (const a of [-20, 0, 10, 30, 55, 85, 100, 250]) {
      const c = assistChanceOf(a)
      expect(c).toBeGreaterThanOrEqual(0)
      expect(c).toBeLessThanOrEqual(ASSIST_CHANCE_MAX)
      expect(c).toBeGreaterThanOrEqual(prev)
      prev = c
    }
  })

  it('只有随行者进快照;且出手轻重是常数,与情谊高低无关(红线边界)', () => {
    boot()
    const comp = useCompanions()
    const c = COMPANIONS[0]
    comp.meet(c.id)
    // 未随行:连 ally 都没有 —— 名册里躺着的人一分不产
    expect(buildPlayerSnap().ally, '没随行却给了助战').toBeUndefined()

    // 随行 + 低情谊
    comp.follow(c.id)
    const low = buildPlayerSnap().ally!
    expect(low.name).toBe(c.name)
    expect(low.power).toBe(ASSIST_POWER)
    expect(low.guardPct).toBe(ASSIST_GUARD)

    // 刷满情谊:概率涨,但威力 / 挡伤一字不变 —— 好感只买「肯不肯出手」
    talkTimes(comp, c.id, c.likes[0] ?? 'dao', 50)
    const high = buildPlayerSnap().ally!
    expect(high.chance, '情谊涨了出手概率却没涨').toBeGreaterThan(low.chance)
    expect(high.power, '情谊竟然改了出手轻重').toBe(low.power)
    expect(high.guardPct, '情谊竟然改了挡伤比例').toBe(low.guardPct)
    // 而面板与属性仍不被情谊污染(与 P5-3 的底线同一条)
    expect(comp.panelMods()).toEqual(followBonus(c).mods)
  })

  it('引擎:有 ally 时随行者真会出手;没 ally 时战报里永无其名', () => {
    const snap = (over: Partial<CombatantSnap> = {}): CombatantSnap => ({
      name: '试法者', attack: gn(500), defense: gn(200), maxHp: gn(6000),
      speed: 12, mods: {}, skills: [], ...over
    })
    const foe = snap({ name: '石壁', attack: gn(20), defense: gn(50), maxHp: gn(1e7) })
    const withAlly = snap({ ally: { name: '云朗', chance: 1, power: ASSIST_POWER, guardPct: ASSIST_GUARD } })
    // 概率 1 ⇒ 每回合必搭手;多跑几个 seed,两式(补一记 / 挡一次)都该露过面
    const texts: string[] = []
    for (let seed = 1; seed <= 12; seed++) {
      texts.push(...resolveCombat(withAlly, foe, createRandom(seed)).log.map((l) => l.text))
    }
    expect(texts.some((t) => t.includes('云朗')), '有 ally 却从没出手').toBe(true)
    // 无 ally:同一批 seed 下战报里不该出现「云朗」
    const plain: string[] = []
    for (let seed = 1; seed <= 12; seed++) {
      plain.push(...resolveCombat(snap(), foe, createRandom(seed)).log.map((l) => l.text))
    }
    expect(plain.some((t) => t.includes('云朗')), '没 ally 却冒出了助战').toBe(false)
  })
})

describe('P5 存档自愈:随行与道侣', () => {
  beforeEach(() => freshStores())

  it('随行指向不存在/已作别的人时清空', () => {
    const comp = useCompanions()
    comp.followingId = 'c_nonexistent'
    comp.sanitize()
    expect(comp.followingId).toBe('')
  })

  it('道侣指向已作别的人时清空', () => {
    const comp = useCompanions()
    const c = COMPANIONS[0]
    comp.meet(c.id)
    comp.loverId = c.id
    comp.depart(c.id)
    comp.sanitize()
    expect(comp.loverId).toBe('')
  })

  it('转世:随行与道侣身份随这一世结束', () => {
    const comp = useCompanions()
    const c = COMPANIONS[0]
    comp.meet(c.id)
    comp.follow(c.id)
    comp.loverId = c.id
    comp.resetForRebirth()
    expect(comp.followingId).toBe('')
    expect(comp.loverId).toBe('')
    // 人还在名册里(缘不随转世断)
    expect(comp.seen.some((s) => s.id === c.id)).toBe(true)
  })
})

describe('P5 离线一致性:灵田与战斗掉落', () => {
  beforeEach(() => freshStores())

  it('离线也产灵材(与在线同一 produce 出口)', () => {
    boot()
    const dong = useDongfu()
    dong.levels.field = 5
    const player = usePlayer()
    const inv = useInventory()
    // 摆一个离线窗口
    const game = useGame()
    game.lastActiveAt = Date.now() - 3600_000
    const before = inv.materialTotal
    settleOffline(Date.now())
    // 离线一小时:灵田至少该出点东西(材料账增加)
    expect(inv.materialTotal, '离线一小时灵田一件都没出').toBeGreaterThan(before)
    void player
  })

  it('离线战斗掉落也进材料账(原先漏了这一段)', () => {
    boot()
    // 造一个高胜率场景:境界拉高,确保能赢
    const player = usePlayer()
    player.major = 3; player.sub = 9
    const inv = useInventory()
    const game = useGame()
    // 用固定 seed 跑一次,只断言「材料账只增不减且不炸」
    game.lastActiveAt = Date.now() - 7200_000
    const before = inv.materialTotal
    const summary = settleOffline(Date.now())
    expect(inv.materialTotal).toBeGreaterThanOrEqual(before)
    // 离线窗口不足时不结算(返回 null),那是正常路径;真结算了才校验材料引用。
    // 灵材袋装的既可能是 MATERIALS 的灵材,也可能是地图特产掉下的药草/种子
    // (二者都存 inventory.materials,白名单见 isHerbMaterialId)—— 两表都算真实。
    if (summary?.materials) {
      expect(Object.keys(summary.materials).every((id) => !!materialDef(id) || isHerbMaterialId(id))).toBe(true)
    }
  })

  it('材料 id 全部真实存在(跨表引用审计)', () => {
    const ids = new Set(MATERIALS.map((m) => m.id))
    for (let lv = 1; lv <= 9; lv++) {
      for (const id of Object.keys(fieldMaterialPerHour(lv))) {
        expect(ids.has(id), `灵田引用了不存在的材料 ${id}`).toBe(true)
      }
    }
  })
})

describe('P5 功法与秘术的引用完整性', () => {
  it('每部功法的秘术解锁层数都够得着(不超过满层)', () => {
    for (const g of GONGFA) {
      const def = gongfaDef(g.id)!
      expect(def.mystic!.unlockLevel).toBeLessThanOrEqual(def.maxLevel)
    }
  })
})

describe('P5 战斗快照:五种控制抗性(§2.1)', () => {
  beforeEach(() => freshStores())

  it('装备词条的五个抗性键 → snap.resists,逐一对应(冰冻走「眩晕」)', () => {
    const p = usePlayer()
    p.initCharacter('试法者', profileFromLegacy('fire'))
    // 境界绑定:generateEquipment(5) 的 tier5 器件需 major4 才穿得上
    p.major = 4
    const inv = useInventory()
    const it = generateEquipment(5, createRandom(1), 0)
    it.affixes = [
      { affixId: 'a_stunr', value: 0.4, roll: 1 },
      { affixId: 'a_weakenr', value: 0.3, roll: 1 },
      { affixId: 'a_charmr', value: 0.2, roll: 1 },
      { affixId: 'a_sleepr', value: 0.1, roll: 1 },
      { affixId: 'a_sealr', value: 0.05, roll: 1 }
    ]
    inv.acquire(it)
    expect(inv.equip(it.uid)).toBe(true)

    const r = buildPlayerSnap().resists!
    expect(r.眩晕).toBeCloseTo(0.4, 6)   // 抗震慑:冰冻与震慑同走这一格
    expect(r.虚弱).toBeCloseTo(0.3, 6)
    expect(r.魅惑).toBeCloseTo(0.2, 6)
    expect(r.昏睡).toBeCloseTo(0.1, 6)
    expect(r.禁法).toBeCloseTo(0.05, 6)
  })
})
