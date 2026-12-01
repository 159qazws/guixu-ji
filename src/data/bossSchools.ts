import type { CombatRules } from '@/types'
import { ENEMIES } from './enemies'
import type { SectId } from './sects'

// 门派克制(ROADMAP §4.1 战术行欠账「门派克制维度」):
// 首领有了「渊源」(school),四门各克一路 —— 宗门归属从此多一个战斗面向,
// 「入哪一门」不只决定词条与兑换表,还决定你在哪类首领面前腰杆更硬。
//
// 纪律:
//   · 渊源只落在**历练首领**(enemies.ts isBoss)—— 巅峰妖兽走战力考较(peakBeastBattle
//     不消费 CombatRules),登记了也没有兑现点,那就是死数据,不登。
//   · 界外之物(yi)**无门可克** —— 克制是身份红利,不是全图通用 buff;
//     有些敌人谁都不克制,门派选择才保得住取舍。
//   · 克制加成幅度克制:敌锋 −8%、我刃 +6% —— 是「腰杆更硬」,不是「白拿一档」。

/** 渊源五脉:凶兽 / 鬼物 / 幻识 / 禁造 / 界外 */
export type SchoolId = 'xiong' | 'gui' | 'huan' | 'zao' | 'yi'

export interface SchoolDef {
  id: SchoolId
  name: string
  /** 一句话:这一脉的敌人是什么路数 */
  desc: string
}

export const SCHOOLS: SchoolDef[] = [
  { id: 'xiong', name: '凶兽', desc: '血肉凶顽,只认爪牙。' },
  { id: 'gui', name: '鬼物', desc: '尸骸阴魂,畏药石安魂。' },
  { id: 'huan', name: '幻识', desc: '摄心惑识,攻的是神智。' },
  { id: 'zao', name: '禁造', desc: '傀儡阵禁,人造的死物。' },
  { id: 'yi', name: '界外', desc: '来历不明,无门可克。' }
]

const SCHOOL_BY_ID = new Map(SCHOOLS.map((s) => [s.id, s]))

export function schoolDef(id: string): SchoolDef | undefined {
  return SCHOOL_BY_ID.get(id as SchoolId)
}

/**
 * 首领渊源表:key = enemies.ts 里的首领 id。
 * 分派只按叙事逻辑走(媚惑归幻识、明王法相归禁造、虚空诸物归界外),
 * 不看数值 —— 克制加成幅度小,分派错位也不会破坏平衡,但叙事错了玩家会出戏。
 */
export const BOSS_SCHOOL: Record<string, SchoolId> = {
  e_wolfking: 'xiong',     // 断角荒狼
  e_snakelord: 'xiong',    // 蟒山君
  e_ghoulking: 'gui',      // 万骸之主
  e_foxmother: 'huan',     // 九尾天狐(媚惑术)
  e_wraithlord: 'huan',    // 心魔之主
  e_rakshak: 'gui',        // 罗刹鬼王(食魂)
  e_voiddevour: 'yi',      // 噬界巨口
  e_dharmaK: 'zao',        // 劫火明王(法相造像)
  e_gatekeeper: 'zao',     // 仙门守将(门镇阵禁)
  e_riverlord: 'zao',      // 河汉将军(决水布阵)
  e_luolord: 'yi',         // 大罗之影(投影)
  e_echo: 'yi',            // 道之回声(大道余响)
  e_jieboduzhu: 'yi',      // 劫波渡主
  e_chaoshenghou: 'yi',    // 潮生侯
  e_weimingzhe: 'huan',    // 未名者(它叫出了你的名字)
  e_shouxinzhe: 'gui',     // 守姓者(收了姓的旧吏)
  e_lampbearer: 'huan',    // 提灯人(灯照的是影子)
  e_blankwall: 'zao',      // 空白之墙(纸与墙都是造出来的死物)
  e_boatkeeper: 'gui',     // 守船人(抱着断桅不肯走的旧鬼)
  e_tidelord: 'gui',       // 引潮人(数灯的水鬼)
  e_nameborrower: 'huan',  // 借名人(顶着你的脸来讨名字)
  // ── 支线关首领(P1-5):同样只按叙事分派 ──
  e_side_frostboar: 'xiong',    // 霜背野彘(纯是血肉)
  e_side_bellwidow: 'gui',      // 悬铃寡婆(守着死人的铃)
  e_side_ashmoth: 'huan',       // 焚灰之蛾(灰迷眼,真假不分)
  e_side_lakemirror: 'huan',    // 潭心镜影(照见的是它想让你看见的)
  e_side_hollowmonk: 'zao',     // 空口僧(泥胎塑的,里头没人)
  e_side_bloodledger: 'zao',    // 血账先生(账簿成禁,数目定生死)
  e_side_starbeast: 'yi',       // 星隙兽(从裂隙里探出来的)
  e_side_dharmabell: 'zao',     // 法场撞钟人(撞的是法器,不是自己)
  e_side_gateghost: 'gui',      // 关前旧将(身死令未收)
  e_side_riverbone: 'gui',      // 河骨娘子(一具不肯沉的白骨)
  e_side_echotwin: 'zao',       // 答声之偶(学舌的偶,不是活物)
  e_side_namelessking: 'yi'     // 无名之王(名已不在,无门可克)
}

/** 四门各克一路、互不重复 —— 与师承「期待项不许相同」同一纪律 */
export const SECT_COUNTER: Record<SectId, SchoolId> = {
  jianzhong: 'xiong',      // 剑冢:以杀证道,专斩凶顽
  danding: 'gui',          // 丹鼎:药石安魂,乱葬之地见惯阴物
  qingxu: 'huan',          // 清虚:心如止水,幻不侵
  wuyou: 'zao'             // 无忧:凡见必记,机关禁造识得破
}

/** 克制的兑现规则:只并入首领战 CombatRules,不碰普通遭遇 */
export const COUNTER_RULES: CombatRules = { enemyAtkMult: 0.92, playerAtkMult: 1.06 }

/** 本门克制的渊源(未入门 / 未知门派 → undefined) */
export function sectCounters(sectId: string): SchoolId | undefined {
  return (SECT_COUNTER as Record<string, SchoolId>)[sectId]
}

/**
 * 首领战克制读数:本门渊源恰好克这只首领 → 给规则;其余一律 undefined
 * (调用方走 mergeRules 透传,undefined 即「无此加成」)。
 */
export function sectCounterRules(sectId: string, enemyId: string): CombatRules | undefined {
  const school = BOSS_SCHOOL[enemyId]
  if (!school || sectCounters(sectId) !== school) return undefined
  return COUNTER_RULES
}

/**
 * 审计:渊源表必须「全覆盖、无悬空」——
 * 漏登一个首领,那张卡在战斗页就不显示渊源;登了不存在的 id,更是悬空引用。
 * 由 spec 调用,红灯即修数据。
 */
export function auditBossSchools(): string[] {
  const errs: string[] = []
  const bosses = ENEMIES.filter((e) => e.isBoss)
  for (const b of bosses) {
    const s = BOSS_SCHOOL[b.id]
    if (!s) errs.push(`首领 ${b.id}(${b.name})未登记渊源`)
    else if (!schoolDef(s)) errs.push(`首领 ${b.id} 的渊源 ${s} 未注册`)
  }
  for (const [id, s] of Object.entries(BOSS_SCHOOL)) {
    const def = ENEMIES.find((e) => e.id === id)
    if (!def) errs.push(`渊源表引用了不存在的敌人 ${id}`)
    else if (!def.isBoss) errs.push(`${id} 不是首领,不配渊源(普通遭遇不接克制)`)
    if (!schoolDef(s)) errs.push(`渊源表登记了未注册的流派 ${s}`)
  }
  // 四门克制互不重复
  const countered = Object.values(SECT_COUNTER)
  if (new Set(countered).size !== countered.length) errs.push('两门克制同一流派 —— 「入哪门」失去了区分度')
  // 克制的流派必须是注册过的(yi 无人克,是刻意的)
  for (const s of countered) if (!schoolDef(s)) errs.push(`宗门克制指向未注册流派 ${s}`)
  return errs
}
