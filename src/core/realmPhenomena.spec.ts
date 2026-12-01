import { describe, expect, it } from 'vitest'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { REALM_PHENOMENA, realmPhenomenonOf } from '@/data/realmPhenomena'
import { codexTribulations } from '@/data/codex'
import { TRIBULATIONS } from '@/data/tribulations'
import { TRIB_AUGMENTS } from '@/data/tribulationAugments'
import { tribEpitaphOf } from './tribulationRun'

// 破境气象与身份(P5):守三条红线 ——
//   1) 异象表覆盖 REALMS_SPEC 全部 id(缺一不可,漏了就是「有此境无此象」);
//   2) 图鉴「渡劫」节条目数 = 劫型表 + 劫种表(不得漏表、不得悬空);
//   3) 道基铭刻只产四种结局语义,不含任何数值。

describe('破境气象:覆盖率审计(可达性红灯)', () => {
  it('每个注册境界都有且仅有一句气象', () => {
    for (const r of REALMS_SPEC) {
      const p = realmPhenomenonOf(r.id)
      expect(p, `境界 ${r.id} 缺破境气象`).not.toBeNull()
      expect(p!.name.length).toBeGreaterThan(0)
      expect(p!.line.length).toBeGreaterThan(0)
    }
  })

  it('异象表不含悬空 id(有象无境)', () => {
    const ids = new Set(REALMS_SPEC.map((r) => r.id))
    for (const key of Object.keys(REALM_PHENOMENA)) {
      expect(ids.has(key), `气象表里的 ${key} 不是真实境界`).toBe(true)
    }
  })

  it('未知 id 归 null,不崩', () => {
    expect(realmPhenomenonOf('__none__')).toBeNull()
  })
})

describe('图鉴天劫节:条目审计', () => {
  it('条目数 = 劫型 + 劫种,无漏无悬空', () => {
    const rows = codexTribulations([], [])
    expect(rows.length).toBe(TRIBULATIONS.length + TRIB_AUGMENTS.length)
    expect(rows.filter((r) => r.group === 'kind').length).toBe(TRIBULATIONS.length)
    expect(rows.filter((r) => r.group === 'aug').length).toBe(TRIB_AUGMENTS.length)
  })

  it('照面记录决定 seen,未见者不泄名', () => {
    const kindId = TRIBULATIONS[0].id
    const augId = TRIB_AUGMENTS[0].id
    const rows = codexTribulations([kindId], [augId])
    expect(rows.find((r) => r.id === kindId && r.group === 'kind')!.seen).toBe(true)
    expect(rows.find((r) => r.id === augId && r.group === 'aug')!.seen).toBe(true)
    expect(rows.filter((r) => r.seen).length).toBe(2)
  })

  it('坏档(非数组)不崩,全部按未见面处理', () => {
    const rows = codexTribulations(undefined as unknown as string[], null as unknown as string[])
    expect(rows.every((r) => !r.seen)).toBe(true)
  })
})

describe('道基铭刻:四种语义、无数值', () => {
  it('弃劫 / 道消 各有一句', () => {
    expect(tribEpitaphOf(0.9, 0, false, true)).toBe('弃劫·保身')
    expect(tribEpitaphOf(0, 3, false, false)).toBe('劫下·余烬')
  })

  it('渡成按池底深度分档', () => {
    expect(tribEpitaphOf(0.6, 0, true, false)).toBe('从容·渡劫')
    expect(tribEpitaphOf(0.6, 2, true, false)).toBe('稳渡·天劫')
    expect(tribEpitaphOf(0.3, 1, true, false)).toBe('险渡·天劫')
    expect(tribEpitaphOf(0.05, 4, true, false)).toBe('血战·渡劫')
  })

  it('铭刻语一律不含数字(纯身份,不暴露任何数值)', () => {
    for (const e of [
      tribEpitaphOf(0.9, 0, false, true), tribEpitaphOf(0, 0, false, false),
      tribEpitaphOf(0.6, 0, true, false), tribEpitaphOf(0.05, 5, true, false)
    ]) {
      expect(/\d/.test(e)).toBe(false)
    }
  })
})
