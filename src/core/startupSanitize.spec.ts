import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useCompanions } from '@/stores/companions'
import { useSect } from '@/stores/sect'
import { useLore } from '@/stores/lore'
import { useEndgame } from '@/stores/endgame'
import { useResources } from '@/stores/resources'
import { useMail } from '@/stores/mail'
import { sanitizeOfflineInputs } from './offline'
import { todayNumber } from './daily'
import { gnValue } from '@/utils/gnum'
import { WELCOME_COMP_MAIL_ID, WELCOME_COMP_STONE } from '@/data/constants'

// 启动坏档自愈总入口守卫:各 store 的 sanitize 写好但 engine.start 漏挂,
// 等于只在单测里自愈、生产裸奔。这里锁「总入口必须串起全部带 sanitize 的分片」。

beforeEach(() => freshStores())

describe('sanitizeOfflineInputs:启动坏档不崩、自愈', () => {
  it('道侣名册坏条目与悬空 followingId 一并洗掉', () => {
    const comp = useCompanions()
    // 刻意不给 lastTalkAt:模拟「交谈冷却上线前」的旧档,自愈必须补出这个字段
    comp.seen = [
      { id: 'c_yunlang', metAt: 0, affinity: 9999, active: true, sharedOutings: -3 },
      { id: 'not_a_person', metAt: 0, affinity: 1, active: true, sharedOutings: 0 }
    ] as never
    comp.followingId = 'ghost_id'
    comp.loverId = 'not_a_person'

    sanitizeOfflineInputs()

    expect(comp.seen.map((s) => s.id)).toEqual(['c_yunlang'])
    expect(comp.seen[0].affinity).toBe(100) // 夹回 0~100
    expect(comp.seen[0].sharedOutings).toBe(0) // 负数拒绝
    expect(comp.seen[0].lastTalkAt).toBe(0) // 旧档没有 → 归 0(现在就能谈)
    expect(comp.followingId).toBe('')
    expect(comp.loverId).toBe('')
  })

  it('宗门贡献 NaN、占据野据点:归零/剔除(未入宗时合法点集合为空)', () => {
    const sect = useSect()
    sect.contribution = Number.NaN
    sect.heldPoints = ['r_qingyun', 'where']
    sanitizeOfflineInputs()
    expect(sect.contribution).toBe(0)
    expect(sect.heldPoints).toEqual([])
  })

  it('捐纳日号(按档)坏值/旧档缺字段时清空(即各档今日可捐)', () => {
    const sect = useSect()
    // 旧档只有单一 donateDay 字段 → 新字段缺失/坏值都自愈成空表(零迁移)
    sect.donateDays = { '20': todayNumber(), '60': -7, '200': Number.NaN, bogus: 5, '0': 3 }
    sanitizeOfflineInputs()
    expect(sect.donateDays).toEqual({ '20': todayNumber() })
    expect(sect.canDonateToday(20)).toBe(false) // 今日该档已捐
    expect(sect.canDonateToday(60)).toBe(true) // 坏值被清 → 今日仍可捐

    sect.donateDays = null as never
    sanitizeOfflineInputs()
    expect(sect.donateDays).toEqual({})
    expect(sect.canDonateToday(60)).toBe(true)
  })

  it('本世钻研计数为坏值时归零', () => {
    const lore = useLore()
    lore.studiedThisLife = Number.NaN
    sanitizeOfflineInputs()
    expect(lore.studiedThisLife).toBe(0)
  })

  it('道源为负/NaN 归零', () => {
    const end = useEndgame()
    end.daoSource = -50
    sanitizeOfflineInputs()
    expect(end.daoSource).toBe(0)
  })

  it('灵气为坏值时 qiRatio 不许落成 NaN(除零/NaN 双守卫)', () => {
    const res = useResources()
    res.qi = Number.NaN
    res.qiRatio = Number.NaN
    sanitizeOfflineInputs()
    expect(Number.isFinite(res.qiRatio)).toBe(true)
    expect(res.qiRatio).toBe(0)
  })

  it('新老玩家一次性灵石补偿:以邮件投递一次,领取才入账,不重发', async () => {
    const mail = useMail()
    const res = useResources()
    const before = gnValue(res.spiritStone) // 建店默认 20;旧档缺补偿标记时同样落在这里

    sanitizeOfflineInputs()
    const comp = mail.box.find((m) => m.id === WELCOME_COMP_MAIL_ID)
    expect(comp).toBeTruthy()
    expect(comp!.attachments).toEqual([{ type: 'currency', id: 'lingshi', n: WELCOME_COMP_STONE }])
    // 未领取前不入账(发的是「可领的邮件」,不是直接加钱)
    expect(gnValue(res.spiritStone)).toBe(before)

    sanitizeOfflineInputs() // 再启一次:标记已置,不重复投递
    expect(mail.box.filter((m) => m.id === WELCOME_COMP_MAIL_ID).length).toBe(1)

    const r = await mail.claim(WELCOME_COMP_MAIL_ID) // 点「领取附件」才到手
    expect(r.ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBe(before + WELCOME_COMP_STONE)

    const again = await mail.claim(WELCOME_COMP_MAIL_ID) // 幂等:不再发
    expect(again.ok).toBe(false)
    expect(gnValue(res.spiritStone)).toBe(before + WELCOME_COMP_STONE)
  })
})
