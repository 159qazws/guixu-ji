import { describe, expect, it } from 'vitest'
import { fogStateOf, nextExplored } from './fogOfWar'

// 战争迷雾·纯函数层的锁:
//   · 两态判定:已探索(内容渲染,仍盖雾) / 未探索(纯雾);没有视野半径;
//   · 已探索并集:并入所在格、去重、升序、幂等、不改原数组。

describe('两态判定:已探索 / 未探索', () => {
  it('已探索 → visible;未探索 → unexplored', () => {
    const explored = new Set([1, 3])
    expect(fogStateOf(1, explored)).toBe('visible')
    expect(fogStateOf(2, explored)).toBe('unexplored')
    expect(fogStateOf(3, explored)).toBe('visible')
    expect(fogStateOf(9, explored)).toBe('unexplored')
  })

  it('空集合 → 全未探索', () => {
    const none = new Set<number>()
    expect(fogStateOf(0, none)).toBe('unexplored')
    expect(fogStateOf(5, none)).toBe('unexplored')
  })
})

describe('nextExplored:并入所在格、去重、升序、含 pos', () => {
  it('并入 pos 并排序去重', () => {
    expect(nextExplored([5, 5, 1], 4)).toEqual([1, 4, 5])
  })

  it('剔除负数/非整数脏值', () => {
    const out = nextExplored([-1, 1.5, 2, Number.NaN], 0)
    expect(out).toEqual([0, 2])
  })

  it('幂等:同样入参再算一次结果不变', () => {
    const a = nextExplored([1, 2, 3], 4)
    const b = nextExplored(a, 4)
    expect(b).toEqual(a)
  })

  it('空表从 pos 起', () => {
    expect(nextExplored([], 7)).toEqual([7])
  })

  it('不修改传入的 prev 数组(纯函数)', () => {
    const prev = [1]
    nextExplored(prev, 3)
    expect(prev).toEqual([1])
  })
})
