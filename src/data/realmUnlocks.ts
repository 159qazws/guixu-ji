// 境界解锁·文案表 —— REALMS_SPEC.unlocks 的中文名与去处。
//
// 为什么要这张表:
//   REALMS_SPEC 里每境都写了 unlocks(§21.2「02_realm.json」),12 个 id 一个不少;
//   但除了声明那一行,全项目无人读取 —— 玩家破了一境,界面说不出「这一境开了什么」,
//   那张表就成了一句空头承诺。这一层补的正是这一句:让破境那一刻能报出本境的解锁。
//
// 定位:
//   · 只是**文案**,不含任何数值、不接任何闸门 —— 不改战斗、不改结算、不新增持久化字段;
//   · 解锁的判定归 core/realmUnlocks(唯一出口),这里只存「叫什么、在哪、一句说明」;
//   · 表按 id 覆盖,缺一即 spec 红(realmUnlocks.spec 逐条比对 REALMS_SPEC.unlocks)。
//
// 写文案的规矩(与 data/realmPhenomena、data/realmChapters 同一路数):
//   名用两到四字,能对上游戏里那一处;where 写「在哪/怎么到」,desc 写「开了什么」。
//   不写属性,不写倍率,像前辈提一句,不像说明书。

export interface RealmUnlockDef {
  /** 名(短,作抬头;破境报喜时用它) */
  name: string
  /** 去处:开了之后在界面的哪一处(说得出地方,才叫真的开了) */
  where: string
  /** 一句说明:这套东西是干什么的 */
  desc: string
}

const U: Record<string, RealmUnlockDef> = {
  // ---- 炼气:一切的起点 ----
  cave_meditate: {
    name: '静坐',
    where: '修行',
    desc: '盘膝一坐,灵气自来。此后每一息都算数。'
  },
  cave_field: {
    name: '灵田',
    where: '洞府',
    desc: '种草植药,细水长流。丹药与器料的头一茬从这里出。'
  },
  // ---- 筑基:从活下来,到能承重 ----
  cave_array: {
    name: '聚灵阵',
    where: '洞府',
    desc: '阵成则聚气,静坐一夜抵得过往常数日。'
  },
  // ---- 金丹:一身修为收成一粒 ----
  cave_furnace: {
    name: '炼丹炉',
    where: '洞府',
    desc: '炉火不熄,丹药自成。丹炉几转,便炼得几品。'
  },
  tianji: {
    name: '天机阁',
    where: '坊市 · 天机阁',
    desc: '金丹在手,方可问天机:与人换物,也与人争一只书匣。'
  },
  // ---- 元婴:丹田里多了一个「你」 ----
  sect_mechanism: {
    name: '宗门',
    where: '宗门',
    desc: '元婴既出,才入得了宗门执事之眼:贡献换资粮,禁地见真章。'
  },
  // ---- 化神:山河皆归你管 ----
  cross_world: {
    name: '跨界之感',
    where: '历练 · 界域',
    desc: '神识铺得够远,才看得见别的天地;越阶而行,自此有了路数。'
  },
  // ---- 炼虚:摸到世界没砌完的那道缝 ----
  touch_law: {
    name: '触法',
    where: '修行 · 功法',
    desc: '看得见法则的轮廓,才参得动那些字句沉重的功法。'
  },
  // ---- 合体:人就是法 ----
  body_spirit_unity: {
    name: '体魂相合',
    where: '角色 · 道基',
    desc: '法与体不再分家,抬手即是;所修所成,都长回自己身上。'
  },
  // ---- 渡劫:九重雷下,一步一生死 ----
  treasure_xuelian: {
    name: '雪莲',
    where: '行囊 · 灵材',
    desc: '雷池边上生的那一味,凡世再无二处;往后劫前备劫,多一件压手的东西。'
  },
  ascend: {
    name: '飞升',
    where: '修行 · 破境',
    desc: '渡劫圆满,天门自开。凡尘从此在脚下,仙界三境等着。'
  },
  // ---- 仙人:仙骨初成 ----
  cave_lingquantai: {
    name: '灵泉台',
    where: '洞府',
    desc: '灵泉日夜凝气化元;仙元力从此自己长,不必再等天给。'
  }
}

/** 全表(id → 中文名与去处)。spec 会对账 REALMS_SPEC.unlocks 的每一个 id */
export const REALM_UNLOCKS: Record<string, RealmUnlockDef> = U

/** 取一条解锁文案;未登记返回 null —— 不给静默默认值,缺了就该在 spec 里红 */
export function realmUnlockDef(id: string): RealmUnlockDef | null {
  return U[id] ?? null
}

/** 一条解锁文案是否已登记(spec 与审计共用同一判定) */
export function hasRealmUnlockDef(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(U, id)
}
