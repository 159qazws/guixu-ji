import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { gn, gnValue } from '@/utils/gnum'
import { profileFromLegacy } from '@/core/linggenGen'
import { PETS } from '@/data/pets'
import { SCRIPTURES } from '@/data/scriptures'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useMeta } from '@/stores/meta'
import { useMail } from '@/stores/mail'
import { useResources } from '@/stores/resources'

// P3 长线成长分片:provider 注入唯一出口 + 纪元领奖 + 存档自愈。

const halfPets = () => PETS.slice(0, Math.ceil(PETS.length * 0.5)).map((p) => p.id)

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  return player
}

describe('长线加成:唯一出口注入', () => {
  it('未实例化 meta 时不计长线加成(provider 默认空)', () => {
    const player = newChar()
    useGame().counters.bossKills = 999
    player.ownedPetIds = halfPets()
    // 未 useMeta() → provider 从未注册 → 长线一分不给
    const mods = player.finalStats.mods
    expect(mods.attackPct ?? 0).toBe(0)
    expect(mods.hpPct ?? 0).toBe(0)
  })

  it('实例化 meta 后,长线加成真的进面板(单向注入生效)', () => {
    const player = newChar()
    useMeta()                       // 注册 provider(先注册,再给进度,确保 computed 现算)
    useGame().counters.bossKills = 999
    player.ownedPetIds = halfPets()
    const mods = player.finalStats.mods
    // 高等级 + 收集达标,至少命中一份长线词条
    const anyPositive = ['attackPct', 'defensePct', 'hpPct', 'critRate', 'luck', 'cultivationSpeed']
      .some((k) => (mods[k as keyof typeof mods] ?? 0) > 0)
    expect(anyPositive).toBe(true)
  })
})

describe('里程碑纪元:领奖与幂等', () => {
  it('达成后可领,经本地邮件投递;重复领被拒', () => {
    const player = newChar()
    const meta = useMeta()
    useGame().counters.bossKills = 50        // exp 400 → Lv3,满足 era_1
    player.ownedPetIds = halfPets()          // 灵兽完成度 50%,满足目标
    const r = meta.claimEra('era_1')
    expect(r.ok).toBe(true)
    expect(useMail().localMails.some((m) => m.id === 'meta_era_era_1')).toBe(true)
    const again = meta.claimEra('era_1')
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('已领取')
  })

  it('未达成的纪元不许领,未知 id 不炸', () => {
    newChar()
    const meta = useMeta()
    expect(meta.claimEra('era_1').ok).toBe(false)
    expect(meta.claimEra('era_none').ok).toBe(false)
  })
})

describe('长线分片:存档自愈', () => {
  it('claimedEras 里的假 id 与重复被清理', () => {
    newChar()
    const meta = useMeta()
    meta.claimedEras = ['era_1', 'era_1', 'era_none', 123 as never]
    meta.sanitize()
    expect(meta.claimedEras).toEqual(['era_1'])
  })

  it('非数组 claimedEras 归一成空,不炸', () => {
    newChar()
    const meta = useMeta()
    meta.claimedEras = 'oops' as never
    meta.sanitize()
    expect(meta.claimedEras).toEqual([])
  })

  it('领奖记录真的落盘到 meta 分片', async () => {
    const player = newChar()
    const meta = useMeta()
    useGame().counters.bossKills = 50
    player.ownedPetIds = halfPets()
    expect(meta.claimEra('era_1').ok).toBe(true)
    // $subscribe 默认 flush 'pre':状态变化经一个微任务才触发写盘
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.meta') ?? ''
    expect(raw).toContain('era_1')
  })
})

describe('藏书阁:收集 / 誊抄 / 研读', () => {
  const vol1 = SCRIPTURES.find((s) => s.volume === 1 && !s.prereq)!
  const gated = SCRIPTURES.find((s) => s.prereq)!

  it('收下典籍:去重,未知 id 不收', () => {
    newChar()
    const meta = useMeta()
    expect(meta.collectScripture(vol1.id)).toBe(true)
    expect(meta.collectScripture(vol1.id)).toBe(false)
    expect(meta.collectScripture('sc_nope')).toBe(false)
    expect(meta.scriptures).toEqual([vol1.id])
  })

  it('研读:须先收集、门槛足、前置已读;成功即记账', () => {
    const player = newChar()
    const meta = useMeta()
    player.major = 11
    // 未收集 → 不许读
    expect(meta.studyScripture(gated.id).ok).toBe(false)
    meta.collectScripture(gated.id)
    // 前置未读 → 不许读
    expect(meta.studyScripture(gated.id).ok).toBe(false)
    // 补齐前置,再读
    meta.collectScripture(gated.prereq!)
    expect(meta.studyScripture(gated.prereq!).ok).toBe(true)
    expect(meta.studyScripture(gated.id).ok).toBe(true)
    expect(meta.studiedScriptures).toContain(gated.id)
    // 重复读被拒
    expect(meta.studyScripture(gated.id).ok).toBe(false)
  })

  it('研读词条经唯一出口进面板(compare before/after)', () => {
    const player = newChar()
    const meta = useMeta()
    player.major = 11
    const target = SCRIPTURES.find((s) => s.mods.attackPct && !s.prereq)!
    const before = player.finalStats.mods.attackPct ?? 0
    meta.collectScripture(target.id)
    expect(meta.studyScripture(target.id).ok).toBe(true)
    const after = player.finalStats.mods.attackPct ?? 0
    expect(after).toBeGreaterThan(before)
  })

  it('誊抄:灵石足则得典;不足被拒;已收集不重复收钱', () => {
    newChar()
    const meta = useMeta()
    const res = useResources()
    res.spiritStone = gn(0)                                 // 清零,确保「不足」可测
    expect(meta.copyScripture(vol1.id).ok).toBe(false)     // 无灵石
    expect(meta.copyScripture('sc_nope').ok).toBe(false)
    res.addStone(gn(1e15))
    const before = gnValue(res.spiritStone)
    expect(meta.copyScripture(vol1.id).ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBeLessThan(before)    // 真扣了
    expect(meta.copyScripture(vol1.id).ok).toBe(false)      // 已在阁中
    expect(meta.copyScripture(vol1.id).reason).toContain('已在阁中')
  })

  it('存档自愈:假典 / 重复 / 悬空研读被清掉,旧档零迁移', () => {
    newChar()
    const meta = useMeta()
    meta.scriptures = [vol1.id, vol1.id, 'sc_nope', 5 as never]
    meta.studiedScriptures = [vol1.id, gated.id, 'sc_nope']   // gated 未收集 → 悬空
    meta.sanitize()
    expect(meta.scriptures).toEqual([vol1.id])
    expect(meta.studiedScriptures).toEqual([vol1.id])
    // 旧档根本没这两个字段 → 归空数组,不炸
    meta.scriptures = undefined as never
    meta.studiedScriptures = undefined as never
    meta.sanitize()
    expect(meta.scriptures).toEqual([])
    expect(meta.studiedScriptures).toEqual([])
  })

  it('收集完成度:典籍计数并入 collection(总数取自真实表)', () => {
    newChar()
    const meta = useMeta()
    meta.collectScripture(vol1.id)
    expect(meta.inputs.collection.scripture).toBe(1)
  })
})
