import { describe, expect, it } from 'vitest'
import {
  MAILBOX_CAP, MAIL_BODY_MAX, MAIL_TITLE_MAX,
  appendMail, claimMail, isExpired, mergeMailboxes, newMail, sanitizeMailbox, sanitizeMailItem, unreadMailCount,
  type MailItem,
} from './mailbox'

const NOW = 1_700_000_000_000

function mail(over: Partial<MailItem> = {}): MailItem {
  return {
    id: 'm1', title: '标题', body: '', attachments: [], createdAt: NOW,
    expiresAt: null, claimed: false, claimedAt: null, ...over,
  }
}

describe('newMail:后台发文校验', () => {
  it('空标题整封拒绝', () => {
    expect(newMail({ title: '   ' }, { now: NOW, id: 'x' }).ok).toBe(false)
    expect(newMail({}, { now: NOW, id: 'x' }).ok).toBe(false)
  })

  it('标题与正文按上限截断,id 由调用方注入', () => {
    const r = newMail({ title: 'a'.repeat(MAIL_TITLE_MAX + 10), body: 'b'.repeat(MAIL_BODY_MAX + 10) }, { now: NOW, id: 'm_fixed' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.mail.id).toBe('m_fixed')
    expect(r.mail.title.length).toBe(MAIL_TITLE_MAX)
    expect(r.mail.body.length).toBe(MAIL_BODY_MAX)
    expect(r.mail.createdAt).toBe(NOW)
    expect(r.mail.claimed).toBe(false)
    expect(r.mail.expiresAt).toBeNull()
  })

  it('坏附件整封拒绝;expiresAt 非数按「不过期」处理', () => {
    expect(newMail({ title: 'x', attachments: [{ type: 'nope', id: 'y', n: 1 }] }, { now: NOW, id: 'i' }).ok).toBe(false)

    const r = newMail({ title: 'x', expiresAt: 'soon' }, { now: NOW, id: 'i' })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.mail.expiresAt).toBeNull()
  })
})

describe('归一:sanitizeMailItem / sanitizeMailbox', () => {
  it('缺 id 整封丢弃;缺标题兜底', () => {
    expect(sanitizeMailItem({ title: 'x' }, NOW)).toBeNull()
    const m = sanitizeMailItem({ id: 'a' }, NOW)
    expect(m?.title).toBe('（无标题）')
    expect(m?.attachments).toEqual([])
  })

  it('坏附件逐条丢弃,不让整封读不出', () => {
    const m = sanitizeMailItem({ id: 'a', title: 't', attachments: [{ type: 'currency', id: 'bad', n: 1 }, { type: 'pill', id: 'p_juqi', n: 2 }] }, NOW)
    expect(m?.attachments).toEqual([{ type: 'pill', id: 'p_juqi', n: 2 }])
  })

  it('丢过期、按 id 去重、按 createdAt 倒序', () => {
    const raw = [
      { id: 'a', title: 'A', createdAt: 100 },
      { id: 'b', title: 'B', createdAt: 300 },
      { id: 'a', title: 'A2', createdAt: 100 }, // 重复 id
      { id: 'c', title: 'C', createdAt: 200, expiresAt: NOW - 1 }, // 已过期
    ]
    const out = sanitizeMailbox(raw, NOW)
    expect(out.map((m) => m.id)).toEqual(['b', 'a'])
  })

  it('兼容 { mails } 包装与非法入参', () => {
    expect(sanitizeMailbox({ mails: [{ id: 'a', title: 'A' }] }, NOW).length).toBe(1)
    expect(sanitizeMailbox(null, NOW)).toEqual([])
    expect(sanitizeMailbox('nope', NOW)).toEqual([])
  })

  it('超容:先从最旧一端丢已领取的,新信留住', () => {
    const list = Array.from({ length: MAILBOX_CAP + 5 }, (_, i) => ({
      id: `m${i}`, title: 't', createdAt: i, claimed: i < 10, // 最旧 10 封已领取
    }))
    const out = sanitizeMailbox(list, NOW)
    expect(out.length).toBe(MAILBOX_CAP)
    // 已领取的最旧几封被优先挤掉
    expect(out.find((m) => m.id === 'm0')).toBeUndefined()
    // 最新的那封一定在
    expect(out.find((m) => m.id === `m${MAILBOX_CAP + 4}`)).toBeTruthy()
  })
})

describe('appendMail:并信去重置顶', () => {
  it('同 id 替换,新信排最前', () => {
    const cur = [mail({ id: 'a' }), mail({ id: 'b' })]
    const out = appendMail(cur, mail({ id: 'b', title: '新B' }))
    expect(out.map((m) => m.id)).toEqual(['b', 'a'])
    expect(out[0].title).toBe('新B')
  })
})

describe('mergeMailboxes:本地信 + 云端信合并', () => {
  it('按 id 去重、新在前', () => {
    const local = [mail({ id: 'L', createdAt: 100 })]
    const server = [mail({ id: 'S', createdAt: 300 }), mail({ id: 'L', createdAt: 100, title: '云端同名' })]
    const out = mergeMailboxes(local, server)
    expect(out.map((m) => m.id)).toEqual(['S', 'L'])
    expect(out.length).toBe(2)
  })

  it('空的两侧合并回空表(单机无云端信时也不炸)', () => {
    expect(mergeMailboxes([], [])).toEqual([])
  })
})

describe('claimMail:领取幂等', () => {
  it('找不到回 ok:false', () => {
    expect(claimMail([mail({ id: 'a' })], 'zzz', NOW).ok).toBe(false)
  })

  it('首次标记已领取并记时刻', () => {
    const r = claimMail([mail({ id: 'a' })], 'a', NOW + 5)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.already).toBe(false)
    expect(r.mail.claimed).toBe(true)
    expect(r.mail.claimedAt).toBe(NOW + 5)
  })

  it('重复领取回 already=true 且数组原样不动', () => {
    const cur = [mail({ id: 'a', claimed: true, claimedAt: 1 })]
    const r = claimMail(cur, 'a', NOW)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.already).toBe(true)
    expect(r.mails).toBe(cur)
  })
})

describe('isExpired / unreadMailCount', () => {
  it('expiresAt 为 null 永不过期', () => {
    expect(isExpired({ expiresAt: null }, NOW)).toBe(false)
    expect(isExpired({ expiresAt: NOW }, NOW)).toBe(true)
    expect(isExpired({ expiresAt: NOW + 1 }, NOW)).toBe(false)
  })

  it('未读 = 未领取且未过期', () => {
    const list = [
      mail({ id: 'a' }),
      mail({ id: 'b', claimed: true, claimedAt: 1 }),
      mail({ id: 'c', expiresAt: NOW - 1 }),
    ]
    expect(unreadMailCount(list, NOW)).toBe(1)
  })
})
