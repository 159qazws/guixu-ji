# 《归墟纪》像素 RPG 小样「荒驿灯火」任务书

> 版本：v0.1（待评审，未开工）  
> 日期：2026-11-30  
> 参考教程：B 站《【零基础AI游戏开发教程】03：轻松开发像素RPG》，BV1uayWzyE9t，2:03，2026-11-21  
> 项目边界：H5 单机主线不迁 Godot；本任务书只做一个可回退的像素小样，不新增经济与存档字段。

---

## 一、结论

建议走 **A 路线：在现有 H5 内做「荒驿灯火」像素俯视小样**。

- 入口挂在历练走格的「荒驿」地标，问土完成后出现「夜宿荒驿」，不新开页签。
- 玩法是 3–5 分钟的接任务 → 收集 3 枚天晶碎片 → 回驿点灯 → 结束，可重玩、可随时退出。
- **纯口味内容**：不发灵石、不发土贡、不扣体力、不加修为、不写新存档字段。
- 先做垂直切片，验证“像不像像素 RPG、值不值得扩”；不直接做常驻大系统。

这样既吸收教程的“小闭环 + 分轮迭代 + 参考图定风格”，又不破坏《归墟纪》现有的 H5 单机架构。

---

## 二、教程拆解：借什么，不借什么

| 教程动作 | 本项目处置 | 理由 |
|---|---|---|
| 用 Godot 做俯视角像素 RPG | **不照搬引擎** | 项目 2026-10 已明确表现层只做 H5/Web；Godot 版是存档评估，不再推进。双端维护会拖慢主线。 |
| 给 AI 参考游戏图，指定像素风格 | **借方法，不新画素材** | 先做素材审计，只复用 `src/assets/ai` 现有图；角色用“立绘小人/头像牌”表达，不 AI 新画、不用代码网格另造新形象。 |
| 第一轮提示词交付后先验收，再发第二轮修 Bug | **借节奏** | 每轮只做一个闭环：P1 状态机 → P2 UI → P3 验收；上一轮不通过不进入下一轮。 |
| 教程首关：守灯人 → 林地收 3 银石 → 回灯塔点亮 | **借骨架，换皮** | 改为：荒驿驿卒 → 林/水/碑三处收 3 枚天晶碎片 → 回荒驿点灯。 |
| Agent 主动生图时用提示词打断 | **不需要** | 本项目冻结素材，不允许运行时生成图片；避免包体和无授权素材风险。 |
| “不写一行代码” | **不承诺** | 仍然写 Vue/TS 代码；AI 只负责拆任务、写实现、跑验收，不替代工程纪律。 |

---

## 三、路线裁决

| 路线 | 内容 | 成本 | 风险 | 结论 |
|---|---|---|---|---|
| **A（推荐）** | H5 内「荒驿灯火」像素小样，复用现有素材 | 约 3.5–4 个工作日 | 素材不是俯视像素小人，可能“像立绘牌不像像素角色” | **先做 A**，用垂直切片验证 |
| B | 新开 Godot 像素 RPG 原型，与 H5 并行 | 约 1–2 周 | 双引擎、双包体、双验收；与现有方向冲突 | 除非明确要换引擎，否则不做 |
| C | 只借教程方法，不做像素玩法 | 0.5 天 | 与教程主题脱节，玩家无感知 | 不作为本轮主方案 |

**默认按 A 推进。** 若评审要 B，本任务书需重写范围、素材与验收，不在 A 上叠改。

---

## 四、产品定义

### 4.1 名称与入口

- 名称：**荒驿灯火**。
- 入口：`GridExploreView.vue` 的荒驿地标卡，在「荒驿问土」区块之后新增一枚「夜宿荒驿」按钮。
- 出现条件：该地标为荒驿，且本地已完成一次问土；未问土不显示，避免和问土抢注意力。
- 出口：右上角「离开」、Esc、点击遮罩均退出；退出即重置本场景，不保存进度。

### 4.2 玩法闭环

1. 进入荒驿夜景，驿卒站在灯台旁，玩家小人从入口出现。
2. 与驿卒对话，接任务：灯油将尽，去林、水、碑三处取回 3 枚天晶碎片。
3. 玩家在 9×7 格地图移动，走到碎片格按「拾取」，三枚各只能拾一次。
4. 三枚齐后回驿卒处，按「点灯」，灯台亮起，播一句收束文案。
5. 结束卡：「荒驿灯火已续」+「可再入梦」/「离开」。重开即重置。

### 4.3 地图与操作

- 逻辑地图 **9 列 × 7 行**，单格 32px，画面 288×224；320px 屏左右各留 16px。
- 地形：驿道、草地、水洼、碑石、树影、灯台、驿卒、玩家。
- 移动：四方向；移动端用 44px 方向键，桌面用方向键/WASD；一次一格，120ms 过渡。
- 交互：走到驿卒/碎片/灯台相邻格，底部出现「对话 / 拾取 / 点灯」按钮；不自动触发，避免误触。
- 碰撞：水洼、树影、碑石不可走；驿道与草地可走。

### 4.4 文案口径

- 驿卒沿用荒驿既有“只报土产、不问来路”的冷峻口吻；本场景不新增世界观大料。
- 任务文案只围绕“灯油、天晶碎片、夜路”，不承诺奖励，不暗示主线。
- 结束语留一句余味，例如：「灯亮了，荒驿今夜有人。」不写“获得××”。

---

## 五、范围冻结

### 5.1 本轮必须做

- 9×7 地图、碰撞、四方向移动、键盘/触控双输入。
- 驿卒对话、任务状态、3 枚碎片各一次、回驿点灯、结束卡、重开。
- 荒驿入口按钮、全屏覆盖层、退出与焦点回还。
- 320×568 / 390×844 / 768×1024 三档视觉验收。
- 纯状态机单测 + 组件渲染测试 + 全量回归。
- 生产 H5 单文件与离线 `file://` 验收。

### 5.2 本轮明确不做

- 不迁 Godot，不新增 Godot 场景或导出。
- 不新增路由页签、不新增底部导航项。
- 不做战斗、不做背包、不做掉落、不做成就、不做每日次数。
- 不发灵石/土贡/道韵/修为，不扣体力，不写 `guixu.*` 新字段。
- 不 AI 新画角色、立绘、图标；不用代码网格另造与素材不符的新形象。
- 不做长按、拖拽摇杆、自动寻路；先保证点按四方向稳定。
- 不做联机、排行榜、分享、广告。

---

## 六、技术方案

### 6.1 新增文件

| 文件 | 职责 |
|---|---|
| `src/core/pixelQuest.ts` | 纯状态机：地图、碰撞、移动、交互、任务阶段、重置、HUD 派生 |
| `src/core/pixelQuest.spec.ts` | 状态机单测，覆盖边界、碰撞、阶段、一次性拾取、点灯、重置 |
| `src/components/PixelQuestDialog.vue` | 全屏覆盖层：9×7 DOM 网格、角色牌、对话条、方向键、退出 |
| `src/components/PixelQuestDialog.render.spec.ts` | 渲染测试：入口、任务推进、碎片计数、点灯、退出 |
| `src/data/pixelQuest.ts` | 地图常量、文案、开关 `PIXEL_QUEST_ENABLED` |

### 6.2 改动文件

| 文件 | 改动 |
|---|---|
| `src/views/GridExploreView.vue` | 荒驿问土区块后加「夜宿荒驿」按钮；挂载 `PixelQuestDialog` |
| `src/views/GridExploreView.render.spec.ts` | 加“仅荒驿且问土后出现入口”用例 |
| `src/style.css` | 像素网格、角色牌、方向键、覆盖层样式 |

### 6.3 表现方式

- 用 **DOM 网格**，不用 Canvas：63 格规模很小，DOM 更容易做渲染测试与无障碍焦点。
- 角色不新画：玩家用 `src/assets/ai/player.webp`，驿卒从 `c_laogui.webp` / `c_wangqi.webp` 中二选一（P0 素材审计后定）；以 28–32px 小人牌呈现，配名字牌，不强行裁成四方向行走图。
- 地图底景复用 `bg_home.webp` 或现有暗色背景，叠加半透明地块与线条；不新画地图贴图。
- 角色图加 `image-rendering: pixelated`，但保留原图比例，不做拉伸变形。
- 若 P0 审计发现现有图缩到 32px 后不可辨认，**降级为“文字 + 头像牌”场景**，不新画素材。

### 6.4 数据与存档

- 场景状态只存在组件内，关闭即销毁；不写 Pinia、不写 localStorage。
- 不新增 `guixu.*` 分片；验收时对比进入前后存档字节，必须完全一致。
- 不改变荒驿问土、土贡、器铭、落签任何既有逻辑。

---

## 七、任务分解

| 阶段 | 任务 | 交付 | 通过条件 | 预计 |
|---|---|---|---|---|
| **P0** | 素材审计 + 入口点确认 | 素材候选表、入口截图 | 玩家/驿卒/底景三样都能复用；缩到 32px 可辨认 | 0.5 天 |
| **P1** | 纯状态机 + 单测 | `pixelQuest.ts` + `pixelQuest.spec.ts` | 边界/碰撞/三阶段/一次性拾取/点灯/重置全绿 | 1 天 |
| **P2** | 覆盖层 UI + 入口 + 双输入 | `PixelQuestDialog.vue`、`GridExploreView` 接线 | 320/390 不溢出；方向键/键盘都能走；可退出 | 1.5 天 |
| **P3** | 视觉与产物验收 | 截图、日志、H5/离线包 | 三档截图、全量测试、生产/离线 `pageerror=0` | 0.5 天 |
| **P4** | 文档与交付 | 内容文档、验收文档、H5/TapTap 包 | 文档同步、产物可下载 | 0.5 天 |

**总计约 3.5–4 个工作日。** 每阶段结束必须验收，不通过不进入下一阶段。

---

## 八、验收标准

### 8.1 功能

- 荒驿问土前：无「夜宿荒驿」入口。
- 问土后：入口出现；点击进入覆盖层。
- 接任务前：碎片不可拾、灯不可点。
- 接任务后：三枚碎片各拾一次；重复走同一格不再加计数。
- 三枚齐前：点灯按钮禁用并给出原因。
- 三枚齐后：回驿点灯，灯亮，结束卡出现。
- 退出/重开：状态归零，不残留半程进度。
- 存档：进入前后 `guixu.*` 字节一致；无新字段。

### 8.2 视觉与触控

- 320×568：画面不横向溢出；方向键不小于 44px；底部不压安全区。
- 390×844：角色牌、驿卒、灯台可辨认；文字不压地块。
- 768×1024：画面居中，最大宽度不超过 360px，不铺满全屏。
- 覆盖层打开时背景列表不滚动；关闭后焦点回到入口按钮。
- 键盘：方向键/WASD 可走，Esc 可退；焦点不丢到背景。

### 8.3 测试与性能

- `npm run type-check` 通过。
- 新增状态机用例不少于 20 条，渲染用例不少于 8 条。
- 全量 `npm run check` 不出现回归；测试文件/用例数只增不减。
- 390×844 120 帧：平均 ≤ 16.7ms、P95 ≤ 16.8ms、Long Task 0；DOM 节点不超过 650。
- 生产 H5 单文件与离线 `file://` 均能完成一轮；`pageerror=0`。

### 8.4 产物

- `归墟纪/index.html` 与 `归墟纪-taptap-h5.zip` 重建并交付。
- 截图：入口、接任务、拾取、点灯、结束卡、320/390/768 各一组。
- 文档：本任务书、内容增补、验收记录。

---

## 九、风险与回滚

| 风险 | 触发信号 | 处置 |
|---|---|---|
| 现有立绘缩成小人牌后“不像像素 RPG” | P0 视觉审计不过 | 降级为文字 + 头像牌；不新画素材；仍可验证玩法 |
| 入口打扰荒驿问土 | 问土按钮被挤压/误点 | 入口放在问土区块之后，独立一行；不做红点、不做动画 |
| 范围蔓延成常驻系统 | 出现奖励、次数、成就需求 | 冻结；本轮只做纯口味小样，扩展另立任务书 |
| 覆盖层滚动/焦点问题 | 320 屏背景可滚动 | 打开时锁 `body` 滚动；关闭还原；Esc 与遮罩都可退 |
| 性能回退 | Long Task > 0 或 P95 > 16.8ms | 减少阴影/过渡；必要时改为静态地块，不做逐帧动画 |
| 存档污染 | 进入前后 `guixu.*` 有差异 | 立即回滚入口；状态机不得 import 任何 store |

**回滚方式**：`PIXEL_QUEST_ENABLED=false` 即隐藏入口，组件与状态机保留但不挂载；不删既有代码。

---

## 十、下一步

1. 评审本任务书，确认走 A 路线。
2. 确认后从 **P0 素材审计** 开始：先看 `player.webp`、`c_laogui.webp`、`c_wangqi.webp`、`bg_home.webp` 缩到 32px 的效果，再决定角色牌方案。
3. P0 通过后直接进 P1 状态机，不先做 UI；状态机全绿再进 P2。

> 本任务书只定义“做什么、不做什么、怎么验收”。未评审前不写业务代码。

---

## 十一、实施记录（2026-11-30，A 路线已执行）

用户以「继续」确认 A 路线后，按 P0 → P1 → P2 → P3 推进；未迁 Godot，未新开路由页签，未 AI 新画素材。

### 11.1 P0 素材审计

- 候选立绘均为 256×256、`yuv420p`、无透明通道，缩到 32px 后不能当四方向行走图。
- 最终选 `e_lampbearer.webp` 做提灯人（黑袍、提灯、深色底，灯下辨识度最好）；玩家用 `player.webp` 圆形头像牌。
- 地图底景用 `bg_home.webp` 暗化，树/石/水/灯/碎片用 CSS 形状；没有用代码网格另造人物。
- 结论：按任务书降级分支执行「头像牌 / 立绘牌」方案，不裁行走图。

### 11.2 代码落点

- `src/data/pixelQuest.ts`：9×7 地图、起点/提灯人/灯台/三枚碎片坐标、全部文案、`PIXEL_QUEST_ENABLED`。
- `src/core/pixelQuest.ts`：纯状态机，含碰撞、对话、接任务、拾取、点灯、完成、重置、HUD 派生；不 import 任何 store。
- `src/core/pixelQuest.spec.ts`：21 项，覆盖地图尺寸、边界、碰撞、重复对话、接任务前不可拾、不自动拾取、重复拾取、三枚齐、点灯禁用、完成后锁定、重置、路径连通等。
- `src/components/PixelQuestDialog.vue`：全屏覆盖层，9×7 DOM 网格、63 个格子按钮、44px 方向键、动作键、消息条、结束卡；`Teleport to="body"`，`z-[90]`。
- `src/views/GridExploreView.vue`：荒驿问土区块后加「夜宿荒驿」入口；条件 `landmark.type === 'post' && postAskedTribute`；打开/关闭时锁/还原 `body` 滚动，关闭后焦点回入口。
- `src/views/GridExploreView.render.spec.ts`：新增 2 项入口用例（问土后出现并可开合；未问土/非荒驿不出现）。
- `src/components/PixelQuestDialog.render.spec.ts`：8 项，覆盖初态、对话、点格移动、拾取计数、三枚齐点灯、重开、关闭/Esc、`open` 切换、body 锁滚。

### 11.3 实测结果

- `npm run type-check` 通过。
- 全量 `npm run check`：**290 个测试文件 / 3365 项**全部通过（2026-11-30 新增 2 文件 / 31 项；2026-12-01 设置开关增补 3 项）。
- 开发态三档 320×568 / 390×844 / 768×1024：`overflowX=false`、格子 30.2/37.3/37.3px、方向键 44×44、结束卡按钮均在视口内、`body` 锁滚、焦点落在「再入梦」。
- 生产 H5 390×844 真实入口→覆盖层→完整一轮→退出：碎片 `3/3`、灯 `lit=1`、焦点回「再入梦」、退出后 `dialog=false`、`body overflow=""`、入口仍在；`pageerror=0`。
- 离线 `file://` 360×740：完整一轮可通，`overflowX=false`、`pageerror=0`。
- 390×844 120 帧：平均 16.54ms、P95 16.80ms、最大 16.80ms、Long Task 0、DOM 344、Heap 23.4MB。
- 截图：`docs/qa/visual/h5-production-pixel-entry-390x844.png`、`h5-production-pixel-initial-390x844.png`、`h5-production-pixel-done-390x844.png`、`h5-production-pixel-320x568.png`、`h5-production-pixel-768x1024.png`、`h5-file-pixel-*.png`。
- 产物：`归墟纪/index.html` **7,461,708 B**；`归墟纪-taptap-h5.zip` **7,777,745 B**（2026-12-01 重建；解压 11.01 MB，含 `index-DQBR8Ior.js` / `style-CkjJmTSh.css`）。

### 11.4 与任务书的口径差异

- 提灯人改用 `e_lampbearer`，不是 `c_laogui` / `c_wangqi`；理由是 P0 审计中只有它自带灯笼高光、深色底与「提灯人」语义最贴。
- 像素样式写在 `PixelQuestDialog.vue` 的 scoped style，没有改 `src/style.css`；避免污染全局。
- 提灯人立绘牌为 132% 格宽并向格外交叠，格子 `pointer-events: none` 只让按钮接点击；这是为了在 30–37px 格内仍能认出提灯人，不是新画的像素小人。
- 实施中发现并修复一个真实布局 bug：格子类名 `pq-npc` 与立绘牌类名 `.pq-npc` 冲突，导致提灯人格子本身被 `position:absolute; width:132%` 撑成整屏大块，动作键被它挡住。已把地块类统一改为 `pq-cell-*`，并加 `.pq-tile > * { pointer-events:none; }`。
- 方向键按验收口径从 34px 提到 44px；320 下覆盖层高度 489.4px，仍在 568 视口内。
- 本轮只做纯口味：不发灵石/土贡/道韵/修为、不扣体力、不写 `guixu.*` 新字段；开关 `PIXEL_QUEST_ENABLED=false` 可隐藏入口回滚。

### 11.5 未落地

- 真机 iPhone Safari / Android Chrome / 平板人工冒烟未做；本机仍是 Playwright Chromium 模拟。
- ~~未做设置页开关；当前只有代码常量 `PIXEL_QUEST_ENABLED`。~~ 已于 2026-12-01 增补，见第十二节。
- 未做长按/拖拽摇杆/自动寻路；只做点按 + 键盘。
- 未做第二段剧情、战斗、掉落、成就、每日次数。

---

## 十二、设置页开关（2026-12-01 增补）

### 12.1 改动

- `src/stores/settings.ts`：新增 `pixelQuestOn`，默认 `true`；随 `guixu.settings` 分片持久化，不进玩法存档分片。
- `src/views/SettingsView.vue`：新增「荒驿灯火 / PIXEL」卡，开关 `data-toggle="pixelQuestOn"`；只在 `PIXEL_QUEST_ENABLED` 为真时显示。
- `src/views/GridExploreView.vue`：入口条件改为 `PIXEL_QUEST_ENABLED && settings.pixelQuestOn && 荒驿 && 已问土`。
- `src/core/contentWiring.spec.ts`：把 `pixelQuestOn` 加入「定义了就必须有人调」守卫，避免设置页有开关、视图不读。
- 新增测试 3 项：设置默认开启并落盘、旧设置分片缺字段仍默认开启、关闭后入口隐藏再开恢复。

### 12.2 验收

- `npm run type-check` 通过。
- 全量 `npm run check`：**290 个测试文件 / 3365 项**全部通过。
- 生产 H5 390×844：设置卡 366×168.7，开关 `已开启 → 已关闭 → 已开启`；关闭后 6 秒落盘 `pixelQuestOn:false`；荒驿入口消失，重开后恢复；`overflowX=false`、`pageerror=0`。
- 生产 H5 320×568：设置卡 300×165.4，`overflowX=false`；开关可读可点。
- 截图：`docs/qa/visual/h5-production-pixel-settings-390x844.png`、`h5-production-pixel-settings-320x568.png`；指标 `h5-production-pixel-settings.json`。

### 12.3 边界

- 关闭只隐藏入口，不改变荒驿问土、土贡发放、主线、战斗与奖励。
- 小样进度仍只存在组件内，关闭设置或离开荒驿即销毁；`guixu.settings` 只记开关偏好，不记碎片/点灯状态。
- `PIXEL_QUEST_ENABLED=false` 仍是全局紧急回滚；设置页开关是玩家级偏好，两者为「与」关系。
- 产物已重建（2026-12-01 设置开关版）：`归墟纪/index.html` **7,461,708 B**；`归墟纪-taptap-h5.zip` **7,777,745 B**（资产 `index-DQBR8Ior.js` / `style-CkjJmTSh.css`）。第二轮「双灯」最终版见 13.5。

---

## 十三、第二段任务书：「双灯」（2026-12-01）

### 13.1 目标

- 在现有「荒驿灯火」第一夜（3–5 分钟）之后，接第二夜「渡口灯」，总时长约 8–10 分钟。
- 第一盏灯亮后不直接结束，出现「续第二盏」；玩家可选择续灯或离开。
- 第二夜由「守渡人」引出：取回 3 盏灯油，点亮渡口灯，最后两盏灯同亮。
- 仍然是纯口味：不发灵石/土贡/道韵/修为，不扣体力，不写玩法进度字段，不新增页签。

### 13.2 第二夜口径

- 新地图 9×7，仍复用 `bg_home.webp` 与 CSS 墨色地块；水面比第一夜多，形成「渡口」感。
- 第二 NPC 用现有 `e_boatkeeper.webp` 圆形立绘牌，称谓「守渡人」；不新画素材。
- 第二收集物为「灯油」，3 处：林边 `(2,2)`、水畔 `(6,2)`、旧船板下 `(6,5)`；用 CSS 琥珀灯油形状，不引入新图。
- 第二盏灯为「渡口灯」，固定在 `(4,6)`；第二夜起点仍 `(4,1)`，守渡人 `(4,2)`。
- 第二夜规则与第一夜一致：必须接任务后才能拾取；踩到不自动拾；重复拾取拒绝；3 盏齐后走到灯旁才能点灯；点灯后锁定。
- 第二夜地图：`TTTTTTTTT / T..PPP..T / T.OPNPO.T / T~~PPP~~T / S..PPP..S / T..PPPO.T / TTSTLTSTT`。

### 13.3 状态机与交互

- 状态新增 `act: 1 | 2`、`lampsLit: 0 | 1 | 2`；`phase/lampLit` 仍表示当前这一盏灯。
- `startSecondAct` 只在第一夜 `phase='done' && lampLit` 时可用；进入第二夜后 `lampsLit` 保留 1，位置回起点，收集清零，灯未亮。
- 第一夜完成卡：标题「第一盏灯亮了」，按钮「续第二盏 / 再入梦 / 离开」，焦点落「续第二盏」。
- 第二夜完成卡：标题「双灯已亮」，按钮「再入梦 / 离开」，焦点落「再入梦」。
- HUD：第一夜「天晶碎片 0/3 · 灯未亮」；第二夜「灯油 0/3 · 双灯 1/2」。点灯后当前灯亮，终局双灯 2/2。

### 13.4 验收

- `npm run type-check` 与全量 `npm run check` 全绿；新增第二夜状态机与组件用例。
- 320×568 / 390×844 / 768×1024：两夜均可走通；无横向溢出；方向键仍 44px；两张完成卡按钮均在视口内；`body` 锁滚、关闭还原、焦点回入口。
- 生产 H5 与离线 `file://`：第一夜点灯 → 续第二盏 → 三盏灯油 → 渡口灯 → 终局卡；`pageerror=0`。
- 文案明确「纯口味 · 无奖励」；设置页开关仍只控制入口显隐。
- 通过后重建 `归墟纪/index.html` 与 `归墟纪-taptap-h5.zip`，更新内容志、验收与 continuation 指标。

### 13.5 实施结果

- 数据层 `src/data/pixelQuest.ts`：第一夜/第二夜两套 9×7 地图、两套文案、`O` 灯油格、守渡人 `e_boatkeeper` 与渡口灯；保留 `PIXEL_QUEST_MAP/NPC/LAMP/CRYSTALS` 兼容旧调用。
- 状态机 `src/core/pixelQuest.ts`：新增 `act`、`lampsLit`、`startSecondAct`、`itemAt/remainingItems`；第一盏灯亮后 `lampsLit=1`，第二盏亮后 `2/2`；`isPixelQuestFinalDone` 只在第二夜完成时为真。
- 组件 `src/components/PixelQuestDialog.vue`：第二夜切守渡人立绘、灯油形状、双灯 HUD；第一夜完成卡「续第二盏 / 再入梦 / 离开」，焦点落续灯；终局卡「再入梦 / 离开」，焦点落再入梦。
- 入口文案改为「约 10 分钟 · 无奖励」；设置页开关仍只控制入口显隐。
- 测试：`pixelQuest.spec.ts` 21→28 项；`PixelQuestDialog.render.spec.ts` 8→10 项；全量 **290 文件 / 3374 项**全绿。
- 生产 H5 390×844：第一夜完成卡 `continueBtn 250.7×34`、`focusContinue=true`；第二夜 `act=2`、`灯油 0/3`、`双灯 1/2`；终局 `双灯 2/2`、`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 生产 H5 320×568：shell 296×489.4；第一夜续灯按钮 254×34，底 305.1；终局按钮底 325.1；均未溢出。
- 生产 H5 768×1024：shell 360×539.1、x=204；第二夜无横向溢出。
- 离线 `file://` 360×740：第一夜 → 续灯 → 灯油 3/3 → 双灯 2/2，`focusContinue=true`、`focusReplay=true`、`pageerror=0`。
- 性能 390×844 120 帧：第一夜 avg 16.57ms / P95 16.80ms；第二夜 avg 16.48ms / P95 16.80ms；Long Task 0；DOM 345/351；Heap 23.4MB。
- 最终产物：`归墟纪/index.html` **7,466,372 B**；`归墟纪-taptap-h5.zip` **7,779,027 B**（资产 `index-Ev4RTU6O.js` / `style-DOFkFgfx.css`）。

## 14. 独立短梦「雪灯夜」（2026-12-01）

### 14.1 定位

- 双灯已经是完整的一局（约 10 分钟），不把第三夜继续塞进同一局，避免单局超过 12 分钟。
- 「雪灯夜」做成独立短梦：从荒驿问土后的入口区另开一个按钮，单独开局、单独结束，约 3–4 分钟；与双灯不共享进度、不共享收集物。
- 仍为纯口味：不接奖励、不扣体力、不写 `guixu.*` 玩法字段；关闭覆盖层即丢状态。
- 仍只复用现有素材：NPC 用现有 `e_gatekeeper.webp` 圆牌，称谓「扫雪人」；火炭/雪灯用 CSS 形状，不新画。

### 14.2 内容与地图

- 9×7 雪夜荒驿，地图：`TTTTTTTTT / T..PPP..T / T..PNP..T / T~~PPP~~T / S.EPPPE.S / T..PPP..T / TTSTLTSTT`。
- 起点 `(4,1)`、扫雪人 `(4,2)`、雪灯 `(4,6)`；火炭 2 块：左碑下 `(2,4)`、右水边 `(6,4)`。
- 流程：走近扫雪人接任务 → 左碑/右水边各拾 1 块火炭 → 回雪灯旁点灯 → 「雪灯已亮」结束卡 → 再入梦/离开。
- 与双灯相同的手感规则：必须接任务后才能拾取；踩到不自动拾；重复拾取拒绝；2 块齐后走到灯旁才能点灯。

### 14.3 状态与 UI

- `PixelQuestAct` 扩为 `1 | 2 | 3`；第三夜 `act=3`，`lampsLit` 仅 `0 → 1`，HUD 显示「火炭 0/2 · 雪灯 0/1」。
- 第三夜从入口直接 `act=3` 开局，不经过第一夜；「再入梦」仍回雪灯起点，不串到双灯。
- 雪夜用现有背景叠冷蓝渐变 + 雪色地块，不新增图片；火炭为 CSS 暗红碎块。
- 入口区新增第二个按钮「雪灯夜 / 约 3 分钟 · 独立短梦」，与「夜宿荒驿」并列；同一个设置开关控制两者显隐。

### 14.4 验收

- `npm run type-check` 与全量 `npm run check` 全绿；新增第三夜状态机、组件与入口用例。
- 320×568 / 390×844 / 768×1024：雪灯夜可完整走通；无横向溢出；结束卡按钮在视口内；焦点回入口。
- 生产 H5 与离线 `file://`：入口 → 接任务 → 两块火炭 → 点灯 → 雪灯已亮；`pageerror=0`。
- 通过后重建 H5/TapTap，补内容志、验收、continuation 与性能指标。

### 14.5 实施结果

- 数据层 `src/data/pixelQuest.ts`：新增 `act=3`、第三夜 9×7 雪道地图、`E` 火炭格、两块火炭 `(2,4)/(6,4)`、扫雪人 `(4,2)`、雪灯 `(4,6)`；NPC 复用 `e_gatekeeper.webp`。
- 状态机 `src/core/pixelQuest.ts`：`createPixelQuestState(3)` 从雪灯起点直接开局；`ember` 加入可站白名单；雪灯点亮后 `lampsLit=1`，`isPixelQuestFinalDone` 对 `act=3` 返回 1/1 完成。
- 组件 `src/components/PixelQuestDialog.vue`：新增 `startAct` 入参；雪夜冷蓝底、雪点覆盖、树冠积雪；HUD「火炭 0/2 · 雪灯 0/1」；终局「雪灯已亮」；「再入梦」回雪灯起点。
- 入口 `src/views/GridExploreView.vue`：荒驿问土后并列「夜宿荒驿」与「雪灯夜 / 约 3 分钟 · 独立短梦」；关闭后焦点回对应入口。
- 测试：`pixelQuest.spec.ts` 28→34；`PixelQuestDialog.render.spec.ts` 10→12；`GridExploreView.render.spec.ts` 17→18；全量 **290 文件 / 3383 项**全绿。
- 生产 H5 390×844：入口雪灯按钮 324×46；`act=3`、`scene=snow`、`火炭 0/2`、`雪灯 0/1`；终局 `finalKind=snow`、`火炭 2/2`、`雪灯 1/1`、`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 生产 320×568：终局 shell 296×489.4，按钮 124×34、底 325.1；无横向溢出。
- 生产 768×1024：shell 360×539.1、x=204；无横向溢出。
- 离线 `file://` 360×740：入口 → 接任务 → 两块火炭 → 点灯 → 雪灯 1/1；`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 性能 390×844 120 帧：avg **16.52ms** / P95 16.80ms；Long Task 0；DOM 357；Heap 24.8MB。
- 最终产物：`归墟纪/index.html` **7,470,972 B**；`归墟纪-taptap-h5.zip` **7,780,359 B**（资产 `index-d0w_3h8w.js` / `style-C63PzmmC.css`）。

---

## 15. 雪灯变体「风雪加大」（2026-12-01）

### 15.1 定位

- 不新增第三个荒驿入口，避免 320/390 宽度下入口区三卡互挤；变体只从雪灯终局卡进入。
- 雪灯完成后，终局卡主按钮改为「风雪加大」；点入后仍在同一独立短梦里，只把风雪与路程加一档。
- 仍为纯口味：不发奖励、不扣体力、不写 `guixu.*` 玩法字段；关闭覆盖层即丢状态。
- 仍只复用现有素材：扫雪人继续用 `e_gatekeeper.webp`，火炭/雪灯/风雪都用 CSS，不新画。

### 15.2 内容与地图

- `PixelQuestAct` 扩为 `1 | 2 | 3 | 4`；`act=4` 为风雪加大，起点 `(4,1)`、扫雪人 `(4,2)`、雪灯 `(4,6)`。
- 地图沿用雪夜 9×7 骨架，火炭增至 3 块：左碑下 `(2,4)`、右水边 `(6,4)`、灯前雪窝 `(3,5)`。
- 流程：接任务 → 三块火炭 → 回雪灯旁点灯 → 「风雪灯已亮」终局；HUD「火炭 0/3 · 雪灯 0/1」。
- 手感规则与雪灯夜一致：必须接任务后才能拾取；踩到不自动拾取；重复拾取拒绝；三块齐后走到灯旁才能点灯。

### 15.3 状态与 UI

- `createPixelQuestState(4)` 可从测试/深链直接开局；正式入口仍只有 `act=3`。
- `startSnowPlus` 只在雪灯 `act=3 && phase='done' && lampLit` 时可用；进入 act4 后位置回起点、收集清零、灯未亮。
- 雪灯终局卡：主按钮「风雪加大」，次按钮「再入梦 / 离开」，焦点落「风雪加大」。
- 风雪终局卡：标题「风雪灯已亮」，按钮「再入梦 / 离开」，焦点落「再入梦」；再入梦回 act4 起点，不串回小雪。
- 视觉：更密斜雪、横向风线、灯亮后暖光晕；`prefers-reduced-motion` 下停动画；覆盖层补顶部/底部安全区。

### 15.4 验收

- `npm run type-check` 与全量 `npm run check` 全绿；新增 act4 状态机、组件、终局入口用例。
- 320×568 / 390×844 / 430×932 / 768×1024：雪灯终局 → 风雪加大 → 三块火炭 → 点灯 → 终局；无横向溢出、按钮在视口内、焦点回入口。
- 生产 H5 与离线 `file://`：雪灯 `1/1` 后点「风雪加大」，`act=4`、`scene=snow-plus`、HUD `0/3 → 3/3`、终局 `finalKind=snow-plus`；`pageerror=0`。
- 通过后重建 H5/TapTap，补内容志、验收、continuation 与性能指标。

### 15.5 实施结果（2026-12-01）

- 代码：`PixelQuestAct` 扩到 `1 | 2 | 3 | 4`；新增 `PIXEL_QUEST_ACT4_MAP`（雪夜图第 5 行改成 `T..EPP..T`，在 `(3,5)` 留火炭格）、`PIXEL_QUEST_ACT4_ITEMS`（`(2,4)/(6,4)/(3,5)`）、`PIXEL_QUEST_ACT4`、`startSnowPlus`。
- 状态机：`createPixelQuestState(4)` 可直开；`startSnowPlus` 只在 act3 完成且灯亮时通过；act4 点灯 `lampsLit=1`，`isPixelQuestFinalDone(act4)` 要求 `1/1`；再入梦回 act4 起点。
- UI：雪灯终局新增「风雪加大」主按钮，焦点落该按钮；act4 顶栏「雪灯夜 · 风起 · 风雪加大 · 无奖励」、HUD「火炭 0/3 · 雪灯 0/1」、终局「风雪灯已亮」；`data-pixel-quest-final-kind="snow-plus"`。
- 视觉：act4 用更密斜雪、横向风线，灯亮后棋盘内暖光晕；`prefers-reduced-motion` 停雪/风动画；覆盖层补四边安全区，棋盘与方向键加 `touch-action: manipulation`。
- 测试：`pixelQuest.spec.ts` 34→38，`PixelQuestDialog.render.spec.ts` 12→14；聚焦 52 项、全量 **290 文件 / 3389 项**全绿。
- 生产 H5 430×932（DPR 3 / touch）：雪灯终局按钮 250×34、焦点落「风雪加大」；进入 act4 后 `scene=snow-plus`、`火炭 0/3`、`雪灯 0/1`；终局 `finalKind=snow-plus`、`火炭 3/3`、`雪灯 1/1`、`focusReplay=true`；`overflowX=false`、`pageerror=0`。
- 生产 390×844：风雪终局 shell 360×539.1，按钮 122.4×34；320×568：shell 296×489.4，按钮 124×34、底 324.1；768×1024：shell 360×539.1、x=204；均无横向溢出。
- 生产 430×932 再入梦：`act=4`、`snow-plus`、`火炭 0/3`、`雪灯 0/1`，未串回 act3。
- 离线 `file://` 360×740：雪灯 `1/1` → 风雪加大 → 三块火炭 → 点灯 → `finalKind=snow-plus`、`lamps=1`、`lampTotal=1`、`focusReplay=true`、`errors=[]`；再入梦仍 act4。
- 性能 390×844 120 帧：avg **16.58ms** / P95 16.70ms / max 16.80ms；Long Task 0；DOM 359；Heap 24.8MB。
- 产物：`归墟纪/index.html` **7,474,715 B**；`归墟纪-taptap-h5.zip` **7,781,360 B**（资产 `index-BKGg-uYj.js` / `style-DYCfUjyW.css`）。
- 截图：`h5-production-pixel-snow-initial-430x932.png`、`h5-production-pixel-snow-final-430x932.png`、`h5-production-pixel-snow-plus-initial-430x932.png`、`h5-production-pixel-snow-plus-final-430x932.png`、`h5-production-pixel-snow-plus-final-390x844.png`、`h5-production-pixel-snow-plus-final-320x568.png`、`h5-production-pixel-snow-plus-final-768x1024.png`、`h5-production-pixel-snow-plus-replay-430x932.png`、`h5-file-pixel-snow-plus-snow-final-360x740.png`、`h5-file-pixel-snow-plus-initial-360x740.png`、`h5-file-pixel-snow-plus-final-360x740.png`、`h5-file-pixel-snow-plus-replay-360x740.png`。
- 指标：`h5-production-pixel-snow-plus.json`、`h5-file-pixel-snow-plus.json`、`h5-production-pixel-snow-plus-perf.json`。

---

## 16. 只读「灯录」（2026-12-01）

### 16.1 定位

- 双灯、雪灯、风雪三段短梦各完成一次后，在灯录里留一盏灯；只记梦，不发奖励、不扣体力、不改玩法与主线。
- 不新增第三张荒驿入口卡（320/390 会挤）：入口做成两张小样卡下方的一行文字按钮「灯录 · 已亮 N/3」，同一开关 `pixelQuestOn` 控制显隐。
- 记录只落 `guixu.settings` 的 `lampSeen`（界面偏好分片），不进玩法存档分片；只记「梦到过」，不记次数、时间、奖励。

### 16.2 数据与规则

- 新增 `src/data/lampRecord.ts`：3 条灯具（`double` 荒驿灯·渡口灯 / `snow` 雪灯 / `snow-plus` 风雪灯），字段含名称、来源、未点亮文案、一句灯下话；`LAMP_RECORD_TOTAL = 3`。
- `normalizeLampSeen(raw: unknown): LampRecordId[]`：只留已知 id、去重、按条目顺序稳定；坏档/旧档无字段一律回落 `[]`。
- 记录时机：`PixelQuestDialog` 首次进入 `done` 时向父层抛 `done(kind)`；第一夜完成不算，第二夜 `double`，雪灯 `snow`，风雪 `snow-plus`。父层合并进 `settings.lampSeen`。
- 重复完成同一盏灯：不改数据、不弹提示、不写次数。

### 16.3 UI

- 新增 `LampRecordDialog.vue`：全屏覆盖层、`max-w-[360px]`、三张灯卡；灯笼用 CSS 形状与暖光，未点亮为冷灰；状态「已点亮 / 未入梦」；底部「已记 N/3 · 只记梦，不取物 · 不发奖励」。
- 关闭：关闭按钮 / 遮罩 / Esc 均可；打开锁 `body` 滚动，关闭还原并把焦点回灯录入口。
- 不新画素材：灯笼是 CSS 形状，NPC 立绘不复用进灯录。

### 16.4 验收

- 完成双灯 → 1/3；完成雪灯 → 2/3；完成风雪 → 3/3；重复完成不再增加。
- 灯录不产生奖励：进入前后 `guixu.*` 除 `guixu.settings` 外逐字节一致；`guixu.settings` 只多 `lampSeen`。
- 320×568 / 390×844 / 430×932 / 768×1024：灯录可开可关、三张卡文字不截断、无横向溢出、按钮在视口内。
- 生产 H5 与离线 `file://`：`pageerror=0`；性能 390×844 120 帧 avg ≤ 16.7ms、Long Task 0。
- 全量 `npm run check` 全绿；新增数据/组件/入口用例。

### 16.5 回滚

- `PIXEL_QUEST_ENABLED=false` 或设置页关闭 `pixelQuestOn` 即隐藏灯录入口；组件与数据保留。
- `lampSeen` 只增不改玩法；如需彻底清空，删该字段即可回落空记录。

### 16.6 实施结果（2026-12-01）

- 数据：新增 `src/data/lampRecord.ts`——3 条灯具（`double` / `snow` / `snow-plus`）、`LAMP_RECORD_TOTAL`、`normalizeLampSeen`（只留已知 id、去重、按条目顺序）、`addLampSeen`、`lampRecordRows`、文案表。
- 存储：`settings.lampSeen: string[]`，默认 `[]`，随 `guixu.settings` 落盘；读取一律过 `normalizeLampSeen`，旧档缺字段回落空记录。
- 记录：`PixelQuestDialog` 在 `phase='done'` 时抛 `done(kind)`；第一夜不记，第二夜 `double`、雪灯 `snow`、风雪 `snow-plus`；`GridExploreView` 合并进 `settings.lampSeen`，重复完成长度不变即不写。
- UI：新增 `LampRecordDialog.vue`（`max-w-[360px]`、三张灯卡、CSS 灯笼 + 暖光，未亮为冷灰）；入口做成两张小样卡下方的一行文字按钮「灯录 · 已亮 N/3」，不新增第三张整卡；关闭按钮/遮罩/Esc 可退，锁 body，关后焦点回入口。
- 测试：新增 `lampRecord.spec.ts` 6 项、`LampRecordDialog.render.spec.ts` 8 项；`GridExploreView.render.spec.ts` 18→20，`settings.spec.ts` +2；全量 **292 文件 / 3407 项**全绿。
- 生产 H5 430×932（DPR 3 / touch）：入口 `0/3`；灯录 shell 360×314.4、卡片 334×68.1、关闭 40×32；走完双灯 `1/3`、雪灯 `2/3`、风雪 `3/3`，三张卡全部「已点亮」；`focusClose=true`、`overflowX=false`、`pageerror=0`。
- 390×844 / 320×568 / 768×1024：shell 360 / 296 / 360，卡片 334 / 270，均无横向溢出；Esc 关闭后 `body overflow=""`、焦点回灯录入口。
- 刷新后：`guixu.settings.lampSeen=["double","snow","snow-plus"]` 仍在，入口 `3/3`，灯卡全亮。
- 离线 `file://` 360×740：入口 `0/3`、shell 336×314.4、可开可关、`errors=[]`。
- 性能 390×844 120 帧（灯录打开时）：avg **16.54ms** / P95 16.80ms / max 16.80ms；Long Task 0；DOM 265；Heap 24.8MB。
- 产物：`归墟纪/index.html` **7,480,668 B**；`归墟纪-taptap-h5.zip` **7,782,927 B**（资产 `index-BqB_q2wW.js` / `style-C9x9_hk2.css`）。
- 截图：`h5-production-lamp-record-empty-430x932.png`、`h5-production-lamp-record-double-430x932.png`、`h5-production-lamp-record-snow-430x932.png`、`h5-production-lamp-record-full-430x932.png`、`h5-production-lamp-record-full-390x844.png`、`h5-production-lamp-record-full-320x568.png`、`h5-production-lamp-record-full-768x1024.png`、`h5-production-lamp-record-closed-430x932.png`、`h5-production-lamp-record-reload-430x932.png`、`h5-file-lamp-record-initial-360x740.png`、`h5-file-lamp-record-closed-360x740.png`。
- 指标：`h5-production-lamp-record.json`、`h5-file-lamp-record.json`、`h5-production-lamp-record-perf.json`。

---

## 17. 灯录「题记」（2026-12-01）

### 17.1 定位

- 三盏灯全亮（`3/3`）后，灯录底部补一段合灯题记；只赏文字，不发奖励、不加按钮、不写字段。
- 显隐完全由 `lampSeen` 长度派生（`litCount === LAMP_RECORD_TOTAL`），不新增存档字段，也不引入新状态。
- 0/3、1/3、2/3 一律不显示题记——差一盏就还是没合灯。

### 17.2 内容

- 数据落 `lampRecord.ts` 的 `LAMP_RECORD_INSCRIPTION`：标题「合灯」，两行题记 + 一行脚注。
- 文案只回收三段短梦的意象（驿道、渡口、雪、风、灯下干地），不承诺任何奖励或数值。
- 视觉：题记块用细边框 + 暖色标题，字号沿用 9–11px；CSS 竖线或印痕做「记」的观感，不新画素材。

### 17.3 验收

- 0/3、2/3 无题记节点；3/3 出现，文案含「合灯」与三梦意象，正文不含「灵石/奖励/领取」。
- 320×568：题记出现后灯录整体仍不出屏（不横向溢出、底部按钮仍可点）。
- 390/430/768 无横向溢出；Esc 关闭、焦点回入口不变。
- 生产 H5 与离线 `file://`：`pageerror=0`；性能 120 帧 avg ≤ 16.7ms、Long Task 0。
- 全量 `npm run check` 全绿；新增数据与组件用例。

### 17.4 回滚

- 删 `LAMP_RECORD_INSCRIPTION` 与组件内 `v-if` 即回到「只有三张灯卡」；`lampSeen` 数据不动。

### 17.5 实施结果（2026-12-01）

- 数据：`lampRecord.ts` 增 `LAMP_RECORD_INSCRIPTION`（标题「合灯」+ 两行题记 + 脚注「梦到这里，灯都替你留着。」），字段化不写库。
- 组件：`LampRecordDialog.vue` 在 `litCount === LAMP_RECORD_TOTAL` 时渲染题记块（`data-lamp-inscription="1"`），细边框、暖色标题、右下角一枚歪印；0/3、1/3、2/3 一律不出现。
- 测试：`lampRecord.spec.ts` 6→8；`LampRecordDialog.render.spec.ts` 8→11（含「2/3 无题记」「3/3 出现」「随记录实时增减」）；`GridExploreView.render.spec.ts` 20 项内补 1/3 无题记断言；全量 **292 文件 / 3412 项**全绿。
- 生产 H5 430×932：2/3 无题记、shell 360×314.4；3/3 有题记、shell 360×410.1、题记块 334×87.8、脚注 334×20.5，`focusClose=true`、`overflowX/Y=false`、`pageerror=0`。
- 390×844 / 320×568 / 768×1024：3/3 时 shell 高 410.1；320 下 shell 296 宽、bottom 489.1（568 内），三档均无横向/纵向溢出。
- 离线 `file://` 360×740：题记正常出现、shell 336×410.1、Esc 关闭后 `body` 解锁、`errors=[]`。
- 性能 390×844 120 帧（题记在场）：avg **16.63ms** / P95 16.80ms / max 16.80ms；Long Task 0；DOM 273；Heap 24.8MB。
- 产物：`归墟纪/index.html` **7,481,833 B**；`归墟纪-taptap-h5.zip` **7,783,207 B**（资产 `index-BXCy4DYM.js` / `style-Bv42G0is.css`）。
- 截图：`h5-production-lamp-inscription-none-430x932.png`、`h5-production-lamp-inscription-430x932.png`、`h5-production-lamp-inscription-{390x844,320x568,768x1024}.png`、`h5-file-lamp-inscription-360x740.png`。
- 指标：`h5-production-lamp-inscription.json`、`h5-file-lamp-inscription.json`。

---

## 18. 短屏兜底与真机冒烟稿（2026-12-01）

### 18.1 背景

- 灯录带题记时整卡高 410px：320×568 仍可放下，但真机浏览器工具栏、分屏、横屏会再吃掉 100px 左右，旧机型（如 iPhone SE 一代 320×480）会顶到边。
- 真机是唯一还没做的验收环节；模拟器量不出 30px 格的手指命中率、刘海安全区与微信内置浏览器的差异。

### 18.2 改动

- `LampRecordDialog` 外壳加 `max-height: 100%` + `overflow-y: auto` + `overscroll-behavior: contain`，高度取父层内容盒（自动扣掉 `env(safe-area-inset-*)` padding）。
- 头部（标题 +「合上」）改 `sticky top-0` 并补底色，滚到底也能一键关；不新增按钮、不改文案。
- 正常屏（≥568 高）不出现滚动条，视觉与之前一致。

### 18.3 真机冒烟稿

- 新增 `docs/qa/visual/device-smoke.md`：设备矩阵、12 项照着点的步骤、判定标准、记录表与失败模板。
- 覆盖：首屏/建档、荒驿问土、第一夜、双灯、雪灯、风雪加大、灯录 0→3、短屏滚动、刘海安全区、旋转、离线、后台切换、连开十次。

### 18.4 验收

- 320×420（模拟被工具栏吃高）：灯录外壳高度 ≤ 可用高度，内部可滚，`合上` 始终在视口内且可点；Esc/遮罩同样可退。
- 320×568：`scrollHeight === clientHeight`，不出现滚动条，原视觉不变。
- 390×844 / 430×932 / 768×1024：尺寸与 §17 一致，无横向溢出。
- 生产 H5 与 `file://`：`pageerror=0`；性能 120 帧 avg ≤ 16.7ms、Long Task 0。
- 全量 `npm run check` 全绿；组件补短屏结构用例。

### 18.5 实施结果（2026-12-01）

- 组件：`LampRecordDialog` 外壳 `max-height:100%` + `overflow-y:auto` + `overscroll-behavior:contain`；头部 `sticky top-0` 并补底色，滚动时标题与「合上」常驻；正常屏不出现滚动条。
- 测试：`LampRecordDialog.render.spec.ts` 11→12（外壳可滚、头部含关闭键且位于卡片之前）；全量 **292 文件 / 3413 项**全绿。
- 短屏 320×420（模拟被工具栏吃高）：外壳 396 高（视口内 12–408），`scrollHeight 414 > clientHeight 394` 可滚，滚动前后「合上」均在视口（37–69），`position=sticky`，`scrollTop` 最大 20，`overflowX/Y=false`，`pageerror=0`。
- 320×568：外壳 416.1、`scrollHeight === clientHeight`，不出现滚动条；430×932 外壳 416.1，与常规屏一致。
- 离线 `file://` 320×420：可滚、可开可关、`errors=[]`。
- 真机冒烟稿：新增 `docs/qa/visual/device-smoke.md`（设备矩阵、12 项步骤、判定、记录表、失败模板、已知取舍）。
- 产物：`归墟纪/index.html` **7,482,210 B**；`归墟纪-taptap-h5.zip` **7,783,347 B**（资产 `index-BzIuarjp.js` / `style-nQNGma3H.css`）。
- 截图：`h5-production-lamp-shortscreen-top-320x420.png`、`h5-production-lamp-shortscreen-bottom-320x420.png`、`h5-production-lamp-shortscreen-closed-320x420.png`、`h5-production-lamp-shortscreen-normal-320x568.png`、`h5-production-lamp-shortscreen-wide-430x932.png`、`h5-file-lamp-shortscreen-320x420.png`。
- 指标：`h5-production-lamp-shortscreen.json`、`h5-production-lamp-shortscreen-normal.json`。

---

## 19. 第四梦「雨夜听漏」（2026-12-01）

### 19.1 定位

- 荒驿第三段短梦：雨夜檐漏，灯芯被浇湿；替守灯人取三盏干的灯油，点亮「雨灯」。
- 与雪灯夜同构（三件物 + 一盏灯 + 无奖励），只换场景、人家与文案；不新增系统、不写玩法字段。
- 灯录由三盏扩到四盏（`rain`），题记改口为四盏；入口仍走文字链，不新增整卡。

### 19.2 数据

- `PixelQuestAct` 增 `5`；新增 `MAP5_ROWS`（9×7，水洼在 x3/x5 y3，灯油在檐下 (2,2)、灶边 (6,2)、旧舟 (2,5)）、`PIXEL_QUEST_ACT5_ITEMS`、`ACT5_TEXT`、`PIXEL_QUEST_ACT5` 并注册进 `PIXEL_QUEST_ACTS`。
- 文案：`subtitle 雨夜 · 檐下灯`、`tagline 第四梦`、`lampName 雨灯`、`npcName 守灯人`、`itemName 灯油`。
- 主文案增 `rainDone 雨灯已亮` / `rainDoneSub 雨还在下，檐下这一小块是干的。`、`rainEntry 雨夜听漏`、`rainEntryMeta`、`rainEntrySub`。

### 19.3 状态机与灯录

- `isPixelQuestFinalDone` 收 act5（`lampsLit>=1`）；`actionFor` done 分支给「雨灯已亮」；`movePixelQuest` 的 done 拒绝理由补一句雨夜口吻。
- 灯录增第 4 条 `rain`（雨灯 / 雨夜听漏）；`LAMP_RECORD_TOTAL` 变 4；合灯题记改为「驿道的灯、渡口的灯、雪里的灯、雨里的灯」。
- 记录时机：act5 走完 → `done('rain')`；重复完成不加。

### 19.4 UI

- 雨夜棋盘加 `pq-rain`：CSS 斜向雨丝（重复渐变 + 位移），`prefers-reduced-motion` 下静止；雪类样式不叠加。
- 终局卡 kind `rain`；NPC 立绘仍用现有 `e_lampbearer`，不新画。
- 入口：两张小样卡下方一行两枚文字链——「雨夜听漏 · 第四梦」与「灯录 · 已亮 N/4」，320 宽不换行不截断。

### 19.5 验收

- act5 走完：0/3 → 3/3，终局「雨灯已亮」，`data-pixel-quest-final-kind="rain"`；再入梦回 act5 初态。
- 灯录 4/4 时题记出现且含「雨里的灯」；3/4 不出现。
- 320/390/430/768 无横向溢出；雨丝不遮挡按钮（`pointer-events:none`）；性能 120 帧 avg ≤ 16.7ms、Long Task 0。
- 离线 `file://` 与生产 H5 `pageerror=0`；全量 `npm run check` 全绿。

### 19.6 回滚

- 删 act5 注册、`rain` 灯录条目与入口链接即可回三盏灯；`lampSeen` 里残留的 `rain` 会被 `normalizeLampSeen` 自动丢弃。

### 19.7 实施结果（2026-12-01）

- 数据：`MAP5_ROWS` 9×7 落成（水洼 x3/x5 y3，树在 x0/x8 y0、y3 角），三盏灯油在檐下 (2,2)、灶边 (6,2)、旧舟 (2,5)，NPC (4,2)、雨灯 (4,6)；注册进 `PIXEL_QUEST_ACTS`，`createPixelQuestState(5)` 起点 (4,1)。
- 状态机：`isPixelQuestFinalDone` 收 act5；`actionFor` done 给「雨灯已亮」；done 后移动拒绝理由「雨灯已亮，雨声还在。」。
- 灯录：`LAMP_RECORD_TOTAL=4`，第 4 条 `rain`；题记首行「驿道的灯、渡口的灯、雪里的灯、雨里的灯，今夜都点过了。」
- 组件：`PixelQuestDialog` 增 `isRain`、终局分支、`data-pixel-quest-final-kind="rain"`、`data-pixel-scene="rain"`、`pq-rain` 斜雨（0.9s 位移，`prefers-reduced-motion` 静止），雨层 `pointer-events:none`。
- 缺陷与修正（三处，都是真问题）：
  1. 守灯人 (4,2) 挡在檐下与灶边之间，原用例路径直穿 NPC 被拒 → 视图/对话框两处用例改走下方绕行（`down,right×4,up` 与 `down,left×4,down×2`）。
  2. `replay()` 只认 act3/act4，雨灯终局「再入梦」落回第一夜 → 补 act5 分支，再入梦回 (4,1)。
  3. 320×420 下棋盘+方向键 487 高、外壳不滚且 `body` 锁滚，方向键够不到 → 外壳 `max-height:100%`+`overflow-y:auto`；再补 `@media (max-height:560px)` 收窄棋盘（`calc((100vh-300px)*9/7)`）、藏副标题与提示行、压扁消息条，最终外壳 367.2 高、不滚、方向键首屏可见。
- 测试：新增 act5 describe 3 项；`pixelQuest.spec` +3、`PixelQuestDialog.render.spec` +2、`GridExploreView.render.spec` +1，全量 **292 文件 / 3419 项**全绿。
- 生产验收（430×932）：入口「灯录 · 已亮 0/4」「雨夜听漏 · 第四梦」；开局 `act=5`、`scene=rain`、灯油 0/3、雨层在；走完 3/3、`final-kind=rain`、文案「雨灯亮了。雨还在下，灯罩下没有溅到一滴。」；离场后灯录 1/4（只亮雨灯、无题记）。
- 灯录：3/4 无题记；4/4 四张卡「已点亮」全亮 + 题记出现；320×568 / 390×844 / 430×932 / 768×1024 均无横向溢出、无需滚动。
- 短屏 320×420：外壳 367.2（视口内 26.4–393.6），`scrollHeight 365 === clientHeight 365`，方向键 340.6–384.6 首屏可见且可点（点 ↓ 有响应）。
- 离线 `file://` 390×844：act5 走完、灯录 4/4 题记、Esc 关闭，`errors=[]`。
- 性能（320×420，雨丝动画在跑）：120 帧 avg **16.58ms**、p95 16.8ms、max 16.8ms，Long Task 0，DOM 369，heap 26.3MB。
- 产物：`归墟纪/index.html` **7,485,680 B**（SHA256 `1B49661697ED22E47A366D0E44DD0158BE4E7EA9400BCFCB97C10E04987FC6AC`）；`归墟纪-taptap-h5.zip` **7,784,288 B**（资产 `index-D5M-uCfb.js` / `style-D7ITKcd4.css`）。
- 截图：`h5-production-rain-start-430x932.png`、`h5-production-rain-done-430x932.png`、`h5-production-lamp-4-lamps-1of4-430x932.png`、`h5-production-lamp-4-lamps-4of4-430x932.png`、`h5-production-lamp-4-lamps-390x844.png`、`h5-production-lamp-4-lamps-320x568.png`、`h5-production-lamp-4-lamps-768x1024.png`、`h5-production-rain-short-fix-top-320x420.png`、`h5-production-rain-short-fix-bottom-320x420.png`、`h5-file-rain-done-390x844.png`、`h5-file-lamp-4-lamps-390x844.png`。
- 指标：`h5-production-rain.json`（四档灯录 + 雨夜 + 性能）、`h5-production-rain-short-fix.json`、`h5-file-rain.json`。

### 19.8 积水打湿规则（2026-12-01 增补）

- 目的：让第四梦有自己的手感，不同构于雪灯夜；仍是纯表现，不发奖励、不写 `guixu.*`。
- 数据：`PixelQuestActConfig` 增可选 `wetSpots` / `drySpots`；act5 配两处檐下积水 (3,4)/(5,4)，两处干处檐下 (2,2)、灶边 (6,2)。`PixelQuestText` 增可选 `splash` / `dried` / `wetTail`。
- 状态：`PixelQuestState.wetOils`（其它幕恒 0）；`dryOilCount = 已拾 - 打湿`；`createPixelQuestState` / `startSecondAct` 均置 0。
- 规则：任务中携干油踩积水 → `wetOils+1`（只湿干油，湿上加湿不叠）；站上干处 → 归零并提示；点灯要求 `dryOilCount === 3`，不足时禁用理由带「有 N 盏被雨打湿，去檐下或灶边烘一烘」。
- 顺序坑：烘干判断必须排在「脚边有油」提示之前，否则灶边/檐下拾取会吞掉烘干文案。
- UI：棋盘积水格叠 `.pq-puddle` 水面；HUD 灯油计数后挂「· 湿 N」；雨灯点亮后 `.pq-rain::after` 透明度 0.55 → 0.3、动画放慢到 1.6s（檐下干地撑住）。
- 测试：`pixelQuest.spec` +1（打湿/烘干/湿油不叠/点灯拦截）、`PixelQuestDialog.render.spec` +1（积水两点、湿 1、烘干消失）；全量 **292 文件 / 3421 项**全绿。
- 生产 430×932：拾檐下 1/3 → 踩 (3,4) 出「· 湿 1」与「一脚踩进积水…」→ 灶边烘干回「在干处烘了烘」→ 3/3 点灯 `final-kind=rain`，亮灯后雨丝透明度 **0.3**（亮前 0.55）；再开一局湿着油去灯前，按钮禁用读作「还差 3 盏干灯油（有 1 盏被雨打湿，去檐下或灶边烘一烘）」。
- 短屏 320×420：湿 1 时外壳仍不滚、无横向溢出；离线 `file://` 390×844 打湿与烘干均生效，`errors=[]`。
- 产物：`归墟纪/index.html` **7,487,757 B**（SHA256 `681F3305EBE629653418A0BDAB8A6B6D63127ED1A3E85A1E08E922EEA65AE640`）；`归墟纪-taptap-h5.zip` **7,784,975 B**（`index-BMEDv3By.js` / `style-BSMt7wBl.css`）。
- 截图：`h5-production-rain-wet-430x932.png`、`h5-production-rain-wet-blocked-430x932.png`、`h5-production-rain-wet-320x420.png`、`h5-production-rain-lit-thin-430x932.png`、`h5-file-rain-dried-390x844.png`。
- 指标：`h5-production-rain-wet.json`、`h5-production-rain-wet-short-file.json`。
---

## 20. 灯录「灯下旧事」（2026-12-01）

### 20.1 定位

- 灯录从「一张一行的清单」往「可以翻的小册」走一小步：点已亮的灯卡，展开该盏灯的两行旧事；再点收起。
- 纯文字、只读，不发奖励、不加数值、不写任何新字段；未入梦的卡不可展开。
- 一盏灯一段，四段均取自各短梦里出现过的人与物，不新增世界观设定。

### 20.2 数据

- `LampRecordEntry` 增 `story: readonly string[]`（两行）；四条各配一段。
- `LAMP_RECORD_TEXT` 增 `storyToggle 灯下旧事` / `storyClose 收起旧事`。
- 数据用例：每条 story 恰两行、无「灵石/土贡/道韵/修为/领取/奖励」字样。

### 20.3 交互

- 单开手风琴：同一时刻只展开一张，切另一张自动收起上一张；再点同一张收起。
- 只有 `lit` 的卡可点、可获焦（`role=button`、`tabindex=0`、`aria-expanded`、Enter/Space 同 click）；未入梦卡不响应。
- 关闭灯录或 `open=false` 时重置展开态，重开不残留。
- 卡内新增 `data-lamp-story-toggle="1"` 与 `data-lamp-story="<id>"` 便于验收。

### 20.4 样式

- 旧事块左侧一道暖色细线 + 右下角一枚歪印，正文 9px/1.75，颜色比 lore 略暗，像后添的批注。
- 已亮卡加 `cursor-pointer` 与 `focus-visible` 细描边；未亮卡保持原样。

### 20.5 验收

- 四盏全亮：点雨灯 → 展开「守灯人把湿灯芯在袖口上按干。/ 檐水一滴一滴，他数到第三十下，雨就小了。」；切风雪灯自动收起并展开对应两行；再点收起。
- 仅点亮一盏时，点其余未亮卡无反应、`data-lamp-open=0`。
- 430×932 / 390×844 / 768×1024：展开不滚动、无横向溢出。
- 320×568：展开后内容超出，外壳可滚，`合上` 与头部常驻，关闭键始终可点。
- 离线 `file://`：展开、Esc 关闭、重开不残留。
- 全量 `npm run check` 全绿。
---

## 21. 灯录封页与收束句（2026-12-01）

### 21.1 定位

- 给灯录一本“册子”的头尾：四盏全亮时顶部一行封页字「荒驿灯录 · 四夜」；四段灯下旧事都翻过后，题记末尾多一句「旧事也都翻过了，睡罢。」
- 两处都是纯文字，不发奖励、不加按钮、不写存档字段；翻读记录只存在本次打开期间。

### 21.2 数据

- 新增 `LAMP_RECORD_COVER = '荒驿灯录 · 四夜'`。
- `LAMP_RECORD_INSCRIPTION` 增 `afterword`。

### 21.3 交互

- 封页：`litCount === 4` 时出现在标题与列表之间，0/4、3/4 不出现。
- 收束句：`readIds` 记录本次打开期间翻开过旧事的灯，四盏都翻过且四盏全亮时，题记底部出现；关灯录或 `open=false` 清空 `readIds`，重开回到无收束句。
- 只翻一段、两段都不出；未亮卡不可翻，所以不可能凑齐。

### 21.4 样式

- 封页：9px、字距 0.18em、暖金色 55%，两侧各一道渐隐细线，像书页上的一行题签。
- 收束句：题记底部一道细分隔线，9px 暖金色 80%，比正文轻，像合卷时添的一笔。

### 21.5 验收

- 3/4：无封页、无题记；4/4：封页出现、题记出现、收束句未出现。
- 依次翻四段后收束句出现；只翻 1～3 段不出现；关掉重开归零，封页仍在。
- 430×932 / 390×844 / 768×1024：四盏 + 收束句外壳不滚、无横向溢出。
- 320×568：四盏 + 封页即需滚动（566 > 542），头部与「合上」常驻；320×420 同样可滚可关。
- 离线 `file://`：封页、收束句、重开归零均正常。
- 全量 `npm run check` 全绿。
---

## 22. 灯录：首屏放下与重开复位（2026-12-01）

### 22.1 本轮三个真问题

1. **封页被标题栏压住**：标题栏是 sticky 且带 `-mt-3` 负边距 + 不透明底色，外壳又有 10～12px 上内边距，结果 320 宽下封页那行被压掉上半截（量到 head.bottom 88 / cover.top 80，重叠 8px）。
2. **短屏一打开就得滚**：封页多占一行后 320×568 需要滚动（566 > 542），首屏缺题记。
3. **关掉重开不回顶部**：上次滚到题记，这次一进来就是半截，得自己往上推。

### 22.2 改法

- 标题栏去掉 `-mt-3`，外壳 `padding-top: 0`，标题栏自带 `pt-3`——标题栏从外壳上边缘开始，滚动时 sticky 贴住上边缘，不再压住下面的封页，也不会在上边缘留一条内容缝。
- 短屏媒体查询从 `max-height: 560px` 提到 `620px`（568 落在 560 外，等于没生效），并在块内：外壳 padding 10 / 上加 0、封页 margin 4、列表 margin 4、卡间距 4、题记 margin+padding 6、**收起页脚那行**（与副标题重复）。
- 外壳加 `ref="shell"`，`open` 变 true 时下一帧 `scrollTop = 0`。
- 副标题在 4/4 时多带「已翻 n/4」，`readIds` 变更即刷新——收束句有了可见的进度，不用猜还差哪张。

### 22.3 数字

- 320×568：整卡 521px（< 542），4/4 封页+四卡+题记一次放满，不滚。
- 320×420：521 > 394，内部滚动；滚到底 `scrollTop=127`，关掉重开回 `0`。
- 430×932 / 390×844 / 768×1024：566px，不滚不溢出，封页与题记完整。
- 离线 `file://` 与生产同值，`errors=[]`。
- 全量 **292 文件 / 3428 项**全绿（灯录渲染 spec 由 16 → 18）。
---

## 23. 入口那一句：还差哪一夜（2026-12-01）

### 23.1 设计目标

- 玩家在荒驿问土时，只看得到两张小样卡和「灯录 · 已亮 1/4」，却不知道差的是哪几夜、也没法判断“下一步该点哪个”。
- 在两组入口卡下方补一句动态提示：亮了几盏、还差哪几夜；四盏齐了改口说“都点过了，灯录里还留着几段旧事”。
- 纯文本、不接任何按钮、不写存档，不改玩法逻辑。

### 23.2 数据

- `LAMP_RECORD_ENTRIES` 每条加 `night` 短称（渡口灯 / 雪灯 / 风雪灯 / 雨灯，2～4 字），只给提示用；卡片里仍用全名「荒驿灯 · 渡口灯」。
- 新增纯函数 `lampEntryHint(seen)`：内部先走 `normalizeLampSeen`，脏值不影响口径。
  - 0/4：「四夜一盏未点；灯下的第一场梦还在等。」
  - 缺一盏：「已亮 3/4；只差「雨灯」那一夜。」
  - 缺多盏：「已亮 1/4；还差「雪灯」「风雪灯」「雨灯」。」
  - 4/4：「四夜的灯都点过了；灯录里还留着几段旧事。」

### 23.3 接线

- `GridExploreView` 加 `lampHint` computed，渲染成 `p[data-lamp-entry-hint]`，带 `data-lamp-seen`，位置在两张小样卡之后、「雨夜听漏 / 灯录」那一行之前。
- 9px、`text-ink/35`，与入口卡里的说明文字同层，不抢主标题。

### 23.4 验收

- 0/4、1/4、3/4、4/4 四段文案都正确；脏值（`'nope'`、`null`）不影响计数。
- 320 宽：提示单行放下（15px 高），无横向溢出；430 宽同。
- 离线 `file://` 同值，`errors=[]`。
- 全量 **292 文件 / 3431 项**（灯录数据 spec +2、走格渲染 spec +1）。
---

## 24. 雨夜入口的「新」角标（2026-12-01）

### 24.1 设计目标

- 雨夜是后加的一夜，进梦前看不出哪一夜是新的；把「新」挂到入口卡上，给新内容一条发现路径。
- 只挂到雨灯亮起为止：点亮即撤，不把「新」长期挂在界面上变成噪音。

### 24.2 改法

- `PIXEL_QUEST_TEXT.rainEntryNew = '新'`（不进玩法数据，纯文案）。
- `GridExploreView` 加 `rainIsNew` computed：`!normalizeLampSeen(settings.lampSeen).includes('rain')`。
- 雨夜入口标题行末尾插一枚 8px 描边小签（`data-pixel-rain-new="1"`），与标题同一行、`align-middle`，不占第二行高度；入口按钮同时给 `data-rain-new="1|0"` 便于断言。

### 24.3 验收

- 0/4、3/4（缺雨灯）：有「新」；4/4：无「新」，`data-rain-new=0`。
- 320×568：入口按钮高 43px 不变，「新」在按钮内、无截断、无横向溢出。
- 离线 `file://` 390×844 同值，`errors=[]`。
- 全量 **292 文件 / 3432 项**。
---

## 25. 雨夜「第二阵」（2026-12-01）

### 25.1 设计目标

- 雨夜的积水规则只在“手里还有干油”时才有反馈；三盏油都被打湿后，再踩水一声不响，像规则断了。
- 补一个零成本的氛围事件：手里没干油时再踩进积水，雨忽然紧一阵（雨丝更密更快 1.4 秒）并给一句话，提醒“这一夜还在下”，不扣油、不加难度。

### 25.2 状态与规则

- `PixelQuestState.gusts: number`，四个入口建 state 时归零（`createPixelQuestState`、`startSecondAct`）。
- `movePixelQuest` 里把踩水拆成两支：
  - `dryOilCount > 0`：照旧打湿一盏（`wetOils + 1`，原提示不变）。
  - `dryOilCount === 0`：`gusts + 1`，消息 `cfg.text.gust`。
  - 两支都要求 `phase === 'quest'`；没接任务不会触发。
- `ACT5_TEXT.gust = '雨又紧了一阵，檐下那圈干地缩了缩。'`；其它幕没有 `wetSpots`，`gusts` 恒为 0。

### 25.3 表现

- `PixelQuestDialog` 监听 `state.gusts`：变大的那一帧给棋盘加 `.pq-gust`，1.4 秒后自动摘掉。
- CSS：`.pq-rain.pq-gust::after` 由常态 `opacity .55 / 0.9s` 提到 `opacity .9 / 0.42s`；棋盘内阴影加深一档（`inset 0 0 44px`）。
- 棋盘带 `data-pixel-gust="1|0"` 与 `data-pixel-gust-count`，便于回归。

### 25.4 验收

- 1/3 干油、踩水：湿 1，无第二阵；再踩另一处：`gust=1`、`gustCount=1`、消息含「雨又紧了一阵」，油数不变（仍 1/3、湿 1）。
- 1.7 秒后 `gust=0`、`opacity .55`、`duration 0.9s`，回到常态。
- 离线 `file://` 390×844 同值，`errors=[]`。
- 全量 **292 文件 / 3433 项**。
---

## 26. 雨夜底噪：现场合成的雨声（2026-12-01）

### 26.1 设计目标

- 雨夜此前只有**看得见**的雨（雨丝、积水、第二阵），没有**听得见**的雨；画面在动、耳朵是空的，沉浸感断层。
- 想要一层「一直存在但不抢戏」的底噪：不需要音频素材、不增加安装包体积、关掉音效就彻底不出声。
- 与既有声学纪律一致：`core/sfx`、`core/bgm` 那两条红线（开关关着不建上下文、只走手势路径）照样管雨声。

### 26.2 实现（`src/core/rainAmbience.ts`，零音频文件）

- 噪声源：`createBuffer(1, sampleRate*3, sampleRate)` 现场生成 3 秒粉噪声近似（白噪声 + 一阶低通滑窗 `last = last*0.72 + white*0.28`），循环播放；循环点落在统计上听不出来。
- 链路：`BufferSource → highpass(420Hz) → lowpass(5200Hz) → Gain → destination`，滤掉低频轰隆与高频电流感，留「雨打在檐上」的沙沙段。
- 包络：淡入 `0.9s`、淡出 `0.7s`（`linearRampToValueAtTime`），停的时候先拉增益到 `0.0001` 再停源，绝不硬起硬停。
- 音量：基准 `RAIN_AMB_VOL = 0.075`（低于 BGM 的 0.08~0.11，更远低于音效峰值 0.4），再按 `sfxVol` 档位折算（`SFX_VOLS = [0.35, 0.6, 1]`）。
- 两条随剧情走的动态：
  - 雨灯点亮（`lampLit`）→ `setRainDucked(true)`，增益压到 `0.55`（檐下干了，雨声退远一档）；灯灭/重开一局放回。
  - 第二阵（`gusts` 增大）→ `setRainGust(true)`，临时抬到 `1.6` 倍，1.4 秒后随动画一起落回。
- 接入契约：`startRainAmbience(opts?: { enabled?: boolean; volFactor?: number })`。组件在自身 setup 里读 `settings` 再显式传入；模块内部读设置时用 try/catch 兜底（无 pinia 时按「关」、按中档），**任何情况下不抛错、不擅自出声**。
- 组件接线（`PixelQuestDialog.vue`）：`open` 变 true 且 `act === 5` 时起雨，其它幕/关闭时 `stopRainAmbience()`；`onBeforeUnmount` 兜底停；棋盘带 `data-pixel-rain-amb="1|0"` 供回归。

### 26.3 测试

- `src/core/rainAmbience.spec.ts` 7 项，用最简 AudioContext mock 钉红线：
  1. 参数克制（基准 ≤0.08、压低 0.3~0.7、抬升 >1、淡入淡出 ≥0.5s、循环 ≥2s）；
  2. 开关关着一个上下文都不建；
  3. 开着起一层循环雨、淡入到 `基准×0.6`、重复调用不叠第二层；
  4. 灯亮压一档 / 第二阵抬一档 / 回落，全程只改增益（`starts` 仍为 1）；
  5. 关掉先淡出再停源，状态归零；
  6. 显式 `opts` 优先于 settings（组件读设置、无 pinia 时不抛）；
  7. 没有 WebAudio 时返回 false、不报错。

### 26.4 验收

- 生产 `http://127.0.0.1:5174/` 430×932，`sfxOn=true`：开雨夜入口 `amb=1`；踩水打湿（`湿 1`）仍 `amb=1`；再踩触发第二阵 `amb=1`、`gust=1`、`gustCount=1`；第二阵落回后 `amb=1`。
- 关闭覆盖层：棋盘 DOM 撤掉（`amb=null`），底噪停；再开一局 `amb=1`（不残留、不叠层）。
- `sfxOn=false`：`amb=0`，接任务、走格子、踩水照常（`mutedPlay` 正常出提示），全程无报错。
- 离线 `file://` 390×844：`fileIntro.amb=1`、`fileGust.amb=1`，`errors=[]`。
- 全量 **293 文件 / 3440 项**全绿（`npm run check`）。
- 产物：`dist-h5/assets/index-CHNKsBt_.js` / `style-Cr8sZcrC.css`；`归墟纪\index.html` **7,495,575 B**，`归墟纪-taptap-h5.zip` **7,787,714 B**。
---

## 27. 灯火三声：拾取 / 烘干 / 点灯（2026-12-01）

### 27.1 设计目标

- 上一节给雨夜补了「听得见的雨」，但**玩的人手上还没有声音**：拾起灯油、灶边烘干、点亮雨灯，三件最关键的交互全是静默，动作与结果之间只有一行字在撑。
- 三记音各自承担不同的“确认感”，一次动作只响一下，绝不叠：
  - 拾取：轻亮的一碰 → “拿到了”；
  - 烘干：一口热气 → “稳住了”；
  - 点灯：两记温吞的钟 → “这一夜成了”。
- 全部沿用 `core/sfx` 既有纪律：零音频文件、开关关着不建上下文、峰值 ≤0.4、全长 ≤0.6s、同 id 最小间隔合并。

### 27.2 实现（`src/core/sfx.ts` 扩三个 id）

| id | 全长 | 峰值 | 合成 | 合并窗口 |
| --- | --- | --- | --- | --- |
| `lampPick` | 0.22s | 0.26 | triangle 1180Hz 短芯 + sine 700Hz 尾音 | 160ms |
| `lampDry` | 0.34s | 0.20 | 噪声 bandpass 1100→520Hz「呼」+ sine 220→150Hz 低暖声 | 200ms |
| `lampLit` | 0.46s | 0.28 | sine 440Hz + sine 659Hz（A4→E5） | 400ms |

- 新增 `hiss()` 原语（噪声过 bandpass + 包络），与渡劫雷共用同一份噪声缓冲，不额外造 buffer。
- 接线（`PixelQuestDialog.vue`）用状态对比判定，而不是猜按钮语义：
  - `doAction`：`lampLit` 由 0→1 响 `lampLit`；`collected` 变长响 `lampPick`(优先级高于烘干)。
  - `step`：`wetOils` 变少响 `lampDry` —— 烘干是「站上干处」那一刻发生的，不在按下按钮那一刻。
- 兜底：`safeSfx()` 包一层 try/catch，组件未装 pinia（单测直挂）时静默，不影响玩法。

### 27.3 测试

- `sfx.spec` 的 id 全集扩到 11 个，既有红线（短/轻/包络/收尾/开关/合并窗口）自动覆盖三记新音。
- 新增 2 项：三记音“比点击长一点点、仍 ≤0.6s 且峰值 ≤0.3”；烘干与渡劫共用同一份噪声缓冲（`bufferCreated` 仍为 1）。

### 27.4 验收（生产 430×932 + 离线 390×844）

- 用 `AudioContext.prototype.createOscillator` 计数（真实节点数，不是日志）：
  - 点开入口：2（入口那记 `click`）；
  - 接任务：2（不响，符合“只有状态变化才响”）；
  - 拾檐下油：4（+2 = `lampPick`）；
  - 踩水打湿：4（+0，打湿只是坏消息，不该有奖励音）；
  - 站回檐下烘干：5（+1 = `lampDry` 的振荡器声部，热气走噪声）；
  - 拾灶边 / 旧舟：7 / 9（各 +2）；
  - 点雨灯：11（+2 = `lampLit`），`data-pixel-quest-lit` 0→1。
- `sfxOn=false` 走完整一局：振荡器计数 11 → 11，一个都不新建；文案、湿油、点灯全部照常。
- 离线 `file://`：同一串 2/4/5/7/9/11，`errors=[]`。
- 全量 **293 文件 / 3442 项**全绿。
- 产物：`dist-h5/assets/index-zR_gjqNW.js` / `style-CB8gVJt6.css`；`归墟纪\index.html` **7,496,661 B**，`归墟纪-taptap-h5.zip` **7,788,072 B**。