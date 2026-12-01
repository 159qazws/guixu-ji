import { describe, expect, it } from 'vitest'
import {
  LAMP_RECORD_ENTRIES,
  LAMP_RECORD_INSCRIPTION,
  LAMP_RECORD_TOTAL,
  addLampSeen,
  lampEntryHint,
  lampRecordRows,
  normalizeLampSeen
} from './lampRecord'

describe('灯录 · 数据与收口', () => {
  it('四盏灯，id 唯一，顺序稳定', () => {
    expect(LAMP_RECORD_TOTAL).toBe(4)
    expect(LAMP_RECORD_ENTRIES).toHaveLength(4)
    expect(LAMP_RECORD_ENTRIES.map((e) => e.id)).toEqual(['double', 'snow', 'snow-plus', 'rain'])
    expect(new Set(LAMP_RECORD_ENTRIES.map((e) => e.id)).size).toBe(4)
  })

  it('每盏灯都有两行灯下旧事，纯文字、不带奖励词', () => {
    for (const e of LAMP_RECORD_ENTRIES) {
      expect(e.story).toHaveLength(2)
      for (const line of e.story) {
        expect(line.length).toBeGreaterThan(6)
        for (const word of ['灵石', '土贡', '道韵', '修为', '领取', '奖励']) {
          expect(line).not.toContain(word)
        }
      }
    }
  })

  it('非数组/脏值一律回落空记录', () => {
    expect(normalizeLampSeen(undefined)).toEqual([])
    expect(normalizeLampSeen(null)).toEqual([])
    expect(normalizeLampSeen('snow')).toEqual([])
    expect(normalizeLampSeen({ 0: 'snow' })).toEqual([])
    expect(normalizeLampSeen([1, true, null, {}])).toEqual([])
  })

  it('未知 id 丢弃，重复只留一盏', () => {
    expect(normalizeLampSeen(['bogus', 'snow', 'snow'])).toEqual(['snow'])
    expect(normalizeLampSeen(['snow-plus', 'double', 'snow-plus'])).toEqual(['double', 'snow-plus'])
  })

  it('无论传入顺序，输出按条目顺序稳定', () => {
    expect(normalizeLampSeen(['rain', 'snow-plus', 'snow', 'double'])).toEqual(['double', 'snow', 'snow-plus', 'rain'])
    expect(normalizeLampSeen(['rain', 'bogus'])).toEqual(['rain'])
  })

  it('addLampSeen 只增不改；已有灯重复记不重复', () => {
    expect(addLampSeen([], 'snow')).toEqual(['snow'])
    expect(addLampSeen(['snow'], 'double')).toEqual(['double', 'snow'])
    expect(addLampSeen(['snow'], 'snow')).toEqual(['snow'])
    expect(addLampSeen('bad', 'snow-plus')).toEqual(['snow-plus'])
  })

  it('lampRecordRows 按记录标记点亮，未记录给念想文案', () => {
    const rows = lampRecordRows(['snow'])
    expect(rows).toHaveLength(4)
    expect(rows.find((r) => r.id === 'snow')).toMatchObject({ lit: true })
    expect(rows.find((r) => r.id === 'double')).toMatchObject({ lit: false })
    expect(rows.find((r) => r.id === 'double')!.hint).toContain('渡口灯')
    expect(rows.find((r) => r.id === 'snow')!.lore).toContain('雪')
    expect(rows.find((r) => r.id === 'rain')!.hint).toContain('檐水')
  })

  it('合灯题记有标题、两行正文与脚注，且只讲灯不讲奖励', () => {
    expect(LAMP_RECORD_INSCRIPTION.title).toBe('合灯')
    expect(LAMP_RECORD_INSCRIPTION.lines).toHaveLength(2)
    const text = [...LAMP_RECORD_INSCRIPTION.lines, LAMP_RECORD_INSCRIPTION.foot].join('')
    expect(text).toContain('驿道')
    expect(text).toContain('渡口')
    expect(text).toContain('雪')
    expect(text).toContain('雨里的灯')
    for (const word of ['灵石', '土贡', '道韵', '修为', '领取', '奖励']) {
      expect(text).not.toContain(word)
    }
  })

  it('题记只在全部灯盏亮时有意义：3/4 不该算合灯', () => {
    expect(normalizeLampSeen(['double', 'snow', 'snow-plus']).length).toBeLessThan(LAMP_RECORD_TOTAL)
    expect(normalizeLampSeen(['double', 'snow', 'snow-plus', 'rain']).length).toBe(LAMP_RECORD_TOTAL)
  })

  it('每盏灯都有 2～4 字短称，入口提示不靠长名', () => {
    for (const e of LAMP_RECORD_ENTRIES) {
      expect(e.night.length).toBeGreaterThanOrEqual(2)
      expect(e.night.length).toBeLessThanOrEqual(4)
    }
    expect(new Set(LAMP_RECORD_ENTRIES.map((e) => e.night)).size).toBe(LAMP_RECORD_TOTAL)
    expect(lampEntryHint([])).toContain('一盏未点')
  })

  it('入口那句随记录说清还差哪一夜：空、缺三、缺一、齐', () => {
    expect(lampEntryHint([])).toContain('一盏未点')
    expect(lampEntryHint(['double'])).toContain('1/4')
    expect(lampEntryHint(['double'])).toContain('「雪灯」')
    expect(lampEntryHint(['double'])).toContain('「风雪灯」')
    expect(lampEntryHint(['double'])).toContain('「雨灯」')
    const three = lampEntryHint(['double', 'snow', 'snow-plus'])
    expect(three).toContain('3/4')
    expect(three).toContain('只差「雨灯」')
    expect(three).not.toContain('雪灯')
    expect(lampEntryHint(['double', 'snow', 'snow-plus', 'rain'])).toContain('都点过了')
    // 脏值不影响口径
    expect(lampEntryHint(['nope', null, 'snow'])).toContain('1/4')
  })
})
