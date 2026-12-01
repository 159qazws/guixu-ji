import { NS, SHARD_BACKUP_SUFFIX } from './storage'

// 存档 schema v1.0 迁移(规格书 §20)。
//
// 设计纪律:
//   · 复用项目唯一的持久化体系(utils/storage 的 guixu.* 分片 + persistPlugin),
//     **不另造第二套存档**;迁移只做「补齐 + 兜底 + 落版本号」。
//   · 迁移是纯函数 + 一个挂在既有启动流程上的入口(migrateStoredSave)。
//   · 坏档不崩:任何非对象 / 坏 JSON 一律回落到默认分片,绝不抛错。

/** §20 顶层版本号 */
export const SAVE_SCHEMA_VERSION = '1.0.0'

/** 存档包(导出/导入与 §20 对齐:version 为 '1.0.0' 字符串) */
export interface SaveBundleV1 {
  magic: 'guixu-save'
  version: string
  savedAt: number
  shards: Record<string, string>
  /**
   * 分片校验和(可选):导出时写入,导入/体检时比对。
   * 旧档没有这个字段 —— 不阻断导入,只在体检里记一条「无校验和」。
   */
  checksum?: string
}

/**
 * §20 逻辑分片 → 现网物理持久化分片。
 * §20 的分片名是逻辑划分(profile/currency/...),现网按 store 落盘;
 * 此表是二者对齐的单一出处(供审计与后续拆分时参照)。
 */
export const SCHEMA_V1_SECTIONS: Array<{ section: string; shard: string }> = [
  { section: 'profile', shard: 'player' },
  { section: 'currency', shard: 'resources' },
  { section: 'inventory', shard: 'inventory' },
  { section: 'equipment', shard: 'inventory' },
  { section: 'treasure', shard: 'endgame' },
  { section: 'daoist', shard: 'companions' },
  { section: 'sect', shard: 'sect' },
  { section: 'world', shard: 'world' },
  { section: 'daily', shard: 'daily' },
  { section: 'pill', shard: 'cultivation' },
  { section: 'cave', shard: 'dongfu' },
  { section: 'quest', shard: 'daily' },
  { section: 'activity', shard: 'activities' },
  { section: 'settings', shard: 'settings' },
  { section: 'timestamps', shard: 'game' }
]

/** 现网全部分片:缺失即补默认 '{}'(建店默认值兜底,零迁移) */
export const SAVE_SHARDS: string[] = [
  'game', 'player', 'resources', 'inventory', 'adventure', 'world', 'daily',
  'dongfu', 'market', 'companions', 'lore', 'sect', 'endgame', 'towers',
  'bosses', 'cultivation', 'divine', 'marrow', 'settings', 'ui', 'tower', 'activities',
  'mail', 'cloud', 'dongtian', 'gubao', 'meta', 'season', 'shentai', 'shizhuang', 'story', 'xuyuan'
]

const DEFAULT_SHARD = '{}'
const RESERVED_TOP_KEYS = new Set(['magic', 'version', 'savedAt', 'shards', 'schema'])

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function safeParse(raw: string): unknown {
  try { return JSON.parse(raw) } catch { return undefined }
}

/** 单个分片归一:合法对象原样保留,否则回落默认 '{}' */
function normalizeShard(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_SHARD
  const parsed = safeParse(raw)
  return isPlainObject(parsed) ? raw : DEFAULT_SHARD
}

/**
 * 任意旧档 / 坏档 → v1.0 存档包(纯函数,绝不抛错)。
 * 旧档(数字 version / 无 version / 缺分片 / 分片结构不符)在此一次性对齐:
 *   · 已有合法分片一字不改;
 *   · 缺失分片补默认 '{}'(建店默认值兜底);
 *   · 结构不符(坏 JSON / 非对象)回落默认;
 *   · 顶层 version 落位 '1.0.0'。
 */
export function migrateSaveToV1(raw: unknown): SaveBundleV1 {
  const src = isPlainObject(raw) ? raw : {}
  const rawShards = isPlainObject(src.shards) ? src.shards : src
  const shards: Record<string, string> = {}
  for (const [key, value] of Object.entries(rawShards)) {
    if (RESERVED_TOP_KEYS.has(key)) continue
    shards[key] = normalizeShard(value)
  }
  for (const key of SAVE_SHARDS) {
    if (!(key in shards)) shards[key] = DEFAULT_SHARD
  }
  return {
    magic: 'guixu-save',
    version: SAVE_SCHEMA_VERSION,
    savedAt: Number.isFinite(src.savedAt) ? Math.floor(src.savedAt as number) : Date.now(),
    shards
  }
}

/**
 * 启动迁移入口(挂在 sanitizeOfflineInputs 首步):读现网全部分片,按 v1.0 归一。
 * 只回写「缺失 / 结构不符」的分片,合法旧档一字不改;写入失败不抛错。
 * 全新档(无任何 guixu.* 分片)直接跳过,不凭空造档。
 */
export function migrateStoredSave(): boolean {
  try {
    const rawShards: Record<string, string> = {}
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      // 滚动备份不是逻辑分片:别把它当坏档再归一化一遍
      if (key?.startsWith(`${NS}.`) && !key.endsWith(SHARD_BACKUP_SUFFIX)) {
        rawShards[key.slice(NS.length + 1)] = localStorage.getItem(key) ?? ''
      }
    }
    if (Object.keys(rawShards).length === 0) return false
    const bundle = migrateSaveToV1({ shards: rawShards })
    for (const [key, value] of Object.entries(bundle.shards)) {
      const mainKey = `${NS}.${key}`
      const cur = localStorage.getItem(mainKey)
      if (cur !== null && isPlainObject(safeParse(cur))) continue
      // 主档坏/缺:能解析的备份优先于默认 '{}',否则迁移会把最后一份可退的档抹掉
      const bak = localStorage.getItem(mainKey + SHARD_BACKUP_SUFFIX)
      localStorage.setItem(mainKey, bak && isPlainObject(safeParse(bak)) ? bak : value)
    }
    // 顶层版本落位:写入一个独立 schema 标记分片(不被任何 store 消费,仅作版本凭据)
    localStorage.setItem(`${NS}.schema`, JSON.stringify({ version: SAVE_SCHEMA_VERSION }))
    return true
  } catch {
    return false
  }
}
