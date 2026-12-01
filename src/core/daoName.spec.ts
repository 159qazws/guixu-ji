import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { profileFromLegacy } from './linggenGen'
import { canTitleNow, clearDaoName, setDaoName } from './daoName'
import { daoNameMods } from '@/data/daoName'

// 道号:飞升后可题,**题名一次终身不改**,并给一份常驻加成。
//
// 这两条是配套的:先前不加成,是因为「想改就改 + 有加成」会变成免费增益开关;
// 改成一次性之后,取舍本身就成了构筑,给加成就不再是白送。

function ascended() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  player.major = 9
  return player
}

describe('道号:一次定生死', () => {
  beforeEach(() => freshStores())

  it('飞升前不能题名', () => {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    player.major = 8
    expect(canTitleNow().ok).toBe(false)
    expect(setDaoName('归墟散人')).toBe(false)
    expect(player.daoName).toBe('')
  })

  it('飞升后可题,题完即锁定', () => {
    const player = ascended()
    expect(canTitleNow().ok).toBe(true)
    expect(setDaoName('归墟散人')).toBe(true)
    expect(player.daoName).toBe('归墟散人')
    expect(player.daoNameSet).toBe(true)
    // 再题就拒绝
    expect(canTitleNow().ok).toBe(false)
    expect(canTitleNow().reason).toContain('不可更改')
  })

  it('已题定后,第二次题名不生效(名字不被覆盖)', () => {
    const player = ascended()
    setDaoName('归墟散人')
    expect(setDaoName('另一个名字')).toBe(false)
    expect(player.daoName).toBe('归墟散人')
  })

  it('已题定后不能抹去', () => {
    const player = ascended()
    setDaoName('归墟散人')
    const r = clearDaoName()
    expect(r.ok).toBe(false)
    expect(player.daoName).toBe('归墟散人')
  })

  it('非法名号不占用那一次机会', () => {
    const player = ascended()
    expect(setDaoName('1')).toBe(false)        // 太短
    expect(setDaoName('12345')).toBe(false)    // 全数字
    expect(player.daoNameSet).toBe(false)
    // 仍可正常题名
    expect(setDaoName('归墟散人')).toBe(true)
  })

  it('清洁后的名字才落库', () => {
    const player = ascended()
    setDaoName('  归墟"散人  ')
    expect(player.daoName).toBe('归墟散人')
  })
})

describe('道号:加成真的进面板', () => {
  beforeEach(() => freshStores())

  it('题名后攻/防/气运上升', () => {
    const player = ascended()
    const before = {
      atk: player.finalStats.mods.attackPct ?? 0,
      def: player.finalStats.mods.defensePct ?? 0,
      luck: player.finalStats.mods.luck ?? 0
    }
    setDaoName('归墟散人')
    const after = {
      atk: player.finalStats.mods.attackPct ?? 0,
      def: player.finalStats.mods.defensePct ?? 0,
      luck: player.finalStats.mods.luck ?? 0
    }
    expect(after.atk).toBeGreaterThan(before.atk)
    expect(after.def).toBeGreaterThan(before.def)
    expect(after.luck).toBeGreaterThan(before.luck)
  })

  it('面板读数与 daoNameMods 同源(不另算一套)', () => {
    const player = ascended()
    setDaoName('归墟散人')
    const m = daoNameMods('归墟散人')
    // breakdown 是一行一个 (来源, 键, 值),不是一行带整个 mods
    const rows = player.finalStats.breakdown.filter((r) => r.source === '道号')
    expect(rows.length).toBeGreaterThan(0)
    const atk = rows.find((r) => r.key === 'attackPct')
    expect(atk).toBeTruthy()
    // 注意:递减规则可能会打折,故这里只断言同源且为正,不断言逐字相等
    expect(atk!.value).toBeGreaterThan(0)
    expect(atk!.value).toBeLessThanOrEqual(m.attackPct!)
  })

  it('转世后道号作废,加成也随之消失', () => {
    const player = ascended()
    setDaoName('归墟散人')
    const withName = player.finalStats.mods.attackPct ?? 0
    player.rebirth({ roots: [{ element: 'wood', aptitude: 70 }], gradeName: '单灵根', growthMult: 1.4 })
    expect(player.daoName).toBe('')
    expect(player.daoNameSet).toBe(false)
    expect(player.finalStats.mods.attackPct ?? 0).toBeLessThan(withName)
  })
})

describe('道号:存档自愈', () => {
  beforeEach(() => freshStores())

  it('旧档有名字但没有「已题」标志 → 视为已题(不给第二次机会)', () => {
    const player = ascended()
    player.daoName = '归墟散人'
    player.daoNameSet = false    // 模拟旧存档
    player.sanitize()
    expect(player.daoNameSet).toBe(true)
  })

  it('名字损坏 → 名字清空,标志也归零(可重新题)', () => {
    const player = ascended()
    player.daoName = '一二三四五六七八九十'
    player.daoNameSet = true
    player.sanitize()
    expect(player.daoName).toBe('')
    expect(player.daoNameSet).toBe(false)
  })

  it('标志与名字不一致时以名字为准', () => {
    const player = ascended()
    player.daoName = ''
    player.daoNameSet = true     // 存档被手改
    player.sanitize()
    expect(player.daoNameSet).toBe(false)
  })
})
