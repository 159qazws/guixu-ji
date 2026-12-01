import type { EquipmentInstance, RegionDef } from '@/types'
import type { RandomService } from '@/utils/random'
import { gnMulN, type GNum } from '@/utils/gnum'
import { BATTLE_EXP_SECS, INSTANT_EXP_LAYER_CAP, PET_EGG_BOSS_CHANCE, PET_EGG_MIN_TIER } from '@/data/constants'
import { expFromSecs, stoneByTier } from './formulas'
import { cfg } from './remoteConfig'
import { personalityEffects } from '@/data/pets'
import { PET_EGG_MATERIAL_ID } from '@/data/petSource'
import { generateEquipment, qualityForTier } from './equipGen'
import { artifactsAtTier } from '@/data/artifacts'
import { scripturesAtTier } from '@/data/scriptures'
import { gubaoAtTier } from '@/data/gubao'
import { shentongAtTier } from '@/data/shentai'
import { artifactSkillPool } from '@/data/artifactSkills'
import { PILLS } from '@/data/pills'
import { MATERIALS } from '@/data/materials'
import { randomGemId } from './gems'
import { rollLootGongfa } from './gongfaRoll'
import { resolveDropPoolItems } from './dropPool'
import { cardQualityForMajor, type DaoistQuality } from '@/data/companions'

// 战利品:一切奖励都从「等效闭关秒数」「石按阶」这两把尺出发。
// 新增奖励渠道时只准调这里的出口,不准在调用点手搓数值。

/** 洗髓丹材料 id(洗髓道体用;rank3,首领才有小概率带出) */
export const XISUI_DAN_ID = 'm_xisui_dan'

// ---------- 宝石掉率(长线合成 sink 的入口,概率刻意压低) ----------
/** 普通怪:12% 掉 1 颗一重石 */
const GEM_MOB_CHANCE = 0.12
/** 首领:60% 掉 1~2 颗一重石 */
const GEM_BOSS_CHANCE = 0.6
/** 首领:15% 另掉 1 颗二重石(仅区域 tier≥5) */
const GEM_BOSS_LVL2_CHANCE = 0.15
/** 二重石起掉的区域阶 */
const GEM_LVL2_MIN_TIER = 5
/** 首领:20% 给 1 颗洗髓丹(走 materials 通道) */
const XISUI_BOSS_CHANCE = 0.2

// ---------- 人物卡掉率(道侣激活材料,战斗只是「顺手拾得」) ----------
/** 普通怪:1.5% 掉 1 张 —— 挂机攒的是细水,主来路在客栈与坊市 */
const CARD_MOB_CHANCE = 0.015
/** 首领:12% 掉 1~2 张 */
const CARD_BOSS_CHANCE = 0.12

/** 首领:6% 掉一门「法宝主技能」(§6.1 核心法宝) —— 越级组合那几件法宝的非氪金来路 */
const ARTIFACT_SKILL_BOSS_CHANCE = 0.06

/** 首领:35% 掉一部「典籍」(藏书阁)— 与法宝同为独立一层,只从首领身上得 */
const SCRIPTURE_BOSS_CHANCE = 0.35

/** 首领:22% 掉一件「古宝」(上古遗物)— 稀有收藏层,只从首领身上得 */
const GUBAO_BOSS_CHANCE = 0.22

/** 首领:15% 掉一门「神通」(神台)— 术法层,只从首领身上得 */
const SHENTONG_BOSS_CHANCE = 0.15

// ---------- 地图掉落池(§19.1:本图特产) ----------
//
// 48 张地图各自声明了 dropPool(装备/药草/门派触发物),但此前全仓库无人消费 ——
// 「本图特产」一件都掉不出来。这里给它唯一出口,概率与宝石/材料同一档口:
// 它是「本图有它的东西」,不是主收益。门派触发物是地图元数据(见 core/dropPool),
// 不占这里的随机掉落 —— 免得掷到它等于空掷。
/** 普通怪:8% 掷一注本图特产(刻意低于宝石的 12% —— 特产含装备,出太密会淹了行囊) */
const DROP_POOL_MOB_CHANCE = 0.08
/** 首领:50% 掷一注本图特产 */
const DROP_POOL_BOSS_CHANCE = 0.5

export interface BattleLoot {
  stone: GNum
  exp: GNum
  equipment?: EquipmentInstance
  pill?: string
  herb: number
  ore: number
  /** 法宝:只从首领身上夺得 */
  artifact?: string
  /** 灵材:materialId -> 数量 */
  materials?: Record<string, number>
  /** 宝石:gemId -> 数量(六种等概率,只掉原石,高等级靠三合一) */
  gems?: Record<string, number>
  /** 功法:从对手身上或废墟里捡回的残卷 id(来路见 data/gongfaSource) */
  gongfa?: string
  /** 人物卡:道侣激活材料,战斗顺手拾得(主来路在客栈与坊市);档位随大境界 */
  cards?: CardDrop
  /** 法宝主技能:§6.1 核心法宝的主技能(寻获后可上技能位/戴道侣),只从首领身上得 */
  artifactSkill?: string
  /** 典籍:藏书阁的读物,只从首领身上夺得(或于阁中以灵石誊抄;见 data/scriptures) */
  scripture?: string
  /** 古宝:上古遗物,只从首领身上夺得(收藏 + 养炼;见 data/gubao) */
  gubao?: string
  /** 神通:神台术法,只从首领身上夺得(安台 + 升级 + 组合;见 data/shentai) */
  shentong?: string
}

/** 一次顺手拾得的人物卡:哪一档、几张 */
export interface CardDrop {
  quality: DaoistQuality
  n: number
}

function addLootEntry(bag: Record<string, number>, id: string, n: number) {
  bag[id] = (bag[id] ?? 0) + n
}

/**
 * 按区域阶挑一件灵材:阶越低越可能出低品材。
 *
 * 材料的产出原先完全不存在 —— 30 件材料只写在表里,没有任何地方会给。
 * 这里把「区域阶 → 材料 rank」映射起来,让每个区域都有对应物产。
 * 保留 ±2 的浮动,低阶区偶尔也能拾到好料。
 */
export function rollMaterial(regionTier: number, rng: RandomService): string | undefined {
  // want 基本跟着区域阶走:起点 rank 1,每两阶抬一品;浮动只给 +1。
  // 不给 ±2 —— 实测过那样起始区域会掉出 4 品材料,太慷慨。
  const want = Math.max(1, Math.min(5, 1 + Math.floor((regionTier - 1) / 2) + rng.int(0, 1)))
  const pool = MATERIALS.filter((m) => m.rank === want)
  if (!pool.length) return undefined
  return rng.pick(pool).id
}

export function afterWin(region: RegionDef, rng: RandomService, opts: {
  petId?: string
  isBoss?: boolean
  rewardMult?: number
  dropRatePct?: number
  /** 福源值(§5.6):只加成「装备掉落」这条闸,不动基础率 */
  fortunePct?: number
  /** §17 节日档期的灵石产出加成(非档期恒 1;只加石,不加经验/掉落率) */
  festivalStoneMult?: number
  /** 掉落器物的时间戳(注入后掉落可复现;缺省由 equipGen 兼容包装取当前时钟) */
  now?: number
  /**
   * 玩家大境界:功法残卷按它的门槛放行。
   * 缺省则不掷功法 —— 旧调用点与既有测试因此零影响。
   */
  major?: number
  /** 已学功法 id:掉落去重,免得掉出一部已经会了的 */
  gongfaOwned?: readonly string[]
  cultPerSec: number
  expReq: GNum
}): BattleLoot {
  const pet = personalityEffects(opts.petId)
  const mult = (opts.rewardMult ?? 1) * (opts.isBoss ? 3 : 1) * (1 + pet.dropLuck)
  // 福源值:加成乘区(0~0.8 与掉落闸同帽),不改基础率 —— 只抬普通装备与个人 BOSS 红装掉率
  const fortune = Math.max(0, Math.min(0.8, opts.fortunePct ?? 0))
  // 节日档期:只抬灵石(限时、有界),不动修为与掉落概率 —— 活动不许变成常驻通胀源
  const festival = Math.max(1, opts.festivalStoneMult ?? 1)
  const loot: BattleLoot = {
    // 档期加成作用在**最终石量**上(不是取整前的点数),倍率因此精确等于 stoneMult,
    // 不会因 n 取整被放大 —— 「活动期产出 ≤ 日常基准 × 档期倍率」这条断言才立得稳。
    stone: gnMulN(stoneByTier(region.tier, Math.max(1, Math.round(3 * mult * (1 + (opts.dropRatePct ?? 0))))), festival),
    exp: expFromSecs(opts.expReq, BATTLE_EXP_SECS * mult, opts.cultPerSec, INSTANT_EXP_LAYER_CAP * (opts.isBoss ? 2 : 1)),
    herb: rng.chance(0.35) ? rng.int(1, 3) * (opts.isBoss ? 3 : 1) : 0,
    ore: rng.chance(0.25) ? rng.int(1, 2) * (opts.isBoss ? 3 : 1) : 0
  }
  // 掉落闸:普通怪按 dropRate 抬概率;首领必掉一件,品质随区阶走。
  // 福源值并入同一乘区(只加概率,不改 0.3/1 的基础率)。
  // 后台可调数值 `dropRate` 的**唯一接入点**:只压普通怪那一档 —— 首领「必掉一件」
  // 是设计承诺,不该被运营旋钮抹掉,故首领一支原样保留(与改动前逐位一致)。
  const chance = opts.isBoss
    ? 1 + (opts.dropRatePct ?? 0) + fortune
    : (0.3 + (opts.dropRatePct ?? 0) + fortune) * cfg('dropRate')
  if (rng.chance(Math.min(0.8, chance))) {
    let rank: number | undefined
    if (opts.isBoss) {
      rank = qualityForTier(rng, region.tier + 1).rank
      // 个人 BOSS 红装掉率:福源值给了「再抬一品」的概率乘区(独立于基础品质掷点)
      if (fortune > 0 && rng.chance(fortune)) rank = Math.min(9, rank + 1)
    }
    loot.equipment = generateEquipment(region.tier, rng, rank, opts.now)
  }
  if (!opts.isBoss && rng.chance(0.08)) {
    const pool = PILLS.filter((p) => p.quality <= Math.min(3, Math.ceil(region.tier / 3)))
    loot.pill = pool.length ? rng.pick(pool).id : undefined
  }
  // 法宝:只有首领身上才可能有,且不是必掉。
  //
  // 为什么挂在首领而不是普通怪:法宝是独立于装备的一层(可炼制、可寻获),
  // 若普通怪也掉,它就和装备没区别了 —— 满地图刷怪就能凑齐,「法宝」就不值钱。
  // 40% 的概率配「首领必掉装备」,让刷首领这件事有第二次期待。
  // 灵材:普通怪也有机会留些材料下来(原先 30 件材料一件都拿不到)。
  // 概率与数量都压得低,做成「顺手拾得」而不是主要收益。
  if (rng.chance(opts.isBoss ? 0.75 : 0.18)) {
    const id = rollMaterial(region.tier, rng)
    if (id) loot.materials = { [id]: opts.isBoss ? rng.int(2, 4) : rng.int(1, 2) }
  }
  // 洗髓丹:只从首领身上得(rank3 道体耗材,不进普通怪表与 PILLS)。
  // 走 materials 通道并入同一袋,可能与普通灵材同时掉。
  if (opts.isBoss && rng.chance(XISUI_BOSS_CHANCE)) {
    if (!loot.materials) loot.materials = {}
    addLootEntry(loot.materials, XISUI_DAN_ID, 1)
  }
  // 宝石:普通怪偶得一颗原石;首领稳六成有 1~2 颗,区域 tier≥5 再小概率给二重石。
  // 两档 roll 独立 —— 首领可能同时带走一重与二重,但概率都压得低,撑不起刷石农场。
  const gemBag: Record<string, number> = {}
  if (opts.isBoss) {
    if (rng.chance(GEM_BOSS_CHANCE)) addLootEntry(gemBag, randomGemId(rng, 1), rng.int(1, 2))
    if (region.tier >= GEM_LVL2_MIN_TIER && rng.chance(GEM_BOSS_LVL2_CHANCE)) {
      addLootEntry(gemBag, randomGemId(rng, 2), 1)
    }
  } else if (rng.chance(GEM_MOB_CHANCE)) {
    addLootEntry(gemBag, randomGemId(rng, 1), 1)
  }
  if (Object.keys(gemBag).length) loot.gems = gemBag
  if (opts.isBoss && rng.chance(0.4)) {
    const pool = artifactsAtTier(region.tier)
    if (pool.length) loot.artifact = rng.pick(pool).id
  }
  // 功法残卷:放在最后一掷 —— 前面几条掉落的随机序列因此不被扰动(旧测试逐位可复现)。
  // 只有调用方递了 major 才掷(见 opts 注释)。
  if (opts.major !== undefined) {
    const id = rollLootGongfa(opts.major, rng, opts.gongfaOwned ?? [], opts.isBoss)
    if (id) loot.gongfa = id
  }
  // 人物卡:同样放在最后一掷 —— 前面几条掉落的随机序列因此不被扰动。
  // 概率压得低:挂机只是「顺手拾得」,攒道侣材料的主战场在客栈日限与坊市货架。
  if (rng.chance(opts.isBoss ? CARD_BOSS_CHANCE : CARD_MOB_CHANCE)) {
    loot.cards = { quality: cardQualityForMajor(opts.major ?? 0), n: opts.isBoss ? rng.int(1, 2) : 1 }
  }
  // 法宝主技能(§6.1):同样放在最后一掷 —— 前面几条掉落的随机序列因此不被扰动。
  // 只有首领、且区域阶够得到那件法宝时才可能出。去重交给 grantArtifactSkill(exploration)。
  if (opts.isBoss && rng.chance(ARTIFACT_SKILL_BOSS_CHANCE)) {
    const pool = artifactSkillPool(region.tier)
    if (pool.length) loot.artifactSkill = rng.pick(pool).skillId
  }
  // 兽卵(§2.3 蛋中孵化):高阶首领才带得回。同样放在最后一掷 ——
  // 前面几条掉落的随机序列因此不被扰动。攒够枚数可孵出蛋生灵兽(见 stores/player.startEggHatch)。
  if (opts.isBoss && region.tier >= PET_EGG_MIN_TIER && rng.chance(PET_EGG_BOSS_CHANCE)) {
    if (!loot.materials) loot.materials = {}
    addLootEntry(loot.materials, PET_EGG_MATERIAL_ID, 1)
  }
  // 地图掉落池(§19.1):本图特产(装备/药草/灵材/种子)的**唯一出口**。
  //
  // 放在最后一掷 —— 前面所有掉落(含功法残卷/人物卡/法宝技能/兽卵)的随机序列因此
  // **逐位不变**,旧测试逐位可复现;region 无 dropPool(区域历练)时连一注都不掷。
  const poolItems = region.dropPool?.length ? resolveDropPoolItems(region.dropPool) : []
  if (poolItems.length && rng.chance(opts.isBoss ? DROP_POOL_BOSS_CHANCE : DROP_POOL_MOB_CHANCE)) {
    const entry = poolItems[rng.int(0, poolItems.length - 1)]
    if (entry.kind === 'equipment') {
      // 出本图色阶的器物:与既有装备闸同走 generateEquipment(forceRank 精确出档)。
      // 已有装备时只保留品质更高者 —— 不让地图特产把首领刚掉的高品器物盖低。
      const eq = generateEquipment(region.tier, rng, entry.rank, opts.now)
      if (!loot.equipment || eq.qualityRank > loot.equipment.qualityRank) loot.equipment = eq
    } else {
      // 药草/灵材/种子:并入 materials 袋(解析器保证都是真实的材料/药草 id)
      if (!loot.materials) loot.materials = {}
      addLootEntry(loot.materials, entry.id, opts.isBoss ? rng.int(1, 2) : 1)
    }
  }
  // 典籍(藏书阁):放在最后一掷 —— 前面所有掉落的随机序列因此逐位不变。
  // 只从首领身上得,出处按区域阶放行(越低阶越只能得前卷);已在阁中仍可掷出,由
  // collectScripture 去重(与法宝/功法「已拥有不重复记账」同一口径)。
  if (opts.isBoss && rng.chance(SCRIPTURE_BOSS_CHANCE)) {
    const pool = scripturesAtTier(region.tier)
    if (pool.length) loot.scripture = rng.pick(pool).id
  }
  // 古宝(上古遗物):放在最后一掷 —— 前面所有掉落的随机序列因此逐位不变。
  // 只从首领身上得,出处按区域阶放行(越低阶越只能得早期件);已在库中仍可掷出,
  // 由 stores/gubao 的 obtain 去重(与法宝/典籍「已拥有不重复记账」同一口径)。
  if (opts.isBoss && rng.chance(GUBAO_BOSS_CHANCE)) {
    const pool = gubaoAtTier(region.tier)
    if (pool.length) loot.gubao = rng.pick(pool).id
  }
  // 神通(神台):放在最后一掷 —— 前面所有掉落的随机序列因此逐位不变。
  // 只从首领身上得,出处按区域阶放行;已在库中仍可掷出,由 stores/shentai 的 obtain 去重。
  if (opts.isBoss && rng.chance(SHENTONG_BOSS_CHANCE)) {
    const pool = shentongAtTier(region.tier)
    if (pool.length) loot.shentong = rng.pick(pool).id
  }
  return loot
}
