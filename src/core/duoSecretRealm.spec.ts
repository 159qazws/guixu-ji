import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useAdventure } from '@/stores/adventure'
import { useCompanions } from '@/stores/companions'
import { useMail } from '@/stores/mail'
import { profileFromLegacy } from '@/core/linggenGen'
import { gn, gnValue } from '@/utils/gnum'
import { DAOISTS, daoistDef, type DaoistState } from '@/data/companions'
import { DAOIST_DUO_MIN_BOND } from '@/data/companions'
import { secretRealmDef } from '@/data/secretRealms'
import { duoGateReason, entryCostOf, markDuoFirstClear, startSecretRealm } from './secretRealm'

// 同心境:双人秘境的两条硬线 ——
//   ① 门禁借同心合击同一判定(两位出战神态 + 缘契皆过线),且门禁先于扣费;
//   ② 首通留信一世一次,记录走 adventure.duoFirstClear 并纳入 sanitize 自愈。

const DUO_ID = 'sr_tongxin'

function boot(major = 6) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  p.major = major
  useResources().spiritStone = gn(1e9)
  return p
}

/** 激活并上阵一位战神,缘契拨到指定值 */
function deployWarrior(id: string, bond = DAOIST_DUO_MIN_BOND) {
  const comp = useCompanions()
  const def = daoistDef(id)!
  comp.addCards(def.quality, def.activate.card)
  comp.addSoul(id, def.activate.soul)
  expect(comp.activateDaoist(id).ok).toBe(true)
  comp.daoists = comp.daoists.map((d: DaoistState) =>
    d.id === id ? { ...d, mode: 'warrior', bond, active: true } : d)
  expect(comp.deployCompanion(id, true).ok).toBe(true)
}

/** 两位战神(取表里前两位,不依赖具体人名;mode 由这里拨成 warrior) */
function twoWarriors() {
  const comp = useCompanions()
  const ids = DAOISTS.slice(0, 2).map((d) => d.id)
  for (const id of ids) deployWarrior(id)
  return { comp, ids }
}

describe('同心境:数据与门禁', () => {
  beforeEach(() => boot())

  it('秘境表里确有同心境:双人门槛与同心合击同源,首通词条非空', () => {
    const def = secretRealmDef(DUO_ID)
    expect(def).toBeDefined()
    expect(def!.duo?.minBond).toBe(DAOIST_DUO_MIN_BOND)
    expect((def!.firstClearStory ?? '').length).toBeGreaterThan(20)
    expect(def!.layers).toBeGreaterThanOrEqual(3)
  })

  it('凑不齐两位同心道侣:门禁拒绝,且不烧门票', () => {
    const def = secretRealmDef(DUO_ID)!
    const res = useResources()
    const before = gnValue(res.spiritStone)
    expect(duoGateReason(def)).not.toBe('')
    const r = startSecretRealm(DUO_ID)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain(String(DAOIST_DUO_MIN_BOND))
    expect(gnValue(res.spiritStone)).toBe(before)
    expect(useAdventure().secretRealm).toBeNull()
  })

  it('缘契差一点同样不放行', () => {
    const comp = useCompanions()
    const ids = DAOISTS.slice(0, 2).map((d) => d.id)
    deployWarrior(ids[0], DAOIST_DUO_MIN_BOND)
    deployWarrior(ids[1], DAOIST_DUO_MIN_BOND - 1)
    expect(duoGateReason(secretRealmDef(DUO_ID)!)).not.toBe('')
    expect(startSecretRealm(DUO_ID).ok).toBe(false)
    expect(comp.deployed).toHaveLength(2)
  })

  it('两位同心战神并肩:门禁放行并正常扣门票', () => {
    twoWarriors()
    const def = secretRealmDef(DUO_ID)!
    expect(duoGateReason(def)).toBe('')
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const r = startSecretRealm(DUO_ID)
    expect(r.ok, r.reason).toBe(true)
    expect(gnValue(res.spiritStone)).toBeCloseTo(before - gnValue(entryCostOf(def)), 2)
    expect(useAdventure().secretRealm?.realmId).toBe(DUO_ID)
  })

  it('单人秘境不受双人门禁影响', () => {
    expect(duoGateReason(secretRealmDef('sr_duanjian')!)).toBe('')
    expect(startSecretRealm('sr_duanjian').ok).toBe(true)
  })
})

describe('同心境:首通留信', () => {
  beforeEach(() => boot())

  it('首通记一笔并发一封留念信;第二次不再发', () => {
    const def = secretRealmDef(DUO_ID)!
    const adv = useAdventure()
    const mail = useMail()
    expect(markDuoFirstClear(def, 1_700_000_000_000)).toBe(true)
    expect(adv.duoFirstClear).toContain(DUO_ID)
    expect(mail.localMails).toHaveLength(1)
    expect(mail.localMails[0].attachments).toHaveLength(0)
    expect(mail.localMails[0].body).toContain('茶')

    expect(markDuoFirstClear(def, 1_700_000_000_000)).toBe(false)
    expect(mail.localMails).toHaveLength(1)
  })

  it('无首通词条的秘境不留信', () => {
    expect(markDuoFirstClear(secretRealmDef('sr_duanjian')!)).toBe(false)
    expect(useMail().localMails).toHaveLength(0)
  })

  it('坏档自愈:非法 id 剔除、重复去重', () => {
    const adv = useAdventure()
    adv.duoFirstClear = [DUO_ID, 'sr_not_a_realm', DUO_ID, 42 as unknown as string]
    adv.sanitize()
    expect(adv.duoFirstClear).toEqual([DUO_ID])
  })
})
