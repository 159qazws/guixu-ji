// 技能书(规格书 §3.4「主角技能来源 = 天机技能书兑换 + 洞府学习 + 等级解锁」、
// §12「天机榜掉落:天机值 → 技能书」、§12.2「天机值必须优先兑换技能书」)。
//
// 天机兑换原先只发一袋灵石(见 stores/bosses.exchangeTianji 旧注释),与规格不符:
// 天机值该换的是**技能书** —— 书悟了即入战斗技能池,这才是「提升打 BOSS 与爬塔效率」的正解。
//
// 本表把 §3.5 子技能池里标注「天机技能书」的那几门立成书:一本书对应
// data/tables/skills.ts 的一个技能 id,读完即领悟。数值**一律不在此重复登记** ——
// 书名与伤害/控制以 skills 表为唯一出处(名称由 skillBookName 现取)。
// 「阶段」一列照抄 §3.5 的前期/中期/后期,供界面排序与阅读节奏参考。

import { skillById } from '@/data/tables/skills'

export type SkillBookPhase = 'early' | 'mid' | 'late'

/** 阶段中文名(§3.5「时段」列的原文,界面直接展示) */
export const SKILL_BOOK_PHASES: Record<SkillBookPhase, string> = {
  early: '前期',
  mid: '中期',
  late: '后期'
}

export interface SkillBookDef {
  id: string
  /** 对应 data/tables/skills 的技能 id —— 读完即得该技能 */
  skillId: string
  /** §3.5 阶段(前期/中期/后期) */
  phase: SkillBookPhase
  /** 书页上的一句题解(界面展示;技能数值不在此重复登记) */
  desc: string
  /** 规格书出处 */
  spec: string
}

export const SKILL_BOOKS: SkillBookDef[] = [
  // ---- 前期(§3.5:御剑术、北冥剑气、寒冰诀、天外飞仙;寒冰诀出自洞府学习,不列于此) ----
  { id: 'book_yujianshu', skillId: 'yujianshu', phase: 'early', desc: '剑随心动,不必手执 —— 万法之始。', spec: '§3.5' },
  { id: 'book_beiming', skillId: 'beimingjianqi', phase: 'early', desc: '剑气如海,一浪叠一浪。练至十级可连斩四次。', spec: '§3.5' },
  { id: 'book_tianwai', skillId: 'tianwaifeixian', phase: 'early', desc: '自天外而来,不与人间论招式。', spec: '§3.5' },
  // ---- 中期(§3.5:天外飞仙、佛光普照、神剑、归元;天外飞仙已列前期) ----
  { id: 'book_foguang', skillId: 'foguangpuzhao', phase: 'mid', desc: '光落处,尘念自消。', spec: '§3.5' },
  { id: 'book_shenjian', skillId: 'shenjian', phase: 'mid', desc: '一剑既出,不看神魔。', spec: '§3.5' },
  { id: 'book_guiyuan', skillId: 'guiyuan', phase: 'mid', desc: '万法归一,归于不动。', spec: '§3.5' },
  // ---- 后期(§3.5:破魔、神剑、归元;神剑/归元已列中期) ----
  { id: 'book_pomo', skillId: 'pomo', phase: 'late', desc: '此式专为破劫而来。', spec: '§3.5' }
]

export function skillBookById(id: string): SkillBookDef | undefined {
  return SKILL_BOOKS.find((b) => b.id === id)
}

/** 书的书名 = 书里那门技能的名字(名称只此一处,取自 skills 表) */
export function skillBookName(book: SkillBookDef): string {
  return skillById(book.skillId)?.name ?? book.id
}

/** 某技能是否已有对应的天机技能书 */
export function bookOfSkill(skillId: string): SkillBookDef | undefined {
  return SKILL_BOOKS.find((b) => b.skillId === skillId)
}
