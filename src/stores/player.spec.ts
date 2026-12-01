import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from './player'

// 本名 = 面板 / 战斗 / 榜单里露出来的那个名字。它是纯展示名、不挂任何加成,
// 所以可以随时改(带加成的「道号」才是一次性的,见 data/daoName.ts)。
// 这里锁住三件事:清洗、长度上限、拒绝时不许动原名字。
describe('player.rename(改本名)', () => {
  beforeEach(() => freshStores())

  it('合法名:落库并回传清洗后的值', () => {
    const player = usePlayer()
    const r = player.rename('归墟散人')
    expect(r.ok).toBe(true)
    expect(r.value).toBe('归墟散人')
    expect(player.name).toBe('归墟散人')
  })

  it('剔除引号/尖括号与换行,免得撑坏面板与榜单', () => {
    const player = usePlayer()
    expect(player.rename('归"墟<散>人\n').value).toBe('归墟散人')
    expect(player.name).toBe('归墟散人')
  })

  it('太短 / 全数字 / 非字符串 => 拒绝,且不动原名字', () => {
    const player = usePlayer()
    player.rename('守念道人')
    for (const bad of ['一', '12345', '', null, 42, undefined]) {
      expect(player.rename(bad).ok).toBe(false)
      expect(player.name).toBe('守念道人')
    }
  })

  it('超宽拒绝:汉字算 1、ASCII 算 0.5,封顶 8', () => {
    const player = usePlayer()
    expect(player.rename('一二三四五六七八九').ok).toBe(false)
    expect(player.rename('abcdefghijklmnop').ok).toBe(true)   // 16 × 0.5 = 8
    expect(player.rename('abcdefghijklmnopq').ok).toBe(false) // 8.5
  })

  it('存档自愈:空名 / 非字符串 → 落回「无名散修」', () => {
    const player = usePlayer()
    player.name = ''
    player.sanitize()
    expect(player.name).toBe('无名散修')
    player.name = 42 as unknown as string
    player.sanitize()
    expect(player.name).toBe('无名散修')
  })
})
