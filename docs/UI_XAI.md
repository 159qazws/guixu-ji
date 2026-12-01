# 归墟纪 · 界面规范（x.ai / awesome-design-md）

> 设计基底：awesome-design-md 的 **x.ai DESIGN.md**（用户选定），本文件是它在归墟纪的落地规范。
> 参考原文：`awesome-design-md/references/design-md/x.ai/DESIGN.md`（下文简称 DESIGN.md）；逐项对照与有意偏离见 3.11。
> 组件唯一来源：awesome-design-md 的组件角色；唯一实现：`src/style.css` 的 `@layer components`。
> 状态：规范内所有条目均已在仓库中实现；`npm run type-check` / `npm test` / `npm run build` 全绿。

**阅读导航**

| 你是谁 | 从这里读 |
| --- | --- |
| 第一次接手这个项目 | 0 → 1 → 2，再看 4 里你要改的那一屏 |
| 要新增一个界面 | 2（令牌）→ 3（组件）→ 附录 B（骨架）→ 4.13（跨屏约定）→ 5（响应式） |
| 要移植皮肤到别的项目 | 8.2 → 8.3 |
| 要做完一屏准备提交 | 附录 A（自检清单）→ 3.11（有无超标偏离） |
| 做验收 | 5.3 → 9 |

---

## 0. 适用范围与六条铁律

**范围**：界面语言（配色、字体、形制、组件、布局、动效、无障碍）与接入方式。
**不在范围**：数值与玩法平衡、剧情文案、Godot 迁移（见 `ROADMAP.md` / `godot-migration.md`）、美术资源生产（见 `ART_SOURCES.md`）。

| 铁律 | 内容 | 违反的后果 |
| --- | --- | --- |
| 单一组件源 | 界面件只允许 awesome-design-md 的组件角色（3.0 总表），实现只在 `src/style.css` 组件层 | 各屏自造一套按钮，三处圆角三种描边 |
| 单一色源 | 颜色只写 `--gx-*` 令牌；模板用 Tailwind 语义键，scoped 样式用 `var(--gx-*)` | 「模板白、手写灰」两套色 |
| 单一形源 | 圆角 / 描边 / 内距只在组件层定义，模板不得手写「圆角 + 描边 + 内距」三件套 | 一屏三种行距，密而乱 |
| 单一数源 | 界面只读 store / core 的派生值，不在模板里重算战力、修为、进度 | 显示值与结算口径漂移 |
| 静止优先 | 默认零循环动画，只允许「数据变化时的一次性过渡」 | 挂机场景长时间静止，循环动画等于持续耗电 |
| 可验证 | 每条硬规则尽量落成一条 spec 断言（见 8.5） | 重构时悄悄回退，无人察觉 |

---

## 1. 设计语言

**一句话**：近黑画布上，用炭灰面板 + 1px 发丝描边分层；白色是主色，落日橙是唯一常驻强调色；所有可点件都是胶囊；所有状态只靠明度差。

### 1.1 四条纪律

| 纪律 | 含义 | 禁止的做法 |
| --- | --- | --- |
| 零投影 | 层级靠背景色差 + 描边，不用 `box-shadow`、外发光 | 面板投影、金色外发光、按钮高光条 |
| 零渐变 | 面是纯色，不做描边渐变、金属渐变 | 鎏金渐变边、渐变进度条 |
| 零氛围动画 | 静止画面，不做无限粒子 / 雾 / 流光 | 浮尘图层、进度条流光 |
| 状态靠明度 | hover 提亮描边、active 补底色并轻缩、选中反白 | 「换图 + 变金」式状态切换 |

### 1.2 色彩语义（全站只有四支强调色）

| 语义 | 色 | 用途 |
| --- | --- | --- |
| 主 / 正 | 纯白 `#ffffff` | 主按钮、正文重点、当前页签、焦点环、我方 |
| 强调 / 负 / 警示 | 落日橙 `#ff7a17`（柔 `#ffc285`） | 唯一常驻强调、气血 / 伤害、危险件、敌方、重要数字 |
| 特殊 | 暮紫 `#7c3aed`（浅 `#c4b5fd`） | 品阶、稀有、雷劫等「非常规」语义 |
| 信息 / 正向冷色 | 暮蓝 `#a0c3ec` | 提示、已解锁、成功、治疗 |

规则：一屏最多两支强调色；四支之外的色（含 RGB 自调）一律不允许出现在模板里。

### 1.3 四级面色

| 层 | 令牌 | 用途 | 规则 |
| --- | --- | --- | --- |
| L0 画布 | `--gx-canvas` `#0a0a0a` | 页面底、浮层底 | 全站唯一最深色 |
| L1 面板 | `--gx-surface` `#191919` | `.card` | 一屏内不再嵌套第二层 `.card` |
| L2 嵌块 | `.gx-inset`（更深一档面） | 卡内分组、阻塞态、设备码、图表容器 | 只包一组信息，不包操作 |
| L3 条目 | `.gx-item`（`#141414` + 发丝） | 列表项、出招、装备槽 | 条目内不再嵌条目 |

> 判断法则：需要「再分一层」时，先问是不是内容该拆屏；只因视觉拥挤就嵌第三层，说明信息没收敛。

### 1.4 读写纪律

- 界面**不造数**：数值、可行性、冷却、进度一律来自 store / core 导出函数；模板只做格式化（`src/utils/format.ts` 的 `fmt` / `fmtG` / `pct` / `fmtDuration`）。
- 图像组件**不改数**：条长、环弧、雷达半径都是「同一份数的另一个画法」，不改写、不四舍五入后再参与逻辑。
- 动效**不参与逻辑**：动画结束不作为结算完成的信号；结算以 store 状态变化为准。

---

## 2. 令牌（Design Tokens）

令牌**两处同源**，改一处即全站生效：

- `src/style.css` 的 `:root` → `--gx-*`（供 scoped 样式与手写 CSS 消费）
- `tailwind.config.js` 的 `theme.extend`（供模板类名消费）

### 2.1 颜色

表内令牌与 DESIGN.md 的 `colors.*` 一一对应（`canvas` / `canvas-card` / `canvas-soft` / `canvas-mid` / `hairline` / `ink` / `body` / `mute` / `accent-sunset*` / `accent-dusk` / `accent-twilight` / `accent-breeze` / `accent-midnight`）。本项目另加一支 `hairline-strong`，取值复用 `canvas-mid`（`#363a3f`），专用于浮层与输入框静边。

| 令牌（CSS 变量） | Tailwind 键 | 值 | 说明 |
| --- | --- | --- | --- |
| `--gx-canvas` | `canvas` | `#0a0a0a` | 唯一画布 |
| `--gx-surface` | `canvas-card` | `#191919` | 卡片 / 面板 |
| `--gx-surface-soft` | `canvas-soft` | `#1a1c20` | hover 抬升面 |
| `--gx-surface-mid` | `canvas-mid` | `#363a3f` | 强描边 / 分隔 |
| `--gx-hairline` | `hairline` | `#212327` | 发丝描边（1px） |
| `--gx-hairline-strong` | `hairline-strong` | `#363a3f` | 浮层描边 / 输入框静边 |
| `--gx-ink` | `ink` | `#ffffff` | 主色 |
| `--gx-body` | `body` | `#dadbdf` | 正文 |
| `--gx-mute` | `mute` | `#7d8187` | 注释 / 次要 |
| `--gx-sunset` / `--gx-sunset-soft` | `sunset` / `sunset-soft` | `#ff7a17` / `#ffc285` | 落日橙 |
| `--gx-dusk` / `--gx-twilight` | `dusk` / `twilight` | `#7c3aed` / `#c4b5fd` | 暮紫 |
| `--gx-breeze` | `breeze` | `#a0c3ec` | 暮蓝 |
| `--gx-midnight` | `midnight` | `#0d1726` | 深冷底（夜间 / 水属） |

### 2.2 字体

| 变量 | 栈 | 用途 |
| --- | --- | --- |
| `--gx-font` | Inter → HarmonyOS Sans SC → PingFang SC → Noto Sans SC → Microsoft YaHei → system-ui | 全部 UI |
| `--gx-font-mono` | Geist Mono → JetBrains Mono → SFMono-Regular → ui-monospace → Menlo → Consolas | 眉标、数字、时间、编号、图表读数 |
| `font-kai`（Tailwind） | Noto Serif SC → Songti SC → STSong | 仅品牌字与开屏，不参与 UI 排版 |

字距：`tracking-eyebrow` = `0.14em`（小眉标）、`tracking-brand` = `0.26em`（品牌字）。
**数字一律等宽 + `tabular-nums`**：同一列数字跳动时不左右晃。

与 DESIGN.md 的字号对应：`.gx-title` ← `display-xs`（20px / 400）；`.gx-sub` ← `body-sm`（14px）；`.card-title` ← `caption-mono-sm`（12px 等宽）；`.gx-eyebrow` ← `caption-mono`（14px 等宽）；`.gx-note` ← `body-sm` 降到 11px 以适配小屏。**全部字重 400，仅主按钮一处用 500**（见 3.11）。

### 2.3 形制与间距

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--gx-radius`（`rounded-sm`） | `8px` | 卡片、面板 |
| `--gx-radius-lg`（`rounded-lg`） | `12px` | 浮层（弹窗）/ 大容器 |
| `--gx-pill`（`rounded-pill`） | `9999px` | 按钮、输入、标签、页签 |
| `--gx-hair` | `1px` | 全部描边 |

内距：页面 **12px**（`.page-wrap`）、卡片 **14px**（`.card`）、浮层 **16px**（`.dialog-card`）；卡片内元素间距由 `.card > * + *` 一处给死 `0.5rem`。

### 2.4 消费规则

| 场景 | 用什么 | 禁止 |
| --- | --- | --- |
| 模板里的常规排版 | Tailwind 布局工具类 + 组件类 | 手写 `rounded-[8px] border border-[#212327] p-[14px]` |
| 组件内部状态样式 | scoped `<style>` + `var(--gx-*)` | 在 scoped 里写死十六进制 |
| 需要被多个文件共享的样式 | 提到 `src/style.css` 组件层 | 复制三份 scoped 样式再各自改 |
| 主题色 | `text-sunset` / `border-hairline` 等语义键 | `text-[#ff7a17]` 或任何非语义色系 |

---

## 3. 组件（awesome-design-md 组件体系）

所有组件类都在 `src/style.css` 的 `@layer components` 内。模板**只允许**使用 3.0 映射表里的实现类 + Tailwind 布局工具类。

### 3.0 组件映射（DESIGN.md → 本项目）

先在这里定位「该用哪个角色」，具体规格见右列章节；**新控件必须先在本表登记，再写模板**。

| DESIGN.md 组件 | 本项目实现 | 用途 | 规格 |
| --- | --- | --- | --- |
| `nav-bar` / `nav-link` | `.top-bar` + `.tb-*` / `.tab-btn` | 顶栏、底栏 | 3.6 |
| `button-primary` | `.btn-primary` | 一屏唯一主操作 | 3.3 |
| `button-outline-on-dark` | `.btn` | 常规动作 | 3.3 |
| `button-outline-sm` | `.btn-sm` / `.btn-xs` | 列表内小动作 | 3.3 |
| `text-input` | `.field` / `select.field` | 输入 | 3.5 |
| `card-content` / `card-feature-product` | `.card` / `.card--interactive` | 分组容器 | 3.1 |
| `ex-app-shell-row` | `.gx-item` / `.gx-item--row` | 列表条目 | 3.1 |
| `divider-hairline` | `.gx-rule` | 分隔 | 3.1 |
| `ex-data-table-cell`（表头用等宽眉标） | `.gx-row` / `.gx-row-label` / `.gx-row-value` | 键值 / 明细行 | 3.1 |
| `ex-empty-state-card` | `.gx-empty` | 空态 | 3.1 |
| `eyebrow-mono` / `caption-mono*` | `.gx-eyebrow` / `.card-title` | 眉标、卡片标题 | 3.2 |
| `display-xs` | `.gx-title` | 屏级标题 | 3.2 |
| `ex-modal-card` | `.dialog-card` | 弹窗 | 3.9 |
| `ex-toast` | `Toasts.vue` | 非阻塞提示 | 3.9 |
| —（游戏侧扩展） | `.hub-tabs` / `.hub-tab` | 分段控件（同级切换） | 3.4 |
| —（游戏侧扩展） | `.chip-ink` | 轻量选项 / 开关 | 3.4 |
| —（游戏侧扩展） | `.gx-inset` | L2 嵌块 | 3.1 |
| —（游戏侧扩展） | `.bar-gauge` / `Gx*` | 进度与数据可视化 | 3.6 / 3.7 |
| —（游戏侧扩展） | `GlyphIcon` / `.seal` / `.ink-dot` | 图标、品质印章、红点 | 3.8 |
| —（游戏侧扩展） | `.today-card` / `.today-head` / `.today-row` / `.today-kicker` / `.today-perfect` | 主页「今日可做」待办清单 | 3.1 / 4.4 |

> 标「游戏侧扩展」的六项在 DESIGN.md 里没有同名组件，但全部沿用同一套令牌、形制与状态规则，**不引入第二套视觉**；扩展项与参考的逐项差异见 3.11。

### 3.1 结构件

| 类 | 用途 | 关键规范 |
| --- | --- | --- |
| `.card` | 卡片 / 面板 | 炭灰面 + 1px 发丝 + 8px；无投影、无渐变；内距 14px |
| `.card--interactive` | 可点卡片 | hover 描边提亮 + 面抬一档；active `scale(.995)` |
| `.dialog-card` | 弹窗容器 | 退到画布色 + `hairline-strong` 描边 + 12px（浮层比卡片更「重」） |
| `.gx-rule` | 发丝分隔线 | 1px，`#212327` |
| `.gx-inset` | 卡内嵌块（L2） | 深一档面色 + 发丝；设备码 / 待载入 / 战斗快照 / 图表容器 |
| `.gx-item` | 卡内条目（L3） | 深底 + 发丝 + 6px；hover 提亮 |
| `.gx-item--row` | 条目横排变体 | 图标 / 正文 / 操作三段对齐 |
| `.gx-item.is-empty` | 空位 | 虚线描边 + 降透明度 |
| `.gx-item.is-on` | 选中 / 有内容 | 白 55% 描边 + 微白底 |
| `.gx-item.is-legend` | 图例项 | 只降透明度，不加底，避免图例比正文更抢眼 |
| `.gx-row` / `.gx-row-label` / `.gx-row-value` | 键值清单行 | 行间发丝，值用等宽字 |
| `.gx-empty` | 空态块 | 虚线框 + 居中 11px 灰字 |
| `.gx-note` | 说明小字 | 11px / 1.65，全站统一（禁止出现 10 / 11 / 12 三种并存） |
| `.today-*` | 主页待办聚合条 | 抬头一行折叠；条目沿用 `.gx-item--row`；语气徽标三档（可领落日橙 / 可做纯白 / 入口灰），不做底块；无渐变 |

### 3.2 排版层级

| 类 | 规格 |
| --- | --- |
| `.gx-eyebrow` | 10px 等宽、`0.18em`、落日橙柔色（分区眉标） |
| `.card-title` | 11px 等宽、`0.14em`、灰（卡片标题） |
| `.gx-title` | 20px / 400 / `-0.01em` / 纯白（屏级大标题） |
| `.gx-sub` | 13px / 1.55 / 正文色（副行） |

层级纪律：一屏**一个** `.gx-title`；一张 `.card` 内**一个** `.card-title`；眉标只用于分区，不与标题并排堆叠。

### 3.3 按钮（四态齐备）

| 类 | 形态 | 默认 | hover | active | disabled |
| --- | --- | --- | --- | --- | --- |
| `.btn` | 胶囊，透明底 + 白 24% 描边 | 白字 | 白 7% 底、描边 55% | 白 12% 底、`scale(.97)` | `opacity .35` + `cursor-not-allowed` |
| `.btn-primary` | 白底黑字（一屏只一个） | `#fff` | `#f4f4f2` | `#e6e6e3` | 同上 |
| `.btn-ghost` | 无描边文字钮 | 正文色 | 转白 + 白 6% 底 | 同 `.btn` | 同上 |
| `.btn-danger` | 落日橙细线 | 橙柔字 + 橙 45% 边 | 橙 10% 底 + 橙 80% 边 | 同 `.btn` | 同上 |

尺寸：默认（32px 高，手指目标不缩水）/ `.btn-sm`（26px）/ `.btn-xs`（22px）；`.btn-block` = 撑满整行。
过渡只含 `color / background-color / border-color / transform`，**不碰** `box-shadow` 与 `filter`。

### 3.4 分段控件、标签与页签

| 类 | 说明 |
| --- | --- |
| `.chip-ink` | 轻量可选项（话题、词条、开关）。胶囊 + 发丝；hover 提亮；`aria-pressed="true"` 或 `.is-active` 时**反白**（白底黑字） |
| `.hub-tabs` | 分段控件外壳：一条发丝胶囊槽 + 4px 内距 |
| `.hub-tab` | 分段项；文字色阶制（未选 58% 白），当前项 `aria-selected="true"` → 白字 + 白 28% 边 + 白 12% 底 |
| `.hub-tab--icon` | 带图标的竖排小格（上图标、下 10px 字），与底栏同构 |
| `.hub-tab-glyph` / `.hub-tab-text` | 图标（80% 不透明度）+ 文字（固定 10px） |
| `.hub-tab-dot` | 页签角标（用落日橙，不用红色） |

页签数量纪律：一行超过 **5 个**带图标页签时启用 `flex-wrap` 或改横排文字，不允许把字压到 9px 以下。

### 3.5 表单

| 类 | 规范 |
| --- | --- |
| `.field` | 胶囊输入；静边 `#363a3f` → hover 提亮 → focus 变纯白（**无外发光**）；disabled 降透明度；最小高 34px |
| `select.field` | 去系统外观，右侧 CSS 画的 5px 白色小三角 |

### 3.6 导航与进度

| 类 | 规范 |
| --- | --- |
| `.top-bar` / `.tb-top` / `.tb-brand` / `.tb-page` / `.tb-realm` / `.tb-lv` | 顶栏头皮：品牌行三段（品牌 / 当前页 / 境界与等级） |
| `.tb-bar` + `.bar-fill` | 顶栏境界进度（`role="progressbar"`，`--bar-fill` 传色） |
| `.tb-coins` / `.tb-mail` / `.tb-gear` | 资源条、邮件入口（含 `.ink-dot` 红点）、暂停与设置齿轮 |
| `.bottom-nav` | 7 等分网格；顶部 1px 发丝；`padding-bottom: env(safe-area-inset-bottom)` |
| `.tab-btn` / `.tab-ico` | 未选中白 45%、选中纯白；`:active` `scale(.96)`；图标未激活 75% 不透明度 |
| `.tab-btn::after` | 当前项顶部 **16px × 2px 白色指示条**（不对齐整列，避免像边框） |
| `.bar-gauge` / `.bar-fill` | **纯 CSS 轨道**（8px 圆角槽），填充色由 `--bar-fill` 传入；无贴图、无流光 |
| `.seal[data-rank="1..5"]` | 14px 品质印章（唯一保留的位图 UI 素材） |

### 3.7 数据可视化组件（六个，零依赖）

全部只用 `--gx-*` 令牌上色，不引图表库、不引 SVG 运行时。共用语义色映射在 `src/components/vizTone.ts`（`ink` 主 / `sunset` 负 / `breeze` 信息 / `twilight` 特殊 / `mute` 次）。

| 组件 | 表达 | 接入位置 | 交互 |
| --- | --- | --- | --- |
| `GxRing` | 单值完成度（环形） | 主线章节展开头，可复用 | hover 弧线加亮 + 整环 `scale(1.035)`；`loading` 压暗 + `aria-busy` |
| `GxBars` | 同口径一列数比较 | 排行榜「前五」构成 | hover 行底提亮 + 条亮一档；`loading` 出行内骨架 |
| `GxSparkline` | 单值走势 | 修炼页「修为总量 · 近 5 分钟」 | 指针横向取最近点：竖点 + 浮层读数 + 底部低 / 高 |
| `GxVersus` | 左我右敌镜像条 | 战斗页「双方对比」（气血 / 身法） | hover 数值转正文色 + 条加亮；先手与收场残血给胶囊读数 |
| `GxFlow` | 流程步进（章节路线） | 主线章节展开区 | 点节点直达（与节点列表同一出口）；窄屏横向滑动 + snap |
| `GxRadar` | 四维雷达（攻 / 防 / 血 / 速） | 角色页「道体四维」 | 悬停顶点 / chip 双向联动；精确读数在 chips |

**三条读图纪律**

1. **图形给秩序、数字给准头** —— 每条图形旁保留精确读数（右端值 / 中心值 / chips），不做「只能估」的图。
2. **量纲不撒谎** —— 道体四维跨度量级极大（气血常是攻击的百倍），线性归一会把图形压成一条线，故 `GxRadar` 按 `log10(1+v)` 归一并在图侧注明「对数刻度」；对比条与走势图一律线性。
3. **无循环动画** —— 只保留数据变化时的一次性过渡（`stroke-dashoffset` / `width`，400–450ms）；`prefers-reduced-motion` 与 `.fx-reduced` 下全部关闭。

### 3.8 图标

`GlyphIcon`（`src/components/GlyphIcon.vue` + `src/data/glyphs.ts`）是唯一图标入口，共 **38** 枚线性图标，24×24 视框，`stroke` 跟随 `currentColor`。

| 分组 | 图标名 |
| --- | --- |
| 一级页签 | `home` `companion` `battle` `sect` `market` `dongfu` `bag` |
| 资源 | `exp` `coin` `gem` `stone` `xia` `fame` `star` `jade` |
| 战斗与状态 | `boss` `danger` `check` `lock` `seal` `task` `clock` `breath` `formation` |
| 装备与物品 | `weapon` `robe` `hat` `boots` `ring` `pendant` `scroll` `talisman` `sprout` `leaf` |
| 人物与系统 | `person` `mail` `gear` `pause` |

纪律：图标不单独承载语义（必须配文字或 `aria-label`）；纯装饰图标加 `aria-hidden="true"`；同一屏不混用两套线宽。

### 3.9 浮层：弹窗与提示

**统一结构**：遮罩 `bg-canvas/85` → `.dialog-card.card` → 标题 `.gx-title` 或 `.card-title` → 内容 → 操作区。
**三条退出路**：右上「关闭」/ 点遮罩 / 按 ESC —— 三者必须同时具备（阻塞型弹窗除外，须显式说明原因）。
**阻塞顺序**（`src/core/pauseMenu.ts` 的 `pauseGate`）：死亡 → 破境 → 离线 → 转世 → 剧情 → 引导 —— 越靠前越「不可被打断」，只回第一条命中的理由。界面只展示 `ok` 与 `hint`（挂按钮 `title` / `aria-disabled`），**不自行判断**谁该先弹。
**提示（Toast）**：胶囊 + `::before` 2px 语气记号（信息 = 白 55%、成功 = 白、失败 = 落日橙），`data-tone` 供测试断言。

### 3.10 组件选择决策

| 要表达 | 用 | 不要用 |
| --- | --- | --- |
| 一个动作 | `.btn`（主/次/危险按语义） | 带图标的整卡按钮 |
| 同级切换（2–5 项） | `.hub-tabs` + `.hub-tab` | 一排独立 `.btn` |
| 轻量多选 / 开关 | `.chip-ink` + `aria-pressed` | 自造 Switch |
| 一组可点条目 | `.gx-item`（`--row`） | `.card` 套 `.card` |
| 一条数的完成度 | `.bar-gauge` 或 `GxRing` | 文本百分比 |
| 几条数的比较 | `GxBars` / `GxVersus` | 手写 div 宽度 |
| 时序 / 走势 | `GxSparkline` | 表格列数字 |
| 必须拍板才能继续 | `.dialog-card` + 遮罩 | 顶部 Toast |
| 不打断的告知 | Toast | 弹窗 |

### 3.11 与 DESIGN.md 的对照（有意偏离）

颜色、字体栈、4px 间距基元、8px 卡片圆角、胶囊交互件、零投影、零渐变均与 DESIGN.md 一致。下表的偏离**全部有意为之**，新代码不得再扩大偏离范围：

| 项 | DESIGN.md | 本项目 | 理由 |
| --- | --- | --- | --- |
| 卡片内距 | `spacing.xl` 24px | 14px | 手游单屏要放更多信息；行距统一由 `.card > * + *` 的 `0.5rem` 兜住 |
| 输入框形制 | `text-input`：8px 圆角 + `canvas-soft` 底 | `.field`：胶囊 + 透明底 + 发丝 | 全站交互件只有胶囊一种形；输入框跟随，避免一屏出现两种交互形 |
| 弹窗圆角 | `ex-modal-card` 8px | 12px | 浮层要比卡片明显更「重」；仍在同一形制族（卡片 8 / 浮层 12 / 交互件胶囊） |
| 浮层阴影 | `ex-modal-card` 示例提到 elevated shadow | 无阴影 + `hairline-strong` 描边 | 以 DESIGN.md 的 Do / Don't 为准：`hairline borders carry all elevation cues`；示例段自相矛盾，规范取 Do / Don't |
| 主按钮字重 | 400 | 500 | 近黑底上小屏 400 白字偏轻；全站仅此一处非 400 |
| 主按钮 hover | `ink-hover` `#fafaf7` | `#f4f4f2` | 参考未给暗底 hover 的独立令牌；两值亮度差 <2%，肉眼不可辨 |
| 空态 | `ex-empty-state-card`：`canvas-soft` 面 + 48px 内距 | `.gx-empty`：虚线框 + 11px 灰字 | 小屏容不下 48px 内距；虚线框明示「此处应有内容」，比整块面更省空间 |
| 提示条 | `ex-toast` 8px 圆角矩形 | 胶囊 | 与按钮同形，自底部浮出时不割裂 |
| 触屏目标 | 32–40px，移动端补到 44×44 | 默认 32px / `.btn-sm` 26px / `.btn-xs` 22px | 列表内密集操作优先；主操作与危险件保持 ≥32px，相邻间距 ≥4px |
| 品质印章 | 无位图组件 | `.seal[data-rank]` 5 档 14px | 品质是五档数值语义，单靠文字色无法区分；这是唯一保留的位图 UI 素材 |
| 图表 | 无数据可视化组件 | `GxRing` 等六个 | 挂机游戏的核心反馈是数值变化；组件零依赖、共用令牌（见 3.7） |

> 需要回正的偏离项只有「卡片内距」与「输入框形制」两项，改动会影响全部存量屏；未获确认前按本表执行。

---

## 4. 各屏板块

七个一级页签（主页 / 伙伴 / 战斗 / 门派 / 坊市 / 洞府 / 行囊）+ 流程页（登录 / 欢迎 / 建号）+ 独立页（战斗回放 / 走格子）+ 顶栏入口（设置 / 暂停 / 邮件）。二级内容一律经 `TabHub` 以 `?tab=` 深链进入，**不再各占一条路由**。

### 4.1 入口与开屏（`LoginView.vue`、`WelcomeView.vue`、`CreateView.vue`）

- 品牌：`归墟纪` 24px 等宽大字距 + 副行 `GUIXU CHRONICLE`（等宽、`0.14em`、灰），无发光。
- 登录卡片：设备码区域用 `.gx-inset` + 等宽白字；主按钮统一 `.btn-primary.btn-block`；成功提示暮蓝、失败落日橙。
- 登录只有两条通道（容器内一键 / 扫码），**不提供游客登录**；会话独立持久化，重开免登录。
- 建号页：选项卡片 `.gx-item` + `is-on`，一屏只保留一个 `.btn-primary`。

### 4.2 外壳：顶栏 / 底栏 / 暂停 / 更新闸（`App.vue`、`PauseMenu.vue`、`UpdateGate.vue`）

- 顶栏三段：品牌行（境界 / 等级 / 邮件 / 暂停 / 设置）→ 境界进度条 → 资源条（修为 + 5 币 + 占位）。
- 图标统一 `GlyphIcon`；邮件红点用 `.ink-dot`。
- 底栏 7 个一级页签，标签统一 2 字 → 375px 下每格约 53px 不溢出。
- 暂停菜单：`.btn` / `.btn-ghost` 两档；遮罩为纯黑 70% 不透明层（不用 `backdrop-filter`，省一次全屏合成）。
- 切后台（`visibilitychange`）写入 `html[data-app-hidden]`，全站动画随之暂停；回到前台摘除。
- 更新闸：非强制更新可 `dismiss` 并记 `localStorage`，强制更新不给关闭入口。

### 4.3 主页 · 修炼（`HomeView.vue` → `?tab=cultivate`，`CultivationView.vue`、`CultivationProgressCard.vue`）

- 修为 / 灵气进度条改 `.bar-gauge` + `--bar-fill`（落日橙 / 纯白 / 暮蓝三档），无贴图与流光。
- 修为总量走势：`GxSparkline` 每 6 息采一点、保留近 48 点（约 5 分钟）；同值不重采，切后台回来不砸垂直台阶。
- 道伤条：`border-sunset/35 bg-sunset/5 text-sunset-soft`。
- 破境入口卡：未满提示「还差多少」，已满提示「溢出会带入下一境」。

### 4.4 主页 · 人物 / 图鉴 / 榜单 / 日常（`?tab=character|codex|rank|daily`）

- **人物**：`PanelTab` 顶部为「道体四维」`GxRadar`（对数刻度，读长短板），随后才是「属性来处」明细 —— 先形状后数字。
- **图鉴**：条目图统一 `loading="lazy" decoding="async"`；品阶用 `.seal`；未解锁走 `.gx-item.is-empty`。
- **榜单**：列表上方插入前五构成 `GxBars`（三甲白条、其余灰条，与名次同一读法）；行内附注「战力 · 境界」，不额外请求。
- **今日可做**（`TodayPanel.vue`）：主页抬头一行折叠开关（右侧带「N 项待办」与展开/收起），展开后每条是 `.gx-item.gx-item--row.today-row`；语气徽标 `.today-kicker` 三档（可领 = 落日橙 / 可做 = 白 / 入口 = 灰）。全清后出现 `.today-perfect` 一行，判定与领取都只读 `core/today`，界面不重算。
- **日常**（`DailyPanel.vue`）：七日签到是 7 列 `signin-cell` 格（`signin-cell` 是这一屏的 scoped 自有件），状态靠格内「领」章 + 右下 `btn btn-primary btn-sm` 双编码；下面是新科试炼，逐问推进。配色与类名已换成语义键；10px 紧凑字号保留（7 列格子宽度所限，属密排例外）。

### 4.5 伙伴 · 人生（`CompanionView.vue`，`PathView.vue` 瘦外壳）

七个页签：**编队 / 道侣 / 友人 / 师承 / 灵兽 / 器魂 / 星命**。其中道侣 / 友人 / 师承 / 灵兽 四页，与战斗页的「命题 / 逆旅」共用同一个瘦壳 `PathView`（六个子页签：`theme / trial / mentor / pet / companion / friend`）；`PathView` 只做三件事：记住当前页签、按 `initialTab` / `?tab=` 挂子组件、给道侣与友人共用一份剧情浮层（`LoreModal`，全图唯一）。

| 子页 | 要点 |
| --- | --- |
| 编队 | 上阵位 `.gx-item`（`is-on` 已上阵 / `is-empty` 空位）；合击与羁绊只在有组合时显示 |
| 道侣 | 缘契条 + 双修 / 洗髓 / 合击三块 `.gx-inset`；剧情入口「阅」打开共享浮层 |
| 友人 | 同游者卡与合籍剧情，复用同一浮层 |
| 师承 | 师尊立绘 + 门规 + 契合度条；评价读数来自 `data/mentors`，界面不自行折算 |
| 灵兽 | 资质 / 成长 / 出战三段；`.seal` 表资质，不写数字堆 |
| 器魂 / 星命 | 独立页，沿用 `.card` + `.gx-row` + `.chip-ink` 三件套 |

「命题 / 逆旅」的入口只在战斗页（见 4.6），此处不重复铺；两个入口共用 `PathView` 的同一批子页组件，避免同一份内容维护两次。

### 4.6 战斗（`BattleView.vue`，`CombatPanel.vue`、`CombatView.vue`、`GridExploreView.vue`）

九个页签：**诸域 / 秘境 / 挂机地 / 世界记忆 / 塔 / BOSS / 命题 / 逆旅 / 终局**。

- 对峙场景分层构图：`.duel-photo`（底图）+ `.duel-horizon`（地平线发丝）+ `.duel-glow`（单层柔光）+ `.duel-vignette`（压角）。**无 blur、无无限动画**。
- 双方血条：我方纯白、敌方落日橙 —— 阵营靠色相区分；回放页另有 `GxVersus` 给气血 / 身法 / 先手 / 收场残血。
- 战报色阶：己方白、敌方橙、治疗暮蓝、特殊暮紫；无环境动画。
- **诸域（主线）**：章节卡展开后，先「章节路线」`GxFlow`（已过 / 当前 / 未至，点节点直达）与 `GxRing`（战斗 x/y 关），再给节点列表与剧情小节回看。
- **走格子**：网格单元类型靠图标 + 发丝区分，不靠底色；战斗回放以覆盖层呈现，关掉覆盖层不清 `lastBattle` 之外的状态。
- **BOSS**：全服轮询 15s 且受 `document.hidden` 与在途锁约束；详情页头像 `decoding="async"`。

### 4.7 门派（`SectView.vue` → `path/SectTab.vue`）

唯一入口（不再由底部页签与人生页签重复承载）。二级菜单：**本门 / 名声门派 / 禁地 · 任务**；「禁地 · 任务」在入门后才铺页签。挂载时自带 `refreshSectTasks()`（周二 / 周六刷新对齐）。

### 4.8 坊市（`MarketView.vue`）

八个摊位：**算卦 / 聚宝阁 / 客栈 / 鉴宝楼 / 典当铺 / 天机阁 / 神秘商店 / 福猪**。货品卡 `.gx-item`，价格用等宽 + 货币图标；买不起只降按钮，不整卡变灰（避免看不清价格）。

### 4.9 洞府（`DongfuView.vue`）

九个页签：**建筑 / 日课 / 灵圃 / 炼丹炉 / 灵脉 / 门人 / 丹房 / 炼器炉 / 洞天**。产出与时长用 `.gx-row`，进度用 `.bar-gauge`；可收取项才出现 `.btn-sm`。

### 4.10 行囊（`InventoryView.vue`）

- 装备槽：`.gx-item` + `is-on`（已装备）/ `is-empty`（空位虚线）。
- 强化预览：`.gx-rule` 分隔 + `.card-title` 标题 + 等宽数值 + `.btn-sm` 操作。
- 销毁：`.btn.btn-danger.btn-block`；口径切换（全部 / 装备 / 法宝…）用 `.hub-tabs`。
- 法宝 / 宝石 / 行囊 / 材料 / 丹药区全部 `.gx-item` 化；空态统一 `.gx-empty`。

### 4.11 设置（`SettingsView.vue`）

- 开关全部 `.chip-ink` + `aria-pressed`（不自造胶囊 + 手写高亮）。
- 选项组（画质 / 字号）用 `.hub-tabs` + `.hub-tab` + `aria-selected`。
- 设置行 `.gx-row`，说明 `.gx-note`；分区标题双语眉标（中文 + 等宽英文）。

### 4.12 弹窗与提示

| 组件 | 要点 |
| --- | --- |
| `Toasts.vue` | 胶囊 + `::before` 2px 语气记号（信息 = 白 55%、成功 = 白、失败 = 落日橙）；`data-tone` 保留供测试 |
| `EventModal.vue` | 遮罩 `bg-canvas/85`；标题 `text-ink`；选项 `.btn.btn-block`，`:active` 0.97 微沉即「选了这条」 |
| `BreakthroughDialog.vue` | 气血池 / 劫种 / 战况改 `.gx-inset`；出招 `.gx-item` + `disabled:opacity-40`；雷劫为**白光 + 1px 白环 + 纯黑墨散**；带「本境解锁」`bt-unlocks` 与「本境主课」`bt-lesson` |
| `DeathDialog.vue` | 天赋选项 `.gx-item` + `is-on`；选中追加 `ring-1 ring-ink`；分隔 `.gx-rule` |
| `MailDialog.vue` | 邮件条 `.gx-item`（已领 `is-empty opacity-70`）；附件药丸等宽落日橙柔色；阻塞态 `.gx-inset`、空态 `.gx-empty` |
| `GuideDialog.vue` | 四栏 `.hub-tabs.grid-cols-4` + `role="tab"` + `aria-selected`；条目 `.gx-item`；图例高亮 `is-on` |
| `PauseMenu.vue` | 三级入口（引导 / 设置 / 回主页）；不可开时 `aria-disabled` + `title` 给出理由，点了只 toast 提示 |

### 4.13 跨屏一致约定

| 维度 | 全站唯一做法 | 不允许 |
| --- | --- | --- |
| 空态 | `.gx-empty` 一句话 + 一个可选动作 | 各屏自造插图 / 自编文案 |
| 加载 | 文字态（「正在问天机…」）或骨架（`GxBars` 的 `is-skeleton`） | 转圈 loading |
| 失败 | 落日橙一句话 + 重试入口 | 弹窗报错 |
| 禁用 | `.btn:disabled` 统一 `opacity .35` + 不可点光标 | 「看起来能点、点了没反应」 |
| 单位 | 大数用 `fmt` / `fmtG`，百分比用 `pct`，时间用等宽 `mm:ss` | 各处自行 `toFixed` |
| 确认 | 只有不可逆（销毁 / 毁档 / 转世）才二次确认 | 可撤销操作也弹确认 |

---

## 5. 响应式

### 5.1 断点与容器

| 场景 | 处理 |
| --- | --- |
| 手机竖屏（≤414px） | 页面贴边，内距 12px；底栏 7 等分，标签 2 字不换行 |
| 窄机（≤360px） | 图表与列表降字号一档（见 5.2），不压缩点击区 |
| 平板 / 桌面（≥720px） | `.page-wrap` 收到 `max-width: 42rem` 并居中；顶栏三行各自同步收窄 |
| 安全区 | 顶栏 `padding-top: env(safe-area-inset-top)`；底栏 `padding-bottom: env(safe-area-inset-bottom)` |
| 横屏矮屏 | `.rotate-hint` 全屏盖住（`orientation: landscape and max-height: 600px`），引导转回竖屏 |
| 长内容 | 列表区 `min-h-0 flex-1 overflow-y-auto`，弹窗最高 `82vh`，不撑破视口 |

滚动只发生在 `.scroll-pane`（内容区），`body` 不滚 —— 避免移动端地址栏缩放导致的高度跳动。

### 5.2 组件级适配

| 组件 | 窄屏（≤360px） | 桌面 |
| --- | --- | --- |
| `GxRadar` | 标签 8px；chips 由 2 列转 1 列 | `width` 上限 260px，图表与说明左右两栏 |
| `GxBars` / `GxVersus` | 标签列收窄、字号 9px | 铺满卡片宽 |
| `GxSparkline` | 字号 9px；`touch-action: pan-y` 不劫持纵向滚动 | 高度 44–56px，随容器宽拉伸 |
| `GxFlow` | 节点基宽 66px，容器横向滚动 | 节点弹性 76–150px |
| `.hub-tabs` | 允许换行，不缩写文字 | 单行均分 |

### 5.3 多端验证口径

| 档位 | 验证方式 | 通过标准 |
| --- | --- | --- |
| 375 / 390 | 浏览器视口 | 底栏 7 等分不溢出；`.page-wrap` 无横向滚动 |
| 360 以下 | 浏览器视口 | 图表与条目降档生效，不出现截断文字 |
| ≥720 | 浏览器视口 | 内容收在 42rem 居中，顶栏三条同步收窄 |
| 任意档 | 脚本检查 | `document.documentElement.scrollWidth ≤ clientWidth`（允许 1px） |

---

## 6. 性能策略

| 项 | 做法 | 收益 |
| --- | --- | --- |
| 合成层 | 无 `backdrop-filter`、无 `blur()` 图层 | 中低端机滚动不每帧重采样 |
| 动画 | 无无限循环动画、文本发光、金色渐变 | 静止画面，GPU 空闲 |
| 过渡属性 | 只过渡 `color / background-color / border-color / transform`（图像组件另有 `width` / `stroke-dashoffset`） | 不触发 layout / paint 重排 |
| 进度条 | 纯 CSS 轨道 + `--bar-fill` 变量，无贴图、无 `::before` 流光 | 少一次纹理采样 |
| 图像组件 | 纯 SVG / CSS，无图表库、无运行时依赖；`GxSparkline` 上限 48 点且同值不重采 | 稳态下每 6 息一次极轻更新 |
| 贴图 | 九宫格 UI 素材全部退场，只留 5 张 14px 品质印章 | 资源与解码开销大幅下降 |
| 列表图 | 图片统一 `loading="lazy" decoding="async"` | 首屏不解码长列表 |
| 轮询 | 全服类数据 15s 一次，受 `document.hidden` + 在途锁约束 | 切后台与慢网不叠加请求 |
| 后台暂停 | `html[data-app-hidden]` 下暂停动画 | 切后台不耗电 |
| 降级 | `prefers-reduced-motion` / `.fx-reduced` 下关闭过渡 | 尊重系统设置 |

---

## 7. 无障碍与交互反馈

### 7.1 焦点

`:where(button, a, input, select, textarea, [tabindex]):focus-visible` → 纯白 2px 环、偏移 2px；老 WebView 用 `@supports not selector(:focus-visible)` 退回 `:focus`。纯展示节点不得用 `<button>`（`GxFlow` 的不可点节点即渲染成 `div`）。

### 7.2 语义属性

| 控件 | 必须有的语义 |
| --- | --- |
| 开关 / 可选项 | `aria-pressed`（选中即反白） |
| 分段控件 / 页签 | `role="tab"` + `aria-selected`；容器 `role="tablist"` |
| 底部导航 | `aria-current="page"` |
| 进度条 / 环形 / 对比条 | `role="progressbar"`（或 `role="group"`）+ `aria-label` + 可用的 `aria-valuenow` |
| 图表 | `role="img"` + `aria-label` 念出全部读数；装饰元素 `aria-hidden="true"` |
| 图标按钮 | 必有 `aria-label`；禁用时同时给 `aria-disabled` 与 `title` 理由 |
| 加载中 | `aria-busy="true"`（不改读数） |

### 7.3 触屏与输入

- `-webkit-tap-highlight-color: transparent`；所有可点件 `:active` 有明确下沉（`scale(.96~.995)`），不依赖 hover。
- 触屏目标：`.btn` ≥32px、`.btn-sm` 26px、`.btn-xs` 22px；相邻目标间距 ≥4px。
- 弹窗三条退出路（关闭 / 遮罩 / ESC）；ESC 监听在弹窗卸载时摘除。

### 7.4 动效降级

`prefers-reduced-motion: reduce` 与 `.fx-reduced` 下：所有过渡与关键帧关闭、`GxRing` / `GxFlow` 的 hover 位移取消；只保留 `.coin-fly` 与 `.breath` 两处叙事性动效。

---

## 8. 集成与运维

### 8.1 直接运行

```bash
npm ci
npm run dev          # http://localhost:5173
npm run build        # 产物在 dist/
npm run build:h5     # 单文件 H5（离线包）
npm run type-check   # vue-tsc -b
npm test             # vitest run
```

### 8.2 目录结构

```
src/
  style.css              令牌(:root) + 组件层(@layer components) + 响应式与降级
  components/            GxRing / GxBars / GxSparkline / GxVersus / GxFlow / GxRadar
                         GlyphIcon / TabHub / PauseMenu / Toasts / 各弹窗
                         vizTone.ts（图表语义色映射）
  views/                 7 个一级页 + 流程页 + 独立战斗页 + 二级页组件
  views/<板块>/          板块内拆出的子组件（cultivation / character / path / boss）
  core/                  纯逻辑与派生值（模板不得重算）
  stores/                Pinia：状态与持久化
  data/                  glyphs / realmsSpec / mentors / companions 等静态表
```

### 8.3 只移植皮肤到另一份 Vue 项目

1. 复制 `tailwind.config.js` 的 `theme.extend`（colors / fontFamily / borderRadius / letterSpacing）。
2. 复制 `src/style.css` 的 `:root` 令牌块与 `@layer components` 组件层。
3. 确保入口 `main.ts` 引入 `style.css`，且 `postcss.config` 使用 tailwind + autoprefixer。
4. 复制 `src/components/Gx*.vue` 与 `vizTone.ts`（图像组件零依赖，可整体搬走）。
5. 模板按第 3 节替换类名即可；**不需要**引入任何 UI 组件库或运行时依赖。

### 8.4 改主题

- 只改色：改 `:root` 的 `--gx-*` **与** `tailwind.config.js` 对应键（两处同源，缺一处会导致模板与手写 CSS 不一致）。
- 只改形制：改 `--gx-radius*` / `--gx-pill` / `--gx-hair`，组件类自动跟随。
- 换品牌字体：改 `--gx-font` 与 Tailwind `fontFamily.sans`。
- 换图表强调色：只改 `vizTone.ts`（图表不认具体色号）。

### 8.5 规范守卫（测试即文档）

| spec | 守什么 |
| --- | --- |
| `components/graphicUi.spec.ts` | 进度条为纯 CSS（≥6px、引用 `--bar-fill`、不接九宫格）；`src/assets/ui/` 只允许 `ui_seal_1..5.webp` 且必须被 `style.css` 引用 |
| `components/imageLoading.spec.ts` | 列表型图（图鉴 / 师承 / 灵兽 / 道侣 / 友人 / 编队）一律 `loading="lazy"`，全部 `<img>` 一律 `decoding="async"` |
| `components/vizKit.spec.ts` | 六个图像组件的归一算法、aria、loading 骨架、空数据不画假线、不可点节点不占焦点 |
| `components/pauseMenuWiring.spec.ts` | 暂停菜单接线与焦点环为 `var(--gx-ink)` |
| `components/Toasts.render.spec.ts` | 提示语气色与 `data-tone` |
| `components/BreakthroughDialog.render.spec.ts` | 破境弹窗 `bt-unlocks` / `bt-lesson` 在成功 / 失败两种口径下都渲染 |
| `components/TabHub.render.spec.ts` | 页签渲染与 `aria-selected` |
| `components/InkEmpty.render.spec.ts` | 空态结构与文案入口 |
| `views/viewSplitWiring.spec.ts` | `PathView` ≤130 行且七个子组件都接线 |
| `views/GridExploreView.render.spec.ts` | 走格子的战报覆盖层与只读渲染 |
| `appFx.spec.ts` | `data-app-hidden` 纪律（切后台暂停） |

### 8.6 常见故障

| 现象 | 多半是 | 处理 |
| --- | --- | --- |
| 页面全黑、什么都不渲染 | 路由守卫把首屏也拦了 | 只在「已落地过一条路由」时才拦，首屏放行（见 `router/index.ts`） |
| 模板是旧金色、卡片是灰的 | 只改了 Tailwind 或只改了 CSS 变量 | 两处同源一起改（2 章） |
| 新增页面样式不生效 | 写在 scoped 里但类名在 `@layer components` 之外 | 共享样式提到组件层，局部只写状态 |
| 图标空白 | `GlyphName` 不在 `DEFS` 里 | 先加到 `data/glyphs.ts`，再在模板引用 |
| 单文件 H5 里图片丢 | 资源未内联或路径为绝对 | 走 `build:h5` 脚本，不改资源引用方式 |

---

## 9. 验证结果

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm run type-check` | ✅ 通过 |
| 单元测试 | `npm test` | ✅ 251 个文件 / 2954 个用例全部通过 |
| 生产构建 | `npm run build` | ✅ 7.00s，`dist/` 产出正常（CSS 112.7kB / JS 1.90MB） |
| 图像组件 | `npx vitest run src/components/vizKit.spec.ts` | ✅ 15 条用例通过 |
| 多端渲染 | 本地 dev + 浏览器实测 | ✅ 修炼 / 角色 / 战斗三页正常渲染；794px 视口下三页 `scrollWidth == clientWidth`，无横向溢出 |

> 构建有一条 chunk > 500kB 的提示（主包 1.90MB / gzip 671KB），属既有体积问题，与界面改造无关；如需优化可对路由做 `defineAsyncComponent` + `manualChunks` 拆分。

---

## 10. 工程衔接

- 旧二级路由（`/cultivation`、`/character`、`/path`、`/souls`、`/astrology`、`/celestial`）重定向到对应一级 tab 的 `?tab=`，旧书签仍可达且渲染在 TabHub 布局内。
- 九宫格 `border-image` 旧素材、`scripts/art/ui_kit.py` 的九宫格分支、预览脚本与旧 `docs/UI_KIT.md` 均已删除；`ui_kit.py` 现在只生成 5 张品质印章。
- 迁移进度（截至本文件）：`src/` 下 **0 个视图 / 组件文件**仍引用旧键名与旧类名。`void-*` / `bronze-*` / 旧语义色（`emerald` / `red` / `rose` / `amber` / `violet` / `sky`）已全量按语义换成 `--gx-*` 键；`ink-divider` 并入 `.gx-rule`，`ink-title` 并入 `.card-title`，两个别名与 `--c-bronze-bright` 兼容变量已随迁移删除。替换只动类名，不改结构、数值与文案。
- `tailwind.config.js` 里的 `void` / `bronze` / 旧语义色键位仍保留，作为旧外部片段（如 Godot 侧导出的屏幕模型文案）的兜底别名；仓库内新代码一律写语义键。
- 主页「今日可做」（`TodayPanel.vue`）的 scoped 样式已并入组件层 `.today-*`：旧皮肤里的淡蓝描边、黄色「今日圆满」与 `linear-gradient` 兜底全部退场，语气回到「落日橙 / 白 / 灰」三档；`src/core/today.spec.ts` 新增一条守卫，模板再写色值或渐变即红。
- 本轮未动：模板中 `text-[10px]` 紧凑字号（约 700 处，7 列格 / 页签 / 数字列等密排位置），统一到 `.gx-note` 会改变行高与换行，需逐屏目测，故留作独立批次。

---

## 11. 本次重写说明

| 板块 | 变更 | 为什么 |
| --- | --- | --- |
| 全篇 | 删除「旧色映射」一节与全部旧配色叙述 | 规范只允许一支色源；旧名属代码迁移遗留，写进规范就会被继续沿用 |
| 3 组件 | 改为 awesome-design-md 组件角色体系：3.0 改为「DESIGN.md 组件 → 本项目实现」映射表，3.1–3.9 只保留规格明细（不再重复变体与状态），新增 3.10 组件选择决策 | 此前总表与明细表两处维护同一批状态，改一处必漏一处 |
| 3.11（新增） | 与 DESIGN.md 的逐项对照表：11 项有意偏离 + 理由 + 可回正范围 | 参考原文含自相矛盾段（`ex-modal-card` 提到阴影，而 Do / Don't 明令无阴影），必须写清以哪一条为准 |
| 2.1 / 2.2 | 补「令牌 ↔ DESIGN.md `colors.*` / `typography.*`」对应关系 | 让「统一使用 awesome-design-md」可核对，而不是口号 |
| 附录 A（新增） | 新增界面提交前的自检清单 | 规范条目散在 11 章，缺少一张能逐项打勾的收口表 |
| 附录 B（新增） | 一屏最小骨架（只用规范内类与 `GxRing` 的可运行模板） | 纯表格规范无法给出「一起用起来长什么样」，骨架比文字更快对齐 |
| 4.5 | 修正 `PathView` 的描述：六个子页签（命题 / 逆旅 / 师承 / 灵兽 / 道侣 / 友人），伙伴页只挂四页 | 原文写成「人生七页签」由 PathView 承载，与 `TABS` 数组不符 |
| 4.4 日常 / 3.1 / 3.2 / 10 | 日常改为如实描述（签到格 + 新科试炼）；3.1 / 3.2 的旧别名两行删除；10 章迁移进度按实测记账 | 原文把日常写成已成 `.gx-row`，与 `DailyPanel.vue` 不符；「少量旧名」也与实际的 71 个文件不符 |
| 全站模板（本轮迁移） | 存量屏旧类名全量换语义键：`void-*` → `canvas*` / `hairline*`、`bronze*` → `sunset*`、`emerald/red/rose/amber/violet/sky` → `breeze/sunset/twilight/dusk`；`ink-divider` → `.gx-rule`、`ink-title` → `.card-title`；`--c-bronze-bright` 兼容变量删除 | 主题里旧键虽已按语义重映射，旧名仍是第二套词汇；留着就会在下一屏被继续抄 |
| 1–2 / 4–9 | 内容保持（令牌、四级面色、读写纪律、各屏板块、响应式、性能、无障碍、集成、验证） | 这些章节已与仓库实现对拍一致，重写只统一表述、去掉历史语气 |
| 10 兼容 → 工程衔接 | 移除旧色别名与映射表，只留旧路由与素材退场；迁移遗留压成一句 | 与「单一色源」铁律保持一致 |
| 11 | 由「本轮审查与调整说明」改为「本次重写说明」 | 文档是规范，不是变更日志；历史留两行够用 |

**边界（明确不做）**：不改玩法数值、结算口径与存档结构；不改剧情文案；不做 Godot 端同步；不新增付费 / 埋点界面；迁移只做**类名等价替换**，不顺带重构结构与字号。

---

## 附录 A. 新增界面自检清单

提交前一屏一屏过，全打勾才允许进主线：

| # | 检查项 | 依据 |
| --- | --- | --- |
| 1 | 组件全部来自 3.0 映射表，无自造样式 | 3.0 |
| 2 | 色值只出现语义键（`text-sunset` 等），全文无十六进制 / `rgb()` | 2.1 / 2.4 |
| 3 | 层级不超过 L3，且没有 `.card` 套 `.card` | 1.3 |
| 4 | 一屏一个 `.gx-title`；每卡一个 `.card-title` | 3.2 |
| 5 | 一屏至多一个 `.btn-primary`；危险动作才用 `.btn-danger` | 3.3 |
| 6 | 空 / 加载 / 失败 / 禁用四态齐全，且各自用统一件（`.gx-empty` / 文字态 / 橙字 + 重试 / `opacity .35`） | 4.13 |
| 7 | 数字等宽 + `tabular-nums`；格式化走 `fmt` / `fmtG` / `pct` | 2.2 / 4.13 |
| 8 | 列表图 `loading="lazy" decoding="async"`；无新增位图 UI | 6 / 3.8 |
| 9 | 可点件有 `:active` 下沉；触屏目标 ≥22px（主操作 ≥32px） | 3.3 / 5.2 |
| 10 | `aria-selected` / `aria-pressed` / `aria-current` / `aria-label` 按 7.2 补齐 | 7.2 |
| 11 | 图表有 `aria-label` 念出读数，且旁边有精确数字 | 3.7 / 7.2 |
| 12 | 无循环动画、无投影、无渐变；`prefers-reduced-motion` 下退化正常 | 1.1 / 7.4 |
| 13 | 360 / 375 / ≥720 三档无横向滚动（`scrollWidth ≤ clientWidth`） | 5.3 |
| 14 | 新增的硬规则已落成 spec 断言，并在 8.5 登记 | 8.5 |

---

## 附录 B. 一屏最小骨架（可直接照抄）

只使用规范内的类与组件，不引任何 UI 库；换成真实数据源即可用。

```vue
<script setup lang="ts">
import { computed } from 'vue'
import { fmt, pct } from '@/utils/format' // 唯一的格式化出口
import GxRing from '@/components/GxRing.vue'

const props = defineProps<{
  value: number
  total: number
  ready: boolean
  rows: { id: string; label: string; amount: number }[]
}>()
const rate = computed(() => (props.total > 0 ? props.value / props.total : 0))
</script>

<template>
  <section class="page-wrap space-y-3">
    <p class="gx-eyebrow">SECTION · 示例</p>
    <h1 class="gx-title">一屏最小骨架</h1>

    <div class="card">
      <p class="card-title">PROGRESS</p>
      <div class="flex items-center gap-3">
        <GxRing :value="rate" :size="72" label="完成度" />
        <div class="min-w-0 flex-1">
          <p class="gx-row-value">{{ fmt(props.value) }} / {{ fmt(props.total) }}</p>
          <p class="gx-note">{{ pct(rate) }} · 数值来自 store，界面不重算</p>
        </div>
      </div>
    </div>

    <div class="card">
      <p class="card-title">ITEMS</p>
      <ul class="space-y-1.5">
        <li v-for="row in props.rows" :key="row.id" class="gx-item gx-item--row">
          <span class="gx-row-label">{{ row.label }}</span>
          <span class="gx-row-value">{{ fmt(row.amount) }}</span>
        </li>
      </ul>
      <div v-if="!props.rows.length" class="gx-empty">还没有内容：先完成上一步</div>
    </div>

    <p class="gx-note">说明类小字全站只有这一种字号，不要再写 text-[10px]。</p>

    <div class="flex gap-2">
      <button class="btn btn-block">返回</button>
      <button class="btn btn-primary btn-block" :disabled="!props.ready">确认</button>
    </div>
  </section>
</template>
```

骨架对应规范：`.page-wrap`（12px 内距与 42rem 收窄）→ `.gx-eyebrow` / `.gx-title`（3.2）→ `.card`（3.1）→ `GxRing`（3.7）→ `.gx-item--row`（3.1）→ `.gx-empty`（4.13）→ `.btn` + 单个 `.btn-primary`（3.3）。
