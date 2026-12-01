// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import LampRecordDialog from './LampRecordDialog.vue'

function el(selector: string): HTMLElement | null {
  return document.querySelector(selector)
}

async function click(selector: string) {
  const node = el(selector)
  if (!node) throw new Error(`missing ${selector}`)
  node.click()
  await nextTick()
}

afterEach(() => {
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

function mountDialog(props: { open: boolean; seen?: string[] }) {
  return mount(LampRecordDialog, { props, attachTo: document.body })
}

describe('灯录 · 覆盖层', () => {
  it('未打开时不渲染任何节点，也不锁 body', () => {
    mountDialog({ open: false })
    expect(el('[data-lamp-record="1"]')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('打开后锁 body，四盏灯全部「未入梦」', async () => {
    mountDialog({ open: true })
    await nextTick()
    expect(el('[data-lamp-record="1"]')).not.toBeNull()
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.querySelectorAll('[data-lamp-id]')).toHaveLength(4)
    expect(el('[data-lamp-record="1"]')?.getAttribute('data-lamp-lit-count')).toBe('0')
    expect(el('[data-lamp-id="snow"]')?.getAttribute('data-lamp-lit')).toBe('0')
    expect(el('[data-lamp-id="snow"]')?.textContent ?? '').toContain('未入梦')
  })

  it('已记录的灯显示「已点亮」与灯下话，计数同步', async () => {
    mountDialog({ open: true, seen: ['snow'] })
    await nextTick()
    expect(el('[data-lamp-record="1"]')?.getAttribute('data-lamp-lit-count')).toBe('1')
    expect(el('[data-lamp-id="snow"]')?.getAttribute('data-lamp-lit')).toBe('1')
    expect(el('[data-lamp-id="snow"]')?.textContent ?? '').toContain('已点亮')
    expect(el('[data-lamp-id="snow"]')?.textContent ?? '').toContain('化成一小片水')
    expect(el('[data-lamp-id="double"]')?.getAttribute('data-lamp-lit')).toBe('0')
  })

  it('脏数据/重复 id 只按已知灯去重计数', async () => {
    mountDialog({ open: true, seen: ['bogus', 'snow-plus', 'snow-plus'] })
    await nextTick()
    expect(el('[data-lamp-record="1"]')?.getAttribute('data-lamp-lit-count')).toBe('1')
    expect(el('[data-lamp-id="snow-plus"]')?.getAttribute('data-lamp-lit')).toBe('1')
    expect(el('[data-lamp-id="double"]')?.getAttribute('data-lamp-lit')).toBe('0')
  })

  it('关闭按钮抛 close 并还原 body', async () => {
    const w = mountDialog({ open: true })
    await nextTick()
    await click('[data-lamp-record-close="1"]')
    expect(w.emitted('close')).toBeTruthy()
    w.unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('Esc 抛 close', async () => {
    const w = mountDialog({ open: true })
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(w.emitted('close')).toBeTruthy()
  })

  it('点遮罩抛 close，点卡片本体不抛', async () => {
    const w = mountDialog({ open: true })
    await nextTick()
    const overlay = el('[data-lamp-record="1"]')!
    overlay.click()
    await nextTick()
    expect(w.emitted('close')).toBeTruthy()
    w.unmount()

    const w2 = mountDialog({ open: true })
    await nextTick()
    el('[data-lamp-id="double"]')!.click()
    await nextTick()
    expect(w2.emitted('close')).toBeFalsy()
  })

  it('可见文案只讲灯，不承诺任何奖励', async () => {
    mountDialog({ open: true })
    await nextTick()
    const text = el('[data-lamp-record="1"]')?.textContent ?? ''
    expect(text).toContain('灯录')
    expect(text).toContain('只记梦，不取物')
    expect(text).toContain('不发奖励')
    expect(text).not.toContain('灵石')
    expect(text).not.toContain('领取')
  })

  it('0/4 与 3/4 都没有合灯题记', async () => {
    const w0 = mountDialog({ open: true, seen: [] })
    await nextTick()
    expect(el('[data-lamp-inscription="1"]')).toBeNull()
    w0.unmount()

    const w2 = mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus'] })
    await nextTick()
    expect(el('[data-lamp-inscription="1"]')).toBeNull()
    expect(el('[data-lamp-record="1"]')?.getAttribute('data-lamp-lit-count')).toBe('3')
    w2.unmount()
  })

  it('四盏灯全亮才出现「合灯」题记，正文只讲灯', async () => {
    mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    const block = el('[data-lamp-inscription="1"]')
    expect(block).not.toBeNull()
    const text = block?.textContent ?? ''
    expect(text).toContain('合灯')
    expect(text).toContain('驿道的灯')
    expect(text).toContain('渡口')
    expect(text).toContain('雨里的灯')
    expect(text).toContain('灯都替你留着')
    for (const word of ['灵石', '土贡', '道韵', '修为', '领取']) {
      expect(text).not.toContain(word)
    }
  })

  it('短屏兜底：外壳可滚、标题与「合上」在常驻头部', async () => {
    mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    const shell = el('[data-lamp-scrollable="1"]')
    expect(shell).not.toBeNull()
    expect(shell!.className).toContain('lr-shell')
    const head = el('[data-lamp-head="1"]')
    expect(head).not.toBeNull()
    expect(head!.contains(el('[data-lamp-record-close="1"]'))).toBe(true)
    expect(shell!.contains(head!)).toBe(true)
    const firstCard = el('[data-lamp-id="double"]')
    expect(head!.compareDocumentPosition(firstCard!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const list = shell!.querySelector('ul')
    expect(list?.firstElementChild?.getAttribute('data-lamp-id')).toBe('double')
  })

  it('已亮的卡点开「灯下旧事」两行，再点收起；切另一张自动收起前一张', async () => {
    mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    expect(el('[data-lamp-story="rain"]')).toBeNull()
    await click('[data-lamp-id="rain"]')
    const story = el('[data-lamp-story="rain"]')
    expect(story).not.toBeNull()
    expect(story!.textContent ?? '').toContain('湿灯芯')
    expect(el('[data-lamp-id="rain"]')?.getAttribute('data-lamp-open')).toBe('1')
    expect(el('[data-lamp-id="rain"]')?.getAttribute('aria-expanded')).toBe('true')
    expect(el('[data-lamp-id="rain"]')?.textContent ?? '').toContain('收起旧事')

    await click('[data-lamp-id="snow"]')
    expect(el('[data-lamp-story="rain"]')).toBeNull()
    expect(el('[data-lamp-story="snow"]')?.textContent ?? '').toContain('扫帚停在半空')

    await click('[data-lamp-id="snow"]')
    expect(el('[data-lamp-story="snow"]')).toBeNull()
  })

  it('未入梦的卡点不开旧事', async () => {
    mountDialog({ open: true, seen: ['double'] })
    await nextTick()
    await click('[data-lamp-id="snow"]')
    expect(el('[data-lamp-story="snow"]')).toBeNull()
    expect(el('[data-lamp-id="snow"]')?.getAttribute('data-lamp-open')).toBe('0')
  })

  it('封页只在四盏全亮时出现', async () => {
    const w0 = mountDialog({ open: true, seen: [] })
    await nextTick()
    expect(el('[data-lamp-cover="1"]')).toBeNull()
    w0.unmount()

    const w3 = mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus'] })
    await nextTick()
    expect(el('[data-lamp-cover="1"]')).toBeNull()
    w3.unmount()

    mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    const cover = el('[data-lamp-cover="1"]')
    expect(cover).not.toBeNull()
    expect(cover!.textContent ?? '').toContain('荒驿灯录 · 四夜')
    expect(cover!.compareDocumentPosition(el('[data-lamp-id="double"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('四段旧事都翻过才出收束句；只翻一段不出；关掉重开归零', async () => {
    const w = mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    expect(el('[data-lamp-afterword="1"]')).toBeNull()

    await click('[data-lamp-id="double"]')
    expect(el('[data-lamp-afterword="1"]')).toBeNull()
    await click('[data-lamp-id="snow"]')
    await click('[data-lamp-id="snow-plus"]')
    expect(el('[data-lamp-afterword="1"]')).toBeNull()
    await click('[data-lamp-id="rain"]')
    expect(el('[data-lamp-afterword="1"]')?.textContent ?? '').toContain('旧事也都翻过了')

    await w.setProps({ open: false })
    await nextTick()
    await w.setProps({ open: true })
    await nextTick()
    expect(el('[data-lamp-afterword="1"]')).toBeNull()
  })

  it('四盏全亮后副标题带「已翻 n/4」，翻一段加一；不满四盏不带', async () => {
    const three = mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus'] })
    await nextTick()
    expect(el('[data-lamp-sub="1"]')?.textContent ?? '').not.toContain('已翻')
    await three.setProps({ open: false })
    await nextTick()

    mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    const sub = el('[data-lamp-sub="1"]')
    expect(sub?.textContent ?? '').toContain('已翻 0/4')
    await click('[data-lamp-id="snow"]')
    expect(el('[data-lamp-sub="1"]')?.textContent ?? '').toContain('已翻 1/4')
    await click('[data-lamp-id="double"]')
    await click('[data-lamp-id="snow-plus"]')
    await click('[data-lamp-id="rain"]')
    expect(el('[data-lamp-sub="1"]')?.textContent ?? '').toContain('已翻 4/4')
  })

  it('每次打开都把外壳滚回顶部，不会接着上次的位置', async () => {
    const w = mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    const shell = el('.lr-shell')
    expect(shell).not.toBeNull()
    expect(shell!.scrollTop).toBe(0)

    shell!.scrollTop = 240
    await w.setProps({ open: false })
    await nextTick()
    await w.setProps({ open: true })
    await nextTick()
    expect(el('.lr-shell')!.scrollTop).toBe(0)
  })

  it('题记随记录变化实时出现/消失', async () => {
    const w = mountDialog({ open: true, seen: ['double', 'snow', 'snow-plus'] })
    await nextTick()
    expect(el('[data-lamp-inscription="1"]')).toBeNull()
    await w.setProps({ seen: ['double', 'snow', 'snow-plus', 'rain'] })
    await nextTick()
    expect(el('[data-lamp-inscription="1"]')).not.toBeNull()
    await w.setProps({ seen: ['double'] })
    await nextTick()
    expect(el('[data-lamp-inscription="1"]')).toBeNull()
  })
})
