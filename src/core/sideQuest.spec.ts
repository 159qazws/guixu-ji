import { describe, expect, it, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { REGIONS, regionDef } from '@/data/regions'
import { enemyDef } from '@/data/enemies'
import { useAdventure } from '@/stores/adventure'
import { chapterRegions, isChapterLast, regionCode } from '@/core/mainline'
import { sideGateOf, sideProgress, sideRegions, unlockSideRegions } from './sideQuest'

// 支线关(P1-5)的守卫。
//
// 这块真正的风险不是「少写一张图」,而是**与主线链互相干扰**:
// 支线也用 requireCleared 当门票,而主线推进靠 `find(r => r.requireCleared === 刚通关的关)`。
// 一旦匹配到支线,主线当场断掉,而且不会报错 —— 玩家只是「再也进不去下一关」。
// 所以这里既查数据,也查「支线确实没混进主线口径」。

beforeEach(() => setActivePinia(createPinia()))

describe('支线关:数据', () => {
  const SIDES = sideRegions()

  it('恰好 12 张,每大境界一张', () => {
    expect(SIDES.length).toBe(12)
    const tiers = SIDES.map((r) => r.tier).sort((a, b) => a - b)
    expect(tiers).toEqual(Array.from({ length: 12 }, (_, i) => i + 1))
  })

  it('chapter/index 恒为 0,且都带 side 标记', () => {
    for (const r of SIDES) {
      expect(r.side, `${r.name} 没有 side 标记`).toBe(true)
      expect(r.chapter, `${r.name} 的 chapter 不是 0`).toBe(0)
      expect(r.index, `${r.name} 的 index 不是 0`).toBe(0)
    }
  })

  it('首领真实存在、是首领、且阶与关卡一致', () => {
    for (const r of SIDES) {
      const boss = enemyDef(r.boss)
      expect(boss.id, `${r.name} 的首领 ${r.boss} 不存在`).toBe(r.boss)
      expect(boss.isBoss, `${r.name} 的对手 ${boss.name} 不是首领`).toBe(true)
      expect(boss.tier, `${r.name}(tier${r.tier}) 配了个 tier${boss.tier} 的首领`).toBe(r.tier)
    }
  })

  it('门票指向真实的主线关(不是另一张支线)', () => {
    for (const r of SIDES) {
      const gate = sideGateOf(r)
      expect(gate, `${r.name} 的门票 ${r.requireCleared} 不存在`).toBeTruthy()
      expect(gate!.side, `${r.name} 的门票指向了支线关`).not.toBe(true)
      expect(gate!.tier, `${r.name}(tier${r.tier}) 的门票却是 tier${gate!.tier}`).toBe(r.tier)
    }
  })

  it('小怪池非空且都是真实敌人', () => {
    for (const r of SIDES) {
      expect(r.enemies.length, `${r.name} 没有小怪`).toBeGreaterThan(0)
      for (const id of r.enemies) expect(enemyDef(id).id).toBe(id)
    }
  })
})

describe('支线关:不干扰主线', () => {
  it('章节分组里永远看不到支线', () => {
    for (let ch = 1; ch <= 5; ch++) {
      const list = chapterRegions(ch)
      expect(list.some((r) => r.side), `第 ${ch} 章混进了支线关`).toBe(false)
    }
  })

  it('支线关拿不到关卡编号、也不会被判成章末收束', () => {
    for (const r of sideRegions()) {
      expect(regionCode(r.id), `${r.name} 被编成了主线关卡号`).toBe('')
      expect(isChapterLast(r.id), `${r.name} 被判成了章末关`).toBe(false)
    }
  })

  it('主线链的「下一关」唯一:同一张门票在主线里只挂一个后继', () => {
    const main = REGIONS.filter((r) => !r.side)
    const seen = new Map<string, string>()
    for (const r of main) {
      if (!r.requireCleared) continue
      expect(seen.has(r.requireCleared), `${r.requireCleared} 后面挂了两关主线`).toBe(false)
      seen.set(r.requireCleared, r.id)
    }
  })

  it('支线全排在主线之后(表序:先主线链路,再支线)', () => {
    const firstSide = REGIONS.findIndex((r) => r.side)
    expect(firstSide).toBeGreaterThan(0)
    expect(REGIONS.slice(firstSide).every((r) => r.side), '主线关排到了支线后面').toBe(true)
  })
})

describe('支线关:解锁', () => {
  it('通关某关只解锁以它为门票的那一张', () => {
    const adv = useAdventure()
    const gate = 'r_qingyun'
    const want = sideRegions().filter((r) => r.requireCleared === gate)
    expect(want.length).toBe(1)
    const got = unlockSideRegions(gate)
    expect(got.map((r) => r.id)).toEqual(want.map((r) => r.id))
    expect(adv.unlocked).toContain(want[0].id)
    // 别的支线没被顺带开掉
    for (const r of sideRegions()) {
      if (r.id !== want[0].id) expect(adv.unlocked).not.toContain(r.id)
    }
  })

  it('幂等:同一关连破两次不会重复解锁、也不会报错', () => {
    const adv = useAdventure()
    const first = unlockSideRegions('r_qingyun')
    const size = adv.unlocked.length
    const second = unlockSideRegions('r_qingyun')
    expect(first.length).toBe(1)
    expect(second.length).toBe(0)
    expect(adv.unlocked.length).toBe(size)
  })

  it('没有支线挂在它后面的关,解锁返回空(不误伤)', () => {
    expect(unlockSideRegions('r_side_frost').length).toBe(0)
  })
})

describe('支线关:进度视图', () => {
  it('已通关的排前面,其余按阶升序', () => {
    const ids = sideRegions().map((r) => r.id)
    const rows = sideProgress([ids[7]], ids)
    expect(rows[0].region.id).toBe(ids[7])
    expect(rows[0].cleared).toBe(true)
    const rest = rows.slice(1).map((x) => x.region.tier)
    expect(rest).toEqual([...rest].sort((a, b) => a - b))
  })

  it('未解锁的能说出「卡在哪一关」', () => {
    const rows = sideProgress([], [])
    expect(rows.every((x) => x.open === false)).toBe(true)
    expect(rows.every((x) => !!x.gate)).toBe(true)
    // 门票必须是一条真实存在的主线关,否则 UI 会显示一个空名字
    for (const x of rows) expect(regionDef(x.gate!.id)).toBeTruthy()
  })
})
