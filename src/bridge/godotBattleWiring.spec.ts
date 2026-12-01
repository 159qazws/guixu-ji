import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Phase 3 的接线守卫(源码级)。
//
// 战报层最怕三件事,而且都不会在编辑器里报错:
//  1. 为了「自动刷新」另起一个 Timer —— 双时钟会让同一份战报被播两遍;
//  2. 只在 _process 里拉战报 —— 每帧跨语言 JSON,帧率掉下去还查不到原因;
//  3. 建好了战报层却没人调 _refresh_battle —— 界面永远停在第一帧。
// 单测环境跑不了 Godot,把纪律钉在源码上。
const scene = readFileSync(new URL('../../godot/scripts/TabHubScreen.gd', import.meta.url), 'utf8')
const bridge = readFileSync(new URL('../../godot/scripts/CoreBridge.gd', import.meta.url), 'utf8')

describe('Godot 战报层:节奏与接线', () => {
  it('全场景只有一条轮询 Timer,战报不另起时钟', () => {
    expect(scene.match(/Timer\.new\(/g)?.length).toBe(1)
  })

  it('战报刷新挂在既有轮询里,且仅在战报层可见时拉取', () => {
    const poll = scene.slice(scene.indexOf('func _poll()'), scene.indexOf('func _on_snapshot'))
    expect(poll).toContain('CoreBridge.refresh()')
    expect(poll).toMatch(/if _battle_layer\.visible:\s*\n\s*_refresh_battle\(\)/)
  })

  it('_process 里不得跨语言取战报(逐帧 JSON 会拖垮帧率)', () => {
    const start = scene.indexOf('func _process')
    const proc = scene.slice(start, scene.indexOf('func _ready', start))
    expect(proc).not.toContain('CoreBridge.battle')
  })

  it('新战报只在 at 变化时重绘(同一条不重复建节点)', () => {
    const refresh = scene.slice(scene.indexOf('func _refresh_battle'), scene.indexOf('func _apply_battle'))
    expect(refresh).toContain('CoreBridge.battle(-1)')
    expect(refresh).toMatch(/int\(m\.get\("at", 0\)\) == _battle_at/)
  })

  it('滚动自动跟随:初始化到底,用户上滑后不抢位置', () => {
    expect(scene).toContain('_battle_scroll.get_v_scroll_bar().value_changed.connect(_on_battle_scroll)')
    expect(scene).toContain('_battle_scroll_to_bottom.call_deferred(keep_follow)')
    expect(scene).toMatch(/bar\.value = maxf\(0\.0, bar\.max_value - bar\.page\)/)
  })

  it('伤害数字与战报行同源:取的是 line 的 dmg,不在此重算', () => {
    expect(scene).toMatch(/var dmg := int\(item\.get\("dmg", 0\)\)/)
    expect(scene).toContain('text += "  −%d" % dmg')
    expect(scene).toContain('_battle_dmg.text = "−%d" % last_dmg')
  })

  it('桥脚本暴露 battle(seed),内部只调 battleJson', () => {
    expect(bridge).toMatch(/func battle\(seed: int = -1\) -> Dictionary:/)
    expect(bridge).toContain('_js.battleJson(seed)')
  })

  it('?demo=battle 与页脚按钮走同一个入口,且在 URL 回写前读取', () => {
    expect(bridge).toMatch(/func demo_battle\(\) -> bool:/)
    expect(bridge).toContain('parsed.get("demoBattle", false)')
    const ready = scene.slice(scene.indexOf('func _ready()'), scene.indexOf('func _apply_font'))
    const demoAt = ready.indexOf('var demo := CoreBridge.demo_battle()')
    const goAt = ready.indexOf('_go(initial')
    expect(demoAt).toBeGreaterThan(-1)
    expect(goAt).toBeGreaterThan(-1)
    // `_go` 会把 query 归一成 p/tab/book,先读后写,否则 demo 参数被抹掉
    expect(demoAt).toBeLessThan(goAt)
    expect(ready).toContain('if demo:')
    expect(ready).toContain('_on_demo_battle.call_deferred()')
    expect(scene.match(/_on_demo_battle\.call_deferred\(/g)?.length).toBe(1)
  })
})
