import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { BuffInstance, CombatSkill } from '@/types'
import { persistConfig } from '@/utils/storage'
import { SKILL_SLOT5_MAJOR, SKILL_SLOTS_BASE } from '@/data/constants'
import { gongfaDef, gongfaModsAt, branchesOf } from '@/data/gongfa'
import { buffDef } from '@/data/buffs'
import { skillBookById } from '@/data/skillBooks'
import { artifactSkillById, isArtifactSkill } from '@/data/artifactSkills'
import { skillById } from '@/data/tables/skills'
import { settleStudyPure } from '@/core/settle/subsystems'
import {
  BLOOD_DIRS, GUIYUAN_JADE_ID, MIWEN_STONE_ID, TAIYI_STONE_ID, TREASURE_BLOOD_CAP,
  TREASURE_BLOOD_SOUL_COST, TREASURE_BLOOD_SUCCESS, TREASURE_BLOOD_TRAIN_SOUL_COST,
  TREASURE_FUJIAN_ID, TREASURE_GUIYUAN_COST, TREASURE_GUMO1_STONE_COST, TREASURE_GUMO2_STONE_COST,
  TREASURE_LV_MAX, TREASURE_LV_STONE_N, TREASURE_MAIN_LV_MAX, TREASURE_MIWEN_CHANCE,
  TREASURE_MIWEN_GUARANTEE, TREASURE_REFINE_FUJIAN_COST, TREASURE_REFORGE_STONE_COST,
  TREASURE_SHAHUA_ID, TREASURE_SOUL_ID, TREASURE_SUB_MAX, TREASURE_TEMPER_CAP_MAX,
  TREASURE_TEMPER_STONE_N, TREASURE_TIANJI_STONE_ID, TREASURE_ZHICHI_ID, XUANZHEN_STONE_ID,
  freshTreasureGrowth, type BloodDir, type TreasureGrowth
} from '@/data/treasureGrowth'
import {
  artifactCombatOf, mainSkillLevelOf, sanitizeTreasureGrowth, subSkillPool, treasureModsOf, treasureYuanOf
} from '@/core/treasureGrowth'
import { stoneByTier } from '@/core/formulas'
import { createRandom, type RandomService } from '@/utils/random'
import { useInventory } from './inventory'
import { useResources } from './resources'
import { useDongfu } from './dongfu'
import { usePlayer } from './player'

/** 藏经阁到这一级,开第三辅修位 */
export const LIBRARY_SLOT3_LEVEL = 3

/** 败退之伤的三档 id(见 core/defeatPenalty 与 data/buffs) */
export const WOUND_BUFF_IDS = new Set(['wound_light', 'wound_heavy', 'wound_broken'])

/** 参悟中的功法:进入即锁定一部,到期升一层 */
export interface StudyState {
  gongfaId: string
  /** 开始时刻(ms) */
  startedAt: number
  /** 参完这一层需要多少秒 */
  needSec: number
  /** 这一层已经花掉的道韵(中断时按进度返还) */
  cost: number
  /** 修完会到第几层 */
  toLevel: number
}

// 功法与 buff:learned 记录每部已学的等级;主修一部、辅修最多两部(洞府藏经阁解锁第三辅修位)。
// 悟道分支在功法练至圆满后择一,不可改世重选 —— 转世时功法等级清零、选择作废。

export const useCultivation = defineStore('cultivation', () => {
  const learned = ref<Record<string, number>>({}) // gongfaId -> level
  // 默认无主修:开局由建号流程（或名人堂/随机开局）选定。
  //
  // 这里曾经写死 'gf_qinglian' —— 一个**数据表里并不存在**的 id。
  // 后果是 gongfaDef() 返回 undefined、gongfaMods 恒为 {},而十来个测试文件的
  // newChar() 助手都在学这个 id（learn 静默返回 false），于是整条功法加成路径
  // 从未被测试真正走过。空串是诚实的默认值,再由 sanitize 兜底。
  const mainGongfa = ref<string>('')
  const subGongfa = ref<string[]>([])
  const buffs = ref<BuffInstance[]>([])
  const gongfaBranch = ref<Record<string, string>>({}) // gongfaId -> branchId
  /** 正在参悟的功法:一次只参一部(见 core/gongfaStudy)。null = 没在参悟 */
  const studying = ref<StudyState | null>(null)

  // ---------- 技能书与技能位(§3.4 / §12.2) ----------
  //
  // 天机值换来的是**技能书**(§12「天机值 → 技能书」);书在书架上,读一页即领悟一门技能。
  // 「已领悟」与「已上场」是两件事:悟得了可以不上场,上场名额受技能位所限(§3.4 主角 4–5 位)。

  /** 书架:未读的技能书(bookId → 本数) */
  const skillBooks = ref<Record<string, number>>({})
  /** 已领悟的技能(读过的书):skillId 列表,按领悟先后 */
  const learnedSkills = ref<string[]>([])
  /**
   * 本世已寻获的**法宝技能**(§6.1 核心法宝的主技能,见 data/artifactSkills)。
   *
   * 与技能书学来的招式并列,同为「可上技能位」的招式来源;法宝是外物,
   * 转世不散(故 resetForRebirth 不动它,与门派兑换「换了就是你的」同一口径)。
   */
  const ownedArtifactSkills = ref<string[]>([])
  /** 技能位装配:skillId 或空串(空位);长度恒等于当前技能位数 */
  const skillSlots = ref<string[]>([])

  /**
   * 辅修位:基础 2 位,**藏经阁提到 3 级**后开第三位。
   *
   * 这句「洞府藏经阁解锁第三辅修位」原先只写在注释里 —— subSlots 被硬编码成 2,
   * 没有任何代码能把它抬高,于是那个第三辅修位从来没存在过。这里接上真开关。
   */
  const subSlots = computed(() => {
    const dong = useDongfu()
    return 2 + (dong.lv('library') >= LIBRARY_SLOT3_LEVEL ? 1 : 0)
  })

  function learn(id: string): boolean {
    const def = gongfaDef(id)
    if (!def || learned.value[id]) return false
    learned.value[id] = 1
    return true
  }

  function levelOf(id: string): number {
    return learned.value[id] ?? 0
  }

  function isMaxed(id: string): boolean {
    const def = gongfaDef(id)
    return !!def && levelOf(id) >= def.maxLevel
  }

  function chooseBranch(id: string, branchId: string): boolean {
    if (!isMaxed(id)) return false
    if (!branchesOf(id).some((b) => b.id === branchId)) return false
    gongfaBranch.value[id] = branchId
    return true
  }

  // ---------- 参悟(闭关修习) ----------
  //
  // 修习是「投入时间」而不是「点一下就完」:开始即锁定一部功法,到期升一层。
  // 状态进 store 并持久化,所以关掉页面再回来进度仍在,离线也照算
  // (结算函数 settleStudy 由在线 tick 与 settleOffline 共用)。

  /** 开始参悟。成功返回 true;已有在参的功法则拒绝(一次只参一部) */
  function beginStudy(state: StudyState): boolean {
    if (studying.value) return false
    if (!gongfaDef(state.gongfaId)) return false
    studying.value = state
    return true
  }

  /**
   * 结算参悟:到了时长就升一层并清空状态,否则原样留着。
   * now 由调用方给(在线传 Date.now(),离线传结算时刻),不在 store 里读时钟。
   */
  function settleStudy(now: number): { completed: string | null; leveled: number } {
    // 结算公式收敛到 core/settle/subsystems.settleStudyPure —— 在线 tick 与离线同一实现。
    const r = settleStudyPure(studying.value, learned.value, now, (id) => !!gongfaDef(id))
    studying.value = r.studying
    learned.value = r.learned
    return { completed: r.completed, leveled: r.leveled }
  }

  /** 中断参悟:清状态,由调用方按 refundOnInterrupt 退道韵 */
  function interruptStudy(): StudyState | null {
    const st = studying.value
    studying.value = null
    return st
  }

  const studyElapsedSec = (now: number): number =>
    studying.value ? Math.max(0, (now - studying.value.startedAt) / 1000) : 0

  /** 当前生效的全部功法 mods(主修满级带分支) */
  const gongfaMods = computed(() => {
    const out: Record<string, number> = {}
    const add = (mods: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(mods)) out[k] = (out[k] ?? 0) + (v as number)
    }
    add(gongfaModsAt(mainGongfa.value, levelOf(mainGongfa.value)))
    const br = branchesOf(mainGongfa.value).find((b) => b.id === gongfaBranch.value[mainGongfa.value])
    if (br) add(br.mods)
    for (const id of subGongfa.value) add(gongfaModsAt(id, levelOf(id)))
    return out
  })

  const mainSkill = computed(() => {
    const def = gongfaDef(mainGongfa.value)
    return def?.skill
  })

  /**
   * 已领悟的秘术(练到 unlockLevel 层即自悟,无需额外操作)。
   *
   * 从**层数直接派生**,不新增持久化状态 —— 少一个字段就少一处要 sanitize、
   * 要 resetForRebirth、可能写坏存档的地方。层数是既有的真值,秘术只是它的一个读数。
   */
  const mysticSkill = computed(() => {
    const id = mainGongfa.value
    const m = gongfaDef(id)?.mystic
    if (!m) return undefined
    return levelOf(id) >= m.unlockLevel ? m.skill : undefined
  })

  /** 主修的秘术定义(未解锁也给,供 UI 显示「几层领悟」) */
  const mysticDef = computed(() => gongfaDef(mainGongfa.value)?.mystic)

  function setMain(id: string): boolean {
    if (!gongfaDef(id) || !learned.value[id]) return false
    mainGongfa.value = id
    return true
  }

  function setSub(index: number, id: string): boolean {
    if (index >= subSlots.value) return false
    if (!gongfaDef(id) || !learned.value[id]) return false
    subGongfa.value[index] = id
    return true
  }

  // ---------- 技能书:收书 / 读书 / 装配 ----------

  /**
   * §3.4 主角技能位:基础 4 位,化神(大境界 4)再开 1 位。
   *
   * 取境界这一步单独落成一个**带返回类型标注的具名函数**,再交给 computed ——
   * player 分片反过来引用本分片(见 player.finalStats),两边都在 setup 里互相调用,
   * 若把 usePlayer() 直接写进 computed 的箭头里,TS 会陷入「本分片类型 → player 类型 →
   * 本分片类型」的环,双双退化成 any(与 inventory.sign 同一处理:具名函数体延后检查)。
   */
  function currentSlotCount(): number {
    return SKILL_SLOTS_BASE + (usePlayer().major >= SKILL_SLOT5_MAJOR ? 1 : 0)
  }
  const skillSlotCount = computed<number>(currentSlotCount)

  /** 把技能位数组对齐到当前位数(境界变化/转世后位数变了,都要走这一手) */
  function alignSlots() {
    const n = skillSlotCount.value
    const kept = skillSlots.value.slice(0, n)
    while (kept.length < n) kept.push('')
    skillSlots.value = kept
  }

  /** 收下一本技能书(天机兑换的唯一出口)。同一门书可重复囤,读时才判重。 */
  function grantSkillBook(bookId: string): boolean {
    if (!skillBookById(bookId)) return false
    skillBooks.value[bookId] = (skillBooks.value[bookId] ?? 0) + 1
    return true
  }

  /**
   * 寻获一件法宝(§6.1):其主技能随之入手,可上主角技能位、也可戴到道侣身上出战。
   * 同一门法宝只认一件(法宝是唯一的,不发第二份);返回是否真的新得。
   */
  function grantArtifactSkill(skillId: string): boolean {
    if (!isArtifactSkill(skillId)) return false
    if (ownedArtifactSkills.value.includes(skillId)) return false
    ownedArtifactSkills.value = [...ownedArtifactSkills.value, skillId]
    // 法宝入手即给一份成长账(§6.2–6.5);缺账时 growthOf 也会补,这里只是提前落定
    if (!treasureGrowth.value[skillId]) commitGrowth(skillId, freshTreasureGrowth())
    return true
  }

  /** 这门技能现在可不可上场:技能书悟来的 或 法宝寻获的,二者取并 */
  function isOwnedSkill(skillId: string): boolean {
    return learnedSkills.value.includes(skillId) || ownedArtifactSkills.value.includes(skillId)
  }

  /**
   * 读一本技能书 → 领悟其中的技能。
   *
   * 先判可行再改账(与「丹达周限不扣药」同一条纪律):无书/此书已悟,一律原样留着。
   * 领悟后若还有空位,顺手替玩家装上 —— 免得读完了才发现技能位上没人。
   */
  function readSkillBook(bookId: string): { ok: boolean; reason: string; skillId?: string } {
    const def = skillBookById(bookId)
    if (!def) return { ok: false, reason: '天机榜上没有这部书' }
    if (!skillById(def.skillId)) return { ok: false, reason: '此书字迹已残,不可辨' }
    if ((skillBooks.value[bookId] ?? 0) <= 0) return { ok: false, reason: '书架上没有这本书' }
    if (learnedSkills.value.includes(def.skillId)) return { ok: false, reason: '这门已悟,书留着罢' }
    skillBooks.value[bookId] -= 1
    if (skillBooks.value[bookId] <= 0) delete skillBooks.value[bookId]
    learnedSkills.value.push(def.skillId)
    alignSlots()
    const empty = skillSlots.value.indexOf('')
    if (empty >= 0) skillSlots.value[empty] = def.skillId
    return { ok: true, reason: '', skillId: def.skillId }
  }

  /** 把已得(技能书悟的 / 法宝寻获的)某门技能装进第 index 个技能位(同一门不会占两个位) */
  function equipSkill(index: number, skillId: string): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= skillSlotCount.value) return false
    if (!isOwnedSkill(skillId)) return false
    alignSlots()
    const prev = skillSlots.value.indexOf(skillId)
    if (prev >= 0) skillSlots.value[prev] = ''
    skillSlots.value[index] = skillId
    return true
  }

  /** 卸下第 index 个技能位 */
  function unequipSkill(index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= skillSlots.value.length) return false
    if (!skillSlots.value[index]) return false
    skillSlots.value[index] = ''
    return true
  }

  /**
   * 主角技能位上已装的全部招式(技能书学来的 + 法宝寻获的),供 core/playerSnap 组装(与功法招式同池)。
   * 法宝技能走 artifactCombatOf —— 按该件的成长账(主技能等级 / 法宝等级)抬高控制与伤害;
   * 其余招式无成长账,自动回退基准换算(逐字等价旧行为)。
   */
  const slotSkills = computed<CombatSkill[]>(() =>
    skillSlots.value
      .filter((id): id is string => !!id)
      .map((id) => artifactCombatOf(id, treasureGrowth.value[id]))
      .filter((s): s is CombatSkill => !!s)
  )

  // ---------- 法宝成长链(§6.2–6.5) ----------
  //
  // 每件已寻获法宝一份成长账(等级 / 灌魔 / 配件 / 秘籍 / 血练),随法宝一同持久化、
  // 随转世一同保留(法宝是外物)。数值全在 data/treasureGrowth.ts;本层只做「先问后扣」。

  /** skillId → 一件法宝的成长账 */
  const treasureGrowth = ref<Record<string, TreasureGrowth>>({})

  /** 取一件已寻获法宝的成长账;未持有返回 null(缺账时补一份新的,**不当场扣料**) */
  function growthOf(skillId: string): TreasureGrowth | null {
    if (!isArtifactSkill(skillId) || !ownedArtifactSkills.value.includes(skillId)) return null
    return treasureGrowth.value[skillId] ?? freshTreasureGrowth()
  }

  /** 写回一件法宝的成长账(不可变更新:换对象引用才会触达持久化订阅) */
  function commitGrowth(skillId: string, next: TreasureGrowth) {
    treasureGrowth.value = { ...treasureGrowth.value, [skillId]: next }
  }

  /** 该法宝的阶(定价用,取法宝表 fromTier) */
  function treasureTier(skillId: string): number {
    return artifactSkillById(skillId)?.fromTier ?? 1
  }

  /** 升级法宝(§6.2):耗灵石,封顶 35 级。先问后扣。 */
  function treasureLevelUp(skillId: string): { ok: boolean; reason: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    if (g.lv >= TREASURE_LV_MAX) return { ok: false, reason: `法宝已至 ${TREASURE_LV_MAX} 级极境` }
    const cost = stoneByTier(treasureTier(skillId), TREASURE_LV_STONE_N * g.lv)
    if (!useResources().spendStone(cost)) return { ok: false, reason: '灵石不足' }
    commitGrowth(skillId, { ...g, lv: g.lv + 1 })
    return { ok: true, reason: '' }
  }

  /**
   * 灌魔1(§6.3,太一石):**优先主技能等级** —— 未满 3 级时提 1 级;
   * 主技能满后,从子技能池抽一门未入册者补进(子技能数 ≤6)。先问后扣。
   */
  function gumo1(skillId: string, rng: RandomService = createRandom()): { ok: boolean; reason: string; kind?: 'main' | 'sub'; got?: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    const mainFull = g.mainLv >= TREASURE_MAIN_LV_MAX
    const spare = subSkillPool().filter((id) => !g.subs.includes(id))
    if (mainFull && (g.subs.length >= TREASURE_SUB_MAX || spare.length === 0)) {
      return { ok: false, reason: '主技能已满、子技能亦无可灌' }
    }
    if (!useInventory().spendMaterial(TAIYI_STONE_ID, TREASURE_GUMO1_STONE_COST)) {
      return { ok: false, reason: '太一石不足' }
    }
    if (!mainFull) {
      commitGrowth(skillId, { ...g, mainLv: g.mainLv + 1 })
      return { ok: true, reason: '', kind: 'main' }
    }
    const got = rng.pick(spare)
    commitGrowth(skillId, { ...g, subs: [...g.subs, got] })
    return { ok: true, reason: '', kind: 'sub', got }
  }

  /**
   * 灌魔2(§6.3,玄真石):调配子技能**种类** —— 未满 6 门则追加,
   * 已满则换掉最早灌入的那门。目标须是子技能池里的合法招式。先问后扣。
   */
  function gumo2(skillId: string, subSkillId: string): { ok: boolean; reason: string; replaced?: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    if (!subSkillPool().includes(subSkillId)) return { ok: false, reason: '此非可灌之子技能' }
    if (g.subs.includes(subSkillId)) return { ok: false, reason: '此门子技能已在册' }
    if (!useInventory().spendMaterial(XUANZHEN_STONE_ID, TREASURE_GUMO2_STONE_COST)) {
      return { ok: false, reason: '玄真石不足' }
    }
    const replaced = g.subs.length >= TREASURE_SUB_MAX ? g.subs[0] : undefined
    const subs = replaced === undefined ? [...g.subs, subSkillId] : [...g.subs.slice(1), subSkillId]
    commitGrowth(skillId, { ...g, subs })
    return { ok: true, reason: '', replaced }
  }

  /** 卸下一门子技能(免费,便于重配;§6.3 未言不可卸) */
  function removeSub(skillId: string, subSkillId: string): { ok: boolean; reason: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    if (!g.subs.includes(subSkillId)) return { ok: false, reason: '此门子技能不在册' }
    commitGrowth(skillId, { ...g, subs: g.subs.filter((id) => id !== subSkillId) })
    return { ok: true, reason: '' }
  }

  /**
   * 太一密文石(§6.3):每颗有 TREASURE_MIWEN_CHANCE 小概率把主技能提 1 级;
   * 累计投入满 TREASURE_MIWEN_GUARANTEE(150)颗,主技能**保底**到 3 级上限。
   * 一次最多投入持有量;先问后扣。返回本次是否提级。
   */
  function miwen(skillId: string, n = 1, rng: RandomService = createRandom()): { ok: boolean; reason: string; leveled?: boolean } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    const inv = useInventory()
    const use = Math.min(Math.max(0, Math.floor(n)), inv.materialCount(MIWEN_STONE_ID))
    if (use <= 0) return { ok: false, reason: '太一密文石不足' }
    if (!inv.spendMaterial(MIWEN_STONE_ID, use)) return { ok: false, reason: '太一密文石不足' }
    const before = g.mainLv
    const next: TreasureGrowth = { ...g, miwenCount: g.miwenCount + use }
    for (let i = 0; i < use; i++) {
      if (next.mainLv < TREASURE_MAIN_LV_MAX && rng.chance(TREASURE_MIWEN_CHANCE)) next.mainLv += 1
    }
    if (next.miwenCount >= TREASURE_MIWEN_GUARANTEE) next.mainLv = TREASURE_MAIN_LV_MAX
    commitGrowth(skillId, next)
    return { ok: true, reason: '', leveled: next.mainLv > before }
  }

  /** 装备 / 卸下 配件或秘籍(§6.2):装备后主技能 +1 级,其淬炼(气血 / 真元)与隐藏属性才生效。免费可反复切换。 */
  function equipAttachment(skillId: string, kind: 'part' | 'manual', on: boolean): { ok: boolean; reason: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    const att = kind === 'part' ? g.part : g.manual
    if (att.on === on) return { ok: false, reason: on ? '已在身' : '本未佩戴' }
    const next = { ...att, on }
    commitGrowth(skillId, kind === 'part' ? { ...g, part: next } : { ...g, manual: next })
    return { ok: true, reason: '' }
  }

  /**
   * 淬炼配件/秘籍(§6.2):耗灵石,每级给主角气血(配件)或真元(秘籍);
   * 隐藏属性在 10 / 20 / 40 级自动激活。封顶当前上限。先问后扣。
   */
  function temperAttachment(skillId: string, kind: 'part' | 'manual'): { ok: boolean; reason: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    const att = kind === 'part' ? g.part : g.manual
    if (att.temper >= att.cap) return { ok: false, reason: `淬炼已至上限 ${att.cap} 级,需天机重铸石开上限` }
    const cost = stoneByTier(treasureTier(skillId), TREASURE_TEMPER_STONE_N * (att.temper + 1))
    if (!useResources().spendStone(cost)) return { ok: false, reason: '灵石不足' }
    const next = { ...att, temper: att.temper + 1 }
    commitGrowth(skillId, kind === 'part' ? { ...g, part: next } : { ...g, manual: next })
    return { ok: true, reason: '' }
  }

  /**
   * 开淬炼上限(§6.2):满级后耗 1 天机重铸石 —— 淬炼等级清零、上限 +1,直至 40 极值。
   * 与装备淬炼(reforgeTemper)同一把尺、同一件材料。先问后扣。
   */
  function reforgeAttachment(skillId: string, kind: 'part' | 'manual'): { ok: boolean; reason: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    const att = kind === 'part' ? g.part : g.manual
    if (att.cap >= TREASURE_TEMPER_CAP_MAX) return { ok: false, reason: '已至 40 极值' }
    if (att.temper < att.cap) return { ok: false, reason: '未满当前淬炼上限,尚不可重铸' }
    if (!useInventory().spendMaterial(TREASURE_TIANJI_STONE_ID, TREASURE_REFORGE_STONE_COST)) {
      return { ok: false, reason: '天机重铸石不足' }
    }
    const next = { ...att, temper: 0, cap: att.cap + 1 }
    commitGrowth(skillId, kind === 'part' ? { ...g, part: next } : { ...g, manual: next })
    return { ok: true, reason: '' }
  }

  /**
   * 归元(§6.2):耗 1 归元灵玉 —— 配件/秘籍淬炼清零、重刷隐藏属性(上限不变)。
   * 与「重铸开上限」不同:归元洗词条,不改上限。先问后扣。
   */
  function guiyuan(skillId: string, kind: 'part' | 'manual'): { ok: boolean; reason: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    const att = kind === 'part' ? g.part : g.manual
    if (att.temper <= 0) return { ok: false, reason: '淬炼为零,无须归元' }
    if (!useInventory().spendMaterial(GUIYUAN_JADE_ID, TREASURE_GUIYUAN_COST)) {
      return { ok: false, reason: '归元灵玉不足' }
    }
    const next = { ...att, temper: 0 }
    commitGrowth(skillId, kind === 'part' ? { ...g, part: next } : { ...g, manual: next })
    return { ok: true, reason: '' }
  }

  /**
   * 血练1(§6.4,法宝魂魄 + 霎那芳华):更换培养方向 —— 须先把当前方向练满方可换向。先问后扣。
   */
  function bloodSwitch(skillId: string, dir: BloodDir): { ok: boolean; reason: string } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    if (!BLOOD_DIRS.some((d) => d.id === dir)) return { ok: false, reason: '无此培养方向' }
    if (dir === g.bloodDir) return { ok: false, reason: '已在此方向' }
    if ((g.blood[g.bloodDir] ?? 0) < TREASURE_BLOOD_CAP) {
      return { ok: false, reason: `当前方向未练满(${TREASURE_BLOOD_CAP} 点),不可换向` }
    }
    if (!useInventory().spendMaterials({ [TREASURE_SOUL_ID]: TREASURE_BLOOD_SOUL_COST, [TREASURE_SHAHUA_ID]: 1 })) {
      return { ok: false, reason: '法宝魂魄或霎那芳华不足' }
    }
    commitGrowth(skillId, { ...g, bloodDir: dir })
    return { ok: true, reason: '' }
  }

  /**
   * 血练2(§6.4,法宝魂魄 + 咫尺天涯):提升当前方向 —— 有成功率,失败也耗材料;
   * 该方向练满后须先换向。先问后扣。
   */
  function bloodTrain(skillId: string, rng: RandomService = createRandom()): { ok: boolean; reason: string; gained?: boolean } {
    const g = growthOf(skillId)
    if (!g) return { ok: false, reason: '未持有此法宝' }
    const cur = g.blood[g.bloodDir] ?? 0
    if (cur >= TREASURE_BLOOD_CAP) return { ok: false, reason: '当前方向已练满,须先换向' }
    if (!useInventory().spendMaterials({ [TREASURE_SOUL_ID]: TREASURE_BLOOD_TRAIN_SOUL_COST, [TREASURE_ZHICHI_ID]: 1 })) {
      return { ok: false, reason: '法宝魂魄或咫尺天涯不足' }
    }
    const gained = rng.chance(TREASURE_BLOOD_SUCCESS)
    if (gained) commitGrowth(skillId, { ...g, blood: { ...g.blood, [g.bloodDir]: cur + 1 } })
    return { ok: true, reason: gained ? '' : '血练未成,材料尽费', gained }
  }

  /**
   * 炼魂(§6.5):法宝附件 ×N → 法宝魂魄 ×N。
   *
   * 附件自门派禁地拾得,魂魄是血练的入口 —— 这条链让「捡回来的碎片」能变成能用的东西。
   * 一次可炼多份;附件事先点清,不足则一份不炼(先问后扣)。
   */
  function refineSoul(n = 1): { ok: boolean; reason: string; made?: number } {
    const times = Math.max(1, Math.floor(n))
    const need = TREASURE_REFINE_FUJIAN_COST * times
    const inv = useInventory()
    const have = inv.materialCount(TREASURE_FUJIAN_ID)
    if (have < need) return { ok: false, reason: `法宝附件不足(需 ${need},现有 ${have})` }
    if (!inv.spendMaterial(TREASURE_FUJIAN_ID, need)) return { ok: false, reason: '法宝附件不足' }
    inv.addMaterial(TREASURE_SOUL_ID, times)
    return { ok: true, reason: '', made: times }
  }

  /** 主角当前佩于技能位上的法宝技能(仅这些法宝的成长折算进主角面板) */
  const wornArtifacts = computed(() =>
    skillSlots.value.filter((id): id is string => !!id && isArtifactSkill(id)))

  /** 佩于技能位的法宝成长给主角面板的 mods 汇总(配件气血 + 隐藏属性 + 血练) */
  const treasureMods = computed(() => {
    const out: Record<string, number> = {}
    for (const id of wornArtifacts.value) {
      const g = treasureGrowth.value[id]
      if (!g) continue
      for (const [k, v] of Object.entries(treasureModsOf(g))) out[k] = (out[k] ?? 0) + (v ?? 0)
    }
    return out
  })

  /** 佩于技能位的法宝成长给主角真元的点数汇总(秘籍淬炼 + 血练真元方向) */
  const treasureYuan = computed(() => {
    let sum = 0
    for (const id of wornArtifacts.value) {
      const g = treasureGrowth.value[id]
      if (g) sum += treasureYuanOf(g)
    }
    return sum
  })

  /** 某件法宝的主技能实际等级(灌魔 + 配件 + 秘籍,封顶 5)—— 供 UI 显示 */
  function treasureMainLv(skillId: string): number {
    const g = treasureGrowth.value[skillId]
    return g ? mainSkillLevelOf(g) : 1
  }

  /** 某门法宝技能的当前战斗数值(含主技能等级与法宝等级缩放);供技能位/道侣出战消费 */
  function artifactSkillCombat(skillId: string): CombatSkill | undefined {
    return artifactCombatOf(skillId, treasureGrowth.value[skillId])
  }

  // ---------- buff ----------
  /** 同类 buff 续时不叠加(原作 addBuff 口径) */
  function addBuff(defId: string, now = Date.now()) {
    const def = buffDef(defId)
    if (!def) return // 引用了未注册的 buff:静默但审计会抓(spec 锁定)
    const exist = buffs.value.find((b) => b.defId === defId)
    if (exist) exist.endsAt = Math.max(exist.endsAt, now) + def.durationSec * 1000
    else buffs.value.push({ defId, endsAt: now + def.durationSec * 1000 })
  }

  function pruneBuffs(now = Date.now()) {
    buffs.value = buffs.value.filter((b) => b.endsAt > now)
  }

  function clearNegativeBuffs() {
    buffs.value = buffs.value.filter((b) => buffDef(b.defId)?.kind !== 'bad')
  }

  /**
   * 只清「败退之伤」那一类,保留中毒等其他负面状态。
   *
   * 为什么单独一条:败退要按连败升级伤势(轻伤 → 重伤 → 道基受损),
   * 若不先清旧的,屏幕上会同时挂着三档伤势、语义互相打架。
   * 而中毒来自别处,不该被一次败退顺手抹掉。
   */
  function clearWounds() {
    buffs.value = buffs.value.filter((b) => !WOUND_BUFF_IDS.has(b.defId))
  }

  const buffMods = computed(() => {
    const out: Record<string, number> = {}
    for (const b of buffs.value) {
      const def = buffDef(b.defId)
      if (!def) continue
      for (const [k, v] of Object.entries(def.mods)) out[k] = (out[k] ?? 0) + v
    }
    return out
  })

  function resetForRebirth() {
    learned.value = {}
    subGongfa.value = []
    mainGongfa.value = ''
    gongfaBranch.value = {}
    buffs.value = []
    // 参悟随转世作废:功法等级都清零了,修到一半的那一层没有意义
    studying.value = null
    // 技能书是外物、已悟招式是本世功法一路,与功法等级同进退
    skillBooks.value = {}
    learnedSkills.value = []
    skillSlots.value = []
    // 法宝是外物,转世不散 —— ownedArtifactSkills 与它的成长账 treasureGrowth 刻意不动
    // (与门派兑换「换了就是你的」同一口径)
  }

  function sanitize() {
    learned.value = Object.fromEntries(Object.entries(learned.value)
      .filter(([id, lv]) => gongfaDef(id) && Number.isFinite(lv) && lv >= 0))
    subGongfa.value = subGongfa.value.filter((id) => learned.value[id])
    if (!gongfaDef(mainGongfa.value) || !learned.value[mainGongfa.value]) mainGongfa.value = ''
    buffs.value = buffs.value.filter((b) => buffDef(b.defId) && Number.isFinite(b.endsAt))
    // 辅修不能超过当前辅修位数(藏经阁降级/换档后可能多出来一位)
    subGongfa.value = subGongfa.value.slice(0, subSlots.value)
    // 参悟状态自愈:功法已不存在、或时间字段不合法,一律作废(坏的存档不该让人卡住)
    const st = studying.value
    if (st) {
      const bad = !gongfaDef(st.gongfaId)
        || !Number.isFinite(st.startedAt) || !Number.isFinite(st.needSec) || !Number.isFinite(st.cost)
        || st.needSec <= 0 || !Number.isFinite(st.toLevel)
      if (bad) studying.value = null
    }
    // 技能书:未知书、非法本数一律丢(旧档没这几个字段时,原样补空,零迁移)
    const books: Record<string, number> = {}
    for (const [id, n] of Object.entries(skillBooks.value ?? {})) {
      const v = Math.floor(Number(n))
      if (skillBookById(id) && Number.isFinite(v) && v > 0) books[id] = v
    }
    skillBooks.value = books
    // 已悟技能:去重,且必须是 skills 表里真实存在的招式
    learnedSkills.value = [...new Set(learnedSkills.value ?? [])].filter((id) => !!skillById(id))
    // 法宝技能:去重,且必须是法宝表(核心法宝主技能)里认得的
    ownedArtifactSkills.value = [...new Set(ownedArtifactSkills.value ?? [])].filter((id) => isArtifactSkill(id))
    // 法宝成长账(§6.2–6.5):只留「已寻获的那几件」,逐件洗 —— 洗不动的整条抹掉(不连累法宝本身);
    // 已寻获却缺账的补一份新的(旧档零迁移)
    const growth: Record<string, TreasureGrowth> = {}
    for (const id of ownedArtifactSkills.value) {
      const raw = treasureGrowth.value?.[id]
      const washed = raw === undefined ? freshTreasureGrowth() : sanitizeTreasureGrowth(raw)
      if (washed) growth[id] = washed
    }
    treasureGrowth.value = growth
    // 技能位:空位保留(占位),未知/未得(技能书与法宝都不是)的/重复占用一律置空,再对齐位数
    const seen = new Set<string>()
    const slots: string[] = []
    for (const id of skillSlots.value ?? []) {
      const ok = !!id && isOwnedSkill(id) && !seen.has(id)
      if (ok) seen.add(id)
      slots.push(ok ? id : '')
    }
    skillSlots.value = slots
    alignSlots()
  }

  return {
    learned, mainGongfa, subGongfa, buffs, gongfaBranch, subSlots, studying,
    skillBooks, learnedSkills, ownedArtifactSkills, skillSlots, skillSlotCount, slotSkills,
    learn, levelOf, isMaxed, chooseBranch, gongfaMods, mainSkill, mysticSkill, mysticDef, setMain, setSub,
    grantSkillBook, readSkillBook, grantArtifactSkill, isOwnedSkill, equipSkill, unequipSkill, alignSlots,
    beginStudy, settleStudy, interruptStudy, studyElapsedSec,
    addBuff, pruneBuffs, clearNegativeBuffs, clearWounds, buffMods, resetForRebirth, sanitize,
    // 法宝成长链(§6.2–6.5)
    treasureGrowth, wornArtifacts, treasureMods, treasureYuan, artifactSkillCombat, treasureMainLv,
    treasureLevelUp, gumo1, gumo2, removeSub, miwen, equipAttachment, temperAttachment, reforgeAttachment,
    guiyuan, bloodSwitch, bloodTrain, refineSoul
  }
}, { persist: persistConfig('cultivation') })
