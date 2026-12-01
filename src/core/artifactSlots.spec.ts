import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useCompanions } from '@/stores/companions'
import { useCultivation } from '@/stores/cultivation'
import { ARTIFACT_SKILLS, artifactSkillById, isArtifactSkill } from '@/data/artifactSkills'
import { COMBOS } from '@/data/combos'
import { COMPANION_DEPLOY_MAX } from '@/data/companions'
import { SKILLS, skillById, skillToCombat } from '@/data/tables/skills'
import { buildPlayerSnap } from './playerSnap'

// §3.6 越级组合的两层支撑:① 主角技能位可装法宝主技能;② 道侣出战可佩戴法宝。
// 本文件钉住这两层的账本纪律、坏档自愈、转世口径,以及「真能进战斗技能池」。

/** 把一位道侣激活到可用(下品卡足够 + 灵魂 ×1) */
function activateDaoist(id: string) {
  const comp = useCompanions()
  comp.addSoul(id, 1)
  comp.addCards('下品', 120)
  comp.addCards('中品', 120)
  comp.addCards('上品', 120)
  comp.addCards('极品', 120)
  expect(comp.activateDaoist(id).ok).toBe(true)
  return comp
}

describe('法宝主技能(§6.1)', () => {
  it('九件核心法宝,每件都指到 skills 表里真有的招式', () => {
    expect(ARTIFACT_SKILLS.length).toBe(9)
    for (const a of ARTIFACT_SKILLS) {
      expect(isArtifactSkill(a.skillId), `${a.skillId} 不是法宝技能`).toBe(true)
      expect(skillById(a.skillId), `${a.skillId} 不在 skills 表`).toBeTruthy()
      expect(a.fromTier).toBeGreaterThanOrEqual(1)
    }
    // 不入表的技能不算法宝
    expect(isArtifactSkill('yujianshu')).toBe(false)
    expect(isArtifactSkill('not_a_skill')).toBe(false)
    expect(artifactSkillById('fengshenbang')?.spec).toBe('§6.1')
  })

  it('两条越级组合的每一处装配,都是真法宝技能', () => {
    expect(COMBOS.length).toBe(2)
    for (const c of COMBOS) {
      expect(c.slots.length).toBe(3)
      for (const s of c.slots) {
        expect(isArtifactSkill(s.skillId), `${c.id} 的 ${s.skillId} 不是法宝技能`).toBe(true)
      }
    }
    // 组合 A/B 各含封神榜、造化玉碟、诛仙剑三门
    const need = ['fengshenbang', 'zaohuayudie', 'zhuxianjian']
    for (const c of COMBOS) {
      for (const id of need) expect(c.slots.map((s) => s.skillId)).toContain(id)
    }
  })

  it('skills 表里法宝技能的换算出口唯一(数值全回读数据表)', () => {
    for (const id of ['caihong', 'shanheshan', 'qiankunshan', 'silingfan', 'qixingjian', 'xuanyuanjian', 'zaohuayudie', 'zhuxianjian', 'fengshenbang']) {
      const def = SKILLS.find((s) => s.id === id)!
      const combat = skillToCombat(id)!
      expect(combat.name).toBe(def.name)
      expect(combat.mult).toBe(def.damageCoef)
      expect(combat.rate).toBe(def.rate)
      expect(def.yuanCost).toBe(2000) // §3.1 单技能真元消耗恒定
    }
  })

  it('cultivation:寻获法宝去重,寻获后即可上技能位', () => {
    freshStores()
    const cult = useCultivation()
    expect(cult.grantArtifactSkill('not_a_skill')).toBe(false)
    expect(cult.grantArtifactSkill('fengshenbang')).toBe(true)
    expect(cult.grantArtifactSkill('fengshenbang')).toBe(false) // 法宝唯一,不发第二份
    expect(cult.isOwnedSkill('fengshenbang')).toBe(true)
    cult.alignSlots()
    expect(cult.equipSkill(0, 'fengshenbang')).toBe(true)
    expect(cult.slotSkills.map((s) => s.name)).toContain('封神榜')
    // 未寻获者不许上场
    expect(cult.equipSkill(1, 'zhuxianjian')).toBe(false)
  })
})

describe('道侣出战与佩戴法宝(§3.6)', () => {
  beforeEach(() => freshStores())

  it('上阵至多两位;未激活者不上阵', () => {
    const comp = activateDaoist('d_jingwei')
    expect(comp.deployCompanion('d_change', true).ok).toBe(false) // 未激活
    expect(comp.deployCompanion('d_jingwei', true).ok).toBe(true)
    expect(comp.deployCompanion('d_jingwei', true).ok).toBe(false) // 已在阵中

    activateDaoist('d_change')
    expect(comp.deployCompanion('d_change', true).ok).toBe(true)
    activateDaoist('d_daji')
    expect(comp.deployCompanion('d_daji', true).ok).toBe(false) // 满员
    expect(comp.deployed.length).toBe(COMPANION_DEPLOY_MAX)
    // 下阵一位后即可再上
    expect(comp.deployCompanion('d_jingwei', false).ok).toBe(true)
    expect(comp.deployCompanion('d_daji', true).ok).toBe(true)
  })

  it('佩戴法宝须已寻获(先问后扣),出战后才进技能池', () => {
    const comp = activateDaoist('d_jingwei')
    const cult = useCultivation()
    expect(comp.setCompanionSkill('d_jingwei', 'fengshenbang').ok).toBe(false) // 未寻获
    expect(cult.grantArtifactSkill('fengshenbang')).toBe(true)
    expect(comp.setCompanionSkill('d_jingwei', 'not_a_skill').ok).toBe(false) // 非法宝
    expect(comp.setCompanionSkill('d_jingwei', 'fengshenbang').ok).toBe(true)

    // 未出战 → 不进技能池
    expect(comp.deployedSkills.length).toBe(0)
    comp.deployCompanion('d_jingwei', true)
    expect(comp.deployedSkills.map((s) => s.name)).toEqual(['封神榜'])
    // 卸下法宝 → 池里也没了
    comp.setCompanionSkill('d_jingwei', '')
    expect(comp.deployedSkills.length).toBe(0)
  })

  it('出战道侣佩戴的招式并入主角战斗技能池(§3.6 可复现)', () => {
    const comp = activateDaoist('d_jingwei')
    const cult = useCultivation()
    cult.grantArtifactSkill('fengshenbang')
    comp.setCompanionSkill('d_jingwei', 'fengshenbang')
    comp.deployCompanion('d_jingwei', true)

    const snap = buildPlayerSnap()
    expect(snap.skills.map((s) => s.name)).toContain('封神榜')
  })

  it('坏档自愈:出战名册去重截断,佩戴丢弃未寻获的', () => {
    const comp = activateDaoist('d_jingwei')
    activateDaoist('d_change')
    comp.deployed = ['d_jingwei', 'd_jingwei', 'd_change', 'nope']
    comp.companionSkills = { d_jingwei: 'fengshenbang', d_change: 'zhuxianjian' }
    comp.sanitize()
    // 去重 + 丢弃未知 id;两项均在限内
    expect(comp.deployed).toEqual(['d_jingwei', 'd_change'])
    // 两门法宝都未寻获 → 一律丢弃
    expect(comp.companionSkills).toEqual({})

    const cult = useCultivation()
    cult.grantArtifactSkill('fengshenbang')
    comp.companionSkills = { d_jingwei: 'fengshenbang', d_change: 'zhuxianjian' }
    comp.sanitize()
    expect(comp.companionSkills).toEqual({ d_jingwei: 'fengshenbang' })
  })

  it('转世:出战与佩戴随这一世作罢,法宝技能不散', () => {
    const comp = activateDaoist('d_jingwei')
    const cult = useCultivation()
    cult.grantArtifactSkill('fengshenbang')
    comp.setCompanionSkill('d_jingwei', 'fengshenbang')
    comp.deployCompanion('d_jingwei', true)

    comp.resetForRebirth()
    expect(comp.deployed).toEqual([])
    expect(comp.companionSkills).toEqual({})
    // 法宝是外物,转世不散(与门派兑换同一口径)
    expect(cult.ownedArtifactSkills).toContain('fengshenbang')
  })
})
