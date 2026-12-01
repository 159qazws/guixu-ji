import { beforeEach, describe, expect, it } from 'vitest'
import type { RandomService } from '@/utils/random'
import { freshStores } from '@/utils/test-setup'
import { useCultivation } from '@/stores/cultivation'
import { gongfaDef } from '@/data/gongfa'
import { trialObtainable } from '@/data/gongfaSource'
import {
  grantGongfa, grantSecretGongfa, grantTribulationGongfa, grantTrialGongfa, tribulationGongfaPreview
} from './gongfaGain'

// 功法落账:掷到只是「看见了」,学进去才算「拿到了」。
// 四种出口服务四条来路:loot / event 直接走 grantGongfa,trial 的远征/渡劫/秘境各自调用。

function alwaysRng(): RandomService {
  return {
    next: () => 0,
    chance: () => true,
    float: (lo) => lo,
    int: (lo) => lo,
    pick: (arr) => arr[0],
    weighted: (arr) => arr[0]
  }
}

describe('功法落账', () => {
  beforeEach(() => freshStores())

  it('习得一部:返回名号,并真的进了已学表', () => {
    const got = grantGongfa('gf_duanchao')
    expect(got).toEqual({ id: 'gf_duanchao', name: gongfaDef('gf_duanchao')!.name })
    expect(useCultivation().learned['gf_duanchao']).toBe(1)
  })

  it('重复习得同一部返回 null(不重复通报)', () => {
    expect(grantGongfa('gf_duanchao')).not.toBeNull()
    expect(grantGongfa('gf_duanchao')).toBeNull()
  })

  it('不存在的功法 id 返回 null,不污染已学表', () => {
    expect(grantGongfa('gf_不存在')).toBeNull()
    expect(Object.keys(useCultivation().learned)).toHaveLength(0)
  })

  it('试炼出口:掷到即学,返回其名号', () => {
    const name = grantTrialGongfa('expedition', 11, alwaysRng())
    expect(name).toBeTruthy()
    expect(Object.keys(useCultivation().learned).length).toBe(1)
  })

  it('试炼出口:境界不够则什么也不发', () => {
    expect(grantTrialGongfa('expedition', 0, alwaysRng())).toBeUndefined()
    expect(Object.keys(useCultivation().learned)).toHaveLength(0)
  })

  it('渡劫出口:确定性发放,拿完即止(境界只升不降,走概率会永久错过)', () => {
    const pool = trialObtainable('tribulation', 11).map((g) => g.name)
    expect(pool.length).toBeGreaterThanOrEqual(2)
    expect(grantTribulationGongfa(11)).toBe(pool[0])
    expect(grantTribulationGongfa(11)).toBe(pool[1])
    expect(grantTribulationGongfa(11)).toBeUndefined()
  })

  it('秘境出口:通关一次即得,拿完即止', () => {
    const pool = trialObtainable('secret', 11).map((g) => g.name)
    expect(pool.length).toBeGreaterThan(0)
    expect(grantSecretGongfa(11)).toBe(pool[0])
    expect(grantSecretGongfa(11)).toBeUndefined()
  })

  it('渡劫功法预告:与渡完所得逐字一致(界面预告的《X》就是真会拾得的那部)', () => {
    freshStores()
    const preview = tribulationGongfaPreview(11)
    expect(preview).toBeTruthy()
    expect(preview!.name).toBe(trialObtainable('tribulation', 11)[0].name)
    // 兑现:预告的那部正是 grantTribulationGongfa 返回的
    expect(grantTribulationGongfa(11)).toBe(preview!.name)
  })

  it('渡劫功法预告:拿完即无 —— 已尽得时不再预告', () => {
    freshStores()
    const pool = trialObtainable('tribulation', 11)
    for (const g of pool) grantGongfa(g.id)
    expect(tribulationGongfaPreview(11)).toBeUndefined()
  })
})
