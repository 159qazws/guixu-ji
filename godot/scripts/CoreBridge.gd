extends Node

## TS 核心的 Godot 侧唯一入口。
##
## 设计约束(与 src/bridge/coreBridge.ts 一一对应):
##  · 跨语言只传 JSON 字符串 —— JavaScriptBridge 的 Variant 互转有隐式差异,
##    字符串是唯一不会骗人的形态;
##  · 本脚本只搬运,不做任何数值计算。所有数字的权威在 TypeScript 侧;
##  · 刷新节奏由调用方(HUD 的 Timer)决定,本脚本不自己起计时器。

signal snapshot_changed(snap: Dictionary)

## 最近一次失败原因:给 HUD 直接显示,不要把「桥没接上」表现成空白界面
var last_error: String = ""

var _js: JavaScriptObject = null
var _shell: JavaScriptObject = null
var _ok := false
var _version := 0


func _ready() -> void:
	if not OS.has_feature("web"):
		last_error = "核心桥只在 Web 导出里可用;编辑器内运行没有 JavaScriptBridge"
		return
	# Phase 7:HTML 侧的启动骨架。没注入(旧导出)时为 null,调用自然变成空操作。
	_shell = JavaScriptBridge.get_interface("GuixuShell")
	_js = JavaScriptBridge.get_interface("GuixuBridge")
	if _js == null:
		last_error = "window.GuixuBridge 不存在:导出后请先执行 npm run pack:godot-web"
		push_error(last_error)
		return

	var ack: Variant = _js.bootJson()
	if typeof(ack) != TYPE_STRING:
		_fail("bootJson 返回非字符串")
		return
	var parsed: Variant = JSON.parse_string(ack)
	if typeof(parsed) != TYPE_DICTIONARY or not bool(parsed.get("ok", false)):
		_fail("核心桥 boot 失败:%s" % str(ack))
		return

	_version = int(parsed.get("v", 0))
	_ok = true


func _fail(msg: String) -> void:
	last_error = msg
	_ok = false
	_js = null
	push_error(msg)


func available() -> bool:
	return _ok


## Phase 7:通知 HTML 侧收起启动骨架。只在「画面真的出第一帧」后调用一次;
## 失败/未注入时都是空操作,绝不让骨架挡住错误提示(那边另有 15s 兜底)。
func shell_first_frame() -> void:
	if _shell != null:
		_shell.firstFrame()


func version() -> int:
	return _version


func snapshot() -> Dictionary:
	if not _ok:
		return {}
	var raw: Variant = _js.snapshotJson()
	if typeof(raw) != TYPE_STRING:
		return {}
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {}
	return parsed


## 取一次快照并广播:HUD 只订阅这一个信号,不各自轮询
func refresh() -> Dictionary:
	var snap := snapshot()
	snapshot_changed.emit(snap)
	return snap


## 由 Godot 侧驱动时间:传 0 表示「用当前时间」
func tick(now_ms: int = 0) -> void:
	if _ok:
		_js.tick(now_ms)


## 让 TS 引擎自己起 1s 心跳(通常不需要:HUD 的 tick 已足够)
func start(now_ms: int = 0) -> void:
	if _ok:
		_js.start(now_ms)


func stop() -> void:
	if _ok:
		_js.stop()


## 立即落盘;返回是否全部写成功
func flush() -> bool:
	if not _ok:
		return false
	var raw: Variant = _js.flushJson()
	if typeof(raw) != TYPE_STRING:
		return false
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return false
	return bool(parsed.get("ok", false))


func toast(text: String, tone: String = "info") -> void:
	if _ok:
		_js.toast(text, tone)


func dismiss(id: int) -> void:
	if _ok:
		_js.dismiss(id)


## Phase 2:按路径取「屏幕模型」(页签 + 只读列表)。
## path 用 `/` 分隔,如 `home`、`home/codex/pet`、`inventory/material`。
func screen(path: String) -> Dictionary:
	if not _ok:
		return {}
	var raw: Variant = _js.screenJson(path)
	if typeof(raw) != TYPE_STRING:
		return {}
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {}
	return parsed


## Phase 2:解析当前 URL 的深链,返回规范化路径(字符串数组)
func deep_link() -> Array:
	if not _ok:
		return []
	var raw: Variant = _js.deepLinkJson()
	if typeof(raw) != TYPE_STRING:
		return []
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return []
	var path: Variant = parsed.get("path", [])
	return path if typeof(path) == TYPE_ARRAY else []


## Phase 3:URL 里的 `?demo=battle` 自检开关(只用于浏览器实测,不落盘)
func demo_battle() -> bool:
	if not _ok:
		return false
	var raw: Variant = _js.deepLinkJson()
	if typeof(raw) != TYPE_STRING:
		return false
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return false
	return bool(parsed.get("demoBattle", false))


## Phase 2:切页后回写 URL 的 ?p= / ?tab= / ?book=
func set_deep_link(path: String) -> void:
	if _ok:
		_js.setDeepLink(path)


## Phase 2:一级页签清单(顺序由 TS 侧冻结,Godot 只负责画)
func primary_tabs() -> Array:
	if not _ok:
		return []
	var raw: Variant = _js.tabsJson()
	if typeof(raw) != TYPE_STRING:
		return []
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return []
	var tabs: Variant = parsed.get("tabs", [])
	return tabs if typeof(tabs) == TYPE_ARRAY else []


## Phase 4:写通道。只认 TS 侧白名单(见 src/bridge/commandModel.ts),
## 未知命令返回 `{ok:false, reason:"unknown_action"}` —— 本脚本依旧只搬运。
func command(name: String, args_json: String = "{}") -> Dictionary:
	if not _ok:
		return {}
	var raw: Variant = _js.command(name, args_json)
	if typeof(raw) != TYPE_STRING:
		return {}
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {}
	return parsed


## Phase 5:弹层只读视图(模态栈、暂停闸门、音频偏好、开屏是否已看)。
## Godot 只按这一份画浮层;所有按钮回头走 command(),不在这里判数值。
func overlay() -> Dictionary:
	if not _ok:
		return {}
	var raw: Variant = _js.overlayJson()
	if typeof(raw) != TYPE_STRING:
		return {}
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {}
	return parsed


## Phase 3:当前待播战报(只读)。seed >= 0 时生成自检战报(同种子逐条一致,不落盘)
func battle(seed: int = -1) -> Dictionary:
	if not _ok:
		return {}
	var raw: Variant = _js.battleJson(seed)
	if typeof(raw) != TYPE_STRING:
		return {}
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {}
	return parsed
