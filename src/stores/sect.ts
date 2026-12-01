import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { usePlayer } from './player'
import {
  BETRAY_DUNGEON_COOLDOWN_DAYS, MECHANISM_SLOT_CAP, SECTS, SECT_SKILLS, claimCost, gateSectDef,
  pointYieldPerHour, sectDef, sectRankName, nextRankAt, sectTaskDef, sectTaskPeriodKey,
  unlockedSectSkills,
  type ContribReward, type SectDef, type SectSkillDef
} from '@/data/sects'
import { settleSectPointsPure } from '@/core/settle/subsystems'
import { dayNumberOf } from '@/core/daily'

// 宗门分片:归属、贡献、占据的资源点。
//
// 两条生命周期纪律(与既有先例对齐):
//   ① **归属跨转世保留** —— 宗门是「道统」不是外物,同 mentorId 的先例
//      (player.ts 注释:「师承不随转世清空:那是『理念』,不是外物」)。
//   ② **资源点占据随转世清零** —— 那是这一世的经营成果,同 suppressedRegions。
//
// 贡献是本分片内部的一本账,**不进 resources.ts**:它与其它货币没有兑换关系,
// 塞进去只会让那个文件越来越像杂物间。先例:daoFruit / insight 同样不在 resources。

export const useSect = defineStore('sect', () => {
  /** 已拜入的宗门(空串 = 散修) */
  const sectId = ref('')
  /** 累计贡献(只增不减地记录「你为这一门做了多少」,阶由它派生) */
  const contribution = ref(0)
  /** 已占据的资源点(regionId) */
  const heldPoints = ref<string[]>([])
  /** 已兑换过的贡献奖励 id(每项只能换一次 —— 否则材料兑换会变成无限刷) */
  const claimed = ref<string[]>([])
  /** 资源点的产出小数累加器(不足 1 的零头不丢) */
  const pointFrac = ref(0)

  // ---------- §8.4 名声双阈值门派(机缘 8 槽) ----------

  /**
   * 威望:门派内部账本(禁地每层所得)。与全局「名声」货币分离 ——
   * 名声是**门槛**(只在 resources,不被消耗),威望是**在这一门里的资历**,
   * 叛门即清零(§8.2)。
   */
  const prestige = ref(0)
  /** 固定门派(性别/种族专属,不占机缘位;空串 = 无) */
  const fixedSectId = ref('')
  /** 机缘门派槽(8 个,可洗):存 GateSectDef.id 或 null */
  const mechanismSlots = ref<(string | null)[]>(Array(MECHANISM_SLOT_CAP).fill(null))
  /** 禁地掉落累计账本(太一石/法宝附件;抽象名,不引用灵材表) */
  const dungeonLoot = ref<Record<string, number>>({})
  /** 当前进入禁地的门派 id(空串 = 未入) */
  const forbiddenSectId = ref('')
  /** 当前门派禁地已通层数(只认「当前这一门」;分门存档见 forbiddenFloors) */
  const forbiddenFloor = ref(0)
  /**
   * 分门禁地层数存档(键 = 门派 id)。
   * 与 forbiddenFloor 的分工:forbiddenFloor 只认「当前这一门」,本表留着换门后的旧读数 ——
   * 「换门不丢进度」就靠它。落层统一走 writeFloor,两份一起写,不许各写各的。
   */
  const forbiddenFloors = ref<Record<string, number>>({})
  /** 各禁地「上次重置」的北京日号(键 = 门派 id;缺省视为从未重置) */
  const forbiddenResetDays = ref<Record<string, number>>({})
  /** 叛门后禁地 BOSS 冷却截止时间戳(0 = 无冷却) */
  const leaveCooldownUntil = ref(0)
  /** 门派任务周期键(周二/周六刷新)与本期已接取的任务 */
  const taskPeriodKey = ref('')
  const acceptedTasks = ref<string[]>([])
  /** 接取时各行为计数的基线(本世值 = 计数 − 基线;保证「接取后才算」) */
  const taskBaseline = ref<Record<string, number>>({})
  /** 各档捐纳灵石上次发生的 UTC 日号(键 = 档位数额,缺省视为从未捐纳) */
  const donateDays = ref<Record<string, number>>({})

  const def = computed<SectDef | undefined>(() => (sectId.value ? sectDef(sectId.value) : undefined))
  const joined = computed(() => !!def.value)
  const rankName = computed(() => sectRankName(contribution.value))
  /** 下一阶所需贡献(已至顶为 null)—— 让「还要攒多少」写得出来 */
  const nextRank = computed(() => nextRankAt(contribution.value))

  /** 是否有任意门派归属(固定理念门 / 固定门派 / 机缘槽) */
  const hasAnySect = computed(() => !!sectId.value || !!fixedSectId.value || mechanismSlots.value.some(Boolean))
  /** 按累计威望解锁的门派技能(累计不消耗,故为派生读数) */
  const unlockedSkills = computed<SectSkillDef[]>(() => unlockedSectSkills(prestige.value))
  /** 下一个待解锁的技能(已全解锁为 null) */
  const nextSkill = computed<SectSkillDef | undefined>(() =>
    SECT_SKILLS.find((s) => s.prestigeReq > prestige.value)
  )

  /** 该门的面板词条(拜入即得,与贡献多少无关 —— 身份而非兑换) */
  function panelMods(): Record<string, number> {
    const out: Record<string, number> = {}
    const d = def.value
    if (d) for (const [k, v] of Object.entries(d.mods)) out[k] = v as number
    // 门派技能:威望累计解锁的常驻词条(累计不消耗,所以解锁即长期有效)
    for (const sk of unlockedSkills.value) {
      for (const [k, v] of Object.entries(sk.mods)) out[k] = (out[k] ?? 0) + (v as number)
    }
    return out
  }

  // 把宗门词条注入 player —— 方向是 sect → player(单向)。
  // 反过来会让 player 读 sect 形成运行时环(与 companions/endgame 同一手法)。
  usePlayer().registerSectModsProvider(() => panelMods())
  usePlayer().registerSectContributionProvider(() => contribution.value)

  /** 拜入:一次定终身(改投需先脱离,见 leave) */
  function join(id: string): { ok: boolean; reason: string } {
    const d = sectDef(id)
    if (!d) return { ok: false, reason: '无此宗门' }
    if (sectId.value === id) return { ok: false, reason: `你已是${d.name}中人` }
    if (sectId.value) return { ok: false, reason: `你已在${def.value?.name ?? '别门'}门下 —— 先脱离` }
    sectId.value = id
    return { ok: true, reason: '' }
  }

  /**
   * 脱离。
   * 代价刻意做重:**贡献清零、资源点尽失** —— 叛门不是免费的重新选择,
   * 否则「选门派」这件事就没有分量了。
   */
  function leave(now = Date.now()): { ok: boolean; reason: string; lost: number } {
    if (!hasAnySect.value) {
      return { ok: false, reason: '你本就不在任何宗门', lost: 0 }
    }
    const lost = contribution.value
    sectId.value = ''
    fixedSectId.value = ''
    contribution.value = 0
    heldPoints.value = []
    pointFrac.value = 0
    // §8.2 叛门三笔代价:贡献不退(清零)、威望清零、机缘槽尽失;
    // 另加「3 天内不能打禁地 BOSS」的冷却(用时间戳口径,跨会话有效)。
    prestige.value = 0
    mechanismSlots.value = Array(MECHANISM_SLOT_CAP).fill(null)
    forbiddenSectId.value = ''
    forbiddenFloor.value = 0
    forbiddenFloors.value = {}
    forbiddenResetDays.value = {}
    leaveCooldownUntil.value = now + BETRAY_DUNGEON_COOLDOWN_DAYS * 86400000
    return { ok: true, reason: '', lost }
  }

  function addContribution(n: number) {
    if (!Number.isFinite(n) || n <= 0) return
    contribution.value += Math.floor(n)
  }

  /** 花贡献:不够则**一分不动**(与 resources.spendStone 同一条纪律) */
  function spendContribution(n: number): boolean {
    if (!Number.isFinite(n) || n <= 0) return false
    if (contribution.value < n) return false
    contribution.value -= n
    return true
  }

  function hasClaimed(rewardId: string) { return claimed.value.includes(rewardId) }

  function markClaimed(rewardId: string) { claimed.value = [...claimed.value, rewardId] }

  /**
   * 某档捐纳今日是否还能捐(**每档每日各一次**)。
   *
   * 为什么上闸:捐纳是「灵石 → 贡献」的兑换,而贡献又直接决定门中阶位。
   * 不设日限时,攒够灵石就能一口气把阶位顶满 —— 门中资历成了纯花钱的事,
   * 资源点按时辰慢慢收的那条路就没人走了。按档上闸,把「今天捐哪几档」
   * 压回一次取舍,而不是各档共用一注、捐一次就整日封盘。
   *
   * 日界走全项目唯一的 UTC 日号(core/daily),不另造时区口径。
   */
  function canDonateToday(step: number, now = Date.now()): boolean {
    return dayNumberOf(now) !== (donateDays.value[String(step)] ?? 0)
  }

  function markDonated(step: number, now = Date.now()) {
    donateDays.value = { ...donateDays.value, [String(step)]: dayNumberOf(now) }
  }

  /** 该门还剩哪些没换过的兑换项(供 UI 只列出还能换的) */
  const availableRewards = computed<ContribReward[]>(() =>
    (def.value?.rewards ?? []).filter((r) => !claimed.value.includes(r.id))
  )

  // ---------- 资源点 ----------

  const heldCount = computed(() => heldPoints.value.length)

  function holds(regionId: string) { return heldPoints.value.includes(regionId) }

  /** 该门可占、且尚未占据的点(供 UI 列出可争夺的) */
  const claimablePoints = computed(() =>
    (def.value?.resourcePoints ?? []).filter((r) => !heldPoints.value.includes(r))
  )

  function claim(regionId: string) { heldPoints.value = [...heldPoints.value, regionId] }

  function abandon(regionId: string) {
    heldPoints.value = heldPoints.value.filter((r) => r !== regionId)
  }

  /** 占据一点所需的贡献(价随区域阶涨) */
  function costOf(tier: number) { return claimCost(tier) }

  /** 每时贡献收益合计(供 UI 显示「每时 +N 贡献」) */
  function yieldPerHour(tierOf: (regionId: string) => number): number {
    return heldPoints.value.reduce((sum, rid) => sum + pointYieldPerHour(tierOf(rid)), 0)
  }

  /**
   * 结算资源点产出:dt 秒 → 贡献。
   *
   * **在线 tick 与离线结算都调它** —— 这是唯一出口。
   * (对比:镇压之地只写了离线那一段,在线没有,于是「挂机开着页面」与
   *  「关掉页面」收益不同。宗门不重复那个错误。)
   */
  function settlePoints(dtSec: number, tierOf: (regionId: string) => number): number {
    // 资源点公式收敛到 core/settle/subsystems.settleSectPointsPure —— 在线 tick 与离线同一实现。
    const r = settleSectPointsPure(heldPoints.value, pointFrac.value, contribution.value, dtSec, tierOf)
    contribution.value = r.contribution
    pointFrac.value = r.pointFrac
    return r.gained
  }

  // ---------- §8.4 名片/机缘槽 / 威望 / 禁地 / 任务 ----------

  function addPrestige(n: number) {
    if (!Number.isFinite(n) || n <= 0) return
    prestige.value += Math.floor(n)
  }

  function clearPrestige() { prestige.value = 0 }

  /** 拜入固定门派(性别/种族专属):只容一个,不占机缘位 */
  function joinFixed(id: string): { ok: boolean; reason: string } {
    const d = gateSectDef(id)
    if (!d || d.slotType !== '固定') return { ok: false, reason: '这不是固定门派' }
    if (fixedSectId.value === id) return { ok: false, reason: `你已是${d.name}中人` }
    if (fixedSectId.value) return { ok: false, reason: '你已有固定门派 —— 先叛门' }
    fixedSectId.value = id
    return { ok: true, reason: '' }
  }

  /** 禁地掉落入账(唯一出口) */
  function addDungeonLoot(name: string, n = 1) {
    if (!name || !Number.isFinite(n) || n <= 0) return
    dungeonLoot.value = { ...dungeonLoot.value, [name]: (dungeonLoot.value[name] ?? 0) + Math.floor(n) }
  }

  /** 机缘槽位内容(越界返回 null) */
  function mechanismOf(idx: number): string | null {
    return mechanismSlots.value[idx] ?? null
  }

  /** 入主一个机缘门派到指定槽(合法性由服务层判定,这里只落账) */
  function setMechanismSlot(idx: number, id: string): boolean {
    if (!Number.isInteger(idx) || idx < 0 || idx >= MECHANISM_SLOT_CAP) return false
    mechanismSlots.value = mechanismSlots.value.map((_v, i) => (i === idx ? id : _v))
    return true
  }

  /** 洗去一个槽位(可洗:清空即腾出) */
  function clearMechanismSlot(idx: number): boolean {
    if (!Number.isInteger(idx) || idx < 0 || idx >= MECHANISM_SLOT_CAP) return false
    mechanismSlots.value = mechanismSlots.value.map((_v, i) => (i === idx ? null : _v))
    return true
  }

  function isMechanismSect(id: string): boolean {
    return mechanismSlots.value.includes(id)
  }

  const mechanismCount = computed(() => mechanismSlots.value.filter(Boolean).length)

  /** 某门已通层数:当前这一门读 forbiddenFloor,其余读分门存档 */
  function floorOf(id: string): number {
    return id === forbiddenSectId.value ? forbiddenFloor.value : (forbiddenFloors.value[id] ?? 0)
  }

  /** 落层:当前读数与分门存档一起写 —— 两份漂移是「当前 + 历史」这类结构最常见的坏法 */
  function writeFloor(id: string, n: number) {
    const v = Math.max(0, Math.floor(n))
    forbiddenFloors.value = { ...forbiddenFloors.value, [id]: v }
    if (forbiddenSectId.value === id) forbiddenFloor.value = v
  }

  /**
   * 进入某门禁地。
   * 不给 floor 即**续闯**:接着这一门上次的层数(换门不丢进度落在这里);
   * 给了 floor 就就地改写(「重置进度」走这条)。
   */
  function enterForbidden(id: string, floor?: number) {
    const prev = forbiddenSectId.value
    if (prev === id) {
      if (floor !== undefined) writeFloor(id, floor)
      return
    }
    if (prev) writeFloor(prev, forbiddenFloor.value)
    forbiddenSectId.value = id
    if (floor !== undefined) writeFloor(id, floor)
    else forbiddenFloor.value = forbiddenFloors.value[id] ?? 0
  }

  /** 退出当前禁地:层数留在分门存档,再进来接着爬;这不消耗每日重置次数 */
  function leaveForbidden() {
    if (forbiddenSectId.value) writeFloor(forbiddenSectId.value, forbiddenFloor.value)
    forbiddenSectId.value = ''
    forbiddenFloor.value = 0
  }

  function setForbiddenFloor(n: number) {
    if (!forbiddenSectId.value) return
    writeFloor(forbiddenSectId.value, n)
  }

  /**
   * 该门禁地今日是否还能重置(**每个禁地各自每日一次**)。
   *
   * 为什么上闸:重置把层数打回第 1 层,而每层都给威望与掉落 ——
   * 不设日限就能「重置 → 反复刷第 1 层」无限提威望。日界走全项目唯一的北京日号(core/daily)。
   */
  function canResetForbiddenToday(id: string, now = Date.now()): boolean {
    return dayNumberOf(now) !== (forbiddenResetDays.value[id] ?? 0)
  }

  function markForbiddenReset(id: string, now = Date.now()) {
    forbiddenResetDays.value = { ...forbiddenResetDays.value, [id]: dayNumberOf(now) }
  }

  /** 是否处于叛门禁地冷却中 */
  function onDungeonCooldown(now = Date.now()): boolean {
    return leaveCooldownUntil.value > now
  }

  /** 刷新门派任务(周二/周六):周期键变了就清空本期接取 */
  function refreshTasks(now = Date.now()): boolean {
    const key = sectTaskPeriodKey(now)
    if (key === taskPeriodKey.value) return false
    taskPeriodKey.value = key
    acceptedTasks.value = []
    taskBaseline.value = {}
    return true
  }

  /** 接取门派任务:记录接取时的行为计数基线(接取后才算数) */
  function acceptTask(id: string, baseline = 0): boolean {
    if (!sectTaskDef(id)) return false
    if (acceptedTasks.value.includes(id)) return false
    acceptedTasks.value = [...acceptedTasks.value, id]
    taskBaseline.value = { ...taskBaseline.value, [id]: Math.max(0, Math.floor(baseline)) }
    return true
  }

  /** 某任务接取时的计数基线(未接取按 0) */
  function taskBaselineOf(id: string): number {
    return taskBaseline.value[id] ?? 0
  }

  function isTaskAccepted(id: string) { return acceptedTasks.value.includes(id) }

  /** 领奖后移出本期接取(同一期不再可领) */
  function removeTask(id: string) {
    acceptedTasks.value = acceptedTasks.value.filter((t) => t !== id)
    const next = { ...taskBaseline.value }
    delete next[id]
    taskBaseline.value = next
  }

  function resetForRebirth() {
    // 归属保留(道统不随转世断),但**这一世的经营成果清零**
    heldPoints.value = []
    pointFrac.value = 0
    // 贡献也归零:它是「这一世为宗门做了多少」的账,不是永久积分
    contribution.value = 0
    // 威望同属「这一世的经营」;机缘槽是归属(道统),保留
    prestige.value = 0
    forbiddenFloor.value = 0
    forbiddenSectId.value = ''
    forbiddenFloors.value = {}
    forbiddenResetDays.value = {}
    taskBaseline.value = {}
    // claimed 保留 —— 已换到手的功法/材料是实在的收获,不该因为转世再换一次
  }

  function sanitize() {
    if (typeof sectId.value !== 'string' || (sectId.value && !sectDef(sectId.value))) sectId.value = ''
    if (!Number.isFinite(contribution.value) || contribution.value < 0) contribution.value = 0
    contribution.value = Math.floor(contribution.value)
    if (!Number.isFinite(pointFrac.value) || pointFrac.value < 0) pointFrac.value = 0
    pointFrac.value = pointFrac.value % 1
    if (!Array.isArray(heldPoints.value)) heldPoints.value = []
    const valid = new Set(def.value?.resourcePoints ?? [])
    heldPoints.value = heldPoints.value.filter((r) => typeof r === 'string' && valid.has(r))
    if (!Array.isArray(claimed.value)) claimed.value = []
    const validRewards = new Set(SECTS.flatMap((s) => s.rewards.map((r) => r.id)))
    claimed.value = claimed.value.filter((r) => typeof r === 'string' && validRewards.has(r))
    // §8.4 威望 / 机缘槽 / 禁地 / 任务周期:坏档自愈,零迁移
    if (!Number.isFinite(prestige.value) || prestige.value < 0) prestige.value = 0
    prestige.value = Math.floor(prestige.value)
    if (!Array.isArray(mechanismSlots.value)) mechanismSlots.value = []
    {
      const used = new Set<string>()
      const next: (string | null)[] = []
      for (let i = 0; i < MECHANISM_SLOT_CAP; i++) {
        const v = mechanismSlots.value[i]
        const d = typeof v === 'string' ? gateSectDef(v) : undefined
        if (d && d.slotType === '机缘' && !used.has(d.id)) { next.push(d.id); used.add(d.id) }
        else next.push(null)
      }
      mechanismSlots.value = next
    }
    if (typeof forbiddenSectId.value !== 'string' || !gateSectDef(forbiddenSectId.value)) forbiddenSectId.value = ''
    if (!Number.isFinite(forbiddenFloor.value) || forbiddenFloor.value < 0) forbiddenFloor.value = 0
    forbiddenFloor.value = Math.floor(forbiddenFloor.value)
    // 分门禁地层数:键须是合法门派、值须是有限正整数,且不超过该门禁地层数上限
    if (!forbiddenFloors.value || typeof forbiddenFloors.value !== 'object') forbiddenFloors.value = {}
    else {
      const clean: Record<string, number> = {}
      for (const [k, v] of Object.entries(forbiddenFloors.value)) {
        const d = gateSectDef(k)
        if (!d || !Number.isFinite(v) || v <= 0) continue
        clean[k] = Math.min(Math.floor(v), d.dungeon.maxFloor)
      }
      forbiddenFloors.value = clean
    }
    // 当前这一门的层数:与分门存档取较大者并封顶(旧档只有 forbiddenFloor 时,靠这一步补进本表)
    if (forbiddenSectId.value) {
      const d = gateSectDef(forbiddenSectId.value)
      if (d) {
        const fromMap = forbiddenFloors.value[forbiddenSectId.value] ?? 0
        forbiddenFloor.value = Math.min(Math.max(forbiddenFloor.value, fromMap), d.dungeon.maxFloor)
        if (forbiddenFloor.value > fromMap) {
          forbiddenFloors.value = { ...forbiddenFloors.value, [forbiddenSectId.value]: forbiddenFloor.value }
        }
      }
    }
    // 各禁地「上次重置」日号:坏值/假门派一律清掉(清掉即「今日可重置」,零迁移)
    if (!forbiddenResetDays.value || typeof forbiddenResetDays.value !== 'object') forbiddenResetDays.value = {}
    else {
      const clean: Record<string, number> = {}
      for (const [k, v] of Object.entries(forbiddenResetDays.value)) {
        if (gateSectDef(k) && Number.isInteger(v) && v >= 0) clean[k] = v
      }
      forbiddenResetDays.value = clean
    }
    // 固定门派须是「固定」槽类型的合法 id;禁地掉落累计本须为有限正数
    if (typeof fixedSectId.value !== 'string' ||
      (fixedSectId.value && gateSectDef(fixedSectId.value)?.slotType !== '固定')) fixedSectId.value = ''
    if (!dungeonLoot.value || typeof dungeonLoot.value !== 'object') dungeonLoot.value = {}
    else {
      const clean: Record<string, number> = {}
      for (const [k, v] of Object.entries(dungeonLoot.value)) {
        if (k && typeof v === 'number' && Number.isFinite(v) && v > 0) clean[k] = Math.floor(v)
      }
      dungeonLoot.value = clean
    }
    if (!Number.isFinite(leaveCooldownUntil.value) || leaveCooldownUntil.value < 0) leaveCooldownUntil.value = 0
    if (typeof taskPeriodKey.value !== 'string') taskPeriodKey.value = ''
    // 捐纳日号(按档):坏值/旧档缺字段 → 清空,即「今日各档均可捐」,零迁移。
    // 旧档的单一 donateDay 字段不再读取,自然作废。
    if (!donateDays.value || typeof donateDays.value !== 'object') donateDays.value = {}
    else {
      const clean: Record<string, number> = {}
      for (const [k, v] of Object.entries(donateDays.value)) {
        const step = Number(k)
        if (Number.isInteger(step) && step > 0 && Number.isInteger(v) && v >= 0) clean[k] = v
      }
      donateDays.value = clean
    }
    if (!Array.isArray(acceptedTasks.value)) acceptedTasks.value = []
    acceptedTasks.value = acceptedTasks.value.filter((t) => typeof t === 'string' && !!sectTaskDef(t))
    if (!taskBaseline.value || typeof taskBaseline.value !== 'object') taskBaseline.value = {}
    else {
      const clean: Record<string, number> = {}
      for (const id of acceptedTasks.value) {
        const v = taskBaseline.value[id]
        clean[id] = typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
      }
      taskBaseline.value = clean
    }
  }

  return {
    sectId, contribution, heldPoints, claimed, pointFrac,
    // §8.4 名声双阈值门派
    prestige, fixedSectId, mechanismSlots, dungeonLoot, forbiddenSectId, forbiddenFloor, forbiddenFloors,
    forbiddenResetDays, leaveCooldownUntil, taskPeriodKey, acceptedTasks, taskBaseline, donateDays,
    def, joined, hasAnySect, rankName, nextRank, unlockedSkills, nextSkill, mechanismCount, panelMods,
    join, leave, addContribution, spendContribution, hasClaimed, markClaimed, availableRewards,
    canDonateToday, markDonated,
    heldCount, holds, claimablePoints, claim, abandon, costOf, yieldPerHour, settlePoints,
    addPrestige, clearPrestige, joinFixed, addDungeonLoot,
    mechanismOf, setMechanismSlot, clearMechanismSlot, isMechanismSect,
    floorOf, enterForbidden, leaveForbidden, canResetForbiddenToday, markForbiddenReset,
    setForbiddenFloor, onDungeonCooldown, refreshTasks, acceptTask, isTaskAccepted,
    taskBaselineOf, removeTask, resetForRebirth, sanitize
  }
}, { persist: persistConfig('sect') })
