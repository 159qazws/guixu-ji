import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AffixDef, EquipSlot, EquipmentInstance, SignInscription } from '@/types'
import { persistConfig } from '@/utils/storage'
import { equipmentMods, gearFlatsNow, generateEquipment, gearRebaseRatio, inferGearTier } from '@/core/equipGen'
import { forgeOreQty, forgeStoneCost, forgeTierOf } from '@/core/forgeService'
import { compareEvictable, salvageOf, sealCapacity, smeltValueOf, washCost } from '@/core/inventoryServices'
import { soulAwakened, soulMarkOf } from '@/core/soulMark'
import { sanitizeSoulMarkId } from '@/data/soulMarks'
import { smeltItemPure, smeltStoneCostOf, smeltTargetColorOf } from '@/core/smeltService'
import { SMELT_DAILY_LIMIT, canSmeltMore, smeltRemaining, type SmeltColor } from '@/data/smelt'
import { dayNumberOf } from '@/core/daily'
import { affixDef, AFFIXES } from '@/data/affixes'
import { stoneByTier } from '@/core/formulas'
import { gn, gnValue, type GNum } from '@/utils/gnum'
import { qualityByRank } from '@/data/qualities'
import { templateDef, EQUIPMENT_TEMPLATES } from '@/data/equipment'
import { setBonusesActive, setDef } from '@/data/setBonuses'
import { MATERIALS, materialDef } from '@/data/materials'
import { isHerbMaterialId } from '@/data/herbs'
import { GEM_COMBINE_NEED, parseGemId } from '@/data/gems'
import {
  DRILL_ORE_ID, DRILL_SUCCESS_RATE, canDrill, canSocket, combineCheck, drillHole, drillOreQty,
  holesOf, maxHoles, normalizeSockets, socketGem, socketsOf, unsocketGem
} from '@/core/gems'
import { createRandom, type RandomService } from '@/utils/random'
import {
  REFORGE_STONE_COST, TEMPER_CAP_MAX, TIANJI_STONE_ID,
  canReforgeTemper, temperCapOf
} from '@/data/temper'
import { HUNYUAN_CRYSTAL_ID, SIGN_CRYSTAL_COST, SIGN_MAX_LEVEL, signTributeOffer } from '@/data/sign'
import {
  canSign, crystalsFromSalvage, levelUp, makeSign, sanitizeSign, signMaxed, signModsOfItems
} from '@/core/signService'
import { enhanceStepMult, gainEnhance, gainSign, signValueMult } from '@/core/craft'
import { useResources } from './resources'
import { usePlayer } from './player'
import { useAdventure } from './adventure'
import { useLore } from './lore'
import { tributeFuelGateWithCounts } from '@/data/regionTributes'

const ITEM_CAP = 60
/** 单种宝石持有硬上限(防坏档/刷档异常值;正常游玩碰不到) */
const GEM_STACK_CAP = 9999

// ---------- 封器入道(转世传世) ----------
//
// 玩家可在背包装备上打「封印」印记:转世清场时,封了的器件不随皮囊散去,
// 而是转入跨世持久的 heirlooms(传世库),下一世随时取回。与 locked 并列、
// 互不隶属:上锁说「别拆」,封印说「带走」。
/** 传世库基础容量(件) */
export const HEIRLOOM_CAP_BASE = 2
/** 传世库硬上限(转世 2 次 +1、4 次再 +1,到此封顶) */
export const HEIRLOOM_CAP_MAX = 4
/** 可封印的最低品质档(rank4 极品起);带套装印记的器件不受此限 */
export const HEIRLOOM_MIN_RANK = 4
/** 转世确认时每件一次性收取 stoneByTier(tier, n) 灵石(封印动作本身免费、可反悔) */
export const HEIRLOOM_SEAL_FEE_N = 200

/** 传世库容量 = 已完成转世次数越多,能带的越多:≥2 次 +1,≥4 次再 +1,封顶 4 */
export function heirloomCap(reincarnationCount: number): number {
  const bonus = reincarnationCount >= 4 ? 2 : reincarnationCount >= 2 ? 1 : 0
  return Math.min(HEIRLOOM_CAP_MAX, HEIRLOOM_CAP_BASE + bonus)
}

/** 封印资格:极品(rank5)以上,或带套装印记(套装件最早也是 rank5,双保险而已) */
export function canBeSealed(it: EquipmentInstance): boolean {
  return it.qualityRank >= HEIRLOOM_MIN_RANK || !!it.setId
}

/** 该件转世封印的一次性费用(按器物阶数定价,与强化灵石同一把尺) */
export function sealCostOf(it: EquipmentInstance): GNum {
  return stoneByTier(templateDef(it.templateId).tier, HEIRLOOM_SEAL_FEE_N)
}

/** 转世封器结算报告(供转世链路弹提示) */
export interface RebirthHeirloomReport {
  /** 成功带入下一世的器件 */
  admitted: EquipmentInstance[]
  /** 没能带走的器件与原因(传世位满 / 灵石不足) */
  dropped: { item: EquipmentInstance; reason: string }[]
  /** 本次实际收取的灵石总额 */
  cost: GNum
}

/** 每次强化涨三维的百分比:刻意压小,强化是「补短板」而非主要成长来源 */
export const ENHANCE_STEP_PCT = 0.06
/** 强化等级上限(+50) */
export const ENHANCE_MAX_LEVEL = 50

/** 第 n 次强化要多少器灵尘(递增)**/
export function enhanceDustCost(step: number): number {
  return Math.round(4 * 1.35 ** Math.max(0, step - 1))
}

/** 第 n 次强化要多少灵石(按器物阶数定价)**/
export function enhanceStoneCost(it: EquipmentInstance, step: number): GNum {
  const tier = templateDef(it.templateId).tier
  return stoneByTier(tier, Math.round(12 * 1.3 ** Math.max(0, step - 1)))
}

export const useInventory = defineStore('inventory', () => {
  const items = ref<EquipmentInstance[]>([])
  const equipped = ref<Partial<Record<EquipSlot, string>>>({}) // slot -> uid
  const pills = ref<Record<string, number>>({})
  /**
   * 灵材持有量:materialId -> 数量。
   *
   * lore.materials 记的是**认知**(见过/认得/通途),不是持有 —— 于是 data/materials.ts
   * 那 30 件材料既没有产出也没有消耗,整部灵材谱是「一本你永远拿不到的东西的图鉴」。
   * 这里补上持有这一层,让它真正进入循环。
   */
  const materials = ref<Record<string, number>>({})
  /**
   * 宝石持有量:gemId(`gem_atk_lvl3`)→ 数量。
   * 嵌在装备孔里的宝石不在这里 —— 它随装备实例走(拆解/转世的语义与装备一致)。
   */
  const gems = ref<Record<string, number>>({})
  const unlocked = ref(false) // 背包页在筑基后才出现(原作内容闸门)
  /**
   * 传世库:转世时「封器入道」保住的器件。跨世持久、独立于 items ——
   * 不参与穿戴/分解/再封;取回(进 items、清 sealed)后才重新是活器件。
   */
  const heirlooms = ref<EquipmentInstance[]>([])
  /**
   * 熔炼次数账(§5.8):所属北京日号 + 今日已熔炼次数。
   * 日界口径与签到/天机/野外 BOSS 同一把尺(core/daily.dayNumberOf),不另造第二套「每日」。
   */
  const smeltDay = ref(0)
  const smeltUsed = ref(0)

  const equippedItems = computed(() => {
    const out: EquipmentInstance[] = []
    for (const uid of Object.values(equipped.value)) {
      const it = items.value.find((i) => i.uid === uid)
      if (it) out.push(it)
    }
    return out
  })

  const equipFlats = computed(() => {
    let attack = 0, defense = 0, maxHp = 0, speed = 0
    for (const it of equippedItems.value) { attack += it.attack; defense += it.defense; maxHp += it.maxHp; speed += it.speed }
    return { attack, defense, maxHp, speed }
  })

  const equipMods = computed(() => {
    // 套装加成并入装备 mods 的**唯一出口**:战斗/面板只消费这个 computed,
    // playerSnap 与战斗侧一律不另算套装。
    const out: Record<string, number> = { ...setBonusesActive(equippedItems.value) }
    for (const it of equippedItems.value) {
      for (const [k, v] of Object.entries(equipmentMods(it).mods)) out[k] = (out[k] ?? 0) + v
    }
    // 签名(§5.5):同样并进这个唯一出口;铭纹技艺在此放大签名数值(零级 ×1,完全中性)。
    for (const [k, v] of Object.entries(signModsOfItems(equippedItems.value, signValueMult()))) {
      out[k] = (out[k] ?? 0) + (v ?? 0)
    }
    return out
  })

  /** 战力分 = powerScore(三维)+ 词条折算后的等效强度;「一键换装」用它裁决 */
  function equippablePower(it: EquipmentInstance): number {
    return it.attack * 3 + it.defense * 2 + it.maxHp * 0.15 + it.speed * 60 +
      it.affixes.reduce((a, b) => a + b.value * 400, 0)
  }

  function acquire(it: EquipmentInstance) {
    items.value.unshift(it)
    if (items.value.length > ITEM_CAP) {
      // 超容自动回收。
      //
      // 原先这里按「战力最低者先弃」直接排 —— 于是**上锁的、强化过的都可能被静默销毁**：
      // 玩家花了器灵尘强化的那件，只要战力垫底就没了，既无提示也拿不回投入。
      // 现在改用 compareEvictable（有投入的排到最后）**并跳过已上锁的** ——
      // 上锁的全部语义就是「别碰」，超容也不该例外。
      const overflow = items.value.length - ITEM_CAP
      const spare = items.value
        .filter((x) => !Object.values(equipped.value).includes(x.uid) && !x.locked && !x.sealed)
        .sort(compareEvictable)
      for (let i = 0; i < overflow; i++) {
        const drop = spare[i]
        if (drop) {
          const back = salvageOf(drop)
          remove(drop.uid)
          useResources().addDust(back.dust)
          useResources().addStone(back.stone)
          // 超容回收同样是「熔炼掉了一件」,与手动分解同一账本口径(§13.1 累计熔炼)
          useResources().addCurrency('ronglianzhi', smeltValueOf(drop))
        }
      }
    }
  }

  function remove(uid: string) {
    items.value = items.value.filter((i) => i.uid !== uid)
    for (const [slot, u] of Object.entries(equipped.value)) {
      if (u === uid) delete equipped.value[slot as EquipSlot]
    }
  }

  /**
   * 穿戴(境界绑定校验)。向下兼容:装备所需境界 ≤ 玩家当前境界即可穿。
   * 装备有效境界 = 实例 tier(= 生成时落盘的境界阶);比较 major+1 而非相等 ——
   * 升境后旧装备(tier 更低)仍可穿,只有高于自身境界的装备才拒绝。
   */
  function equip(uid: string): boolean {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return false
    if (templateDef(it.templateId).tier > usePlayer().major + 1) return false
    equipped.value[templateDef(it.templateId).slot] = uid
    return true
  }

  function unequip(slot: EquipSlot) {
    delete equipped.value[slot]
  }

  /**
   * 分解返还。
   *
   * 走 inventoryServices.salvageOf 的**账本口径**(底材 + 投入的八成),
   * 而不是旧的 salvageDust(只看品质与词条数)。后者会让「强化过再拆」
   * 拿不回任何投入,等于惩罚强化;两者并存时同一次销毁还会给出两个不同的数。
   * 这条口径也保证「强化 → 拆解」永远不构成套利(返还率 0.8)。
   *
   * 熔炼值(§13.1「累计熔炼」)在销毁当下即入账,不走调用方那个 { dust, stone }
   * 预览口径 —— 它是「拆了几件」的累计,不是可预览的返还。
   */
  function salvage(uid: string): { dust: number; stone: GNum } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { dust: 0, stone: gn(0) }
    if (Object.values(equipped.value).includes(uid)) return { dust: 0, stone: gn(0) }
    if (it.locked) return { dust: 0, stone: gn(0) }
    // 封了印的是要跨世带走的器物,不许手滑拆掉(先取消封印再拆)
    if (it.sealed) return { dust: 0, stone: gn(0) }
    const back = salvageOf(it)
    // 销毁不吞宝石:孔里的石头先一颗颗退回持有,再删件(拆卸才是唯一消耗入口,
    // 而拆卸本身免费 —— 没有任何路径该让宝石被静默销毁)。
    for (const gemId of socketsOf(it)) if (gemId) addGem(gemId, 1)
    // 混元天晶(§5.5):分解「非稀有红装」才产出 —— 签名系统的唯一入口。
    const crystals = crystalsFromSalvage(it)
    if (crystals > 0) addMaterial(HUNYUAN_CRYSTAL_ID, crystals)
    useResources().addCurrency('ronglianzhi', smeltValueOf(it))
    remove(uid)
    return back
  }

  /**
   * 强化:消耗器灵尘与灵石提三维,并把投入记进 `invested` 账本。
   *
   * 账本原先**从未被写入过** —— 于是 salvageOf 里的「投入返还」那条线整条是死的,
   * 而器灵尘在中前期也只有一个出口(天道熔炉,还要 major≥9)。这里把它接上。
   */
  function enhance(uid: string, rng?: () => number): { ok: boolean; reason: string; spent?: { dust: number; stone: GNum } } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    // 强化上限 +50(与淬炼**拆为两条独立赛道**,互不影响)。
    const inv = it.invested ?? { dust: 0, stone: 0, times: 0 }
    const times = inv.times ?? 0
    if (times >= ENHANCE_MAX_LEVEL) return { ok: false, reason: `强化已至 +${ENHANCE_MAX_LEVEL} 上限` }
    // 次数单独记:dust 是「花了多少」而不是「做了几次」,拿它当次数会脱钩
    const step = times + 1
    const dustCost = enhanceDustCost(step)
    const stoneCost = enhanceStoneCost(it, step)
    const res = useResources()
    if (res.dust < dustCost) return { ok: false, reason: `器灵尘不足(需 ${dustCost})` }
    if (gnValue(res.spiritStone) < gnValue(stoneCost)) return { ok: false, reason: '灵石不足' }

    res.addDust(-dustCost)
    res.spendStone(stoneCost)
    // 三维按当阶基准的一个比例递增;涨得比掉落慢,所以强化是「补短板」而非主要成长。
    // 「锻打」技艺把这一比例抬高 —— 锤得越勤,每级涨得越多(封顶 +10%)。
    const pct = ENHANCE_STEP_PCT * enhanceStepMult()
    // 「至少 +1」下限:低阶装备的基准三维很小(如 t1 攻 5),6% 的增幅取整后会被抹平
    // (round(5×1.06)=5)—— 强化就变成「扣了料却不涨」的骗局。给每维一个 +1 地板,
    // 保证每一次强化都**可见地**更强;高阶时乘性项远大于 1,地板自然失效,不构成新溢出点。
    const grow = (v: number) => Math.max(v + 1, Math.round(v * (1 + pct)))
    const next: EquipmentInstance = {
      ...it,
      attack: grow(it.attack),
      defense: grow(it.defense),
      maxHp: grow(it.maxHp),
      // 强化只记账,不写 temper —— 淬炼是另一条独立赛道(见 reforgeTemper)
      invested: { dust: inv.dust + dustCost, stone: inv.stone + gnValue(stoneCost), times: step }
    }
    items.value = items.value.map((i) => (i.uid === uid ? next : i))
    // 真锤过一件才长锻打 —— 失败(料不够/到顶)不算
    gainEnhance()
    void rng
    return { ok: true, reason: '', spent: { dust: dustCost, stone: stoneCost } }
  }

  /**
   * 天机重铸(§5.4):淬炼满级后耗 1 颗「天机重铸石」——
   * 淬炼等级清零、上限 +1,直至 40 极值。重铸石来源为门派炼器阁(系统在 M5,
   * 本轮只落数据与消耗接口 —— 见 data/materials 的 m_tianji_stone)。
   */
  function reforgeTemper(uid: string): { ok: boolean; reason: string } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    if (!canReforgeTemper(it)) return { ok: false, reason: '未满当前淬炼上限,或已至 40 极值' }
    if (!spendMaterial(TIANJI_STONE_ID, REFORGE_STONE_COST)) return { ok: false, reason: '天机重铸石不足' }
    const nextCap = Math.min(TEMPER_CAP_MAX, temperCapOf(it) + 1)
    items.value = items.value.map((i) => (i.uid === uid ? { ...i, temper: 0, temperCap: nextCap } : i))
    return { ok: true, reason: '' }
  }

  /**
   * 炼器炉:耗 `FORGE_ORE_QTY` 枚「炼器」矿石 + 灵石,锻出一件该阶装备。
   *
   * 灵材谱「炼器」一门的**唯一消耗出口** —— 此前十六味矿石只产不耗(灵田/历练/坊市三处都在给),
   * 攒一身无处使。装备阶由矿石品阶反推(core/forgeService.forgeTierOf,与灵田/坊市同一把尺),
   * 石耗走 stoneByTier,不另立曲线。锻出的器物与掉落同一生成器,品质照旧看脸。
   */
  function forge(
    materialId: string,
    rng: RandomService = createRandom(),
    tributeId?: string
  ): { ok: boolean; reason: string; item?: EquipmentInstance } {
    const def = materialDef(materialId)
    if (!def || def.use !== '炼器') return { ok: false, reason: '此物不可入炉' }
    const need = forgeOreQty()
    const adv = useAdventure()
    if (tributeId) {
      const gate = tributeFuelGateWithCounts(
        tributeId, '炼器', materialCount(tributeId), adv.tributeUses[tributeId] ?? 0
      )
      if (!gate.ok) return { ok: false, reason: gate.reason }
    }
    // 土贡只代一单位矿石:五枚入炉时,四枚矿 + 一味土贡
    const oreNeed = Math.max(0, need - (tributeId ? 1 : 0))
    if (materialCount(materialId) < oreNeed) return { ok: false, reason: `矿石不足(需 ${oreNeed} 枚)` }
    const cost = forgeStoneCost(def.rank)
    const res = useResources()
    if (gnValue(res.spiritStone) < gnValue(cost)) return { ok: false, reason: '灵石不足' }
    if (!spendMaterial(materialId, oreNeed)) return { ok: false, reason: `矿石不足(需 ${oreNeed} 枚)` }
    if (tributeId) {
      if (!spendMaterial(tributeId, 1)) {
        addMaterial(materialId, oreNeed)
        return { ok: false, reason: '土贡不在囊中' }
      }
      if (!adv.noteTributeUse(tributeId)) {
        addMaterial(tributeId, 1)
        addMaterial(materialId, oreNeed)
        return { ok: false, reason: '此味土贡已入过炉' }
      }
      // 真入炉才算「通途」,与普通矿石同一层口径
      useLore().noteUsed(tributeId, true)
    }
    res.spendStone(cost)
    const item = generateEquipment(forgeTierOf(def.rank), rng)
    acquire(item)
    return { ok: true, reason: '', item }
  }

  /**
   * 落签(§5.5,仙品专属):耗 1 混元天晶,给仙品装备刻上玩家自定义签名。
   * 签名 = { text, level:1 },**永久绑定单件** —— 不可重掷、不可传承、不可移除。
   *
   * `inscriptionRegionId` 可选:只有本世真从该地荒驿问得签名门土贡时才允许记器铭。
   * 器铭不另扣料、不加属性,只是把这颗天晶的来处留在器上。
   */
  function sign(uid: string, text: string, inscriptionRegionId?: string): { ok: boolean; reason: string; level?: number } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    if (it.sign) return { ok: false, reason: '此器已有签名(不可改不可删)' }
    if (!canSign(it)) return { ok: false, reason: '仅仙品装备可落签' }

    let inscription: SignInscription | undefined
    if (inscriptionRegionId) {
      const offer = signTributeOffer(inscriptionRegionId)
      if (!offer) return { ok: false, reason: '此地无落签土贡' }
      if (useAdventure().postTributes[offer.regionId] !== offer.materialId) {
        return { ok: false, reason: `此世尚未问得${offer.regionName}土贡之晶` }
      }
      inscription = { regionId: offer.regionId, materialId: offer.materialId }
    }

    if (!spendMaterial(HUNYUAN_CRYSTAL_ID, SIGN_CRYSTAL_COST)) return { ok: false, reason: '混元天晶不足(分解极品装备可得)' }
    const next = makeSign(text, inscription)
    items.value = items.value.map((i) => (i.uid === uid ? { ...i, sign: next } : i))
    // 真刻过一次才长铭纹
    gainSign()
    return { ok: true, reason: '', level: next.level }
  }

  /**
   * 签名升阶(§5.5):耗 1 混元天晶提升签名等级(+1),封顶 +30。
   * 签名文字不变、不可改;等级越高附加属性越多。
   */
  function levelUpSign(uid: string): { ok: boolean; reason: string; level?: number } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it?.sign) return { ok: false, reason: '此器尚无签名' }
    if (signMaxed(it.sign)) return { ok: false, reason: `签名已至 +${SIGN_MAX_LEVEL} 上限` }
    if (!spendMaterial(HUNYUAN_CRYSTAL_ID, SIGN_CRYSTAL_COST)) return { ok: false, reason: '混元天晶不足(分解极品装备可得)' }
    const next = levelUp(it.sign)
    items.value = items.value.map((i) => (i.uid === uid ? { ...i, sign: next } : i))
    gainSign()
    return { ok: true, reason: '', level: next.level }
  }

  /**
   * 打孔:所有品质/境界装备皆可,耗炼器矿石,有成功率、可失败(失败矿石照扣、不增孔)。
   * 成功后该件孔数 +1,可镶嵌对应宝石。
   */
  function drill(uid: string, rng: RandomService = createRandom()): { ok: boolean; reason: string; holes?: number; success?: boolean } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    if (!canDrill(it)) return { ok: false, reason: `此器已打满 ${maxHoles(it.qualityRank)} 孔` }
    const qty = drillOreQty(it.qualityRank)
    if (materialCount(DRILL_ORE_ID) < qty) return { ok: false, reason: `炼器矿石不足(需 ${qty} 枚)` }
    spendMaterial(DRILL_ORE_ID, qty)
    if (rng.next() >= DRILL_SUCCESS_RATE) return { ok: false, reason: '打孔失败,矿石已耗', success: false }
    const next = drillHole(it, true)
    items.value = items.value.map((i) => (i.uid === uid ? next : i))
    return { ok: true, reason: '', holes: next.holes, success: true }
  }

  /**
   * 洗炼(§5.4 扩):重掷一条词条 —— 在既有「重铸」之上加了**逐条锁定**与**通洗追踪**。
   *
   * - 锁住的词条不被重掷(先解锁再洗);
   * - 价目走 inventoryServices.washCost:锁定条数越多单价越贵(REFORGE_SEAL_LOAD 已在册);
   * - 每洗一次该位 washes[i] +1;全部词条各洗过 ≥1 次即「通洗」,觉醒魂印。
   * 魂印 id 由 core/soulMark.soulMarkOf 唯一派生,此处只负责在觉醒当刻落盘。
   */
  function reforge(
    uid: string, affixIndex: number, roll: (a: AffixDef) => number
  ): { ok: boolean; reason: string; awakened?: boolean } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    if (affixIndex < 0 || affixIndex >= it.affixes.length) return { ok: false, reason: '无此词条位' }
    if (it.affixes.length <= 1) return { ok: false, reason: '仅一条词条,重铸无从下手' }
    if (it.affixLocks?.[affixIndex]) return { ok: false, reason: '此词条已锁定,先解锁再洗' }
    const lockedCount = (it.affixLocks ?? []).filter(Boolean).length
    const cost = washCost(it, lockedCount, stoneByTier)
    const res = useResources()
    if (gnValue(res.spiritStone) < gnValue(cost)) return { ok: false, reason: '灵石不足' }
    const cur = it.affixes[affixIndex]
    const def = affixDef(cur.affixId)
    res.spendStone(cost)
    const value = roll(def)
    const affixes = it.affixes.map((a, i) => (i === affixIndex ? { ...a, value, roll: 0.5 } : a))
    const washes = affixes.map((_, i) => (it.washes?.[i] ?? 0))
    washes[affixIndex] = (washes[affixIndex] ?? 0) + 1
    const next: EquipmentInstance = { ...it, affixes, washes }
    // 觉醒当刻落盘魂印(此件此前必未觉醒,故只在首次通洗时写)
    let awakened = false
    if (!it.soulMark && soulAwakened(next)) {
      const mark = soulMarkOf(next)
      if (mark) { next.soulMark = mark; awakened = true }
    }
    items.value = items.value.map((i) => (i.uid === uid ? next : i))
    return { ok: true, reason: '', awakened }
  }

  /**
   * 逐条锁定词条:洗炼时锁住的位不被重掷。
   * 锁定上限 = sealCapacity(至少留一个可洗位)—— 与「可重铸位」同一口径,不另设一套上限。
   */
  function setAffixLock(uid: string, affixIndex: number, locked: boolean): { ok: boolean; reason: string } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    if (affixIndex < 0 || affixIndex >= it.affixes.length) return { ok: false, reason: '无此词条位' }
    const locks = it.affixes.map((_, i) => it.affixLocks?.[i] ?? false)
    if (locked && !locks[affixIndex]) {
      const cap = sealCapacity(it)
      if (locks.filter(Boolean).length >= cap) {
        return { ok: false, reason: `最多锁 ${cap} 条(至少留一条可洗)` }
      }
    }
    locks[affixIndex] = locked
    items.value = items.value.map((i) => (i.uid === uid ? { ...i, affixLocks: locks } : i))
    return { ok: true, reason: '' }
  }

  /**
   * 跨日归零熔炼次数(北京日界,与 world.ensureDaily 同一条尺)。
   * 惰性推进:由 smelt / smeltRemainingToday 在读取前调用,不依赖引擎 tick。
   */
  function ensureSmeltDay(now: number = Date.now()) {
    const day = dayNumberOf(now)
    if (smeltDay.value !== day) {
      smeltDay.value = day
      smeltUsed.value = 0
    }
  }

  /** 今日剩余熔炼次数;跨日未刷新时按满额算(不误报「已用尽」) */
  function smeltRemainingToday(now: number = Date.now()): number {
    if (smeltDay.value !== dayNumberOf(now)) return SMELT_DAILY_LIMIT
    return smeltRemaining(smeltUsed.value)
  }

  /**
   * 熔炼(§5.8):花灵石把一件器物沿色链升一档(蓝→绿→橙→红),每日次数有上限。
   *
   * 先问后扣:先查「还能不能炼」与「炼得起吗」,任一不满足则一步不动
   * (与 spendStone 同一条纪律)。红品器物无下一色,直接拒。
   */
  function smelt(uid: string): { ok: boolean; reason: string; to?: SmeltColor } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    const to = smeltTargetColorOf(it)
    if (!to) return { ok: false, reason: '已至红品终点,无处可炼' }
    ensureSmeltDay()
    if (!canSmeltMore(smeltUsed.value)) {
      return { ok: false, reason: `今日熔炼已用尽(${SMELT_DAILY_LIMIT} 次),明日再来` }
    }
    if (!useResources().spendStone(smeltStoneCostOf(it))) return { ok: false, reason: '灵石不足' }
    smeltUsed.value += 1
    const next = smeltItemPure(it)
    items.value = items.value.map((i) => (i.uid === uid ? next : i))
    return { ok: true, reason: '', to }
  }

  /**
   * 批量强化:只强**已穿**的装备。
   *
   * 每件走既有的 `enhance(uid)` —— 它已是原子的(先查两项消耗,够了才扣),
   * 所以资源不够时该件返回失败、后面也一并失败,不会出现「扣了钱没加属性」。
   * 也正因如此,这里不需要自己再过一遍成本公式(那会形成第二套口径)。
   */
  function enhanceMany(): { count: number; dust: number; stone: number; stoppedBy: string } {
    let count = 0, dust = 0, stone = 0, stoppedBy = ''
    for (const it of equippedItems.value) {
      const r = enhance(it.uid)
      if (!r.ok) { stoppedBy = r.reason; break }
      count++
      dust += r.spent?.dust ?? 0
      stone += gnValue(r.spent?.stone ?? gn(0))
    }
    return { count, dust, stone, stoppedBy }
  }

  function setLocked(uid: string, locked: boolean) {
    items.value = items.value.map((i) => (i.uid === uid ? { ...i, locked } : i))
  }

  /**
   * 封印 / 取消封印(封器入道的记账动作,本身免费、转世确认前可随时反悔)。
   *
   * - 资格:极品(rank5)以上,或带套装印记;
   * - 容量:传入当前已完成转世次数时,按传世库空位拦(库里旧件 + 背包已封件
   *   不得超过 heirloomCap(count));不传则只做资格校验,容量留给转世结算裁剪;
   * - 只对背包 items 生效 —— 传世库里的器件不参与再封,取回到背包后才能再封。
   */
  function setSealed(uid: string, sealed: boolean, reincarnationCount?: number): { ok: boolean; reason: string } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    if (sealed) {
      if (!canBeSealed(it)) return { ok: false, reason: '仅极品以上或套装器件可封' }
      if (reincarnationCount !== undefined) {
        const cap = heirloomCap(reincarnationCount)
        const used = heirlooms.value.length +
          items.value.reduce((n, x) => n + (x.sealed && x.uid !== uid ? 1 : 0), 0)
        if (used >= cap) return { ok: false, reason: `传世位已满(可带 ${cap} 件),先取消一件封印` }
      }
    }
    items.value = items.value.map((i) => (i.uid === uid ? { ...i, sealed } : i))
    return { ok: true, reason: '' }
  }

  /** 取回传世器件:进背包、清封印;取回不扣费。行囊满则不动(免得被超容回收) */
  function retrieveHeirloom(uid: string): { ok: boolean; reason: string } {
    const idx = heirlooms.value.findIndex((h) => h.uid === uid)
    if (idx < 0) return { ok: false, reason: '无此传世器件' }
    if (items.value.length >= ITEM_CAP) return { ok: false, reason: '行囊已满,先整理出空位' }
    const [h] = heirlooms.value.splice(idx, 1)
    items.value.unshift({ ...h, sealed: false })
    return { ok: true, reason: '' }
  }

  /**
   * 批量销毁。
   *
   * **逐件复用上面的 `salvage(uid)`** —— 它已经正确处理了「装备中/上锁则不动」
   * 与账本口径的返还。这里绝不另算一遍返还：一旦两处各写一份，
   * 预览看到的数就会和实际拆出的数对不上（本项目已经踩过这个坑）。
   */
  function salvageMany(uids: string[]): { dust: number; stone: GNum; count: number; skipped: string[] } {
    let dust = 0
    let stone = 0
    let count = 0
    const skipped: string[] = []
    for (const uid of uids) {
      const before = items.value.length
      const back = salvage(uid)
      if (items.value.length === before) {
        // 没被移除 = 被守卫拦下（不存在 / 装备中 / 已上锁）
        skipped.push(uid)
        continue
      }
      dust += back.dust
      stone += gnValue(back.stone)
      count++
    }
    return { dust, stone: gn(stone), count, skipped }
  }

  function addPill(id: string, n = 1) {
    pills.value[id] = (pills.value[id] ?? 0) + n
  }

  function takePill(id: string, n = 1): boolean {
    if ((pills.value[id] ?? 0) < n) return false
    pills.value[id] -= n
    if (pills.value[id] <= 0) delete pills.value[id]
    return true
  }

  // ---------- 灵材 ----------

  function addMaterial(id: string, n = 1) {
    if (n <= 0) return
    materials.value = { ...materials.value, [id]: (materials.value[id] ?? 0) + n }
  }

  function materialCount(id: string): number {
    return materials.value[id] ?? 0
  }

  /** 花灵材:不够则一分不动(与 spendStone / spendPage 同一条纪律) */
  function spendMaterial(id: string, n: number): boolean {
    if ((materials.value[id] ?? 0) < n) return false
    const next = { ...materials.value, [id]: (materials.value[id] ?? 0) - n }
    if (next[id] <= 0) delete next[id]
    materials.value = next
    return true
  }

  /** 一键消耗:按 {id: n} 逐个扣,任一不足则整批回滚(不给「扣一半」的中间态) */
  function spendMaterials(cost: Record<string, number>): boolean {
    for (const [id, n] of Object.entries(cost)) {
      if ((materials.value[id] ?? 0) < n) return false
    }
    let next = { ...materials.value }
    for (const [id, n] of Object.entries(cost)) {
      next[id] = (next[id] ?? 0) - n
      if (next[id] <= 0) delete next[id]
    }
    materials.value = next
    return true
  }

  const materialTotal = computed(() => Object.values(materials.value).reduce((a, b) => a + b, 0))

  // ---------- 宝石:持有 / 镶嵌 / 拆卸 / 合成 ----------

  function gemCount(gemId: string): number {
    return gems.value[gemId] ?? 0
  }

  /** 收宝石(超硬上限裁剪,防坏档数值) */
  function addGem(gemId: string, n = 1) {
    if (!parseGemId(gemId) || n <= 0) return
    gems.value = {
      ...gems.value,
      [gemId]: Math.min(GEM_STACK_CAP, (gems.value[gemId] ?? 0) + Math.floor(n))
    }
  }

  /** 花宝石:不够则一分不动(与 spendMaterial 同纪律) */
  function spendGem(gemId: string, n = 1): boolean {
    if ((gems.value[gemId] ?? 0) < n) return false
    const next = { ...gems.value, [gemId]: (gems.value[gemId] ?? 0) - n }
    if (next[gemId] <= 0) delete next[gemId]
    gems.value = next
    return true
  }

  /**
   * 镶嵌:占用一个空孔,并从持有里扣掉该宝石(原子:先查孔位与持有,够了才扣)。
   * 孔数/孔位规则全在 core/gems.canSocket —— 这里不重复判品质。
   */
  function socketInto(uid: string, index: number, gemId: string): { ok: boolean; reason: string } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    if (!canSocket(it, index, gemId)) return { ok: false, reason: '此孔不可镶嵌' }
    if (!spendGem(gemId, 1)) return { ok: false, reason: '没有这种宝石' }
    items.value = items.value.map((i) => (i.uid === uid ? socketGem(i, index, gemId) : i))
    return { ok: true, reason: '' }
  }

  /** 拆卸:免费,宝石原样返还持有 */
  function unsocketFrom(uid: string, index: number): { ok: boolean; reason: string; gemId?: string } {
    const it = items.value.find((i) => i.uid === uid)
    if (!it) return { ok: false, reason: '无此器物' }
    const r = unsocketGem(it, index)
    if (!r.gemId) return { ok: false, reason: '该孔空着' }
    items.value = items.value.map((i) => (i.uid === uid ? r.item : i))
    addGem(r.gemId!, 1)
    return { ok: true, reason: '', gemId: r.gemId }
  }

  /**
   * 合成:同级 3 合 1(扣 3 发 1)。数值校验走 core/gems.combineCheck ——
   * lvl5 不可再合、持有不足整批不动。
   */
  function combineGem(gemId: string): { ok: boolean; reason: string; out?: string } {
    const check = combineCheck(gemId, gemCount(gemId))
    if (!check.ok || !check.out) return { ok: false, reason: check.reason }
    if (!spendGem(gemId, GEM_COMBINE_NEED)) return { ok: false, reason: '材料不足' }
    addGem(check.out, 1)
    return { ok: true, reason: '', out: check.out }
  }

  /**
   * 碎掉一枚丹药(败退惩罚用):从**存量最多**的那一种里扣一枚。
   *
   * 为什么挑最多的那种:败退惩罚的意义是「有损失」,不是「精准毁掉你最珍贵的那枚」——
   * 后者是恶意设计。留返回的 id 供 UI 说清碎了什么。
   */
  function breakOnePill(): string | null {
    const entries = Object.entries(pills.value).filter(([, n]) => n > 0)
    if (!entries.length) return null
    entries.sort((a, b) => b[1] - a[1])
    const [id] = entries[0]
    takePill(id, 1)
    return id
  }

  /**
   * 转世清场。外物散去(items / equipped / pills / materials),唯独封了印的器件
   * 经「封器入道」转入跨世的 heirlooms:
   *
   * - 容量按**传世库总量**裁剪:库里旧件已占名额,新封件只补空位
   *   (heirloomCap 随转世次数只增不减,旧件永远不会把新一世的库挤爆);
   * - 每件在**此刻**一次性收 stoneByTier(tier, 200) 灵石 —— 所以调用方必须在
   *   灵石清零之前调本函数;钱不够的件不带走、不收费,写进 dropped 供提示;
   * - 封印是免费可反悔的记账,只有真正带走才收费。
   *
   * @param reincarnationCount 已完成转世次数(计数在 player.rebirth 里 +1,
   *        故转世链路在清场时传入的是 +1 前的值)。
   */
  function resetForRebirth(reincarnationCount = 0): RebirthHeirloomReport {
    const res = useResources()
    const admitted: EquipmentInstance[] = []
    const dropped: RebirthHeirloomReport['dropped'] = []
    let cost = 0
    const cap = heirloomCap(reincarnationCount)
    const known = new Set(heirlooms.value.map((h) => h.uid))

    for (const it of items.value) {
      if (!it.sealed) continue
      // 防御:坏档里不具资格 / uid 与库内重复的,按散件清掉
      if (!canBeSealed(it) || known.has(it.uid)) {
        dropped.push({ item: it, reason: '不具封印资格' })
        continue
      }
      if (heirlooms.value.length + admitted.length >= cap) {
        dropped.push({ item: it, reason: '传世位已满' })
        continue
      }
      const fee = sealCostOf(it)
      if (!res.spendStone(fee)) {
        dropped.push({ item: it, reason: '灵石不足' })
        continue
      }
      cost += gnValue(fee)
      admitted.push({ ...it, sealed: true })
    }
    if (admitted.length) heirlooms.value = [...heirlooms.value, ...admitted]

    items.value = []
    equipped.value = {}
    pills.value = {}
    materials.value = {}
    // 散装宝石同属外物,随皮囊散去;已嵌进封印器件的石头随器件传世,不在此列。
    gems.value = {}
    unlocked.value = false
    return { admitted, dropped, cost: gn(cost) }
  }

  /** 装备实例合法性校验(sanitize 用):宁删错档,不把脏数据带进战斗/传世 */
  function isValidEquipment(x: unknown): x is EquipmentInstance {
    if (typeof x !== 'object' || x === null) return false
    const i = x as Partial<EquipmentInstance>
    if (typeof i.uid !== 'string' || !i.uid) return false
    if (!EQUIPMENT_TEMPLATES.some((t) => t.id === i.templateId)) return false
    if (typeof i.qualityRank !== 'number' || i.qualityRank < 1 || i.qualityRank > 9) return false
    // 注:qualityRank 允许 1..9 过校验,旧 9 档在 normalizeEquipment 内迁移到 1..5
    for (const k of ['attack', 'defense', 'maxHp', 'speed'] as const) {
      if (typeof i[k] !== 'number' || !Number.isFinite(i[k]) || (i[k] as number) < 0) return false
    }
    if (!Array.isArray(i.affixes)) return false
    return i.affixes.every((a) =>
      typeof a?.affixId === 'string' && AFFIXES.some((d) => d.id === a.affixId) &&
      typeof a.value === 'number' && Number.isFinite(a.value))
  }

  /** 抹掉不注册的套装印记与非法布尔(印记只影响套装统计,不该连累整件被删) */
  function normalizeEquipment(i: EquipmentInstance): EquipmentInstance {
    const out: EquipmentInstance = { ...i }
    if (out.setId !== undefined && !setDef(out.setId)) delete out.setId
    if (out.sealed !== true) delete out.sealed

    // ---- 品质迁移:旧 9 档 → 新 5 档(幂等:新档 rank ≤5 直接跳过) ----
    const times = out.invested?.times ?? 0
    const enhanceMult = (1 + ENHANCE_STEP_PCT) ** times
    const legacyQuality = out.qualityRank > 5
    if (legacyQuality) out.qualityRank = Math.min(5, Math.ceil(out.qualityRank / 2))

    // ---- 掉落阶自愈 + 属性归一 ----
    // 老装备(2026-10 曲线复审前)无 tier:按旧曲线反演掉落阶。
    if (typeof out.tier !== 'number' || !Number.isFinite(out.tier) || out.tier < 1 || out.tier > 12) {
      // 老档强化是纯乘性(无 +1 地板),故用 (1+ENHANCE_STEP_PCT)^times 反推基准,再判阶。
      // 注意:品质迁移后 rank 变了,反演会有偏差 —— 仅在极老装备(无 tier)上发生,可接受。
      out.tier = inferGearTier(out, enhanceMult)
    }
    if (legacyQuality) {
      // 品质档整体重定义,老 flats 与 mult 口径不再可比 —— 直接按新口径整段重算(保留强化乘区),
      // 不做比例归一,避免「旧 mult/新 mult」混合出畸值。
      const flats = gearFlatsNow(out.tier, out.templateId, out.qualityRank)
      out.attack = Math.round(flats.attack * enhanceMult)
      out.defense = Math.round(flats.defense * enhanceMult)
      out.maxHp = Math.round(flats.maxHp * enhanceMult)
      out.speed = (templateDef(out.templateId).base.speed ?? 0) > 0 ? Math.round(out.qualityRank / 2) : 0
    } else if (typeof i.tier !== 'number') {
      // 新品质但曲线复审前的老装备:按当前曲线比例归一(保留强化/熔炼倍率)
      const r = gearRebaseRatio(out.tier, out.templateId, out.qualityRank)
      if (r !== 1) {
        out.attack = Math.round(out.attack * r)
        out.defense = Math.round(out.defense * r)
        out.maxHp = Math.round(out.maxHp * r)
      }
    }

    // ---- 淬炼迁移:旧「强化即淬炼」一次性落到 temper 字段;此后两赛道独立 ----
    if (typeof out.temper === 'number' && Number.isFinite(out.temper)) {
      out.temper = Math.max(0, Math.floor(out.temper))
    } else if (times > 0) {
      out.temper = Math.min(temperCapOf(out), times)
    } else {
      delete out.temper
    }
    if (typeof out.temperCap === 'number' && Number.isFinite(out.temperCap)) {
      out.temperCap = Math.min(TEMPER_CAP_MAX, Math.max(1, Math.floor(out.temperCap)))
    } else delete out.temperCap

    // ---- 打孔/孔槽自愈:孔数夹回 [0,maxHoles];长度不齐/坏宝石 id 一律重排 ----
    const holes = holesOf(out)
    if (holes > 0) out.holes = holes
    else delete out.holes
    const sockets = normalizeSockets(out)
    if (sockets) out.sockets = sockets
    else { delete out.sockets }

    // ---- 签名(§5.5,仙品专属):仅仙品且结构合法才保留;旧模型一律清洗 ----
    const sign = sanitizeSign(out.sign)
    if (sign && out.qualityRank >= 5) out.sign = sign
    else delete out.sign

    // ---- 洗炼锁定 / 通洗次数 / 魂印(§5.4 扩)自愈 ----
    // 两个数组一律与 affixes 等长;锁定条数按 sealCapacity 裁剪(坏档不许把词条位全锁死)。
    const rawLocks = out.affixLocks
    if (Array.isArray(rawLocks)) {
      const locks = out.affixes.map((_, i) => rawLocks[i] === true)
      const cap = sealCapacity(out)
      let kept = 0
      for (let i = 0; i < locks.length; i++) {
        if (!locks[i]) continue
        if (kept < cap) kept++
        else locks[i] = false
      }
      if (locks.some(Boolean)) out.affixLocks = locks
      else delete out.affixLocks
    } else delete out.affixLocks
    const rawWashes = out.washes
    if (Array.isArray(rawWashes)) {
      const washes = out.affixes.map((_, i) => {
        const v = rawWashes[i]
        return Number.isFinite(v) && (v as number) > 0 ? Math.floor(v as number) : 0
      })
      if (washes.some((x) => x > 0)) out.washes = washes
      else delete out.washes
    } else delete out.washes
    // 魂印:只在「通洗且归口一致」时保留;坏 id / 未通洗 / 归口漂移一律清掉,由洗炼重新落盘。
    if (out.soulMark !== undefined) {
      const valid = sanitizeSoulMarkId(out.soulMark)
      if (valid && soulAwakened(out) && soulMarkOf(out) === valid) out.soulMark = valid
      else delete out.soulMark
    }
    return out
  }

  function sanitize() {
    items.value = items.value
      .filter((i) => typeof i?.uid === 'string' && !!templateDef(i.templateId))
      .map(normalizeEquipment)
    const uids = new Set(items.value.map((i) => i.uid))
    for (const [slot, u] of Object.entries(equipped.value)) {
      if (!uids.has(u)) delete equipped.value[slot as EquipSlot]
    }
    pills.value = Object.fromEntries(Object.entries(pills.value)
      .filter(([, n]) => Number.isFinite(n) && n > 0))
    // 灵材:只留真实存在的材料 id,数量取正整;坏的存档不崩。
    // 药草/种子/灵土(五行炼丹与灵田用)同走这一账本,故一并放行。
    if (typeof materials.value !== 'object' || materials.value === null) materials.value = {}
    materials.value = Object.fromEntries(Object.entries(materials.value)
      .filter(([id, n]) => (MATERIALS.some((m) => m.id === id) || isHerbMaterialId(id)) && Number.isFinite(n) && n > 0)
      .map(([id, n]) => [id, Math.floor(n)]))
    // 宝石:白名单 gem id(parseGemId 同时验品种与 1~5 重)、正整数、硬上限裁剪
    if (typeof gems.value !== 'object' || gems.value === null) gems.value = {}
    gems.value = Object.fromEntries(Object.entries(gems.value)
      .filter(([id, n]) => !!parseGemId(id) && Number.isFinite(n) && n > 0)
      .map(([id, n]) => [id, Math.min(GEM_STACK_CAP, Math.floor(n))]))
    // 传世库:老档无此字段时建店默认 [];坏档只留合法结构,按硬上限裁剪。
    // 传世态保留 sealed 标记(取回时才清);套装印记同样要真。
    if (!Array.isArray(heirlooms.value)) heirlooms.value = []
    heirlooms.value = heirlooms.value
      .filter(isValidEquipment)
      .map(normalizeEquipment)
      .filter((i) => i.sealed === true)
      .slice(0, HEIRLOOM_CAP_MAX)
    // 熔炼次数账:日号取非负整数、已用次数夹回 [0, 每日上限],坏值不炸也不吞次数
    smeltDay.value = Number.isFinite(smeltDay.value) && smeltDay.value > 0 ? Math.floor(smeltDay.value) : 0
    const used = Math.floor(Number(smeltUsed.value))
    smeltUsed.value = Number.isFinite(used) ? Math.min(SMELT_DAILY_LIMIT, Math.max(0, used)) : 0
  }

  function qualityName(it: EquipmentInstance): string {
    return qualityByRank(it.qualityRank).name
  }

  return {
    items, equipped, pills, unlocked, heirlooms, equippedItems, equipFlats, equipMods, ITEM_CAP,
    acquire, remove, equip, unequip, salvage, salvageMany, enhanceMany, addPill, takePill, breakOnePill, resetForRebirth, sanitize,
    materials, materialTotal, addMaterial, materialCount, spendMaterial, spendMaterials,
    gems, gemCount, addGem, spendGem, socketInto, unsocketFrom, combineGem,
    enhance, reforge, reforgeTemper, forge, setLocked, salvageOf, setAffixLock,
    smeltDay, smeltUsed, smelt, smeltRemainingToday, ensureSmeltDay,
    sign, levelUpSign, drill,
    setSealed, retrieveHeirloom,
    equippablePower, qualityName
  }
}, { persist: persistConfig('inventory') })
