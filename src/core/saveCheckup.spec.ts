import { describe, expect, it } from 'vitest'
import type { SaveBundleV1 } from '@/utils/saveMigration'
import { SAVE_SCHEMA_VERSION, SAVE_SHARDS } from '@/utils/saveMigration'
import { checksumShards, canonicalShards } from '@/utils/saveChecksum'
import { checkupSaveBundle } from './saveCheckup'

// F-31 存档体检:纯函数,不依赖 localStorage / Pinia。
// 测的是「坏档能不能被识别」,以及「正常档不会被吓出假警报」。

function shards(extra: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of SAVE_SHARDS) out[k] = k === 'player' ? JSON.stringify({ name: '无名散修', major: 0 }) : '{}'
  return { ...out, ...extra }
}

function bundle(patch: Partial<SaveBundleV1> = {}): SaveBundleV1 {
  const s = patch.shards ?? shards()
  return {
    magic: 'guixu-save',
    version: SAVE_SCHEMA_VERSION,
    savedAt: Date.now(),
    shards: s,
    checksum: checksumShards(s),
    ...patch
  }
}

describe('saveCheckup', () => {
  it('健康档:可载入、校验和一致、无 error', () => {
    const r = checkupSaveBundle(bundle())
    expect(r.ok).toBe(true)
    expect(r.checksumOk).toBe(true)
    expect(r.checksum).toBe(r.storedChecksum)
    expect(r.issues.some((i) => i.level === 'error')).toBe(false)
    expect(r.shardCount).toBe(SAVE_SHARDS.length)
  })

  it('坏 JSON 分片:报 error,不可静默载入', () => {
    const r = checkupSaveBundle(bundle({ shards: shards({ player: '{"name":' }) }))
    expect(r.ok).toBe(false)
    expect(r.issues).toContainEqual(expect.objectContaining({ level: 'error', code: 'shard-json', shard: 'player' }))
  })

  it('分片不是对象:报 error', () => {
    const r = checkupSaveBundle(bundle({ shards: shards({ resources: '[1,2,3]' }) }))
    expect(r.ok).toBe(false)
    expect(r.issues).toContainEqual(expect.objectContaining({ code: 'shard-shape', shard: 'resources' }))
  })

  it('核心分片缺失:error;非核心缺失:warn', () => {
    const s = shards()
    delete s.inventory
    delete s.mail
    const r = checkupSaveBundle(bundle({ shards: s, checksum: checksumShards(s) }))
    expect(r.ok).toBe(false)
    expect(r.issues).toContainEqual(expect.objectContaining({ level: 'error', code: 'shard-missing', shard: 'inventory' }))
    expect(r.issues).toContainEqual(expect.objectContaining({ level: 'warn', code: 'shard-missing', shard: 'mail' }))
  })

  it('校验和不符:error(手改/传输损坏)', () => {
    const r = checkupSaveBundle(bundle({ checksum: 'fnv1a-00000000' }))
    expect(r.ok).toBe(false)
    expect(r.checksumOk).toBe(false)
    expect(r.issues).toContainEqual(expect.objectContaining({ code: 'checksum', level: 'error' }))
  })

  it('旧档无校验和:不阻断,只记 info,checksumOk=null', () => {
    const b = bundle()
    delete b.checksum
    const r = checkupSaveBundle(b)
    expect(r.ok).toBe(true)
    expect(r.checksumOk).toBeNull()
    expect(r.issues).toContainEqual(expect.objectContaining({ code: 'checksum-absent', level: 'info' }))
  })

  it('备份分片混进包:error', () => {
    const r = checkupSaveBundle(bundle({ shards: shards({ 'player.bak': '{}' }) }))
    expect(r.ok).toBe(false)
    expect(r.issues).toContainEqual(expect.objectContaining({ code: 'bak-in-bundle', shard: 'player.bak' }))
  })

  it('magic 不对:error', () => {
    const r = checkupSaveBundle(bundle({ magic: 'other' as never }))
    expect(r.ok).toBe(false)
    expect(r.issues).toContainEqual(expect.objectContaining({ code: 'magic', level: 'error' }))
  })

  it('未知分片只记 info,不阻断', () => {
    const s = shards({ mod_extra: '{}' })
    const r = checkupSaveBundle(bundle({ shards: s, checksum: checksumShards(s) }))
    expect(r.ok).toBe(true)
    expect(r.issues).toContainEqual(expect.objectContaining({ code: 'shard-unknown', shard: 'mod_extra', level: 'info' }))
  })
})

describe('saveChecksum', () => {
  it('同内容同摘要,键顺序不影响', () => {
    const a = { b: '2', a: '1' }
    const b = { a: '1', b: '2' }
    expect(checksumShards(a)).toBe(checksumShards(b))
    expect(canonicalShards(a)).toBe(canonicalShards(b))
  })

  it('内容变一个字符,摘要就变', () => {
    expect(checksumShards({ player: '{"name":"甲"}' })).not.toBe(checksumShards({ player: '{"name":"乙"}' }))
  })

  it('格式固定为 fnv1a-8 位十六进制', () => {
    expect(checksumShards({})).toMatch(/^fnv1a-[0-9a-f]{8}$/)
  })
})
