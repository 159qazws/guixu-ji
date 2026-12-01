import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// 守卫:长列表里的头像一律按需加载。
//
// 图鉴一次要排 190 多张敌人图、灵兽册与名帖也各是几十张 —— 以前全部 eager,
// 打开图鉴就是几十上百个图片请求同时起飞,解码与解码后的位图一起占了内存与帧时间。
// 这些行不会回到「首屏可见」,所以给它们上 loading=lazy 没有任何视觉代价。
//
// 只锁「列表型」文件;修炼页大立绘、战斗双方头像属于首屏,保持 eager(仅 async 解码)。
//
// 拆分后列表散落在多个子组件里,守卫跟着「图真正所在的那一屏」走:
//   · 人生页的列表型组件(师承 / 灵兽 / 道侣 / 友人)一律 lazy + async;
//   · 修炼页只有境界横幅的大立绘属首屏(保持 eager),其余组件里的图仍按列表型处理。
const LAZY_LIST_FILES = [
  'src/views/character/CodexTab.vue',
  'src/views/path/MentorPanel.vue',
  'src/views/path/PetPanel.vue',
  'src/views/path/DaoistPanel.vue',
  'src/views/path/FriendPanel.vue',
  'src/components/SquadPanel.vue'
]

const DECODE_FILES = [
  ...LAZY_LIST_FILES,
  'src/views/cultivation/RealmHero.vue',
  'src/views/cultivation/BreakthroughCard.vue',
  'src/components/CombatPanel.vue',
  'src/views/boss/BossDetailPage.vue'
]

function imgTags(file: string): string[] {
  const text = readFileSync(resolve(process.cwd(), file), 'utf8')
  return text.match(/<img[\s\S]*?\/>/g) ?? []
}

describe('图片按需加载:长列表不抢首屏', () => {
  it.each(LAZY_LIST_FILES)('%s 的每张图都带 loading="lazy"', (file) => {
    const tags = imgTags(file)
    expect(tags.length).toBeGreaterThan(0)
    for (const tag of tags) expect(tag).toContain('loading="lazy"')
  })

  it.each(DECODE_FILES)('%s 的每张图都异步解码', (file) => {
    const tags = imgTags(file)
    expect(tags.length).toBeGreaterThan(0)
    for (const tag of tags) expect(tag).toContain('decoding="async"')
  })
})
