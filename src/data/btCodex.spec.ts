import { describe, expect, it } from 'vitest'
import { BT_CODEX, BT_CODEX_TIERS, btCodexMods, btCodexSeen, readBtCodex } from './btCodex'
import { REALMS } from './realms'
import { metaProviderMods, readMetaView, type MetaStateInputs } from '@/core/metagrowth'

function input(btCodex: readonly number[] = []): MetaStateInputs {
  return {
    counters: {},
    lives: 0,
    fruit: 0,
    worldClears: {},
    trialClears: 0,
    finaleCleared: false,
    seasonExp: 0,
    collection: { pet: 0, gongfa: 0, artifact: 0, ending: 0, mark: 0, scripture: 0 },
    records: undefined,
    btCodex
  }
}

// 破境谱:走过的境界收成一册,里程碑并进唯一加成出口。
// 守:表与境界表同源 / 派生不落盘 / 词条并进 metaProviderMods / 单条与合计不越界。

describe('破境谱 · 表与派生', () => {
  it('谱面与境界表一一对应,不另立第二套境界名', () => {
    expect(BT_CODEX).toHaveLength(REALMS.length)
    for (const r of REALMS) {
      const row = BT_CODEX.find((x) => x.major === r.id)!
      expect(row.name).toBe(r.name)
      expect(row.world).toBe(r.world)
    }
  })

  it('只认表内境界,重复与越界一律不计', () => {
    expect(btCodexSeen([])).toBe(0)
    expect(btCodexSeen([0, 0, 1, 999, -1])).toBe(2)
    expect(btCodexSeen([0, 1, 2, 3])).toBe(4)
  })

  it('视图纯派生:没点亮的不算,点亮数与档位达成一致', () => {
    const v = readBtCodex([0, 1, 2])
    expect(v.seen).toBe(3)
    expect(v.total).toBe(BT_CODEX.length)
    expect(v.rows.filter((r) => r.seen)).toHaveLength(3)
    expect(v.tiers.find((t) => t.def.need === 3)!.reached).toBe(true)
    expect(v.tiers.find((t) => t.def.need === 6)!.reached).toBe(false)
  })
})

describe('破境谱 · 词条并入唯一出口', () => {
  it('档位词条逐级解锁,且都来自 BT_CODEX_TIERS', () => {
    const none = btCodexMods([])
    expect(Object.keys(none)).toHaveLength(0)
    for (const t of BT_CODEX_TIERS) {
      const got = btCodexMods(Array.from({ length: t.need }, (_, i) => i))
      for (const [k, v] of Object.entries(t.mods)) {
        expect(got[k as keyof typeof got]).toBeGreaterThanOrEqual(v ?? 0)
      }
    }
  })

  it('单条 ≤5%、合计 ≤20%(长线成长红线)', () => {
    const all = btCodexMods(BT_CODEX.map((r) => r.major))
    let sum = 0
    for (const [k, v] of Object.entries(all)) {
      expect(Math.abs(v ?? 0), `${k} 单条越 5%`).toBeLessThanOrEqual(0.05)
      sum += Math.abs(v ?? 0)
    }
    expect(sum).toBeLessThanOrEqual(0.2)
  })

  it('真的并进 metaProviderMods(不是第二套注入路径)', () => {
    const realms = BT_CODEX.map((r) => r.major)
    const withCodex = metaProviderMods(input(realms))
    const without = metaProviderMods(input())
    // 至少有一项因破境谱而变高
    const changed = Object.keys(withCodex).some((k) => (withCodex[k as keyof typeof withCodex] ?? 0) > (without[k as keyof typeof without] ?? 0))
    expect(changed).toBe(true)
  })

  it('视图里也带谱面(修行簿直接渲染)', () => {
    const v = readMetaView(input([0, 1]), [])
    expect(v.codex.seen).toBe(2)
    expect(v.codex.rows).toHaveLength(BT_CODEX.length)
  })
})
