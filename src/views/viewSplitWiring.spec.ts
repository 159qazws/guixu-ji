import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 拆分后的接线守卫(2026-10-26)。
 *
 * `CultivationView` / `PathView` 拆成外壳 + 子组件之后,有一类事故是**拆了但没接**:
 * 子组件写好了、外壳却忘了挂上去,或者挂上去了但页签分支漏了一个 ——
 * 类型检查过得去(组件是合法的),全量测试也可能全绿(没人渲染整页),
 * 玩家看到的结果却是「某个页签一片空白」。这组守卫就盯这一处。
 *
 * 只断言「外壳确实引用了每一个子组件」,不重复断言子组件内部(那些各有自己的 spec)。
 */

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8')

/** 修炼页:外壳必须把每一块都挂上 */
const CULTIVATION_PARTS = [
  ['RealmHero', 'views/cultivation/RealmHero.vue'],
  ['CultivationProgressCard', 'views/cultivation/CultivationProgressCard.vue'],
  ['BreakthroughCard', 'views/cultivation/BreakthroughCard.vue'],
  ['StatusPillCard', 'views/cultivation/StatusPillCard.vue'],
  ['StudyCard', 'views/cultivation/StudyCard.vue'],
  ['PillDetailDialog', 'views/cultivation/PillDetailDialog.vue']
] as const

/** 人生页:六个页签 + 一份共用剧情浮层,缺一个就有一屏是空的 */
const PATH_PARTS = [
  ['LifeThemePanel', 'views/path/LifeThemePanel.vue'],
  ['LifeTrialPanel', 'views/path/LifeTrialPanel.vue'],
  ['MentorPanel', 'views/path/MentorPanel.vue'],
  ['PetPanel', 'views/path/PetPanel.vue'],
  ['DaoistPanel', 'views/path/DaoistPanel.vue'],
  ['FriendPanel', 'views/path/FriendPanel.vue'],
  ['LoreModal', 'views/path/LoreModal.vue']
] as const

describe('拆分后外壳必须挂全子组件(漏挂 = 那一块页面消失)', () => {
  it.each(CULTIVATION_PARTS)('CultivationView 引用了并渲染了 %s', (name, file) => {
    const shell = read('src/views/CultivationView.vue')
    expect(shell).toContain(`from './${file.replace(/^views\//, '')}'`)
    expect(shell).toMatch(new RegExp(`<${name}[\\s/>]`))
  })

  it.each(PATH_PARTS)('PathView 引用了并渲染了 %s', (name, file) => {
    const shell = read('src/views/PathView.vue')
    expect(shell).toContain(`from './${file.replace(/^views\//, '')}'`)
    expect(shell).toMatch(new RegExp(`<${name}[\\s/>]`))
  })

  it('人生页六个页签各有分支,一个都不能落', () => {
    const shell = read('src/views/PathView.vue')
    for (const t of ['theme', 'trial', 'mentor', 'pet', 'companion', 'friend']) {
      expect(shell, `页签 ${t} 没有渲染分支`).toContain(`'${t}'`)
    }
  })

  it('外壳瘦身成功:两个页面的外壳都保持在 130 行以内', () => {
    for (const f of ['src/views/CultivationView.vue', 'src/views/PathView.vue']) {
      expect(read(f).split('\n').length, `${f} 又长回去了`).toBeLessThanOrEqual(130)
    }
  })

  it('剧情浮层只有一份:道侣与友人都是上报事件,不各自造弹窗', () => {
    for (const f of ['src/views/path/DaoistPanel.vue', 'src/views/path/FriendPanel.vue']) {
      const src = read(f)
      expect(src, `${f} 应上报 read-lore 而不是自建弹窗`).toContain("emit('read-lore'")
      expect(src, `${f} 不该再有一份 data-lore-modal`).not.toContain('data-lore-modal')
    }
    expect(read('src/views/path/LoreModal.vue')).toContain('data-lore-modal')
  })
})
