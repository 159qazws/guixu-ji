import { describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type { EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { guixuPersist } from '@/utils/persistPlugin'
import { flushSaveWrites } from '@/utils/storage'
import { setsForTier } from '@/data/setBonuses'
import { HUNYUAN_CRYSTAL_ID } from '@/data/sign'
import { useInventory } from './inventory'

// 装备持久化(需求 §8):品质、境界归属、签名内容与等级、强化等级、打孔数量、
// 已镶嵌宝石、套装关联标识 —— 全部完整落盘;存/读档往返无丢失、无错乱,
// 坏档经 sanitize 自愈(旧档零迁移)。

const KEY = 'guixu.inventory'

/** 不吐 localStorage,单纯重建一组带持久化插件的 store(即「重进游戏」) */
function rehydrate() {
  const pinia = createPinia()
  createApp({}).use(pinia)
  pinia.use(guixuPersist)
  setActivePinia(pinia)
}

function gear(over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid: 'p1', templateId: 'weapon_t5', qualityRank: 5,
    attack: 100, defense: 100, maxHp: 1000, speed: 0, affixes: [], createdAt: 0,
    tier: 5, holes: 2, sockets: ['gem_atk_lvl1', null],
    sign: { text: '归墟', level: 4 },
    setId: setsForTier(5)[0].id, ...over
  }
}

describe('装备持久化:新字段存读档', () => {
  it('qualityRank/tier/setId/holes/sockets/sign 全部落盘', async () => {
    freshStores()
    const inv = useInventory()
    inv.acquire(gear({
      sign: {
        text: '归墟',
        level: 4,
        inscription: { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }
      }
    }))
    await nextTick()
    expect(flushSaveWrites()).toBe(true)

    const raw = localStorage.getItem(KEY)
    expect(raw).toBeTruthy()
    const s = JSON.parse(raw!).items[0]
    expect(s.qualityRank).toBe(5)
    expect(s.tier).toBe(5)
    expect(s.setId).toBe(gear().setId)
    expect(s.holes).toBe(2)
    expect(s.sockets).toEqual(['gem_atk_lvl1', null])
    expect(s.sign).toEqual({
      text: '归墟',
      level: 4,
      inscription: { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }
    })
  })

  it('重进游戏后 sanitize 原样保留(读档往返)', async () => {
    freshStores()
    const inv = useInventory()
    inv.acquire(gear({
      sign: {
        text: '归墟',
        level: 4,
        inscription: { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }
      }
    }))
    await nextTick()
    flushSaveWrites()

    rehydrate()
    const inv2 = useInventory()
    inv2.sanitize()
    const it = inv2.items.find((i) => i.uid === 'p1')!
    expect(it).toBeDefined()
    expect(it.qualityRank).toBe(5)
    expect(it.tier).toBe(5)
    expect(it.setId).toBe(gear().setId)
    expect(it.holes).toBe(2)
    expect(it.sockets).toEqual(['gem_atk_lvl1', null])
    expect(it.sign).toEqual({
      text: '归墟',
      level: 4,
      inscription: { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }
    })
  })

  it('坏档自愈:坏 setId / 越界签名等级 / 越界孔在重进时被清洗', async () => {
    freshStores()
    const inv = useInventory()
    inv.acquire(gear({
      uid: 'bad', setId: 'set_bogus',
      sign: { text: 'x', level: 999, inscription: { regionId: 'r_qingyun', materialId: HUNYUAN_CRYSTAL_ID } },
      holes: 99, sockets: ['gem_evil_lvl1', 'gem_atk_lvl1']
    }))
    await nextTick()
    flushSaveWrites()

    rehydrate()
    const inv2 = useInventory()
    inv2.sanitize()
    const it = inv2.items.find((i) => i.uid === 'bad')!
    expect(it).toBeDefined()
    expect(it.setId).toBeUndefined()          // 不注册的印记被抹
    expect(it.sign!.level).toBe(30)           // 夹回 SIGN_MAX_LEVEL
    expect(it.sign!.inscription).toBeUndefined() // 非签名门土贡的器铭被丢
    expect(it.holes).toBe(5)                  // rank5 孔上限 5
    expect(it.sockets!.length).toBe(5)        // 槽长按孔数重排
    expect(it.sockets![0]).toBeNull()         // 坏宝石 id 回落空孔
    expect(it.sockets![1]).toBe('gem_atk_lvl1') // 合法宝石保留
  })
})
