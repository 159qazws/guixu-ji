extends Control

## Phase 5:弹层与体验层。
##
## 对应 Vue 版:暂停菜单、设置、剧情/事件、破境/渡劫、离线归来、历练结算、图例、开屏。
## 数据只来自 `CoreBridge.overlay()`;本脚本只做四件事:
##   1. 画出「当前该显示的那一层」(栈顶),不自己判优先级;
##   2. 模态焦点圈:开层时聚焦首键、Tab/Shift+Tab 只在层内循环、关层还原焦点;
##   3. Esc 与遮罩点击按 `closable` 决定是否关层;
##   4. `reduceFx` 时不做任何过渡动画。
##
## 纪律与 Phase 4 相同:按钮一律回头走 `CoreBridge.command()`,
## 数值与提示的权威仍在 TS 侧 —— GDScript 里不写第二份文案、不判数值。

signal home_requested

const C_INK := Color(0.93, 0.89, 0.80, 1.0)
const C_MUTED := Color(0.62, 0.60, 0.56)
const C_BRONZE_BRIGHT := Color(0.85, 0.70, 0.45)
const C_CARD := Color(0.105, 0.098, 0.088, 0.985)
const C_EDGE := Color(0.34, 0.29, 0.23, 1.0)

var _api: Dictionary = {}
var _reduce_fx := false
var _pause_gate: Dictionary = {}
var _local: Array = []
var _current_sig := ""
var _current_from_local := false
var _current_item: Dictionary = {}
var _prev_focus: Control = null
var _focus_buttons: Array = []
var _focus_i := 0

var _backdrop: ColorRect
var _center: CenterContainer
var _card: PanelContainer
var _title: Label
var _subtitle: Label
var _body: Label
var _lines_box: VBoxContainer
var _lines_scroll: ScrollContainer
var _choices: HFlowContainer
var _foot: Label

var _splash: Control
var _splash_title: Label
var _splash_sub: Label
var _splash_left := 0.0
var _splash_active := false
var _splash_started := false


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_modal()
	_build_splash()


# ------------------------------------------------------------------ 建层

func _build_modal() -> void:
	_backdrop = ColorRect.new()
	_backdrop.color = Color(0.0, 0.0, 0.0, 0.64)
	_backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_backdrop.mouse_filter = Control.MOUSE_FILTER_STOP
	_backdrop.visible = false
	_backdrop.gui_input.connect(_on_backdrop_input)
	add_child(_backdrop)

	_center = CenterContainer.new()
	_center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_center.visible = false
	add_child(_center)

	_card = PanelContainer.new()
	_card.custom_minimum_size = Vector2(560, 0)
	_card.mouse_filter = Control.MOUSE_FILTER_STOP
	var sb := StyleBoxFlat.new()
	sb.bg_color = C_CARD
	sb.set_corner_radius_all(10)
	sb.border_width_left = 1
	sb.border_width_right = 1
	sb.border_width_top = 1
	sb.border_width_bottom = 1
	sb.border_color = C_EDGE
	sb.content_margin_left = 22
	sb.content_margin_right = 22
	sb.content_margin_top = 18
	sb.content_margin_bottom = 18
	_card.add_theme_stylebox_override("panel", sb)
	_center.add_child(_card)

	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 8)
	_card.add_child(col)

	_title = _label("", 24, C_INK)
	col.add_child(_title)
	_subtitle = _label("", 12, C_MUTED)
	col.add_child(_subtitle)
	_body = _label("", 14, C_INK)
	_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	col.add_child(_body)

	_lines_scroll = ScrollContainer.new()
	_lines_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_lines_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	_lines_scroll.custom_minimum_size = Vector2(0, 0)
	col.add_child(_lines_scroll)
	_lines_box = VBoxContainer.new()
	_lines_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_lines_box.add_theme_constant_override("separation", 4)
	_lines_scroll.add_child(_lines_box)

	_choices = HFlowContainer.new()
	_choices.add_theme_constant_override("h_separation", 8)
	_choices.add_theme_constant_override("v_separation", 8)
	col.add_child(_choices)

	_foot = _label("Esc 收起 · Tab 在层内切换", 11, C_MUTED)
	col.add_child(_foot)


func _build_splash() -> void:
	_splash = Control.new()
	_splash.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_splash.mouse_filter = Control.MOUSE_FILTER_STOP
	_splash.visible = false
	_splash.gui_input.connect(_on_splash_input)
	add_child(_splash)

	var bg := ColorRect.new()
	bg.color = Color(0.045, 0.041, 0.038, 1.0)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_splash.add_child(bg)

	var box := VBoxContainer.new()
	box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_theme_constant_override("separation", 14)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_splash.add_child(box)

	_splash_title = _label("归墟纪", 56, C_INK)
	_splash_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_splash_title.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(_splash_title)
	_splash_sub = _label("诸水皆归 · 一念开天", 16, C_MUTED)
	_splash_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_splash_sub.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(_splash_sub)

	var skip := _label("点击任意处跳过", 12, C_MUTED)
	skip.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	skip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	skip.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	skip.offset_left = -100
	skip.offset_right = 100
	skip.offset_top = -46
	skip.offset_bottom = -24
	_splash.add_child(skip)


# ------------------------------------------------------------------ 对外

## 由页签层每拍轮询调用。model 为空时自己去桥取。
func refresh(model: Dictionary = {}) -> void:
	if model.is_empty():
		model = CoreBridge.overlay()
	if model.is_empty():
		return
	_api = model
	_reduce_fx = bool(model.get("reduceFx", false))
	var gate: Variant = model.get("pause", {})
	_pause_gate = gate if typeof(gate) == TYPE_DICTIONARY else {}

	var overlays: Array = model.get("overlays", [])
	var top: Variant = null
	if overlays.size() > 0:
		top = overlays[overlays.size() - 1]
	if typeof(top) == TYPE_DICTIONARY:
		# TS 的强制浮层优先于本地暂停/设置;栈里不再留旧的本地层
		_local.clear()
		_render(top, false)
	elif not _local.is_empty():
		_render(_local[_local.size() - 1], true)
	else:
		_hide_modal()

	_maybe_start_splash(model.get("splash", {}))


## 页脚「暂停」入口:与 Vue 的 pauseGate 同一闸门,不许在强制浮层上再叠一层。
func open_pause() -> void:
	if not CoreBridge.available():
		CoreBridge.toast("核心桥未接上", "bad")
		return
	if _splash_active:
		return
	var gate := _pause_gate
	if gate.is_empty():
		gate = CoreBridge.overlay().get("pause", {})
	if not bool(gate.get("ok", false)):
		var hint := str(gate.get("hint", "此刻不能开暂停菜单"))
		CoreBridge.toast(hint, "info")
		return
	_local.clear()
	_local.append(_pause_item())
	_render(_local[0], true)


func open_settings() -> void:
	if _splash_active or not CoreBridge.available():
		return
	if _api.is_empty():
		refresh()
	if not bool(_pause_gate.get("ok", true)):
		CoreBridge.toast(str(_pause_gate.get("hint", "此刻不能开设置")), "info")
		return
	_local.clear()
	_local.append(_settings_item())
	_render(_local[0], true)


func blocking() -> bool:
	return _splash_active or _center.visible


func splash_active() -> bool:
	return _splash_active


# ------------------------------------------------------------------ 开屏

func _maybe_start_splash(info: Variant) -> void:
	if _splash_started or typeof(info) != TYPE_DICTIONARY:
		return
	_splash_started = true
	if bool(info.get("seen", true)):
		return
	_splash_left = maxf(0.5, float(info.get("durationMs", 6400)) / 1000.0)
	_splash_active = true
	_splash.visible = true
	_splash_title.text = str(info.get("title", "归墟纪"))
	_splash_sub.text = str(info.get("subtitle", ""))
	_splash.modulate.a = 1.0
	if not _reduce_fx:
		_splash_title.modulate.a = 0.0
		_splash_sub.modulate.a = 0.0
		var tw := create_tween()
		tw.set_parallel(true)
		tw.tween_property(_splash_title, "modulate:a", 1.0, 1.2)
		tw.tween_property(_splash_sub, "modulate:a", 1.0, 1.6)


func _process(delta: float) -> void:
	if not _splash_active:
		return
	_splash_left -= delta
	if _splash_left <= 0.0:
		_finish_splash()


func _on_splash_input(event: InputEvent) -> void:
	if not _splash_active:
		return
	if event is InputEventMouseButton and event.pressed:
		_finish_splash()
	elif event is InputEventKey and event.pressed and not event.echo:
		_finish_splash()


func _finish_splash() -> void:
	if not _splash_active:
		return
	_splash_active = false
	_splash.visible = false
	# 与 App.vue 同一格 sessionStorage:写一次,下次进来就不再放
	CoreBridge.command("splash.seen", "{}")


# ------------------------------------------------------------------ 渲染

func _pause_item() -> Dictionary:
	return {
		"kind": "pause",
		"title": "暂且歇手",
		"subtitle": "引擎照常走 —— 只是先把画面按住",
		"body": "",
		"lines": [],
		"choices": [
			{"label": "继续修行", "command": "__resume", "args": "{}", "disabled": false},
			{"label": "图例与说明", "command": "guide.open", "args": "{}", "disabled": false},
			{"label": "设置", "command": "__settings", "args": "{}", "disabled": false},
			{"label": "回主界面", "command": "__home", "args": "{}", "disabled": false}
		],
		"closable": true
	}


func _settings_item() -> Dictionary:
	var audio: Dictionary = _api.get("audio", {})
	var prefs: Dictionary = _api.get("prefs", {})
	var sfx_labels: Array = audio.get("sfxVolLabels", ["低", "中", "高"])
	var bgm_labels: Array = audio.get("bgmVolLabels", ["低", "中", "高"])
	var sfx_i := clampi(int(audio.get("sfxVol", 1)), 0, sfx_labels.size() - 1)
	var bgm_i := clampi(int(audio.get("bgmVol", 1)), 0, bgm_labels.size() - 1)
	var sec := int(prefs.get("autoSaveSec", 15))
	return {
		"kind": "settings",
		"title": "设置",
		"subtitle": "偏好即时生效,并写回 settings 分片",
		"body": "",
		"lines": [],
		"choices": [
			{"label": "减动效:" + _on_off(bool(prefs.get("reduceFx", false))), "command": "settings.set", "args": JSON.stringify({"key": "reduceFx", "v": not bool(prefs.get("reduceFx", false))}), "disabled": false},
			{"label": "音效:" + _on_off(bool(audio.get("sfxOn", false))), "command": "settings.set", "args": JSON.stringify({"key": "sfxOn", "v": not bool(audio.get("sfxOn", false))}), "disabled": false},
			{"label": "音效音量:" + str(sfx_labels[sfx_i]), "command": "settings.set", "args": JSON.stringify({"key": "sfxVol", "v": (sfx_i + 1) % sfx_labels.size()}), "disabled": false},
			{"label": "BGM:" + _on_off(bool(audio.get("bgmOn", false))), "command": "settings.set", "args": JSON.stringify({"key": "bgmOn", "v": not bool(audio.get("bgmOn", false))}), "disabled": false},
			{"label": "BGM 音量:" + str(bgm_labels[bgm_i]), "command": "settings.set", "args": JSON.stringify({"key": "bgmVol", "v": (bgm_i + 1) % bgm_labels.size()}), "disabled": false},
			{"label": "自动存档:" + _on_off(bool(prefs.get("autoSave", true))), "command": "settings.set", "args": JSON.stringify({"key": "autoSave", "v": not bool(prefs.get("autoSave", true))}), "disabled": false},
			{"label": "落盘节奏:%d 息" % sec, "command": "settings.set", "args": JSON.stringify({"key": "autoSaveSec", "v": _next_sec(sec)}), "disabled": false},
			{"label": "际遇自动确认:" + _on_off(bool(prefs.get("autoConfirmEvent", false))), "command": "settings.set", "args": JSON.stringify({"key": "autoConfirmEvent", "v": not bool(prefs.get("autoConfirmEvent", false))}), "disabled": false},
			{"label": "返回", "command": "__back", "args": "{}", "disabled": false}
		],
		"closable": true
	}


func _on_off(on: bool) -> String:
	return "开" if on else "关"


func _next_sec(sec: int) -> int:
	var steps := [10, 15, 30, 60]
	var i := steps.find(sec)
	return steps[(i + 1) % steps.size()] if i >= 0 else 15


func _render(item: Dictionary, from_local: bool) -> void:
	var sig := JSON.stringify(item)
	if sig == _current_sig and _center.visible:
		return
	if not _center.visible:
		_prev_focus = _focus_owner()
	_clear(_lines_box)
	_clear(_choices)
	_focus_buttons.clear()
	_focus_i = 0

	_title.text = str(item.get("title", ""))
	_subtitle.text = str(item.get("subtitle", ""))
	_subtitle.visible = _subtitle.text.length() > 0

	_body.text = str(item.get("body", ""))
	_body.visible = _body.text.length() > 0

	var lines: Array = item.get("lines", [])
	for line in lines:
		var l := _label("· " + str(line), 14, C_INK)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_lines_box.add_child(l)
	var line_h := clampf(float(lines.size()) * 28.0, 0.0, 320.0)
	_lines_scroll.custom_minimum_size = Vector2(0, line_h)
	_lines_scroll.visible = line_h > 0.0

	var choices: Array = item.get("choices", [])
	for c in choices:
		if typeof(c) != TYPE_DICTIONARY:
			continue
		var b := _choice_button(str(c.get("label", "")), bool(c.get("disabled", false)))
		var cmd := str(c.get("command", ""))
		var args := str(c.get("args", "{}"))
		b.pressed.connect(func() -> void: _send(cmd, args))
		_choices.add_child(b)
		if not bool(c.get("disabled", false)):
			_focus_buttons.append(b)

	var closable := bool(item.get("closable", false))
	_foot.text = ("Esc 收起 · Tab 在层内切换" if closable else "此项须先做完 · Tab 在层内切换")

	_card.modulate.a = 1.0 if _reduce_fx else 0.0
	_backdrop.modulate.a = 1.0 if _reduce_fx else 0.0
	_backdrop.visible = true
	_center.visible = true
	mouse_filter = Control.MOUSE_FILTER_STOP
	_current_sig = sig
	_current_from_local = from_local
	_current_item = item

	if not _reduce_fx:
		var tw := create_tween()
		tw.set_parallel(true)
		tw.tween_property(_card, "modulate:a", 1.0, 0.16)
		tw.tween_property(_backdrop, "modulate:a", 1.0, 0.16)
	_grab_first.call_deferred()


func _hide_modal() -> void:
	if not _center.visible:
		return
	_center.visible = false
	_backdrop.visible = false
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_current_sig = ""
	_current_item = {}
	_current_from_local = false
	_focus_buttons.clear()
	if _prev_focus != null and is_instance_valid(_prev_focus) and _prev_focus.visible:
		_prev_focus.grab_focus()
	_prev_focus = null


func _choice_button(text: String, disabled: bool) -> Button:
	var b := Button.new()
	b.text = text
	b.disabled = disabled
	b.focus_mode = Control.FOCUS_ALL
	b.add_theme_font_size_override("font_size", 14)
	b.add_theme_color_override("font_color", C_BRONZE_BRIGHT)
	b.add_theme_color_override("font_color_focus", C_INK)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.15, 0.135, 0.115, 1.0)
	sb.set_corner_radius_all(6)
	sb.border_width_left = 1
	sb.border_width_right = 1
	sb.border_width_top = 1
	sb.border_width_bottom = 1
	sb.border_color = Color(0.26, 0.22, 0.18, 1.0)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	var focus_sb := sb.duplicate() as StyleBoxFlat
	focus_sb.border_color = C_BRONZE_BRIGHT
	b.add_theme_stylebox_override("normal", sb)
	b.add_theme_stylebox_override("hover", focus_sb)
	b.add_theme_stylebox_override("pressed", sb)
	b.add_theme_stylebox_override("focus", focus_sb)
	return b


# ------------------------------------------------------------------ 焦点与关闭

func _focus_owner() -> Control:
	var vp := get_viewport()
	if vp == null:
		return null
	return vp.gui_get_focus_owner()


func _grab_first() -> void:
	if _focus_buttons.is_empty():
		return
	_focus_i = 0
	var b: Control = _focus_buttons[0]
	if b != null and b.visible:
		b.grab_focus()


func _cycle(dir: int) -> void:
	if _focus_buttons.is_empty():
		return
	var n := _focus_buttons.size()
	_focus_i = posmod(_focus_i + dir, n)
	var b: Control = _focus_buttons[_focus_i]
	if b != null and b.visible:
		b.grab_focus()


func _input(event: InputEvent) -> void:
	if _splash_active:
		# 开屏期间吞掉键盘/焦点流,避免焦点落到背后的页签上
		if event is InputEventKey and event.pressed and not event.echo:
			_finish_splash()
			get_viewport().set_input_as_handled()
		return
	if not _center.visible:
		return
	if event.is_action_pressed("ui_cancel"):
		if bool(_current_item.get("closable", false)):
			_close_top()
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("ui_focus_next"):
		_cycle(1)
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("ui_focus_prev"):
		_cycle(-1)
		get_viewport().set_input_as_handled()


## 遮罩点击:只有 closable 的层才关;强制阅读层点遮罩无反应(与 Vue 一致)
func _on_backdrop_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	if bool(_current_item.get("closable", false)):
		_close_top()
	get_viewport().set_input_as_handled()


func _close_top() -> void:
	if _current_from_local:
		_local.pop_back()
		if _local.is_empty():
			_hide_modal()
		else:
			_render(_local[_local.size() - 1], true)
		return
	var kind := str(_current_item.get("kind", ""))
	if kind.length() == 0:
		_hide_modal()
		return
	CoreBridge.command("overlay.close", JSON.stringify({"kind": kind}))
	refresh()


# ------------------------------------------------------------------ 发命令

func _send(cmd: String, args: String) -> void:
	match cmd:
		"__resume":
			_local.clear()
			_hide_modal()
			return
		"__settings":
			_local.append(_settings_item())
			_render(_local[_local.size() - 1], true)
			return
		"__back":
			_local.pop_back()
			if _local.is_empty():
				_hide_modal()
			else:
				_render(_local[_local.size() - 1], true)
			return
		"__home":
			_local.clear()
			_hide_modal()
			home_requested.emit()
			return

	if not CoreBridge.available():
		CoreBridge.toast("核心桥未接上", "bad")
		return
	var r := CoreBridge.command(cmd, args)
	if r.is_empty():
		CoreBridge.toast("命令无回执:%s" % cmd, "bad")
		return
	# 设置项点击后要重画同一层(开关/档位读的是新值)
	if cmd == "settings.set":
		_api = CoreBridge.overlay()
		if not _local.is_empty():
			_local[_local.size() - 1] = _settings_item()
			_render(_local[_local.size() - 1], true)
		return
	refresh()


# ------------------------------------------------------------------ 小工具

func _clear(node: Node) -> void:
	for child in node.get_children():
		node.remove_child(child)
		child.queue_free()


func _label(text: String, size: int, color: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l
