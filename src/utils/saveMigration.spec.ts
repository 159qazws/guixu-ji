import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { NS } from './storage'
import {
  SAVE_SCHEMA_VERSION, SAVE_SHARDS, migrateSaveToV1, migrateStoredSave
} from './saveMigration'

// 存档 v1.0 迁移(§20):只做「补齐 + 兜底 + 落版本号」,坏档绝不崩。
// 复用现网唯一持久化体系(guixu.* 分片),不另造第二套存档。

describe('存档 schema v1.0 迁移', () => {
  beforeEach(() => freshStores())

  it('合法分片一字不改,缺失分片补默认,version 落位 1.0.0', () => {
    const b = migrateSaveToV1({ shards: { player: '{"nick":"甲"}' } })
    expect(b.magic).toBe('guixu-save')
    expect(b.version).toBe(SAVE_SCHEMA_VERSION)
    expect(b.shards.player).toBe('{"nick":"甲"}')
    for (const s of SAVE_SHARDS) expect(typeof b.shards[s]).toBe('string')
  })

  it('坏 JSON / 非对象分片回落默认,不抛错', () => {
    const b = migrateSaveToV1({ shards: { player: 'not json', game: '[1,2]', resources: 42 } })
    expect(b.shards.player).toBe('{}')
    expect(b.shards.game).toBe('{}')
    expect(b.shards.resources).toBe('{}')
  })

  it('垃圾入参(非对象 / 数字 version)不崩,仍得完整 v1 包', () => {
    expect(migrateSaveToV1('junk').version).toBe(SAVE_SCHEMA_VERSION)
    expect(migrateSaveToV1(null).version).toBe(SAVE_SCHEMA_VERSION)
    expect(migrateSaveToV1({ version: 0.1, magic: 'guixu-save' }).version).toBe(SAVE_SCHEMA_VERSION)
  })

  it('migrateStoredSave:空档不凭空造档,返回 false', () => {
    expect(migrateStoredSave()).toBe(false)
  })

  it('migrateStoredSave:旧档缺分片补齐、坏分片兜底、版本落位', () => {
    localStorage.setItem(`${NS}.player`, '{"nick":"甲"}')
    localStorage.setItem(`${NS}.game`, 'broken')
    expect(migrateStoredSave()).toBe(true)
    expect(localStorage.getItem(`${NS}.player`)).toBe('{"nick":"甲"}') // 合法原样保留
    expect(localStorage.getItem(`${NS}.game`)).toBe('{}') // 坏档兜底
    expect(localStorage.getItem(`${NS}.world`)).toBe('{}') // 缺失补齐
    const schema = JSON.parse(localStorage.getItem(`${NS}.schema`) ?? '{}')
    expect(schema.version).toBe(SAVE_SCHEMA_VERSION)
  })
})
