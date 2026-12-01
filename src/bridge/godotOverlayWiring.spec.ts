import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMMAND_IDS } from './commandModel'
import { OVERLAY_CHOICE_KEYS, OVERLAY_ITEM_KEYS, OVERLAY_KEYS } from './overlayModel'

/**
 * Phase 5:弹层接线守卫。
 *
 * 单测能证明「桥算得对」,证明不了「Godot 真的画了、真的接到了命令」。
 * 这里用源码级断言把接线钉住 —— 少挂一条命令、少读一个键,都当场红。
 */

const ROOT = new URL('../../', import.meta.url)
const read = (p: string) => readFileSync(new URL(p, ROOT), 'utf8')

const overlay = read('godot/scripts/OverlayLayer.gd')
const tabHub = read('godot/scripts/TabHubScreen.gd')
const coreGd = read('godot/scripts/CoreBridge.gd')
const entry = read('src/bridge/entry.ts')
const bridge = read('src/bridge/coreBridge.ts')

/** OverlayLayer 自己发的命令(其余命令由桥下发在选项里,Godot 只转手) */
const OVERLAY_OWN_COMMANDS = ['overlay.close', 'settings.set', 'splash.seen', 'guide.open']

/** 由桥写进选项 commands 的弹层命令 */
const OVERLAY_BRIDGE_COMMANDS = [
  'guide.tab', 'offline.bonus', 'story.next', 'story.choose',
  'event.choose', 'breakthrough.skill', 'overlay.close'
]

/** Godot 侧直接读的顶层键(guide 的正文随 item 下发,不单独读) */
const OVERLAY_TOP_KEYS = ['audio', 'overlays', 'pause', 'prefs', 'reduceFx', 'splash']

describe('Godot 弹层接线', () => {
  it('桥暴露 overlayJson 并升到 v3', () => {
    expect(entry).toContain('overlayJson: bridge.overlayJson')
    expect(coreGd).toContain('func overlay()')
    expect(coreGd).toContain('_js.overlayJson()')
    expect(bridge).toContain('export const BRIDGE_VERSION = 3')
  })

  it('Godot 侧读取的字段集与 TS 冻结表一致', () => {
    expect(OVERLAY_KEYS).toEqual(expect.arrayContaining(OVERLAY_TOP_KEYS))
    for (const key of OVERLAY_TOP_KEYS) {
      expect(overlay, `未读取顶层键:${key}`).toContain(`"${key}"`)
    }
    for (const key of OVERLAY_ITEM_KEYS) {
      expect(overlay, `未读取浮层键:${key}`).toContain(`"${key}"`)
    }
    for (const key of OVERLAY_CHOICE_KEYS) {
      expect(overlay, `未读取选项键:${key}`).toContain(`"${key}"`)
    }
    // 指引四栏的 key 与文案都由桥下发,Godot 只按 args 回传,不写死
    for (const key of ['get', 'tips', 'item', 'legend']) {
      expect(overlay).not.toContain(`"${key}"`)
    }
  })

  it('OverlayLayer 自己发的命令都在白名单里', () => {
    for (const id of OVERLAY_OWN_COMMANDS) {
      expect(COMMAND_IDS as string[], `白名单缺命令:${id}`).toContain(id)
      expect(overlay, `OverlayLayer 未发命令:${id}`).toContain(`"${id}"`)
    }
    // 通用转手:选项里的 command 一律由 _send 走 CoreBridge.command
    expect(overlay).toContain('func _send(cmd: String, args: String)')
    expect(overlay).toContain('CoreBridge.command(cmd, args)')
  })

  it('桥下发的弹层命令都在白名单里,且真写进了选项', () => {
    const model = read('src/bridge/overlayModel.ts')
    for (const id of OVERLAY_BRIDGE_COMMANDS) {
      expect(COMMAND_IDS as string[], `白名单缺命令:${id}`).toContain(id)
      expect(model, `overlayModel 未挂命令:${id}`).toContain(`'${id}'`)
    }
  })

  it('暂停菜单四键与 Vue 逐字一致', () => {
    const block = overlay.slice(overlay.indexOf('func _pause_item'), overlay.indexOf('func _settings_item'))
    for (const label of ['继续修行', '图例与说明', '设置', '回主界面']) {
      expect(block, `暂停菜单缺按钮:${label}`).toContain(`"label": "${label}"`)
    }
    for (const local of ['__resume', '__settings', '__home', 'guide.open']) {
      expect(block, `暂停菜单缺去向:${local}`).toContain(local)
    }
    expect(block).toContain('"closable": true')
  })

  it('关闭后不再吞按键(层隐藏即放行)', () => {
    const input = overlay.slice(overlay.indexOf('func _input'))
    expect(input).toContain('if not _center.visible:')
    expect(input).toContain('return')
  })

  it('模态行为齐备:Esc 关闭、遮罩点击、Tab 圈内、焦点还原', () => {
    expect(overlay).toContain('ui_cancel')
    expect(overlay).toContain('_on_backdrop_input')
    expect(overlay).toContain('ui_focus_next')
    expect(overlay).toContain('ui_focus_prev')
    expect(overlay).toContain('_prev_focus')
    expect(overlay).toContain('grab_focus()')
    // 不可关的层 Esc/遮罩必须被吞掉而不是漏到背后的页签
    expect(overlay).toContain('set_input_as_handled()')
  })

  it('强制浮层优先于本地暂停/设置', () => {
    expect(overlay).toContain('overlays[overlays.size() - 1]')
    expect(overlay).toContain('_local.clear()')
    expect(overlay).toContain('"ok"')
    expect(overlay).toContain('"hint"')
  })

  it('减动效时不建补间', () => {
    expect(overlay).toContain('_reduce_fx')
    // 两处过渡(开屏标题 / 弹层卡片)都要受它闸住
    expect(overlay.match(/if not _reduce_fx:/g)?.length).toBe(2)
  })

  it('开屏只在未看过时播,且会写回已看标记', () => {
    expect(overlay).toContain('_maybe_start_splash')
    expect(overlay).toContain('"durationMs"')
    expect(overlay).toContain('CoreBridge.command("splash.seen"')
  })

  it('页签层每拍刷新弹层,并接了暂停/设置入口', () => {
    expect(tabHub).toContain('_overlay.refresh()')
    expect(tabHub).toContain('open_pause()')
    expect(tabHub).toContain('open_settings()')
    expect(tabHub).toContain('home_requested')
  })
})
