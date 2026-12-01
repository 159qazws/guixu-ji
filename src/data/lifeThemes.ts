// 人生主题与命题:每一世的「题目」。
// 破题**只是落空,不是惩罚** —— 点错一次就废掉一周目是不能接受的。
// 禁忌只让主题作废,不给任何额外惩罚。

export type LifeTaboo = 'pill' | 'artifact'

export const TABOO_NAMES: Record<LifeTaboo, string> = { pill: '服食丹药', artifact: '祭用法宝' }

export type LifeThemeMetric =
  | { kind: 'realm'; major: number }
  | { kind: 'counter'; key: string; n: number }
  | { kind: 'materialLore'; stage: number; n: number }
  | { kind: 'enemyLore'; n: number }
  | { kind: 'branch'; n: number }
  | { kind: 'avenge'; n: number }
  | { kind: 'all'; of: LifeThemeMetric[] }

export interface LifeThemeDef {
  id: string
  name: string
  vow: string
  goal: string
  metric: LifeThemeMetric
  taboo?: LifeTaboo
  legacy: string
  insight: number
  minStage: number
}

function t(
  id: string, name: string, minStage: number, insight: number, vow: string, goal: string,
  metric: LifeThemeMetric, legacy: string, taboo?: LifeTaboo
): LifeThemeDef {
  return { id, name, vow, goal, metric, legacy, insight, minStage, taboo }
}

export const LIFE_THEMES: LifeThemeDef[] = [
  t('lt_jindan', '结丹', 0, 22, '此世只为结丹', '晋至金丹', { kind: 'realm', major: 2 }, '丹成之日,道基已固。'),
  t('lt_lishi', '踏遍山川', 0, 24, '此世要走遍人间', '历练六十场', { kind: 'counter', key: 'explores', n: 60 }, '山川皆入我怀。'),
  t('lt_shicai', '识百草', 0, 26, '此世要识尽草木', '十种灵材认得', { kind: 'materialLore', stage: 1, n: 10 }, '草木有名,皆可入药。'),
  t('lt_bugu', '不假外物', 1, 40, '此世不食丹药', '晋至元婴(忌丹药)', { kind: 'realm', major: 3 }, '不假外物,自成道体。', 'pill'),
  t('lt_xuechi', '雪耻', 2, 44, '此世要报一箭之仇', '雪一桩宿怨', { kind: 'avenge', n: 1 }, '仇已报,心方定。'),
  t('lt_yuedi', '阅敌', 2, 42, '此世要看清敌人', '识得八种敌人', { kind: 'enemyLore', n: 8 }, '知彼者不败。'),
  t('lt_zejian', '独行', 2, 46, '此世不用法宝', '斩敌四百(忌法宝)', { kind: 'counter', key: 'battleWins', n: 400 }, '一身独行,亦是一道。', 'artifact'),
  t('lt_zedao', '证道', 3, 52, '此世要走出自己的路', '悟道择支三度', { kind: 'branch', n: 3 }, '道在脚下,不在书上。'),
  t('lt_dujie', '渡劫', 3, 54, '此世要历尽天劫', '渡劫四次', { kind: 'counter', key: 'tribulations', n: 4 }, '雷火之下,方见真形。'),
  t('lt_feisheng', '飞升', 3, 65, '此世只为飞升', '晋至真仙', { kind: 'realm', major: 9 }, '人间事尽,仙界门开。'),
  t('lt_dacheng', '登顶', 4, 70, '此世要走到人间绝巅', '晋至大乘', { kind: 'realm', major: 7 }, '人间已无更高处。'),
  t('lt_zhushu', '著书', 4, 75, '此世要把所学写下来', '认得十四种灵材', { kind: 'all', of: [{ kind: 'materialLore', stage: 1, n: 14 }] }, '书成之日,人已不在。'),
  t('lt_rushen', '入神', 4, 110, '此世要证得大罗', '晋至大罗', { kind: 'realm', major: 11 }, '一证永证,诸界不磨。')
]

export function lifeThemeDef(id: string): LifeThemeDef | undefined {
  return LIFE_THEMES.find((x) => x.id === id)
}

/** 本阶可见的主题 */
export function themesForStage(stageIndex: number): LifeThemeDef[] {
  return LIFE_THEMES.filter((x) => x.minStage <= stageIndex)
}

export interface ThemeProgressCtx {
  major: number
  counters: Record<string, number>
  materialLoreCount: number
  enemyLoreCount: number
  branchCount: number
  avengedCount: number
}

/** 单个指标的进度(0~1) */
export function metricProgress(m: LifeThemeMetric, ctx: ThemeProgressCtx): number {
  switch (m.kind) {
    case 'realm': return Math.min(1, ctx.major / Math.max(1, m.major))
    case 'counter': return Math.min(1, (ctx.counters[m.key] ?? 0) / Math.max(1, m.n))
    case 'materialLore': return Math.min(1, ctx.materialLoreCount / Math.max(1, m.n))
    case 'enemyLore': return Math.min(1, ctx.enemyLoreCount / Math.max(1, m.n))
    case 'branch': return Math.min(1, ctx.branchCount / Math.max(1, m.n))
    case 'avenge': return Math.min(1, ctx.avengedCount / Math.max(1, m.n))
    case 'all': {
      // 全部完成才算(取最小)
      const parts = m.of.map((x) => metricProgress(x, ctx))
      return parts.length ? Math.min(...parts) : 0
    }
  }
}

export function themeProgress(theme: LifeThemeDef, ctx: ThemeProgressCtx): number {
  return metricProgress(theme.metric, ctx)
}
