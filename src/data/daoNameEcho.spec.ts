import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { daoNameEcho, daoNameEchoText, daoNameMods, daoNameModText } from './daoName'

const ROOT = process.cwd()

// 道号与道途呼应(ROADMAP §4.3 第二维度):
// 道号含所择道途的印记字时,额外给该道途主题的一维小利。
// 没择道途、或名号不含印记字,这一维就是 0 —— 不是人人都拿得到。

describe('道号呼应:判定', () => {
  it('名号含剑途印记字「剑」时,给剑途呼应', () => {
    const mods = daoNameEcho('剑心道人', 'sword')
    expect(mods.critRate).toBeGreaterThan(0)
  })

  it('名号含寿途印记字「寿」时,给寿途呼应', () => {
    const mods = daoNameEcho('守寿真人', 'longevity')
    expect(mods.hpPct).toBeGreaterThan(0)
  })

  it('名号含机途印记字「机」时,给机途呼应', () => {
    const mods = daoNameEcho('天机散人', 'fate')
    expect(mods.dodgeRate).toBeGreaterThan(0)
  })

  it('名号含杀途印记字「杀」时,给杀途呼应', () => {
    const mods = daoNameEcho('杀伐果断', 'slaughter')
    expect(mods.damageBonus).toBeGreaterThan(0)
  })

  it('名号不含印记字时,无呼应', () => {
    expect(daoNameEcho('归墟散人', 'sword')).toEqual({})
    expect(daoNameEcho('守念道人', 'longevity')).toEqual({})
  })

  it('未择道途时,无呼应', () => {
    expect(daoNameEcho('剑心道人', null)).toEqual({})
    expect(daoNameEcho('剑心道人', undefined)).toEqual({})
  })

  it('名号含印记字但择了别的道途,无呼应', () => {
    // 名号含「剑」但择了寿途 —— 不呼应
    expect(daoNameEcho('剑心道人', 'longevity')).toEqual({})
  })
})

describe('道号呼应:文字说明', () => {
  it('有呼应时返回「X途呼应:Y」', () => {
    const text = daoNameEchoText('剑心道人', 'sword')
    expect(text).toContain('剑道呼应')
    expect(text).toContain('会心')
  })

  it('无呼应时返回空串', () => {
    expect(daoNameEchoText('归墟散人', 'sword')).toBe('')
    expect(daoNameEchoText('剑心道人', null)).toBe('')
  })
})

describe('道号呼应:并入 daoNameMods', () => {
  it('有呼应时,daoNameMods 同时给基础三维 + 呼应第四维', () => {
    const mods = daoNameMods('剑心道人', 'sword')
    // 基础三维
    expect(mods.attackPct).toBeGreaterThan(0)
    expect(mods.defensePct).toBeGreaterThan(0)
    expect(mods.luck).toBeGreaterThan(0)
    // 呼应第四维
    expect(mods.critRate).toBeGreaterThan(0)
  })

  it('无呼应时,daoNameMods 只给基础三维', () => {
    const mods = daoNameMods('归墟散人', 'sword')
    expect(mods.attackPct).toBeGreaterThan(0)
    expect(mods.critRate).toBeUndefined()
  })

  it('未择道途时,daoNameMods 只给基础三维', () => {
    const mods = daoNameMods('剑心道人', null)
    expect(mods.attackPct).toBeGreaterThan(0)
    expect(mods.critRate).toBeUndefined()
  })
})

describe('道号呼应:daoNameModText', () => {
  it('有呼应时,文字说明含「道途呼应」', () => {
    const text = daoNameModText('剑心道人', 'sword')
    expect(text).toContain('剑道呼应')
  })

  it('无呼应时,文字说明不含「道途呼应」', () => {
    const text = daoNameModText('归墟散人', 'sword')
    expect(text).not.toContain('道途呼应')
  })
})

describe('道号呼应:接线审计(漏一个即红灯)', () => {
  it('player 面板真的把道途 id 传进 daoNameMods', () => {
    const src = readFileSync(join(ROOT, 'src', 'stores', 'player.ts'), 'utf8')
    expect(src).toContain('daoNameMods(daoName.value, daoPathIdProvider())')
    expect(src).toContain('registerDaoPathIdProvider')
  })

  it('endgame 真的注册道途 id provider(单向注入)', () => {
    const src = readFileSync(join(ROOT, 'src', 'stores', 'endgame.ts'), 'utf8')
    expect(src).toContain('registerDaoPathIdProvider(() => daoPath.value)')
  })

  it('TitlesTab 真的按道途显示呼应', () => {
    const src = readFileSync(join(ROOT, 'src', 'views', 'character', 'TitlesTab.vue'), 'utf8')
    expect(src).toContain('daoNameModText(player.daoName, endgame.daoPath)')
  })
})
