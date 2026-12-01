// @vitest-environment happy-dom
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import BreakthroughDialog from './BreakthroughDialog.vue'
import { freshStores } from '@/utils/test-setup'
import { useUi, type BreakthroughView } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { realmUnlocksOf, nextRealmUnlocks } from '@/core/realmUnlocks'
import { currentLessonOf, nextLessonOf } from '@/core/realmChapter'

/**
 * 突破面板的**渲染级**测试(逐文件声明 happy-dom,不影响其余用例)。
 *
 * 这里只钉一件事:破境结果面要**说得出这一境开了哪扇门**。
 * 由来:REALMS_SPEC 每境都写了 unlocks,12 个 id 却全项目无人读取 ——
 * 玩家破了境,面板上只有成率与折损,看不出自己到底多得了什么。
 *
 * 断言取向:文案一律与 core/realmUnlocks 的唯一出口逐条比对,
 * 而不是把中文字串抄一份进 spec —— 那样改了文案就会红,却证明不了接线对。
 *
 * 两条环境注意:
 *  · 先把档摆好再挂载 —— 组件模板直接解引用 `ui.breakthrough!.ok`,空白档上挂载当场抛错;
 *  · 根节点是 <Transition>,首帧进的是 document.body,直接查 body 会拿到空;
 *    故一律用 wrapper.html() 取渲染结果(Transition 的 DOM 在 wrapper 的内容里)。
 */

function mountDialogWith(major: number, breakthrough: BreakthroughView) {
  freshStores()
  usePlayer().major = major
  useUi().breakthrough = breakthrough
  return mount(BreakthroughDialog)
}

const ok = (majorStep = true) => ({ majorStep, ok: true, rate: 0.8, targetName: '某境' })
const fail = (majorStep = true) => ({ majorStep, ok: false, rate: 0.3, targetName: '某境' })

/** 取某个 data-block 块是否渲染 + 它的文本;用 wrapper.html() 而不是 document.body(见文件头) */
async function blockOf(major: number, view: BreakthroughView, blockName: string) {
  const w = mountDialogWith(major, view)
  await nextTick()
  await nextTick()
  const html = w.html()
  const marker = `data-block="${blockName}"`
  if (!html.includes(marker)) return { present: false, text: '' }
  const el = document.createElement('div')
  el.innerHTML = html
  const block = el.querySelector(`[data-block="${blockName}"]`)
  return { present: true, text: block?.textContent ?? '' }
}

/** 解锁块(沿用旧名,其余用例照旧) */
const unlockBlockOf = (major: number, view: BreakthroughView) => blockOf(major, view, 'bt-unlocks')

beforeEach(() => { document.body.innerHTML = '' })
afterEach(() => { document.body.innerHTML = '' })

describe('突破面板 · 境界解锁', () => {
  it('破境成功:列出本境新解锁(名 + 去处)', async () => {
    const { present, text } = await unlockBlockOf(2, ok()) // 金丹
    expect(present, '成功时必须有解锁块').toBe(true)
    expect(text).toContain('本境解锁')

    // 逐条与唯一出口比对,不另抄一份文案
    const expected = realmUnlocksOf(2)
    expect(expected.length).toBeGreaterThan(0)
    for (const u of expected) {
      expect(text, `缺「${u.name}」`).toContain(u.name)
      if (u.where) expect(text, `「${u.name}」缺去处`).toContain(u.where)
    }
  })

  it('破境失败:改说「下一境将开」,不装作已经拿到', async () => {
    const { present, text } = await unlockBlockOf(2, fail())
    expect(present).toBe(true)
    expect(text).toContain('下一境将开')
    expect(text).not.toContain('本境解锁')

    const next = nextRealmUnlocks(2)!
    expect(next.unlocks.length).toBeGreaterThan(0)
    for (const u of next.unlocks) expect(text).toContain(u.name)
  })

  it('该境没有登记解锁(大乘 unlocks=[]):不留空块', async () => {
    expect(realmUnlocksOf(7)).toEqual([])
    const { present } = await unlockBlockOf(7, ok()) // 大乘
    expect(present, '空清单不该渲染一个空壳').toBe(false)
  })

  it('已至大罗且失败:没有下一境,同样不留空块', async () => {
    expect(nextRealmUnlocks(11)).toBeNull()
    const { present } = await unlockBlockOf(11, fail()) // MAX_MAJOR
    expect(present).toBe(false)
  })
})

/**
 * 本境主课:破境是玩家最想知道「这一境要摸熟什么」的时刻,
 * 而 data/realmChapters 早为 12 境各写了一套主课,此前只有修行页在读。
 * 断言照旧对着 core/realmChapter 的唯一出口,不另抄一份中文。
 */
describe('突破面板 · 本境主课', () => {
  it('破境成功:报本境主课(名 + 说明)', async () => {
    const { present, text } = await blockOf(2, ok(), 'bt-lesson') // 金丹
    expect(present, '成功时必须给出本境主课').toBe(true)
    expect(text).toContain('本境主课')

    const cur = currentLessonOf(2)
    expect(cur.name.length).toBeGreaterThan(0)
    expect(text).toContain(cur.name)
    if (cur.detail) expect(text).toContain(cur.detail)
  })

  it('破境失败:改报「下一境主课」,不装作已经拿到', async () => {
    const { present, text } = await blockOf(2, fail(), 'bt-lesson')
    expect(present).toBe(true)
    expect(text).toContain('下一境主课')
    expect(text).not.toContain('本境主课')

    const next = nextLessonOf(2)!
    expect(next.lessonName.length).toBeGreaterThan(0)
    expect(text).toContain(next.lessonName)
  })

  it('已至大罗且失败:没有下一境,不留空块', async () => {
    expect(nextLessonOf(11)).toBeNull()
    const { present } = await blockOf(11, fail(), 'bt-lesson') // MAX_MAJOR
    expect(present).toBe(false)
  })
})
