import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { PETS } from '@/data/pets'
import { petObtainDifficulty, petPathsOf } from '@/data/petSource'

// 「灵兽要获取后才能随行」这条规则本身。
// 之前 PathView 把全部 20 只兽都直接摆了「随行」按钮 —— 拿到 3 品仙禽和拿到 1 品凡兽
// 一样容易,收服这件事根本不存在。这里把规则钉死。

describe('灵兽:未收服不可随行', () => {
  it('setPet 拒绝未收服的灵兽', () => {
    freshStores()
    const player = usePlayer()
    const target = PETS[0].id
    expect(player.ownsPet(target)).toBe(false)
    expect(player.setPet(target)).toBe(false)
    expect(player.petId).toBe('')
  })

  it('acquirePet 之后才可随行', () => {
    freshStores()
    const player = usePlayer()
    const target = PETS[0].id
    expect(player.acquirePet(target)).toBe(true)
    expect(player.ownsPet(target)).toBe(true)
    expect(player.setPet(target)).toBe(true)
    expect(player.petId).toBe(target)
  })

  it('重复收服不重复记账', () => {
    freshStores()
    const player = usePlayer()
    const target = PETS[0].id
    player.acquirePet(target)
    expect(player.acquirePet(target)).toBe(false)
    expect(player.ownedPetIds.filter((x) => x === target)).toHaveLength(1)
  })

  it('不存在的灵兽 id 一律拒绝', () => {
    freshStores()
    const player = usePlayer()
    expect(player.acquirePet('pet_not_real')).toBe(false)
    expect(player.ownsPet('pet_not_real')).toBe(false)
    expect(player.setPet('pet_not_real')).toBe(false)
  })

  it('遣返:传空串清空随行,但不算失去', () => {
    freshStores()
    const player = usePlayer()
    const target = PETS[0].id
    player.acquirePet(target)
    player.setPet(target)
    expect(player.setPet('')).toBe(true)
    expect(player.petId).toBe('')
    expect(player.ownsPet(target)).toBe(true)
  })
})

describe('灵兽:未收服不给加成', () => {
  it('画面/快照里那只兽的词条,在收服前不生效', () => {
    freshStores()
    const player = usePlayer()
    const target = PETS[0].id
    const before = player.finalStats.mods
    // 绕过 setPet 直接写 petId —— 模拟旧档残留或别处误写
    player.petId = target
    const after = player.finalStats.mods
    // 未收服 → petMods 返回空,面板不该因为这个 petId 变强
    expect(after.luck ?? 0).toBe(before.luck ?? 0)
    expect(after.dropRate ?? 0).toBe(before.dropRate ?? 0)
  })

  it('收服之后词条才并入面板', () => {
    freshStores()
    const player = usePlayer()
    const target = PETS.find((p) => (p.mods as Record<string, number>).luck)!.id
    player.acquirePet(target)
    player.setPet(target)
    const withPet = player.finalStats.mods.luck ?? 0
    player.setPet('')
    const without = player.finalStats.mods.luck ?? 0
    expect(withPet).toBeGreaterThan(without)
  })
})

describe('灵兽:存档自愈', () => {
  it('旧档里「未收服却已随行」的 petId 会被清掉', () => {
    freshStores()
    const player = usePlayer()
    // 模拟旧档:有 petId、没有 ownedPetIds
    player.petId = PETS[3].id
    player.ownedPetIds = []
    player.sanitize()
    expect(player.petId).toBe('')
  })

  it('已收服表里的假 id 与重复项被剔除', () => {
    freshStores()
    const player = usePlayer()
    player.ownedPetIds = [PETS[0].id, PETS[0].id, 'pet_ghost', PETS[1].id]
    player.sanitize()
    expect(player.ownedPetIds).toEqual([PETS[0].id, PETS[1].id])
  })

  it('ownedPetIds 不是数组时归一成空数组,不炸', () => {
    freshStores()
    const player = usePlayer()
    player.ownedPetIds = 'oops' as never
    player.sanitize()
    expect(Array.isArray(player.ownedPetIds)).toBe(true)
    expect(player.ownedPetIds).toEqual([])
  })
})

describe('灵兽:转世', () => {
  it('转世保留已收服,但清空随行', () => {
    freshStores()
    const player = usePlayer()
    const target = PETS[0].id
    player.acquirePet(target)
    player.setPet(target)
    player.rebirth({ roots: [{ element: 'wood', aptitude: 70 }], gradeName: '单灵根', growthMult: 1.4 })
    expect(player.ownedPetIds).toContain(target)
    expect(player.petId).toBe('')
  })
})

describe('灵兽:来路完整', () => {
  it('每一只都有来路与难度读数', () => {
    for (const p of PETS) {
      expect(petPathsOf(p.id).length, `${p.name} 无从取得`).toBeGreaterThan(0)
      const d = petObtainDifficulty(p)
      expect(d).toBeGreaterThan(0)
      expect(d).toBeLessThanOrEqual(6)
    }
  })
})
