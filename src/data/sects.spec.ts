import { describe, expect, it } from 'vitest'
import {
  GATE_SECTS, auditGateSects, canEnterMechanism, gateSectDef, matchesFameGate, triggeredSects,
  type GateSectDef
} from './sects'

// 门派扩表(13 → 36):名声「双阈值」是这套骨架的核心 —— 同一名声值可同时命中多条路线。
// 这里守住三件事:
//   ① 四档阈值(≥1000 / <1000 / <10000 / >10000)各有 ≥2 门派命中,阈值不空转;
//   ② 阈值真有分界:<10000 门过万即谢客,>10000 门低名无缘;
//   ③ 不是复制改名:机缘门的禁地画像多样、触发文案逐门不同。

/** 给某门凑一个满足其名声门槛的名声值(无条件门给个中间值) */
function fameSatisfying(def: GateSectDef): number {
  const g = def.gate
  if (!g) return 5000
  if (g.gt !== undefined) return g.gt + 1
  if (g.gte !== undefined) return g.gte
  if (g.lt !== undefined) return g.lt - 1
  return 5000
}

describe('门派表:名声阈值全覆盖', () => {
  const mech = GATE_SECTS.filter((s) => s.slotType === '机缘')
  const withGate = (pred: (g: NonNullable<GateSectDef['gate']>) => boolean) =>
    mech.filter((s) => s.gate && pred(s.gate))

  it('四档名声各命中至少两门(阈值不空转)', () => {
    expect(withGate((g) => g.lt === 1000).length, '<1000 档门派不足').toBeGreaterThanOrEqual(2)
    expect(
      withGate((g) => g.gte === 1000 && g.lt === undefined && g.gt === undefined).length,
      '≥1000 档门派不足'
    ).toBeGreaterThanOrEqual(2)
    expect(withGate((g) => g.lt === 10000).length, '<10000 档门派不足').toBeGreaterThanOrEqual(2)
    expect(withGate((g) => g.gt === 10000).length, '>10000 档门派不足').toBeGreaterThanOrEqual(2)
  })

  it('低名 / 正名 / 名满三档在真实名声值下都能触发到对应门派', () => {
    expect(triggeredSects(300).some((s) => s.gate?.lt === 1000)).toBe(true)
    expect(triggeredSects(5000).some((s) => s.gate?.gte === 1000)).toBe(true)
    expect(triggeredSects(30000).some((s) => s.gate?.gt === 10000)).toBe(true)
  })

  it('<10000 门在名声 5000 命中、过万即谢客(阈值是真分界)', () => {
    const lt10k = withGate((g) => g.lt === 10000)
    expect(lt10k.length).toBeGreaterThan(0)
    for (const s of lt10k) {
      expect(matchesFameGate(s.gate, 5000), `${s.name} 应在名声 5000 命中`).toBe(true)
      expect(matchesFameGate(s.gate, 20000), `${s.name} 不该在名声过万后仍命中`).toBe(false)
    }
  })

  it('>10000 门低名无缘、名满方启', () => {
    const gt10k = withGate((g) => g.gt === 10000)
    expect(gt10k.length).toBeGreaterThan(0)
    for (const s of gt10k) {
      expect(matchesFameGate(s.gate, 9999), `${s.name} 不该在名声未过万时命中`).toBe(false)
      expect(matchesFameGate(s.gate, 10001), `${s.name} 应在名声过万后命中`).toBe(true)
    }
  })

  it('高境界门槛门派:名声给足但境界不足时依然进不去', () => {
    const high = mech.filter((s) => (s.reqMajor ?? 0) >= 9)
    expect(high.length, '缺少高境界门槛门派').toBeGreaterThan(0)
    for (const s of high) {
      const fame = fameSatisfying(s)
      expect(canEnterMechanism(s, fame, s.reqMajor! - 1), `${s.name} 境界不足却可进`).toBe(false)
      expect(canEnterMechanism(s, fame, s.reqMajor!), `${s.name} 境界达标却进不去`).toBe(true)
    }
  })
})

describe('门派表:反同质化与自洽', () => {
  it('门派总数 ≥30,审计无错(id 唯一 / 禁地三轴 / gate 非空对象)', () => {
    expect(GATE_SECTS.length).toBeGreaterThanOrEqual(30)
    expect(auditGateSects()).toEqual([])
  })

  it('触发文案逐门不同,无复制改名', () => {
    const triggers = GATE_SECTS.map((s) => s.trigger)
    expect(new Set(triggers).size).toBe(triggers.length)
  })

  it('固定门派只按出身/轮回,不占机缘位', () => {
    for (const s of GATE_SECTS.filter((x) => x.slotType === '固定')) {
      expect(s.gate, `${s.name} 是固定门派却有名声门槛`).toBeNull()
    }
  })

  it('机缘门的禁地画像足够多样(层数×每层威望×掉率×掉落组合)', () => {
    const mech = GATE_SECTS.filter((s) => s.slotType === '机缘')
    const sig = (s: GateSectDef) =>
      `${s.dungeon.maxFloor}|${s.dungeon.prestigePerFloor}|${s.dungeon.dropRate}|${s.dungeon.drops.join('+')}`
    const distinct = new Set(mech.map(sig))
    expect(distinct.size / mech.length, '机缘门禁地画像重复过多,疑似复制改名').toBeGreaterThanOrEqual(0.6)
  })

  it('新加门派 id 都能被 gateSectDef 查到(表内自洽)', () => {
    for (const id of ['renhuang', 'yanxia', 'moying', 'guiyu', 'buzhou', 'qingwei', 'taixu', 'ziyang',
      'zixiao', 'yanyu', 'shenji', 'tianji', 'wanbao', 'juxian', 'yaochi', 'zhulong', 'luofu',
      'baiyun', 'wuliang', 'kongtong', 'xingchen', 'kunlun', 'tiandao']) {
      expect(gateSectDef(id), `${id} 不在门派表里`).toBeTruthy()
    }
  })
})
