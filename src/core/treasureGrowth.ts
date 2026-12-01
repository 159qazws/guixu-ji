import type { CombatSkill, StatMods } from '@/types'
import { affixDef } from '@/data/affixes'
import { SKILLS, skillById, skillToCombat } from '@/data/tables/skills'
import { isArtifactSkill } from '@/data/artifactSkills'
import {
  BLOOD_DIRS, TREASURE_BLOOD_CAP, TREASURE_MAIN_LV_CAP, TREASURE_MAIN_LV_DMG_PER_LV,
  TREASURE_MAIN_LV_CONTROL_PER_LV, TREASURE_MAIN_LV_MAX, TREASURE_LV_DMG_PER_LV, TREASURE_LV_MAX,
  TREASURE_MANUAL_MAIN_BONUS, TREASURE_MANUAL_YUAN_PER_LV, TREASURE_PART_HP_PCT_PER_LV,
  TREASURE_PART_MAIN_BONUS, TREASURE_SUB_MAX, TREASURE_TEMPER_CAP_BASE, TREASURE_TEMPER_CAP_MAX,
  TREASURE_TEMPER_HIDDEN_STEPS, bloodDirDef, freshAttachment, freshTreasureGrowth,
  type BloodDir, type TreasureAttachment, type TreasureGrowth
} from '@/data/treasureGrowth'

// ============================================================
// 法宝成长链纯函数层(§6.2–6.5)。
//
// 只算不扣 —— 材料扣减在 stores/cultivation(先问后扣)。本层负责三件事:
//   ① 把成长账折算成战斗/面板能读的东西(主技能等级、mods、真元);
//   ② 把成长账折算进法宝技能的换算出口(主技能等级抬高控制/伤害);
//   ③ 坏档自愈(未知子技能 / 越界等级 / 坏附件一律洗掉,不连累整件)。
// ============================================================

/** 主技能实际等级 = 灌魔主技能等级 + 配件 + 秘籍,封顶 5(§6.3 理论上限) */
export function mainSkillLevelOf(g: TreasureGrowth): number {
  const bonus = (g.part.on ? TREASURE_PART_MAIN_BONUS : 0) + (g.manual.on ? TREASURE_MANUAL_MAIN_BONUS : 0)
  return Math.min(TREASURE_MAIN_LV_CAP, Math.max(1, g.mainLv) + bonus)
}

/** 附件已激活的隐藏属性 affix(淬炼 10 / 20 / 40 各一条) */
export function attachmentHiddenAffixes(temper: number): string[] {
  return TREASURE_TEMPER_HIDDEN_STEPS.filter((s) => temper >= s.level).map((s) => s.affixId)
}

/** 配件淬炼给主角气血(装备后才生效) */
export function partMods(att: TreasureAttachment): StatMods {
  if (!att.on) return {}
  return { hpPct: att.temper * TREASURE_PART_HP_PCT_PER_LV }
}

/** 配件/秘籍 隐藏属性折算的 mods(装备后才生效) */
export function attachmentHiddenMods(att: TreasureAttachment): StatMods {
  if (!att.on) return {}
  const out: StatMods = {}
  for (const id of attachmentHiddenAffixes(att.temper)) {
    const d = affixDef(id)
    out[d.key] = (out[d.key] ?? 0) + d.max
  }
  return out
}

/** 血练折算:面板 mods + 真元点数(真元不是 StatKey,单列) */
export function bloodModsOf(g: TreasureGrowth): { mods: StatMods; yuan: number } {
  const mods: StatMods = {}
  let yuan = 0
  for (const d of BLOOD_DIRS) {
    const prog = Math.max(0, Math.min(TREASURE_BLOOD_CAP, g.blood[d.id] ?? 0))
    if (prog <= 0) continue
    if (d.key) mods[d.key] = (mods[d.key] ?? 0) + d.per * prog
    else yuan += d.per * prog
  }
  return { mods, yuan }
}

/** 单件法宝成长给面板的全部 mods(配件气血 + 配件/秘籍隐藏 + 血练;不含真元) */
export function treasureModsOf(g: TreasureGrowth): StatMods {
  const out: StatMods = {}
  const merge = (m: StatMods) => {
    for (const [k, v] of Object.entries(m)) out[k as keyof StatMods] = (out[k as keyof StatMods] ?? 0) + (v ?? 0)
  }
  merge(partMods(g.part))
  merge(attachmentHiddenMods(g.part))
  merge(attachmentHiddenMods(g.manual))
  merge(bloodModsOf(g).mods)
  return out
}

/** 单件法宝成长给主角真元的点数(秘籍淬炼 + 血练真元方向) */
export function treasureYuanOf(g: TreasureGrowth): number {
  const manual = g.manual.on ? g.manual.temper * TREASURE_MANUAL_YUAN_PER_LV : 0
  return manual + bloodModsOf(g).yuan
}

/** 把法宝技能的基准换算按主技能等级与法宝等级放大(§6.3 主技能等级 / §6.2 法宝等级) */
export function scaleArtifactCombat(base: CombatSkill, mainLv: number, lv: number): CombatSkill {
  const main = Math.max(1, Math.min(TREASURE_MAIN_LV_CAP, mainLv))
  const treasure = Math.max(1, Math.min(TREASURE_LV_MAX, lv))
  const controlFactor = 1 + TREASURE_MAIN_LV_CONTROL_PER_LV * (main - 1)
  const dmgFactor = 1 + TREASURE_MAIN_LV_DMG_PER_LV * (main - 1) + TREASURE_LV_DMG_PER_LV * (treasure - 1)
  const round3 = (n: number) => Number(n.toFixed(3))
  return {
    ...base,
    mult: round3(base.mult * dmgFactor),
    controlValue: base.controlValue !== undefined && base.controlValue > 0
      ? round3(base.controlValue * controlFactor)
      : base.controlValue
  }
}

/**
 * 一件法宝的成长账 → 战斗技能(数值唯一出口)。
 * 无成长账(老档/未初始化)时回退为基准换算,逐字等价旧行为。
 */
export function artifactCombatOf(skillId: string, g?: TreasureGrowth): CombatSkill | undefined {
  const base = skillToCombat(skillId)
  if (!base) return undefined
  if (!g) return base
  return scaleArtifactCombat(base, mainSkillLevelOf(g), g.lv)
}

// ---------- 坏档自愈 ----------

function sanitizeAttachment(x: unknown): TreasureAttachment {
  const d = freshAttachment()
  if (typeof x !== 'object' || x === null) return d
  const s = x as Partial<TreasureAttachment>
  const temper = Number.isFinite(s.temper) ? Math.floor(Number(s.temper)) : 0
  const cap = Number.isFinite(s.cap) ? Math.floor(Number(s.cap)) : TREASURE_TEMPER_CAP_BASE
  d.cap = Math.min(TREASURE_TEMPER_CAP_MAX, Math.max(1, cap))
  d.temper = Math.min(d.cap, Math.max(0, temper))
  d.on = !!s.on
  return d
}

/** 合法的子技能 id:skills 表里存在、且**不是**法宝主技能(子技能池是另一批) */
function isSubSkill(id: string): boolean {
  return !!skillById(id) && !isArtifactSkill(id)
}

/** 可灌入的子技能池(§3.5):skills 表里非法宝的招式 —— 灌魔的目标集合 */
export function subSkillPool(): string[] {
  return SKILLS.filter((s) => !isArtifactSkill(s.id)).map((s) => s.id)
}

/** 洗一份成长账:洗不动就返回 undefined(抹掉,不连累法宝本身) */
export function sanitizeTreasureGrowth(x: unknown): TreasureGrowth | undefined {
  if (typeof x !== 'object' || x === null) return undefined
  const s = x as Partial<TreasureGrowth>
  const out = freshTreasureGrowth()
  out.lv = Math.min(TREASURE_LV_MAX, Math.max(1, Number.isFinite(s.lv) ? Math.floor(Number(s.lv)) : 1))
  out.mainLv = Math.min(TREASURE_MAIN_LV_MAX, Math.max(1, Number.isFinite(s.mainLv) ? Math.floor(Number(s.mainLv)) : 1))
  out.miwenCount = Math.max(0, Number.isFinite(s.miwenCount) ? Math.floor(Number(s.miwenCount)) : 0)
  out.subs = Array.isArray(s.subs)
    ? [...new Set(s.subs.filter((id): id is string => typeof id === 'string' && isSubSkill(id)))].slice(0, TREASURE_SUB_MAX)
    : []
  out.part = sanitizeAttachment(s.part)
  out.manual = sanitizeAttachment(s.manual)
  out.bloodDir = (BLOOD_DIRS.some((d) => d.id === s.bloodDir) ? s.bloodDir : 'attack') as BloodDir
  for (const d of BLOOD_DIRS) {
    const raw = s.blood && typeof s.blood === 'object' ? (s.blood as Record<string, unknown>)[d.id] : 0
    const v = Number.isFinite(raw) ? Math.floor(Number(raw)) : 0
    out.blood[d.id] = Math.min(TREASURE_BLOOD_CAP, Math.max(0, v))
  }
  return out
}

/** 血练方向文案(UI 直读) */
export function bloodDirName(id: BloodDir): string {
  return bloodDirDef(id).name
}
