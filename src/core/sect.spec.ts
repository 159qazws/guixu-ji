import { describe, expect, it, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { freshStores } from '@/utils/test-setup'
import { useSect } from '@/stores/sect'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { useAdventure } from '@/stores/adventure'
import { useCompanions } from '@/stores/companions'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'
import {
  SECTS, SECT_DONATE_STEPS, auditSects, claimCost, pointYieldPerHour, sectDef, sectRankName
} from '@/data/sects'
import { regionDef } from '@/data/regions'
import { gongfaDef, GONGFA } from '@/data/gongfa'
import { MATERIALS } from '@/data/materials'
import { DAOISTS } from '@/data/companions'
import {
  joinSect, leaveSect, donateStone, redeemReward, claimPoint, abandonPoint, settleSectPoints
} from '@/core/sectService'
import { settleOffline } from '@/core/offline'
import { DAY_MS } from '@/core/daily'
import { isTitleUnlocked, TITLES } from '@/data/titles'

// P7 宗门:归属、贡献、资源点。
//
// 这组用例盯四件事:
//   ① 贡献「不够则一分不动」(与 spendStone 同一红线);
//   ② 归属跨转世保留、资源点随转世清零(两条生命周期纪律);
//   ③ **在线与离线走同一个结算函数且结果一致**(不重复镇压之地那处非对称);
//   ④ 数据引用的 regionId / gongfaId / materialId 都真实存在。

function boot(major = 3) {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  player.major = major
  return player
}

describe('P7 宗门:数据自洽', () => {
  beforeEach(() => freshStores())

  it('宗门审计无错(门规/资源点/词条/兑换价都齐)', () => {
    expect(auditSects()).toEqual([])
  })

  it('引用的区域 / 功法 / 材料 / 道侣都真实存在', () => {
    const gongfaIds = new Set(GONGFA.map((g) => g.id))
    const matIds = new Set(MATERIALS.map((m) => m.id))
    const soulIds = new Set(DAOISTS.map((d) => d.id))
    for (const s of SECTS) {
      for (const rid of s.resourcePoints) {
        expect(regionDef(rid), `${s.name} 引用了不存在的区域 ${rid}`).toBeTruthy()
      }
      for (const r of s.rewards) {
        if (r.kind === 'gongfa') {
          expect(gongfaIds.has(r.target), `${s.name} 引用了不存在的功法 ${r.target}`).toBe(true)
        } else if (r.kind === 'soul') {
          expect(soulIds.has(r.target), `${s.name} 引用了不存在的道侣 ${r.target}`).toBe(true)
        } else {
          expect(matIds.has(r.target), `${s.name} 引用了不存在的材料 ${r.target}`).toBe(true)
        }
      }
    }
  })

  it('没有两个宗门的配置完全相同(否则「选门派」退化成选数值)', () => {
    const sigs = SECTS.map((s) => `${Object.keys(s.mods).sort().join('+')}|${s.resourcePoints.join(',')}`)
    expect(new Set(sigs).size, '有宗门的取向+势力范围重复了').toBe(SECTS.length)
  })

  it('阶名随贡献单调抬升,且顶阶可达', () => {
    expect(sectRankName(0)).toBe('外门')
    expect(sectRankName(3000)).toBe('长老')
    let prev = sectRankName(0)
    for (const c of [150, 500, 1200, 3000]) {
      const cur = sectRankName(c)
      expect(cur).not.toBe(prev) // 每一档都该换名
      prev = cur
    }
  })
})

describe('P7 宗门:拜入与脱离', () => {
  beforeEach(() => freshStores())

  it('境界不够进不去,且说明差什么', () => {
    boot(0)
    const r = joinSect('jianzhong') // minMajor 2
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('境界不足')
  })

  it('拜入后词条真的进面板', () => {
    boot(3)
    const sect = useSect()
    const player = usePlayer()
    const before = JSON.stringify(player.finalStats.mods)
    expect(joinSect('qingxu').ok).toBe(true)
    expect(sect.sectId).toBe('qingxu')
    expect(JSON.stringify(player.finalStats.mods), '宗门词条没有进面板').not.toBe(before)
  })

  it('一次只能入一门:先脱离才能改投', () => {
    boot(3)
    expect(joinSect('qingxu').ok).toBe(true)
    const again = joinSect('danding')
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('已在')
  })

  it('脱离代价极重:贡献清零、资源点尽失', () => {
    boot(3)
    const sect = useSect()
    joinSect('qingxu')
    sect.addContribution(500)
    sect.claim('r_qingyun')
    expect(sect.contribution).toBe(500)
    expect(leaveSect().ok).toBe(true)
    expect(sect.sectId).toBe('')
    expect(sect.contribution, '脱离没有清空贡献').toBe(0)
    expect(sect.heldPoints.length, '脱离没有失去资源点').toBe(0)
  })
})

describe('P7 宗门:贡献账', () => {
  beforeEach(() => freshStores())

  it('不够则一分不动(与 spendStone 同一红线)', () => {
    boot()
    const sect = useSect()
    sect.addContribution(50)
    expect(sect.spendContribution(100), '余额不足却扣成功').toBe(false)
    expect(sect.contribution, '失败的扣费动了余额').toBe(50)
    expect(sect.spendContribution(50)).toBe(true)
    expect(sect.contribution).toBe(0)
  })

  it('非正数不扣也不加', () => {
    const sect = useSect()
    sect.addContribution(0)
    sect.addContribution(-5)
    expect(sect.contribution).toBe(0)
    expect(sect.spendContribution(0)).toBe(false)
  })

  it('捐纳:灵石不足时不扣贡献也不扣钱', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const res = useResources()
    res.spiritStone = { m: 0, e: 0 }
    const r = donateStone(20)
    expect(r.ok).toBe(false)
    expect(sect.contribution).toBe(0)
  })

  it('捐纳成功:灵石减少、贡献增加', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const res = useResources()
    res.spiritStone = { m: 9, e: 7 }
    expect(donateStone(20).ok).toBe(true)
    expect(sect.contribution).toBe(20)
  })

  it('高阶捐纳档可用:600 / 2000 各一次,贡献按额记', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    const t = 20_000 * DAY_MS
    expect(donateStone(600, t).ok).toBe(true)
    expect(donateStone(2000, t + 1000).ok).toBe(true)
    expect(sect.contribution).toBe(2600)
    expect(donateStone(2000, t + 2000).ok).toBe(false)
    expect(sect.contribution).toBe(2600)
  })

  it('捐纳档位只有一份来源,宗门页与写通道共用(后期灵石出口有入口)', () => {
    // 档位原先写死在 SectTab 里;Phase 4 起 Godot 侧也要铺这几行,
    // 于是挪到 data/sects 作为唯一来源 —— 两处各写一遍必然漂移。
    expect([...SECT_DONATE_STEPS]).toEqual([20, 60, 200, 600, 2000])
    const vue = readFileSync(join(process.cwd(), 'src/views/path/SectTab.vue'), 'utf8')
    expect(vue).toContain('const DONATE_STEPS = SECT_DONATE_STEPS')
  })

  it('捐纳每档每日一次:同档同日再捐被拒,换档不受影响,跨 UTC 0 点解禁', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const res = useResources()
    res.spiritStone = { m: 15, e: 8 }
    const day0 = 20_000 * DAY_MS + 3_600_000 // 某个 UTC 日的 01:00
    expect(donateStone(20, day0).ok).toBe(true)
    expect(sect.contribution).toBe(20)

    const again = donateStone(20, day0 + 6 * 3_600_000) // 同日晚上,同一档
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('今日已捐')
    expect(sect.contribution).toBe(20)

    expect(donateStone(60, day0 + 6 * 3_600_000).ok).toBe(true) // 同日换一档可以
    expect(sect.contribution).toBe(80)

    expect(donateStone(20, day0 + DAY_MS).ok).toBe(true) // 次日同档解禁
    expect(sect.contribution).toBe(100)
  })

  it('捐纳日限按档各记各的:同日五档各捐一次,再捐任一档都被拒', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const res = useResources()
    res.spiritStone = { m: 15, e: 8 }
    const t = 20_000 * DAY_MS
    const steps = [20, 60, 200, 600, 2000]
    steps.forEach((n, i) => expect(donateStone(n, t + i * 1000).ok).toBe(true))
    expect(sect.contribution).toBe(2880)
    steps.forEach((n, i) => expect(donateStone(n, t + 10_000 + i * 1000).ok).toBe(false)) // 每档各只一次
    expect(sect.contribution).toBe(2880)
  })

  it('捐纳日限随转世保留:它是现实日的账,不是这一世的账', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const res = useResources()
    res.spiritStone = { m: 15, e: 8 }
    const t = 20_000 * DAY_MS
    expect(donateStone(20, t).ok).toBe(true)
    sect.resetForRebirth()
    expect(sect.canDonateToday(20, t + 1000)).toBe(false)
    expect(donateStone(20, t + 1000).ok).toBe(false)
    expect(sect.canDonateToday(60, t + 1000)).toBe(true) // 别的档不受影响
  })
})

describe('P7 宗门:贡献兑换', () => {
  beforeEach(() => freshStores())

  it('贡献不够换不了,且说清还差多少', () => {
    boot()
    joinSect('qingxu')
    const reward = sectDef('qingxu')!.rewards[0]
    const r = redeemReward(reward.id)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('贡献不足')
  })

  it('换到手后扣贡献、记已换,且不能重复换', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const inv = useInventory()
    const reward = sectDef('qingxu')!.rewards[0] // 材料类
    sect.addContribution(1000)
    const before = inv.materialCount(reward.target)
    expect(redeemReward(reward.id).ok).toBe(true)
    expect(inv.materialCount(reward.target)).toBeGreaterThan(before)
    expect(sect.contribution).toBe(1000 - reward.cost)
    expect(redeemReward(reward.id).ok, '同一项竟然能换两次').toBe(false)
  })

  it('兑换材料按 qty 发放:天机重铸石一次得 10 颗', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const inv = useInventory()
    const stoneReward = sectDef('qingxu')!.rewards.find((r) => r.kind === 'material' && r.target === 'm_tianji_stone')!
    expect(stoneReward.qty).toBe(10)
    sect.addContribution(9999)
    const before = inv.materialCount('m_tianji_stone')
    expect(redeemReward(stoneReward.id).ok).toBe(true)
    expect(inv.materialCount('m_tianji_stone') - before).toBe(10)
    expect(redeemReward(stoneReward.id).ok, '同一项竟然能换两次').toBe(false)
  })

  it('兑换道侣灵魂:该道侣灵魂 +1,且同一项不能换第二次', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const comp = useCompanions()
    const soulReward = sectDef('qingxu')!.rewards.find((r) => r.kind === 'soul')!
    expect(comp.soulCountOf(soulReward.target)).toBe(0)
    sect.addContribution(9999)
    expect(redeemReward(soulReward.id).ok).toBe(true)
    expect(comp.soulCountOf(soulReward.target)).toBe(1)
    expect(redeemReward(soulReward.id).ok, '同一项竟然能换两次').toBe(false)
  })

  it('换功法:换的是真功法(能在功法库里查到)', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const cult = useCultivation()
    const gongfaReward = sectDef('qingxu')!.rewards.find((r) => r.kind === 'gongfa')!
    sect.addContribution(1000)
    expect(redeemReward(gongfaReward.id).ok).toBe(true)
    expect(cult.levelOf(gongfaReward.target), '换了功法却没学到').toBeGreaterThan(0)
    expect(gongfaDef(gongfaReward.target)).toBeTruthy()
  })
})

describe('P7 宗门:资源点', () => {
  beforeEach(() => freshStores())

  it('未通关的地界不能占(没打下来谈不上占有)', () => {
    boot()
    joinSect('qingxu')
    useSect().addContribution(9999)
    const r = claimPoint('r_qingyun')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('须先通关')
  })

  it('通关后且贡献够,才能占', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    useAdventure().cleared = ['r_qingyun']
    sect.addContribution(9999)
    expect(claimPoint('r_qingyun').ok).toBe(true)
    expect(sect.holds('r_qingyun')).toBe(true)
  })

  it('不在本门势力范围的点占不了', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    useAdventure().cleared = ['r_shadowvale']
    sect.addContribution(9999)
    const r = claimPoint('r_shadowvale') // 剑冢的范围,不属清虚道
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('势力范围')
  })

  it('占点费随区域阶涨,且弃守不退款', () => {
    expect(claimCost(2)).toBeGreaterThan(claimCost(1))
    expect(claimCost(10)).toBeGreaterThan(claimCost(5))
    boot()
    joinSect('qingxu')
    const sect = useSect()
    useAdventure().cleared = ['r_qingyun']
    sect.addContribution(5000)
    claimPoint('r_qingyun')
    const afterClaim = sect.contribution
    abandonPoint('r_qingyun')
    expect(sect.holds('r_qingyun')).toBe(false)
    expect(sect.contribution, '弃守竟然退款了').toBe(afterClaim)
  })
})

describe('P7 宗门:产出在线与离线同源', () => {
  beforeEach(() => freshStores())

  it('settleSectPoints 是唯一出口:同一 dt 结果一致', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    useAdventure().cleared = ['r_qingyun']
    sect.addContribution(9999)
    claimPoint('r_qingyun')
    const c0 = sect.contribution
    const gained = settleSectPoints(3600)
    // 一小时应得 = 该点的每时产出
    expect(gained).toBe(Math.round(pointYieldPerHour(regionDef('r_qingyun')!.tier)))
    expect(sect.contribution).toBe(c0 + gained)
  })

  it('未拜入时不产出', () => {
    boot()
    expect(settleSectPoints(3600)).toBe(0)
  })

  it('没有资源点时不产出', () => {
    boot()
    joinSect('qingxu')
    expect(settleSectPoints(3600)).toBe(0)
  })

  it('离线也会结算资源点(与在线同一函数)', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    useAdventure().cleared = ['r_qingyun']
    sect.addContribution(9999)
    claimPoint('r_qingyun')
    const before = sect.contribution
    // 摆一个离线窗口
    useGame().lastActiveAt = Date.now() - 3600_000
    settleOffline(Date.now())
    expect(sect.contribution, '离线一小时资源点一点没产出').toBeGreaterThan(before)
  })

  it('小数零头不丢(不足 1 的累加器跨多次结算保留)', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    useAdventure().cleared = ['r_qingyun']
    sect.addContribution(9999)
    claimPoint('r_qingyun')
    // 连续两次半小时,应与一次一小时结果相同
    const c0 = sect.contribution
    const a = settleSectPoints(1800)
    const b = settleSectPoints(1800)
    const perHour = pointYieldPerHour(regionDef('r_qingyun')!.tier)
    expect(a + b).toBe(Math.round(perHour))
    expect(sect.contribution).toBe(c0 + a + b)
  })
})

describe('P7 宗门:生命周期与自愈', () => {
  beforeEach(() => freshStores())

  it('转世保留归属(道统不断),但清空资源点与贡献', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    useAdventure().cleared = ['r_qingyun']
    sect.addContribution(9999)
    claimPoint('r_qingyun')
    sect.resetForRebirth()
    expect(sect.sectId, '转世把宗门也丢了 —— 那是道统,不该断').toBe('qingxu')
    expect(sect.heldPoints.length, '转世应清空资源点(这一世的经营成果)').toBe(0)
    expect(sect.contribution).toBe(0)
  })

  it('已换过的记录跨转世保留(换到手的功法是实在的)', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const reward = sectDef('qingxu')!.rewards[0]
    sect.addContribution(1000)
    redeemReward(reward.id)
    sect.resetForRebirth()
    expect(sect.hasClaimed(reward.id), '换过的东西转世后又变成能换了').toBe(true)
  })

  it('坏档自愈:假宗门 id 清空、假资源点清空、负贡献归零', () => {
    const sect = useSect()
    sect.sectId = 'nope'
    sect.contribution = -50
    ;(sect as unknown as Record<string, unknown>).heldPoints = ['r_qingyun', 'bogus', 42]
    sect.sanitize()
    expect(sect.sectId).toBe('')
    expect(sect.contribution).toBe(0)
    expect(sect.heldPoints.every((r) => typeof r === 'string')).toBe(true)
  })

  it('未拜入时资源点全清(没有宗门就没有势力范围)', () => {
    const sect = useSect()
    sect.sectId = ''
    sect.heldPoints = ['r_qingyun']
    sect.sanitize()
    expect(sect.heldPoints).toEqual([])
  })
})

describe('P7 宗门:称号维度接通', () => {
  beforeEach(() => freshStores())

  it('宗门称号在贡献不足时不解锁、够了才解锁', () => {
    boot()
    const t = TITLES.find((x) => x.req.sectContribution)!
    const base = { counters: {}, major: 3, cleared: 0 }
    expect(isTitleUnlocked(t, base)).toBe(false)
    expect(isTitleUnlocked(t, { ...base, sectContribution: t.req.sectContribution! })).toBe(true)
  })

  it('titleCtx 真的带出了贡献(注入线路通了)', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    sect.addContribution(200)
    // titleCtx 是 computed,经 provider 读到 sect 的贡献
    expect(usePlayer().titleCtx.sectContribution).toBe(200)
  })

  it('贡献达标时宗门称号真的出现在已解锁列表里', () => {
    boot()
    joinSect('qingxu')
    const sect = useSect()
    const t = TITLES.find((x) => x.req.sectContribution)!
    sect.addContribution(t.req.sectContribution!)
    const names = usePlayer().unlockedTitleList.map((x) => x.id)
    expect(names, '贡献够了但宗门称号没解锁 —— 漏改了 titles 的某处').toContain(t.id)
  })
})
