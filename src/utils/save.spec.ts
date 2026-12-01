import { describe, expect, it } from 'vitest'
import { checksumShards } from './saveChecksum'
import { applyImportPayload, buildExportPayload, validateImportPayload, wipeAll } from './save'
import { freshStores } from './test-setup'
import { listSnapshots, writeSnapshot } from './saveSnapshots'

// 导入闸门:有校验和就必须一致;旧档没有校验和仍可迁移。
// 落盘行为通过 buildExportPayload 的键筛选间接验证 —— 不碰 store,只看 localStorage 的键。

describe('applyImportPayload 快照保险', () => {
  it('导入前自动留一份「导入前」快照,内容是旧档', () => {
    freshStores()
    localStorage.setItem('guixu.player', '{"name":"旧"}')
    const next = { magic: 'guixu-save' as const, version: '1.0.0', savedAt: Date.now(), shards: { player: '{"name":"新"}' } }
    const r = applyImportPayload({ ...next, checksum: checksumShards(next.shards) })
    expect(r.ok).toBe(true)
    expect(localStorage.getItem('guixu.player')).toBe('{"name":"新"}')
    const pre = listSnapshots().find((s) => s.reason === 'pre-import')
    expect(pre?.bundle.shards.player).toBe('{"name":"旧"}')
  })

  it('毁档同时清空本地快照,不给「已毁档」留后门', () => {
    freshStores()
    localStorage.setItem('guixu.player', '{"name":"甲"}')
    writeSnapshot(buildExportPayload(), 'manual')
    expect(listSnapshots().length).toBeGreaterThan(0)
    wipeAll()
    expect(listSnapshots()).toHaveLength(0)
    expect(localStorage.getItem('guixu.player')).toBeNull()
  })
})

describe('buildExportPayload', () => {
  it('只收 guixu.* 主分片:排除 schema 与 .bak,并写入校验和', () => {
    freshStores()
    localStorage.setItem('guixu.player', '{"name":"甲"}')
    localStorage.setItem('guixu.game', '{}')
    localStorage.setItem('guixu.schema', '{"version":"1.0.0"}')
    localStorage.setItem('guixu.player.bak', '{"name":"旧"}')
    const b = buildExportPayload()
    expect(Object.keys(b.shards).sort()).toEqual(['game', 'player'])
    expect(b.shards.player).toBe('{"name":"甲"}')
    expect(b.checksum).toBe(checksumShards(b.shards))
  })
})

// 导入闸门:有校验和就必须一致;旧档没有校验和仍可迁移。
// 这里不碰 localStorage —— buildExportPayload/applyImportPayload 的落盘行为另有集成测试覆盖。

describe('validateImportPayload 校验和', () => {
  it('校验和一致:迁移并补齐分片', () => {
    const shards = { player: '{"name":"甲"}' }
    const r = validateImportPayload({
      magic: 'guixu-save',
      version: '1.0.0',
      savedAt: Date.now(),
      shards,
      checksum: checksumShards(shards)
    })
    expect(typeof r).toBe('object')
    if (typeof r === 'string') throw new Error(r)
    expect(r.shards.player).toBe('{"name":"甲"}')
    expect(r.version).toBe('1.0.0')
  })

  it('校验和不符:拒绝导入,不返回存档对象', () => {
    const r = validateImportPayload({
      magic: 'guixu-save',
      shards: { player: '{"name":"甲"}' },
      checksum: 'fnv1a-deadbeef'
    })
    expect(typeof r).toBe('string')
    expect(r as string).toContain('校验和不符')
  })

  it('旧档没有 checksum:照旧迁移', () => {
    const r = validateImportPayload({ magic: 'guixu-save', shards: { player: '{}' } })
    expect(typeof r).toBe('object')
  })

  it('checksum 类型不对:拒绝', () => {
    const r = validateImportPayload({ magic: 'guixu-save', shards: {}, checksum: 123 })
    expect(r).toBe('存档校验和字段格式不对')
  })

  it('分片值不是字符串:无法校验,拒绝', () => {
    const r = validateImportPayload({ magic: 'guixu-save', shards: { player: 1 }, checksum: 'fnv1a-00000000' })
    expect(typeof r).toBe('string')
  })
})
