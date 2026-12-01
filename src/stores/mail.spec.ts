import { afterEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { createMockProvider } from '@/core/cloud/mockProvider'
import { setCloudProvider } from '@/core/cloud'
import { gnValue } from '@/utils/gnum'
import { useCloud } from './cloud'
import { useCompanions } from './companions'
import { useInventory } from './inventory'
import { useMail } from './mail'
import { usePlayer } from './player'
import { useResources } from './resources'

// 邮件 store:拉取 + 领取发奖 + 换号清空。
// 走真实 mock provider(与服务端同一份纯逻辑),奖励发进真实各 store ——
// 这样「附件 id 白名单 → 各 store 出口」这条缝才有用例钉住。

const NOW = 1_700_000_000_000
const MOCK_DB_KEY = 'guixu-mock-cloud'

function mailOf(over: Record<string, unknown> = {}) {
  return { id: 'm1', title: '补偿', body: '', attachments: [], createdAt: NOW, expiresAt: null, claimed: false, claimedAt: null, ...over }
}

/** 往 mock 服务端库里塞信(模拟运营后台投递) */
function seedMails(userId: string, mails: unknown[]) {
  const raw = localStorage.getItem(MOCK_DB_KEY) ?? '{"users":{},"deviceIndex":{},"taps":{}}'
  const db = JSON.parse(raw) as { users: Record<string, { mails?: unknown[] }> }
  if (!db.users[userId]) throw new Error('mock 库里没有这个账号')
  db.users[userId].mails = mails
  localStorage.setItem(MOCK_DB_KEY, JSON.stringify(db))
}

/** 建一套「已登录 + 云已开」的环境,并回该账号 */
async function loginAs(deviceId: string) {
  const provider = createMockProvider(() => NOW)
  setCloudProvider(provider)
  const auth = await provider.guestLogin(deviceId)
  const cloud = useCloud()
  cloud.enabled = true
  cloud.session = { token: auth.sessionToken, userId: auth.userId, kind: 'guest', profile: auth.profile }
  return auth
}

afterEach(() => setCloudProvider(null))

describe('邮件:拉取前的闸门', () => {
  it('云未开 / 未登录时不发网络请求,只回报原因', async () => {
    freshStores()
    const mail = useMail()
    // 未开云
    expect((await mail.refresh()).reason).toBe('云功能未开启')

    // 开云但未登录
    useCloud().enabled = true
    expect((await mail.refresh()).reason).toBe('尚未登录')
    expect(mail.mails).toEqual([])
  })
})

describe('邮件:拉取与未读计数', () => {
  it('拉到服务端的信,未读 = 未领取数', async () => {
    freshStores()
    const auth = await loginAs('mail-refresh-dev')
    seedMails(auth.userId, [mailOf({ id: 'm1', title: 'A' }), mailOf({ id: 'm2', title: 'B', claimed: true, claimedAt: NOW })])

    const mail = useMail()
    const r = await mail.refresh()
    expect(r.ok).toBe(true)
    expect(mail.mails.map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(mail.unread).toBe(1)
    expect(mail.ownerId).toBe(auth.userId)
  })
})

describe('邮件:领取发奖', () => {
  it('附件按类型入各 store,领取后未读归零,重复领取被拒', async () => {
    freshStores()
    const auth = await loginAs('mail-claim-dev')
    seedMails(auth.userId, [
      mailOf({
        id: 'm1',
        title: '补偿',
        attachments: [
          { type: 'currency', id: 'lingshi', n: 1000 },
          { type: 'pill', id: 'p_juqi', n: 2 },
          { type: 'material', id: 'm_ore_iron', n: 3 },
          { type: 'gem', id: 'gem_atk_lvl3', n: 1 },
        ],
      }),
    ])

    const mail = useMail()
    const res = useResources()
    const inv = useInventory()
    const before = gnValue(res.spiritStone)

    await mail.refresh()
    const claimed = await mail.claim('m1')
    expect(claimed.ok).toBe(true)
    expect(claimed.granted).toEqual(['灵石 ×1000', '聚气丹 ×2', '凡铁 ×3', '破军石·三重 ×1'])

    expect(gnValue(res.spiritStone)).toBe(before + 1000)
    expect(inv.pills.p_juqi).toBe(2)
    expect(inv.materials.m_ore_iron).toBe(3)
    expect(inv.gems.gem_atk_lvl3).toBe(1)
    expect(mail.unread).toBe(0)

    // 再领一次:本地已标记,直接拒(不重复发奖)
    const again = await mail.claim('m1')
    expect(again.ok).toBe(false)
    expect(gnValue(res.spiritStone)).toBe(before + 1000)
  })

  it('世界 BOSS 奖励附件:人物卡 / 道侣灵魂 / 装备(按品质阶现生成)入账', async () => {
    freshStores()
    const auth = await loginAs('mail-wb-dev')
    seedMails(auth.userId, [
      mailOf({
        id: 'wb',
        attachments: [
          { type: 'card', id: '中品', n: 3 },
          { type: 'soul', id: 'd_jingwei', n: 1 },
          { type: 'equip', id: '5', n: 1 },
        ],
      }),
    ])

    const mail = useMail()
    const comp = useCompanions()
    const inv = useInventory()
    await mail.refresh()
    const r = await mail.claim('wb')
    expect(r.ok).toBe(true)
    expect(comp.cardCountOf('中品')).toBe(3)
    expect(comp.soulCountOf('d_jingwei')).toBe(1)
    expect(inv.items.length).toBe(1)
    expect(inv.items[0].qualityRank).toBe(5)
  })

  it('修为附件的例外:走 player.exp,不落 wallet 死账本', async () => {
    freshStores()
    const auth = await loginAs('mail-xiuwei-dev')
    seedMails(auth.userId, [mailOf({ id: 'm1', attachments: [{ type: 'currency', id: 'xiuwei', n: 500 }] })])

    const mail = useMail()
    const player = usePlayer()
    const res = useResources()
    await mail.refresh()
    await mail.claim('m1')

    expect(gnValue(player.exp)).toBe(500)
    expect(res.wallet.xiuwei ?? 0).toBe(0)
  })

  it('领取不存在的邮件 / 未登录时领取 => 拒', async () => {
    freshStores()
    const mail = useMail()
    expect((await mail.claim('nope')).ok).toBe(false)
  })
})

describe('邮件:换号清空', () => {
  it('换号后不再显示上个账号的信', async () => {
    freshStores()
    const a = await loginAs('mail-owner-a')
    seedMails(a.userId, [mailOf({ id: 'a1' })])
    const mail = useMail()
    await mail.refresh()
    expect(mail.mails.length).toBe(1)

    // 同一套 store 上换成另一个账号(它邮箱是空的)
    const b = await loginAs('mail-owner-b')
    await mail.refresh()
    expect(mail.ownerId).toBe(b.userId)
    expect(mail.mails).toEqual([])
  })
})
