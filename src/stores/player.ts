import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { gn, gnAdd, gnMulN, gnSubClamp, gnValue, type GNum } from '@/utils/gnum'
import { persistConfig } from '@/utils/storage'
import type { DaoPathId, LinggenProfile } from '@/types'
import { ELEMENTS } from '@/data/linggen'
import { profileFromLegacy } from '@/core/linggenGen'
import { affinityLines as affinityLinesOf, rootElements } from '@/core/linggenAffinity'
import { talentDef } from '@/data/talents'
import { PET_LEVEL_MAX, PET_RANK_MAX, PET_STAR_MAX, petDef, petDuplicateEssence, petRankMaxOf } from '@/data/pets'
import { canLearnSkill, nextGrowthStep, petSkillMods, petStarCostOf } from '@/core/petTraining'
import { FUSE_MARK_MAX, FUSE_SCAR_MAX, fuseMarkMods } from '@/data/petFusion'
import { fuseCost, fusePreview, rollFuse } from '@/core/petFusion'
import { PET_EGG_MATERIAL_ID, eggPathOf } from '@/data/petSource'
import { expeditionDef, rollExpedition, type ExpeditionReward, type PetExpedition } from '@/data/petExpedition'
import { createRandom, type RandomService } from '@/utils/random'
import { MAX_MAJOR, REALMS, SUB_NAMES, lifespanOf, realmDef, worldOf } from '@/data/realms'
import { CONSOLIDATE_TASKS } from '@/data/btConsolidate'
import { checkDaoName, daoNameMods } from '@/data/daoName'
import { CHAINS } from '@/data/chains'
import { MAINLINE_REGIONS } from '@/data/regions'
import { CYCLE_MAX_SLOTS } from '@/data/gongfaCycles'
import { gateMods } from '@/data/realmGates'
import { lifeStarMods } from '@/core/ziwei'
import {
  DAO_FRUIT_COMBAT_BONUS, DAO_FRUIT_COMBAT_CAP, DAO_FRUIT_CULT_BONUS, DAO_FRUIT_SOFT_EXP, PET_EGG_INCUBATE_SEC, SUB_PER_MAJOR,
  TRIB_WAVE_NOISE
} from '@/data/constants'
import {
  baseCombatStats, baseCultPerSec, baseQiRegen, daoFruitGain, expRequirement, powerScore, qiCap, tribulationWaves
} from '@/core/formulas'
import { computeFinalStats, qiRegenMultiplier, cultivationMultiplier, type FinalStats } from '@/core/statsCalc'
import { bestTitleId, isTitleUnlocked, titleDef, unlockedTitles as listUnlockedTitles, type TitleCtx, type TitleDef } from '@/data/titles'
import { useCultivation } from './cultivation'
import { useDongfu } from './dongfu'
import { useInventory } from './inventory'
import { useResources } from './resources'
import { useGame } from './game'
import { useAdventure } from './adventure'

import type { DivinationState } from '@/core/divination'
import type { TribChannelState } from '@/core/tribulationChannel'
import type { TribRunState } from '@/core/tribulationRun'
import { TRIBULATIONS } from '@/data/tribulations'
import { sanitizeTribAugmentId } from '@/data/tribulationAugments'
import { mentorDef } from '@/data/mentors'
import { readingMods, readingFromState } from '@/core/divination'

export interface Reincarnation {
  count: number
  daoFruit: number
  talentIds: string[]
  insight: number
  lives: { life: number; reachedMajor: number; diedAtAge: number; daoFruitGain: number }[]
  themeId?: string
}

// 玩家:境界/修为/寿元/轮回。finalStats 是全游戏唯一的「面板真值」,
// 战斗快照、渡劫折算、战力评级都从这一个 computed 出 —— 不许旁路。

export const usePlayer = defineStore('player', () => {
  const name = ref('无名散修')
  const linggenId = ref<string>('wood')
  /** 灵根画像(1~5 根);旧档只有 linggenId 时由 sanitize 补全 */
  const linggen = ref<LinggenProfile>(profileFromLegacy('wood'))
  const major = ref(0)
  const sub = ref(0)
  const exp = ref<GNum>({ m: 0, e: 0 })
  const ageYears = ref(16)
  const lifespanBonusYears = ref(0)
  const petId = ref<string>('')
  /** 已收服的灵兽:先获得,才能随行(见 data/petSource.ts) */
  const ownedPetIds = ref<string[]>([])
  /** 蛋中孵化:正在孵的兽与破壳时刻(§2.3 蛋中孵化)。null = 没在孵 */
  const incubating = ref<{ petId: string; endsAt: number } | null>(null)
  /** 在外的远征队(同时只容一队;null = 都在家) */
  const petExpedition = ref<PetExpedition | null>(null)
  /**
   * 灵兽养成(修炼/进化/神通):每只兽各记一份,和「已收服」一样跨世保留。
   * 修炼层与进化档只改它自己的出战折算(见 data/pets 的 petGrownRatio);
   * 神通装配的词条并入 petMods —— 与本体 mods **同处合并**,不新开注入路径。
   */
  const petLevels = ref<Record<string, number>>({})
  const petRanks = ref<Record<string, number>>({})
  const petSkillIds = ref<Record<string, string>>({})
  /** 合契印记层数(成一次 +1)与契痕道数(败一次 +1;成则清零) */
  const petFuseMarks = ref<Record<string, number>>({})
  const petFuseScars = ref<Record<string, number>>({})
  /**
   * 灵魄与星阶:重复获得的同种灵兽不再无声丢弃,化作灵魄;灵魄只用于点亮星阶。
   * 星阶仍只抬「折成比例」这一根既有尺子(见 data/pets 的 petGrownRatio),
   * 不新增属性注入路径。二者与灵兽养成一样跨世保留。
   */
  const petEssence = ref(0)
  const petStars = ref<Record<string, number>>({})
  const titleId = ref<string>('')
  /**
   * F-01 周天盘:已装备招式的顺序(技能名,3~5 格)。
   * 只存顺序,不存层数/增益 —— 数值每次由 core/gongfaCycle 按当前数据表现算,
   * 坏档里的旧招式名会在 sanitize 与 battle snap 两层被剔除。
   */
  const cycleOrder = ref<string[]>([])
  /**
   * 自题道号:飞升后题名一次,**终身不改**(题名即立誓)。
   * 题名给一份常驻加成(只覆盖攻/防/气运,不碰暴击与渡劫),
   * 「一次性」正是它敢给加成的原因 —— 见 data/daoName.ts 的注释。
   */
  const daoName = ref<string>('')
  /** 是否已题过名:为真则不可再改、不可抹去 */
  const daoNameSet = ref(false)
  const dead = ref(false)
  /** 在身的卦:一事不二卜,卦未过不再受卦 */
  const divination = ref<DivinationState | null>(null)
  /** 逆旅契:一世一份,签下不退 */
  /** 逆旅契:一世一份,签下不退(结构由 lifeTrialService 定义,此处只需形) */
  const lifeTrial = ref<{ trialId: string; at: number; paid: number } | null>(null)
  /** 此世之题 */
  const lifeThemeId = ref<string>('')
  /** 悟道择支计数(人生主题的 metric 之一) */
  const gongfaBranchCount = ref<Record<string, string>>({})
  /** 师承:一条方向性理念(轻词条 + 叙事),不封任何构筑 */
  const mentorId = ref<string>('')
  const winStreak = ref(0)
  const reincarnation = ref<Reincarnation>({ count: 0, daoFruit: 0, talentIds: [], insight: 0, lives: [] })
  /**
   * 破境兽关的成绩:major -> 败了几次。
   * 已斩的记在 slainBeasts(斩过之后不必再斩,直接可引劫)。
   * 败次数决定妖兽变强多少 —— 玩家选的是「加重:追加重伤 + 妖兽变强」。
   */
  const beastLosses = ref<Record<number, number>>({})
  const slainBeasts = ref<number[]>([])
  /**
   * 破境连败计数:小关连续失败次数,供「连败保底率」累加(见 core/formulas)。
   * 任何失败(含大关弃劫)+1,任一破境成功清零。只对小关生效。
   */
  const btFailStreak = ref(0)
  /**
   * 大关劫痕计数:大关渡劫失败的累积次数,供「劫痕淬体」加成累加(见 core/formulas)。
   * 大关每败一次(含弃劫)+1,渡劫成功清零 —— 只作用于大关,把「大关连败纯亏」这条
   * 边界补上,给玩家一条「越挫越厚实」的可见补偿。
   */
  const btMajorScar = ref(0)
  /**
   * 破境连击:小关/大关连续成功的次数,失败即清零(见 core/breakthrough 的 failBreakthrough)。
   * 只做正向反馈 —— 连渡越多,结算弹窗的「连渡」读数越亮,与连败保底一正一反。
   */
  const btWinStreak = ref(0)
  /**
   * 破境长线纪录(跨世累计,永不回退,转世也不清零 —— 这是「道途刻痕」,不是本世状态):
   *   · btBestWinStreak —— 历史最高连渡(生涯纪录,只增不减);
   *   · btBestFailStreak —— 历史最长连败(生涯纪录,只增不减)。
   * 供修行簿「破境记录」栏展示(见 core/metagrowth 的 records)。
   */
  const btBestWinStreak = ref(0)
  const btBestFailStreak = ref(0)
  /**
   * 境界巩固:破境成功后的「新境未稳」。未稳时下次小关破境赢面减一档,
   * 按既有 counters 增量做几件事即可坐稳(见 core/btConsolidate)。转世清空。
   */
  const btUnstable = ref(false)
  /** 境界巩固:立「未稳」那一刻的 counters 快照(增量基线,与战令任务同算法) */
  const btConsolidateBase = ref<Record<string, number>>({})
  /** 境界巩固:本境已坐稳的事 id(达标才有意义,重破境不清零进度) */
  const btConsolidateDone = ref<string[]>([])
  /**
   * 劫前试炼:本境界已斗过劫影。加成只对**这一劫**有效,
   * 破境成功后由 core/breakthrough 清空(与劫痕不同,它不是补偿而是准备)。
   */
  const btTrial = ref<{ major: number; at: number } | null>(null)
  /** 劫前试炼:各境界败于劫影的次数(只增,决定劫影多硬) */
  const btTrialFails = ref<Record<number, number>>({})
  /** 破境谱:踏入过的境界 id(跨世保留 —— 走过的路是长线收集,不随转世翻篇) */
  const btCodexRealms = ref<number[]>([])
  /** 引劫读条:大关入定引劫的进行态,到期由客户端 tick 结算(见 core/tribulationChannel) */
  const tribulationChannel = ref<TribChannelState | null>(null)
  /** 渡劫进行态:读条满后进入的逐道出招状态机(见 core/tribulationRun) */
  const tribRun = ref<TribRunState | null>(null)
  /**
   * 渡劫见闻(图鉴"渡劫"节):引过什么劫型、撞见过什么劫种附加层。
   * 写入点在**开劫那一刻**(见 core/breakthrough 的 startTribRun)——
   * 「照面即入册」与敌人图鉴同一纪律,且跨世保留(见过就是见过)。
   */
  const seenTribKinds = ref<string[]>([])
  const seenTribAugments = ref<string[]>([])
  /**
   * 道基铭刻:最近一次渡劫留下的四字评语(由劫中池底深度与出招次数派生,见 core/tribulationRun)。
   * 纯身份记录 —— **不挂任何加成**(守 metaProviderMods 唯一出口这条红线),
   * 只折进修行簿展示,让「这一劫是怎么渡过来的」留个痕迹。
   */
  const tribEpitaph = ref('')

  // ---------- 境界 ----------
  const realm = computed(() => realmDef(major.value))
  const realmName = computed(() => `${realm.value.name}·${SUB_NAMES[Math.min(sub.value, SUB_NAMES.length - 1)]}`)
  const expReq = computed(() => expRequirement(major.value, sub.value))
  const expFull = computed(() => gnValue(exp.value) >= gnValue(expReq.value))
  const expOverflow = computed(() => gnSubClamp(exp.value, expReq.value))
  const isMajorStep = computed(() => sub.value >= SUB_PER_MAJOR - 1)
  const atMaxRealm = computed(() => major.value >= MAX_MAJOR && sub.value >= SUB_PER_MAJOR - 1)
  const isImmortal = computed(() => worldOf(major.value) === 'immortal')

  /** 灵根元素集合(供功法/机缘/天劫解法亲和) */
  const linggenElements = computed(() => rootElements(linggen.value.roots))
  const affinityLines = computed(() => affinityLinesOf(linggen.value.roots))

  const lifespanMax = computed(() => lifespanOf(major.value) + lifespanBonusYears.value)
  const lifespanRatio = computed(() => Math.min(1, ageYears.value / lifespanMax.value))

  // ---------- 面板真值 ----------
  const finalStats = computed<FinalStats>(() => {
    const inv = useInventory()
    const cult = useCultivation()
    const dong = useDongfu()
    const base = baseCombatStats(major.value, sub.value)
    const onTop = daoFruitCombat()
    return computeFinalStats(
      base,
      {
        attack: gn(inv.equipFlats.attack + dong.pillFlats.attack),
        defense: gn(inv.equipFlats.defense + dong.pillFlats.defense),
        maxHp: gn(inv.equipFlats.maxHp + dong.pillFlats.maxHp),
        speed: inv.equipFlats.speed + dong.pillFlats.speed, mods: inv.equipMods as never
      },
      [
        { name: '功法', mods: cult.gongfaMods as never },
        { name: '丹药/状态', mods: cult.buffMods as never },
        // 丹道:五行丹服下的常驻药力(§9.3「靠叠加渐强」)。与状态 buff 分开列,
        // 因为它不带时限、随皮囊散去(转世清空),来源与算法都不同一路。
        { name: '丹道', mods: dong.pillPanelMods as never },
        { name: '洞府/灵脉', mods: dong.panelMods as never },
        { name: '天赋', mods: talentMods() as never },
        { name: '灵兽', mods: petMods() as never },
        { name: '称号', mods: activeTitleMods() as never },
        { name: '器魂', mods: soulModsOf() as never },
        { name: '法宝', mods: artifactModsOf() as never },
        // §6.2–6.4 法宝成长链:佩于技能位的法宝经配件淬炼/隐藏属性/血练折算的面板词条。
        // 取 cult.treasureMods(本分片 setup 里已拿到 cult),不经注入 —— 它属 cultivation 分片自身派生。
        { name: '法宝成长', mods: cult.treasureMods as never },
        { name: '卦象', mods: divinationMods() as never },
        { name: '师承', mods: mentorMods() as never },
        // 成就:达成的常驻词条小奖励(由已达成集合派生,天然幂等 —— 见 data/achievements)
        { name: '成就', mods: useGame().achievementModsOf() as never },
        // F-02 道基:规则型词条,最多 3 枚;与成就同层归集 —— 战斗/渡劫/破境共用 finalStats
        { name: '道基', mods: gateMods(useGame().gateMarks) as never },
        // 随行同游者:加成来自「选择带谁上路」,非好感度数值(见 data/companions.ts)
        { name: '同游', mods: companionModsOf() as never },
        // 宗门:拜入即得的身份词条(与贡献多少无关)
        { name: '宗门', mods: sectModsOf() as never },
        // §7 道侣(女神):不出战,把力气借给主角 —— 加全基础属性
        { name: '道侣', mods: daoistModsOf() as never },
        // 道号:基础三维 + 道途呼应第四维(名号含所择道途印记字才给,见 data/daoName.ts)
        { name: '道号', mods: daoNameMods(daoName.value, daoPathIdProvider()) as never },
        // 紫微命星:一世恒定的底色(按灵根+轮回+道号确定性定),数值低于卦。
        // 原先这套数据只展示、不进面板 —— 界面写着「刻意低于卦」却一分不给。
        { name: '命星', mods: lifeStarMods(linggen.value?.roots, reincarnation.value.count, daoName.value) as never },
        // P3 长线成长:修行簿等级 + 传承阶 + 收集完成度的小幅常驻加成(由 meta 单向注入)
        { name: '长线', mods: metaModsOf() as never },
        // 古宝:供奉位上的上古遗物(本体×养炼 + 额外属性 + 套装档)。由 gubao 单向注入,
        // 与器魂/法宝/同游同一注入手法 —— player 不反向依赖 gubao,避免循环引用静默取空
        { name: '古宝', mods: gubaoModsOf() as never },
        // 神台·神通:台上神通(本体 + 升级)与组合档。由 shentai 单向注入,同法不反向依赖
        { name: '神台', mods: shentaiModsOf() as never },
        // 时装外观:各槽在穿的一件本体词条。由 shizhuang 单向注入,同法不反向依赖
        { name: '时装', mods: shizhuangModsOf() as never },
        // 心愿:已还愿那些愿的常驻词条。由 xuyuan 单向注入,同法不反向依赖
        { name: '心愿', mods: xuYuanModsOf() as never },
        // 洞天福地:府中已安入的洞天词条。由 dongtian 单向注入,同法不反向依赖
        { name: '洞天', mods: dongtianModsOf() as never }
      ],
      onTop
    )
  })

  /** 称号解锁进度快照(计数 + 境界 + 通关数),供佩戴判定与 UI */
  // 称号上下文:只取 player 自己与「单向依赖」的分片。
  // 终局类维度(道源/器魂/道痕)由 UI 侧组装后传入 —— player ↔ endgame 互为依赖,
  // 让 player 去读 endgame 会形成运行时环(取到未初始化模块)。
  const titleCtx = computed<TitleCtx>(() => {
    const adv = useAdventure()
    const dong = useDongfu()
    const inv = useInventory()
    return {
      counters: { ...useGame().counters },
      major: major.value,
      cleared: adv.cleared.length,
      daoFruit: reincarnation.value.daoFruit,
      insight: reincarnation.value.insight,
      unlocked: adv.unlocked.length,
      veinPoints: Object.values(dong.veinPoints).reduce((a: number, b: number) => a + b, 0),
      disciples: dong.hired.length,
      items: inv.items.length,
      // 这两个维度原先漏了,而「炼形者」「寻幽」「历都」正需要它们 ——
      // isTitleUnlocked 对缺失维度按 0 处理,于是那三个称号永远解不开。
      souls: soulCountOf(),
      secretClears: useGame().counters.secretClears ?? 0,
      daoSource: daoSourceOf(),
      // 宗门:累计贡献(供宗门称号解锁)。走注入 —— player 不反向依赖 sect
      sectContribution: sectContributionOf(),
      landmarkRegions: MAINLINE_REGIONS.filter((r) => adv.cleared.includes(r.id)).length,
      // 同游者个人线(P1-2):只认走完的链。断缘也算走完 —— 链进度被推到链尾,
      // 这里不去区分「好聚」与「好散」,那件事由 chain 自己的文案负责。
      chainsDone: CHAINS
        .filter((c) => (adv.eventChains[c.id] ?? 0) >= c.stages.length)
        .map((c) => c.id)
    }
  })
  const unlockedTitleList = computed<TitleDef[]>(() => listUnlockedTitles(titleCtx.value))
  const activeTitle = computed<TitleDef | undefined>(() =>
    titleId.value ? titleDef(titleId.value) : undefined
  )
  // 已解锁才生效:未达标/转世后凭资历失效时,称号不进面板
  function activeTitleMods(): Record<string, number> {
    const t = activeTitle.value
    if (!t || !isTitleUnlocked(t, titleCtx.value)) return {}
    return { ...(t.mods as Record<string, number>) }
  }
  function setTitle(id: string): boolean {
    if (!id) { titleId.value = ''; return true }
    const t = titleDef(id)
    if (!t || !isTitleUnlocked(t, titleCtx.value)) return false
    titleId.value = id
    return true
  }

  /**
   * 写周天盘顺序:去重、只留字符串、裁剪到 5 格。
   * 这里不校验「招式是否已装备」—— 装备会变,盘面可以保留;真正的可用性在 playerSnap 里按当前技能池过。
   */
  function setCycleOrder(raw: unknown): void {
    const clean: string[] = []
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item !== 'string') continue
        const name = item.trim()
        if (!name || clean.includes(name)) continue
        clean.push(name)
        if (clean.length >= CYCLE_MAX_SLOTS) break
      }
    }
    cycleOrder.value = clean
  }
  /** 达成后若当前无佩戴(或已失效)则自动戴上品阶最高的一条 */
  function autoEquipTitle() {
    const ctx = titleCtx.value
    const cur = titleId.value ? titleDef(titleId.value) : undefined
    if (cur && isTitleUnlocked(cur, ctx)) return
    titleId.value = bestTitleId(ctx)
  }

  function talentMods(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of reincarnation.value.talentIds) {
      const t = talentDef(id)
      if (t) for (const [k, v] of Object.entries(t.mods)) out[k] = (out[k] ?? 0) + v
    }
    return out
  }

  function petMods(): Record<string, number> {
    // 随行的前提是「已获得」—— 收服与随行是两回事,未经收服的灵兽不给任何加成。
    // 卡在这一处而非界面:战斗快照、历练掉落、离线结算都从 finalStats 取,漏一处就会
    // 出现「没获得却生效」的鬼加成。
    const owned = ownedPetIds.value.includes(petId.value)
    const p = petId.value && owned ? petDef(petId.value) : undefined
    if (!p) return {}
    const out: Record<string, number> = { ...(p.mods as Record<string, number>) }
    // 装配的神通在此与本体 mods **同处相加**:灵兽加成仍只有「灵兽」这一路出口
    // (finalStats 的既有宠物计算路径,见下方 mergeCombatMods),不新开注入路径。
    // 单条 ≤5%、本体 + 同键合成 ≤20%,由 core/petTraining 的自审兜底。
    const skillId = petSkillIds.value[p.id]
    if (skillId && p.skills.includes(skillId)) {
      for (const [k, v] of Object.entries(petSkillMods(skillId))) out[k] = (out[k] ?? 0) + v
    }
    // 合契印记(参考 heChongRateData):同样在此处与本体 + 神通合并,
    // 单条 ≤4%、合并后每键 ≤20%,由 core/petFusion 的自审兜底。
    const mark = petFuseMarkOf(p.id)
    if (mark > 0) {
      for (const [k, v] of Object.entries(fuseMarkMods(mark))) out[k] = (out[k] ?? 0) + v
    }
    return out
  }

  /** 师承词条(轻量,并入最终属性) */
  function mentorMods(): Record<string, number> {
    const def = mentorId.value ? mentorDef(mentorId.value) : undefined
    return def ? { ...(def.mods as Record<string, number>) } : {}
  }

  /** 落契:扣道果 + 落身(判定由 core/lifeTrialService 负责,此处只管执行) */
  function signTrialInternal(trialId: string, cost: number): boolean {
    if (lifeTrial.value) return false
    if (!spendDaoFruit(cost)) return false
    lifeTrial.value = { trialId, at: Date.now(), paid: cost }
    return true
  }

  function setMentor(id: string): boolean {
    if (id && !mentorDef(id)) return false
    mentorId.value = id
    return true
  }

  /** 在身之卦的卦力(过期即散) */
  function divinationMods(): Record<string, number> {
    const d = divination.value
    if (!d) return {}
    if (Date.now() >= d.expiresAt) { divination.value = null; return {} }
    const r = readingFromState(d)
    return r ? (readingMods(r) as Record<string, number>) : {}
  }

  /** 摇卦后落身:卦与时限都由 core/divination 给 */
  function setDivination(d: DivinationState | null) { divination.value = d }

  /** 卦是否还在身上 */
  const divinationActive = computed(() => {
    const d = divination.value
    return !!d && Date.now() < d.expiresAt
  })

  // 器魂合计:由 endgame 注册进来(player 不直接依赖 endgame —— 两者互相引用
  // 会在运行时让一方取到未初始化的模块,逆旅契就是这么静默失败的)
  let soulModsProvider: () => Record<string, number> = () => ({})
  function registerSoulModsProvider(fn: () => Record<string, number>) { soulModsProvider = fn }
  function soulModsOf(): Record<string, number> { return soulModsProvider() }

  // 法宝被动同理:由 endgame 注册进来,player 不反向依赖
  let artifactModsProvider: () => Record<string, number> = () => ({})
  function registerArtifactModsProvider(fn: () => Record<string, number>) { artifactModsProvider = fn }
  function artifactModsOf(): Record<string, number> { return artifactModsProvider() }

  // 古宝词条:由 gubao 分片注册进来(player 不反向依赖 gubao,避免循环引用静默取空模块)
  let gubaoModsProvider: () => Record<string, number> = () => ({})
  function registerGubaoModsProvider(fn: () => Record<string, number>) { gubaoModsProvider = fn }
  function gubaoModsOf(): Record<string, number> { return gubaoModsProvider() }

  // 神台词条:由 shentai 分片注册进来(同上,单向注入)
  let shentaiModsProvider: () => Record<string, number> = () => ({})
  function registerShentaiModsProvider(fn: () => Record<string, number>) { shentaiModsProvider = fn }
  function shentaiModsOf(): Record<string, number> { return shentaiModsProvider() }

  // 时装词条:由 shizhuang 分片注册进来(同上,单向注入)
  let shizhuangModsProvider: () => Record<string, number> = () => ({})
  function registerShizhuangModsProvider(fn: () => Record<string, number>) { shizhuangModsProvider = fn }
  function shizhuangModsOf(): Record<string, number> { return shizhuangModsProvider() }

  // 心愿词条:由 xuyuan 分片注册进来(同上,单向注入)
  let xuYuanModsProvider: () => Record<string, number> = () => ({})
  function registerXuYuanModsProvider(fn: () => Record<string, number>) { xuYuanModsProvider = fn }
  function xuYuanModsOf(): Record<string, number> { return xuYuanModsProvider() }

  // 洞天词条:由 dongtian 分片注册进来(同上,单向注入)
  let dongtianModsProvider: () => Record<string, number> = () => ({})
  function registerDongtianModsProvider(fn: () => Record<string, number>) { dongtianModsProvider = fn }
  function dongtianModsOf(): Record<string, number> { return dongtianModsProvider() }

  // 已凝器魂数:titleCtx 要用它解锁「炼形者」称号,同样走注入(不反向依赖 endgame)
  let soulCountProvider: () => number = () => 0
  function registerSoulCountProvider(fn: () => number) { soulCountProvider = fn }
  function soulCountOf(): number { return soulCountProvider() }

  // 道源数:titleCtx 要用它解锁「道源盈仓」(req 300)。同样注入。
  let daoSourceProvider: () => number = () => 0
  function registerDaoSourceProvider(fn: () => number) { daoSourceProvider = fn }
  function daoSourceOf(): number { return daoSourceProvider() }

  // 随行同游者的词条:由 companions 注册进来(与器魂/法宝同一注入手法 ——
  // player 不反向依赖 companions,那条循环引用会静默取到未初始化的模块)
  let companionModsProvider: () => Record<string, number> = () => ({})
  function registerCompanionModsProvider(fn: () => Record<string, number>) { companionModsProvider = fn }
  function companionModsOf(): Record<string, number> { return companionModsProvider() }

  // 宗门:同样单向注入。词条进面板、贡献供 titleCtx 解锁宗门称号
  let sectModsProvider: () => Record<string, number> = () => ({})
  function registerSectModsProvider(fn: () => Record<string, number>) { sectModsProvider = fn }
  function sectModsOf(): Record<string, number> { return sectModsProvider() }

  let sectContributionProvider: () => number = () => 0
  function registerSectContributionProvider(fn: () => number) { sectContributionProvider = fn }
  function sectContributionOf(): number { return sectContributionProvider() }

  // §7 道侣:女神加主角全基础属性、战神自身战力计入主体,均由 companions 注入(单向)
  let daoistModsProvider: () => Record<string, number> = () => ({})
  function registerDaoistModsProvider(fn: () => Record<string, number>) { daoistModsProvider = fn }
  function daoistModsOf(): Record<string, number> { return daoistModsProvider() }

  let warriorPowerProvider: () => number = () => 0
  function registerWarriorPowerProvider(fn: () => number) { warriorPowerProvider = fn }
  function warriorPowerOf(): number { return warriorPowerProvider() }

  // 道途呼应:当前所择道途 id 由 endgame 注册进来(player 不反向依赖 endgame,
  // 与器魂/法宝同一注入手法)。道号含该途印记字时,道号加成多给一维(§4.3)。
  let daoPathIdProvider: () => DaoPathId | null = () => null
  function registerDaoPathIdProvider(fn: () => DaoPathId | null) { daoPathIdProvider = fn }

  // P3 长线成长(修行簿/传承/收集)的合计:由 meta 注册进来(单向注入,手法同器魂/法宝 ——
  // player 不反向依赖 meta,那条循环引用会静默取到未初始化的模块)
  let metaModsProvider: () => Record<string, number> = () => ({})
  function registerMetaModsProvider(fn: () => Record<string, number>) { metaModsProvider = fn }
  function metaModsOf(): Record<string, number> { return metaModsProvider() }

  function daoFruitCombat(): { attackPct: number; defensePct: number; hpPct: number } {
    const fruit = reincarnation.value.daoFruit
    const bonus = Math.min(fruit ** DAO_FRUIT_SOFT_EXP * DAO_FRUIT_COMBAT_BONUS, DAO_FRUIT_COMBAT_CAP)
    return { attackPct: bonus, defensePct: bonus, hpPct: bonus }
  }

  /** 修速:灵根质地 × 面板修行词条 × 道果 × 灵气丰盈小加成(近满时+10%) */
  const cultPerSec = computed(() => {
    const res = useResources()
    const qiRich = res.qiRatio > 0.9 ? 0.1 : 0
    const panel = cultivationMultiplier(finalStats.value.mods)
    const ling = linggen.value.growthMult - 1
    const fruit = reincarnation.value.daoFruit * DAO_FRUIT_CULT_BONUS
    return baseCultPerSec(major.value, sub.value) * Math.max(0.1, panel + ling + fruit + qiRich)
  })

  const qiCapValue = computed(() => qiCap(major.value, sub.value))
  const qiRegenPerSec = computed(() => baseQiRegen(major.value) * qiRegenMultiplier(finalStats.value.mods))

  /** 机缘总加成:词条 luck + 灵根/天赋(已计入词条) */
  const luckPct = computed(() => finalStats.value.mods.luck ?? 0)
  const dropRate = computed(() => finalStats.value.mods.dropRate ?? 0)

  /** 战力:三维经 powerScore 归一,给玩家一个「我变强了吗」的单一标尺。
   *  战神道侣出战时自身战力计入主体(§7.3);女神不出战,只加面板属性。 */
  const power = computed(() =>
    powerScore(gnValue(finalStats.value.attack), gnValue(finalStats.value.defense), gnValue(finalStats.value.maxHp)) +
    warriorPowerOf()
  )

  // ---------- 变更 ----------
  function gainExp(g: GNum) {
    if (gnValue(g) <= 0) return
    exp.value = gnAdd(exp.value, g) // 不封顶:溢出是「卡境积攒」,突破时只花掉当层
  }

  function loseExpPct(pct: number) {
    exp.value = gnMulN(exp.value, Math.max(0, 1 - pct))
  }

  function setExp(v: GNum) { exp.value = v }

  /** 只花掉「当层」需求:突破前锁定需求,溢出的修为带进下一层(原作 realmBanking 红线) */
  function advanceRealm(majorStep: boolean) {
    const req = expReq.value
    if (majorStep) {
      if (isMajorStep.value && major.value < MAX_MAJOR) {
        major.value += 1
        sub.value = 0
        clearNegativeBuffs()
      } else {
        sub.value = Math.min(SUB_PER_MAJOR - 1, sub.value + 1)
      }
    } else {
      sub.value = Math.min(SUB_PER_MAJOR - 1, sub.value + 1)
    }
    exp.value = gnSubClamp(exp.value, req)
  }

  function clearNegativeBuffs() {
    useCultivation().clearNegativeBuffs()
  }

  function addAge(years: number) {
    if (dead.value) return
    ageYears.value += years
    if (ageYears.value >= lifespanMax.value) markDead()
  }

  function markDead() { dead.value = true }
  function resetDeathFlag() { dead.value = false }

  function spendDaoFruit(n: number): boolean {
    if (reincarnation.value.daoFruit < n) return false
    reincarnation.value.daoFruit -= n
    return true
  }

  /**
   * 收服一只灵兽。已收服则返回 false —— 但**不再白丢**:同种灵兽再次到手,
   * 按品阶化作灵魄(见 data/pets 的 petDuplicateEssence),供星阶消耗。
   */
  function acquirePet(id: string): boolean {
    const def = petDef(id)
    if (!def) return false
    if (ownedPetIds.value.includes(id)) {
      petEssence.value += petDuplicateEssence(def.quality)
      return false
    }
    ownedPetIds.value = [...ownedPetIds.value, id]
    return true
  }

  function ownsPet(id: string): boolean {
    return ownedPetIds.value.includes(id)
  }

  /**
   * 令灵兽随行。未收服的不可随行 —— 这是「灵兽要获取后才能随行」的兑现点。
   * 传空串 = 遣返(遣返旧兽:清空 petId;旧档可能存着「未收服却已随行」的 petId,
   * 一律在 sanitize 里清掉,由 finalStats 那一层兜底不给加成)。
   */
  function setPet(id: string): boolean {
    if (!id) { petId.value = ''; return true }
    if (!ownsPet(id)) return false
    if (petOnExpedition(id)) return false
    petId.value = id
    return true
  }

  /**
   * 蛋中孵化:开始孵一枚卵(ROADMAP §2.3 egg 来路)。
   * 先问后扣 —— 无蛋路 / 已收服 / 境界不足 / 已有在孵 / 兽卵不够,一律一步不动返回 `{ok:false}`。
   */
  function startEggHatch(id: string, now = Date.now()): { ok: boolean; reason: string } {
    const def = petDef(id)
    const path = eggPathOf(id)
    if (!def || !path) return { ok: false, reason: '此兽无蛋可孵' }
    if (ownsPet(id)) return { ok: false, reason: `已收服${def.name}` }
    if (major.value < (path.reqMajor ?? 0)) {
      return { ok: false, reason: `需${realmDef(path.reqMajor ?? 0).name}境方可孵` }
    }
    // 一次只孵一枚:在孵期间不接第二枚(与参悟「一次只参一部」同一纪律)
    if (incubating.value) return { ok: false, reason: '已有灵兽在孵' }
    const need = path.eggCount ?? 1
    if (!useInventory().spendMaterial(PET_EGG_MATERIAL_ID, need)) {
      return { ok: false, reason: `兽卵不足(需 ${need} 枚)` }
    }
    incubating.value = { petId: id, endsAt: now + PET_EGG_INCUBATE_SEC * 1000 }
    return { ok: true, reason: '' }
  }

  /** 结算孵化:到期即收服并清状态,返回孵出的兽名(未到 / 无在孵 → undefined) */
  function settleEggHatch(now = Date.now()): string | undefined {
    const st = incubating.value
    if (!st || now < st.endsAt) return undefined
    incubating.value = null
    const def = petDef(st.petId)
    if (!def) return undefined
    acquirePet(st.petId)
    return def.name
  }

  // ---------- 灵兽远征(只产材料/灵石/兽卵,不产战斗词条) ----------

  /** 某只兽是否正在外远征 */
  function petOnExpedition(id: string): boolean {
    return !!petExpedition.value?.petIds.includes(id)
  }

  /** 可派的兽:已收服、未随行、不在远征队里 */
  function idlePets(): string[] {
    return ownedPetIds.value.filter((id) => id !== petId.value && !petOnExpedition(id))
  }

  /**
   * 派出一队。先问后扣:无此远征 / 境界不足 / 已有队伍在外 / 兽不在家 / 名额不对,一步不动。
   * 随行的兽须先遣返 —— 免得「跟着你走」与「替你去跑」同时成立。
   */
  function sendExpedition(
    defId: string, petIds: readonly string[], now = Date.now()
  ): { ok: boolean; reason: string } {
    const def = expeditionDef(defId)
    if (!def) return { ok: false, reason: '无此远征' }
    if (petExpedition.value) return { ok: false, reason: '已有一队在外' }
    if (major.value < def.minMajor) return { ok: false, reason: `需${realmDef(def.minMajor).name}境方可遣队` }
    const ids = [...new Set(petIds)]
    if (ids.length === 0) return { ok: false, reason: '至少派一只兽' }
    if (ids.length > def.slots) return { ok: false, reason: `至多派 ${def.slots} 只兽` }
    for (const id of ids) {
      const pet = petDef(id)
      if (!pet) return { ok: false, reason: '查无此兽' }
      if (!ownsPet(id)) return { ok: false, reason: `${pet.name}尚未收服` }
      if (id === petId.value) return { ok: false, reason: `${pet.name}正在随行,先遣返` }
    }
    petExpedition.value = { defId, petIds: ids, startAt: now, endsAt: now + def.hours * 3_600_000 }
    return { ok: true, reason: '' }
  }

  /**
   * 领取远征奖励。未到归期一步不动;到点即掷奖,进背包与灵石账,然后队伍回营。
   * 奖励只落材料/灵石/兽卵 —— 不碰任何战斗词条。
   */
  function claimExpedition(
    now = Date.now(), rng: RandomService = createRandom()
  ): { ok: boolean; reason: string; reward?: ExpeditionReward } {
    const st = petExpedition.value
    if (!st) return { ok: false, reason: '没有在外的队伍' }
    if (now < st.endsAt) return { ok: false, reason: '尚未归期' }
    const def = expeditionDef(st.defId)
    if (!def) {
      petExpedition.value = null
      return { ok: false, reason: '远征记录已失效' }
    }
    const pets = st.petIds
      .map((id) => petDef(id))
      .filter((p): p is NonNullable<ReturnType<typeof petDef>> => !!p)
      .map((p) => ({ quality: p.quality, rank: petRankOf(p.id), level: petLevelOf(p.id) }))
    const reward = rollExpedition(def, pets, rng)
    const inv = useInventory()
    for (const [id, n] of Object.entries(reward.materials)) inv.addMaterial(id, n)
    useResources().addStone(reward.stone)
    petExpedition.value = null
    return { ok: true, reason: '', reward }
  }

  /** 提前召回:队伍回营,无奖励(点错了不至于卡住,但也不白拿) */
  function recallExpedition(): boolean {
    if (!petExpedition.value) return false
    petExpedition.value = null
    return true
  }

  // ---------- 灵兽养成(修炼 / 进化 / 神通) ----------

  function petRankOf(id: string): number {
    return Math.max(0, Math.floor(petRanks.value[id] ?? 0))
  }

  function petLevelOf(id: string): number {
    return Math.max(0, Math.floor(petLevels.value[id] ?? 0))
  }

  /** 已点亮的星阶(0~3;未收服或坏档一律 0) */
  function petStarOf(id: string): number {
    if (!ownsPet(id)) return 0
    const raw = petStars.value[id]
    return Number.isFinite(raw) ? Math.max(0, Math.min(PET_STAR_MAX, Math.floor(raw))) : 0
  }

  /**
   * 升星:灵魄 + 灵石,先验后扣。星阶只抬那只兽的出战折算(每星 +1%),
   * 封顶 3 星,不碰本体/神通/合契的词条出口。
   */
  function starUpPet(id: string): { ok: boolean; reason: string; stars: number; essence: number } {
    const def = petDef(id)
    const star = petStarOf(id)
    if (!def || !ownsPet(id)) return { ok: false, reason: '尚未收服', stars: star, essence: petEssence.value }
    const cost = petStarCostOf(def, star)
    if (!cost) return { ok: false, reason: '已至满星', stars: star, essence: petEssence.value }
    if (petEssence.value < cost.essence) {
      return {
        ok: false,
        reason: `灵魄不足(需 ${cost.essence},现有 ${petEssence.value})`,
        stars: star,
        essence: petEssence.value
      }
    }
    const res = useResources()
    if (gnValue(res.spiritStone) < cost.stones) {
      return { ok: false, reason: `灵石不足(需 ${cost.stones})`, stars: star, essence: petEssence.value }
    }
    if (!res.spendStone(gn(cost.stones))) {
      return { ok: false, reason: `灵石不足(需 ${cost.stones})`, stars: star, essence: petEssence.value }
    }
    petEssence.value -= cost.essence
    petStars.value = { ...petStars.value, [id]: star + 1 }
    return { ok: true, reason: '', stars: star + 1, essence: petEssence.value }
  }

  /** 已装配的神通(坏档或跨兽错装一律当没装;判定与 petMods 同一处) */
  function petSkillOf(id: string): string {
    const s = petSkillIds.value[id]
    const def = petDef(id)
    return s && def && def.skills.includes(s) ? s : ''
  }

  /** 下一档养成的消耗与去向(界面据此渲染唯一的「下一步」;已到头回 undefined) */
  function petNextStep(id: string) {
    const def = petDef(id)
    if (!def) return undefined
    return nextGrowthStep(def, petRankOf(id), petLevelOf(id))
  }

  /** 先问后扣:兽卵与灵石都不足时一分不动 */
  function petCanPay(eggs: number, stones: GNum): boolean {
    return useInventory().materialCount(PET_EGG_MATERIAL_ID) >= eggs
      && gnValue(stones) <= gnValue(useResources().spiritStone)
  }

  function petPay(eggs: number, stones: GNum): boolean {
    if (!petCanPay(eggs, stones)) return false
    if (!useInventory().spendMaterial(PET_EGG_MATERIAL_ID, eggs)) return false
    if (!useResources().spendStone(stones)) return false
    return true
  }

  /**
   * 修炼 / 进化:一步一档(修炼到顶才可进化)。消耗走既有兽卵与灵石,
   * 真扣真改档 —— 折叠比例随即反映到 petUnitStats 与面板。
   */
  function advancePetGrowth(id: string): { ok: boolean; reason: string; level: number; rank: number } {
    const def = petDef(id)
    if (!def) return { ok: false, reason: '查无此兽', level: 0, rank: 0 }
    if (!ownsPet(id)) return { ok: false, reason: '尚未收服', level: 0, rank: 0 }
    const step = nextGrowthStep(def, petRankOf(id), petLevelOf(id))
    if (!step) return { ok: false, reason: '已至化境', level: petLevelOf(id), rank: petRankOf(id) }
    if (!petPay(step.cost.eggs, step.cost.stones)) {
      return {
        ok: false,
        reason: `兽卵或灵石不足(需卵 ${step.cost.eggs}、灵石 ${gnValue(step.cost.stones)})`,
        level: petLevelOf(id), rank: petRankOf(id)
      }
    }
    if (step.kind === 'rank') petRanks.value = { ...petRanks.value, [id]: step.nextRank }
    else petLevels.value = { ...petLevels.value, [id]: step.nextLevel }
    return { ok: true, reason: '', level: petLevelOf(id), rank: petRankOf(id) }
  }

  /** 炼神通:装配其一(空串 = 卸下);只认它自带的那两条,不许跨兽偷学 */
  function equipPetSkill(id: string, skillId: string): boolean {
    const def = petDef(id)
    if (!def || !ownsPet(id)) return false
    if (!skillId) {
      const next = { ...petSkillIds.value }
      delete next[id]
      petSkillIds.value = next
      return true
    }
    if (!canLearnSkill(def, skillId)) return false
    petSkillIds.value = { ...petSkillIds.value, [id]: skillId }
    return true
  }

  // ---------- 合契(参考 heChongRateData「合宠率」表) ----------

  /** 已得印记层数 */
  function petFuseMarkOf(id: string): number {
    return Math.max(0, Math.min(FUSE_MARK_MAX, Math.floor(petFuseMarks.value[id] ?? 0)))
  }

  /** 已积契痕道数(失败补偿) */
  function petFuseScarOf(id: string): number {
    return Math.max(0, Math.min(FUSE_SCAR_MAX, Math.floor(petFuseScars.value[id] ?? 0)))
  }

  /** 面板要的一整套读数(礼单、成率、当前印记与契痕),所见即所得 */
  function petFuseInfo(id: string): {
    owned: boolean
    canFuse: boolean
    mark: number
    markMax: number
    scar: number
    rate: number
    eggs: number
    stones: GNum
    note: string
    reason: string
  } {
    const def = petDef(id)
    if (!def) {
      return { owned: false, canFuse: false, mark: 0, markMax: FUSE_MARK_MAX, scar: 0, rate: 0, eggs: 0, stones: gn(0), note: '', reason: '查无此兽' }
    }
    const owned = ownsPet(id)
    const mark = petFuseMarkOf(id)
    const scar = petFuseScarOf(id)
    const c = fuseCost(def)
    const rate = fusePreview(id, petRankOf(id), scar)
    if (!owned) return { owned, canFuse: false, mark, markMax: FUSE_MARK_MAX, scar, rate, eggs: c.eggs, stones: c.stones, note: c.note, reason: '尚未收服' }
    if (mark >= FUSE_MARK_MAX) return { owned, canFuse: false, mark, markMax: FUSE_MARK_MAX, scar, rate, eggs: c.eggs, stones: c.stones, note: c.note, reason: '已至满印' }
    return { owned, canFuse: true, mark, markMax: FUSE_MARK_MAX, scar, rate, eggs: c.eggs, stones: c.stones, note: c.note, reason: '' }
  }

  /**
   * 行合契之礼(成率取 core/petFusion,与面板预估同一函数)。先问后扣:
   * 未收服 / 已满印 / 兽卵或灵石不足,一律一步不动。
   * 成:印记 +1、契痕清零;败:契痕 +1(封顶)。
   */
  function fusePet(id: string, rng?: Parameters<typeof rollFuse>[4]): {
    ok: boolean
    reason: string
    success?: boolean
    rate?: number
    mark?: number
    scar?: number
    spentEggs?: number
    spentStones?: string
  } {
    const def = petDef(id)
    if (!def) return { ok: false, reason: '查无此兽' }
    if (!ownsPet(id)) return { ok: false, reason: '尚未收服' }
    if (petFuseMarkOf(id) >= FUSE_MARK_MAX) return { ok: false, reason: '已至满印,无可再契' }
    const c = fuseCost(def)
    const inv = useInventory()
    if (inv.materialCount(PET_EGG_MATERIAL_ID) < c.eggs) {
      return { ok: false, reason: `兽卵不足(需 ${c.eggs} 枚)` }
    }
    if (gnValue(c.stones) > gnValue(useResources().spiritStone)) {
      return { ok: false, reason: `灵石不足(需 ${gnValue(c.stones)})` }
    }
    const roll = rollFuse(id, petRankOf(id), petFuseMarkOf(id), petFuseScarOf(id), rng)
    if (!roll.ok) return { ok: false, reason: '已至满印,无可再契' }
    // 先问后扣:两样都在,才真扣
    if (!inv.spendMaterial(PET_EGG_MATERIAL_ID, c.eggs)) return { ok: false, reason: '兽卵不足' }
    if (!useResources().spendStone(c.stones)) return { ok: false, reason: '灵石不足' }
    petFuseMarks.value = { ...petFuseMarks.value, [id]: roll.mark }
    petFuseScars.value = { ...petFuseScars.value, [id]: roll.scar }
    return {
      ok: true, reason: '', success: roll.success, rate: roll.rate,
      mark: roll.mark, scar: roll.scar, spentEggs: c.eggs, spentStones: `${gnValue(c.stones)}`
    }
  }

  function rebirth(profile: LinggenProfile) {
    reincarnation.value.count += 1
    linggen.value = profile
    linggenId.value = profile.roots[0]?.element ?? 'wood'
    major.value = 0
    sub.value = 0
    exp.value = { m: 0, e: 0 }
    ageYears.value = 16
    lifespanBonusYears.value = 0
    dead.value = false
    winStreak.value = 0
    petId.value = ''
    // 灵兽:转世后仍记得你 —— 已收服的保留,只是这一世境界太低,带不动。
    // (凡兽认人,仙禽认的是「你」这个人,不是这一世的躯壳;若一并清空,
    //  3 品灵兽就得每世重打一遍试炼,那是惩罚,不是内容。)
    // 随行的清空:它跟得上你,但这一世要从头修道,先遣它回山里。
    divination.value = null
    lifeTrial.value = null
    lifeThemeId.value = ''
    gongfaBranchCount.value = {}
    cycleOrder.value = [] // 功法随转世清零,盘面顺序也不再成立
    // 道号是「飞升之后」的名分:转世回到炼气,这一世尚未飞升,名号随之作废。
    // 与称号同一条逻辑(sanitize 也会清掉不再解锁的称号),不给玩家留一个
    // 与境界对不上的头衔。下一次飞升可以再题,想题什么都可以。
    daoName.value = ''
    daoNameSet.value = false
    // 兽关记录随转世清空:这一世要从炼气重新爬,上一世斩过哪只不算数;
    // 妖兽也不会记得你(记忆是「这一世」的事,与宿敌同理)
    beastLosses.value = {}
    slainBeasts.value = []
    // 全新一世:连败保底、劫痕与未完成的引劫读条一并清空(读条本是本世的劫)
    btFailStreak.value = 0
    btMajorScar.value = 0
    btWinStreak.value = 0
    tribulationChannel.value = null
    tribRun.value = null
    // 本世的准备与收尾也一并翻篇:未稳的新境、试炼留下的影、劫影的败次
    // (破境谱相反 —— 走过的境界是长线收集,跨世保留)
    btUnstable.value = false
    btConsolidateBase.value = {}
    btConsolidateDone.value = []
    btTrial.value = null
    btTrialFails.value = {}
    // 生涯纪录不清:最高连渡/最长连败是「道途刻痕」,跨世累积,不随本世翻篇
    // 师承不随转世清空:那是「理念」,不是外物
  }

  function initCharacter(charName: string, profile: LinggenProfile) {
    name.value = charName || '无名散修'
    linggen.value = profile
    linggenId.value = profile.roots[0]?.element ?? 'wood'
  }

  /**
   * 改「本名」。
   *
   * 本名是纯展示名(道基面板 / 战斗双方 / 榜单),不挂任何加成 —— 所以可以随时改,
   * 不像道号那样一次性(道号带常驻加成,取舍见 data/daoName.ts)。
   * 校验复用 checkDaoName:同一套清洗与显示宽度上限,脏串撑不坏面板与榜单。
   */
  function rename(raw: unknown) {
    const r = checkDaoName(raw)
    if (r.ok) name.value = r.value
    return r
  }

  function recordLife(diedAtAge: number) {
    reincarnation.value.lives.push({
      life: reincarnation.value.count + 1,
      reachedMajor: major.value,
      diedAtAge,
      daoFruitGain: daoFruitGain(major.value, sub.value)
    })
  }

  function sanitize() {
    major.value = Math.min(Math.max(0, major.value | 0), MAX_MAJOR)
    sub.value = Math.min(Math.max(0, sub.value | 0), SUB_PER_MAJOR - 1)
    if (!Number.isFinite(exp.value.m) || !Number.isFinite(exp.value.e) || exp.value.m < 0) exp.value = { m: 0, e: 0 }
    if (!Number.isFinite(ageYears.value)) ageYears.value = 16
    if (!realm.value || !REALMS[major.value]) major.value = 0
    // 本名:必须是非空字符串(建号可留空 → 无名散修);手改档塞进来的非字符串一并自愈
    if (typeof name.value !== 'string' || !name.value.trim()) name.value = '无名散修'
    // 旧档只有 linggenId、没有 roots 画像 → 就地补全(不丢档)
    if (!Array.isArray(linggen.value?.roots) || linggen.value.roots.length === 0 || !ELEMENTS[linggen.value.roots[0]?.element]) {
      linggen.value = profileFromLegacy(linggenId.value)
    } else {
      linggen.value.roots = linggen.value.roots.filter((r) => ELEMENTS[r.element])
      linggenId.value = linggen.value.roots[0]?.element ?? 'wood'
    }
    // 称号失效(转世后凭资历重算)则卸下,不替玩家硬戴
    if (titleId.value) {
      const t = titleDef(titleId.value)
      if (!t || !isTitleUnlocked(t, titleCtx.value)) titleId.value = ''
    }
    // 道号:只留清洗后的短串。旧档没有这个字段时是 undefined,一并归一成空串;
    // 存档被手改成超长串/带尖括号的串,也在这里自愈,不留给渲染层去崩
    if (typeof daoName.value !== 'string' || !checkDaoName(daoName.value).ok) daoName.value = ''
    // 道号与「是否已题」必须一致:有名字就视为已题(旧档没有这个标志位),
    // 没名字则标志归零 —— 免得出现「名字在、可再题一次」的白送加成。
    daoNameSet.value = !!daoName.value
    // 兽关记录:只留合法大境界;败次数取非负整数
    if (typeof beastLosses.value !== 'object' || beastLosses.value === null) beastLosses.value = {}
    beastLosses.value = Object.fromEntries(Object.entries(beastLosses.value)
      .filter(([k, v]) => Number.isFinite(Number(k)) && Number(k) >= 0 && Number(k) <= MAX_MAJOR && Number.isFinite(v) && v > 0)
      .map(([k, v]) => [Number(k), Math.floor(v)]))
    if (!Array.isArray(slainBeasts.value)) slainBeasts.value = []
    slainBeasts.value = [...new Set(slainBeasts.value.filter((n) => Number.isFinite(n) && n >= 0 && n <= MAX_MAJOR))]
    // 连败计数:非负整数,钳一个上限(免得坏档塞个天文数字把保底算爆)
    if (!Number.isFinite(btFailStreak.value) || btFailStreak.value < 0) btFailStreak.value = 0
    btFailStreak.value = Math.min(99, Math.floor(btFailStreak.value))
    // 劫痕计数:同一条纪律 —— 非负整数 + 上限(封顶在 formulas 里,这里只防守坏档)
    if (!Number.isFinite(btMajorScar.value) || btMajorScar.value < 0) btMajorScar.value = 0
    btMajorScar.value = Math.min(99, Math.floor(btMajorScar.value))
    // 连击计数:同一条纪律
    if (!Number.isFinite(btWinStreak.value) || btWinStreak.value < 0) btWinStreak.value = 0
    btWinStreak.value = Math.min(99, Math.floor(btWinStreak.value))
    // 生涯纪录:同一条纪律;另外保证纪录不低于本世当前值(坏档下修时不至于「今高于昔」)
    if (!Number.isFinite(btBestWinStreak.value) || btBestWinStreak.value < 0) btBestWinStreak.value = 0
    btBestWinStreak.value = Math.min(999, Math.max(Math.floor(btBestWinStreak.value), btWinStreak.value))
    if (!Number.isFinite(btBestFailStreak.value) || btBestFailStreak.value < 0) btBestFailStreak.value = 0
    btBestFailStreak.value = Math.min(999, Math.max(Math.floor(btBestFailStreak.value), btFailStreak.value))
    // 引劫读条自愈:字段不全 / 时刻不合法 / 境界越界,一律作废
    const chan = tribulationChannel.value
    if (chan && (!Number.isFinite(chan.fromMajor) || chan.fromMajor < 0 || chan.fromMajor > MAX_MAJOR
      || !Number.isFinite(chan.startedAt) || chan.startedAt <= 0
      || !Number.isFinite(chan.needSec) || chan.needSec <= 0
      || !Number.isFinite(chan.qiPaid) || chan.qiPaid < 0
      || !Number.isFinite(chan.yuanPaid) || chan.yuanPaid < 0)) {
      tribulationChannel.value = null
    }
    // 渡劫进行态自愈:结构不全 / 境界越界 / 道数与劫阶不符,一律作废(重来一次引劫即可)。
    // 池钳在初池以内(防改档刷池)、noise 钳回噪声带、uses 只做结构自愈(不退款)。
    const run = tribRun.value
    if (run && (typeof run.kindId !== 'string'
      || !Number.isFinite(run.fromMajor) || run.fromMajor < 0 || run.fromMajor > MAX_MAJOR
      || !Number.isFinite(run.waves) || run.waves !== tribulationWaves(run.fromMajor)
      || !Number.isFinite(run.poolInit) || run.poolInit <= 0
      || !Number.isFinite(run.resist) || run.resist < 0 || run.resist > 1
      || !Number.isFinite(run.regenFrac) || run.regenFrac < 0
      || !Array.isArray(run.noise) || run.noise.length !== run.waves
      || !Array.isArray(run.lines) || !Array.isArray(run.trace))) {
      tribRun.value = null
    } else if (run) {
      run.cursor = Math.max(0, Math.min(run.waves, Math.floor(run.cursor) || 0))
      run.pool = Math.min(run.poolInit, Number.isFinite(run.pool) ? run.pool : run.poolInit)
      run.minPool = Math.min(run.poolInit, Number.isFinite(run.minPool) ? run.minPool : run.pool)
      run.idleWaves = Math.max(0, Math.floor(run.idleWaves) || 0)
      run.noise = run.noise.map((n) =>
        Math.min(1 + TRIB_WAVE_NOISE, Math.max(1 - TRIB_WAVE_NOISE, Number.isFinite(n) ? n : 1)))
      run.uses = run.uses && typeof run.uses === 'object' ? run.uses : {}
    }
    // 进行态与引劫读条互斥:有 run 在途,就不该再有未走完的引劫(防两套进行态并存)
    if (tribRun.value) tribulationChannel.value = null
    // 渡劫见闻自愈:只留真实注册的劫型 / 劫种 id,去重;铭刻语必须是非空字符串
    const kindIds = new Set<string>(TRIBULATIONS.map((t) => t.id as string))
    seenTribKinds.value = [...new Set((Array.isArray(seenTribKinds.value) ? seenTribKinds.value : [])
      .filter((id): id is string => typeof id === 'string' && kindIds.has(id)))]
    seenTribAugments.value = [...new Set((Array.isArray(seenTribAugments.value) ? seenTribAugments.value : [])
      .map((id) => sanitizeTribAugmentId(id)).filter(Boolean))]
    if (typeof tribEpitaph.value !== 'string') tribEpitaph.value = ''
    // 境界巩固 / 劫前试炼 / 破境谱:结构自愈(旧档缺字段一律按「未开始」处理,零迁移)
    if (typeof btUnstable.value !== 'boolean') btUnstable.value = false
    btConsolidateBase.value = Object.fromEntries(
      Object.entries(btConsolidateBase.value && typeof btConsolidateBase.value === 'object' ? btConsolidateBase.value : {})
        .map(([k, v]) => [k, Math.max(0, Math.floor(Number(v) || 0))])
    )
    const consolidateIds = new Set(CONSOLIDATE_TASKS.map((t) => t.id))
    btConsolidateDone.value = [...new Set((Array.isArray(btConsolidateDone.value) ? btConsolidateDone.value : [])
      .filter((id): id is string => typeof id === 'string' && consolidateIds.has(id)))]
    // 未稳却没有任何基线 → 补一份当下快照,免得进度从 0 起算时把旧账一口吞掉
    if (btUnstable.value && Object.keys(btConsolidateBase.value).length === 0) {
      btConsolidateBase.value = { ...useGame().counters }
    }
    const trial = btTrial.value
    if (trial && (!Number.isInteger(trial.major) || trial.major < 0 || trial.major > MAX_MAJOR
      || !Number.isFinite(trial.at) || trial.at <= 0)) {
      btTrial.value = null
    }
    const fails = btTrialFails.value && typeof btTrialFails.value === 'object' ? btTrialFails.value : {}
    btTrialFails.value = Object.fromEntries(
      Object.entries(fails)
        .filter(([k]) => Number.isInteger(Number(k)) && Number(k) >= 0 && Number(k) <= MAX_MAJOR)
        .map(([k, v]) => [k, Math.min(999, Math.max(0, Math.floor(Number(v) || 0)))])
    )
    btCodexRealms.value = [...new Set((Array.isArray(btCodexRealms.value) ? btCodexRealms.value : [])
      .filter((m): m is number => Number.isInteger(m) && m >= 0 && m <= MAX_MAJOR))]
      .sort((a, b) => a - b)
    // 灵兽:已收服表只留真实存在的 id,且不能重复
    if (!Array.isArray(ownedPetIds.value)) ownedPetIds.value = []
    ownedPetIds.value = [...new Set(ownedPetIds.value.filter((id) => typeof id === 'string' && petDef(id)))]
    // 远征自愈:无此远征 / 时间不成立 / 兽不在家 / 名额超额,一律作废(队伍自动回营,零迁移)
    const ex = petExpedition.value
    if (ex && (typeof ex.defId !== 'string' || !expeditionDef(ex.defId)
      || !Array.isArray(ex.petIds) || !Number.isFinite(ex.startAt) || !Number.isFinite(ex.endsAt)
      || ex.startAt <= 0 || ex.endsAt <= ex.startAt)) {
      petExpedition.value = null
    } else if (ex) {
      const slots = expeditionDef(ex.defId)!.slots
      const ids = [...new Set(ex.petIds.filter((id): id is string =>
        typeof id === 'string' && !!petDef(id) && ownedPetIds.value.includes(id)))]
      if (ids.length === 0 || ids.length > slots) petExpedition.value = null
      else ex.petIds = ids
    }
    // 随行的那只必须确实已收服 —— 旧档(< 本次引入「收服」概念之前)可能存着一个
    // 未收服却被设为随行的 petId;不清掉的话,它会绕过 petMods 的判定继续吃加成。
    // 远征在外的那只同理:不能既在外跑、又跟着你吃加成。
    if (petId.value && (!ownedPetIds.value.includes(petId.value) || petOnExpedition(petId.value))) {
      petId.value = ''
    }
    // 孵化状态自愈:兽不存在 / 无蛋路 / 时刻不合法,一律作废(坏档不该让人卡在孵不完的蛋上)
    const inc = incubating.value
    if (inc && (!petDef(inc.petId) || !eggPathOf(inc.petId) || !Number.isFinite(inc.endsAt) || inc.endsAt <= 0)) {
      incubating.value = null
    }
    // 灵兽养成自愈(旧档无这些字段 → 视为未养成,零迁移):
    // 只留真实存在的兽 id、档位取非负整数并夹上限、神通只留该兽自带的候选。
    const cleanSteps = (raw: unknown, max: number): Record<string, number> => {
      const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
      const out: Record<string, number> = {}
      for (const [id, v] of Object.entries(src)) {
        if (!petDef(id)) continue
        const n = Number(v)
        if (!Number.isFinite(n) || n <= 0) continue
        out[id] = Math.min(max, Math.floor(n))
      }
      return out
    }
    petLevels.value = cleanSteps(petLevels.value, PET_LEVEL_MAX)
    // 升格按每只兽各论:3 品兽无格可升,坏档里多出来的档一律夹回去
    petRanks.value = Object.fromEntries(Object.entries(cleanSteps(petRanks.value, PET_RANK_MAX))
      .map(([id, v]) => [id, Math.min(petRankMaxOf(petDef(id)!), v)]))
    const skillSrc = (petSkillIds.value && typeof petSkillIds.value === 'object' ? petSkillIds.value : {}) as Record<string, unknown>
    const cleanSkills: Record<string, string> = {}
    for (const [id, v] of Object.entries(skillSrc)) {
      const def = petDef(id)
      if (def && typeof v === 'string' && def.skills.includes(v)) cleanSkills[id] = v
    }
    petSkillIds.value = cleanSkills
    // 合契:印记夹到 [0,3]、契痕夹到 [0,3];只留已收服且真实存在的兽
    const cleanCount = (src: Record<string, number>, cap: number): Record<string, number> => {
      const raw = (src && typeof src === 'object' ? src : {}) as Record<string, unknown>
      const out: Record<string, number> = {}
      for (const [id, v] of Object.entries(raw)) {
        if (!petDef(id)) continue
        const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0
        if (n > 0) out[id] = Math.min(cap, n)
      }
      return out
    }
    petFuseMarks.value = cleanCount(petFuseMarks.value, FUSE_MARK_MAX)
    petFuseScars.value = cleanCount(petFuseScars.value, FUSE_SCAR_MAX)
    // 灵魄与星阶:旧档没有 → 0/空表,零迁移;只认已收服的兽,星阶夹到 0~3
    petEssence.value = Number.isFinite(petEssence.value) && petEssence.value > 0
      ? Math.floor(petEssence.value)
      : 0
    petStars.value = Object.fromEntries(
      Object.entries(cleanSteps(petStars.value, PET_STAR_MAX))
        .filter(([id]) => ownedPetIds.value.includes(id))
    )
    const res = useResources()
    res.qiRatio = Math.min(1, Math.max(0, res.qi / qiCapValue.value))
    // 周天盘顺序:坏档里的非字符串/重复/超长一律收口;旧招式名留给 playerSnap 按当前技能池剔除
    setCycleOrder(cycleOrder.value)
  }

  return {
    name, linggenId, linggen, linggenElements, affinityLines, major, sub, exp, ageYears, lifespanBonusYears, petId, ownedPetIds, incubating, acquirePet, ownsPet, setPet, startEggHatch, settleEggHatch,
    petExpedition, petOnExpedition, idlePets, sendExpedition, claimExpedition, recallExpedition,
    petLevels, petRanks, petSkillIds, petFuseMarks, petFuseScars, petEssence, petStars, petRankOf, petLevelOf, petSkillOf, petStarOf, starUpPet, petNextStep, advancePetGrowth, equipPetSkill, petFuseMarkOf, petFuseScarOf, petFuseInfo, fusePet, titleId, daoName, daoNameSet, dead, winStreak, reincarnation, beastLosses, slainBeasts, btFailStreak, btMajorScar, btWinStreak, btBestWinStreak, btBestFailStreak, tribulationChannel, tribRun, seenTribKinds, seenTribAugments, tribEpitaph,
    btUnstable, btConsolidateBase, btConsolidateDone, btTrial, btTrialFails, btCodexRealms,
    realm, realmName, expReq, expFull, expOverflow, isMajorStep, atMaxRealm, isImmortal,
    lifespanMax, lifespanRatio, finalStats, cultPerSec, qiCapValue, qiRegenPerSec, luckPct, dropRate, power,
    titleCtx, unlockedTitleList, activeTitle, setTitle, autoEquipTitle, divination, divinationActive, setDivination,
    cycleOrder, setCycleOrder,
    lifeTrial, lifeThemeId, gongfaBranchCount, mentorId, setMentor, signTrialInternal, registerSoulModsProvider, registerArtifactModsProvider, registerSoulCountProvider, registerDaoSourceProvider, registerCompanionModsProvider, registerSectModsProvider, registerSectContributionProvider, registerDaoistModsProvider, registerWarriorPowerProvider, registerDaoPathIdProvider, registerMetaModsProvider, registerGubaoModsProvider, registerShentaiModsProvider, registerShizhuangModsProvider, registerXuYuanModsProvider, registerDongtianModsProvider,
    gainExp, loseExpPct, setExp, advanceRealm, addAge, markDead, resetDeathFlag, spendDaoFruit,
    rebirth, initCharacter, rename, recordLife, sanitize, daoFruitGain
  }
}, { persist: persistConfig('player') })
