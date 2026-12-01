// 道号的纯逻辑:长度、清洗、校验、加成。
//
// 单独一层是为了断开循环依赖 —— player store 需要校验自己的存档分片,
// 而 daoName.ts(带 store 操作的包装层)又需要 usePlayer。
// 只把纯函数放这里,两边都能安全引用。

import type { DaoPathId, StatMods } from '@/types'
import { DAO_PATHS } from '@/data/endgame'

/** 飞升判据:踏入仙界(major ≥ 9)。人间界到仙界那一步就是飞升。 */
export function canSetDaoName(major: number): boolean {
  return major >= 9
}

/** 名号长度:太短没有气魄,太长在面板上会把一行撑开 */
export const DAO_NAME_MIN = 2
export const DAO_NAME_MAX = 8

export interface DaoNameCheck {
  ok: boolean
  reason: string
  /** 清洗后的结果(ok 为 true 时才是最终写入值) */
  value: string
}

/** 显示宽度:汉字/全角算 1,ASCII 算 0.5 */
export function displayWidth(s: string): number {
  let w = 0
  for (const ch of s) w += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.5
  return w
}

/**
 * 清洗 + 校验。
 * 长度按「显示宽度」算:一个汉字算 1,连续英数算半个 —— 免得「QWERTYUIOP」这种
 * 10 个字母看起来正常、实际比八个汉字还宽,把标题栏挤变形。
 */
export function checkDaoName(raw: unknown): DaoNameCheck {
  if (typeof raw !== 'string') return { ok: false, reason: '名号不可为空', value: '' }
  // 去掉首尾空白与所有换行;引号、尖括号一类会破坏渲染的字符直接剔除
  const value = raw
    .replace(/[\r\n\t]/g, '')
    .replace(/[<>"'`\\]/g, '')
    .trim()
  if (!value) return { ok: false, reason: '名号不可为空', value }
  if (/^\d+$/.test(value)) return { ok: false, reason: '名号不可全为数字', value }

  const width = displayWidth(value)
  if (width < DAO_NAME_MIN) return { ok: false, reason: `名号至少 ${DAO_NAME_MIN} 字`, value }
  if (width > DAO_NAME_MAX) return { ok: false, reason: `名号最多 ${DAO_NAME_MAX} 字`, value }
  return { ok: true, reason: '', value }
}

// ---------- 道号加成 ----------
//
// 为什么「自取」的名号给加成,却不再是我先前担心的「免费增益开关」:
//
// 先前不加成,是因为「想改就改 + 有加成」= 玩家可以随时切到当前最占便宜的那套。
// 但**题名一次、终身不改**之后,这个开关就不存在了 —— 你只能选一次,
// 代价是永远放弃其余选择。一次性的取舍就是构筑,而不是白送。
//
// 数值刻意压得小(与一档称号相当,低于高品称号):
// 它是「立誓」的那一份,不是战力主体。名号越长给得越多一点,
// 让「多想几个字」这件事有轻微回报 —— 上限 8 字,封顶在 +6%。

/** 每「显示宽度 1」给多少加成 */
const PER_WIDTH = 0.012

// ---------- 道号与道途呼应(ROADMAP §4.3 第二维度)----------
//
// 道号一次性、道途一生一诺 —— 两者叠加仍是取舍,所以「呼应」可以给加成:
// 道号里含所择道途的印记字(剑/寿/机/杀)时,额外给该道途主题的一维小利。
// 没择道途、或名号不含印记字,这一维就是 0 —— 不是人人都拿得到。
//
// 印记字取自 DAO_PATHS.endgame 的 seal(单一来源,不另抄一份);
// 各途给哪一维在这里定 —— 与途的主题对齐,且刻意避开基础三维(攻防运),
// 让呼应是「第四维」而不是「基础维再加一点」。
// 数值仍压得比基础维小:它是呼应,不是主体。

const ECHO_BY_PATH: Record<DaoPathId, { mods: StatMods; label: string }> = {
  sword: { mods: { critRate: 0.03 }, label: '会心 +3%' },
  longevity: { mods: { hpPct: 0.04 }, label: '气血 +4%' },
  fate: { mods: { dodgeRate: 0.025 }, label: '闪避 +2.5%' },
  slaughter: { mods: { damageBonus: 0.04 }, label: '伤害 +4%' }
}

/** 道号与该道途是否呼应:名号含印记字即算(呼应时返回该途的第四维 mods) */
export function daoNameEcho(name: string, pathId: DaoPathId | null | undefined): StatMods {
  if (!name || !pathId) return {}
  const path = DAO_PATHS.find((p) => p.id === pathId)
  if (!path || !name.includes(path.seal)) return {}
  return { ...(ECHO_BY_PATH[pathId].mods as StatMods) }
}

/** 呼应的文字说明;不呼应返回空串 */
export function daoNameEchoText(name: string, pathId: DaoPathId | null | undefined): string {
  if (!Object.keys(daoNameEcho(name, pathId)).length) return ''
  const path = DAO_PATHS.find((p) => p.id === pathId)
  return path ? `${path.name}呼应:${ECHO_BY_PATH[pathId as DaoPathId].label}` : ''
}

/**
 * 道号常驻加成(基础三维 + 道途呼应第四维)。
 *
 * 基础部分只给三个方向(攻 / 防 / 气运),覆盖不到暴击、渡劫这些关键维度 ——
 * 免得它变成「必须题、题了就强」的硬门槛;没题名的玩家只少一份小利,
 * 不会因此打不过。呼应部分见上方注释:要名号含印记字、且真择了那条道途。
 */
export function daoNameMods(name: string, pathId?: DaoPathId | null): StatMods {
  const base: StatMods = {}
  if (name) {
    const w = displayWidth(name)
    if (w > 0) {
      const k = Math.min(PER_WIDTH * w, PER_WIDTH * DAO_NAME_MAX)
      base.attackPct = round3(k)
      base.defensePct = round3(k * 0.8)
      base.luck = round3(k * 0.6)
    }
  }
  const echo = daoNameEcho(name, pathId)
  if (!Object.keys(echo).length) return base
  return { ...base, ...echo }
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** 加成的人话说明(供界面直接显示) */
export function daoNameModText(name: string, pathId?: DaoPathId | null): string {
  const m = daoNameMods(name, pathId)
  const parts: string[] = []
  if (m.attackPct) parts.push(`攻击 +${Math.round(m.attackPct * 100)}%`)
  if (m.defensePct) parts.push(`防御 +${Math.round(m.defensePct * 100)}%`)
  if (m.luck) parts.push(`气运 +${Math.round(m.luck * 100)}%`)
  const echoText = daoNameEchoText(name, pathId)
  if (echoText) parts.push(echoText)
  return parts.length ? parts.join(' · ') : '无'
}

/** 预置几个候选 —— 给不想自己想的人一个台阶,不是必选项 */
export const DAO_NAME_PRESETS = ['归墟散人', '守念道人', '烬海行者', '渡厄真君'] as const
