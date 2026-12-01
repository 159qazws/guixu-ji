import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { MAX_MAJOR } from '@/data/realms'
import { REGIONS } from '@/data/regions'
import { enemyDef } from '@/data/enemies'
import { SECRET_REALMS } from '@/data/secretRealms'
import { COMPANION_CHAINS } from '@/data/companionLore'
import { artOf } from '@/data/art'
import { lorePoolOf } from '@/data/regionLore'
import { availableRealms } from './secretRealm'
import { pendingChainStages } from './eventEngine'
import { canEnter } from './exploration'
import { sideGateOf, sideRegions, unlockSideRegions } from './sideQuest'

/**
 * 内容可达性守卫(「是否真的接进游戏」)。
 *
 * 表里写满了一条内容,不等于玩家碰得到它。常见断点有三种,而且都不报错:
 *   ① 门槛写在自己的境界上限之外 —— 一辈子到不了的秘境;
 *   ② 解锁条件写了却没人调用解锁函数 —— 关卡永远灰着;
 *   ③ 开门条件传了空集合 —— 事件永远不进池子。
 *
 * 这里逐个模拟「玩家到了那个节点」,只断言**玩家视角能不能碰到**。
 * 数据本身的合法性由各自的 spec 管;本文件只管「接没接上」。
 */

beforeEach(() => { freshStores() })

describe('可达性:秘境', () => {
  it('12 座秘境在各自门槛处都出现在可进列表里,且门槛没有越过此界', () => {
    for (const d of SECRET_REALMS) {
      expect(d.minMajor, `「${d.name}」门槛 ${d.minMajor} 越过此界上限 ${MAX_MAJOR}`).toBeLessThanOrEqual(MAX_MAJOR)
      const list = availableRealms(d.minMajor).map((r) => r.id)
      expect(list, `「${d.name}」已到门槛却不进列表`).toContain(d.id)
    }
  })

  it('差一境时不该提前出现(否则门槛只是装饰)', () => {
    for (const d of SECRET_REALMS) {
      if (d.minMajor === 0) continue
      const list = availableRealms(d.minMajor - 1).map((r) => r.id)
      expect(list, `「${d.name}」门槛未到就已开放`).not.toContain(d.id)
    }
  })
})

describe('可达性:支线关', () => {
  it('12 张支线在门票关通关后都能解锁,且解锁后准入判定为通过', () => {
    for (const s of sideRegions()) {
      freshStores()
      const gate = sideGateOf(s)
      expect(gate, `「${s.name}」没有门票关`).toBeTruthy()
      const adv = useAdventure()
      adv.cleared.push(gate!.id)
      adv.session = null
      const got = unlockSideRegions(gate!.id, true)
      expect(got.map((r) => r.id), `「${s.name}」门票已通却没被解开`).toContain(s.id)
      const player = usePlayer()
      player.major = s.minMajor
      const verdict = canEnter(s)
      expect(verdict.ok, `「${s.name}」解锁了却进不去:${verdict.reason}`).toBe(true)
    }
  })

  it('门票未通时解锁函数不会提前解开它', () => {
    for (const s of sideRegions()) {
      freshStores()
      const gate = sideGateOf(s)
      unlockSideRegions(gate!.id === 'r_qingyun' ? 'r_guixu' : 'nonexistent', true)
      expect(useAdventure().unlocked, `「${s.name}」门票未通就被开了`).not.toContain(s.id)
    }
  })
})

describe('可达性:同游者个人线', () => {
  it('12 条个人线在已相遇时进待走池,未相遇时绝不冒出来', () => {
    for (const c of COMPANION_CHAINS) {
      const first = c.stages[0]
      const open = pendingChainStages(MAX_MAJOR, {}, [c.companion]).map((e) => e.id)
      expect(open, `「${c.name}」已相遇却不进待走池`).toContain(first)
      const closed = pendingChainStages(MAX_MAJOR, {}, []).map((e) => e.id)
      expect(closed, `「${c.name}」未相遇的人凭空开讲`).not.toContain(first)
    }
  })
})

describe('可达性:异闻格', () => {
  it('27 张关的异闻池都非空(主线 10 条 / 支线 5 条)', () => {
    for (const r of REGIONS) {
      const n = lorePoolOf(r.id).length
      expect(n, `「${r.name}」异闻只有 ${n} 条`).toBe(r.side ? 5 : 10)
    }
  })
})

describe('可达性:支线素材与首领', () => {
  it('12 张支线都能取到背景、都能挂上一个带阶段的真实首领,且首领有立绘', () => {
    for (const s of sideRegions()) {
      expect(artOf('region', s.id), `「${s.name}」取不到背景`).toBeTruthy()
      expect(s.boss, `「${s.name}」没挂首领`).toBeTruthy()
      const boss = enemyDef(s.boss!)
      expect(boss, `「${s.name}」的首领 ${s.boss} 不在敌表里`).toBeTruthy()
      expect(boss!.isBoss, `「${s.name}」挂的不是首领`).toBe(true)
      expect((boss!.phases ?? []).length, `「${s.name}」的首领没有阶段`).toBeGreaterThan(0)
      expect(artOf('enemy', s.boss!), `「${s.name}」的首领取不到立绘`).toBeTruthy()
    }
  })
})
