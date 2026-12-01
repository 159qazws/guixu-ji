import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { buildPlayerSnap } from './playerSnap'
import { gn } from '@/utils/gnum'
import type { RandomService } from '@/utils/random'
import {
  REFORGE_STONE_COST, TEMPER_CAP_BASE, TEMPER_CAP_MAX, TEMPER_HIDDEN_STEPS, TIANJI_STONE_ID
} from '@/data/temper'
import { ARTIFACT_SKILLS } from '@/data/artifactSkills'
import { SKILLS, skillToCombat } from '@/data/tables/skills'
import { DEFAULT_BATTLE_YUAN } from '@/data/tables/battleConst'
import {
  GUIYUAN_JADE_ID, MIWEN_STONE_ID, TAIYI_STONE_ID, TREASURE_BLOOD_CAP, TREASURE_GUIYUAN_COST,
  TREASURE_LV_MAX, TREASURE_MAIN_LV_CAP, TREASURE_MAIN_LV_MAX, TREASURE_MANUAL_YUAN_PER_LV,
  TREASURE_MIWEN_GUARANTEE, TREASURE_PART_HP_PCT_PER_LV, TREASURE_SHAHUA_ID, TREASURE_SOUL_ID,
  TREASURE_SUB_MAX, TREASURE_ZHICHI_ID, XUANZHEN_STONE_ID, freshTreasureGrowth, type TreasureGrowth
} from '@/data/treasureGrowth'
import {
  artifactCombatOf, attachmentHiddenAffixes, mainSkillLevelOf, sanitizeTreasureGrowth,
  scaleArtifactCombat, subSkillPool, treasureModsOf, treasureYuanOf
} from './treasureGrowth'

// §6.2–6.5 法宝成长链:等级 / 配件 / 秘籍 / 灌魔 / 血练 / 归元。
// 本文件钉住三件事:① 数值全在数据表且自洽;② 纯函数折算正确;③ store 动作「先问后扣」且真进制。

function giveStone(n = 1e12) {
  useResources().addStone(gn(n))
}

/** 必成 / 必败 的确定性随机服务(不碰 Math.random,可回放) */
function fixed(ok: boolean): RandomService {
  return {
    next: () => 0.5,
    chance: () => ok,
    float: (lo) => lo,
    int: (lo) => lo,
    pick: (arr) => arr[0],
    weighted: (arr) => arr[0]
  }
}

describe('法宝成长表(§6.2–6.5)', () => {
  it('子技能池 = §3.5 那八门,且不含任何法宝主技能', () => {
    const pool = subSkillPool()
    expect(pool.length).toBe(8)
    for (const name of ['御剑术', '北冥剑气', '寒冰诀', '天外飞仙', '佛光普照', '神剑', '归元', '破魔']) {
      const hit = SKILLS.find((s) => s.name === name)
      expect(hit, `${name} 不在 skills 表`).toBeTruthy()
      expect(pool).toContain(hit!.id)
    }
    for (const a of ARTIFACT_SKILLS) expect(pool).not.toContain(a.skillId)
  })

  it('淬炼隐藏属性节点 = 装备淬炼同尺(10 / 20 / 40)', () => {
    expect(TEMPER_CAP_BASE).toBe(30)
    expect(TEMPER_CAP_MAX).toBe(40)
    expect(TEMPER_HIDDEN_STEPS.map((s) => s.level)).toEqual([10, 20, 40])
    expect(attachmentHiddenAffixes(9)).toEqual([])
    expect(attachmentHiddenAffixes(10)).toEqual(TEMPER_HIDDEN_STEPS.slice(0, 1).map((s) => s.affixId))
    expect(attachmentHiddenAffixes(40)).toEqual(TEMPER_HIDDEN_STEPS.map((s) => s.affixId))
  })
})

describe('法宝成长纯函数(§6.2–6.4)', () => {
  const base = (): TreasureGrowth => freshTreasureGrowth()

  it('主技能等级 = 灌魔 + 配件 + 秘籍,封顶 5;越界钳制', () => {
    const g = base()
    expect(mainSkillLevelOf(g)).toBe(1)
    expect(mainSkillLevelOf({ ...g, mainLv: TREASURE_MAIN_LV_MAX })).toBe(3)
    const partOn = { ...g, part: { ...g.part, on: true } }
    expect(mainSkillLevelOf({ ...g, mainLv: 3, part: partOn.part })).toBe(4)
    expect(mainSkillLevelOf({ ...g, mainLv: 3, part: partOn.part, manual: { ...g.manual, on: true } })).toBe(TREASURE_MAIN_LV_CAP)
    expect(mainSkillLevelOf({ ...g, mainLv: 99, part: partOn.part, manual: { ...g.manual, on: true } })).toBe(TREASURE_MAIN_LV_CAP)
  })

  it('配件只抬气血、秘籍只抬真元;未装备一律不生效', () => {
    const g = base()
    expect(treasureModsOf({ ...g, part: { ...g.part, temper: 10 } }).hpPct ?? 0).toBe(0)
    expect(treasureModsOf({ ...g, part: { ...g.part, on: true, temper: 10 } }).hpPct)
      .toBeCloseTo(10 * TREASURE_PART_HP_PCT_PER_LV)
    expect(treasureYuanOf(g)).toBe(0)
    expect(treasureYuanOf({ ...g, manual: { ...g.manual, on: true, temper: 10 } }))
      .toBeCloseTo(10 * TREASURE_MANUAL_YUAN_PER_LV)
  })

  it('血练按方向折算:面板 mods 或真元,各自按进度线性', () => {
    const g = base()
    const atk = { ...g, blood: { ...g.blood, attack: TREASURE_BLOOD_CAP } }
    expect(treasureModsOf(atk).attackPct).toBeCloseTo(TREASURE_BLOOD_CAP * 0.015)
    const yuan = { ...g, blood: { ...g.blood, yuan: 4 } }
    expect(treasureYuanOf(yuan)).toBeCloseTo(4 * 150)
  })

  it('法宝技能缩放:1 级 / 1 级主技能 = 基准(逐字等价旧行为)', () => {
    const raw = skillToCombat('fengshenbang')!
    expect(artifactCombatOf('fengshenbang', base())).toEqual(raw)
    expect(artifactCombatOf('fengshenbang')).toEqual(raw)
    expect(artifactCombatOf('not_a_skill')).toBeUndefined()
  })

  it('主技能等级抬控制、法宝等级抬伤害,各走各的', () => {
    const raw = skillToCombat('fengshenbang')!
    const up = scaleArtifactCombat(raw, TREASURE_MAIN_LV_CAP, 1)
    expect(up.controlValue!).toBeGreaterThan(raw.controlValue!)
    const lv = scaleArtifactCombat(raw, 1, TREASURE_LV_MAX)
    expect(lv.mult).toBeGreaterThan(raw.mult)
    expect(lv.controlValue).toBe(raw.controlValue)
  })

  it('坏档自愈:越界等级 / 坏附件 / 未知子技能一律洗掉,不连累整件', () => {
    const washed = sanitizeTreasureGrowth({
      lv: 999, mainLv: 99, miwenCount: -5,
      subs: ['yujianshu', 'yujianshu', 'caihong', 'nope'],
      part: { on: true, temper: 999, cap: 999 },
      manual: 'bad',
      bloodDir: 'nope', blood: { attack: 999, stun: -3 }
    })!
    expect(washed.lv).toBe(TREASURE_LV_MAX)
    expect(washed.mainLv).toBe(TREASURE_MAIN_LV_MAX)
    expect(washed.miwenCount).toBe(0)
    expect(washed.subs).toEqual(['yujianshu']) // 去重 + 剔法宝主技能 + 剔未知
    expect(washed.part.cap).toBe(TEMPER_CAP_MAX)
    expect(washed.part.temper).toBe(TEMPER_CAP_MAX)
    expect(washed.manual.on).toBe(false)
    expect(washed.bloodDir).toBe('attack')
    expect(washed.blood.attack).toBe(TREASURE_BLOOD_CAP)
    expect(washed.blood.stun).toBe(0)
    expect(sanitizeTreasureGrowth(null)).toBeUndefined()
  })
})

describe('法宝成长动作(§6.2–6.4,先问后扣)', () => {
  beforeEach(() => {
    freshStores()
    giveStone()
  })

  function own(id = 'fengshenbang') {
    const cult = useCultivation()
    expect(cult.grantArtifactSkill(id)).toBe(true)
    return cult
  }

  it('寻获即给成长账(1 级起步)', () => {
    const cult = own()
    expect(cult.treasureGrowth.fengshenbang).toBeTruthy()
    expect(cult.treasureGrowth.fengshenbang.lv).toBe(1)
  })

  it('升级法宝:封顶 35;钱不够一分不动', () => {
    const cult = own()
    for (let i = 1; i < TREASURE_LV_MAX; i++) expect(cult.treasureLevelUp('fengshenbang').ok).toBe(true)
    expect(cult.treasureGrowth.fengshenbang.lv).toBe(TREASURE_LV_MAX)
    expect(cult.treasureLevelUp('fengshenbang').ok).toBe(false)

    useResources().spiritStone = gn(0)
    const cult2 = own('caihong')
    const before = cult2.treasureGrowth.caihong.lv
    expect(cult2.treasureLevelUp('caihong').ok).toBe(false)
    expect(cult2.treasureGrowth.caihong.lv).toBe(before)
  })

  it('灌魔1(太一石):优先主技能到 3,再用则补一门子技能', () => {
    const cult = own()
    const inv = useInventory()
    expect(cult.gumo1('fengshenbang').ok).toBe(false) // 无太一石
    inv.addMaterial(TAIYI_STONE_ID, 10)
    expect(cult.gumo1('fengshenbang').kind).toBe('main')
    expect(cult.treasureGrowth.fengshenbang.mainLv).toBe(2)
    cult.gumo1('fengshenbang')
    expect(cult.treasureGrowth.fengshenbang.mainLv).toBe(TREASURE_MAIN_LV_MAX)
    const r = cult.gumo1('fengshenbang')
    expect(r.kind).toBe('sub')
    expect(cult.treasureGrowth.fengshenbang.subs.length).toBe(1)
    expect(subSkillPool()).toContain(cult.treasureGrowth.fengshenbang.subs[0])
  })

  it('灌魔2(玄真石):调配子技能种类;重复 / 非池一律拒绝', () => {
    const cult = own()
    const inv = useInventory()
    expect(cult.gumo2('fengshenbang', 'yujianshu').ok).toBe(false) // 无玄真石
    inv.addMaterial(XUANZHEN_STONE_ID, 20)
    expect(cult.gumo2('fengshenbang', 'caihong').ok).toBe(false) // 法宝主技能不可当子技能
    expect(cult.gumo2('fengshenbang', 'yujianshu').ok).toBe(true)
    expect(cult.gumo2('fengshenbang', 'yujianshu').ok).toBe(false) // 已在册
    for (const s of subSkillPool()) if (!cult.treasureGrowth.fengshenbang.subs.includes(s)) cult.gumo2('fengshenbang', s)
    expect(cult.treasureGrowth.fengshenbang.subs.length).toBe(TREASURE_SUB_MAX)
    const first = cult.treasureGrowth.fengshenbang.subs[0]
    const spare = subSkillPool().find((s) => !cult.treasureGrowth.fengshenbang.subs.includes(s))!
    const rep = cult.gumo2('fengshenbang', spare)
    expect(rep.replaced).toBe(first)
    expect(cult.treasureGrowth.fengshenbang.subs).toContain(spare)
  })

  it('卸子技能免费;太一密文石 150 颗保底主技能满 3', () => {
    const cult = own()
    const inv = useInventory()
    inv.addMaterial(XUANZHEN_STONE_ID, 1)
    cult.gumo2('fengshenbang', 'yujianshu')
    expect(cult.removeSub('fengshenbang', 'yujianshu').ok).toBe(true)
    expect(cult.removeSub('fengshenbang', 'yujianshu').ok).toBe(false)

    expect(cult.miwen('fengshenbang', 10).ok).toBe(false) // 无密文石
    inv.addMaterial(MIWEN_STONE_ID, TREASURE_MIWEN_GUARANTEE)
    const r = cult.miwen('fengshenbang', TREASURE_MIWEN_GUARANTEE, fixed(false))
    expect(r.ok).toBe(true)
    expect(r.leveled).toBe(true)
    expect(cult.treasureGrowth.fengshenbang.mainLv).toBe(TREASURE_MAIN_LV_MAX)
    expect(cult.treasureGrowth.fengshenbang.miwenCount).toBe(TREASURE_MIWEN_GUARANTEE)
  })

  it('配件装备后主技能 +1;淬炼封顶当前上限,天机重铸石开路至 40', () => {
    const cult = own()
    const inv = useInventory()
    expect(cult.equipAttachment('fengshenbang', 'part', true).ok).toBe(true)
    expect(cult.treasureMainLv('fengshenbang')).toBe(2)

    for (let i = 0; i < TEMPER_CAP_BASE; i++) expect(cult.temperAttachment('fengshenbang', 'part').ok).toBe(true)
    expect(cult.treasureGrowth.fengshenbang.part.temper).toBe(TEMPER_CAP_BASE)
    expect(cult.temperAttachment('fengshenbang', 'part').ok).toBe(false) // 已满
    expect(cult.reforgeAttachment('fengshenbang', 'part').ok).toBe(false) // 无重铸石
    inv.addMaterial(TIANJI_STONE_ID, REFORGE_STONE_COST)
    expect(cult.reforgeAttachment('fengshenbang', 'part').ok).toBe(true)
    expect(cult.treasureGrowth.fengshenbang.part.temper).toBe(0)
    expect(cult.treasureGrowth.fengshenbang.part.cap).toBe(TEMPER_CAP_BASE + 1)
    // 未满上限时不可重铸(先问后扣,连材料都不动)
    expect(cult.reforgeAttachment('fengshenbang', 'part').ok).toBe(false)
  })

  it('归元:耗 1 归元灵玉,淬炼清零、上限不变', () => {
    const cult = own()
    const inv = useInventory()
    expect(cult.guiyuan('fengshenbang', 'manual').ok).toBe(false) // 淬炼为零
    cult.equipAttachment('fengshenbang', 'manual', true)
    cult.temperAttachment('fengshenbang', 'manual')
    cult.temperAttachment('fengshenbang', 'manual')
    const cap = cult.treasureGrowth.fengshenbang.manual.cap
    expect(cult.guiyuan('fengshenbang', 'manual').ok).toBe(false) // 无灵玉
    inv.addMaterial(GUIYUAN_JADE_ID, TREASURE_GUIYUAN_COST)
    expect(cult.guiyuan('fengshenbang', 'manual').ok).toBe(true)
    expect(cult.treasureGrowth.fengshenbang.manual.temper).toBe(0)
    expect(cult.treasureGrowth.fengshenbang.manual.cap).toBe(cap)
  })

  it('血练:方向须练满方可换向;失败也耗料', () => {
    const cult = own()
    const inv = useInventory()
    expect(cult.bloodTrain('fengshenbang').ok).toBe(false) // 无料
    inv.addMaterial(TREASURE_SOUL_ID, 100)
    inv.addMaterial(TREASURE_ZHICHI_ID, 100)
    inv.addMaterial(TREASURE_SHAHUA_ID, 100)

    expect(cult.bloodSwitch('fengshenbang', 'defense').ok).toBe(false) // 当前方向未满
    for (let i = 0; i < TREASURE_BLOOD_CAP; i++) {
      const r = cult.bloodTrain('fengshenbang', fixed(true))
      expect(r.ok).toBe(true)
      expect(r.gained).toBe(true)
    }
    expect(cult.treasureGrowth.fengshenbang.blood.attack).toBe(TREASURE_BLOOD_CAP)
    expect(cult.bloodTrain('fengshenbang', fixed(true)).ok).toBe(false) // 满，须先换向

    expect(cult.bloodSwitch('fengshenbang', 'defense').ok).toBe(true)
    expect(cult.treasureGrowth.fengshenbang.bloodDir).toBe('defense')
    expect(cult.bloodSwitch('fengshenbang', 'defense').ok).toBe(false) // 已在此方向

    const souls = inv.materialCount(TREASURE_SOUL_ID)
    const fail = cult.bloodTrain('fengshenbang', fixed(false))
    expect(fail.ok).toBe(true)
    expect(fail.gained).toBe(false)
    expect(inv.materialCount(TREASURE_SOUL_ID)).toBe(souls - 1) // 失败也耗料
    expect(cult.treasureGrowth.fengshenbang.blood.defense).toBe(0)
  })
})

describe('法宝成长战斗接线(§6.2–6.4)', () => {
  beforeEach(() => {
    freshStores()
    giveStone()
  })

  function ownWorn(id = 'fengshenbang') {
    const cult = useCultivation()
    cult.grantArtifactSkill(id)
    cult.alignSlots()
    cult.equipSkill(0, id)
    return cult
  }

  it('只有佩于技能位的法宝才把成长折算进主角面板,取下即失效', () => {
    const cult = useCultivation()
    const inv = useInventory()
    cult.grantArtifactSkill('fengshenbang')
    inv.addMaterial(TAIYI_STONE_ID, 5)
    inv.addMaterial(TREASURE_SOUL_ID, 20)
    inv.addMaterial(TREASURE_ZHICHI_ID, 20)
    cult.equipAttachment('fengshenbang', 'part', true)
    for (let i = 0; i < 10; i++) cult.temperAttachment('fengshenbang', 'part')
    for (let i = 0; i < 5; i++) cult.bloodTrain('fengshenbang', fixed(true))

    expect(cult.treasureMods.hpPct ?? 0).toBe(0) // 未上技能位 → 不计
    cult.alignSlots()
    cult.equipSkill(0, 'fengshenbang')
    expect(cult.treasureMods.hpPct ?? 0).toBeGreaterThan(0)
    expect(usePlayer().finalStats.mods.attackPct ?? 0).toBeGreaterThan(0) // 血练攻击进面板
    cult.unequipSkill(0)
    expect(cult.treasureMods.hpPct ?? 0).toBe(0)
  })

  it('秘籍淬炼 / 血练真元 进快照 yuan(基线 + 成长)', () => {
    const cult = ownWorn()
    expect(buildPlayerSnap().yuan).toBe(DEFAULT_BATTLE_YUAN)
    cult.equipAttachment('fengshenbang', 'manual', true)
    cult.temperAttachment('fengshenbang', 'manual')
    expect(cult.treasureYuan).toBe(TREASURE_MANUAL_YUAN_PER_LV)
    expect(buildPlayerSnap().yuan).toBe(DEFAULT_BATTLE_YUAN + TREASURE_MANUAL_YUAN_PER_LV)
  })

  it('技能位上的法宝招式按主技能等级抬高控制(数值唯一出口)', () => {
    const cult = ownWorn()
    const inv = useInventory()
    const base = skillToCombat('fengshenbang')!.controlValue!
    expect(cult.slotSkills[0].controlValue).toBe(base)
    inv.addMaterial(TAIYI_STONE_ID, 5)
    cult.gumo1('fengshenbang')
    cult.gumo1('fengshenbang')
    expect(cult.slotSkills[0].controlValue!).toBeGreaterThan(base)
    expect(buildPlayerSnap().skills.some((s) => (s.controlValue ?? 0) > base)).toBe(true)
  })

  it('转世:成长账随法宝不散,技能位清空', () => {
    const cult = ownWorn()
    const inv = useInventory()
    inv.addMaterial(TAIYI_STONE_ID, 5)
    cult.gumo1('fengshenbang')
    const mainLv = cult.treasureGrowth.fengshenbang.mainLv
    cult.resetForRebirth()
    expect(cult.ownedArtifactSkills).toContain('fengshenbang')
    expect(cult.treasureGrowth.fengshenbang.mainLv).toBe(mainLv)
    expect(cult.skillSlots.every((s) => !s)).toBe(true)
  })

  it('sanitize:只留已寻获法宝的成长账;缺账补新,坏账整条抹掉', () => {
    const cult = useCultivation()
    cult.grantArtifactSkill('fengshenbang')
    cult.treasureGrowth = {
      fengshenbang: { lv: 999 } as TreasureGrowth,
      zhuxianjian: freshTreasureGrowth(),
      nope: {} as TreasureGrowth
    }
    cult.sanitize()
    expect(Object.keys(cult.treasureGrowth)).toEqual(['fengshenbang'])
    expect(cult.treasureGrowth.fengshenbang.lv).toBe(TREASURE_LV_MAX)
    expect(cult.treasureGrowth.fengshenbang.part.cap).toBe(TEMPER_CAP_BASE)

    // 已寻获却缺账 → 补一份新的(旧档零迁移)
    cult.treasureGrowth = {}
    cult.sanitize()
    expect(cult.treasureGrowth.fengshenbang.lv).toBe(1)
  })
})
