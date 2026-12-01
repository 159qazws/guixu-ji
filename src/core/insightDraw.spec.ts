import { describe, expect, it, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { prepareReincarnation, confirmReincarnation } from './reincarnation'
import { INSIGHT_PER_TALENT_DRAW, TALENT_DRAW_EXTRA_MAX } from '@/data/constants'

const ROOT = process.cwd()

// 见识换抽(ROADMAP §4.3):转世时花见识多抽天赋候选 —— 见识的第二个出口。
// 扣的是**入账后**的池子,扣完会拉低主题阶位与「见过天地」称号进度,是真取舍。

describe('见识换抽:prepare 预览', () => {
  beforeEach(() => freshStores())

  function seeded() {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', { roots: [{ element: 'wood', aptitude: 70 }], gradeName: '真灵根', growthMult: 1.0 })
    useGame().startNow(0)
    return player
  }

  it('见识不足时不产生额外候选', () => {
    const player = seeded()
    player.reincarnation.insight = 5 // 入账后 5+major(0)=5,不够 12
    const view = prepareReincarnation()
    expect(view.extraTalents.length).toBe(0)
    expect(view.extraMax).toBe(0)
  })

  it('见识足够 1 份时产生 1 张额外候选', () => {
    const player = seeded()
    player.reincarnation.insight = 12
    const view = prepareReincarnation()
    expect(view.extraTalents.length).toBe(1)
    expect(view.extraMax).toBe(1)
    expect(view.insight).toBe(12)
  })

  it('见识足够 2 份时产生 2 张额外候选(达上限)', () => {
    const player = seeded()
    player.reincarnation.insight = 24
    const view = prepareReincarnation()
    expect(view.extraTalents.length).toBe(2)
    expect(view.extraMax).toBe(2)
  })

  it('见识远超上限时仍只给 TALENT_DRAW_EXTRA_MAX 张', () => {
    const player = seeded()
    player.reincarnation.insight = 1000
    const view = prepareReincarnation()
    expect(view.extraTalents.length).toBe(TALENT_DRAW_EXTRA_MAX)
    expect(view.extraMax).toBe(TALENT_DRAW_EXTRA_MAX)
  })

  it('额外候选与基础候选不重复', () => {
    const player = seeded()
    player.reincarnation.insight = 100
    const view = prepareReincarnation()
    const baseIds = new Set(view.talents.map((t) => t.id))
    for (const extra of view.extraTalents) {
      expect(baseIds.has(extra.id)).toBe(false)
    }
  })
})

describe('见识换抽:confirm 扣账', () => {
  beforeEach(() => freshStores())

  function seeded() {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', { roots: [{ element: 'wood', aptitude: 70 }], gradeName: '真灵根', growthMult: 1.0 })
    useGame().startNow(0)
    return player
  }

  it('不勾额外候选时见识全额入账', () => {
    const player = seeded()
    player.reincarnation.insight = 10
    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id, 0)).toBe(true)
    // 入账 0(major=0) + 10 = 10
    expect(player.reincarnation.insight).toBe(10)
  })

  it('勾 1 张额外候选时扣 INSIGHT_PER_TALENT_DRAW', () => {
    const player = seeded()
    player.reincarnation.insight = 20
    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id, 1)).toBe(true)
    // 入账 0 + 20 - 12 = 8
    expect(player.reincarnation.insight).toBe(20 - INSIGHT_PER_TALENT_DRAW)
  })

  it('勾 2 张额外候选时扣 2×INSIGHT_PER_TALENT_DRAW', () => {
    const player = seeded()
    player.reincarnation.insight = 30
    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id, 2)).toBe(true)
    expect(player.reincarnation.insight).toBe(30 - 2 * INSIGHT_PER_TALENT_DRAW)
  })

  it('付不起时整笔拒绝(不做部分扣款)', () => {
    const player = seeded()
    player.reincarnation.insight = 10 // 入账后 10,不够 12
    const view = prepareReincarnation()
    // prepare 时 extraMax=0,extraTalents=[];但调用方可能硬塞 extraDraws=1
    expect(confirmReincarnation(view.talents[0].id, 1)).toBe(false)
    // 拒绝后见识不变
    expect(player.reincarnation.insight).toBe(10)
  })

  it('勾的张数超过上限时拒绝', () => {
    const player = seeded()
    player.reincarnation.insight = 30
    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id, 3)).toBe(false)
    expect(player.reincarnation.insight).toBe(30)
  })

  it('额外候选 id 也可作为 talentId 提交', () => {
    const player = seeded()
    player.reincarnation.insight = 30
    const view = prepareReincarnation()
    if (view.extraTalents.length > 0) {
      const extraId = view.extraTalents[0].id
      expect(confirmReincarnation(extraId, 1)).toBe(true)
      expect(player.reincarnation.talentIds).toContain(extraId)
    }
  })
})

describe('见识换抽:接线审计(漏一个即红灯)', () => {
  it('DeathDialog 真的有换抽区并把张数传给 confirm', () => {
    const src = readFileSync(join(ROOT, 'src', 'components', 'DeathDialog.vue'), 'utf8')
    expect(src).toContain('data-block="insight-draw"')
    expect(src).toContain('confirmReincarnation(chosen.value, claimed.value.length)')
    expect(src).toContain('extraTalents')
  })

  it('转世扣账走单一口径(insightGainOf / extraDrawMax,不另算一套)', () => {
    const src = readFileSync(join(ROOT, 'src', 'core', 'reincarnation.ts'), 'utf8')
    expect(src).toContain('insightGainOf(player)')
    expect(src).toContain('extraDrawMax(')
    expect(src).toContain('insightGain - cost')
  })
})

// 破境强化(2026-10):劫中出招 / 逐道演出 / 劫前准备 / 破境气象 —— UI 接线审计(漏一处即红灯)。
// 一次改涉及三处界面,分散写断言不如集中守一道线:界面必须真读 core 的读数与唯一出口,
// 不许自己拼数值、不许漏挂子块(此前「定义了无人调用」正是靠这类断言拦下)。
describe('破境强化:UI 接线审计', () => {
  it('BreakthroughDialog 双模式:进行态读 player.tribRun,出招走 tribRunSkill', () => {
    const src = readFileSync(join(ROOT, 'src', 'components', 'BreakthroughDialog.vue'), 'utf8')
    expect(src).toContain("const run = computed(() => player.tribRun)")
    expect(src).toContain('data-block="trib-run"')
    expect(src).toContain('data-block="trib-skills"')
    expect(src).toContain('v-for="s in skills"')
    expect(src).toContain('@click="useSkill(s.def.id)"')
    expect(src).toContain('tribRunSkill(id)')
    // 读数来源必须是 core,不在组件里自算
    expect(src).toContain('peekTribWave(run.value)')
    expect(src).toContain('skillUsable(r, def.id)')
    expect(src).toContain('tribSkillCost(def.id, r.fromMajor)')
  })

  it('静态战报里有破境气象与逐道预计线,且走 data 表', () => {
    const src = readFileSync(join(ROOT, 'src', 'components', 'BreakthroughDialog.vue'), 'utf8')
    expect(src).toContain('data-block="bt-phenomenon"')
    expect(src).toContain('data-block="trib-forecast-line"')
    expect(src).toContain('realmPhenomenonOf(realmId.value)')
    expect(src).toContain('tribWaveForecast(')
  })

  it('CultivationView 有备劫清单与备劫物按钮,且读 core/data 不自己算', () => {
    // 拆分后突破卡整块搬进 views/cultivation/BreakthroughCard.vue(外壳只摆放)
    const src = readFileSync(join(ROOT, 'src', 'views', 'cultivation', 'BreakthroughCard.vue'), 'utf8')
    expect(src).toContain('data-block="bt-checklist"')
    expect(src).toContain('data-block="bt-augment"')
    expect(src).toContain('data-block="bt-run-hint"')
    expect(src).toContain('v-for="it in plan.checklist"')
    expect(src).toContain('v-for="p in prepChips"')
    expect(src).toContain('usePrep(id, player.major)')
    expect(src).toContain('prepActive(def.id)')
    expect(src).toContain('tribPrepCost(def.id, player.major)')
    expect(src).toContain('@click="doPrep(p.def.id)"')
  })

  it('App 外壳按 ui.breakthrough 或 player.tribRun 挂载渡劫弹窗(进行态也看得见)', () => {
    const src = readFileSync(join(ROOT, 'src', 'App.vue'), 'utf8')
    expect(src).toContain('<BreakthroughDialog v-if="ui.breakthrough || player.tribRun" />')
  })

  it('图鉴「天劫」节真的挂在 CodexTab 上,读 player 的见闻记录', () => {
    const src = readFileSync(join(ROOT, 'src', 'views', 'character', 'CodexTab.vue'), 'utf8')
    // 分册范式后标签带本册进度,故只钉 key 与「天劫」字样,不钉死整串模板
    expect(src).toContain("{ key: 'trib', label: `天劫 ")
    expect(src).toContain('codexTribulations(player.seenTribKinds, player.seenTribAugments)')
    expect(src).toContain("v-else-if=\"active === 'trib'\"")
  })

  it('图鉴「灵兽」册真的挂在 CodexTab 上,收得口径读 player.ownedPetIds', () => {
    const src = readFileSync(join(ROOT, 'src', 'views', 'character', 'CodexTab.vue'), 'utf8')
    expect(src).toContain("{ key: 'pet'")
    expect(src).toContain('codexPets(player.ownedPetIds)')
    expect(src).toContain("v-if=\"active === 'pet'\"")
  })

  it('修行簿「道基铭刻」真展示,且来自 meta 视图(不另存真值)', () => {
    const src = readFileSync(join(ROOT, 'src', 'components', 'MetaGrowthPanel.vue'), 'utf8')
    expect(src).toContain('data-meta-rec="epitaph"')
    expect(src).toContain('view.records.epitaph')
  })
})
