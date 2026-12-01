import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useCultivation } from '@/stores/cultivation'
import { useDongfu } from '@/stores/dongfu'
import { usePlayer } from '@/stores/player'
import { gongfaDef, GONGFA } from '@/data/gongfa'
import { profileFromLegacy } from '@/core/linggenGen'
import {
  quoteStudy, refundOnInterrupt, studyAffinity, studyCost, studyProgress, studySeconds
} from '@/core/gongfaStudy'

// 参悟(闭关修习):把「点一下就升层」改成「投入时间」。
// 这组用例守住四件事:亲和真的影响快慢、到期真的升层、中断真的返还、
// 以及最要紧的 —— 灵根不再与「你修什么」无关。

const FIRE = 'gf_jinliu'      // 烬流吐纳法,element: 'fire',入门主修
const PLAIN = 'gf_duanchao'   // 断潮剑典,无 element
const fireRoots = profileFromLegacy('fire').roots

describe('参悟:灵根亲和', () => {
  it('同源功法更快更省;异源只是不加速(不是惩罚)', () => {
    const fire = gongfaDef(FIRE)!
    const wood = profileFromLegacy('wood').roots

    const aligned = studyAffinity(fire, fireRoots)
    const unaligned = studyAffinity(fire, wood)
    expect(aligned.kind).toBe('aligned')
    expect(unaligned.kind).toBe('unaligned')
    // 同源倍率 < 1(更快);异源严格 = 1(不吃惩罚)
    expect(aligned.mult).toBeLessThan(1)
    expect(unaligned.mult).toBe(1)
  })

  it('同源的耗时与道韵都低于异源', () => {
    const fire = gongfaDef(FIRE)!
    const wood = profileFromLegacy('wood').roots
    expect(studySeconds(fire, 0, fireRoots)).toBeLessThan(studySeconds(fire, 0, wood))
    expect(studyCost(fire, 0, fireRoots)).toBeLessThan(studyCost(fire, 0, wood))
  })

  it('未标元素的功法不受灵根影响 —— 不该罚冷门功法', () => {
    const plain = gongfaDef(PLAIN)!
    expect(plain.element).toBeUndefined()
    const a = studyAffinity(plain, fireRoots)
    expect(a.kind).toBe('neutral')
    expect(a.mult).toBe(1)
    // 任何灵根下耗时一致
    for (const el of ['fire', 'wood', 'water', 'metal']) {
      expect(studySeconds(plain, 0, profileFromLegacy(el).roots)).toBe(studySeconds(plain, 0, fireRoots))
    }
  })

  it('耗时与道韵随层数单调递增', () => {
    const fire = gongfaDef(FIRE)!
    for (let lv = 0; lv < 6; lv++) {
      expect(studySeconds(fire, lv + 1, fireRoots)).toBeGreaterThan(studySeconds(fire, lv, fireRoots))
      expect(studyCost(fire, lv + 1, fireRoots)).toBeGreaterThan(studyCost(fire, lv, fireRoots))
    }
  })

  it('每部带元素功法都真的能算出亲和(不是只写在表里)', () => {
    const withElement = GONGFA.filter((g) => g.element)
    expect(withElement.length).toBeGreaterThan(0)
    for (const g of withElement) {
      expect(studyAffinity(g, fireRoots).label.length).toBeGreaterThan(0)
    }
  })
})

describe('参悟:报价与门槛', () => {
  beforeEach(() => freshStores())

  it('道韵不足时给出原因,给不出报价就拒绝', () => {
    const q = quoteStudy({ def: gongfaDef(FIRE), level: 0, wudao: 0, roots: fireRoots, busy: false })
    expect(q).not.toBeNull()
    expect(q!.reason).toContain('道韵不足')
  })

  it('已有功法在参悟时,不能再开一部', () => {
    const q = quoteStudy({ def: gongfaDef(FIRE), level: 0, wudao: 9999, roots: fireRoots, busy: true })
    expect(q!.reason).toContain('另有功法')
  })

  it('圆满的功法不再给参悟报价(只等悟道)', () => {
    const def = gongfaDef(PLAIN)!
    const q = quoteStudy({ def, level: def.maxLevel, wudao: 99999, roots: fireRoots, busy: false })
    expect(q!.reason).toContain('圆满')
  })

  it('报价里的层数是「修完到第几层」', () => {
    const q = quoteStudy({ def: gongfaDef(FIRE), level: 3, wudao: 99999, roots: fireRoots, busy: false })
    expect(q!.toLevel).toBe(4)
  })
})

describe('参悟:进程与中断', () => {
  beforeEach(() => freshStores())

  it('开始参悟后到期升一层,并清空状态', () => {
    const cult = useCultivation()
    cult.learn(FIRE)
    const def = gongfaDef(FIRE)!
    const need = studySeconds(def, 1, fireRoots)
    const t0 = 1_000_000
    expect(cult.beginStudy({ gongfaId: FIRE, startedAt: t0, needSec: need, cost: 5, toLevel: 2 })).toBe(true)

    // 未到期:不升层
    expect(cult.settleStudy(t0 + (need - 1) * 1000).completed).toBeNull()
    expect(cult.levelOf(FIRE)).toBe(1)

    // 到期:升到 2 层,状态清空
    const r = cult.settleStudy(t0 + need * 1000)
    expect(r.completed).toBe(FIRE)
    expect(r.leveled).toBe(2)
    expect(cult.levelOf(FIRE)).toBe(2)
    expect(cult.studying).toBeNull()
  })

  it('一次只参一部:在参时不能再开', () => {
    const cult = useCultivation()
    cult.learn(FIRE); cult.learn(PLAIN)
    cult.beginStudy({ gongfaId: FIRE, startedAt: 0, needSec: 10, cost: 5, toLevel: 2 })
    expect(cult.beginStudy({ gongfaId: PLAIN, startedAt: 0, needSec: 10, cost: 5, toLevel: 2 })).toBe(false)
  })

  it('中断清空状态,并按已投入时间返还道韵', () => {
    const cult = useCultivation()
    cult.learn(FIRE)
    cult.beginStudy({ gongfaId: FIRE, startedAt: 0, needSec: 100, cost: 100, toLevel: 2 })
    const st = cult.interruptStudy()
    expect(st?.gongfaId).toBe(FIRE)
    expect(cult.studying).toBeNull()

    // 一分没坐:全退;坐了一半:退一半;坐完:不退(已完成,不该还能中断)
    expect(refundOnInterrupt(100, 0, 100)).toBe(100)
    expect(refundOnInterrupt(100, 50, 100)).toBe(50)
    expect(refundOnInterrupt(100, 100, 100)).toBe(0)
    expect(refundOnInterrupt(100, 999, 100)).toBe(0)
  })

  it('进度读数夹在 0~1', () => {
    expect(studyProgress(0, 100)).toBe(0)
    expect(studyProgress(50, 100)).toBe(0.5)
    expect(studyProgress(999, 100)).toBe(1)
    // needSec 为 0 不该除出 NaN
    expect(studyProgress(10, 0)).toBe(1)
  })
})

describe('参悟:转世与自愈', () => {
  beforeEach(() => freshStores())

  it('转世清空参悟状态', () => {
    const cult = useCultivation()
    cult.learn(FIRE)
    cult.beginStudy({ gongfaId: FIRE, startedAt: 0, needSec: 10, cost: 5, toLevel: 2 })
    cult.resetForRebirth()
    expect(cult.studying).toBeNull()
  })

  it('参悟状态指向不存在的功法时,自愈作废', () => {
    const cult = useCultivation()
    cult.studying = { gongfaId: 'gf_nope', startedAt: 0, needSec: 10, cost: 5, toLevel: 2 }
    cult.sanitize()
    expect(cult.studying).toBeNull()
  })

  it('时间字段损坏的参悟状态自愈作废,不让人卡住', () => {
    const cult = useCultivation()
    cult.learn(FIRE)
    cult.studying = { gongfaId: FIRE, startedAt: NaN, needSec: 0, cost: 5, toLevel: 2 }
    cult.sanitize()
    expect(cult.studying).toBeNull()
  })
})

describe('辅修位:藏经阁解锁第三位', () => {
  beforeEach(() => freshStores())

  it('默认 2 位,藏经阁到 3 级开第三位', () => {
    const cult = useCultivation()
    const dong = useDongfu()
    expect(cult.subSlots).toBe(2)
    dong.levels.library = 3
    expect(cult.subSlots).toBe(3)
  })

  it('藏经阁降级后,多出来的辅修位被 sanitize 收掉', () => {
    const cult = useCultivation()
    const dong = useDongfu()
    // 先开三位并填满
    const ids = [PLAIN, FIRE, 'gf_shixing']
    for (const id of ids) cult.learn(id)
    dong.levels.library = 3
    cult.setSub(0, ids[0]); cult.setSub(1, ids[1]); cult.setSub(2, ids[2])
    expect(cult.subGongfa.length).toBe(3)
    // 降级 → 只留前两位
    dong.levels.library = 0
    cult.sanitize()
    expect(cult.subGongfa.length).toBe(2)
  })
})

describe('参悟:加成真的进面板', () => {
  beforeEach(() => freshStores())

  it('升层后功法加成变强(不是只改了存档数字)', () => {
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    const cult = useCultivation()
    cult.learn(PLAIN); cult.setMain(PLAIN)

    const atLv1 = cult.gongfaMods.attackPct ?? 0
    // 直接推层,比对同一部功法在两层时的加成
    cult.learned[PLAIN] = 2
    const atLv2 = cult.gongfaMods.attackPct ?? 0
    expect(atLv2).toBeGreaterThan(atLv1)
  })
})
