import { SAVE_SCHEMA_VERSION, SAVE_SHARDS, type SaveBundleV1 } from '@/utils/saveMigration'
import { checksumShards } from '@/utils/saveChecksum'

// F-31 存档体检:只读、纯函数、不碰 localStorage。
// 输入永远是一份 SaveBundle(导出包同构),输出问题列表 + 摘要;
// 设置页负责把本机分片打包后喂进来,导入流程也可以复用同一套判定。
//
// 边界:这里只判断「档能不能安全载入 / 有没有明显结构损坏」,
// 不校验玩法数值是否合理(那是数据审计的活),不做修复(修复仍走 migrateSaveToV1)。

export type SaveIssueLevel = 'error' | 'warn' | 'info'

export interface SaveIssue {
  level: SaveIssueLevel
  code: string
  /** 出问题的分片名;顶层问题(版本/校验和)为空 */
  shard?: string
  message: string
}

export interface SaveCheckupReport {
  checkedAt: number
  /** 没有任何 error 即视为可载入 */
  ok: boolean
  shardCount: number
  /** 分片 JSON 的 UTF-8 估算体积(导出文件会比它略大) */
  totalBytes: number
  checksum: string
  storedChecksum: string | null
  /** null = 旧档没有校验和,未做比对 */
  checksumOk: boolean | null
  issues: SaveIssue[]
}

/** 缺了就会丢核心进度的分片:迁移会补 '{}',但那等于回档到建店默认值 */
const CORE_SHARDS = new Set(['player', 'game', 'resources', 'inventory', 'settings'])
const SHARD_NAME_RE = /^[a-z0-9_-]+$/
const BYTES_WARN = 1_500_000
const BYTES_ERROR = 4_000_000
const ONE_DAY = 86_400_000

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function utf8Bytes(text: string): number {
  try {
    return new TextEncoder().encode(text).length
  } catch {
    // 极老环境没有 TextEncoder:退回按字符数估算(含中文会略偏小,只用于阈值提示)
    return text.length
  }
}

export function checkupSaveBundle(bundle: SaveBundleV1, now = Date.now()): SaveCheckupReport {
  const issues: SaveIssue[] = []
  const push = (level: SaveIssueLevel, code: string, message: string, shard?: string) => {
    issues.push({ level, code, message, ...(shard ? { shard } : {}) })
  }

  if (!bundle || typeof bundle !== 'object' || bundle.magic !== 'guixu-save') {
    push('error', 'magic', '不是归墟纪的存档(缺少 guixu-save 标记)')
  }
  if (bundle?.version !== SAVE_SCHEMA_VERSION) {
    push('warn', 'version', `版本为「${String(bundle?.version ?? '缺失')}」,当前为 ${SAVE_SCHEMA_VERSION};导入时会自动迁移`)
  }
  if (!Number.isFinite(bundle?.savedAt) || (bundle?.savedAt ?? 0) <= 0) {
    push('error', 'savedAt', '存档时间缺失或非法')
  } else if (bundle.savedAt > now + 3_600_000) {
    push('warn', 'savedAt-future', '存档时间在未来,设备时钟可能不准')
  } else if (bundle.savedAt < now - 365 * ONE_DAY) {
    push('info', 'savedAt-old', '存档已超过一年未更新')
  }

  const shards = isPlainObject(bundle?.shards) ? bundle.shards : null
  if (!shards) {
    push('error', 'shards', '分片表缺失或不是对象')
  }

  let totalBytes = 0
  let shardCount = 0
  const seen = new Set<string>()

  if (shards) {
    for (const [key, raw] of Object.entries(shards)) {
      if (key === 'schema') continue // 版本凭据,不参与进度
      shardCount += 1
      seen.add(key)

      if (key.endsWith('.bak')) {
        push('error', 'bak-in-bundle', '备份分片不应出现在存档包里', key)
        continue
      }
      if (!SHARD_NAME_RE.test(key)) {
        push('warn', 'shard-name', '分片名含异常字符,可能来自手改档', key)
      }
      if (typeof raw !== 'string') {
        push('error', 'shard-type', '分片内容不是字符串', key)
        continue
      }
      if (raw.trim() === '') {
        push('error', 'shard-empty', '分片内容为空', key)
        continue
      }
      totalBytes += utf8Bytes(raw)
      let parsed: unknown
      try {
        parsed = JSON.parse(raw)
      } catch {
        push('error', 'shard-json', '分片不是合法 JSON,载入时会被建店默认值覆盖', key)
        continue
      }
      if (!isPlainObject(parsed)) {
        push('error', 'shard-shape', '分片解析后不是对象,载入时会被跳过', key)
      }
    }

    for (const key of SAVE_SHARDS) {
      if (seen.has(key)) continue
      push(
        CORE_SHARDS.has(key) ? 'error' : 'warn',
        'shard-missing',
        CORE_SHARDS.has(key) ? '核心分片缺失,载入后会回到建店默认值' : '分片缺失,导入时补空对象',
        key
      )
    }
    for (const key of seen) {
      if (!SAVE_SHARDS.includes(key)) {
        push('info', 'shard-unknown', '不在当前分片清单里(可能是新版本或模组数据)', key)
      }
    }
    if (shardCount === 0) push('error', 'shards-empty', '存档包里没有任何分片')
  }

  if (totalBytes > BYTES_ERROR) {
    push('error', 'bytes', `分片约 ${Math.round(totalBytes / 1024)} KB,已接近浏览器 5 MB 配额,写入可能失败`)
  } else if (totalBytes > BYTES_WARN) {
    push('warn', 'bytes', `分片约 ${Math.round(totalBytes / 1024)} KB,建议留意存储占用`)
  }

  const checksum = checksumShards(isPlainObject(bundle?.shards) ? (bundle.shards as Record<string, string>) : {})
  const storedChecksum = typeof bundle?.checksum === 'string' ? bundle.checksum : null
  let checksumOk: boolean | null = null
  if (storedChecksum === null) {
    push('info', 'checksum-absent', '这份档没有校验和(旧版导出),无法比对完整性')
  } else {
    checksumOk = storedChecksum === checksum
    if (!checksumOk) push('error', 'checksum', '校验和不符:文件可能传输损坏或被手改过')
  }

  return {
    checkedAt: now,
    ok: !issues.some((i) => i.level === 'error'),
    shardCount,
    totalBytes,
    checksum,
    storedChecksum,
    checksumOk,
    issues
  }
}
