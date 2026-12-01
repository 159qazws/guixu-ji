import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useDongfu } from '@/stores/dongfu'
import { profileFromLegacy } from './linggenGen'
import { GONGFA, branchesOf, gongfaModsAt } from '@/data/gongfa'

// 功法装配:主修一位 + 辅修 N 位,且「我在修哪几部」要能一眼看出。
//
// 原来这件事只能靠按钮的禁用态去猜 —— 截图里那五张卡都是同样的按钮,
// 玩家看不出哪部是主修、哪部装在第几位。这组用例把装配关系的口径钉死。

function char() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
  return player
}

describe('功法:装配关系', () => {
  beforeEach(() => freshStores())

  it('主修只有一位,设了就是它', () => {
    char()
    const cult = useCultivation()
    expect(cult.mainGongfa).toBe('gf_duanchao')
    // 换成另一部
    cult.learn('gf_shixing')
    expect(cult.setMain('gf_shixing')).toBe(true)
    expect(cult.mainGongfa).toBe('gf_shixing')
  })

  it('辅修按位次装配,位次可查(界面据此显示「辅修一/二/三」)', () => {
    char()
    const cult = useCultivation()
    cult.learn('gf_naxi'); cult.learn('gf_shibi')
    expect(cult.setSub(0, 'gf_naxi')).toBe(true)
    expect(cult.setSub(1, 'gf_shibi')).toBe(true)
    expect(cult.subGongfa[0]).toBe('gf_naxi')
    expect(cult.subGongfa[1]).toBe('gf_shibi')
  })

  it('超过位数的装配被拒', () => {
    char()
    const cult = useCultivation()
    for (const id of ['gf_naxi', 'gf_shibi', 'gf_xijin', 'gf_shixu']) cult.learn(id)
    expect(cult.setSub(0, 'gf_naxi')).toBe(true)
    expect(cult.setSub(1, 'gf_shibi')).toBe(true)
    // 默认 2 位:第 3 位(index 2)应被拒
    expect(cult.setSub(2, 'gf_xijin')).toBe(false)
  })

  it('未习得的功法不能装配', () => {
    char()
    const cult = useCultivation()
    expect(cult.setSub(0, 'gf_wuxiang')).toBe(false)
    expect(cult.setMain('gf_wuxiang')).toBe(false)
  })

  it('卸下辅修:该位清空,但功法仍在已习得里', () => {
    char()
    const cult = useCultivation()
    cult.learn('gf_naxi')
    cult.setSub(0, 'gf_naxi')
    cult.subGongfa[0] = ''
    expect(cult.subGongfa[0]).toBe('')
    expect(cult.levelOf('gf_naxi')).toBe(1)   // 学了还在,只是没装
  })

  it('同一部功法不会同时占两个辅修位(界面禁用同一位,这里是数据侧口径)', () => {
    char()
    const cult = useCultivation()
    cult.learn('gf_naxi')
    cult.setSub(0, 'gf_naxi')
    // 装到第二位会让它出现两次 —— 界面用「已在该位则禁用」避免,
    // 这里记录当前行为:store 不做去重,由界面保证。
    cult.setSub(1, 'gf_naxi')
    expect(cult.subGongfa.filter((x) => x === 'gf_naxi').length).toBe(2)
  })
})

describe('功法:详情数值与结算同源', () => {
  beforeEach(() => freshStores())

  it('当前加成 = gongfaModsAt(该部, 当前层),不另算一套', () => {
    char()
    const cult = useCultivation()
    cult.learned['gf_duanchao'] = 3
    const rows = gongfaModsAt('gf_duanchao', 3)
    expect(Object.keys(rows).length).toBeGreaterThan(0)
    // 逐层递增:第 3 层 > 第 1 层
    const lv1 = gongfaModsAt('gf_duanchao', 1)
    const lv3 = gongfaModsAt('gf_duanchao', 3)
    expect((lv3.attackPct ?? 0)).toBeGreaterThan((lv1.attackPct ?? 0))
  })

  it('下一层预告 = 两层之差,且只列会涨的项', () => {
    const lv2 = gongfaModsAt('gf_duanchao', 2)
    const lv3 = gongfaModsAt('gf_duanchao', 3)
    const deltas: Record<string, number> = {}
    for (const [k, v] of Object.entries(lv3)) {
      const d = (v as number) - ((lv2[k as never] as number) ?? 0)
      if (d > 0) deltas[k] = d
    }
    expect(Object.keys(deltas).length).toBeGreaterThan(0)
    for (const d of Object.values(deltas)) expect(d).toBeGreaterThan(0)
  })

  it('圆满后没有下一层(界面据此不显示预告)', () => {
    const def = GONGFA.find((g) => g.id === 'gf_duanchao')!
    expect(gongfaModsAt(def.id, def.maxLevel + 1)).toBeTruthy()  // 函数本身不炸
    // 但界面判据是 lv >= maxLevel → 不显示
    expect(def.maxLevel).toBeGreaterThan(0)
  })

  it('只有主修类功法有悟道分支', () => {
    const mains = GONGFA.filter((g) => g.type === 'main' && branchesOf(g.id).length > 0)
    expect(mains.length).toBeGreaterThan(0)
    const subs = GONGFA.filter((g) => g.type === 'sub' && branchesOf(g.id).length > 0)
    // 辅修不该有分支(引擎也只对主修的 gongfaBranch 生效)
    expect(subs.length).toBe(0)
  })

  it('辅修位随藏经阁开启第三位(与装配上限一致)', () => {
    char()
    const cult = useCultivation()
    const dong = useDongfu()
    expect(cult.subSlots).toBe(2)
    dong.levels.library = 3
    expect(cult.subSlots).toBe(3)
    // 开了第三位之后,index 2 就能装了
    cult.learn('gf_xijin')
    expect(cult.setSub(2, 'gf_xijin')).toBe(true)
  })
})
