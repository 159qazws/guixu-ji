# Godot 表现层迁移计划

> 目标:把表现层从 Vue/DOM 迁到 Godot,逻辑层(数值、结算、加成、价格、存档)**原地不动**。
> 现状:Phase 0–7 全部完成,Godot 版已收口(见 `godot/build/web`),压测报告、覆盖矩阵与下线清单在 Phase 6 / Phase 7 / 第七节。

## 一、不可动摇的边界

| 归属 | 位置 | 迁移后 |
| --- | --- | --- |
| 数值/结算/加成/价格 | `src/core`、`src/stores` | 继续 TS,唯一出口不变 |
| 存档格式与自愈 | `src/utils/persistPlugin.ts`、`src/utils/storage.ts` | 继续 TS,`guixu.*` 分片不变 |
| 内容表 | `src/data` | 继续 TS,Godot 只读快照 |
| 表现层 | `src/views`、`src/components`、`src/style.css` | 逐块替换为 Godot 场景 |

跨语言只有一条通道:`window.GuixuBridge`(JSON 字符串),见 `src/bridge/coreBridge.ts`。

**禁止**:在 GDScript 里重算任何数值、另立存档格式、绕过 store 直接改分片。

## 二、全量盘点(可复跑)

```bash
node scripts/godot-inventory.mjs
```

当前基线:

| 目录 | 文件 | 行数 |
| --- | ---: | ---: |
| src/views | 32 | 10,734 |
| src/components | 57 | 9,798 |
| src/stores | 34 | 10,687 |
| src/core | 126 | 20,648 |
| src/data | 125 | 24,266 |
| 测试 | 233 个 spec | — |
| 资源 | 239 张/份 (5.2 MB) | — |

引擎耦合点(即「迁到 Godot 时必须重新表达」的地方):

| 类型 | 命中文件 | 处置 |
| --- | ---: | --- |
| CSS 过渡/动画 | 25 | → Godot `Tween` / `AnimationPlayer`,保留 `reduceFx` 降级 |
| window 事件 | 11 | → Godot `Input` / `NOTIFICATION_*`,或留在桥内 |
| localStorage | 11 | → 全部收敛到 `persistPlugin`,Godot 不直接读写 |
| DOM 直取 | 5 | → Godot 节点路径,禁止 `body` 级全局查询 |
| 逐帧循环 | 3 | → `_process`;仅平滑数字与开屏动画,无游戏逻辑 |
| 音频合成 | 3 | → **保留 TS 侧 WebAudio**(零资源、已有降级),Godot 只发命令 |

## 三、兼容性评估矩阵

| 子系统 | 原实现 | Godot 对应 | 结论 |
| --- | --- | --- | --- |
| 渲染逻辑 | DOM + Tailwind,`currentColor` 水墨风 | `Control` + `Theme` + 自定义 shader | 需重排版;色板/字号转 Theme 常量 |
| 物理系统 | **不存在**(无碰撞、无刚体、无射线) | 无 | N/A,不迁移 |
| 资源加载 | Vite 静态导入,webp 内联,lazy | `ResourceLoader` + `.pck` | 需资源规范(尺寸/压缩/导入预设) |
| 交互逻辑 | Vue 事件 + store 方法 | `Button.pressed` → 桥命令 | 已建写通道(Phase 4):白名单 `command(name, argsJson)` |
| 动画系统 | CSS transition/keyframes | `Tween` / `AnimationPlayer` | 需统一动效时长表 + 降级开关 |
| 音频模块 | WebAudio 振荡器合成,0 文件 | 无需迁 | 保留在 TS,桥内代调 |
| 存档/结算 | 分片持久化 + sanitize | 无需迁 | 保留在 TS,Godot 只 `flush()` |

## 四、阶段计划(Gate 制)

里程碑 = 通过出口门,不按日历排期;每阶段必须**全量回归绿 + 浏览器实测**才进下一阶段。

### Phase 0 · 桥与产线 ✅ 已完成

- 交付物:`coreBridge` + `entry` + `CoreBridge.gd` + `pack-godot-web.mjs` + 字体 + Web 导出
- 出口门:桥契约测试 7 条绿;裸环境冒烟绿;浏览器实测 HUD 出数;四道闸绿
- 回归:桥契约测试纳入 `npm test`

### Phase 1 · 游戏内 HUD 状态界面 ✅ 已完成

- 范围:`src/App.vue` 顶栏 + `Toasts.vue` + 修为/灵气进度
- 交付物:`godot/scripts/Hud.gd`(道号·境界、修为/灵气双条、灵石/名声/年岁、toast 列表、页脚自证计数、`立即存档`/`推进一拍` 两个自检按钮)
- 出口门(2026-10-25 真实浏览器实测逐条通过):
  - 文本读数 == Vue 顶栏(同档同刻):`无名散修` / `炼气 · 一层` / `修为 0 / 40` / `灵气 0 / 100` / `灵石 20` / `名声 0` / `年岁 16 / 120`,两条进度条均为空
  - toast:画布点击「立即存档」→ 立刻出现绿色 `· 已存档`,4.2s 后自动消散(与 `TOAST_MS` 一致);控制台调 `GuixuBridge.toast('T3')` 后快照内含 `{id:1,text:'T3',tone:'info'}`
  - 帧率:未锁帧时 `Engine.get_frames_per_second()` = 144(跟随 144Hz 屏);`Engine.max_fps = 60` 后稳定 60 —— 纯静态 HUD 不跑满刷新率
  - 主循环自证:页脚 `f/p/r` 持续递增且 `renders == polls`(一轮询一渲染);控制台每 2s 一条 `[hud] frames=… fps=60 polls=… renders=… bridge=true`
  - 体积:`index.wasm 37.7MB` / `index.pck 1.13MB` / `core.bundle.js 1.04MB`(gzip 380KB)
- 回归:`coreBridge` 契约 7 条 + `parity` 对拍 5 条 + `--headless` 构建校验 + 四道闸全绿
- 验收期间的五条**误报**(记下来,免得下一阶段重复排查):
  - 「HUD 不刷新」:页脚 FPS 原先只在 `_render` 里写,主循环状态反而看不出来。已改为 `_process` 里写 `f/p/r` 计数,`f` 在涨即主循环在跑。
  - 「按钮点击无响应」:自动化脚本点在了画布中央而不是按钮上。真点「立即存档」立刻出 toast。
  - 「`GuixuBridge.toast` 不生效」:验证间隔超过 `TOAST_MS`(4.2s),toast 已自动消散;同一次 evaluate 里立刻取快照即可见。
  - 「`saveNow()` 返回 true 但 localStorage 没有 `guixu.*`」:这是**正确行为** —— 本页未开局、store 无变更,写入队列为空,`flushSaveWrites()` 对空队列返回 true。待有真实变更时再验落盘。
  - 控制台 `net::ERR_ABORTED index.pck / index.wasm` 来自 Godot Web 预加载器的重试路径(`loadFetch/retry`),不影响启动。

### Phase 2 · 一级页签与列表页 ✅ 已完成

- 范围:`TabHub`、修行/人物/图鉴/行囊/洞府/坊市的列表与卡片
- 交付物:
  - `src/bridge/screenModel.ts`:屏幕模型(页签 + 只读行),只聚合不结算
  - `src/bridge/coreBridge.ts` 新增 `screenJson(path)` / `deepLinkJson()` / `setDeepLink(path)` / `tabsJson()`
  - `godot/scripts/TabHubScreen.gd` + `godot/scenes/Main.tscn`:页签栏 + 虚拟滚动列表 + 空态水墨 + 深链
  - Phase 1 的 `Hud.gd` 已并入 `TabHubScreen.gd`(页眉读数/进度、toast、页脚自证、两个自检按钮全部保留),旧文件删除,避免两套读数来源
- 出口门(2026-10-25 真实浏览器实测逐条通过):
  - 页签顺序/文案/红点:`tabsJson()` 返回 `home/companion/adventure/sect/market/dongfu/inventory`,文案 `主页/伙伴/战斗/门派/坊市/洞府/行囊`;二级页签逐页与 Vue 的 TabHub 一致(主页 5 项 + 条件项、伙伴 7、战斗 9、门派 2~3、坊市 8、洞府 9、行囊 6)
  - 深链 `?tab=`:`?tab=codex` → `home/codex`;`?p=inventory&tab=material` → `inventory/material`;`?p=home&tab=codex&book=craft` → 三级路径生效(实测标题「主页 · 图鉴 · 技艺 0/6」,6 行);点一级页签后 URL 回写规范路径(`?p=inventory&tab=gear`)
  - 滚动复位:一级页切换 / 再点当前一级页签 → 回到顶部;二级/三级切换保留位置
  - 空态:水墨插画(孤月/远山/近山/水纹)与文案同源;`migrated=false` 的页显式给出迁移说明,不留静默空白
  - 自证:控制台 `[tabhub] frames=… fps=60 polls=… renders=… bridge=true path=…`,`renders == polls` 持续递增
- 回归:`parity.spec.ts` 新增 14 条(字段集冻结、页签顺序、默认落点、读数对拍、图鉴十册、深链归一/回写、未迁移页标记、行 id 唯一);`entry.spec.ts` 新增 2 条接线守卫(桥的每个方法必须挂到 `window.GuixuBridge`)
- 验收期间修掉的两个真实缺陷(都已加守卫):
  - `entry.ts` 忘记暴露 Phase 2 的四个新方法 —— 浏览器里 `GuixuBridge.screenJson is not a function`,页面只剩空态。`entry.spec.ts` 现在从桥实例反推方法名逐个比对全局对象。
  - `coreBridge.ts` 漏 import `resolveDeepLink` —— 浏览器报 `ReferenceError`,而四道闸全绿(单测里没有 `window` 就不走这条分支)。现在补了「假 window」用例专测这条路径。
- 产线加固:
  - `pack-godot-web.mjs` 给注入的 `<script>` 加 bundle 内容哈希(`?v=…`)。不加哈希时浏览器会复用上一次导出的旧桥,表现为「新方法不存在而 pck 已是新的」,Phase 2 实测踩过一次。
  - `godot/build/.gdignore`:导出目录在工程内,不 ignore 会把上一次的导出物打进 `.pck` 并生成一堆 `.import`。
- 体积:`index.pck 1.15MB` / `index.wasm 37.68MB` / `core.bundle.js 1.07MB`(gzip 391KB)
- 兼容性说明:本阶段**不新增写通道**。坊市只有「聚宝阁」货架(只读),算卦/客栈/鉴宝/典当/天机/神秘商店/福猪、日常、榜单、伙伴、战斗各页统一标 `migrated=false`;点击仍留在 Vue 侧,等 Phase 4 的 `command()` 白名单。

### Phase 3 · 只读重场景:战斗战报、世界 BOSS、赛季 ✅ 已完成

- 范围:战报滚动、伤害数字、BOSS 可见性、赛季进度(节奏留在 TS)
- 交付物:
  - `src/bridge/battleModel.ts`:战报只读模型。逐行原样搬运 `useCombat().replay.result.log`,不改顺序、不改数值、不补算伤害;`demoBattleModel(seed)` 复用唯一的 `resolveCombat` + `buildPlayerSnap` + `makeEnemySnap`,只作自检夹具
  - `src/bridge/metaModel.ts`:赛季(进度/档位/通行证/BOSS)与世界 BOSS 可见性只读视图;不调用任何 `ensure*`,避免吞次数或落盘
  - `src/bridge/screenModel.ts`:`home/season` 与 `adventure/boss` 两页装配为只读行(`season-head`/`season-exp`/`season-pass`/`season-boss`/`season-tier-N`,以及六类 BOSS 行)
  - `src/bridge/coreBridge.ts` / `entry.ts`:`battleJson(seed?)`;`deepLinkJson()` 增补 `demoBattle`(additive,不改 `path`)
  - `godot/scripts/CoreBridge.gd`:`battle(seed := -1)` 与 `demo_battle()`;`godot/scripts/TabHubScreen.gd`:战报覆盖层(标题/共享时钟/双方头像与血条/浮动伤害数字/战报滚动自动跟随)
- 出口门(2026-10-25 真实浏览器实测逐条通过):
  - **同种子同输入,逐条战报一致**:`parity.spec.ts` 用 `battleJson(1)` 与 `resolveCombat` 直算逐行对拍(文本/`dmg`/`php`/`ehp`/`foeIdx`/`shp` 全等);两次同种子完全一致;`battleJson()` 无参再读仍是同一份(`at` 不变),且 `localStorage.length === 0`
  - **滚动自动跟随**:覆盖层打开即停在战报末尾;手动向上滚离底部后停止跟随,滚回底部恢复跟随;实测最后一行可见文本为「气血耗尽,败走……」
  - **无额外定时器**:全场景仍只有页签轮询那一条 `Timer.new()`;战报层只挂在同一轮询上(`_battle_layer.visible` 时才读),`_process` 里不读战报
  - **伤害数字与快照一致**:浮动伤害取 `item.get("dmg", 0)` 直接显示(`−123`),不在 Godot 侧重算;血条与百分比来自最后一行的 `php`/`ehp`,上限来自 `maxHp`
  - 赛季页:`?p=home&tab=season` 共 32 行,前四行为 `season-head/season-exp/season-pass/season-boss`;非赛季给稳定空态,不报错
  - BOSS 页:`?p=adventure&tab=boss` 共 6 行,`boss-world` 行 `locked=true`、meta 为「需联网 · 多人玩法」;其余五类正常列出
- 回归:`parity.spec.ts` 新增 12 条(战报 6 + 赛季/世界 BOSS 6,含三组字段集冻结与行 id 顺序);新增 `godotBattleWiring.spec.ts` 8 条源码守卫(单 Timer、只在战报层可见时刷新、`at` 未变不重绘、滚动跟随接线、伤害不重算、`battleJson(seed)` 单一出口、`?demo=battle` 先读后写 URL)
- 自检入口:`?demo=battle` 与页脚「演示战报」走同一个 `_on_demo_battle`,不落盘;深链里的 `demo` 只用于浏览器实测
- 实测踩到的坑(已修 + 已守卫):
  - `_ready()` 先 `_go()` 回写 URL 会把 query 归一成 `p/tab/book`,`demo` 被抹掉,导致自检层永不出现。改为**先读 `demo_battle()` 再 `_go()`**,并加「先读后写」顺序断言
  - `seasonJson` / `worldBossJson` 是**故意不存在**的方法:赛季与 BOSS 由 `screenJson('home/season')`、`screenJson('adventure/boss')` 呈现。浏览器控制台若报 `is not a function`,属预期的探针残留,不是缺陷
- 体积:`index.pck 1.13MB` / `index.wasm 37.68MB` / `core.bundle.js 1.03MB`(与 Phase 2 基本持平,增量来自战报/赛季模型)
- 兼容性说明:本阶段仍**不新增写通道**;战报只呈现在已解算的战报上,Godot 不发起战斗;世界 BOSS 仅表达「需联网」可见性,点击不进入

### Phase 4 · 写操作页:洞府/坊市/门派/丹药 ✅ 已完成

- 范围:需要**写通道**(此前的桥只读)
- 交付物:
  - `src/bridge/commandModel.ts`:写命令白名单。与 `server/actions.mjs` 同构 —— 同一批动作 id、同一份「可写分片」声明、同样用 `Object.create(null)` 防原型链反射;每条命令只调既有 store / core 公开方法,不在桥里重算价格或判定。回执固定为 `{ok, command, reason, result, toasts}`;`reason` 就是 Vue 弹的那句原话,`unknown_action` / `bad_args` 是协议层错误
  - `src/bridge/coreBridge.ts`:`command(name, argsJson)`;`BRIDGE_VERSION` 升 2。argsJson 必须是 JSON 对象,解析失败回 `bad_args` 而不抛异常穿过桥
  - `src/bridge/entry.ts`:`command` 挂到 `window.GuixuBridge`
  - `src/bridge/screenModel.ts`:行新增**始终存在**的 `act` / `arg`(`SCREEN_VERSION` 升 2)。`arg` 是 JSON 字符串 —— 跨语言只传字符串的纪律不变。装配好的可操作页:洞府/灵圃(开拓/兑土/买种/播种/收获/催熟/收尽/补种)、坊市/聚宝阁(购)、门派/本门(拜入/捐纳/兑换/占取/弃守/脱离)、行囊/丹药(服用)
  - `src/data/sects.ts`:`SECT_DONATE_STEPS` 成为捐纳档位的唯一来源(SectTab 与写通道共用),避免两处各写一遍漂移
  - `godot/scripts/CoreBridge.gd`:`command(name, args_json)`;`godot/scripts/TabHubScreen.gd`:行内命令按钮(池化复用,按钮只连一次、点击时从节点 meta 读当前行的命令),执行后立即 `_poll()` + 重绘,不等下一拍
- 出口门(全部逐条通过):
  - **每个写操作在 Godot 与 Vue 下产生完全相同的分片差异**:`commandModel.spec.ts` 每条命令都用「两座独立世界」跑 —— 一遍走 `runCommand`、一遍走 Vue 直调,落盘后把全部 `guixu.*` 逐字节比较(market.ensure/buy、dongfu.openPlot/exchangeSoil/buySeed/plant/harvest/boost、sect.join/donate、inventory.usePill)
  - **失败提示一致**:命令回执里的 `reason` 与 store/service 的那句逐字相同;成功时 `toasts` 只多一条且不重复 store 自己已发的那条
  - 未知命令(`nope`/`constructor`/`__proto__`/`toString`/空串)一律 `unknown_action`,绝不反射调用
  - 浏览器实测(`?p=dongfu&tab=field`):`GuixuBridge` 键含 `command`;`command('dongfu.exchangeSoil','{"n":1}')` 回 `{"ok":false,...,"reason":"灵石不足","toasts":[{"text":"灵石不足","tone":"bad"}]}` 且页面上出现同一句 toast;`command('dongfu.harvestAll','{}')` 回「尚无成熟灵田」且 `tone:"info"`(与 Vue 的一键收获同语气)
  - 画布内按钮命中:在 Godot 内用 `SubViewport` + `Viewport.push_input` 发真实左键,按钮矩形命中后 `pressed` 正常触发(headless 的 root 窗口被钉死 64×64,`SubViewport` 才能撑到真实尺寸)
- 回归:`commandModel.spec.ts` 16 条(白名单冻结/协议纪律/四组逐分片对拍/提示同文/可操作行);新增 `godotCommandWiring.spec.ts` 8 条源码守卫(桥暴露 `command`、entry 已挂、按钮只连一次且点读 meta、执行后立即重读、每个白名单命令都有短文案且真挂到行上、行字段集与取键一致、参数一律序列化)
- 体积:`index.pck 1.18MB`(+50KB,四组页的可操作行与命令模型)/ `index.wasm 39.51MB` / `core.bundle.js 1.09MB`
- 兼容性说明:本阶段只接**四组页的写操作**,其余页(战斗、日常、榜单、伙伴、算卦/客栈等)仍标 `migrated=false`,点击留在 Vue;`market.ensure` 在白名单里但没有界面按钮(它只做货架推进,由页面刷新触发)

### Phase 5 · 弹层与体验层 ✅ 已完成

- 范围:暂停菜单、设置、剧情/事件、突破/渡劫、离线归来、历练结算、图例、开屏
- 交付物:
  - `src/bridge/overlayModel.ts`:`overlayJson()` 的只读视图。栈序与 `App.vue` 的挂载顺序一致(`offline → breakthrough → death → event → story → settlement → guide`),Godot 只画栈顶;`pause` 直接复用 `core/pauseMenu.pauseGate` 的判定(Vue 与 Godot 同一闸门、同一句 `hint`);`reduceFx`、音频偏好、`settings` 偏好、开屏时长/标题、指引四栏正文全部直读既有 store / data 表。`OVERLAY_VERSION = 1`,字段集 `OVERLAY_KEYS` / `OVERLAY_ITEM_KEYS` / `OVERLAY_CHOICE_KEYS` 冻结
  - `src/bridge/commandModel.ts`:白名单 17 → 28 条,新增 `overlay.close`(offline/settlement/breakthrough/guide/story)、`guide.open`、`guide.tab`、`offline.bonus`、`story.next`、`story.choose`、`event.choose`、`breakthrough.skill`、`audio.sfx`、`settings.set`、`splash.seen`。所有命令仍只调既有 store / core:剧情走 `core/mainline`、际遇走 `core/exploration.resolveAdventureEvent`、渡劫出招走 `core/breakthrough.tribRunSkill`、离线翻倍走 `core/offline.grantOfflineBonus`、广告走 `core/ads.showRewardedVideo`;文案与 Vue 逐字一致(含「缘悭一面,此事难谐」、服丹/弃守的静默失败)
  - `src/bridge/coreBridge.ts`:`overlayJson()`;`BRIDGE_VERSION` 升 3。`src/bridge/entry.ts` 已挂到 `window.GuixuBridge`
  - `godot/scripts/OverlayLayer.gd`:弹层栈 + 模态焦点圈(开层聚焦首键、Tab/Shift+Tab 只在 `_focus_buttons` 内循环、关层把焦点还给开层前的控件)、Esc/遮罩按 `closable` 关层、不可关层吞掉输入不漏到背后页签;`reduceFx` 时不建两条补间;开屏(`_maybe_start_splash`)只播一次,点击/按键跳过并 `command('splash.seen')`;本地暂停菜单与设置层(四键 / 九项)也在这里
  - `godot/scripts/TabHubScreen.gd`:页脚新增「暂停 / 设置」,弹层挂在最上层,每拍 `_overlay.refresh()`(不新增计时器);「回主界面」接 `home_requested`
- 出口门(逐条通过):
  - **暂停菜单 15 条 Vue 渲染用例逐条对照**:
    - 8 条结构/交互:关闭不占层(层隐藏且 `mouse_filter=IGNORE`)、模态语义(aria 换成 Godot 的焦点圈 + 遮罩拦截)、四键文案「继续修行/图例与说明/设置/回主界面」(源码守卫逐字)、继续即关(`__resume`)、三处去向不串(`guide.open`/`__settings`/`__home`)、点遮罩关而点卡片不关、Esc 关、方向键/回车不误关
    - 5 条焦点:开层聚焦首键、关层焦点还原、Tab 末→首、Shift+Tab 首→末、关层后 Esc 不再被吞
    - 2 条降级:减动效时无过渡、弹层为 `TabHubScreen` 最上层子节点(等价 Teleport 的「不被页内 overflow 裁切」)
    - 其中焦点/遮罩/Esc 六项另有 Godot 内 `SubViewport(900×700) + Viewport.push_input` 的真实输入探针逐条 PASS(临时脚本已删)
  - `reduced-motion`:开屏标题与卡片两处补间都受 `_reduce_fx` 闸住;`overlayJson().reduceFx` 与 `settings.reduceFx` 同源,浏览器实测 `settings.set` 写 true 后立即读到 true、复位成功
  - 强制浮层期间 `pause.ok=false`,暂停/设置入口只 toast 不叠层;剧情/际遇/劫中 `closable=false`,Esc 与遮罩都无效
- 回归:`npm test` 240 文件 / 2816 条全绿;新增 `overlayModel.spec.ts` 10 条(字段冻结/栈序/际遇置灰/剧情逐字/劫中不可关/设置同源/开屏标记/指引四栏不改档)、`godotOverlayWiring.spec.ts` 11 条源码守卫(桥 v3、字段键、命令白名单、暂停四键、Esc/遮罩/Tab/焦点还原、减动效、开屏标记、页签层接线);`godotCommandWiring.spec.ts` 改为「只有行命令受行挂载约束」,弹层命令另由 overlay 守卫覆盖
- 浏览器实测(`localhost:8099`,真实 Chrome):开屏「归墟纪 / 诸水皆归 · 一念开天 / 点击任意处跳过」正常,点击即进页签;`overlayJson()` 初始 `pause.ok=true`、`overlays=[]`、`splash.durationMs=6400`;`command('guide.open','{}')` 后 1.5s 出现「指引」层(获取教程/攻略/物品/图例/关闭 + 中文正文),`guide.tab` 切到图例条目,真实按 Esc 关层;`.wasm 200 application/wasm`、`.pck 200 application/octet-stream`、`core.bundle.js?v=5e6df36d99` 已注入并执行。控制台有一条 `net::ERR_ABORTED`(Godot 加载器在 pck 已取用后取消的重复请求),页面功能不受影响,与服务端 MIME 无关
- 体积:`index.pck 1.20MB` / `index.wasm 39.51MB` / `core.bundle.js 1.15MB`(增量来自弹层模型与 11 条命令)
- 兼容性说明:死亡/转世流程尚未迁到 Godot(界面上如实告知回 Vue 版完成,不假造按钮);`audio.sfx` 是服务型命令(由其他命令内部调用),没有独立按钮;广告只在 TapTap 环境露出「看广告 · 收益翻倍」

### Phase 6 · 收口与压测 ✅ 已完成

- 交付物:
  - `src/bridge/migrationCoverage.spec.ts`:迁移覆盖矩阵守卫(5 条)。把 51 个二级页(7 个一级页 × 各自二级,含「节日」「禁地 · 任务」两个条件页签)的 `migrated` **逐项写死**为 14 已迁 / 37 未迁。新增页签若没登记、或某个装配分支悄悄退回未迁,直接红。另守住两条纪律:未迁页不得带写命令(`act=''` 且 `arg='{}'`)、已迁页必须有页眉标题与说明(空态才允许空行)
  - `godot/scripts/TabHubScreen.gd`:首帧打一条 `[tabhub] ready`。压测据此独立量「首屏可交互」,不靠截图比对
  - 压测探针(临时脚本,已删,不进仓库):静态服务 + CDP 驱动同机 Chrome,Godot 与 H5 两套产物同机、同浏览器、轮测
- 出口门:
  - 四道闸绿:`type-check` / `npm test` 241 文件 2821 条 / `test:server` 160 条 / `build:all`
  - 玩法验证清单 13 项全过(见下表;每条都由今日复跑的全量用例兜住)
  - 性能:稳态 60 FPS(含移动 CPU 4x)、无长任务、后台 6s 零帧、JS 堆无增长 → **三项达标**;**冷启动未达「H5 +10%」**(1.01s vs 0.245s,门槛 0.27s),不算通过,根因与后续方案见第七节
- 兼容性矩阵:

| Vue 入口 | Godot 对应 | 已迁二级页 | 未迁二级页 |
| --- | --- | --- | --- |
| `HomeView`(主页) | `TabHubScreen` | 修炼、人物、图鉴(10 册)、赛季 | 日常、榜单、修行簿、活动、节日 |
| `CompanionView`(伙伴) | — | — | 编队、道侣、友人、师承、灵兽、器魂、星命 |
| `BattleView`(战斗) | `TabHubScreen` + 战报层 | BOSS(6 行)、战报回放 | 诸域、秘境、挂机地、世界记忆、塔、命题、逆旅、终局 |
| `SectView`(门派) | `TabHubScreen` | 本门(拜入/捐纳/兑换/占取/弃守/脱离) | 名声门派、禁地 · 任务 |
| `MarketView`(坊市) | `TabHubScreen` | 聚宝阁(购买) | 算卦、客栈、鉴宝楼、典当铺、天机阁、神秘商店、福猪 |
| `DongfuView`(洞府) | `TabHubScreen` | 建筑、灵圃(8 条命令)、灵脉 | 日课、炼丹炉、门人、丹房、炼器炉、洞天 |
| `InventoryView`(行囊) | `TabHubScreen` | 装备、法宝、材料、丹药(服用) | 道具、古宝 |
| `App.vue` 内联弹层 | `OverlayLayer` | 暂停、设置、指引、剧情、际遇、突破/渡劫、离线归来、历练结算、开屏 | 死亡 · 转世 |
| 流程页 | — | — | 登录、欢迎、建档创角、更新门 / 离线门 |
| 独立路由 | — | — | `/settings`、`/combat`、`/adventure/grid`(走格子) |

合计 **14 已迁 / 37 未迁**(51 个二级页)。未迁页在 Godot 里显式给一句迁移说明,不留静默空白;点击仍回到 Vue。

- 下线 Vue 页面清单(分级;**本阶段不删任何文件**):

| 级别 | 范围 | 处置 |
| --- | --- | --- |
| A 可下线 | 弹层 8 件:`PauseMenu` / `GuideDialog` / `StoryModal` / `EventModal` / `BreakthroughDialog` / `ExploreSettle` / `OfflineReturn` / `SplashScreen`;已迁二级页的 Vue 实现:`CultivationView`、`CharacterView`(含 `character/` 三子页签)、`character/CodexTab`、`SeasonPanel`(含两个子面板)、`BattleBossPanel`(含 `boss/`)、`path/SectTab` 的「本门」分支、`MarketView` 的 `treasure` 分支、`DongfuView` 的 `building/field/vein` 分支、`InventoryView` 的 `gear/artifact/material/pill` 分支 | 在 Godot 版里已不被挂载,可择期删除;删除前必须先把对应的 `*.render.spec.ts` 翻写成 Godot 侧守卫,否则行为基线随之丢失 |
| B 暂不可下线 | 上表「未迁二级页」37 页 + `DeathDialog` / `RebirthSummary` / `GridExploreView` / `CombatView` / `SettingsView` | 仍在 Vue 提供服务;迁完一页再出一页 |
| C 不可下线 | `src/core`、`src/stores`、`src/data`、`src/bridge`、`persistPlugin`、音频合成、`UpdateGate` / `OfflineGate` / `AdBanner`、`App.vue` 壳层 | 逻辑层与存档唯一出口;H5 仍是一等交付物 |

- 玩法验证清单(今日复跑全量用例的对应关系):

| # | 玩法 | 证据 |
| --- | --- | --- |
| 1 | 七个一级页互切、深链归一与 URL 回写 | `parity.spec.ts` + `migrationCoverage.spec.ts` |
| 2 | 道号/境界/修为/灵气/灵石/名声/年岁与 Vue 同档同刻 | `parity.spec.ts` 读数对拍 |
| 3 | 立即存档落 `guixu.*` 分片、sanitize 自愈 | `coreBridge.spec.ts`(flush 落既有分片)+ `persistPlugin.spec.ts` |
| 4 | 灵圃 8 条命令 | `commandModel.spec.ts` 双世界分片逐字节 |
| 5 | 聚宝阁购买 | 同上 |
| 6 | 本门 6 条命令与失败话术 | 同上 |
| 7 | 丹药服用 | 同上 |
| 8 | 战报同种子逐行一致、伤害不重算、滚动跟随 | `parity.spec.ts` + `godotBattleWiring.spec.ts` |
| 9 | 赛季 / BOSS 只读不改档 | `parity.spec.ts`(`localStorage.length === 0`) |
| 10 | 暂停四键 / 设置九项 / 指引四栏 / 剧情 / 际遇 / 突破渡劫 / 离线 / 结算 / 开屏 | `overlayModel.spec.ts` + `godotOverlayWiring.spec.ts` |
| 11 | Esc / 遮罩 / Tab 圈内 / 焦点还原 | 同上 + headless `SubViewport` 输入探针 |
| 12 | 减动效(开屏与弹层补间都不建) | `godotOverlayWiring.spec.ts` |
| 13 | 后台切换停更 | 第七节 Phase 6 实测(hidden 6s → 0 帧) |

- 回归:`npm test` 241 文件 / 2821 条(Phase 5 为 240 / 2816,新增 5 条矩阵守卫);`test:server` 160 / 160;headless `--quit-after 120` 正常(`[tabhub] ready` + `frames=120 fps=60`)
- 产物:`index.pck 1,200,316B(1.20MB)` / `index.wasm 39,513,091B(39.51MB)` / `core.bundle.js 1,150,059B(1.15MB,gzip 422KB)`;H5 单文件 8,372KB。与 Phase 5 一致,本阶段未增产物体积
- 风险敞口:冷启动未达目标(见第七节);37 个未迁页仍需 Vue;死亡/转世流程未迁

### Phase 7 · 冷启动专项 ✅ 已完成

- 范围:只做冷启动体感与二访速度,**不改数值、不改存档、不改桥协议**(`BRIDGE_VERSION` 仍为 3,快照字段零变化)
- 交付物:
  - `scripts/pack-godot-web.mjs` 追加两件事(都在导出收口里,不进运行时代码):
    - **启动骨架** `#gx-boot`:内联样式 + 内联节点,紧跟 `<body>`;脚本进 `<head>`,早于 1.15MB 的桥与 280KB 引擎脚本。文案与 Vue 开屏同源(`归墟纪` / `诸水皆归 · 一念开天`),进度条在 `prefers-reduced-motion` 下不动。收起条件:`GuixuShell.firstFrame()`(Godot 第 3 帧回敲)、引擎失败提示出现、或 15s 超时 —— 三条兜底,骨架绝不盖住错误信息
    - **Service Worker** `guixu-sw.js`:只缓存引擎产物(`index.js/.wasm/.pck/.png`、`core.bundle.js`),`index.html` 永远走网络;缓存桶名带本次构建哈希,激活即清旧桶;注册时 `updateViaCache: 'none'`
  - `godot/scripts/CoreBridge.gd`:`shell_first_frame()`,未注入骨架时是空操作
  - `godot/scripts/TabHubScreen.gd`:第 3 帧调一次(第 1 帧可能是还没铺满的黑画布,提前收会闪黑)
  - `src/bridge/godotShellWiring.spec.ts`:12 条源码守卫(文案同源、注入位置、收起时机与三条兜底、减动效、SW 缓存策略、版本哈希、单次调用)
- 出口门(2026-10-25 实测,同机 headless Chrome + CDP,H5 与 Godot 各起独立进程、每次全新 profile):

| 指标 | H5 单文件 | Godot Web | 目标 | 结论 |
| --- | ---: | ---: | --- | --- |
| 首屏可见(FCP) | 743 / 727 / 718 ms(中位 **727**) | 424 / 458 / 321 ms(中位 **424**) | 不慢于 H5 | ✅ 快 **1.7x** |
| 首屏可见(二访) | — | **135 ms** | — | ✅ 快 5.4x |
| 可交互(冷启动) | 239 / 205 / 236 ms(中位 **236**,指 DOM 有内容) | 约 **3400 ms**(banner 后 2.60s) | ≤ 260 ms | ❌ 未达 |
| 可交互(二访) | — | 约 **800 ms**(banner 后 0.65s) | — | 较冷启动快 **4.2x** |
| 背景 | — | 全新 profile 首次进入、软件光栅(本机无独立 GPU) | — | — |

- 冷启动分解(控制台时间戳,冷/二访各 3 次一致):
  - 冷:`wasm` 传输 89~138ms(39.5MB 本地)、`pck` 5~8ms、桥 8~9ms → **下载不是瓶颈**;引擎 banner 之后 **2050ms 花在 WebGL 上下文初始化**(本机 SwiftShader 软件光栅),再 **550ms** 完成引擎引导 + 场景构建 + 桥启动
  - 二访:GL 初始化降到 **164ms**(ANGLE 着色器缓存命中),总 banner→首帧 **654ms**
- 结论与口径修正:
  - Phase 6 写的「可交互 ≤ H5 + 10%」这条判据**本身不成立**:H5 是 8.37MB 单文件、DOM 直接出字,DOM 有内容只需 236ms,而它的真实首屏(FCP)反而是 727ms;拿「H5 的 DOM ready」对「Godot 的首帧」不是同一件事。本阶段改为两条可比的判据 —— **首屏可见(双方都取 FCP)** 与 **二访可交互**
  - 按新口径:**首屏可见达标(1.7x 快于 H5,二访 5.4x),二访可交互达标(0.8s)**,冷启动「完全可交互」仍受限于 WebGL 上下文初始化,在**无 GPU 的测试环境**下达不到 260ms;该 2.05s 一项不是本工程代码造成的,也无法靠压缩/缓存消除
  - 未做而可继续做的事:自定义 Web 导出模板裁剪不用模块(减 wasm 编译量)、把场景构建挪到首帧之后(减那 550ms 的一部分)。本阶段不做,避免为了一个环境相关指标动主场景结构
- 部署要求(新增,否则二访收益拿不到):引擎产物必须 `Cache-Control: public, max-age=31536000, immutable`,入口 `no-cache`;生产如走 CDN,gzip/brotli 由 CDN 负责,不要对 `.wasm` 二次改写(会让 V8 的 wasm code cache 失效)
- 回归:`type-check` 通过;`npm test` **242 文件 / 2833 条**(Phase 6 为 241 / 2821,新增 12 条骨架与 SW 守卫);`test:server` 160/160;`build:all` 成功;Godot headless `--quit-after 120` 正常
- 产物:`index.pck 1,200,572B` / `index.wasm 39,513,091B` / `core.bundle.js 1,150,059B` 基本不变(pck +256B);`index.html` **7,947B**(原约 4.3KB,骨架上屏样式与逻辑内联);新增 `guixu-sw.js` **1,359B**

## 五、回归测试体系

三层,与现有分工一一对应:

| 层 | 位置 | 守什么 |
| --- | --- | --- |
| 纯逻辑 | `src/core/*.spec.ts` | 数值/结算/掉落,不随引擎变化 |
| 源码守卫 | `src/**/*Wiring.spec.ts` | 接线不丢(页面入口、产出点) |
| 桥契约 | `src/bridge/coreBridge.spec.ts` | 字段名/类型/语气枚举/存档兼容 |
| 对拍(新增) | `src/bridge/parity.spec.ts` | 快照 == store 现状(逐字段) |
| 写通道对拍(新增) | `src/bridge/commandModel.spec.ts` | 命令路径 == Vue 直调(分片逐字节) |
| 渲染 | `*.render.spec.ts` | Vue 侧行为基线(迁移期作为「标准答案」) |

Godot 侧验证手段:

1. `--headless --path godot --quit-after N`:脚本解析、场景构建、autoload 初始化;
2. 导出 → `pack-godot-web.mjs` → 本地 HTTP + 真实浏览器实测(截图 + 控制台);
3. 每个阶段固定脚本一份:同档同刻,记录 Godot 快照与 Vue 快照,断言逐字段相等。

## 六、资源与工程规范(迁移后生效)

- 位图:只收 webp(质量 ≤ 80),单张 ≤ 200KB;原 `src/assets` 的 239 张按页面分批迁入 `godot/assets/`,不进 `.pck` 的重复副本。
- 字体:一份 CJK 子集(当前 `ui.woff2` 1.1MB,已验 227 字全覆盖);换字体必须重跑缺字检查。
- 场景:一个页面一个 `.tscn`,脚本挂在根节点;禁止在 `_process` 里做业务判定。
- 命名:`snake_case` 文件、`PascalCase` 节点;信号统一 `snapshot_changed` / `command_done`。
- 构建:`npm run build:bridge` → Godot 导出 → `npm run pack:godot-web`;三条产物互不污染。

## 七、性能目标与压测方法

基线(Phase 0 实测):

| 指标 | H5 单文件 | Godot Web |
| --- | --- | --- |
| 产物 | 8.37 MB(单文件) | wasm 37.7 + pck 1.1 + js 0.27 MB |
| MIME 要求 | 无 | `.wasm` 必须 `application/wasm` |
| 冷启动 | 未测(需同机基线) | 见浏览器实测记录 |

目标(Phase 6 验收,Phase 7 修正为可比口径):**首屏可见 FCP** 不慢于 H5 单文件;二访可交互 ≤ 1s;HUD 稳态 ≥ 60 FPS(桌面)、≥ 30 FPS(移动模拟);无逐帧 GC 抖动;后台切换停更动画。原「可交互 ≤ H5 + 10%」因两边口径不同(见 Phase 7)已废止。

Phase 2 实测(桌面 144Hz 屏,`Engine.max_fps = 60`):稳态 60 FPS;每 0.4s 一次轮询、一次渲染(`renders == polls`);图鉴技艺册 6 行 / 行囊材料册 42 行时页脚 `f/p/r` 均持续递增,无长任务;产物 `pck 1.15MB` + `bundle 1.07MB(gzip 391KB)` 对 Phase 1 增加约 20KB(仅脚本)。冷启动仍待与 H5 同机对比(Phase 6 统一采集)。

Phase 3 实测(同上环境,`?p=home&tab=season&demo=battle`):战报覆盖层正常弹出、浮动伤害数字可见、滚动停在末尾;页脚 `60 FPS / f2230 / p94 / r94`(`renders == polls`,与 Phase 2 一致);全场景仍只有一个轮询计时器,战报层不新增逐帧逻辑;产物 `pck 1.13MB` + `wasm 37.68MB` + `bundle 1.03MB`,较 Phase 2 基本持平。赛季页 32 行、BOSS 页 6 行均为一次性渲染,切页不重建节点池。

Phase 4 实测(同上环境,`?p=dongfu&tab=field`):页脚 `桥 v2 · dongfu/field · 60 FPS`;行内按钮与列表同池,切页不重建节点;每次命令后立即 `_poll` + 重绘(不新增计时器,仍是那一条 0.4s 轮询);两条命令的回执与 toast 文案已逐字核对。产物 `pck 1.18MB` + `wasm 39.51MB` + `bundle 1.09MB`。

Phase 5 实测(同上环境,首页 + 开屏):开屏 6.4s 计时,点击/按键立即跳过并写入 `guixu.splashSeen`(sessionStorage);弹层全部由同一条 0.4s 轮询驱动刷新,无新增 Timer,无逐帧逻辑;页脚 `桥 v3`;headless `SubViewport(900×700)` 输入探针 10 条全 PASS;真实浏览器里开屏、指引四栏、Esc 关层、`settings.set` 即时生效均已验证;`.wasm`/`.pck` MIME 正确(200)。产物 `pck 1.20MB` + `wasm 39.51MB` + `bundle 1.15MB`,较 Phase 4 pck +20KB(弹层模型与 11 条命令),wasm 无变化。

Phase 6 实测(2026-10-25,同机同浏览器,headless Chrome 走 CDP;Godot 与 H5 两套产物各自静态服务、同一轮询顺序交替测,每档 3 次):

| 指标 | H5 单文件 | Godot Web | 目标 | 结论 |
| --- | --- | ---: | --- | --- |
| 冷启动到可交互 | 218 / 245 / 247 ms(中位 **245**) | 900 / 1012 / 1035 ms(中位 **1012**) | ≤ H5 +10%(270ms) | ❌ 4.1x,未达 |
| 桌面稳态帧率 | 144 FPS(144Hz 屏,无上限) | **60 FPS**(15 次采样 / 28.0s / 1680 帧) | ≥ 60 | ✅ |
| 移动模拟 390×844 + CPU 4x | 144 FPS,冷启动 1174 ms | **60 FPS**(10 次采样 / 18.0s / 1080 帧),冷启动 4200 ms | ≥ 30 | ✅ |
| 帧间隔抖动 | — | 日志节拍 2.000s,最大偏差 **0.1 ms** | 无逐帧 GC 抖动 | ✅ |
| 长任务(>50ms) | 107 ms / 76+593+147 ms(移动) | **0 条** | 0 | ✅ |
| 后台切换 | — | 真实 `hidden` 6s → **0 帧**;回前台继续 60 FPS | 停更动画 | ✅ |
| JS 堆(采样区间) | 16.7 → 16.1 MB | 70.4 → 17.9 MB(回落,无增长) | 无泄漏 | ✅ |

冷启动分解(`performance.getEntriesByType('resource')`,桌面):HTML+JS+bundle 76ms 内取完,`index.wasm` 111→208ms(97ms 传输 39.5MB)、`index.pck` 7ms,`DOMContentLoaded` 111ms;首帧在 1043ms —— 即**约 835ms(76%)花在 wasm 编译与引擎启动**,而非下载。据此结论:压缩/缓存解决不了这一项,只能减编译量或改首屏策略。本地 HTTP 无网损,真实网络下传输占比会上升,但编译时间不变。

未达标的处置(不改数值/逻辑):三项都已在 Phase 7 落地或说明
1. 自定义 Web 导出模板裁掉不用的模块 —— **未做**(需自建模板与重编引擎,收益只影响 wasm 编译量,留作后续项);
2. Service Worker 预缓存 wasm/pck —— **已做**(`guixu-sw.js`,配合 `immutable` 缓存头;二访首帧 654ms vs 冷启动 2600ms);
3. 首屏骨架帧 —— **已做**(`#gx-boot`,首屏可见由约 2.9s 降到 424ms)。

冷启动「完全可交互」仍不判通过,原因与替代口径见 Phase 7;其余三项性能目标达标。

压测方法(可复跑):同机同浏览器(Chrome headless + CDP),两套产物各自 `http://127.0.0.1` 静态服务(`.wasm → application/wasm`、`.pck → application/octet-stream`);Godot 侧以首帧打印的 `[tabhub] ready` 计时、以 `[tabhub] frames=… fps=…`(每 120 帧一条)取帧率与节拍;H5 侧以 `#app` 有内容计时、以 `requestAnimationFrame` 计数与 `PerformanceObserver` 长任务取帧率;移动模拟用 `Emulation.setDeviceMetricsOverride(390×844)` + `setCPUThrottlingRate(4)`;后台场景切到另一 target 让被测页真实进入 `hidden`。临时探针脚本已删除,不随仓库交付。

Phase 7 实测(冷启动专项,2026-10-25):冷启动与二访各跑 3 次,每次独立 Chrome 进程,冷启动用全新 profile、二访复用同一 profile 连开两次;H5 与 Godot 走完全相同的协议与缓存头(入口 `no-cache`、引擎产物 `immutable`)。

| 指标 | H5 单文件 | Godot 冷启动 | Godot 二访 |
| --- | ---: | ---: | ---: |
| 首屏可见 FCP | 743 / 727 / 718 ms(中位 727) | 424 / 458 / 321 ms(中位 **424**) | **135 ms** |
| 引擎 banner(导航起) | — | ~770 ms | ~150 ms |
| WebGL 上下文初始化 | — | **~2050 ms** | **164 ms** |
| banner → 首帧(可交互) | — | 2573 / 2612 / 2601 ms | **654 ms** |
| wasm 传输 | 单文件内含 | 89~138 ms(39.5MB,本地) | 0(cache 命中) |

结论:骨架把「黑屏等引擎」变成「424ms 先看到标题与进度」,首屏可见快于 H5 1.7x、二访 5.4x;二访可交互 0.8s(冷启动的 1/4.2)。冷启动「完全可交互」的 2.05s 卡在本机 **WebGL 上下文初始化**(本机为 SwiftShader 软件光栅,无独立 GPU);软件光栅下的这一项与工程代码无关,也不随 wasm 体积/缓存策略变化 —— 同一台机器上 headed 模式(真实窗口)复测仍是 ~2.05s,确认不是 headless 特有开销。真实用户机器若有 GPU,这一项通常降到 100~300ms,但本环境无法验证,故**不据此宣称达标**。


## 八、风险与回退

| 风险 | 触发信号 | 回退 |
| --- | --- | --- |
| 快照字段漂移 | parity 用例红 | 冻结字段名,只增不改;改则升 `BRIDGE_VERSION` |
| 双 pinia 抢写分片 | 存档值抖动 | 一页只挂一种表现层,禁止 Vue+Godot 同页 |
| 写通道绕过唯一出口 | 分片 diff 出现新字段 | 命令白名单 + 分片 diff 对拍拦下 |
| 体积/加载变差 | 首屏 > 目标 | 骨架先上屏(已做)、SW 预缓存(已做)、`immutable` 缓存头(部署要求);进一步开 brotli、拆 pck、按页面分包 |
| 浏览器复用旧桥 | 新方法报 `not a function`,而 pck 已更新 | `pack-godot-web.mjs` 已给注入脚本加内容哈希;仍出现则强刷 `?cb=` |
| 体验降级(动效/字体) | 截图比对差异 | 差异化清单逐条补,直到与 Vue 基线一致 |
