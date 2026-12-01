import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { COMMAND_IDS } from './commandModel'
import { SCREEN_ROW_KEYS } from './screenModel'

// Phase 4 的接线守卫(源码级)。
//
// 写通道最怕的是「漏挂」——全都不报错,但按钮点下去什么也没发生:
//  1. GDScript 里的按钮没连 `CoreBridge.command`,或连了但传的是空 act;
//  2. 白名单加了新命令,界面却没有对应短文案,按钮上就只剩一串英文 id;
//  3. 新的行命令在桥/entry 里没暴露,`_js.command` 是 undefined;
//  4. 行字段集与 Godot 侧取键不一致(取了不存在的键就永远是空串,点不动)。
// 单测环境跑不了 Godot,把纪律钉在源码上。
const scene = readFileSync(new URL('../../godot/scripts/TabHubScreen.gd', import.meta.url), 'utf8')
const bridge = readFileSync(new URL('../../godot/scripts/CoreBridge.gd', import.meta.url), 'utf8')
const entry = readFileSync(new URL('./entry.ts', import.meta.url), 'utf8')
const model = readFileSync(new URL('./screenModel.ts', import.meta.url), 'utf8')

/** 有命令但没有界面入口的设计内例外(只做维护性推进,界面上不画按钮) */
const NO_UI_BY_DESIGN = ['market.ensure']

/**
 * 行内按钮命令:Phase 4 的写法是「一条命令 = 一枚列表行按钮」。
 * Phase 5 的弹层命令(overlay/settings/story/event/breakthrough/audio/splash)
 * 走 OverlayLayer 的按钮,不在这里断言,另外由 godotOverlayWiring 守。
 */
const ROW_COMMANDS = COMMAND_IDS.filter((id) =>
  ['dongfu.', 'market.', 'sect.', 'inventory.'].some((p) => id.startsWith(p))
)

describe('Godot 写通道:白名单与接线', () => {
  it('桥脚本暴露 command(name, args_json),内部只调 command', () => {
    expect(bridge).toMatch(/func command\(name: String, args_json: String = "\{\}"\) -> Dictionary:/)
    expect(bridge).toContain('_js.command(name, args_json)')
    // 未接桥时返回空字典(调用方据此报错),不得返回半成品
    expect(bridge).toMatch(/func command[\s\S]*?if not _ok:\s*\n\s*return \{\}/)
  })

  it('entry 把 command 挂到全局桥(漏挂 = Godot 侧永远拿到 null)', () => {
    expect(entry).toContain('command: bridge.command')
  })

  it('行按钮只在填充时改 meta,点击时读 meta —— 池化复用不会串行', () => {
    expect(scene).toContain('act.set_meta("act", act_id)')
    expect(scene).toContain('act.set_meta("arg", str(data.get("arg", "{}")))')
    expect(scene).toContain('_run_row_command(str(act.get_meta("act", "")), str(act.get_meta("arg", "{}")))')
    // 按钮只连一次,不得在填充函数里反复 connect
    expect(scene.match(/act\.pressed\.connect\(/g)?.length).toBe(1)
  })

  it('命令执行后立刻重读,不等下一拍轮询', () => {
    const start = scene.indexOf('func _run_row_command')
    const run = scene.slice(start, scene.indexOf('\nfunc ', start + 1))
    expect(run).toContain('CoreBridge.command(act, arg)')
    expect(run).toContain('_poll()')
    expect(run).toContain('_go(_path, false, false)')
  })

  it('每个行命令都有界面短文案(除设计内例外)', () => {
    const label = scene.slice(scene.indexOf('func _act_label'), scene.indexOf('func _run_row_command'))
    for (const id of ROW_COMMANDS) {
      if (NO_UI_BY_DESIGN.includes(id)) continue
      expect(label, `缺少短文案:${id}`).toContain(`"${id}"`)
    }
  })

  it('除设计内例外,每条行命令都在屏幕模型里真正挂到了行上', () => {
    for (const id of ROW_COMMANDS) {
      if (NO_UI_BY_DESIGN.includes(id)) continue
      expect(model.includes(`'${id}'`), `屏幕模型里没有行挂载:${id}`).toBe(true)
    }
  })

  it('行字段集与 Godot 取键一致(act / arg 始终存在)', () => {
    expect(SCREEN_ROW_KEYS).toEqual(['act', 'arg', 'id', 'locked', 'meta', 'sub', 'title', 'tone'])
    expect(model).toMatch(/title: string[\s\S]*?locked: boolean[\s\S]*?act: string[\s\S]*?arg: string/)
  })

  it('参数一律序列化成字符串,不在行里塞对象', () => {
    expect(model).toContain('function args(o: Record<string, unknown>): string')
    expect(model).toContain('return JSON.stringify(o)')
  })
})
