import { describe, expect, it } from 'vitest'
import type { EquipSlot, EquipmentInstance } from '@/types'
import {
  HUNYUAN_CRYSTAL_ID, SIGN_CRYSTAL_FROM_RANK, SIGN_LEVEL_MODS, SIGN_MAX_LEVEL, SIGN_REQUIRE_RANK,
  SIGN_TEXT_MAX_LEN, signTributeOffer, signTributeOffers
} from '@/data/sign'
import {
  canSign, cleanSignText, crystalsFromSalvage, levelUp, makeSign, sanitizeInscription, sanitizeSign,
  signBaseMods, signMaxed, signModsOfItems
} from './signService'

// 签名(§5.5)纯函数层:仙品专属、等级 0→+30、永久绑定单件。
// 铁律各有一处实现,这里逐条守。

function gear(uid: string, slot: EquipSlot, over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid, templateId: `${slot}_t5`, qualityRank: 5,
    attack: 1, defense: 1, maxHp: 1, speed: 0, affixes: [], createdAt: 0, ...over
  }
}

describe('签名文字清洗', () => {
  it('去空白、折叠空格、超长截断', () => {
    expect(cleanSignText('  无名剑客  ')).toBe('无名剑客')
    expect(cleanSignText('a\t\n b')).toBe('a b')
    expect(cleanSignText('一二三四五六七八九十')).toBe('一二三四五六七八')
    expect(cleanSignText('一二三四五六七八九十').length).toBe(SIGN_TEXT_MAX_LEN)
  })

  it('空文字回落默认「无名」', () => {
    expect(cleanSignText('')).toBe('无名')
    expect(cleanSignText('   ')).toBe('无名')
  })
})

describe('签名创建与升阶', () => {
  it('创建即 level 1,文字已清洗', () => {
    const s = makeSign('  甲  ')
    expect(s.text).toBe('甲')
    expect(s.level).toBe(1)
  })

  it('升阶每级 +1,封顶 SIGN_MAX_LEVEL', () => {
    let s = makeSign('剑')
    for (let i = 0; i < 100; i++) s = levelUp(s)
    expect(s.level).toBe(SIGN_MAX_LEVEL)
    expect(signMaxed(s)).toBe(true)
    expect(signMaxed(makeSign('剑'))).toBe(false)
    expect(signMaxed(undefined)).toBe(false)
  })

  it('升阶不改签名文字(一经添加不可修改)', () => {
    const s = levelUp(levelUp(makeSign('归墟')))
    expect(s.text).toBe('归墟')
  })
})

describe('器铭(仅签名门土贡)', () => {
  const signInscription = { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }

  it('全 42 条土贡里只有东头混元天晶可作器铭', () => {
    const offers = signTributeOffers()
    expect(offers).toHaveLength(1)
    expect(offers[0]).toMatchObject({
      regionId: 'r_dongtou',
      regionName: '东头',
      materialId: HUNYUAN_CRYSTAL_ID,
      materialName: '混元天晶'
    })
    expect(signTributeOffer('r_dongtou')).toEqual(offers[0])
    expect(signTributeOffer('r_qingyun')).toBeUndefined()
  })

  it('合法器铭随签名创建;不是签名门土贡则只丢器铭,不拦落签', () => {
    const withInscription = makeSign('甲', signInscription)
    expect(withInscription.inscription).toEqual(signInscription)
    expect(sanitizeInscription(signInscription)).toEqual(signInscription)

    const wrongMaterial = makeSign('乙', { regionId: 'r_dongtou', materialId: 'm_ore_star' })
    expect(wrongMaterial.inscription).toBeUndefined()
    const wrongRegion = makeSign('丙', { regionId: 'r_qingyun', materialId: HUNYUAN_CRYSTAL_ID })
    expect(wrongRegion.inscription).toBeUndefined()
    expect(wrongRegion.text).toBe('丙')
    expect(wrongRegion.level).toBe(1)
  })

  it('升阶保留器铭,正文与等级照旧前进', () => {
    const s = levelUp(makeSign('剑', signInscription))
    expect(s.level).toBe(2)
    expect(s.text).toBe('剑')
    expect(s.inscription).toEqual(signInscription)
  })

  it('坏档只清洗器铭,合法签名仍保留', () => {
    const kept = sanitizeSign({ text: '剑', level: 3, inscription: signInscription })!
    expect(kept.inscription).toEqual(signInscription)
    const dropped = sanitizeSign({ text: '剑', level: 3, inscription: { regionId: 'r_qingyun', materialId: HUNYUAN_CRYSTAL_ID } })!
    expect(dropped).toEqual({ text: '剑', level: 3 })
    expect(sanitizeInscription('x')).toBeUndefined()
  })
})

describe('签名资格(仅仙品)', () => {
  it('仙品(rank5)且尚无签名才可落签', () => {
    expect(canSign(gear('a', 'weapon', { qualityRank: SIGN_REQUIRE_RANK }))).toBe(true)
    expect(canSign(gear('b', 'weapon', { qualityRank: 4 }))).toBe(false)
    expect(canSign(gear('c', 'weapon', { qualityRank: 3 }))).toBe(false)
  })

  it('已有签名者不可再签(不可改不可删)', () => {
    expect(canSign(gear('d', 'weapon', { sign: makeSign('旧') }))).toBe(false)
  })
})

describe('签名属性(等级 × 固定值)', () => {
  it('每级三维各 +1%,零级为空', () => {
    const lvl10 = signBaseMods({ text: 'x', level: 10 })
    expect(lvl10.attackPct).toBeCloseTo(0.1, 6)
    expect(lvl10.defensePct).toBeCloseTo(0.1, 6)
    expect(lvl10.hpPct).toBeCloseTo(0.1, 6)
    expect(SIGN_LEVEL_MODS.attackPct).toBeCloseTo(0.01, 6)
  })

  it('等级夹回 [0, SIGN_MAX_LEVEL]', () => {
    expect(signBaseMods({ text: 'x', level: 999 }).attackPct).toBeCloseTo(SIGN_MAX_LEVEL * 0.01, 6)
    expect(signBaseMods({ text: 'x', level: -5 }).attackPct).toBeCloseTo(0, 6)
  })

  it('铭纹倍率在基础值上等比放大,零级/坏值恒为 ×1', () => {
    expect(signBaseMods({ text: 'x', level: 10 }, 2).attackPct).toBeCloseTo(0.2, 6)
    expect(signBaseMods({ text: 'x', level: 10 }, 1).attackPct).toBeCloseTo(0.1, 6)
    expect(signBaseMods({ text: 'x', level: 10 }, 0).attackPct).toBeCloseTo(0.1, 6)
    expect(signBaseMods({ text: 'x', level: 10 }, NaN).attackPct).toBeCloseTo(0.1, 6)
  })

  it('多件签名并入同一出口求和;无签名件不贡献', () => {
    const a = gear('a', 'weapon', { sign: { text: '甲', level: 5 } })
    const b = gear('b', 'robe', { sign: { text: '乙', level: 5 } })
    expect(signModsOfItems([a, b]).attackPct).toBeCloseTo(0.1, 6)
    expect(signModsOfItems([gear('c', 'robe')])).toEqual({})
    expect(signModsOfItems([])).toEqual({})
  })
})

describe('分解产混元天晶', () => {
  it('仅极品(rank4)给 1 颗;仙品(rank5)与上品(rank3)不给', () => {
    expect(SIGN_CRYSTAL_FROM_RANK).toBe(4)
    expect(crystalsFromSalvage(gear('a', 'weapon', { qualityRank: 4 }))).toBe(1)
    expect(crystalsFromSalvage(gear('b', 'weapon', { qualityRank: 5 }))).toBe(0)
    expect(crystalsFromSalvage(gear('c', 'weapon', { qualityRank: 3 }))).toBe(0)
  })
})

describe('sanitizeSign 坏档自愈', () => {
  it('洗不动则抹掉(不连累整件)', () => {
    expect(sanitizeSign(null)).toBeUndefined()
    expect(sanitizeSign('x')).toBeUndefined()
    expect(sanitizeSign({ kind: 'equip', tier: 1 })).toBeUndefined() // 旧模型结构,一律丢弃
    expect(sanitizeSign({ text: 'ok' })).toBeUndefined() // 缺 level
  })

  it('合法结构归一:等级裁剪夹回、文字清洗', () => {
    const hi = sanitizeSign({ text: '  剑  ', level: 99.7 })!
    expect(hi.level).toBe(SIGN_MAX_LEVEL)
    expect(hi.text).toBe('剑')
    const lo = sanitizeSign({ text: '', level: -4 })!
    expect(lo.level).toBe(1)
    expect(lo.text).toBe('无名')
  })
})
