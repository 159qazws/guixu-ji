// 怪物属性模板表 —— 规格书 §19「05_monster.json」结构,按等级区间给出 atk/def/hp/yuan/speed/crit/hit 模板,
// 供后续地图与离线结算复用。数值口径:「主角 25 回合内未击杀即需调整」反推(§22)。

export interface MonsterTemplate {
  /** 等级区间 [lo, hi] 闭区间 */
  levelRange: [number, number]
  /** 攻击 */
  atk: number
  /** 防御 */
  def: number
  /** 气血上限 */
  hp: number
  /** 真元上限 */
  yuan: number
  /** 速度 */
  speed: number
  /** 暴击率 0~1 */
  crit: number
  /** 命中率 0~1 */
  hit: number
}

/** 由低到高排布的模板带;每带指数递增,保证「高区小怪永远强一截」 */
export const MONSTERS: MonsterTemplate[] = [
  { levelRange: [1, 15], atk: 30, def: 12, hp: 260, yuan: 6000, speed: 4, crit: 0.05, hit: 0.9 },
  { levelRange: [16, 35], atk: 90, def: 40, hp: 900, yuan: 8000, speed: 7, crit: 0.08, hit: 0.9 },
  { levelRange: [36, 60], atk: 260, def: 120, hp: 3200, yuan: 10000, speed: 11, crit: 0.1, hit: 0.92 },
  { levelRange: [61, 90], atk: 780, def: 360, hp: 11000, yuan: 12000, speed: 16, crit: 0.12, hit: 0.92 },
  { levelRange: [91, 120], atk: 2300, def: 1050, hp: 38000, yuan: 14000, speed: 22, crit: 0.15, hit: 0.93 },
  { levelRange: [121, 155], atk: 7000, def: 3200, hp: 130000, yuan: 16000, speed: 30, crit: 0.18, hit: 0.94 }
]

/** 按等级取怪物模板(越界取最近一档) */
export function monsterTemplateAt(level: number): MonsterTemplate {
  const hit = MONSTERS.find((m) => level >= m.levelRange[0] && level <= m.levelRange[1])
  if (hit) return hit
  return level < MONSTERS[0].levelRange[0] ? MONSTERS[0] : MONSTERS[MONSTERS.length - 1]
}

/**
 * 敌人阶(tier 1~12)→ 模板等级的映射。
 *
 * 为什么需要这张映射:模板带是按**等级区间**给的(1-15/16-35/…/121-155),
 * 而敌人表(data/enemies.ts)只有 **tier**,没有等级。两者不是一回事:
 * tier 是「阶」(玩家大境界的映射),level 是 155 级那套。
 * 不显式给映射就等于默认 tier==level,那是两个不同量纲被当成一个。
 *
 * 口径:12 阶**均分 6 条模板带**,每带 2 阶,6 带全部用满。
 * 取**带的中点**而非边界:边界值(如 15/16)会让同阶内前半用低一档、后半用高一档,
 * 同类怪的暴击/命中忽高忽低,抽到哪个全看运气。
 *
 * ⚠️ 实测踩过:第一版写成 1:8/ 2:25 / … / 6:138 / 7~12:138,
 * 结果 t6~t12 七阶全落进最后一条带(138),6 档模板只用到 3 档 ——
 * 「高阶敌人真元/暴击/命中都涨」的设计在 t6 之后就没了。
 * 守卫见 src/core/monsterTemplate.spec.ts 的「每条模板带都被用到」。
 */
export const TIER_TO_LEVEL: Record<number, number> = {
  1: 8,// 带1 [1,15]
  2: 8,
  3: 25,// 带2 [16,35]
  4: 25,
  5: 48,// 带3 [36,60]
  6: 48,
  7: 75,// 带4 [61,90]
  8: 75,
  9: 105, // 带5 [91,120]
  10: 105,
  11: 138, // 带6 [121,155]
  12: 138
}
