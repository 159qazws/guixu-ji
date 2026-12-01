import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { useDongfu } from '@/stores/dongfu'
import { useMarket } from '@/stores/market'
import { useLore } from '@/stores/lore'
import { useEndgame } from '@/stores/endgame'
import { useAdventure } from '@/stores/adventure'
import { useActivities } from '@/stores/activities'
import { useSect } from '@/stores/sect'
import { useTabDots } from '@/composables/useTabDots'
import { flag } from '@/core/featureFlags'
import { SUB_PER_MAJOR } from '@/data/constants'
import { TITLES, isTitleUnlocked, titleReqText } from '@/data/titles'
import { GONGFA } from '@/data/gongfa'
import { MATERIALS, CRAFTS, materialDef } from '@/data/materials'
import { SEEDS, SOIL_ID, SOIL_EXCHANGE_STONE, PLOT_MAX } from '@/data/herbs'
import { SECTS, SECT_DONATE_STEPS, claimCost, pointYieldPerHour, sectRankName } from '@/data/sects'
import { regionDef } from '@/data/regions'
import { daoistDef } from '@/data/companions'
import { PILLS } from '@/data/pills'
import { BUILDINGS } from '@/data/buildings'
import { VEINS, veinCap } from '@/data/veins'
import { artifactDef } from '@/data/artifacts'
import { templateDef } from '@/data/equipment'
import { ACHIEVEMENTS } from '@/data/achievements'
import { BOSS_TYPES } from '@/data/bossTypes'
import { buildSeasonModel, buildWorldBossModel } from './metaModel'
import {
  codexEnemies, codexArtifacts, codexChains, codexEchoes, codexEndings,
  codexTribulations, codexPets, habitatText
} from '@/data/codex'
import { gnValue } from '@/utils/gnum'

/**
 * Phase 2:一级页签 + 只读列表页的「屏幕模型」。
 *
 * 这是给 Godot 的第二块数据面(第一块是 coreBridge 的 HUD 快照)。纪律不变:
 *  · **只聚合,不结算** —— 所有数字都从既有 store 的公开字段 / data 表直读,
 *    这里不新增任何公式、加成或价格路径;
 *  · **只列只读内容** —— 需要点击产生存档变更的页(日课、炼丹、买卖、任务…)
 *    统一标 `migrated: false`,留给 Phase 4 的写通道,不在这里偷偷造按钮;
 *  · **层级用路径表达** —— `home/codex/artifact` 这样的路径能同时覆盖一级、
 *    二级、三级页签(Vue 的 TabHub 本来就支持三级),Godot 侧一个 _path 数组即可。
 *
 * 页签顺序/文案与 Vue 侧逐字对齐,是出口门的第一条;由 parity 用例冻结。
 */

export type RowTone = 'ink' | 'bronze' | 'good' | 'bad' | 'muted'

export interface ScreenRow {
  /** 行标识:同屏唯一,Godot 侧用来做复用池的稳定 key */
  id: string
  title: string
  /** 说明行(可空) */
  sub: string
  /** 右侧读数(可空) */
  meta: string
  tone: RowTone
  /** 未解锁/未收集:Godot 侧画剪影与降透明度 */
  locked: boolean
  /**
   * Phase 4:该行的写命令(白名单 id,见 `bridge/commandModel`)。
   * 空串 = 只读行。**始终存在**(不用可选字段),这样行字段集是定值,
   * 冻结键测试与 Godot 侧的取键逻辑都不会因某页缺字段而错位。
   */
  act: string
  /** 与 `act` 配套的参数 JSON 字符串;只读行为 '{}' */
  arg: string
}

export interface ScreenTab {
  key: string
  label: string
  dot: boolean
}

export interface ScreenModel {
  v: number
  /** 当前路径,如 ['home','codex','artifact'] */
  path: string[]
  /** 当前层的标题(用于页眉面包屑) */
  title: string
  /** 页眉一句说明 */
  hint: string
  /** rows 为空时的空态文案 */
  empty: string
  /** 当前层的同级页签(一级路径时为空) */
  tabs: ScreenTab[]
  /** 当前路径末级在 tabs 里的 key;path 只有一级时为空 */
  active: string
  /** 下一层页签(目前只有图鉴的分册;其余为空) */
  children: ScreenTab[]
  /** 下一层选中的 key;未选时为空 */
  childActive: string
  rows: ScreenRow[]
  /** 本屏是否已迁到 Godot;false = 需要写通道,Phase 4 再迁 */
  migrated: boolean
  /** migrated=false 时给玩家看的一句实话 */
  missing: string
}

/** 冻结的字段集:改这里 = 改 Godot 侧,parity 用例会同时红 */
export const SCREEN_KEYS = [
  'active', 'childActive', 'children', 'empty', 'hint', 'migrated', 'missing', 'path', 'rows', 'tabs', 'title', 'v'
].sort()

export const SCREEN_ROW_KEYS = ['act', 'arg', 'id', 'locked', 'meta', 'sub', 'title', 'tone'].sort()
export const SCREEN_TAB_KEYS = ['dot', 'key', 'label'].sort()

/** v2(Phase 4):行新增 `act` / `arg`,可操作页开始接入写通道 */
export const SCREEN_VERSION = 2

const subCn = ['一', '二', '三']

/** 一级页签的键与文案:顺序即 App 底部栏顺序,冻结 */
export const PRIMARY_KEYS = [
  'home', 'companion', 'adventure', 'sect', 'market', 'dongfu', 'inventory'
] as const
export const PRIMARY_LABELS = ['主页', '伙伴', '战斗', '门派', '坊市', '洞府', '行囊']

/**
 * 二级页签的静态基表(不含按条件追加的页签)。
 * 深链解析不能依赖 store,所以这里必须是纯常量;childTabs 在此之上追加动态项。
 */
const SECONDARY_KEYS: Record<string, string[]> = {
  home: ['cultivate', 'character', 'daily', 'codex', 'rank'],
  companion: ['squad', 'companion', 'friend', 'mentor', 'pet', 'souls', 'astro'],
  adventure: ['region', 'secret', 'idle', 'memory', 'tower', 'boss', 'theme', 'trial', 'celestial'],
  sect: ['sect', 'gate'],
  market: ['divine', 'treasure', 'inn', 'appraise', 'pawn', 'tianji', 'mystery', 'piggy'],
  dongfu: ['building', 'act', 'field', 'furnace', 'vein', 'disciple', 'alchemy', 'forge', 'dongtian'],
  inventory: ['prop', 'gear', 'artifact', 'gubao', 'material', 'pill']
}

/**
 * 归一化深链,纯函数、不碰 store —— 这样 Godot 侧和单测都能独立验证。
 * 兼容三种写法:`?tab=codex`、`?p=inventory&tab=material`、`?p=home&tab=codex&book=craft`。
 */
export function resolveDeepLink(search: string, hash = ''): string[] {
  const query = new URLSearchParams(search || '')
  let p = query.get('p') ?? ''
  let tab = query.get('tab') ?? ''
  let book = query.get('book') ?? ''
  const qi = hash.indexOf('?')
  if (qi >= 0) {
    const hq = new URLSearchParams(hash.slice(qi + 1))
    p = p || (hq.get('p') ?? '')
    tab = tab || (hq.get('tab') ?? '')
    book = book || (hq.get('book') ?? '')
  }
  const primaries = PRIMARY_KEYS as readonly string[]
  const out: string[] = []
  if (p && primaries.includes(p)) {
    out.push(p)
    if (tab) out.push(tab)
  } else if (tab && primaries.includes(tab)) {
    out.push(tab)
  } else if (tab) {
    const owner = primaries.find((k) => SECONDARY_KEYS[k]?.includes(tab))
    if (owner) {
      out.push(owner)
      out.push(tab)
    }
  }
  if (out.length === 0) out.push('home')
  if (book && out[1] === 'codex') out.push(book)
  return out
}

/**
 * Phase 3 自检入口:`?demo=battle`。
 * 只决定「进页后是否播一段自检战报」,不改路径、不落盘;
 * 与页脚「演示战报」按钮同一个入口函数,便于真实浏览器实测滚动与伤害数字。
 */
export function isBattleDemo(search: string, hash = ''): boolean {
  const q = new URLSearchParams(search || '')
  const hq = hash && hash.includes('?') ? new URLSearchParams(hash.slice(hash.indexOf('?') + 1)) : null
  return (q.get('demo') ?? hq?.get('demo') ?? '') === 'battle'
}

/** 把路径写成 query(不含 `?`);与 resolveDeepLink 互逆 */
export function buildDeepLinkQuery(path: string[]): string {
  const parts = path.filter((x) => typeof x === 'string' && x.length > 0)
  const q = new URLSearchParams()
  if (parts[0]) q.set('p', parts[0])
  if (parts[1]) q.set('tab', parts[1])
  if (parts[2]) q.set('book', parts[2])
  return q.toString()
}

function num(v: number): string {
  if (!Number.isFinite(v)) return '—'
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(2)}e6`
  if (v === Math.floor(v)) return String(Math.round(v))
  return v.toFixed(1)
}

function row(
  id: string, title: string, sub = '', meta = '', tone: RowTone = 'ink', locked = false,
  act = '', arg = '{}'
): ScreenRow {
  return { id, title, sub, meta, tone, locked, act, arg }
}

/** 写命令参数一律序列化成字符串(跨语言只走 JSON 字符串) */
function args(o: Record<string, unknown>): string {
  return JSON.stringify(o)
}

/** 一级页签:顺序/文案与 App.vue 底部 tab 一一对应 */
export function primaryTabs(): ScreenTab[] {
  const dots = useTabDots().tabs.value
  const dotOf: Record<string, boolean | undefined> = {
    home: dots.home, companion: dots.companion, adventure: dots.battle,
    sect: dots.sect, market: dots.market, dongfu: dots.dongfu, inventory: dots.bag
  }
  return PRIMARY_KEYS.map((key, i) => ({
    key, label: PRIMARY_LABELS[i], dot: !!dotOf[key]
  }))
}

/** 二级页签:顺序/文案与各承载页的 TabHub 一一对应 */
export function childTabs(primary: string): ScreenTab[] {
  const t = (key: string, label: string, dot = false): ScreenTab => ({ key, label, dot })
  switch (primary) {
    case 'home': {
      const homeDots = useTabDots().home.value
      const act = useActivities()
      const out: ScreenTab[] = [
        t('cultivate', '修炼'),
        t('character', '人物'),
        t('daily', '日常', homeDots.daily),
        t('codex', '图鉴'),
        t('rank', '榜单')
      ]
      if (act.festivalActive) out.push(t('festival', act.festivalName, homeDots.festival))
      if (flag('content.season')) out.push(t('season', '赛季'))
      if (flag('content.activityPool')) out.push(t('activity', '活动'))
      if (flag('content.meta')) out.push(t('meta', '修行簿'))
      return out
    }
    case 'companion':
      return [
        t('squad', '编队'), t('companion', '道侣'), t('friend', '友人'),
        t('mentor', '师承'), t('pet', '灵兽'), t('souls', '器魂'), t('astro', '星命')
      ]
    case 'adventure':
      return [
        t('region', '诸域'), t('secret', '秘境'), t('idle', '挂机地'),
        t('memory', '世界记忆'), t('tower', '塔'), t('boss', 'BOSS'),
        t('theme', '命题'), t('trial', '逆旅'), t('celestial', '终局')
      ]
    case 'sect': {
      const sect = useSect()
      const out = [t('sect', '本门'), t('gate', '名声门派')]
      if (sect.hasAnySect) out.push(t('duty', '禁地 · 任务'))
      return out
    }
    case 'market':
      return [
        t('divine', '算卦'), t('treasure', '聚宝阁'), t('inn', '客栈'), t('appraise', '鉴宝楼'),
        t('pawn', '典当铺'), t('tianji', '天机阁'), t('mystery', '神秘商店'), t('piggy', '福猪')
      ]
    case 'dongfu':
      return [
        t('building', '建筑'), t('act', '日课'), t('field', '灵圃'), t('furnace', '炼丹炉'),
        t('vein', '灵脉'), t('disciple', '门人'), t('alchemy', '丹房'),
        t('forge', '炼器炉'), t('dongtian', '洞天')
      ]
    case 'inventory':
      return [
        t('prop', '道具'), t('gear', '装备'), t('artifact', '法宝'),
        t('gubao', '古宝'), t('material', '材料'), t('pill', '丹药')
      ]
    default:
      return []
  }
}

/** 图鉴十册的顺序/文案:与 CodexTab 完全一致(含进度数字) */
function codexBooks(): ScreenTab[] {
  const game = useGame()
  const lore = useLore()
  const eg = useEndgame()
  const adv = useAdventure()
  const player = usePlayer()
  const pets = codexPets(player.ownedPetIds)
  const artifacts = codexArtifacts(eg.artifacts)
  const enemies = codexEnemies(lore.enemies)
  const endings = codexEndings(game.endingsSeen)
  const chains = codexChains(adv.eventChains)
  const echoes = codexEchoes(adv.seenEchoEvents, adv.eventChains)
  const tribs = codexTribulations(player.seenTribKinds, player.seenTribAugments)
  const achv = ACHIEVEMENTS.map((a) => ({ id: a.id, unlocked: !!game.achieved[a.id] }))
  const mats = MATERIALS.map((m) => lore.entryOf(m.id))
  const crafts = CRAFTS.map((c) => lore.craftLevel(c.id))
  const cnt = <T,>(arr: T[], f: (x: T) => boolean) => arr.filter(f).length
  return [
    { key: 'pet', label: `灵兽 ${cnt(pets, (p) => p.owned)}/${pets.length}`, dot: false },
    { key: 'artifact', label: `法宝 ${cnt(artifacts, (a) => a.owned)}/${artifacts.length}`, dot: false },
    { key: 'enemy', label: `敌人 ${cnt(enemies, (e) => e.seen)}/${enemies.length}`, dot: false },
    { key: 'ending', label: `结局 ${cnt(endings, (e) => e.seen)}/${endings.length}`, dot: false },
    { key: 'chain', label: `奇缘 ${cnt(chains, (c) => c.seen)}/${chains.length}`, dot: false },
    { key: 'achv', label: `成就 ${cnt(achv, (a) => a.unlocked)}/${achv.length}`, dot: false },
    { key: 'echo', label: `回响 ${cnt(echoes, (e) => e.seen)}/${echoes.length}`, dot: false },
    {
      key: 'trib',
      label: `天劫 ${cnt(tribs, (t) => t.seen)}/${tribs.length}`,
      dot: false
    },
    { key: 'material', label: `灵材 ${cnt(mats, (m) => m.stage > 0)}/${mats.length}`, dot: false },
    { key: 'craft', label: `技艺 ${cnt(crafts, (n) => n > 0)}/${crafts.length}`, dot: false }
  ]
}

// ---------------------------------------------------------------- 行装配

function cultivateRows(): ScreenRow[] {
  const player = usePlayer()
  const res = useResources()
  const cult = useCultivation()
  const out: ScreenRow[] = [
    row('realm', player.realmName, `本境第 ${player.sub + 1}/${SUB_PER_MAJOR} 阶`, `大境 ${player.major + 1}`, 'bronze'),
    row('exp', '修为', `${num(gnValue(player.exp))} / ${num(gnValue(player.expReq))}`,
      player.expFull ? '已满' : '', player.expFull ? 'good' : 'ink'),
    row('qi', '灵气', `${num(res.qi)} / ${num(player.qiCapValue)}`,
      `${Math.round(res.qiRatio * 100)}%`, 'ink'),
    row('speed', '修行速度', '每秒所得修为', num(player.cultPerSec), 'muted'),
    row('age', '年岁', `${num(player.ageYears)} / ${num(player.lifespanMax)} 年`, '', 'muted')
  ]
  const main = GONGFA.find((g) => g.id === cult.mainGongfa)
  if (main) out.push(row('gongfa-main', `主修 · ${main.name}`, '所修功法', `${cult.levelOf(main.id)}/${main.maxLevel} 层`, 'bronze'))
  cult.subGongfa.forEach((id, i) => {
    if (!id) return
    const def = GONGFA.find((g) => g.id === id)
    if (!def) return
    out.push(row(`gongfa-sub-${i}`, `辅修${subCn[i] ?? i + 1} · ${def.name}`, '', `${cult.levelOf(def.id)}/${def.maxLevel} 层`, 'muted'))
  })
  return out
}

function characterRows(): ScreenRow[] {
  const player = usePlayer()
  const stats = player.finalStats
  const roots = player.linggen.roots.map((r) => r.element).join('·')
  const mods = stats.mods as unknown as Record<string, number | undefined>
  const cultSpeed = mods.cultivationSpeed ?? 0
  const out: ScreenRow[] = [
    row('name', '本名', player.name, '', 'ink'),
    row('linggen', '灵根', `${player.linggen.gradeName} ${roots}`, '', 'ink'),
    row('realm', '境界', player.realmName, '', 'bronze'),
    row('atk', '攻击', '', num(gnValue(stats.attack)), 'ink'),
    row('def', '防御', '', num(gnValue(stats.defense)), 'ink'),
    row('hp', '气血', '', num(gnValue(stats.maxHp)), 'ink'),
    row('speed', '身法', '', num(stats.speed), 'muted'),
    row('cult', '修行倍率', '', `${cultSpeed >= 0 ? '+' : ''}${(cultSpeed * 100).toFixed(0)}%`, 'muted'),
    row('life', '轮回', `第 ${player.reincarnation.count + 1} 世`,
      `道果 ${player.reincarnation.daoFruit} · 见识 ${player.reincarnation.insight}`, 'muted')
  ]
  const ctx = player.titleCtx
  for (const t of TITLES) {
    const unlocked = isTitleUnlocked(t, ctx)
    const worn = player.activeTitle?.id === t.id
    out.push(row(`title-${t.id}`, t.name, worn ? '佩戴中' : t.desc,
      unlocked ? (worn ? '已戴' : '可佩戴') : titleReqText(t, ctx), unlocked ? 'bronze' : 'muted', !unlocked))
  }
  return out
}

function codexRows(book: string): { rows: ScreenRow[]; empty: string; hint: string } {
  const game = useGame()
  const lore = useLore()
  const eg = useEndgame()
  const adv = useAdventure()
  const player = usePlayer()
  switch (book) {
    case 'pet': {
      const rows = codexPets(player.ownedPetIds)
      return {
        hint: `收得 ${rows.filter((r) => r.owned).length} / ${rows.length} 只`,
        empty: '尚无一兽入册 —— 灵兽由机缘孕化而来。',
        rows: rows.map((p) => row(`pet-${p.id}`, p.owned ? p.name : '？？？', p.owned ? p.desc : '剪影未显 —— 由机缘孕化而来。',
          p.owned ? `${p.quality} 品` : '未收', p.owned ? 'bronze' : 'muted', !p.owned))
      }
    }
    case 'artifact': {
      const rows = codexArtifacts(eg.artifacts)
      return {
        hint: `得手 ${rows.filter((r) => r.owned).length} / ${rows.length} 件`,
        empty: '尚未得宝 —— 法宝从首领身上夺得。',
        rows: rows.map((a) => row(`artifact-${a.id}`, a.owned ? a.name : '？？？', a.owned ? a.desc : '剪影未显 —— 去首领身上找。',
          a.owned ? `${a.quality} 品` : '未得', a.owned ? 'bronze' : 'muted', !a.owned))
      }
    }
    case 'enemy': {
      const rows = codexEnemies(lore.enemies)
      return {
        hint: `照面 ${rows.filter((r) => r.seen).length} / ${rows.length} 敌`,
        empty: '尚未与任何敌手照面。',
        // 「何处遇」与 Vue 图鉴同一份派生:终端/Godot 面不该比网页少一条来路
        rows: rows.map((e) => row(`enemy-${e.id}`, e.seen ? e.name : '？？？',
          [e.isBoss ? '守关' : '', habitatText(e.habitats, 1)].filter(Boolean).join(' · '),
          e.seen ? ['照面', '见过', '认得', '知根'][e.stage] : '未遇', e.seen ? 'ink' : 'muted', !e.seen))
      }
    }
    case 'ending': {
      const rows = codexEndings(game.endingsSeen)
      return {
        hint: `见过 ${rows.filter((r) => r.seen).length} / ${rows.length} 种收束`,
        empty: '尚未走到任何结局。',
        rows: rows.map((e) => row(`ending-${e.id}`, e.seen ? e.name : '？？？', e.seen ? `印记 ${e.seal}` : '尚未走到这一步',
          e.seen ? '已见' : '未见', e.seen ? 'bronze' : 'muted', !e.seen))
      }
    }
    case 'chain': {
      const rows = codexChains(adv.eventChains)
      return {
        hint: `照面 ${rows.filter((r) => r.seen).length} / ${rows.length} 条链`,
        empty: '尚无缘起 —— 缘分跨世保留。',
        rows: rows.map((c) => row(`chain-${c.id}`, c.seen ? c.name : '？？？', c.seen ? c.hint : '有一段缘分,还没开始。',
          c.done ? '已走完' : c.seen ? `${c.stage} / ${c.total} 程` : '未起头', c.done ? 'good' : c.seen ? 'bronze' : 'muted', !c.seen))
      }
    }
    case 'achv': {
      const rows = ACHIEVEMENTS.map((a) => {
        const cur = Math.min(game.counters[a.counter] ?? 0, a.target)
        return { id: a.id, name: a.name, desc: a.desc, target: a.target, cur, unlocked: !!game.achieved[a.id] }
      })
      return {
        hint: `达成 ${rows.filter((r) => r.unlocked).length} / ${rows.length}`,
        empty: '尚无成就。',
        rows: rows.map((r) => row(`achv-${r.id}`, r.unlocked ? `✦ ${r.name}` : `· ${r.name}`, r.desc,
          r.unlocked ? '已达成' : `${r.cur} / ${r.target}`, r.unlocked ? 'bronze' : 'muted', !r.unlocked))
      }
    }
    case 'echo': {
      const rows = codexEchoes(adv.seenEchoEvents, adv.eventChains)
      return {
        hint: `见过 ${rows.filter((r) => r.seen).length} / ${rows.length} 场`,
        empty: '世界还没有变到这一步。',
        rows: rows.map((e) => row(`echo-${e.id}`, e.seen ? e.title : '？？？', e.seen ? e.text : '须走完前置奇缘。',
          e.chainDone ? `「${e.chainName}」已走完` : `须走完「${e.chainName}」`, e.seen ? 'bronze' : 'muted', !e.seen))
      }
    }
    case 'trib': {
      const rows = codexTribulations(player.seenTribKinds, player.seenTribAugments)
      return {
        hint: `劫型 ${rows.filter((r) => r.group === 'kind' && r.seen).length}/${rows.filter((r) => r.group === 'kind').length}`
          + ` · 劫种 ${rows.filter((r) => r.group === 'aug' && r.seen).length}/${rows.filter((r) => r.group === 'aug').length}`,
        empty: '尚未引动任何天劫。',
        rows: rows.map((t) => row(`trib-${t.group}-${t.id}`, t.seen ? t.name : '？？？', t.seen ? t.desc : '尚未引动此劫。',
          t.group === 'kind' ? '劫型' : '劫种', t.seen ? 'bronze' : 'muted', !t.seen))
      }
    }
    case 'material': {
      const rows = MATERIALS.map((m) => {
        const e = lore.entryOf(m.id)
        return { id: m.id, name: m.name, rank: m.rank, stage: e.stage, seen: e.seen }
      })
      return {
        hint: `已识 ${rows.filter((r) => r.stage > 0).length} / ${rows.length} 味 · 认知跨世不灭`,
        empty: '尚未识得任何灵材。',
        rows: rows.map((m) => row(`material-${m.id}`, m.stage > 0 ? m.name : `未识之材(${m.rank} 阶)`,
          '', `${['未见', '见过', '认得', '通途'][m.stage]} · 照面 ${m.seen}`, m.stage > 0 ? 'ink' : 'muted', m.stage === 0))
      }
    }
    case 'craft': {
      const rows = CRAFTS.map((c) => ({ id: c.id, name: c.name, desc: c.desc, effect: c.effect, level: lore.craftLevel(c.id), maxLevel: c.maxLevel }))
      return {
        hint: `已习 ${rows.filter((r) => r.level > 0).length} / ${rows.length} 门 · 认知跨世不灭`,
        empty: '尚未习得任何技艺。',
        rows: rows.map((c) => row(`craft-${c.id}`, c.name, c.effect || c.desc, `${c.level}/${c.maxLevel}`,
          c.level > 0 ? 'ink' : 'muted', c.level === 0))
      }
    }
    default:
      return { hint: '', empty: '此册尚无内容。', rows: [] }
  }
}

function marketRows(): { rows: ScreenRow[]; empty: string; hint: string } {
  const market = useMarket()
  if (!market.unlocked) {
    return { rows: [], hint: '筑基之后,行囊里有了东西,方才开市', empty: '坊市未开 —— 筑基之后,行囊里有了东西,才谈得上买卖。' }
  }
  const res = useResources()
  const list = market.rows as unknown as Array<{
    key: string; name: string; qty: number; desc?: string
    price: { m: number; e: number }; hot?: boolean
  }>
  const rows = list.map((g) => {
    const sold = market.isSold(g.key)
    const afford = gnValue(res.spiritStone) >= gnValue(g.price)
    return row(
      `good-${g.key}`, `${g.name} ×${g.qty}`,
      g.desc ?? '',
      sold ? '已售出' : `${num(gnValue(g.price))} 灵石`,
      sold ? 'muted' : g.hot ? 'bronze' : afford ? 'ink' : 'bad',
      sold,
      // 已售出的一行不给命令 —— 按钮都不会画,自然点不出「已售出」那句报错
      sold ? '' : 'market.buy', sold ? '{}' : args({ key: g.key })
    )
  })
  return { rows, hint: '一时辰换一批 · 卖完不补', empty: '这一时辰的货已售罄,下个时辰请早。' }
}

function inventoryRows(sub: string): { rows: ScreenRow[]; empty: string; hint: string } {
  const inv = useInventory()
  const eg = useEndgame()
  const res = useResources()
  switch (sub) {
    case 'gear': {
      const list = inv.items
      return {
        hint: `行囊 ${list.length} 件 · 已穿 ${Object.values(inv.equipped).filter(Boolean).length} 件`,
        empty: '行囊里还没有器物 —— 历练、炼器炉与坊市都能得。',
        rows: list.map((it) => {
          const def = templateDef(it.templateId) as unknown as { name?: string; quality?: number; slot?: string }
          return row(`gear-${it.uid}`, def.name ?? it.templateId, def.slot ?? '',
            typeof def.quality === 'number' ? `${def.quality} 品` : '', 'ink')
        })
      }
    }
    case 'artifact': {
      const rows = eg.artifacts.map((id) => artifactDef(id)).filter((d): d is NonNullable<typeof d> => !!d)
      return {
        hint: `持有 ${rows.length} 件`,
        empty: '尚未得法宝 —— 从首领身上夺。',
        rows: rows.sort((a, b) => b.quality - a.quality).map((d) => row(`artifact-${d.id}`, d.name, d.desc,
          `${d.quality} 品`, 'bronze'))
      }
    }
    case 'material': {
      const rows = MATERIALS.map((m) => ({ def: m, n: inv.materialCount(m.id) }))
      return {
        hint: `灵草 ${num(res.herb)} · 矿石 ${num(res.ore)} · 共 ${rows.filter((r) => r.n > 0).length} 味`,
        empty: '尚无灵材 —— 灵圃、历练与坊市都能得。',
        rows: rows.map((r) => row(`material-${r.def.id}`, r.def.name, r.def.use ?? '',
          `×${r.n}`, r.n > 0 ? 'ink' : 'muted', r.n <= 0))
      }
    }
    case 'pill': {
      const rows = PILLS.map((p) => ({ def: p, n: inv.pills[p.id] ?? 0 }))
      return {
        hint: `共 ${rows.filter((r) => r.n > 0).length} 种 · ${rows.reduce((a, r) => a + r.n, 0)} 枚`,
        empty: '尚无丹药 —— 丹房可炼。',
        rows: rows.map((r) => row(
          `pill-${r.def.id}`, r.def.name, '', `×${r.n}`, r.n > 0 ? 'bronze' : 'muted', r.n <= 0,
          r.n > 0 ? 'inventory.usePill' : '', r.n > 0 ? args({ pillId: r.def.id }) : '{}'
        ))
      }
    }
    default:
      return { rows: [], hint: '', empty: '此页尚无只读内容。' }
  }
}

function dongfuRows(sub: string, now: number): { rows: ScreenRow[]; empty: string; hint: string } {
  const dong = useDongfu()
  switch (sub) {
    case 'building': {
      const rows = BUILDINGS.map((b) => ({ def: b, lv: dong.lv(b.id) }))
      return {
        hint: `洞府等第 ${dong.lv('mansion')}`,
        empty: '尚无建筑。',
        rows: rows.map((r) => row(`building-${r.def.id}`, r.def.name, `解锁 ${r.def.unlockMajor} 境 · 上限 ${r.def.maxLevel} 级`,
          `${r.lv} 级`, r.lv > 0 ? 'bronze' : 'muted', r.lv <= 0))
      }
    }
    case 'field': {
      const inv = useInventory()
      const plots = dong.plots
      // 选种:Godot 侧没有「种子详情面板」,种子行的点按就是**买种**;
      // 播种/补种用哪一味由这里定(第一味持有的种子),判定仍全在 store —— 表现层不做选择逻辑。
      const seeds = SEEDS.map((s) => ({ def: s, n: inv.materialCount(s.id) }))
      const ownedSeeds = seeds.filter((x) => x.n > 0)
      const defaultSeed = ownedSeeds[0]?.def.id ?? (SEEDS[0]?.id ?? '')
      // 种子行既是「持有多少」也是「再买一枚」的入口 —— Godot 侧没有种子详情面板,
      // 点行即是买种;播种用的是工具行里固定的那一味(持有量最多的那味可选性留给后续页)。
      const seedRows = seeds.map((s) => row(
        `seed-${s.def.id}`, s.def.name, `持有 ×${s.n}`,
        `${s.def.cost} 灵石`, s.n > 0 ? 'ink' : 'muted', false,
        'dongfu.buySeed', args({ seedId: s.def.id })
      ))
      const plotRows = plots.map((p, i) => {
        const seeded = !!p.seedId
        const ready = seeded && now >= p.readyAt
        const left = seeded ? Math.max(0, Math.ceil((p.readyAt - now) / 1000)) : 0
        const act = !seeded ? 'dongfu.plant' : ready ? 'dongfu.harvest' : 'dongfu.boost'
        return row(`plot-${i}`, `第 ${i + 1} 块`, seeded ? (ready ? '已成熟,可收' : '生长中') : '空地',
          !seeded ? '未种' : ready ? '成熟' : `${left}s`, ready ? 'good' : seeded ? 'ink' : 'muted', !seeded,
          act, !seeded ? args({ index: i, seedId: defaultSeed }) : args({ index: i }))
      })
      const tools: ScreenRow[] = [
        row('field-open', '开拓灵田', '需灵土一份(奇遇可兑)',
          `${plots.length} / ${PLOT_MAX} 块`, plots.length >= PLOT_MAX ? 'muted' : 'bronze', plots.length >= PLOT_MAX,
          plots.length >= PLOT_MAX ? '' : 'dongfu.openPlot'),
        row('field-soil', '兑换灵土', `灵石 ${SOIL_EXCHANGE_STONE} 换一份`,
          `持有 ${inv.materialCount(SOIL_ID)} 份`, 'ink', false, 'dongfu.exchangeSoil', args({ n: 1 })),
        row('field-harvest-all', '一键收获', '全收成熟地块', `${dong.readyPlots(now).length} 块可收`,
          'ink', false, 'dongfu.harvestAll'),
        row('field-plant-all', '一键补种', `以持有的「${SEEDS.find((s) => s.id === defaultSeed)?.name ?? '种子'}」补满空地`,
          `${ownedSeeds.reduce((a, x) => a + x.n, 0)} 枚种子`, 'ink', false,
          'dongfu.plantAll', args({ seedId: defaultSeed }))
      ]
      return {
        hint: `灵田 ${dong.lv('field')} 级 · 地块 ${plots.length} · 播种用「${SEEDS.find((s) => s.id === defaultSeed)?.name ?? '—'}」`,
        empty: '尚无灵圃地块 —— 先以灵土开拓一块。',
        rows: [...tools, ...plotRows, ...seedRows]
      }
    }
    case 'vein': {
      const points = dong.veinPoints
      const main = dong.veinMain
      const rows = VEINS.map((v) => ({ def: v, points: points[v.id] ?? 0, cap: veinCap(v.id, main) }))
      return {
        hint: `主脉 ${main ? (VEINS.find((v) => v.id === main)?.name ?? main) : '未定'}`,
        empty: '尚无灵脉。',
        rows: rows.map((r) => row(`vein-${r.def.id}`, r.def.name, r.def.desc,
          `${r.points} / ${r.cap}`, r.points > 0 ? 'bronze' : 'muted', r.points <= 0))
      }
    }
    default:
      return { rows: [], hint: '', empty: '此页尚无只读内容。' }
  }
}

/**
 * Phase 4:门派「本门」页。
 *
 * 未入门时把四门全列出来(门槛不够的写明差什么,不是灰一片);
 * 入门后是「捐纳 → 贡献 → 兑换 / 占点 → 脱离」这一条经营链。
 * 所有可写行都只挂 command 名,价格/判定仍在 data(claimCost/pointYieldPerHour)与
 * core/sectService 里 —— 这里一个数都不算。
 */
function sectRows(now: number): { rows: ScreenRow[]; empty: string; hint: string } {
  const sect = useSect()
  const player = usePlayer()
  const adv = useAdventure()
  const def = sect.def
  if (!def) {
    return {
      hint: '散修一名 · 择一门而立',
      empty: '尚未拜入宗门。',
      rows: SECTS.map((s) => {
        const open = player.major >= s.minMajor
        return row(`sect-${s.id}`, s.name, s.doctrine,
          open ? '可拜入' : `需大境界 ${s.minMajor}(现 ${player.major})`,
          open ? 'bronze' : 'muted', !open,
          open ? 'sect.join' : '', open ? args({ id: s.id }) : '{}')
      })
    }
  }
  const rows: ScreenRow[] = [
    row('sect-head', def.name, def.doctrine, sectRankName(sect.contribution), 'bronze'),
    row('sect-contribution', '贡献', '捐纳与资源点产出', String(sect.contribution), 'ink')
  ]
  for (const step of SECT_DONATE_STEPS) {
    const open = sect.canDonateToday(step, now)
    rows.push(row(
      `sect-donate-${step}`, `捐纳 ${step} 灵石`, open ? '每档每日一次' : '今日这一档已捐',
      open ? '可捐' : '已捐', open ? 'ink' : 'muted', !open,
      open ? 'sect.donate' : '', open ? args({ stone: step }) : '{}'
    ))
  }
  for (const r of def.rewards) {
    const claimed = sect.hasClaimed(r.id)
    const name = r.kind === 'gongfa'
      ? (r.desc.match(/《([^》]+)》/)?.[1] ?? '功法')
      : r.kind === 'soul' ? (daoistDef(r.target)?.name ?? r.target) : (materialDef(r.target)?.name ?? r.target)
    rows.push(row(
      `sect-reward-${r.id}`, name, r.desc, claimed ? '已换' : `贡献 ${r.cost}`,
      claimed ? 'muted' : sect.contribution >= r.cost ? 'bronze' : 'bad', claimed,
      claimed ? '' : 'sect.redeem', claimed ? '{}' : args({ rewardId: r.id })
    ))
  }
  for (const rid of def.resourcePoints) {
    const region = regionDef(rid)
    const tier = region?.tier ?? 1
    const held = sect.holds(rid)
    const cleared = adv.cleared.includes(rid)
    const cost = claimCost(tier)
    rows.push(row(
      `sect-point-${rid}`, region?.name ?? rid,
      held ? `每时 +${pointYieldPerHour(tier)} 贡献` : cleared ? '已通关 · 可占' : '尚未通关',
      held ? '已占' : `占取 ${cost} 贡献`,
      held ? 'good' : cleared ? 'ink' : 'muted', !held && !cleared,
      held ? 'sect.abandonPoint' : cleared ? 'sect.claimPoint' : '',
      held || cleared ? args({ regionId: rid }) : '{}'
    ))
  }
  rows.push(row('sect-leave', '脱离宗门', '贡献清零、资源点尽失、禁地冷却三日', '', 'bad', false, 'sect.leave'))
  return { rows, hint: `${def.name} · ${sectRankName(sect.contribution)} · 贡献 ${sect.contribution}`, empty: '' }
}

// ---------------------------------------------------------------- 屏幕装配

/**
 * Phase 3:赛季页(只读)。
 * 档位奖励文案用既有 `attachmentLabel` 预先拼好,Godot 侧不再解释附件结构。
 */
function seasonRows(now: number): { rows: ScreenRow[]; empty: string; hint: string } {
  const s = buildSeasonModel(now)
  if (!s.present) {
    return {
      rows: [],
      hint: s.enabled ? '眼下非赛季 · 待下一季开卷' : '赛季系统已关停',
      empty: s.enabled ? '眼下不是赛季时段 —— 下一季开卷再来。' : '赛季系统已关停,旧季进度不再展示。'
    }
  }
  const rows: ScreenRow[] = [
    row('season-head', s.name, s.theme, `第 ${s.tier} / ${s.maxTier} 档`, 'bronze'),
    row('season-exp', '本档进度', `累计 ${s.exp} 经验`, `${s.expInto} / ${s.expPerTier}`, 'ink'),
    row('season-pass', '高级通行证',
      s.passPurchased ? '已开通 · 双轨奖励可领' : '未开通 · 仅免费轨',
      s.passPurchased ? '已购' : '未购', s.passPurchased ? 'good' : 'muted', !s.passPurchased)
  ]
  if (s.boss) {
    rows.push(row('season-boss', `主题讨伐 · ${s.boss.name}`, s.boss.threat,
      `今日 ${s.boss.left}/${s.boss.daily} · 已斩 ${s.boss.wins}${s.boss.firstClear ? ' · 首通已破' : ''}`,
      'bronze'))
  }
  for (const t of s.rows) {
    const claimable = t.freeClaimable || t.paidClaimable
    const parts: string[] = []
    if (t.free) parts.push(`免费 ${t.free}`)
    if (t.paid) parts.push(`高级 ${t.paid}`)
    rows.push(row(
      `season-tier-${t.tier}`, `第 ${t.tier} 档`, parts.join(' · '),
      !t.reached ? '未达' : claimable ? '可领' : '已领',
      claimable ? 'good' : t.reached ? 'ink' : 'muted', !t.reached
    ))
  }
  return { rows, hint: `${s.theme} · 累计 ${s.exp} 经验`, empty: '' }
}

/**
 * Phase 3:BOSS 页(只读)。
 * 六类入口全部照 `BOSS_TYPES` 表列出;世界 BOSS 的可见性来自 `requireOnline`,
 * 其余五类只展示表中既有的入口/限次说明 —— 不调任何 `ensure*`,不吞次数。
 */
function bossRows(): { rows: ScreenRow[]; empty: string; hint: string } {
  const wb = buildWorldBossModel()
  const rows: ScreenRow[] = BOSS_TYPES.map((b) => {
    const world = b.id === 'world'
    const open = !world || wb.online
    return row(
      `boss-${b.id}`, b.name, b.entry,
      world ? (wb.online ? '可挑战' : wb.hint) : b.limit,
      world ? (wb.online ? 'bronze' : 'muted') : 'ink', !open
    )
  })
  return {
    rows,
    hint: wb.online ? '六类 BOSS · 世界 BOSS 在线' : `六类 BOSS · 世界 BOSS ${wb.hint}`,
    empty: ''
  }
}

const TITLE: Record<string, string> = {
  home: '主页', companion: '伙伴', adventure: '战斗', sect: '门派',
  market: '坊市', dongfu: '洞府', inventory: '行囊'
}

const UNMIGRATED = '此页的操作会产生存档变更(买卖、炼丹、任务、战斗…),等 Phase 4 的写通道接通后再迁。'

/**
 * 一级页签的默认落点:与 Vue 侧各处 `activeTab` 的初值一致
 */
const DEFAULT_CHILD: Record<string, string> = {
  home: 'cultivate',
  companion: 'squad',
  adventure: 'region',
  sect: 'sect',
  market: 'treasure',
  dongfu: 'building',
  inventory: 'gear'
}

export function buildScreen(path: string[], now: number): ScreenModel {
  const clean = path.filter((x) => typeof x === 'string' && x.length > 0)
  const primary = clean[0] && TITLE[clean[0]] ? clean[0] : 'home'
  const level1 = childTabs(primary)
  const hasSecond = clean.length >= 2 && level1.some((t) => t.key === clean[1])
  const secondary = hasSecond ? clean[1] : (DEFAULT_CHILD[primary] ?? level1[0]?.key ?? '')
  const subLabel = level1.find((t) => t.key === secondary)?.label ?? ''

  // 三级:目前只有图鉴有分册,默认落第一册
  const level2 = secondary === 'codex' ? codexBooks() : []
  const third = (clean[2] && level2.some((t) => t.key === clean[2]) ? clean[2] : '') || level2[0]?.key || ''
  const bookLabel = level2.find((t) => t.key === third)?.label ?? ''

  // 同级页签:总是二级页签;Godot 侧据此画页签栏并高亮 active
  const base = {
    v: SCREEN_VERSION,
    path: third ? [primary, secondary, third] : secondary ? [primary, secondary] : [primary],
    title: third ? `${TITLE[primary]} · ${subLabel} · ${bookLabel}`
      : secondary ? `${TITLE[primary]} · ${subLabel}` : TITLE[primary],
    tabs: level1,
    active: secondary,
    children: level2,
    childActive: third
  }

  let rows: ScreenRow[] = []
  let hint = ''
  let empty = ''
  let migrated = true
  let missing = ''

  switch (primary) {
    case 'home':
      if (!hasSecond) {
        // 一级落点:与 Vue 一样默认落在「修炼」
        rows = cultivateRows(); hint = '本境进度 · 所修功法'; empty = '尚未修习功法 —— 去人物页习得后再来参悟。'
      } else if (secondary === 'cultivate') {
        rows = cultivateRows(); hint = '本境进度 · 所修功法'; empty = '尚未修习功法 —— 去人物页习得后再来参悟。'
      } else if (secondary === 'character') {
        rows = characterRows(); hint = '道基 · 属性 · 称号'; empty = '尚无角色信息。'
      } else if (secondary === 'codex' && third) {
        const c = codexRows(third)
        rows = c.rows; hint = c.hint; empty = c.empty
      } else if (secondary === 'codex') {
        hint = '图鉴分册'; empty = '这一册尚无内容。'
      } else if (secondary === 'season') {
        const s = seasonRows(now)
        rows = s.rows; hint = s.hint; empty = s.empty
      } else {
        migrated = false; missing = UNMIGRATED; hint = subLabel
        empty = `「${subLabel}」的操作页尚未迁移。`
      }
      break
    case 'adventure':
      if (hasSecond && secondary === 'boss') {
        const b = bossRows()
        rows = b.rows; hint = b.hint; empty = b.empty
      } else {
        migrated = false; missing = UNMIGRATED; hint = subLabel
        empty = `「${subLabel}」的操作页尚未迁移。`
      }
      break
    case 'sect':
      if (secondary === 'sect') {
        const s = sectRows(now)
        rows = s.rows; hint = s.hint; empty = s.empty
      } else {
        migrated = false; missing = UNMIGRATED; hint = subLabel
        empty = `「${subLabel}」的操作页尚未迁移。`
      }
      break
    case 'market':
      if (secondary === 'treasure') {
        // 聚宝阁 = 货架常驻页首,其余子页面在下方页签栏
        const m = marketRows()
        rows = m.rows; hint = m.hint; empty = m.empty
      } else {
        migrated = false; missing = UNMIGRATED
        hint = '货架常驻页首 · 子页面待 Phase 4'
        empty = `「${subLabel}」的操作页尚未迁移。`
      }
      break
    case 'dongfu':
      if (hasSecond && (secondary === 'building' || secondary === 'field' || secondary === 'vein')) {
        const d = dongfuRows(secondary, now)
        rows = d.rows; hint = d.hint; empty = d.empty
      } else if (!hasSecond) {
        const d = dongfuRows('building', now)
        rows = d.rows; hint = d.hint; empty = d.empty
      } else {
        migrated = false; missing = UNMIGRATED; hint = subLabel
        empty = `「${subLabel}」的操作页尚未迁移。`
      }
      break
    case 'inventory':
      if (hasSecond && (secondary === 'gear' || secondary === 'artifact' || secondary === 'material' || secondary === 'pill')) {
        const r = inventoryRows(secondary)
        rows = r.rows; hint = r.hint; empty = r.empty
      } else if (!hasSecond) {
        const r = inventoryRows('gear')
        rows = r.rows; hint = r.hint; empty = r.empty
      } else {
        migrated = false; missing = UNMIGRATED; hint = subLabel
        empty = `「${subLabel}」的操作页尚未迁移。`
      }
      break
    default:
      migrated = false
      missing = UNMIGRATED
      hint = subLabel
      empty = `「${TITLE[primary]} · ${subLabel}」的操作页尚未迁移。`
      break
  }

  return { ...base, hint, empty, rows, migrated, missing }
}
