import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { profileFromLegacy } from './linggenGen'
import { recruitDisciple, assignPost, releasePost, idleDisciples, emptyPostHint } from './discipleService'
import {
  AFFINITY_MULT, DISCIPLES, MASTERY_MAX, MASTERY_STEP, TRAITS, buildingStaffMult, discipleDef,
  hireCost, postCapacity, postingMultiplier, traitDef
} from '@/data/disciples'

// 驻守给洞府的「实际意义」必须立得住,否则又退化成「升级加数值」:
//   ① 名额有限 → 必须取舍;② 专精有意义 → 派对人;③ 久驻有复利 → 换岗有代价。

describe('洞府驻守', () => {
  beforeEach(() => freshStores())

  function boot() {
    freshStores()
    usePlayer().initCharacter('试法者', profileFromLegacy('fire'))
    useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
    useGame().startNow(Date.now())
    useResources().spiritStone = { m: 9, e: 7 } // 足够招人
    return useDongfu()
  }

  it('名额随洞府等级增,且是硬约束', () => {
    const dong = boot()
    dong.levels.mansion = 1
    expect(dong.postCap).toBe(1)
    dong.levels.mansion = 4
    expect(dong.postCap).toBe(4)
    expect(postCapacity(0)).toBe(1) // 至少有 1 位
  })

  it('招揽:真扣灵石;重复招揽被拒', () => {
    const dong = boot()
    const res = useResources()
    const before = res.spiritStone.m * 10 ** res.spiritStone.e
    expect(recruitDisciple('d_ping').ok).toBe(true)
    expect(dong.hired).toContain('d_ping')
    expect(res.spiritStone.m * 10 ** res.spiritStone.e).toBeLessThan(before)
    expect(recruitDisciple('d_ping').ok).toBe(false)
  })

  it('招揽价随修士数上涨(越招越贵)', () => {
    expect(hireCost(1, 5)).toBeGreaterThan(hireCost(1, 0))
  })

  it('派驻受名额约束;同一人只能在一处', () => {
    const dong = boot()
    dong.levels.mansion = 1 // 只有 1 个名额
    recruitDisciple('d_ping'); recruitDisciple('d_suan')
    expect(assignPost('d_ping', 'field').ok).toBe(true)
    const second = assignPost('d_suan', 'library')
    expect(second.ok).toBe(false)
    expect(second.reason).toContain('满')
    // 同一人不能两处
    expect(assignPost('d_ping', 'library').ok).toBe(false)
  })

  it('未招揽者不能被派驻', () => {
    boot()
    expect(assignPost('d_ping', 'field').ok).toBe(false)
  })

  it('专精有意义:对口者倍率是普通者的 1.5 倍', () => {
    boot()
    // 平一 = 勤勉,专精 field/mansion
    const onAff = postingMultiplier({ discipleId: 'd_ping', buildingId: 'field' as never, since: 0, mastery: 0 })
    const offAff = postingMultiplier({ discipleId: 'd_ping', buildingId: 'library' as never, since: 0, mastery: 0 })
    expect(onAff).toBeCloseTo(AFFINITY_MULT, 6)
    expect(offAff).toBeCloseTo(1, 6)
    expect(onAff / offAff).toBeCloseTo(AFFINITY_MULT, 6)
  })

  it('久驻有复利:熟练每级 +12%,封顶 5 级', () => {
    boot()
    const at0 = postingMultiplier({ discipleId: 'd_ping', buildingId: 'field' as never, since: 0, mastery: 0 })
    const at5 = postingMultiplier({ discipleId: 'd_ping', buildingId: 'field' as never, since: 0, mastery: MASTERY_MAX })
    expect(at5).toBeGreaterThan(at0)
    expect(at5 / at0).toBeCloseTo(1 + MASTERY_MAX * MASTERY_STEP, 5)
  })

  it('熟练随时间增长,并在换岗后归零(留人的代价)', () => {
    const dong = boot()
    dong.levels.mansion = 2
    recruitDisciple('d_ping')
    assignPost('d_ping', 'field')
    dong.tickPostings(3600 * 3) // 三小时
    expect(dong.postings[0].mastery).toBeGreaterThan(0)
    // 撤回再派别处 → 熟练从 0 起
    releasePost('d_ping')
    assignPost('d_ping', 'library')
    expect(dong.postings[0].mastery).toBe(0)
  })

  it('熟练封顶不会无限涨', () => {
    const dong = boot()
    recruitDisciple('d_ping')
    assignPost('d_ping', 'field')
    dong.tickPostings(3600 * 1000)
    expect(dong.postings[0].mastery).toBeLessThanOrEqual(MASTERY_MAX)
  })

  it('驻守真的提高产出(与空置对比)', () => {
    const dong = boot()
    dong.levels.mansion = 2
    dong.levels.field = 9
    recruitDisciple('d_ping')
    assignPost('d_ping', 'field')
    // 直接比较倍率(produce 走小数累加器,这里看倍率更干净)
    expect(buildingStaffMult(dong.postings, 'field' as never)).toBeGreaterThan(1)
    expect(buildingStaffMult([], 'field' as never)).toBe(1)
  })

  it('驻守名额随洞府等级,升府即增', () => {
    const dong = boot()
    recruitDisciple('d_ping'); recruitDisciple('d_suan')
    dong.levels.mansion = 1
    assignPost('d_ping', 'field')
    expect(assignPost('d_suan', 'library').ok).toBe(false)
    dong.levels.mansion = 2 // 升府
    expect(assignPost('d_suan', 'library').ok).toBe(true)
  })

  it('数据自洽:倾向表非空,且每位修士的倾向都在表内', () => {
    expect(TRAITS.length).toBe(4)
    for (const d of DISCIPLES) {
      expect(TRAITS.some((t) => t.id === d.trait)).toBe(true)
      expect(traitDef(d.trait).affinity.length).toBeGreaterThan(0)
      expect(discipleDef(d.id)).toBeTruthy()
    }
    // 专精建筑都在合法建筑内
    const legal = ['mansion', 'array', 'alchemy', 'field', 'library']
    for (const t of TRAITS) for (const b of t.affinity) expect(legal).toContain(b)
  })

  it('坏档自愈:hired/postings 被改坏也不让页面炸', () => {
    const dong = boot()
    // 模拟坏档:数组变对象、字段非法、超编
    ;(dong as unknown as Record<string, unknown>).hired = { bad: true }
    ;(dong as unknown as Record<string, unknown>).postings = [
      { discipleId: 'd_ping', buildingId: 'field', since: 0, mastery: 999 },
      { discipleId: 'not_exist', buildingId: 'field', since: 0, mastery: 0 },
      null
    ]
    dong.sanitize()
    expect(Array.isArray(dong.hired)).toBe(true)
    expect(Array.isArray(dong.postings)).toBe(true)
    // 未招揽者被剔除,熟练被夹回上限
    expect(dong.postings.every((x) => dong.hired.includes(x.discipleId))).toBe(true)
    expect(dong.postings.every((x) => x.mastery <= MASTERY_MAX)).toBe(true)
    // 超编被裁到名额内
    expect(dong.postings.length).toBeLessThanOrEqual(dong.postCap)
  })

  it('闲置者列表随派驻变化', () => {
    const dong = boot()
    dong.levels.mansion = 2
    recruitDisciple('d_ping'); recruitDisciple('d_suan')
    expect(idleDisciples().length).toBe(2)
    assignPost('d_ping', 'field')
    expect(idleDisciples()).toEqual(['d_suan'])
  })

  // —— 驻守引导:按钮变灰时,得有一句话说清「为什么」和「下一步」 ——
  it('名额满时引导句指向升洞府', () => {
    const dong = boot()
    dong.levels.mansion = 1
    recruitDisciple('d_ping')
    // 有空位、有人在闲 → 叫去驻守,而不是一律说「已满」
    expect(emptyPostHint()).toContain('派人驻守')
    assignPost('d_ping', 'field')
    expect(emptyPostHint()).toContain('满')
    expect(emptyPostHint()).toContain('洞府')
  })

  it('无人在闲时引导句指向招人', () => {
    boot()
    expect(emptyPostHint()).toContain('招揽')
  })

  it('有人在闲时引导句不误报「已满」或「无人」', () => {
    const dong = boot()
    dong.levels.mansion = 2
    recruitDisciple('d_ping')
    expect(emptyPostHint()).not.toContain('满')
    expect(emptyPostHint()).not.toContain('招揽')
  })

  it('引导句已接线到洞府页(不是只躺在服务层没人看)', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/DongfuView.vue'), 'utf8')
    expect(src).toMatch(/emptyPostHint/)
    expect(src).toContain('data-post-hint')
    expect(src).toContain('{{ postHint }}')
  })
})
