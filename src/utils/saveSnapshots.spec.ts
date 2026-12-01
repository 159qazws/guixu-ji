import { describe, expect, it } from 'vitest'
import type { SaveBundleV1 } from './saveMigration'
import { SAVE_SCHEMA_VERSION } from './saveMigration'
import { checksumShards } from './saveChecksum'
import {
  SNAPSHOT_SLOTS, clearSnapshots, hasLocalSave, listSnapshots, maybeAutoSnapshot,
  readSnapshot, writeSnapshot
} from './saveSnapshots'

// F-31 三重快照:三槽位轮换、同日去重、版本变更优先、空档不写、毁档清理。
// 回滚链路(applyImportPayload)在 save.spec / 设置页手工验收,这里只保证快照本身可靠。

function bundle(extra: Record<string, string> = {}): SaveBundleV1 {
  const shards = { player: '{"name":"甲"}', game: '{}', resources: '{}', ...extra }
  return {
    magic: 'guixu-save',
    version: SAVE_SCHEMA_VERSION,
    savedAt: 1_700_000_000_000,
    shards,
    checksum: checksumShards(shards)
  }
}

function clearAll() {
  localStorage.clear()
}

const T0 = new Date(2026, 0, 1, 12, 0, 0).getTime()

describe('saveSnapshots', () => {
  it('写入后可读:槽位/原因/校验和/分片数与包一致', () => {
    clearAll()
    const s = writeSnapshot(bundle(), 'manual', T0)
    expect(s).not.toBeNull()
    expect(s!.slot).toBe(1)
    expect(s!.reason).toBe('manual')
    expect(s!.checksum).toBe(checksumShards(bundle().shards))
    expect(s!.shardCount).toBe(3)
    expect(readSnapshot(1)?.bundle.shards.player).toBe('{"name":"甲"}')
  })

  it('最多三份:第四份覆盖最旧,其余依次保留', () => {
    clearAll()
    writeSnapshot(bundle(), 'manual', T0)
    writeSnapshot(bundle(), 'manual', T0 + 1000)
    writeSnapshot(bundle(), 'manual', T0 + 2000)
    writeSnapshot(bundle(), 'manual', T0 + 3000)
    const list = listSnapshots()
    expect(list).toHaveLength(SNAPSHOT_SLOTS)
    expect(list.map((s) => s.at)).toEqual([T0 + 3000, T0 + 2000, T0 + 1000])
    expect(list.some((s) => s.at === T0)).toBe(false)
  })

  it('空包不写:新号还没有进度时不制造假快照', () => {
    clearAll()
    expect(writeSnapshot({ ...bundle(), shards: {} }, 'boot', T0)).toBeNull()
    expect(listSnapshots()).toHaveLength(0)
  })

  it('启动快照同日去重,隔日再留一份', () => {
    clearAll()
    expect(maybeAutoSnapshot(bundle(), '1.0.0', T0)?.reason).toBe('boot')
    expect(maybeAutoSnapshot(bundle(), '1.0.0', T0 + 60 * 60 * 1000)).toBeNull()
    const nextDay = T0 + 24 * 60 * 60 * 1000
    expect(maybeAutoSnapshot(bundle(), '1.0.0', nextDay)?.reason).toBe('boot')
  })

  it('版本变化:即使当天已留过,也补一份「版本更新前」', () => {
    clearAll()
    maybeAutoSnapshot(bundle(), '1.0.0', T0)
    const s = maybeAutoSnapshot(bundle(), '2.0.0', T0 + 60 * 60 * 1000)
    expect(s?.reason).toBe('version')
    expect(s?.version).toBe('2.0.0')
  })

  it('坏包不写:magic 不对直接拒绝', () => {
    clearAll()
    expect(writeSnapshot({ ...bundle(), magic: 'other' as never }, 'manual', T0)).toBeNull()
    expect(listSnapshots()).toHaveLength(0)
  })

  it('损坏的快照文件读不出,但不影响其他槽位', () => {
    clearAll()
    writeSnapshot(bundle(), 'manual', T0)
    writeSnapshot(bundle(), 'manual', T0 + 1000)
    localStorage.setItem('guixu-snapshot:2', '{"at":')
    expect(listSnapshots()).toHaveLength(1)
  })

  it('clearSnapshots 只清快照键,不动 guixu.* 主档', () => {
    clearAll()
    localStorage.setItem('guixu.player', '{"name":"甲"}')
    writeSnapshot(bundle(), 'manual', T0)
    clearSnapshots()
    expect(localStorage.getItem('guixu.player')).toBe('{"name":"甲"}')
    expect(listSnapshots()).toHaveLength(0)
  })

  it('hasLocalSave:有 player/game 才算有档', () => {
    clearAll()
    expect(hasLocalSave()).toBe(false)
    localStorage.setItem('guixu.game', '{}')
    expect(hasLocalSave()).toBe(true)
  })
})
