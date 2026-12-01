extends Control

## 一级页签 + 只读列表页(Phase 2)。
##
## 对应 Vue 版:App 底部页签栏 + TabHub + 修炼/人物/图鉴/行囊/洞府/坊市的列表。
## 数据全部来自 `CoreBridge.screen(path)`,本脚本只做三件事:
##   1. 画页签(顺序/文案/红点由 TS 侧冻结);
##   2. 画列表(虚拟滚动,只实例化可视区 + 2 行);
##   3. 维护 `?p=&tab=&book=` 深链与滚动复位。
##
## 一致性基线:
##  · 页签顺序/文案/红点 == Vue 底部栏与 TabHub;
##  · 默认落点 == 各页 activeTab 初值(主页/修炼、坊市/聚宝阁、洞府/建筑、行囊/装备);
##  · 一级页切换复位到顶部,二级/三级切换保留位置;再点当前一级页签回到顶部;
##  · 空态插画与文案 == InkEmpty;未迁移页显式提示,而不是静默空白。
## 口径冻结在 src/bridge/parity.spec.ts(SCREEN_KEYS / SCREEN_ROW_KEYS / SCREEN_TAB_KEYS)。

const POLL_SECONDS := 0.4
const ROW_H := 62.0
const FONT_CANDIDATES := [
	"res://assets/fonts/ui.woff2",
	"res://assets/fonts/ui.ttf",
	"res://assets/fonts/ui.otf",
]

const C_VOID := Color(0.078, 0.071, 0.063, 1.0)
const C_INK := Color(0.93, 0.89, 0.80)
const C_MUTED := Color(0.62, 0.60, 0.56)
const C_BRONZE := Color(0.72, 0.55, 0.35)
const C_BRONZE_BRIGHT := Color(0.85, 0.70, 0.45)
const C_JADE := Color(0.62, 0.82, 0.74)
const C_BLOOD := Color(0.86, 0.42, 0.38)

var _bridge_ok := false
var _frames := 0
var _polls := 0
var _renders := 0

var _path: Array = []
var _screen: Dictionary = {}
var _rows: Array = []

var _pool: Array = []
var _canvas: Control
var _scroll: ScrollContainer
var _empty_art: Control
var _empty_box: VBoxContainer
var _empty_label: Label
var _notice_box: PanelContainer
var _notice_label: Label
var _list_holder: Control

var _name_label: Label
var _realm_label: Label
var _stone_label: Label
var _fame_label: Label
var _age_label: Label
var _title_label: Label
var _hint_label: Label
var _crumb_label: Label
var _toast_box: VBoxContainer
var _footer: Label
var _error_label: Label
var _primary_bar: HBoxContainer
var _sub_bar: HFlowContainer
var _child_bar: HFlowContainer

# ---- Phase 3:战报层(只呈现,不结算;节奏由 TS 的战报快照决定) ----
var _battle_layer: Control
var _battle_title: Label
var _battle_clock: Label
var _battle_log_head: Label
var _battle_hp_self: ProgressBar
var _battle_hp_foe: ProgressBar
var _battle_hp_self_label: Label
var _battle_hp_foe_label: Label
var _battle_ally_box: HBoxContainer
var _battle_foe_box: HBoxContainer
var _battle_dmg: Label
var _battle_scroll: ScrollContainer
var _battle_log: VBoxContainer
var _battle_at := -1
var _battle_follow := true
var _battle_busy := false

# ---- Phase 5:弹层与体验层 ----
var _overlay: Control


## 空态水墨:与 Vue 的 InkEmpty 同一构图(孤月、远山、近山、水纹)。
## Godot 没有 SVG 运行时,这里用最少的 draw 调用复刻,不引入贴图。
class InkEmptyArt extends Control:
	var ink := Color(0.30, 0.27, 0.24, 1.0)
	var faint := Color(0.24, 0.22, 0.20, 1.0)
	var moon := Color(0.72, 0.62, 0.46, 0.55)

	func _draw() -> void:
		var w := size.x
		var h := size.y
		# 孤月
		draw_circle(Vector2(w * 0.68, h * 0.30), minf(w, h) * 0.11, moon)
		# 远山(细线)
		draw_polyline(PackedVector2Array([
			Vector2(0.08 * w, 0.72 * h), Vector2(0.26 * w, 0.46 * h),
			Vector2(0.40 * w, 0.66 * h), Vector2(0.54 * w, 0.40 * h),
			Vector2(0.74 * w, 0.70 * h), Vector2(0.92 * w, 0.52 * h)
		]), faint, 1.6, true)
		# 近山(实心淡墨)
		draw_colored_polygon(PackedVector2Array([
			Vector2(0.10 * w, 0.86 * h), Vector2(0.30 * w, 0.60 * h),
			Vector2(0.46 * w, 0.82 * h), Vector2(0.62 * w, 0.56 * h),
			Vector2(0.86 * w, 0.86 * h)
		]), Color(ink.r, ink.g, ink.b, 0.55))
		# 水纹
		for i in 3:
			var y := (0.90 + 0.045 * i) * h
			var inset := 0.14 * w + i * 0.05 * w
			draw_line(Vector2(inset, y), Vector2(w - inset, y), Color(faint.r, faint.g, faint.b, 0.5), 1.0)


## 战报场景底:与 Vue 战斗页的纯墨景同构(夜、孤月、远山、地面)。
class BattleStageArt extends Control:
	func _draw() -> void:
		var w := size.x
		var h := size.y
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.085, 0.078, 0.070, 1.0))
		draw_circle(Vector2(w * 0.74, h * 0.28), minf(w, h) * 0.10, Color(0.78, 0.66, 0.46, 0.45))
		draw_polyline(PackedVector2Array([
			Vector2(0.02 * w, 0.74 * h), Vector2(0.20 * w, 0.50 * h),
			Vector2(0.38 * w, 0.70 * h), Vector2(0.56 * w, 0.46 * h),
			Vector2(0.76 * w, 0.72 * h), Vector2(0.98 * w, 0.54 * h)
		]), Color(0.20, 0.18, 0.16, 0.9), 1.5, true)
		draw_line(Vector2(0, 0.86 * h), Vector2(w, 0.86 * h), Color(0.24, 0.21, 0.18, 0.9), 1.0)



func _process(_delta: float) -> void:
	_frames += 1
	# 首帧一次性的「可交互」标记:压测据此量首屏时间。
	# 放在第一帧而不是 _ready 里,是因为 _ready 时画面还没上屏。
	if _frames == 1:
		print("[tabhub] ready")
	# 第 3 帧才收起 HTML 启动骨架:第 1 帧可能就是一张还没铺满的黑画布,
	# 提前收会闪一下黑的。整段只判一次等值,不新增逐帧逻辑。
	if _frames == 3:
		CoreBridge.shell_first_frame()
	if _frames % 10 == 0:
		_footer.text = _footer_text()
	if _frames % 120 == 0:
		print("[tabhub] frames=%d fps=%d polls=%d renders=%d bridge=%s path=%s" % [
			_frames, Engine.get_frames_per_second(), _polls, _renders, str(_bridge_ok),
			"/".join(_path)
		])


func _footer_text() -> String:
	return "桥 v%d · %s · %d FPS · f%d p%d r%d" % [
		int(_screen.get("v", 0)), "/".join(_path),
		Engine.get_frames_per_second(), _frames, _polls, _renders
	]


func _ready() -> void:
	# 与 HUD 一致:静态界面不跑满刷新率
	Engine.max_fps = 60
	_apply_font()
	_build_ui()
	CoreBridge.snapshot_changed.connect(_on_snapshot)
	_bridge_ok = CoreBridge.available()
	if not _bridge_ok:
		_error_label.text = CoreBridge.last_error
		_error_label.visible = true

	# 自检开关必须在回写 URL 之前读 —— `_go` 会把 query 归一成 p/tab/book,`demo` 会被抹掉
	var demo := CoreBridge.demo_battle()
	# 深链是入口:URL 里写什么就先落哪里,然后统一回写规范化路径
	var initial := CoreBridge.deep_link()
	_go(initial, true, false)
	# `?demo=battle`:与页脚「演示战报」同一个入口,供真实浏览器实测滚动/伤害数字
	if demo:
		_on_demo_battle.call_deferred()

	var timer := Timer.new()
	timer.wait_time = POLL_SECONDS
	timer.autostart = true
	timer.timeout.connect(_poll)
	add_child(timer)
	_poll()

	resized.connect(_on_resized)


func _apply_font() -> void:
	for path in FONT_CANDIDATES:
		if not ResourceLoader.exists(path):
			continue
		var res: Resource = load(path)
		if res is Font:
			var th := Theme.new()
			th.default_font = res
			th.default_font_size = 18
			theme = th
			return


# ------------------------------------------------------------------ 建 UI

func _build_ui() -> void:
	var bg := ColorRect.new()
	bg.color = C_VOID
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)

	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 18)
	margin.add_theme_constant_override("margin_right", 18)
	margin.add_theme_constant_override("margin_top", 18)
	margin.add_theme_constant_override("margin_bottom", 14)
	add_child(margin)

	var root := VBoxContainer.new()
	root.add_theme_constant_override("separation", 10)
	margin.add_child(root)

	root.add_child(_build_header())
	root.add_child(_rule())

	_crumb_label = _label("", 12, C_MUTED)
	root.add_child(_crumb_label)

	var head_row := HBoxContainer.new()
	head_row.add_theme_constant_override("separation", 10)
	root.add_child(head_row)
	_title_label = _label("", 22, C_INK)
	head_row.add_child(_title_label)
	_hint_label = _label("", 12, C_MUTED)
	_hint_label.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	_hint_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head_row.add_child(_hint_label)

	_sub_bar = HFlowContainer.new()
	_sub_bar.add_theme_constant_override("h_separation", 6)
	_sub_bar.add_theme_constant_override("v_separation", 4)
	root.add_child(_sub_bar)

	_child_bar = HFlowContainer.new()
	_child_bar.add_theme_constant_override("h_separation", 6)
	_child_bar.add_theme_constant_override("v_separation", 4)
	root.add_child(_child_bar)

	_list_holder = Control.new()
	_list_holder.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(_list_holder)

	_scroll = ScrollContainer.new()
	_scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	_list_holder.add_child(_scroll)
	var sb := _scroll.get_v_scroll_bar()
	sb.value_changed.connect(_on_scroll_changed)

	_canvas = Control.new()
	_canvas.mouse_filter = Control.MOUSE_FILTER_PASS
	_scroll.add_child(_canvas)

	_empty_box = VBoxContainer.new()
	_empty_box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_empty_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_empty_box.add_theme_constant_override("separation", 8)
	_empty_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_list_holder.add_child(_empty_box)

	_empty_art = InkEmptyArt.new()
	_empty_art.custom_minimum_size = Vector2(260, 132)
	_empty_art.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_empty_box.add_child(_empty_art)

	_empty_label = _label("", 15, C_MUTED)
	_empty_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_empty_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_empty_label.custom_minimum_size = Vector2(0, 0)
	_empty_box.add_child(_empty_label)

	_notice_box = PanelContainer.new()
	_notice_box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_notice_box.visible = false
	var nsb := StyleBoxFlat.new()
	nsb.bg_color = Color(0.11, 0.10, 0.09, 0.92)
	nsb.set_corner_radius_all(8)
	nsb.content_margin_left = 16
	nsb.content_margin_right = 16
	nsb.content_margin_top = 12
	nsb.content_margin_bottom = 12
	nsb.border_width_left = 1
	nsb.border_color = Color(0.32, 0.28, 0.23, 1.0)
	_notice_box.add_theme_stylebox_override("panel", nsb)
	_list_holder.add_child(_notice_box)
	_notice_label = _label("", 14, C_MUTED)
	_notice_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_notice_label.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	_notice_box.add_child(_notice_label)

	root.add_child(_rule())
	root.add_child(_build_footer())
	root.add_child(_build_primary_bar())

	# 战报层最后挂,盖住页签与列表;关闭即隐藏,不销毁(再次演示无需重建)
	_build_battle_layer()
	add_child(_battle_layer)

	# Phase 5:弹层最后挂,盖住战报与页签;开屏也在这一层里
	_overlay = preload("res://scripts/OverlayLayer.gd").new()
	add_child(_overlay)
	_overlay.home_requested.connect(_on_overlay_home)


func _build_header() -> Control:
	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 10)

	_name_label = _label("", 24, C_INK)
	head.add_child(_name_label)
	_realm_label = _label("", 14, C_BRONZE_BRIGHT)
	_realm_label.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	head.add_child(_realm_label)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(spacer)

	_stone_label = _label("", 15, Color(0.72, 0.88, 0.96))
	_fame_label = _label("", 15, C_BRONZE_BRIGHT)
	_age_label = _label("", 15, C_MUTED)
	for l in [_stone_label, _fame_label, _age_label]:
		l.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
		head.add_child(l)

	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 6)
	col.add_child(head)

	_error_label = _label("", 12, C_BLOOD)
	_error_label.visible = false
	_error_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	col.add_child(_error_label)

	_toast_box = VBoxContainer.new()
	_toast_box.add_theme_constant_override("separation", 2)
	col.add_child(_toast_box)

	return col


func _build_footer() -> Control:
	var foot := HBoxContainer.new()
	foot.add_theme_constant_override("separation", 8)
	_footer = _label("", 11, C_MUTED)
	_footer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_footer.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	foot.add_child(_footer)
	var save := _button("立即存档", 12)
	save.pressed.connect(_on_save)
	foot.add_child(save)
	var step := _button("推进一拍", 12)
	step.pressed.connect(_on_tick)
	foot.add_child(step)
	var demo := _button("演示战报", 12)
	demo.pressed.connect(_on_demo_battle)
	foot.add_child(demo)
	var pause := _button("暂停", 12)
	pause.pressed.connect(func() -> void: _overlay.open_pause())
	foot.add_child(pause)
	var settings := _button("设置", 12)
	settings.pressed.connect(func() -> void: _overlay.open_settings())
	foot.add_child(settings)
	return foot


func _build_primary_bar() -> Control:
	_primary_bar = HBoxContainer.new()
	_primary_bar.add_theme_constant_override("separation", 4)
	return _primary_bar


# ------------------------------------------------------------------ 战报(Phase 3)

## 只读战报层:滚动容器 + 伤害条目 + 双方血条 + 共享时钟读数。
## **不新建 Timer** —— 刷新沿用页签那一条 0.4s 轮询;战报节奏由 TS 快照决定。
func _build_battle_layer() -> void:
	_battle_layer = PanelContainer.new()
	_battle_layer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_battle_layer.visible = false
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.062, 0.057, 0.052, 0.985)
	sb.content_margin_left = 18
	sb.content_margin_right = 18
	sb.content_margin_top = 14
	sb.content_margin_bottom = 14
	_battle_layer.add_theme_stylebox_override("panel", sb)

	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 8)
	_battle_layer.add_child(col)

	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 10)
	_battle_title = _label("", 20, C_INK)
	top.add_child(_battle_title)
	_battle_clock = _label("", 12, C_MUTED)
	_battle_clock.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_battle_clock.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	top.add_child(_battle_clock)
	var close := _button("离开", 13)
	close.pressed.connect(_close_battle)
	top.add_child(close)
	col.add_child(top)

	var stage := Control.new()
	stage.custom_minimum_size = Vector2(0, 158)
	col.add_child(stage)
	var art := BattleStageArt.new()
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	stage.add_child(art)

	var sm := MarginContainer.new()
	sm.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	sm.add_theme_constant_override("margin_left", 14)
	sm.add_theme_constant_override("margin_right", 14)
	sm.add_theme_constant_override("margin_top", 8)
	sm.add_theme_constant_override("margin_bottom", 8)
	stage.add_child(sm)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 16)
	sm.add_child(row)

	var ally_col := VBoxContainer.new()
	ally_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ally_col.add_theme_constant_override("separation", 4)
	ally_col.add_child(_label("我方", 12, C_JADE))
	_battle_ally_box = HBoxContainer.new()
	_battle_ally_box.add_theme_constant_override("separation", 8)
	ally_col.add_child(_battle_ally_box)
	row.add_child(ally_col)

	var foe_col := VBoxContainer.new()
	foe_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	foe_col.add_theme_constant_override("separation", 4)
	foe_col.add_child(_label("敌方", 12, C_BLOOD))
	_battle_foe_box = HBoxContainer.new()
	_battle_foe_box.add_theme_constant_override("separation", 8)
	foe_col.add_child(_battle_foe_box)
	row.add_child(foe_col)

	_battle_dmg = _label("", 30, C_BRONZE_BRIGHT)
	_battle_dmg.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_battle_dmg.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_battle_dmg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_battle_dmg.set_anchors_preset(Control.PRESET_CENTER)
	_battle_dmg.offset_left = -90
	_battle_dmg.offset_right = 90
	_battle_dmg.offset_top = -26
	_battle_dmg.offset_bottom = 26
	stage.add_child(_battle_dmg)

	var hp_row := HBoxContainer.new()
	hp_row.add_theme_constant_override("separation", 16)
	col.add_child(hp_row)
	var self_col := VBoxContainer.new()
	self_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	self_col.add_theme_constant_override("separation", 3)
	_battle_hp_self_label = _label("我方 —", 12, C_JADE)
	self_col.add_child(_battle_hp_self_label)
	_battle_hp_self = _hp_bar(C_JADE)
	self_col.add_child(_battle_hp_self)
	hp_row.add_child(self_col)
	var foe_hp_col := VBoxContainer.new()
	foe_hp_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	foe_hp_col.add_theme_constant_override("separation", 3)
	_battle_hp_foe_label = _label("敌方 —", 12, C_BLOOD)
	foe_hp_col.add_child(_battle_hp_foe_label)
	_battle_hp_foe = _hp_bar(C_BLOOD)
	foe_hp_col.add_child(_battle_hp_foe)
	hp_row.add_child(foe_hp_col)

	_battle_log_head = _label("", 12, C_MUTED)
	col.add_child(_battle_log_head)

	_battle_scroll = ScrollContainer.new()
	_battle_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_battle_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_battle_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	col.add_child(_battle_scroll)
	_battle_log = VBoxContainer.new()
	_battle_log.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_battle_log.add_theme_constant_override("separation", 3)
	_battle_scroll.add_child(_battle_log)
	_battle_scroll.get_v_scroll_bar().value_changed.connect(_on_battle_scroll)


func _hp_bar(fill: Color) -> ProgressBar:
	var p := ProgressBar.new()
	p.show_percentage = false
	p.min_value = 0.0
	p.max_value = 1.0
	p.value = 1.0
	p.custom_minimum_size = Vector2(0, 10)
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(0.16, 0.145, 0.13, 1.0)
	bg.set_corner_radius_all(4)
	p.add_theme_stylebox_override("background", bg)
	var fg := StyleBoxFlat.new()
	fg.bg_color = fill
	fg.set_corner_radius_all(4)
	p.add_theme_stylebox_override("fill", fg)
	return p


func _on_demo_battle() -> void:
	if not _bridge_ok:
		CoreBridge.toast("核心桥未接上", "bad")
		return
	var model := CoreBridge.battle(1)
	if model.is_empty() or not bool(model.get("present", false)):
		CoreBridge.toast("战报生成失败", "bad")
		return
	_battle_layer.visible = true
	_battle_follow = true
	_apply_battle(model)
	CoreBridge.toast("战报为自检回放 · 不落盘", "info")


func _close_battle() -> void:
	_battle_layer.visible = false


## 战报层的刷新沿用页签轮询:读到新 at 才重绘,同一条战报不重复创建节点。
func _refresh_battle() -> void:
	if not _bridge_ok:
		return
	var m := CoreBridge.battle(-1)
	if m.is_empty() or not bool(m.get("present", false)):
		return
	if int(m.get("at", 0)) == _battle_at:
		return
	_apply_battle(m)


func _apply_battle(m: Dictionary) -> void:
	_battle_at = int(m.get("at", 0))
	_battle_title.text = str(m.get("title", "战报"))
	_battle_clock.text = "%s · 轮询 #%d · %d FPS" % [
		_clock_of(_battle_at), _polls, Engine.get_frames_per_second()
	]

	var hp: Variant = m.get("maxHp", null)
	var pmax := 0
	var emax := 0
	if typeof(hp) == TYPE_DICTIONARY:
		pmax = int(hp.get("player", 0))
		emax = int(hp.get("enemy", 0))

	var lines: Array = m.get("lines", [])
	var last: Dictionary = {}
	if lines.size() > 0 and typeof(lines[lines.size() - 1]) == TYPE_DICTIONARY:
		last = lines[lines.size() - 1]
	var php := clampf(float(last.get("php", 1.0)), 0.0, 1.0)
	var ehp := clampf(float(last.get("ehp", 1.0)), 0.0, 1.0)
	var focus := int(last.get("foeIdx", -1))
	var shp: Variant = last.get("shp", [])

	var ally: Array = []
	ally.append({
		"name": str(m.get("playerName", "我方")),
		"icon": "☯",
		"maxHp": pmax
	})
	var squad: Variant = m.get("squad", [])
	if typeof(squad) == TYPE_ARRAY:
		ally.append_array(squad)
	_fill_units(_battle_ally_box, ally, -1, shp)
	var foes: Variant = m.get("foes", [])
	_fill_units(_battle_foe_box, foes, focus, [])

	_battle_hp_self.value = php
	_battle_hp_foe.value = ehp
	_battle_hp_self_label.text = _hp_text("我方", php, pmax)
	_battle_hp_foe_label.text = _hp_text("敌方", ehp, emax)

	var keep_follow := _battle_follow
	_battle_busy = true
	_clear(_battle_log)
	var last_dmg := 0
	var last_side := "e"
	for item in lines:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var text := str(item.get("text", ""))
		var dmg := int(item.get("dmg", 0))
		var side := str(item.get("side", "sys"))
		var kind := str(item.get("t", "info"))
		var color := C_MUTED
		if kind == "phase" or kind == "win" or kind == "lose":
			color = C_BRONZE_BRIGHT
		elif side == "p":
			color = C_JADE
		elif side == "e":
			color = C_BLOOD
		if dmg > 0 and kind != "heal":
			text += "  −%d" % dmg
			last_dmg = dmg
			last_side = side
		var l := _label(text, 13, color)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_battle_log.add_child(l)

	if last_dmg > 0:
		_battle_dmg.text = "−%d" % last_dmg
		_battle_dmg.add_theme_color_override("font_color", C_BRONZE_BRIGHT if last_side == "p" else C_BLOOD)
		_battle_dmg.modulate.a = 1.0
		var tw := create_tween()
		tw.tween_property(_battle_dmg, "modulate:a", 0.2, 0.5)
	else:
		_battle_dmg.text = ""

	_battle_log_head.text = "战报 · %d 行 · %d 段 · %s" % [
		lines.size(), int(m.get("phaseCount", 0)), "胜" if bool(m.get("win", false)) else "负"
	]
	_battle_follow = keep_follow
	_battle_scroll_to_bottom.call_deferred(keep_follow)


func _fill_units(box: HBoxContainer, arr: Variant, focus: int, shp: Variant) -> void:
	_clear(box)
	if typeof(arr) != TYPE_ARRAY:
		return
	for i in arr.size():
		var u: Variant = arr[i]
		if typeof(u) != TYPE_DICTIONARY:
			continue
		var pct := -1.0
		if typeof(shp) == TYPE_ARRAY and i < shp.size():
			pct = float(shp[i])
		var dead := focus >= 0 and int(i) < focus
		box.add_child(_unit_chip(u, pct, dead))


func _unit_chip(u: Dictionary, pct: float, dead: bool) -> Control:
	var v := VBoxContainer.new()
	v.custom_minimum_size = Vector2(78, 0)
	v.add_theme_constant_override("separation", 2)

	var avatar := PanelContainer.new()
	avatar.custom_minimum_size = Vector2(44, 44)
	avatar.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.14, 0.13, 0.115, 1.0)
	sb.set_corner_radius_all(22)
	sb.set_border_width_all(1)
	sb.border_color = Color(0.32, 0.28, 0.22, 1.0)
	avatar.add_theme_stylebox_override("panel", sb)
	var icon := _label(str(u.get("icon", "")), 20, C_INK)
	icon.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	icon.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	avatar.add_child(icon)
	v.add_child(avatar)

	var name_label := _label(str(u.get("name", "")), 12, C_INK)
	name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	v.add_child(name_label)

	var hp_label := _label(_chip_hp_text(u, pct), 10, C_MUTED)
	hp_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(hp_label)

	if dead or (pct >= 0.0 and pct <= 0.0):
		v.modulate = Color(1, 1, 1, 0.3)
	return v


func _chip_hp_text(u: Dictionary, pct: float) -> String:
	if pct >= 0.0:
		return "%d%%" % int(round(pct * 100.0))
	var max_hp := int(u.get("maxHp", 0))
	return "" if max_hp <= 0 else "气血 " + _num(max_hp)


func _hp_text(label: String, pct: float, max_hp: int) -> String:
	var tail := "" if max_hp <= 0 else " · " + _num(max_hp)
	return "%s %d%%%s" % [label, int(round(pct * 100.0)), tail]


func _clock_of(ms: int) -> String:
	if ms <= 0:
		return "战报时刻 —"
	var tz := Time.get_time_zone_from_system()
	var sec := int(ms / 1000) + int(tz.get("bias", 0)) * 60
	var d := Time.get_datetime_dict_from_unix_time(sec)
	return "战报时刻 %02d:%02d:%02d" % [
		int(d.get("hour", 0)), int(d.get("minute", 0)), int(d.get("second", 0))
	]


func _on_battle_scroll(value: float) -> void:
	if _battle_busy:
		return
	var bar := _battle_scroll.get_v_scroll_bar()
	_battle_follow = value >= maxf(0.0, bar.max_value - bar.page) - 12.0


## 跟随到底:等两帧让容器完成排版再滚,避免用旧高度算位置。
func _battle_scroll_to_bottom(follow: bool) -> void:
	await get_tree().process_frame
	await get_tree().process_frame
	if follow:
		var bar := _battle_scroll.get_v_scroll_bar()
		bar.value = maxf(0.0, bar.max_value - bar.page)
	_battle_follow = follow
	_battle_busy = false


# ------------------------------------------------------------------ 页签

func _rebuild_primary_bar(tabs: Array, active: String) -> void:
	_clear(_primary_bar)
	for item in tabs:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var key := str(item.get("key", ""))
		var b := _tab_button(str(item.get("label", "")), key == active, 15)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.add_theme_font_size_override("font_size", 15)
		var pressed_key := key
		b.pressed.connect(func() -> void: _on_primary_pressed(pressed_key))
		_primary_bar.add_child(b)
		if bool(item.get("dot", false)):
			_attach_dot(b)


func _rebuild_sub_bar(tabs: Array, active: String) -> void:
	_clear(_sub_bar)
	_sub_bar.visible = tabs.size() > 0
	for item in tabs:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var key := str(item.get("key", ""))
		var b := _tab_button(str(item.get("label", "")), key == active, 13)
		var pressed_key := key
		b.pressed.connect(func() -> void: _on_sub_pressed(pressed_key))
		_sub_bar.add_child(b)
		if bool(item.get("dot", false)):
			_attach_dot(b)


func _rebuild_child_bar(tabs: Array, active: String) -> void:
	_clear(_child_bar)
	_child_bar.visible = tabs.size() > 0
	for item in tabs:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var key := str(item.get("key", ""))
		var b := _tab_button(str(item.get("label", "")), key == active, 12)
		var pressed_key := key
		b.pressed.connect(func() -> void: _on_child_pressed(pressed_key))
		_child_bar.add_child(b)


func _tab_button(text: String, active: bool, size: int) -> Button:
	var b := Button.new()
	b.text = text
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", size)
	b.add_theme_color_override("font_color", C_BRONZE_BRIGHT if active else C_MUTED)
	b.add_theme_color_override("font_hover_color", C_INK)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.13, 0.12, 0.10, 1.0) if active else Color(0, 0, 0, 0)
	sb.set_corner_radius_all(6)
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	if active:
		sb.border_width_bottom = 2
		sb.border_color = C_BRONZE_BRIGHT
	b.add_theme_stylebox_override("normal", sb)
	b.add_theme_stylebox_override("hover", sb)
	b.add_theme_stylebox_override("pressed", sb)
	return b


func _attach_dot(b: Button) -> void:
	var dot := Panel.new()
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sb := StyleBoxFlat.new()
	sb.bg_color = C_BLOOD
	sb.set_corner_radius_all(3)
	dot.add_theme_stylebox_override("panel", sb)
	dot.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	dot.offset_left = -9
	dot.offset_right = -3
	dot.offset_top = 5
	dot.offset_bottom = 11
	b.add_child(dot)


# ------------------------------------------------------------------ 导航

func _on_primary_pressed(key: String) -> void:
	var same: bool = _path.size() > 0 and str(_path[0]) == key
	_go([key], false, same)


func _on_sub_pressed(key: String) -> void:
	if _path.is_empty():
		return
	_go([_path[0], key], false, false)


func _on_child_pressed(key: String) -> void:
	if _path.size() < 2:
		return
	_go([_path[0], _path[1], key], false, false)


## `to_top = true` 时强制回到顶部(一级页切换 / 再点当前一级页签)
func _go(request: Array, initial: bool, to_top: bool) -> void:
	var joined := "/".join(request)
	var next := CoreBridge.screen(joined)
	if next.is_empty():
		return
	var new_path: Array = next.get("path", [])
	if new_path.is_empty():
		return
	var primary_changed: bool = initial or _path.is_empty() or str(new_path[0]) != str(_path[0])
	_path = new_path
	_screen = next
	# 回写**规范化后的**路径:只点一级页签也要带上默认子页,深链才能表达完整落点
	CoreBridge.set_deep_link("/".join(_path))

	_rebuild_primary_bar(CoreBridge.primary_tabs(), str(_path[0]))
	_rebuild_sub_bar(next.get("tabs", []), str(next.get("active", "")))
	_rebuild_child_bar(next.get("children", []), str(next.get("childActive", "")))
	_apply_screen()

	if primary_changed or to_top:
		_scroll.scroll_vertical = 0
	_layout_rows()


func _apply_screen() -> void:
	_title_label.text = str(_screen.get("title", ""))
	_hint_label.text = str(_screen.get("hint", ""))
	_crumb_label.text = " · ".join(_path)

	var rows: Variant = _screen.get("rows", [])
	_rows = rows if typeof(rows) == TYPE_ARRAY else []

	var migrated := bool(_screen.get("migrated", true))
	var empty_text := str(_screen.get("empty", ""))
	var missing := str(_screen.get("missing", ""))

	var is_empty := _rows.is_empty()
	_scroll.visible = not is_empty
	_empty_box.visible = is_empty
	_notice_box.visible = is_empty and not migrated
	_empty_label.text = empty_text
	_notice_label.text = missing if not migrated else ""
	_empty_art.visible = is_empty

	var total := float(_rows.size()) * ROW_H
	_canvas.custom_minimum_size = Vector2(0, total)
	if _canvas.size.y != total:
		_canvas.size = Vector2(maxf(_canvas.size.x, _scroll.size.x - 16), total)


# ------------------------------------------------------------------ 虚拟滚动

func _on_scroll_changed(_value: float) -> void:
	_layout_rows()


func _on_resized() -> void:
	_layout_rows()


func _layout_rows() -> void:
	if _canvas == null:
		return
	var width := maxf(_scroll.size.x - 16, 240.0)
	var top := float(_scroll.scroll_vertical)
	var need := int(ceil(_scroll.size.y / ROW_H)) + 3
	while _pool.size() < need:
		var row := _make_row()
		_canvas.add_child(row)
		_pool.append(row)

	for i in _pool.size():
		var row: PanelContainer = _pool[i]
		var idx := int(floor(top / ROW_H)) + i
		if idx < 0 or idx >= _rows.size():
			row.visible = false
			continue
		row.visible = true
		row.position = Vector2(0, float(idx) * ROW_H)
		row.size = Vector2(width, ROW_H - 6)
		_fill_row(row, _rows[idx])


func _make_row() -> PanelContainer:
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.115, 0.105, 0.095, 1.0)
	sb.set_corner_radius_all(6)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	sb.border_width_left = 1
	sb.border_color = Color(0.20, 0.18, 0.16, 1.0)
	p.add_theme_stylebox_override("panel", sb)

	var h := HBoxContainer.new()
	h.name = "H"
	h.add_theme_constant_override("separation", 10)
	p.add_child(h)

	var v := VBoxContainer.new()
	v.name = "V"
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation", 2)
	h.add_child(v)

	var title := _label("", 16, C_INK)
	title.name = "T"
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	v.add_child(title)

	var sub := _label("", 12, C_MUTED)
	sub.name = "S"
	sub.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	v.add_child(sub)

	var meta := _label("", 14, C_BRONZE_BRIGHT)
	meta.name = "M"
	meta.custom_minimum_size = Vector2(112, 0)
	meta.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	meta.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	meta.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	h.add_child(meta)

	# Phase 4:行内命令按钮。行是池化复用的,所以按钮只连一次,
	# 点击时从节点 meta 读「当前这一行」的命令 —— 不能用填充时闭包捕获的旧值。
	var act := _button("", 12)
	act.name = "A"
	act.custom_minimum_size = Vector2(52, 0)
	act.set_meta("act", "")
	act.set_meta("arg", "{}")
	act.pressed.connect(func() -> void:
		_run_row_command(str(act.get_meta("act", "")), str(act.get_meta("arg", "{}")))
	)
	h.add_child(act)
	return p


func _fill_row(row: PanelContainer, data: Variant) -> void:
	if typeof(data) != TYPE_DICTIONARY:
		return
	var title: Label = row.get_node("H/V/T")
	var sub: Label = row.get_node("H/V/S")
	var meta: Label = row.get_node("H/M")
	title.text = str(data.get("title", ""))
	sub.text = str(data.get("sub", ""))
	meta.text = str(data.get("meta", ""))
	var tone := str(data.get("tone", "ink"))
	title.add_theme_color_override("font_color", _tone_color(tone))
	sub.visible = sub.text.length() > 0
	meta.visible = meta.text.length() > 0
	sub.add_theme_color_override("font_color", C_MUTED if tone != "bad" else C_BLOOD)
	row.modulate = Color(1, 1, 1, 0.55) if bool(data.get("locked", false)) else Color(1, 1, 1, 1)

	var act: Button = row.get_node("H/A")
	var act_id := str(data.get("act", ""))
	act.set_meta("act", act_id)
	act.set_meta("arg", str(data.get("arg", "{}")))
	act.text = _act_label(act_id)
	act.visible = act_id.length() > 0
	act.disabled = bool(data.get("locked", false))


## 行内按钮的短文案。只认白名单命令 —— 出现没登记的 act 就是接线出错,
## 这里让它显示原文,页面上能一眼看出来(而不是静默画个空按钮)。
func _act_label(act: String) -> String:
	match act:
		"market.buy":
			return "购"
		"dongfu.openPlot":
			return "开拓"
		"dongfu.exchangeSoil":
			return "兑土"
		"dongfu.buySeed":
			return "买种"
		"dongfu.plant":
			return "播种"
		"dongfu.harvest":
			return "收获"
		"dongfu.boost":
			return "催熟"
		"dongfu.harvestAll":
			return "收尽"
		"dongfu.plantAll":
			return "补种"
		"sect.join":
			return "拜入"
		"sect.leave":
			return "脱离"
		"sect.donate":
			return "捐纳"
		"sect.redeem":
			return "兑换"
		"sect.claimPoint":
			return "占取"
		"sect.abandonPoint":
			return "弃守"
		"inventory.usePill":
			return "服用"
		_:
			return act


## Phase 4:把一行的写命令交给 TS 白名单执行。
## 成功/失败的提示由 TS 侧统一发(与 Vue 逐字一致),这里只负责刷新 ——
## 不在 Godot 里再写一份文案,否则两套提示一定会漂。
func _run_row_command(act: String, arg: String) -> void:
	if act.length() == 0:
		return
	if not _bridge_ok:
		CoreBridge.toast("核心桥未接上", "bad")
		return
	var r := CoreBridge.command(act, arg)
	if r.is_empty():
		CoreBridge.toast("命令无回执:%s" % act, "bad")
		return
	# 立即重读:快照(toast/灵石)与当前页行(已售出/已种下/贡献变化)
	_poll()
	_go(_path, false, false)


func _tone_color(tone: String) -> Color:
	match tone:
		"bronze":
			return C_BRONZE_BRIGHT
		"good":
			return Color(0.55, 0.88, 0.66)
		"bad":
			return C_BLOOD
		"muted":
			return C_MUTED
		_:
			return C_INK


# ------------------------------------------------------------------ 快照与自证

func _poll() -> void:
	_polls += 1
	if _bridge_ok:
		CoreBridge.refresh()
		if _battle_layer.visible:
			_refresh_battle()
		if _overlay != null:
			_overlay.refresh()


## 暂停菜单里的「回主界面」:与底部主页页签同一落点
func _on_overlay_home() -> void:
	_go(["home"], false, true)


func _on_snapshot(s: Dictionary) -> void:
	_renders += 1
	if s.is_empty():
		return
	_name_label.text = str(s.get("name", ""))
	_realm_label.text = str(s.get("realm", ""))
	_stone_label.text = "灵石 " + _fmt_gn(s.get("stone", {}))
	_fame_label.text = "名声 " + _fmt_gn(s.get("fame", {}))
	_age_label.text = "年岁 %s / %s" % [_num(s.get("ageYears", 0)), _num(s.get("lifespan", 0))]
	_footer.text = _footer_text()
	_render_toasts(s.get("toasts", []))


func _render_toasts(list: Variant) -> void:
	for child in _toast_box.get_children():
		child.queue_free()
	if typeof(list) != TYPE_ARRAY:
		return
	for item in list:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var l := _label("· " + str(item.get("text", "")), 13, _toast_color(str(item.get("tone", "info"))))
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		_toast_box.add_child(l)


func _toast_color(tone: String) -> Color:
	match tone:
		"good":
			return Color(0.55, 0.88, 0.66)
		"bad":
			return C_BLOOD
		_:
			return Color(0.78, 0.78, 0.74)


func _on_save() -> void:
	var ok := CoreBridge.flush()
	CoreBridge.toast("已存档" if ok else "存档失败", "good" if ok else "bad")
	_poll()


func _on_tick() -> void:
	CoreBridge.tick(0)
	_poll()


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


func _button(text: String, size: int) -> Button:
	var b := Button.new()
	b.text = text
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", size)
	b.add_theme_color_override("font_color", C_BRONZE_BRIGHT)
	return b


func _rule() -> ColorRect:
	var r := ColorRect.new()
	r.color = Color(0.24, 0.21, 0.18, 1.0)
	r.custom_minimum_size = Vector2(0, 1)
	return r


func _fmt_gn(v: Variant) -> String:
	if typeof(v) != TYPE_DICTIONARY:
		return "—"
	var m := float(v.get("m", 0))
	var e := int(v.get("e", 0))
	if e == 0:
		return _num(m)
	return "%.2fe%d" % [m, e]


func _num(v: Variant) -> String:
	var f := float(v)
	if not is_finite(f):
		return "—"
	if absf(f) >= 1000000.0:
		return "%.2e" % f
	if f == floor(f):
		return "%d" % int(f)
	return "%.1f" % f
