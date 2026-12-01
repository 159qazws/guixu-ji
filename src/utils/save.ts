import { NS, SHARD_BACKUP_SUFFIX, discardPendingWrites, flushSaveWrites } from './storage'
import { SAVE_SCHEMA_VERSION, migrateSaveToV1, type SaveBundleV1 } from './saveMigration'
import { checksumShards, isChecksummableShards } from './saveChecksum'
import { clearSnapshots, writeSnapshot } from './saveSnapshots'

// 存档导出/导入:把所有 guixu.* 分片打包成一份 JSON。
// 导入前校验 magic + 校验和 + 版本,并先备份旧档 —— 覆盖存档是不可逆操作,保守到啰嗦为止。
//
// v1.0(§20):顶层 version 为 '1.0.0';旧档(数字版本 / 缺分片 / 坏分片)在导入时
// 统一走 migrateSaveToV1 迁移补齐,坏档兜底不崩。

export type SaveBundle = SaveBundleV1

export function buildExportPayload(): SaveBundle {
  const shards: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    // 滚动备份是「上一版主档」,不该混进导出包(否则导入时会把旧进度当分片带回来)
    // schema 只是版本凭据,不是游戏数据;迁移也会把它过滤掉,这里就不带走。
    if (
      key?.startsWith(`${NS}.`) &&
      key !== `${NS}.schema` &&
      !key.endsWith(SHARD_BACKUP_SUFFIX)
    ) {
      shards[key.slice(NS.length + 1)] = localStorage.getItem(key) ?? ''
    }
  }
  return {
    magic: 'guixu-save',
    version: SAVE_SCHEMA_VERSION,
    savedAt: Date.now(),
    shards,
    checksum: checksumShards(shards)
  }
}

export function validateImportPayload(raw: unknown): SaveBundle | string {
  const b = raw as { magic?: unknown; checksum?: unknown; shards?: unknown }
  if (!b || typeof b !== 'object' || Array.isArray(b) || b.magic !== 'guixu-save') return '不是归墟纪的存档'
  // 有校验和就先验完整性,再迁移;旧档/手写档没有 checksum 时跳过(不阻断)。
  if (b.checksum !== undefined) {
    if (typeof b.checksum !== 'string') return '存档校验和字段格式不对'
    if (!isChecksummableShards(b.shards)) return '存档分片结构不对,无法校验'
    if (checksumShards(b.shards) !== b.checksum) {
      return '存档校验和不符:文件可能传输损坏或被手改过。为免覆盖现有进度,已拒绝导入'
    }
  }
  // 校验通过即迁移:旧档补 v1.0 缺失分片、结构不符兜底、version 落位 '1.0.0'
  return migrateSaveToV1(raw)
}

export function applyImportPayload(b: SaveBundle): { ok: boolean; reason: string } {
  // 覆盖前先落盘 + 留一份「导入前」快照:导入本身不可逆,快照是唯一能撤的那一步。
  // 快照失败不影响导入(配额满时宁可少一份保险,也不能让导入直接不可用)。
  try {
    flushSaveWrites()
    writeSnapshot(buildExportPayload(), 'pre-import')
  } catch { /* 快照只是保险,不挡主流程 */ }
  discardPendingWrites() // 先清掉待写队列,免得旧状态把新导入的档盖回去
  for (const [shard, raw] of Object.entries(b.shards)) {
    if (typeof raw !== 'string' || shard.endsWith(SHARD_BACKUP_SUFFIX)) continue
    try {
      localStorage.setItem(`${NS}.${shard}`, raw)
    } catch {
      return { ok: false, reason: '写入失败:存储空间不足或处于隐私模式' }
    }
  }
  // 导入成功:旧备份是导入前的进度,留着会在新档损坏时把人退回到导入前,清掉等下次落盘重建
  const staleBackups: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(`${NS}.`) && key.endsWith(SHARD_BACKUP_SUFFIX)) staleBackups.push(key)
  }
  for (const k of staleBackups) localStorage.removeItem(k)
  return { ok: true, reason: '' }
}

export function wipeAll(): void {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(`${NS}.`)) keys.push(key)
  }
  for (const k of keys) localStorage.removeItem(k)
  // 毁档不可回天:快照也一并清掉,否则「已毁的档」还能被一键捞回来,承诺就自相矛盾了。
  clearSnapshots()
}
