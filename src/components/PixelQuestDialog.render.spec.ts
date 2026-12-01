// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import PixelQuestDialog from './PixelQuestDialog.vue'

function el(selector: string): HTMLElement | null {
  return document.querySelector(selector)
}

async function click(selector: string) {
  const node = el(selector)
  if (!node) throw new Error(`missing ${selector}`)
  node.click()
  await nextTick()
}

async function move(seq: string[]) {
  for (const dir of seq) await click(`[data-pixel-dir="${dir}"]`)
}

const LEFT = ['left', 'down', 'left']
const LOW = ['right', 'down', 'down', 'down', 'left']
const RIGHT = ['right', 'right', 'right', 'up', 'up', 'up', 'right']
const LAMP = ['left', 'down', 'down', 'down', 'left']
const ACT2_LOW = ['right', 'down', 'down', 'down', 'right', 'right', 'right']
const ACT2_RIGHT = ['left', 'up', 'up', 'up', 'right']
const ACT2_LAMP = ['left', 'down', 'down', 'down', 'left']
const SNOW_LEFT = ['left', 'down', 'down', 'down', 'left']
const SNOW_RIGHT = ['right', 'right', 'right', 'right']
const SNOW_LAMP = ['left', 'left', 'down']

async function finishFirstNight() {
  await click('[data-pixel-quest-action="1"]')
  await move(LEFT)
  await click('[data-pixel-quest-action="1"]')
  await move(LOW)
  await click('[data-pixel-quest-action="1"]')
  await move(RIGHT)
  await click('[data-pixel-quest-action="1"]')
  await move(LAMP)
  await click('[data-pixel-quest-action="1"]')
}

async function finishSnowNight() {
  await click('[data-pixel-quest-action="1"]')
  await move(SNOW_LEFT)
  await click('[data-pixel-quest-action="1"]')
  await move(SNOW_RIGHT)
  await click('[data-pixel-quest-action="1"]')
  await move(SNOW_LAMP)
  await click('[data-pixel-quest-action="1"]')
}

afterEach(() => {
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

describe('荒驿灯火 · 覆盖层', () => {
  it('打开后显示标题、初态与「对话」', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    const dialog = el('[data-pixel-quest-dialog="1"]')
    expect(dialog).toBeTruthy()
    expect(dialog?.textContent).toContain('荒驿灯火')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('灯芯只剩一线')
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('对话')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lit="1"]')?.getAttribute('data-lit')).toBe('0')
    w.unmount()
  })

  it('对话后进入接任务，消息与动作切换', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('三枚天晶碎片')
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('问灯')
    w.unmount()
  })

  it('点相邻格可移动；走到碎片格出现「拾取」', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-action="1"]')
    await click('[data-pixel-tile="3,1"]')
    expect(el('[data-pixel-quest-grid="1"]')?.getAttribute('data-pixel-pos')).toBe('3,1')
    await move(['down', 'left'])
    expect(el('[data-pixel-quest-grid="1"]')?.getAttribute('data-pixel-pos')).toBe('2,2')
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('拾取')
    w.unmount()
  })

  it('拾取一枚后计数为 1，重复点击不会加到 2', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-action="1"]')
    await move(LEFT)
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('1')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('拾得一枚')
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('1')
    w.unmount()
  })

  it('三枚齐后点灯，出现完成卡；再入梦回到初态', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-action="1"]')
    await move(LEFT)
    await click('[data-pixel-quest-action="1"]')
    await move(LOW)
    await click('[data-pixel-quest-action="1"]')
    await move(RIGHT)
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('3')
    await move(LAMP)
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('点灯')
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-done="1"]')).toBeTruthy()
    expect(el('[data-pixel-quest-lit="1"]')?.getAttribute('data-lit')).toBe('1')
    await click('[data-pixel-quest-replay="1"]')
    expect(el('[data-pixel-quest-done="1"]')).toBeFalsy()
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    w.unmount()
  })

  it('第一夜完成后可续第二盏，进入守渡人/灯油阶段', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    await finishFirstNight()
    expect(el('[data-pixel-quest-act1-done="1"]')).toBeTruthy()
    expect(el('[data-pixel-quest-continue="1"]')?.textContent).toContain('续第二盏')
    await click('[data-pixel-quest-continue="1"]')
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('2')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('守渡人')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lit="1"]')?.getAttribute('data-lit')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('1')
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('对话')
    w.unmount()
  })

  it('第二夜拾三盏灯油、点亮渡口灯，终局双灯 2/2；再入梦回第一夜', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    await finishFirstNight()
    await click('[data-pixel-quest-continue="1"]')
    await click('[data-pixel-quest-action="1"]')
    await move(LEFT)
    await click('[data-pixel-quest-action="1"]')
    await move(ACT2_LOW)
    await click('[data-pixel-quest-action="1"]')
    await move(ACT2_RIGHT)
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('3')
    await move(ACT2_LAMP)
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('点灯')
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-final="1"]')).toBeTruthy()
    expect(el('[data-pixel-quest-lit="1"]')?.getAttribute('data-lit')).toBe('1')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('2')
    await click('[data-pixel-quest-replay="1"]')
    expect(el('[data-pixel-quest-final="1"]')).toBeFalsy()
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('1')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('0')
    w.unmount()
  })

  it('第三夜直接以雪灯夜开局：雪景、火炭 0/2、雪灯 0/1、扫雪人', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true, startAct: 3 }, attachTo: document.body })
    await nextTick()
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('3')
    expect(el('[data-pixel-quest-grid="1"]')?.getAttribute('data-pixel-scene')).toBe('snow')
    expect(el('[data-pixel-quest-collected="1"]')?.textContent).toContain('火炭')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamp-total')).toBe('1')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('雪压住驿道')
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('对话')
    expect(el('[data-pixel-quest-dialog="1"]')?.textContent).toContain('扫雪人')
    w.unmount()
  })

  it('第三夜拾两块火炭、点雪灯，终局 1/1；再入梦仍回雪灯起点', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true, startAct: 3 }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-action="1"]')
    await move(SNOW_LEFT)
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('1')
    await move(SNOW_RIGHT)
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('2')
    await move(SNOW_LAMP)
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('点灯')
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-final="1"]')).toBeTruthy()
    expect(el('[data-pixel-quest-final="1"]')?.getAttribute('data-pixel-quest-final-kind')).toBe('snow')
    expect(el('[data-pixel-quest-final="1"]')?.textContent).toContain('雪灯已亮')
    expect(el('[data-pixel-quest-lit="1"]')?.getAttribute('data-lit')).toBe('1')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('1')
    await click('[data-pixel-quest-replay="1"]')
    expect(el('[data-pixel-quest-final="1"]')).toBeFalsy()
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('3')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('0')
    w.unmount()
  })

  it('雪灯终局出现「风雪加大」，点入 act4 并回到起点', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true, startAct: 3 }, attachTo: document.body })
    await nextTick()
    await finishSnowNight()
    expect(el('[data-pixel-quest-final-kind="snow"]')).toBeTruthy()
    expect(el('[data-pixel-quest-snow-plus="1"]')?.textContent).toContain('风雪加大')
    await click('[data-pixel-quest-snow-plus="1"]')
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('4')
    expect(el('[data-pixel-quest-grid="1"]')?.getAttribute('data-pixel-scene')).toBe('snow-plus')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamp-total')).toBe('1')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('风把雪压成斜线')
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('对话')
    w.unmount()
  })

  it('风雪加大拾三块火炭、点风雪灯，终局 snow-plus；再入梦仍回 act4', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true, startAct: 4 }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-action="1"]')
    await move(SNOW_LEFT)
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('1')
    await move(SNOW_RIGHT)
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('2')
    await move(['left', 'left', 'down', 'left'])
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('3')
    await move(['right'])
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('点灯')
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-final-kind="snow-plus"]')).toBeTruthy()
    expect(el('[data-pixel-quest-final="1"]')?.textContent).toContain('风雪灯已亮')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('1')
    expect(el('[data-pixel-quest-snow-plus="1"]')).toBeFalsy()
    await click('[data-pixel-quest-replay="1"]')
    expect(el('[data-pixel-quest-final="1"]')).toBeFalsy()
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('4')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    w.unmount()
  })

  it('第四梦以雨夜开局：雨丝、灯油 0/3、雨灯 0/1、守灯人', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true, startAct: 5 }, attachTo: document.body })
    await nextTick()
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('5')
    expect(el('[data-pixel-quest-grid="1"]')?.getAttribute('data-pixel-scene')).toBe('rain')
    expect(el('[data-pixel-quest-collected="1"]')?.textContent).toContain('灯油')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamp-total')).toBe('1')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('雨打在檐上')
    expect(el('[data-pixel-quest-dialog="1"]')?.textContent).toContain('守灯人')
    expect(document.querySelector('.pq-rain')).not.toBeNull()
    // 第二阵只在对局里触发:开局安静
    expect(el('[data-pixel-quest-grid="1"]')?.getAttribute('data-pixel-gust')).toBe('0')
    expect(el('[data-pixel-quest-grid="1"]')?.getAttribute('data-pixel-gust-count')).toBe('0')
    expect(document.querySelector('.pq-gust')).toBeNull()
    w.unmount()
  })

  it('雨夜拾三盏干灯油、点雨灯，终局 rain；再入梦仍回 act5', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true, startAct: 5 }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-action="1"]')
    await move(['left', 'down', 'left'])
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('1')
    await move(['down', 'right', 'right', 'right', 'right', 'up'])
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('2')
    await move(['down', 'left', 'left', 'left', 'left', 'down', 'down'])
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('3')
    await move(['right', 'right'])
    expect(el('[data-pixel-quest-action="1"]')?.textContent).toContain('点灯')
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-final-kind="rain"]')).toBeTruthy()
    expect(el('[data-pixel-quest-final="1"]')?.textContent).toContain('雨灯已亮')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('1')
    expect(el('[data-pixel-quest-snow-plus="1"]')).toBeFalsy()
    await click('[data-pixel-quest-replay="1"]')
    expect(el('[data-pixel-quest-final="1"]')).toBeFalsy()
    expect(el('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('5')
    expect(el('[data-pixel-quest-collected="1"]')?.getAttribute('data-count')).toBe('0')
    expect(el('[data-pixel-quest-lamps="1"]')?.getAttribute('data-lamps')).toBe('0')
    w.unmount()
  })

  it('雨夜踩积水:打湿一盏、HUD 出「湿 1」，到灶边烘干即消失', async () => {
    const w = mount(PixelQuestDialog, { props: { open: true, startAct: 5 }, attachTo: document.body })
    await nextTick()
    expect(document.querySelectorAll('.pq-puddle')).toHaveLength(2)
    await click('[data-pixel-quest-action="1"]')
    await move(['left', 'down', 'left'])
    await click('[data-pixel-quest-action="1"]')
    expect(el('[data-pixel-quest-wet="1"]')).toBeFalsy()
    await move(['down', 'right', 'down'])
    expect(el('[data-pixel-quest-wet="1"]')?.textContent).toContain('湿 1')
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('一脚踩进积水')
    await move(['right', 'right'])
    expect(el('[data-pixel-quest-wet="1"]')?.textContent).toContain('湿 1')
    await move(['up', 'up', 'right'])
    expect(el('[data-pixel-quest-wet="1"]')).toBeFalsy()
    expect(el('[data-pixel-quest-message="1"]')?.textContent).toContain('烘了烘')
    w.unmount()
  })

  it('点「离开」发出 close；Esc 也发出 close', async () => {    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    await click('[data-pixel-quest-close="1"]')
    expect(w.emitted('close')).toHaveLength(1)
    const w2 = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(w2.emitted('close')).toHaveLength(1)
    w.unmount()
    w2.unmount()
  })

  it('open=false 不渲染；setProps(true) 后再出现', async () => {
    const w = mount(PixelQuestDialog, { props: { open: false }, attachTo: document.body })
    await nextTick()
    expect(el('[data-pixel-quest-dialog="1"]')).toBeFalsy()
    await w.setProps({ open: true })
    await nextTick()
    expect(el('[data-pixel-quest-dialog="1"]')).toBeTruthy()
    w.unmount()
  })

  it('打开时锁 body 滚动，关闭后还原', async () => {
    const before = document.body.style.overflow
    const w = mount(PixelQuestDialog, { props: { open: true }, attachTo: document.body })
    await nextTick()
    expect(document.body.style.overflow).toBe('hidden')
    w.unmount()
    expect(document.body.style.overflow).toBe(before)
  })
})
