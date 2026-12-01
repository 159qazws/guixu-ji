import { describe, expect, it } from 'vitest'
import {
  MAIL_ATTACH_BIG_MAX, MAIL_ATTACH_MAX_KINDS, MAIL_ATTACH_QTY_MAX,
  attachmentLabel, attachmentName, clampAttachQty, isMailAttachType, isValidAttachId,
  normalizeAttachment, sanitizeAttachments, validateAttachments,
} from './attachments'

describe('邮件附件:类型与 id 白名单', () => {
  it('isMailAttachType 只认四种类型', () => {
    expect(isMailAttachType('currency')).toBe(true)
    expect(isMailAttachType('pill')).toBe(true)
    expect(isMailAttachType('material')).toBe(true)
    expect(isMailAttachType('gem')).toBe(true)
    expect(isMailAttachType('stone')).toBe(false)
    expect(isMailAttachType(1)).toBe(false)
  })

  it('id 白名单复用游戏内既有集合(不含新造 id)', () => {
    expect(isValidAttachId('currency', 'lingshi')).toBe(true)
    expect(isValidAttachId('currency', 'mingsheng')).toBe(true)
    expect(isValidAttachId('currency', 'no_such')).toBe(false)

    expect(isValidAttachId('pill', 'p_juqi')).toBe(true)
    expect(isValidAttachId('pill', 'nope')).toBe(false)

    expect(isValidAttachId('material', 'm_ore_iron')).toBe(true) // MATERIALS 主表
    expect(isValidAttachId('material', 'liuyeqing')).toBe(true) // 灵田药草
    expect(isValidAttachId('material', 'seed_liuyeqing')).toBe(true) // 灵田种子
    expect(isValidAttachId('material', 'no_such')).toBe(false)

    expect(isValidAttachId('gem', 'gem_atk_lvl3')).toBe(true)
    expect(isValidAttachId('gem', 'gem_atk_lvl9')).toBe(false) // 等级越界
    expect(isValidAttachId('gem', 'nope')).toBe(false)
  })
})

describe('邮件附件:数量夹取', () => {
  it('取正整数(向下取整)', () => {
    expect(clampAttachQty('pill', 'p_juqi', 10)).toBe(10)
    expect(clampAttachQty('pill', 'p_juqi', 10.9)).toBe(10)
  })

  it('非法数量回 null', () => {
    expect(clampAttachQty('pill', 'p_juqi', 0)).toBeNull()
    expect(clampAttachQty('pill', 'p_juqi', -1)).toBeNull()
    expect(clampAttachQty('pill', 'p_juqi', Number.NaN)).toBeNull()
    expect(clampAttachQty('pill', 'p_juqi', 'abc')).toBeNull()
  })

  it('大数货币(灵石/名声)上限 1e18,其余夹到 9999', () => {
    expect(clampAttachQty('currency', 'lingshi', 1e19)).toBe(MAIL_ATTACH_BIG_MAX)
    expect(clampAttachQty('currency', 'mingsheng', 1e19)).toBe(MAIL_ATTACH_BIG_MAX)
    expect(clampAttachQty('currency', 'zuanshi', 20000)).toBe(MAIL_ATTACH_QTY_MAX)
    expect(clampAttachQty('pill', 'p_juqi', 20000)).toBe(MAIL_ATTACH_QTY_MAX)
  })
})

describe('邮件附件:归一', () => {
  it('normalizeAttachment:合法回对象,非法回 null', () => {
    expect(normalizeAttachment({ type: 'currency', id: 'lingshi', n: 100 })).toEqual({ type: 'currency', id: 'lingshi', n: 100 })
    expect(normalizeAttachment({ type: 'nope', id: 'lingshi', n: 1 })).toBeNull()
    expect(normalizeAttachment({ type: 'currency', id: 'nope', n: 1 })).toBeNull()
    expect(normalizeAttachment({ type: 'currency', id: 'lingshi', n: 0 })).toBeNull()
    expect(normalizeAttachment(null)).toBeNull()
    expect(normalizeAttachment([1, 2])).toBeNull()
  })

  it('sanitizeAttachments:坏的静默丢弃,并截到种类上限', () => {
    const raw = [
      { type: 'currency', id: 'lingshi', n: 1 },
      { type: 'nope', id: 'x', n: 1 },
      { type: 'pill', id: 'p_juqi', n: 2 },
    ]
    expect(sanitizeAttachments(raw)).toEqual([
      { type: 'currency', id: 'lingshi', n: 1 },
      { type: 'pill', id: 'p_juqi', n: 2 },
    ])
    expect(sanitizeAttachments('not-array')).toEqual([])

    const many = Array.from({ length: MAIL_ATTACH_MAX_KINDS + 5 }, () => ({ type: 'currency', id: 'lingshi', n: 1 }))
    expect(sanitizeAttachments(many).length).toBe(MAIL_ATTACH_MAX_KINDS)
  })

  it('validateAttachments:空/缺省视为无附件;任一坏则整封拒绝', () => {
    expect(validateAttachments(undefined)).toEqual({ ok: true, list: [] })
    expect(validateAttachments(null)).toEqual({ ok: true, list: [] })

    const ok = validateAttachments([{ type: 'currency', id: 'lingshi', n: 5 }])
    expect(ok).toEqual({ ok: true, list: [{ type: 'currency', id: 'lingshi', n: 5 }] })

    expect(validateAttachments('nope').ok).toBe(false)
    expect(validateAttachments([{ type: 'currency', id: 'bad', n: 1 }]).ok).toBe(false)
    expect(validateAttachments([{ type: 'pill', id: 'p_juqi', n: 0 }]).ok).toBe(false)

    const tooMany = Array.from({ length: MAIL_ATTACH_MAX_KINDS + 1 }, () => ({ type: 'currency', id: 'lingshi', n: 1 }))
    expect(validateAttachments(tooMany).ok).toBe(false)
  })
})

describe('邮件附件:展示文案', () => {
  it('各类型都给中文名', () => {
    expect(attachmentName({ type: 'currency', id: 'lingshi', n: 1 })).toBe('灵石')
    expect(attachmentName({ type: 'pill', id: 'p_juqi', n: 1 })).toBe('聚气丹')
    expect(attachmentName({ type: 'material', id: 'm_ore_iron', n: 1 })).toBe('凡铁')
    expect(attachmentName({ type: 'gem', id: 'gem_atk_lvl3', n: 1 })).toBe('破军石·三重')
    // 灵田药草/种子不在 MATERIALS 主表,另走 herbDef/seedDef
    expect(attachmentName({ type: 'material', id: 'liuyeqing', n: 1 })).toBe('柳叶青')
    expect(attachmentName({ type: 'material', id: 'seed_liuyeqing', n: 1 })).toBe('柳叶青种子')
  })

  it('attachmentLabel 拼「名 ×数量」', () => {
    expect(attachmentLabel({ type: 'currency', id: 'lingshi', n: 100 })).toBe('灵石 ×100')
  })
})
