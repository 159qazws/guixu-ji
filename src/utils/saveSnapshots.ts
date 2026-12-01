import { NS } from './storage'
import type { SaveBundleV1 } from './saveMigration'
import { checksumShards } from './saveChecksum'
import { APP_VERSION } from '@/data/about'

// F-31 本地三重快照:只写本机,不走任何联网通道。
//
// 为什么要单独一套键:
//   · 键前缀是 `guixu-snapshot:`,不是 `guixu.`,所以不会被 buildExportPayload 收进导出包、
//     不会被 saveMigration 当坏分片归一化、也不会被「毁档」误删后再被快照救回来。
//   · 每份快照是完整 SaveBundleV1 + 元信息,损坏时最多丢一份,不会连累主档。
//   · 最多 3 份,写第 4 份时覆盖最旧的一份;写入配额失败时先删最旧再重试一次。
//
// 快照不是「第二套存档」:它只用于回滚,运行期仍然只读写 guixu.* 分片。

export const SNAPSHOT_PREFIX = 'guixu-snapshot:'
export const SNAPSHOT_SLOTS = 3

export type SnapshotReason = 'boot' | 'version' | 'manual' | 'pre-import' | 'pre-restore' | 'pre-upload'

export interface SaveSnapshot {
  slot: number
  at: number
  reason: SnapshotReason
  version: string
  checksum: string
  bytes: number
  shardCount: number
  bundle: SaveBundleV1
}

const REASON_LABELS: Record<SnapshotReason, string> = {
  boot: '启动',
  version: '版本更新前',
  manual: '手动',
  'pre-import': '导入前',
  'pre-restore': '回滚前',
  'pre-upload': '上传前'
}

export function snapshotReasonText(reason: SnapshotReason): string {
  return REASON_LABELS[reason] ?? reason
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function utf8Bytes(text: string): number {
  try {
    return new TextEncoder().encode(text).length
  } catch {
    return text.length
  }
}

function slotKey(slot: number): string {
  return `${SNAPSHOT_PREFIX}${slot}`
}

function readSlot(slot: number): SaveSnapshot | null {
  try {
    const raw = localStorage.getItem(slotKey(slot))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isPlainObject(parsed)) return null
    const bundle = parsed.bundle
    if (!isPlainObject(bundle) || bundle.magic !== 'guixu-save' || !isPlainObject(bundle.shards)) return null
    if (typeof parsed.at !== 'number' || !Number.isFinite(parsed.at)) return null
    return {
      slot,
      at: parsed.at,
      reason: (typeof parsed.reason === 'string' ? parsed.reason : 'manual') as SnapshotReason,
      version: typeof parsed.version === 'string' ? parsed.version : 'unknown',
      checksum: typeof parsed.checksum === 'string' ? parsed.checksum : '',
      bytes: typeof parsed.bytes === 'number' ? parsed.bytes : 0,
      shardCount: typeof parsed.shardCount === 'number' ? parsed.shardCount : Object.keys(bundle.shards).length,
      bundle: bundle as unknown as SaveBundleV1
    }
  } catch {
    return null
  }
}

/** 当前所有可读快照,按时间从新到旧 */
export function listSnapshots(): SaveSnapshot[] {
  const out: SaveSnapshot[] = []
  for (let slot = 1; slot <= SNAPSHOT_SLOTS; slot++) {
    const s = readSlot(slot)
    if (s) out.push(s)
  }
  return out.sort((a, b) => b.at - a.at)
}

export function readSnapshot(slot: number): SaveSnapshot | null {
  if (slot < 1 || slot > SNAPSHOT_SLOTS) return null
  return readSlot(slot)
}

/**
 * 写一份快照。空包(新号还没落过盘)直接跳过,避免把「默认空档」当成可回滚进度。
 * 返回写入的快照;配额不足且重试仍失败时返回 null,绝不抛错。
 */
export function writeSnapshot(
  bundle: SaveBundleV1, reason: SnapshotReason, now = Date.now(), version = APP_VERSION
): SaveSnapshot | null {
  if (!bundle || bundle.magic !== 'guixu-save' || !isPlainObject(bundle.shards)) return null
  const keys = Object.keys(bundle.shards)
  if (keys.length === 0) return null

  const snapshot: SaveSnapshot = {
    slot: 0,
    at: now,
    reason,
    version,
    checksum: typeof bundle.checksum === 'string' ? bundle.checksum : checksumShards(bundle.shards),
    bytes: 0,
    shardCount: keys.length,
    bundle
  }

  const pickSlot = (): number => {
    const list = listSnapshots()
    const used = new Set(list.map((s) => s.slot))
    for (let i = 1; i <= SNAPSHOT_SLOTS; i++) if (!used.has(i)) return i
    return list.reduce((oldest, s) => (s.at < oldest.at ? s : oldest), list[0]).slot
  }

  let slot = pickSlot()
  snapshot.slot = slot
  const raw = JSON.stringify(snapshot)
  snapshot.bytes = utf8Bytes(raw)

  const commit = (target: number): boolean => {
    try {
      localStorage.setItem(slotKey(target), JSON.stringify(snapshot))
      return true
    } catch {
      return false
    }
  }

  if (commit(slot)) return snapshot
  // 配额满:删最旧一份再试一次;仍失败就放弃快照,不能影响主档写入。
  const oldest = listSnapshots().sort((a, b) => a.at - b.at)[0]
  if (oldest) {
    try { localStorage.removeItem(slotKey(oldest.slot)) } catch { /* ignore */ }
    slot = oldest.slot
    snapshot.slot = slot
    if (commit(slot)) return snapshot
  }
  return null
}

/**
 * 启动快照策略:当天已留过启动/版本快照就跳过;版本变了则无条件留一份。
 * 返回新快照或 null(跳过/空包/配额失败)。
 */
export function maybeAutoSnapshot(
  bundle: SaveBundleV1, version = APP_VERSION, now = Date.now()
): SaveSnapshot | null {
  if (!bundle || Object.keys(bundle.shards ?? {}).length === 0) return null
  const auto = listSnapshots().filter((s) => s.reason === 'boot' || s.reason === 'version')
  const latest = auto[0] ?? null

  if (latest && latest.version !== version) {
    return writeSnapshot(bundle, 'version', now, version)
  }
  if (latest && dayKey(latest.at) === dayKey(now)) return null
  return writeSnapshot(bundle, 'boot', now, version)
}

function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** 清空本地快照(毁档时用:毁档后不该还能把旧进度捞回来) */
export function clearSnapshots(): void {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(SNAPSHOT_PREFIX)) keys.push(k)
  }
  for (const k of keys) {
    try { localStorage.removeItem(k) } catch { /* ignore */ }
  }
}

/** 是否有任何本机进度(用于启动快照的空档判断) */
export function hasLocalSave(): boolean {
  try {
    return !!localStorage.getItem(`${NS}.game`) || !!localStorage.getItem(`${NS}.player`)
  } catch {
    return false
  }
}
