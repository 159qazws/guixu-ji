# 《归墟纪》画面效果验收标准与测试方案

> 适用本轮：图鉴「地脉」册 + 土贡 + 地脉人物 + 荒驿问土（二选一）+ 21/21 全录徽记与称号「地脉全录」 + 地脉全录纪念卷 + 土贡入炉 + 抄经土贡代纸 + 落签器铭 + 行囊器铭角标 + 移动端视觉/触控基线。
>
> 结论：5 档 CSS 视口与 3 个 DPR/UA 设备档位全部通过；390×844 上 120 帧平均 16.65ms、P95 16.70ms、长任务 0。真实 iOS Safari / Android 低端机仍需人工冒烟，见 §5.4。

## 一、测试环境与证据

| 项 | 值 |
| --- | --- |
| 浏览器 | Playwright Chromium 140.0.7339.16（build v1187） |
| 不用 Edge 100 的原因 | 本机 Edge 100 的渲染进程出现 `STATUS_BREAKPOINT`，CDP/Puppeteer `Runtime.evaluate` 超时，不能作为可靠验收环境 |
| 开发地址 | `http://127.0.0.1:5173/` |
| 脚本 | `scripts/visual-acceptance.mjs` |
| 截图 | `docs/qa/visual/h5-production*.png`（11-30 那批 `codex-landmark-*` / `codex-keeper-*` / `device-*` 旧图已清理，需要时用 `scripts/visual-acceptance.mjs` 重跑复现） |
| 原始指标 | `docs/qa/visual/metrics.json`、`devices.json`、`performance.json` |
| 测试存档 | 全新上下文；`adventure.cleared` 仅推入测试页内存（`r_qingyun` / `r_guixu`），不写 localStorage |

### 复现命令

```powershell
cd F:\yunyin-xiuxian-main
npm run dev

# 另开一个终端；若仓库未装 playwright：
# npm i -D playwright
# npx playwright install chromium

node scripts/visual-acceptance.mjs
# 若 playwright 装在临时目录：
# $env:PLAYWRIGHT_PATH='C:/path/to/node_modules/playwright'; node scripts/visual-acceptance.mjs
```

脚本会：

1. 新开上下文，从开屏点击 → 踏入仙途 → 就此入道 → 关掉引导；
2. 经 Vue 应用实例把 `r_qingyun` / `r_guixu` 标为通关（仅内存）；
3. 打开 `#/home?tab=codex`，点「地脉」；
4. 依次跑 320×568、360×740、390×844、430×932、768×1024；
5. 另开 iPhone 13（390×844 / DPR3）、Pixel 5（393×851 / DPR2.75）、iPad mini（768×1024 / DPR2）；
6. 输出截图与 `metrics.json` / `devices.json` / `performance.json`。

## 二、实测结果

### 2.1 五档 CSS 视口

| 视口 | 页面横向溢出 | 顶栏控件 y | 正文最大右边界 | 底栏高 / 下边界 | 二级页签 | 选中页签 |
| --- | --- | --- | --- | --- | --- | --- |
| 320×568 | 无（320/320） | 5px | 310px（右留白 10） | 49px / 568 | 单行，内容 436 / 视口 298 | 48×44 |
| 360×740 | 无（360/360） | 5px | 348px（右留白 12） | 49px / 740 | 单行，436 / 334 | 48×44 |
| 390×844 | 无（390/390） | 5px | 378px（右留白 12） | 49px / 844 | 单行，436 / 364 | 48×44 |
| 430×932 | 无（430/430） | 5px | 418px（右留白 12） | 49px / 932 | 单行，436 / 404 | 48×44 |
| 768×1024 | 无（768/768） | 5px | 720px（正文 672 居中） | 49px / 1024 | 单行，670 / 670 | 76×44 |

- 所有档位 `documentElement.scrollWidth === innerWidth`，`body.scrollWidth === innerWidth`。
- 320/360/390/430 的 `offenders` 只出现在 `.hub-tabs` 的横向滚动容器内，页面级无溢出；768 页面级 0 offenders。
- 5 档均渲染 21 个地域卡、126 条题记、4 条已解锁土贡（2 个地域 × 2 味）、2 位已解锁地脉人物。
- 滚到底时最后一张卡（东头）底边分别落在 509.3 / 783.3 / 963.4，底栏顶边 519 / 795 / 975，均留 10px 以上，不被底栏遮住。

### 2.2 三个设备档位

| 设备 | CSS / 物理分辨率 | DPR | 底栏 | 选中页签 | 内容 | 横向溢出 |
| --- | --- | --- | --- | --- | --- | --- |
| iPhone 13 | 390×844 / 1170×2532 | 3 | 49px，贴底 | 48×44 | 21 卡 / 126 条 / 4 土贡 / 2 人物 | 无 |
| Pixel 5 | 393×851 / 1081×2340 | 2.75 | 49px，贴底 | 48×44 | 21 卡 / 126 条 / 4 土贡 / 2 人物 | 无 |
| iPad mini | 768×1024 / 1536×2048 | 2 | 49px，贴底 | 76×44 | 21 卡 / 126 条 / 4 土贡 / 2 人物 | 无 |

### 2.3 性能（390×844，120 帧）

| 指标 | 实测 | 阈值 |
| --- | --- | --- |
| 平均帧间隔 | 16.65ms | ≤ 16.8ms（60fps 预算） |
| P95 | 16.70ms | ≤ 16.8ms |
| 最大 | 16.80ms | ≤ 17.5ms |
| Long Task | 0 | 0 |
| DOM 节点 | 586 | ≤ 800 |
| JS Heap | 35.6MB | ≤ 60MB |

说明：这是 Chromium headless 在同机上的相对基线，不是所有真机的绝对承诺；真机仍需看低端 Android 的滚动与首屏。

### 2.4 生产单文件 H5

- 地址：`http://127.0.0.1:5174/`（读取 `F:\yunyin-xiuxian-main\归墟纪\index.html`）。
- 结果（解锁态）：标题正确；`21` 个地域卡、`126` 条题记、`4` 味土贡、`2` 位地脉人物；顶栏 `2/21`、`土贡 4/42`；底栏 49px 贴底；页面无横向溢出；`pageerror` 0。
- 全录态（同页注入 21 地域）：进度 100、`土贡 42/42`，`地脉全录 · 二十一处` 与 `称号「地脉全录」已入称号图鉴` 提示可见；无横向溢出；`pageerror` 0。
- 称号页：从「人物 → 称号」进入，找到「地脉全录」行并点「佩戴」，状态变为「已戴」、`activeTitle = t_landmark_all`；攻击前后完全一致（同一次实测 12.96 → 12.96），确认无属性加成。
- 纪念卷：21/21 后点「展卷 · 地脉全录」，卷首统计 `21 处 / 21 位 / 42 味 / 126 条`；390 与 320 均无横溢，320 长卷可滚到底，收卷即关。
- 荒驿问土（生产包内真实点击）：铺一格苍梧林海荒驿，弹层显示 2 味土贡与两枚「问土取此味」按钮；点第二味后 `postTributes.r_qingyun = m_beast_hide`、背包 `m_beast_hide = 1`、`pendingLandmark = null`；同地域第二处荒驿按钮消失，只显示「已问过 · 得「妖兽皮」×1 · 此地不再重复」，背包仍为 1；无横向溢出、`pageerror` 0。
- 土贡入炉（生产包内真实点击）：炼器炉初始 `矿 5`，点「选择入炉土贡」后底部选单出现「不入炉 / 妖兽皮」，`nativeSelect = 0`；选妖兽皮后按钮变「锻造(矿 4 · 石 18)」、行内出现「土贡「妖兽皮」代 1 矿」；真实锻造后矿石归 0、土贡减 1、`tributeUses.m_beast_hide = 1`、成器 1 件。丹炉切到「炼丹炉」后，聚气丹由「灵草 ×5」变「×4」，材料清单新增「土贡·寻常灵草 ×1」，代料说明与 `data-tribute-active="pill"` 均正确。
- 灵材谱小志（生产包内只读查看）：顶部显示「可入炉资格 32 次 · 已用 1 次 · 余 31 次」；寻常灵草行显示「土贡入炉小志 · 炼丹门 / 已用 0/1 · 余 1 / 土贡产地 · 苍梧林海 / 代 1 株通用灵草；每炉耗 1 件，转世重记」；妖兽皮行显示「炼器门 / 已用 1/1 · 已用尽 / 代 1 枚矿石」；`data-material-fuel` 28 行、无横溢、无报错。
- 抄经代纸（生产包内真实点击）：参悟卡出现 3 枚「土贡代纸 · 1 味」；点「残页」后底部选单标题「以土贡代纸 · 残页 抵 30 息 · 共 1 味」，选项 `m_page_old`，`nativeSelect = 0`；点选后 `m_page_old 1→0`、`tributeUses.m_page_old = 1`、普通 `pages[1]` 不变、选单收起；灵材谱同时出现「土贡代纸小志 · 可代纸资格 9 次 · 已用 0 次 · 余 9 次」与 3 条抄经门小志；签名行写「混元天晶本身就是落签料，不另开代朱」，不出现代纸小志。
- 落签器铭（生产包内真实点击）：东头土贡 + 1 颗混元天晶 + 仙品器物，点「详」后未签面板出现勾选「器铭「东头土贡之晶」· 不另扣料」，`nativeSelect = 0`；填「归墟」落签后 `sign.inscription = { regionId: "r_dongtou", materialId: "m_hunyuan_crystal" }`、天晶 `1→0`、面板显示「器铭 · 曾受东头土贡之晶」；行囊器格角标 `mark 0→1`；无横向溢出、`pageerror` 0。
- 产物字符串：`荒驿问土`、`地脉全录 · 二十一处`、`称号「地脉全录」`、`展卷 · 地脉全录`、`土贡代料`、`土贡代矿`、`选择入炉土贡`、`土贡入炉小志`、`器铭 · 曾受`、`土贡之晶` 均已打进单文件；截图 `h5-production-390x844.png`、`h5-production-keeper-390x844.png`、`h5-production-full-390x844.png`、`h5-production-landmark-title-390x844.png`、`h5-production-atlas-390x844.png`、`h5-production-atlas-320x568.png`、`h5-production-post-390x844.png`、`h5-production-post-asked-390x844.png`、`h5-production-forge-tribute-390x844.png`、`h5-production-pill-tribute-390x844.png`、`h5-production-tribute-chronicle-390x844.png`、`h5-production-sign-inscription-390x844.png`、`h5-production-sign-inscription-done-390x844.png`、`h5-production-sign-inscription-mark-390x844.png`。
- 离线直开：`file:///F:/yunyin-xiuxian-main/归墟纪/index.html` 在 360×740 下正常进入开屏，真实落签器铭后 `sign.inscription` 正确、天晶 `1→0`、器格角标 `mark = 1`、无脚本错误、无横向溢出；截图 `h5-file-sign-inscription-360x740.png` / `h5-file-sign-inscription-done-360x740.png`，原始指标 `h5-file.json`。
- 产物：`归墟纪/index.html` 7,443,096 B；`归墟纪-taptap-h5.zip` 7,771,689 B（7.41 MB，解压后 11.54 MB，含 `index-ve-kTjlE.js` / `style-Coop4Na1.css`）。

### 2.5 自动化回归

- `npm run check`：**288 个测试文件 / 3331 项全部通过**。
- 针对性：`gridLandmarkLore.spec.ts` 6 项、`regionTributes.spec.ts` 5 项、`regionKeepers.spec.ts` 3 项、`CodexTab.render.spec.ts` 16 项、`GridExploreView.render.spec.ts` 14 项、`gridSanitize.spec.ts` 12 项、`tributeFuel.spec.ts` 9 项、`DongfuView.render.spec.ts` 4 项、`LandmarkAtlas.render.spec.ts` 4 项、`tributePaper.spec.ts` 9 项、`StudyCard.render.spec.ts` 3 项；器铭定向 `signService` 18 项、`inventoryM3` 17 项、`equipmentPersist` 3 项、`ItemOps.render` 3 项（4 文件 / 41 项）；器铭角标 `InventoryView.render` 2 项。


## 三、画面验收标准

### V1 页面级横向溢出 = 0

- `document.documentElement.scrollWidth` 与 `document.body.scrollWidth` 均不得超过 `innerWidth + 1`。
- 页签的 `scrollWidth > clientWidth` 是允许的（横向滚动容器）；不得让页面本身横移。

### V2 安全区与横向留白

- 顶栏控件（邮件/设置/暂停）可见 y ≥ 5px + `env(safe-area-inset-top)`；刘海屏不得压住按钮。
- 正文卡片右边界 ≤ `innerWidth - 10px`（≤359px）或 `innerWidth - 12px`（≥360px）。
- 顶栏与正文使用同一 `--gx-gutter`，不得出现顶栏 12px、正文 16px 的错位。

### V3 底栏

- `.bottom-nav` 高度 ≥ 48px + `env(safe-area-inset-bottom)`；`bottom` 必须等于视口底部（允许 1px 误差）。
- `.tab-btn` 最小高度 ≥ 48px。
- 滚动内容不得被底栏永久遮住；底栏之上的最后一项要能滚进视野。

### V4 触控目标

- 一级底栏 ≥ 48×48；二级页签 ≥ 44×44；顶栏图标可点区 ≥ 44×44（视觉可 34px）。
- `pointer: coarse` 下 `.btn-sm` ≥ 34px、`.btn-xs` ≥ 32px、`.chip-ink` ≥ 32px；桌面不强制放大。
- 相邻目标间距 ≥ 6px；不得只靠 hover 才能触发。

### V5 二级页签

- 单行 `nowrap`，不折行；`overflow-x: auto`；隐藏滚动条但保留横滚。
- 当前页签必须完整可见；深链落最后一个页签时能自动滚入视野。
- 边缘 14px 渐隐只做视觉提示，不得把当前页签也渐隐掉。
- 选中态同时有文字加粗、底色、描边与 `aria-current`，不能只靠颜色。

### V6 宽屏 / 平板

- ≥720px 时正文最大 42rem（672px）并居中；顶栏三条信息行同样收在 42rem。
- 768px 下正文右边界 720px；不得铺满 756px+ 形成过长行。
- 横屏且高度 ≤600px 时仍由既有 `.rotate-hint` 接管，不另造横屏布局。

### V7 内容口径

- 地脉：21 个主线地域、每地 6 类、共 126 条；支线与名场不记。
- 土贡：21 地域 × 2 味 = 42 条；每条必须命中既有 `MATERIALS.id`，不得出现新物品 id。
- 地脉人物：21 地域 × 1 位 = 21 位；姓名不重复，身份 2–6 字、列传 20–56 字；不建可交互 NPC。
- 未通关：只显示地名 + 6 个“未录”，不得提前泄露题记、土贡或地脉人物。
- 已通关：显示 `6/6 已录` + 6 条题记 + 2 味土贡 + 1 位地脉人物；灵材谱同一味显示“土贡产地”。
- 荒驿问土：只有 `post` 地标弹层出现，显示当前地域 2 味土贡；未问时两味各自可点，取所选那味 ×1 并记入 `adv.postTributes`；缺 id / 错味核心拒绝；已问只显示留痕，核心拒绝二次发放。不费灵石、不替代既有三选项。

### V8 进度与下一步

- 2/21 时进度条宽度 = 10%（允许 ±1% 取整误差）；`土贡 4/42`。
- “下一处未至”必须指向第一个未通关的主线地域；21/21 时显示全录文案。
- 21/21 时出现 `地脉全录 · 二十一处` 徽记（`data-landmark-complete="1"`）、称号提示（`data-landmark-title="1"`）与「展卷 · 地脉全录」按钮（`data-landmark-atlas-open="1"`）；称号 `t_landmark_all` 无属性，只作身份。
- 全录计数只认 `MAINLINE_REGIONS`；支线、名场通关不计入，20/21 不解锁称号，也不显示展卷按钮。
- 纪念卷必须同屏 **21 处 / 21 位守人 / 42 味土贡 / 126 条题记**；组件只读，不写 store；320 与 390 均可滚到底，`overflowX=false`。
- 进度条必须有 `role="progressbar"` 与 `aria-valuenow/min/max`。

### V9 性能

- 120 帧平均 ≤ 16.8ms、P95 ≤ 16.8ms、Long Task = 0（测试机基线）。
- DOM 节点 ≤ 800；JS Heap ≤ 60MB（测试机基线）。
- 本轮只改 CSS 与聚合数据，不得新增无限动画、粒子层、全屏滤镜。
- 若后续新增内容导致 P95 > 17.5ms 或 Long Task > 0，先回退“新增阴影/模糊/大列表重排”，再谈视觉效果。

### V10 动效与降级

- `prefers-reduced-motion: reduce` 下不播放位移/缩放；游戏内 `.fx-reduced` 仍能整体降级。
- 页面切换动效只动 opacity/transform，时长不得因新增内容变长。
- 新增进度条过渡 300ms 只动 width，不触发布局抖动。

### V11 视觉完整性

- 5 档 + 3 设备截图不得出现：文字被硬切、卡片重叠、底栏盖住正文、顶栏按钮压住刘海、页签折成两行。
- 页签边缘允许半格渐隐；不允许把当前页签裁掉。
- 锁定态用虚线/低对比，已解锁用实线/暖色题记；状态差异不得依赖单一色相。

### V12 素材纪律

- 不新增 AI 立绘、不用代码网格替代 `img/` 素材；本轮无新图。
- 图标仍走既有 GlyphIcon/ContentMotif；新增内容只用文字与既有图形。

### V13 荒驿弹层

- 320×568 下弹层完整显示：标题、地名、题记、2 味土贡（各自一枚按钮）、3 个既有选项；不得把「翻驿」挤到视口外。
- 弹层容器不得造成页面横向溢出；长土贡名允许换行，不得硬切。
- 未问：两枚「问土取此味 ×1」按钮可见，文案写明“只取一味，问过不再补”；点任一按钮只得该味 ×1、地标关闭、存档记 `regionId -> 所选 materialId`。
- 缺所选 id / 错味：核心拒绝，背包与 `postTributes` 均不变化。
- 已问：按钮消失，显示“已问过 · 得「所选」×1”，三选项照常可用；同一地域不得再次发放。
- 非 `post` 地标与无有效土贡的地域不得渲染“荒驿问土”块。

### V14 土贡入炉

- 炼器炉：未选土贡时 `data-forge-ore-need = 5`、按钮「锻造(矿 5 · 石 …)」；选中炼器土贡后必须变 `4`，行内出现「土贡「X」代 1 矿」，灵石与装备阶不变。
- 炼丹炉：未选土贡时通用灵草 `×5`；选中炼丹土贡后必须 `×4`，材料清单出现「土贡·X ×1」与「代 1 株灵草 / 具名灵材与灵石照价」说明。
- 两座炉的选择入口必须走洞府既有底部选单，页面内 `select` 数量 = 0；选单含「不入炉」与当前可用土贡，标注品阶、囊中数与剩余次数。
- 320×568 与 390×844 均不得遮挡炉台主按钮、不得横向溢出；320 选单至少完整露出「不入炉 + 当前可用土贡」。
- 真实点击后：每次只扣 1 件土贡 + 1 次资格；资格用尽、错门、无库存均拒绝且不扣任何材料；`tributeUses` 只记真实入炉次数。
- 炉台下方只允许渲染正文，不得把模板注释或内部说明当文本漏出。

### V15 灵材谱土贡小志

- 灵材谱顶部必须出现只读小计「土贡入炉小志 · 可入炉资格 32 次 · 已用 N 次 · 余 M 次」，与 `adv.tributeUses` 同口径。
- 每味可入炉土贡必须显示门类、土贡产地、已用 X/Y、余 N；用尽时写「已用尽」且 `data-material-fuel-left = 0`。
- 小志必须写清代料量（炼丹「代 1 株通用灵草」、炼器「代 1 枚矿石」）与「每炉耗 1 件，转世重记」。
- 抄经/签名土贡不得出现入炉小志；抄经土贡必须另出「土贡代纸小志」，签名土贡只写原用说明。
- 小志按唯一 `materialId` 聚合，共 28 条；顶部资格按“同味多产地各一次”累计为 32 次，两个数字必须同时正确。
- 320×568 与 390×844 均不得横向溢出；小志不得遮挡材质名、照面数与来路。

### V16 抄经土贡代纸

- 仅在真实参悟态显示代纸入口；每阶残页一行，按钮写「土贡代纸 · N 味」，只列对得上这一阶、囊中有货且资格未尽的抄经土贡。
- 点击后必须走底部选单，不得使用原生 `<select>`；选单标题写清「以土贡代纸 · 阶名 / 抵 X 息 / 共 N 味」。
- 点选一味即抄一张：扣 1 件土贡、记 1 次资格、普通残页不减、参悟起点前推；选单收起。
- 错阶、错门、无库存、资格用尽均整次拒绝，不扣土贡、不扣残页、不推起点。
- 320×568 与 390×844 均不得横向溢出、不得遮挡抄经主按钮；连续 3 次用尽后入口消失。

### V17 落签器铭

- 只有本世已从东头荒驿问得「混元天晶」时，未签面板才出现「器铭「东头土贡之晶」· 不另扣料」勾选；未问得不得出现。
- 勾选默认开启、可取消；勾选或取消都只扣 1 颗混元天晶，不得额外扣土贡、不得增发免费落签次数。
- 落签成功后，签面板显示「器铭 · 曾受东头土贡之晶」，存档签名的 `inscription` 必须是 `{ regionId: "r_dongtou", materialId: "m_hunyuan_crystal" }`；器物属性不得变化。
- 器铭随升阶保留；坏档只清非法器铭，合法签名文字与等级仍保留。
- 320×568 与 390×844 均不得横向溢出、不得遮挡落签输入与主按钮；面板内原生 `select` 数量 = 0。

### V18 行囊器铭角标

- 已记器铭的器物，行囊器物格左上角必须出现 9px「铭」角标；未记器铭不得出现，也不得留空位。
- 角标不可点击，`pointer-events: none`；不得占用行内布局，不得把名称或「着/详」按钮挤出视口。
- 与右上角锁标可同时出现，两个角标不得互相遮挡；320×568 与 390×844 均不得横向溢出。
- 角标只表达「有器铭」；完整器铭文本仍只在器物详情显示。

## 四、测试用例（按核心玩法分类）

| 编号 | 分类 | 用例 | 预期 |
| --- | --- | --- | --- |
| C-01 | 图鉴/收集 | 新档打开图鉴→地脉 | 12 册中存在「地脉」，标签 `地脉 0/21` |
| C-02 | 图鉴/收集 | 未通关查看苍梧林海 | 显示 6 个「未录」，不出现“青苔/旧碑” |
| C-03 | 图鉴/收集 | 通关苍梧林海 | 显示 `6/6 已录`，六条题记顺序固定 |
| C-04 | 图鉴/收集 | 通关苍梧林海 + 归墟之眼 | 顶部 `2/21`、进度 10%、`土贡 4/42` |
| C-05 | 图鉴/收集 | 查看下一处 | 指向盘蛇古径 · 第 1 章 |
| C-06 | 道具 | 地脉卡片土贡 | 2 味；名称/品阶/用途/风土注齐全 |
| C-07 | 道具 | 灵材谱“土贡产地” | 寻常灵草显示苍梧林海；真解残章显示 3 处 |
| C-08 | 道具 | 失效 materialId | 数据测试红灯；运行时整块隐去，不抛错 |
| C-09 | 筛选 | “只看未集” + 按名检索 | 不改总册数；无匹配显示空态 |
| C-10 | 探索 | 支线/名场 | 地脉册不出现支线地域 |
| C-11 | 角色 | 未通关查看地脉人物 | 卡片不出现「地脉人物」，不提前泄露姓名 |
| C-12 | 角色 | 通关苍梧林海 | 出现「陆青梧 · 守雾人」与一句列传，盘蛇古径仍不出现 |
| C-13 | 探索 | 走格到苍梧林海·荒驿 | 显示「荒驿问土 / 土贡 2 味 / 二选一」与两枚问土按钮；不点不发 |
| C-14 | 图鉴/收集 | 注入 21/21 全通 | 进度 100、`土贡 42/42`，出现「地脉全录 · 二十一处」与称号提示 |
| C-15 | 探索 | 同一地域第二处荒驿 | 只显示「已问过 · 得「所选」×1」，按钮消失，背包不再增加 |
| C-16 | 探索 | 荒驿问土选第二味 | 得妖兽皮 ×1，`postTributes.r_qingyun = m_beast_hide`；第一味仍为 0 |
| C-17 | 探索 | 荒驿问土缺 id / 错味 | 核心拒绝「须择一味 / 无此味」，背包与记录不变，仍停在荒驿 |
| C-18 | 称号 | 20 主线通关 / 支线通关 | `landmarkRegions = 20`，称号未解锁；支线不计；补至 21 后可佩戴且攻击不变 |
| C-19 | 图鉴/收藏 | 全录后点「展卷 · 地脉全录」 | 纪念卷同屏 21 处 / 21 守人 / 42 土贡 / 126 题记；收卷关闭；存档无新增字段 |
| C-20 | 炼丹 | 丹炉选「炼丹」土贡 | 聚气丹灵草 5→4；材料清单出现「土贡·X ×1」；具名材料与灵石照价 |
| C-21 | 炼器 | 器炉选「炼器」土贡 | 锻造矿耗 5→4；真实锻造后扣 4 矿 + 1 土贡，`tributeUses = 1`，成器 1 件 |
| C-22 | 校验 | 错门 / 无库存 / 资格用尽 | 分别返回“不入此炉 / 不在囊中 / 已入过炉”，不扣矿、不扣草、不扣土贡 |
| C-23 | 资格 | 同一味土贡被三处地域列为土贡 | `tributeUseLimit = 3`；可入炉三次，第四次拒绝；不是简单 0/1 |
| C-24 | 存档 | 坏档 `tributeUses` / 转世 | 保留抄经代纸账、剔除签名与假 id；次数夹回 `0..limit`；转世清空，下一世重新问、重新用 |
| C-25 | UI 完整性 | 打开洞府炉台 | 模板注释不被渲染为正文；页面无 `select`；320/390 无横溢、无遮挡 |
| C-26 | 图鉴 | 灵材谱查看可代料土贡 | 顶部入炉资格 32 次、代纸资格 9 次与已用/余同步；单味写门类、产地、已用/余、代料量或代纸阶；签名只写原用说明 |
| C-27 | 签名 | 已问东头土贡 + 1 晶落签 | 器铭勾选默认开；落签后只扣 1 晶，`sign.inscription = r_dongtou / m_hunyuan_crystal`，属性不变 |
| C-28 | 签名 | 未问东头土贡 / 取消勾选 / 坏档器铭 | 未问得无勾选且拒绝记铭、不扣晶；取消只落签名不记铭；坏档只清器铭、保留合法签名 |
| C-29 | 行囊 | 已记器铭 / 未记器铭 | 有器铭器格左上出现「铭」；无器铭不出现、不占位；角标不可点、不影响名称与按钮 |
| V-01 | 视觉 | 320×568 | 无页面横溢；卡片右 310；底栏 49 |
| V-02 | 视觉 | 360×740 / 390×844 / 430×932 | 卡片右 = 视口 -12；底栏 49 |
| V-03 | 视觉 | 768×1024 | 正文 672 居中；页签 670 不折行 |
| V-04 | 触控 | 顶栏三键 | 视觉 34，透明外扩 5，合计 44 |
| V-05 | 触控 | 底栏/二级页签 | ≥48 / ≥44 |
| V-06 | 动效 | prefers-reduced-motion | 无位移动画；内容仍可读 |
| V-07 | 性能 | 390 连跑 120 帧 | 平均 ≤16.8ms，Long Task 0 |
| V-08 | 设备 | iPhone 13 / Pixel 5 / iPad mini | DPR 3 / 2.75 / 2，无横溢，截图完整 |
| V-09 | 视觉 | 320/390 荒驿弹层 | 2 味土贡 + 3 选项完整；无横溢；`pageerror` 0 |
| V-10 | 视觉 | 390 地脉 21/21 | 全录徽记与称号提示可见；进度 100；底栏 49 贴底；无横溢 |
| V-11 | 视觉 | 390 称号页「地脉全录」 | 行内「佩戴」可点，点击后「已戴」；无横溢；攻击不变 |
| V-12 | 视觉 | 390 / 320 地脉全录纪念卷 | 卷首统计 21/21/42/126；无横溢；320 可滚到底；收卷按钮可点 |
| V-13 | 视觉 | 320 / 390 炼器土贡选单 | 底部选单完整；「不入炉 / 妖兽皮」可见；`nativeSelect = 0`；无遮挡 |
| V-14 | 视觉 | 320 / 390 器炉选中后 | 按钮显示「锻造(矿 4 · 石 18)」；行内「土贡「妖兽皮」代 1 矿」；无横溢 |
| V-15 | 视觉 | 320 / 390 丹炉代料 | 灵草 ×4；材料清单「土贡·寻常灵草 ×1」；代料说明可见；无注释漏出 |
| V-16 | 视觉 | 320 / 390 灵材谱顶部小计 | 「可入炉资格 32 次 · 已用 N 次 · 余 M 次」完整；无横溢 |
| V-17 | 视觉 | 320 / 390 单味土贡小志 | 门类/产地/已用/余/代料量齐全；用尽写「已用尽」；不遮材质行 |
| V-18 | 视觉 | 320 / 390 抄经代纸选单 | 3 枚入口可见；底部选单完整；`nativeSelect = 0`；点选后土贡与资格真扣、残页不动 |
| V-19 | 视觉 | 320 / 390 落签器铭 | 勾选可见且默认开；落签后显示器铭；天晶只 1→0；无横溢、无遮挡 |
| V-20 | 视觉 | 320 / 390 行囊器铭角标 | 落签后器格左上「铭」可见；未签 mark=0；锁标与铭角不重叠；无横溢 |

## 五、执行方案

### 5.1 自动验收

```powershell
cd F:\yunyin-xiuxian-main
npm run dev
node scripts/visual-acceptance.mjs
```

通过条件：

- 脚本退出码 0；
- `metrics.json` 5 条记录全部 `overflowX: false`；
- `nav.bottom` 等于视口高度（±1）；
- `landmark.books = 21`、`lines = 126`、`tributes = 4`、`keepers = 2`（2 地域解锁时）；
- `progressPct = 10`；
- `devices.json` 3 条全部 `overflowX: false`；
- `continuation.json`：2 条 soil 均为 `tributes = 2`、`askActions = [m_herb_common, m_beast_hide]`、`overflowX: false`、`errors = []`；390 的 `asked` 为 `received = m_beast_hide`、`count = 1`、`pending = null`，二次进入 `action = false`、`asked` 含“妖兽皮”、`count = 1`；full 为 `all = 21`、`seal = 地脉全录 · 二十一处`、`title = 称号「地脉全录」…`、`progress = 100`、`atlas.390x844 / 320x568` 均为 `21/21/42/126`、`overflowX: false`；2 条 fuel 的 `sheet.nativeSelect = 0`、`options = ["", "m_beast_hide"]`、`picked.oreNeed = 4`、`afterForge = { ore: 0, tribute: 0, used: 1, items: 1 }`、`pillAfter.detail` 含「×4 / 土贡·寻常灵草」、`chronicle.stats` 含「可入炉资格 32 次 · 已用 1 次 · 余 31 次」、`chronicle.herb` 含「炼丹门 / 0/1 / 苍梧林海」、`chronicle.hide` 含「炼器门 / 1/1 / 已用尽」、`chronicle.scribeRows = 3`、`chronicle.sign` 含「不另开代朱」；每条 `scribe.before.nativeSelect = 0`、`open = ["1","2","3"]`、`sheet.nativeSelect = 0`、`options = ["m_page_old"]`、`after = { pageOld: 0, pageTrue: 1, used: 1, normalPage: 0, sheet: 0 }`；2 条 inscription 的 `before.checkbox = true`、`before.crystal = 1`、`after.sign.inscription = { regionId: "r_dongtou", materialId: "m_hunyuan_crystal" }`、`after.crystal = 0`、`after.inscription = 器铭 · 曾受东头土贡之晶`、`before.mark = 0`、`after.mark = 1`、`after.overflowX = false`、`errors = []`；`overflowX: false`、`errors = []`；
- `performance.json` 满足 V9。

### 5.2 人工冒烟（模拟器之外）

至少 1 台 iPhone Safari + 1 台 Android Chrome + 1 台平板：

1. 刘海/挖孔屏：顶栏按钮不被状态栏遮挡；底栏不被手势条遮挡。
2. 320px 级窄屏：地脉页签可横滚，选中项完整可见；按钮不误触。
3. 软键盘：图鉴搜索框聚焦后，底栏不顶起、不遮住输入。
4. 低端机：连续滚动 21 张卡 30 秒，观察掉帧与发热；不允许出现 Long Task 连续堆积。
5. 横屏提示：高度 ≤600px 时出现既有转向提示，不出现双底栏/双顶栏。

### 5.3 回归

```powershell
npm run type-check
npx vitest run src/data/gridLandmarkLore.spec.ts src/data/regionTributes.spec.ts src/data/regionKeepers.spec.ts src/views/character/CodexTab.render.spec.ts src/views/GridExploreView.render.spec.ts src/stores/gridSanitize.spec.ts src/core/tributeFuel.spec.ts src/views/DongfuView.render.spec.ts src/views/character/LandmarkAtlas.render.spec.ts src/core/tributePaper.spec.ts src/views/cultivation/StudyCard.render.spec.ts src/core/signService.spec.ts src/stores/inventoryM3.spec.ts src/stores/equipmentPersist.spec.ts src/components/ItemOps.render.spec.ts src/views/InventoryView.render.spec.ts
npm run check
npm run build:h5
node scripts/pack-taptap.mjs
```

- 数据测试必须覆盖：21 × 6、126 条不重复、42 条土贡全部命中既有材料 id、21 位守人姓名唯一、未通关不泄露、42 条中仅 32 条可入炉、9 条可代纸、同味多产地资格上限、错阶/错门/无库存/用尽拒绝。
- 渲染测试必须覆盖：21 卡、6 个未录、通关展开、土贡随通关出现、地脉人物随通关出现、灵材谱反向产地、荒驿问土只在 `post` 出现、两味任选一、缺 id / 错味拒绝、二次拒绝、21/21 全录徽记与称号提示、20/21 锁定与支线不计、全录纪念卷 21/21/42/126 与只读收卷、两座炉土贡选单与真实扣料、错门不扣料、模板注释不漏出、抄经卡代纸入口/底部选单/真扣土贡与残页不动、灵材谱抄经小志与签名原用说明、落签器铭勾选默认开/取消/成功展示/仍只扣 1 晶、行囊器铭角标有/无且不占位。
- 存档测试必须覆盖：旧档无 `postTributes` → 空账；非法地域/非本地土贡 id 剔除；旧档无 `tributeUses` → 空账；抄经账保留、签名/假 id 剔除；次数夹回上限；转世清空；器铭落盘往返保留、非法器铭只清本身不连累签名。
- 构建后必须检查：`归墟纪/index.html` 为单文件最新版，`归墟纪-taptap-h5.zip` 内含同一份 JS/CSS，且含土贡入炉、抄经代纸、落签器铭与器铭角标字符串。

### 5.4 退出条件

本轮可交付需同时满足：

- V1–V18 与表 V-01–V-20 全部通过；V9 在测试机达标；
- 针对性测试与 `npm run check` 通过；
- H5 单文件 / TapTap zip 重建完成；
- 人工冒烟没有 P0（遮挡、无法点击、底栏丢失、存档异常）。

## 六、已知限制

- 本轮是 Chromium 模拟 5 档 CSS 视口 + 3 个 DPR/UA 档位，不是 3 台物理设备；Safari 的 `env(safe-area-inset-*)`、软键盘与惯性滚动仍需真机确认。
- 本机 Edge 100 渲染进程 `STATUS_BREAKPOINT`，因此不作为验收浏览器；这不是页面代码错误。
- 320px 下二级页签为保证当前项完整可见，左侧会露出半格相邻页签，已用 14px 渐隐处理；这是横向滚动的预期形态，不是布局溢出。
- 性能数据是同机 headless 基线，不代表所有低端机；真机以“连续滚动不掉到 45fps 以下、无连续长任务”作为人工门槛。

## 七、荒驿灯火（2026-11-30 增补）

### 7.1 入口与流程

- 入口条件：荒驿地标 `type='post'` 且本地问土已有记录；未问土、非荒驿不出现。
- 入口位置：荒驿问土区块之后，独立一行「夜宿荒驿 · 3–5 分钟 · 无奖励」；不挤压问土按钮。
- 进入后：全屏覆盖层，标题「荒驿灯火」、碎片 `0/3`、灯「未亮」、提灯人对话、9×7 地图、动作键、44px 方向键。
- 完成：三枚各拾一次 → 回灯台相邻格点灯 → 结束卡「荒驿灯火已续」→「再入梦」/「离开」。
- 退出：`Esc` 或「离开」；关闭后 `body` 滚动还原、焦点回入口按钮，可再次打开。

### 7.2 三档视口

| 视口 | 覆盖层 | 格子 | 方向键 | 横向溢出 | 结束卡 |
|---|---|---|---|---|---|
| 320×568 | 296×489.4，y=39.3，bottom=528.7 | 30.2×30.2 | 44×44 | false | 按钮在视口内 |
| 390×844 | 360×539.1，y=152.4，bottom=691.6 | 37.3×37.3 | 44×44 | false | 按钮在视口内 |
| 768×1024 | 360×539.1，居中 x=204 | 37.3×37.3 | 44×44 | false | 按钮在视口内 |

- 320/390/768 的 `body` 均为 `overflow:hidden`；退出后恢复原值。
- 结束后焦点落在「再入梦」；关闭后回到「夜宿荒驿」入口。

### 7.3 生产与离线

- 生产 H5 390×844：真实入口 → 接任务 → 三枚 → 点灯 → 结束卡 → 离开；`count=3`、`lit=1`、`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 退出后：`dialog=false`、`bodyOverflow=""`、`entryStill=true`。
- 离线 `file://` 360×740：完整一轮可通，`count=3`、`lit=1`、`overflowX=false`、`pageerror=0`。
- 产物字符串含「荒驿灯火」「夜宿荒驿」「3–5 分钟 · 无奖励」「天晶碎片」。

### 7.4 性能

- 390×844、覆盖层打开、120 帧：平均 16.54ms、P95 16.80ms、最大 16.80ms、Long Task 0、DOM 344、Heap 23.4MB；满足任务书 8.3 的 ≤16.7ms / P95 ≤16.8ms / DOM ≤650。

### 7.5 截图与指标

- `h5-production-pixel-entry-390x844.png`：荒驿问土后的入口。
- `h5-production-pixel-initial-390x844.png`：覆盖层初态。
- `h5-production-pixel-done-390x844.png`：结束卡。
- `h5-production-pixel-320x568.png` / `h5-production-pixel-768x1024.png`：窄屏与平板。
- `h5-file-pixel-entry-360x740.png` / `h5-file-pixel-initial-360x740.png` / `h5-file-pixel-done-360x740.png`：离线单文件。
- 指标：`h5-production-pixel.json`、`h5-file-pixel.json`。

### 7.6 本轮测试口径

```powershell
npm run type-check
npx vitest run src/core/pixelQuest.spec.ts src/components/PixelQuestDialog.render.spec.ts src/views/GridExploreView.render.spec.ts
npm run check
npm run build:h5
node scripts/pack-taptap.mjs
```

- 状态机 21 项、组件 8 项、入口 3 项、设置存储 2 项；全量 **290 文件 / 3365 项**。
- 必须覆盖：地图尺寸/边界/碰撞、接任务前不可拾、不自动拾取、重复拾取、三枚齐、点灯禁用/完成/锁定、重置、路径连通、入口仅荒驿问土后出现、`open` 切换锁滚、Esc/关闭、结束后聚焦。
- 已知限制：立绘牌在 30px 格内是“可辨认的圆形牌”，不是严格像素行走图；真机触感仍需人工冒烟。

### 7.7 设置页开关（2026-12-01 增补）

- 设置页「荒驿灯火 / PIXEL」卡：默认开启，`data-toggle="pixelQuestOn"`；关闭只隐藏入口，不影响荒驿问土、土贡、主线、战斗与奖励。
- 偏好落在 `guixu.settings`，不写玩法分片；小样碎片/点灯状态仍只在组件内。
- 生产 H5 390×844：卡 366×168.7，开关 `已开启 → 已关闭 → 已开启`；关闭后 6 秒落盘 `pixelQuestOn:false`；荒驿入口 `false → true`；`overflowX=false`、`pageerror=0`。
- 生产 H5 320×568：卡 300×165.4，`overflowX=false`。
- 截图：`h5-production-pixel-settings-390x844.png`、`h5-production-pixel-settings-320x568.png`；指标 `h5-production-pixel-settings.json`。
- 回归：`settings.spec.ts` 6 项、`GridExploreView.render.spec.ts` 17 项、`contentWiring.spec.ts` 36 项、全量 290/3365 全绿。

### 7.8 第二夜双灯（2026-12-01 增补）

- 第一夜完成后出现「第一盏灯亮了」卡：`续第二盏 / 再入梦 / 离开`，焦点落续灯；第二夜换守渡人、灯油 3/3、渡口灯，终局「双灯已亮」。
- 状态机：`pixelQuest.spec.ts` 28 项；组件：`PixelQuestDialog.render.spec.ts` 10 项；全量 **290 文件 / 3374 项**全绿。
- 生产 H5 390×844：第一夜 `continueBtn 250.7×34`、`focusContinue=true`；第二夜 `act=2`、`灯油 0/3`、`双灯 1/2`；终局 `双灯 2/2`、`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 生产 H5 320×568：shell 296×489.4；续灯按钮 254×34、底 305.1；终局按钮底 325.1；无溢出。
- 生产 H5 768×1024：shell 360×539.1、x=204；第二夜无横向溢出。
- 离线 `file://` 360×740：第一夜 → 续灯 → 灯油 3/3 → 双灯 2/2；`focusContinue=true`、`focusReplay=true`、`pageerror=0`。
- 性能 390×844 120 帧：第一夜 avg 16.57ms / P95 16.80ms；第二夜 avg 16.48ms / P95 16.80ms；Long Task 0；DOM 345/351；Heap 23.4MB。
- 截图：`h5-production-pixel-double-first-390x844.png`、`h5-production-pixel-double-act2-390x844.png`、`h5-production-pixel-double-final-390x844.png`、`h5-production-pixel-double-first-320x568.png`、`h5-production-pixel-double-final-320x568.png`、`h5-production-pixel-double-act2-768x1024.png`、`h5-file-pixel-double-first-360x740.png`、`h5-file-pixel-double-final-360x740.png`。
- 指标：`h5-production-pixel-double.json`、`h5-file-pixel-double.json`。

### 7.9 独立短梦「雪灯夜」（2026-12-01 增补）

- 荒驿入口并列「夜宿荒驿」与「雪灯夜」；雪灯夜独立开局，`act=3`，扫雪人/两块火炭/雪灯 `1/1`。
- 状态机 `pixelQuest.spec.ts` 34 项；组件 12 项；入口 18 项；全量 **290 文件 / 3383 项**全绿。
- 生产 H5 390×844：入口雪灯按钮 324×46；`scene=snow`、`火炭 0/2`、`雪灯 0/1`；终局 `finalKind=snow`、`火炭 2/2`、`雪灯 1/1`、`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 生产 320×568：终局 shell 296×489.4，按钮 124×34、底 325.1；无溢出。
- 生产 768×1024：shell 360×539.1、x=204；无溢出。
- 离线 `file://` 360×740：雪灯夜完整可通，`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 性能 390×844 120 帧：avg 16.52ms / P95 16.80ms；Long Task 0；DOM 357；Heap 24.8MB。
- 截图：`h5-production-pixel-snow-entry-390x844.png`、`h5-production-pixel-snow-initial-390x844.png`、`h5-production-pixel-snow-final-390x844.png`、`h5-production-pixel-snow-final-320x568.png`、`h5-production-pixel-snow-initial-320x568.png`、`h5-production-pixel-snow-initial-768x1024.png`、`h5-file-pixel-snow-initial-360x740.png`、`h5-file-pixel-snow-final-360x740.png`。
- 指标：`h5-production-pixel-snow.json`、`h5-file-pixel-snow.json`、`h5-production-pixel-snow-perf.json`。

### 7.10 雪灯变体「风雪加大」（2026-12-01 增补）

- 不新增荒驿第三个入口；只从雪灯终局卡「风雪加大」进入 `act=4`，仍为独立短梦，不发奖励、不写玩法字段。
- act4 沿用雪夜 9×7 图，第 5 行改 `T..EPP..T`；火炭 `(2,4)/(6,4)/(3,5)`，雪灯仍 `(4,6)`；HUD `火炭 0/3 · 雪灯 0/1`。
- 状态机 `pixelQuest.spec.ts` 38 项；组件 14 项；入口 18 项；全量 **290 文件 / 3389 项**全绿。
- 生产 H5 430×932（DPR 3 / touch）：雪灯终局「风雪加大」250×34、`focusSnowPlus=true`；act4 `scene=snow-plus`、`火炭 0/3`；终局 `finalKind=snow-plus`、`火炭 3/3`、`雪灯 1/1`、`focusReplay=true`、`overflowX=false`、`pageerror=0`。
- 生产 390×844：风雪终局 shell 360×539.1、按钮 122.4×34；320×568：shell 296×489.4、按钮 124×34、底 324.1；768×1024：shell 360×539.1、x=204；无横向溢出。
- 离线 `file://` 360×740：雪灯 → 风雪加大 → 三块火炭 → 点灯 → `finalKind=snow-plus`、`focusReplay=true`、`errors=[]`；再入梦仍 `act=4`。
- 性能 390×844 120 帧：avg 16.58ms / P95 16.70ms；Long Task 0；DOM 359；Heap 24.8MB。
- 视觉：斜雪 + 风线 + 灯亮暖光；`prefers-reduced-motion` 停动画；覆盖层补 `safe-area-inset-*`；棋盘/方向键 `touch-action: manipulation`。
- 截图：`h5-production-pixel-snow-plus-initial-430x932.png`、`h5-production-pixel-snow-plus-final-430x932.png`、`h5-production-pixel-snow-plus-final-390x844.png`、`h5-production-pixel-snow-plus-final-320x568.png`、`h5-production-pixel-snow-plus-final-768x1024.png`、`h5-production-pixel-snow-plus-replay-430x932.png`、`h5-file-pixel-snow-plus-initial-360x740.png`、`h5-file-pixel-snow-plus-final-360x740.png`。
- 指标：`h5-production-pixel-snow-plus.json`、`h5-file-pixel-snow-plus.json`、`h5-production-pixel-snow-plus-perf.json`。

### 7.11 只读「灯录」（2026-12-01 增补）

- 入口：两张小样卡下方一行「灯录 · 已亮 N/3」，不新增第三张整卡；与 `pixelQuestOn` 同开关。
- 记录：`settings.lampSeen`（`guixu.settings` 分片），只在整局走完时记；双灯 → 1/3、雪灯 → 2/3、风雪 → 3/3，重复完成不增。
- 灯录只读：不发灵石/土贡/道韵/修为、不扣体力、不写玩法分片、不进战斗；未点亮只给一句念想。
- 测试：新增 `lampRecord.spec.ts` 6 项、`LampRecordDialog.render.spec.ts` 8 项；`GridExploreView.render.spec.ts` 18→20、`settings.spec.ts` +2；全量 **292 文件 / 3407 项**全绿。
- 生产 H5 430×932：shell 360×314.4、卡片 334×68.1、关闭 40×32；`0/3 → 1/3 → 2/3 → 3/3`、`focusClose=true`、`overflowX=false`、`pageerror=0`。
- 390×844 / 320×568 / 768×1024：shell 360 / 296 / 360，卡片 334 / 270；无横向溢出；Esc 后 `body overflow=""`、焦点回入口。
- 刷新：`lampSeen=["double","snow","snow-plus"]` 保留，入口仍 `3/3`。
- 离线 `file://` 360×740：`0/3`、shell 336×314.4、可开可关、`errors=[]`。
- 性能 390×844 120 帧（灯录打开）：avg 16.54ms / P95 16.80ms；Long Task 0；DOM 265；Heap 24.8MB。
- 截图：`h5-production-lamp-record-empty-430x932.png`、`h5-production-lamp-record-double-430x932.png`、`h5-production-lamp-record-snow-430x932.png`、`h5-production-lamp-record-full-{430x932,390x844,320x568,768x1024}.png`、`h5-production-lamp-record-closed-430x932.png`、`h5-production-lamp-record-reload-430x932.png`、`h5-file-lamp-record-initial-360x740.png`、`h5-file-lamp-record-closed-360x740.png`。
- 指标：`h5-production-lamp-record.json`、`h5-file-lamp-record.json`、`h5-production-lamp-record-perf.json`。

### 7.12 灯录「题记」（2026-12-01 增补）

- 三灯全亮（3/3）才出现「合灯」题记：标题 + 两行正文 + 脚注，纯文字，不发奖励、不加按钮、不引新字段。
- 0/3、1/3、2/3 均无题记节点；随 `lampSeen` 变化实时增减。
- 测试：`lampRecord.spec.ts` 6→8、`LampRecordDialog.render.spec.ts` 8→11、`GridExploreView.render.spec.ts` 补 1/3 断言；全量 **292 文件 / 3412 项**全绿。
- 生产 430×932：3/3 shell 360×410.1、题记 334×87.8；2/3 shell 360×314.4、无题记；`overflowX/Y=false`、`pageerror=0`。
- 390×844 / 320×568 / 768×1024：shell 高 410.1；320 下 bottom 489.1（在 568 内），三档均无溢出。
- 离线 `file://` 360×740：题记出现、Esc 关闭、`errors=[]`。
- 性能 390×844 120 帧（题记在场）：avg 16.63ms / P95 16.80ms、Long Task 0、DOM 273、Heap 24.8MB。
- 截图：`h5-production-lamp-inscription-none-430x932.png`、`h5-production-lamp-inscription-430x932.png`、`h5-production-lamp-inscription-{390x844,320x568,768x1024}.png`、`h5-file-lamp-inscription-360x740.png`。
- 指标：`h5-production-lamp-inscription.json`、`h5-file-lamp-inscription.json`。

### 7.13 短屏兜底与真机冒烟稿（2026-12-01 增补）

- 灯录外壳加 `max-height:100%` + 内部滚动；头部（标题 +「合上」）`sticky top-0`，滚到底也能一键关；正常屏无滚动条。
- 短屏 320×420：外壳 396 高、`scrollHeight 414 > clientHeight 394` 可滚、关闭键始终在视口（37–69）、`overflowX/Y=false`、`pageerror=0`。
- 320×568：外壳 416.1、不出现滚动条；430×932：416.1，与常规屏一致。
- 离线 `file://` 320×420：可滚、可开可关、`errors=[]`。
- 新增真机冒烟稿 `docs/qa/visual/device-smoke.md`：设备矩阵、12 项步骤、判定标准、记录表、失败模板、已知取舍。
- 测试：组件 11→12；全量 **292 文件 / 3413 项**全绿。
- 截图：`h5-production-lamp-shortscreen-{top,bottom,closed}-320x420.png`、`h5-production-lamp-shortscreen-normal-320x568.png`、`h5-production-lamp-shortscreen-wide-430x932.png`、`h5-file-lamp-shortscreen-320x420.png`。
- 指标：`h5-production-lamp-shortscreen.json`、`h5-production-lamp-shortscreen-normal.json`。

### 7.14 第四梦「雨夜听漏」（2026-12-01 增补）

- act5 走完 0/3 → 3/3，终局 `data-pixel-quest-final-kind="rain"`，文案「雨灯亮了。雨还在下，灯罩下没有溅到一滴。」；「再入梦」回 act5 起点 (4,1)，不落回第一夜。
- 灯录 1/4：只亮雨灯、无题记；3/4 无题记；4/4 四张卡全亮 + 题记「驿道的灯、渡口的灯、雪里的灯、雨里的灯……」。
- 生产 430×932：开局 act=5 / scene=rain / 雨层在；离场后入口「灯录 · 已亮 1/4」；`overflowX/Y=false`、`pageerror=0`。
- 320×568 / 390×844 / 430×932 / 768×1024：灯录 4/4 均无横向溢出、不出现滚动条。
- 320×420 短屏（发现并修复）：原外壳 487 高、`body` 锁滚、方向键够不到 → 外壳加 `max-height:100%`+`overflow-y:auto`，并补 `@media (max-height:560px)` 收窄棋盘、藏副标题与提示行；修后外壳 367.2（26.4–393.6）、不滚、方向键 340.6–384.6 首屏可见可点。
- 离线 `file://` 390×844：act5 走完、灯录 4/4 题记、Esc 关闭，`errors=[]`。
- 性能 320×420（雨丝动画）：120 帧 avg 16.58ms / P95 16.80ms、Long Task 0、DOM 369、Heap 26.3MB。
- 测试：新增 act5 describe 3 项，`pixelQuest.spec` +3、`PixelQuestDialog.render.spec` +2、`GridExploreView.render.spec` +1；全量 **292 文件 / 3419 项**全绿。
- 截图：`h5-production-rain-start-430x932.png`、`h5-production-rain-done-430x932.png`、`h5-production-lamp-4-lamps-1of4-430x932.png`、`h5-production-lamp-4-lamps-{4of4-430x932,390x844,320x568,768x1024}.png`、`h5-production-rain-short-fix-{top,bottom}-320x420.png`、`h5-file-rain-done-390x844.png`、`h5-file-lamp-4-lamps-390x844.png`。
- 指标：`h5-production-rain.json`、`h5-production-rain-short-fix.json`、`h5-file-rain.json`。
### 7.15 雨夜积水打湿（2026-12-01 增补）

- act5 专属轻规则：携干灯油踩檐下积水 (3,4)/(5,4) 打湿一盏，HUD 出「· 湿 1」，文案「一脚踩进积水，怀里的灯油被打湿了一盏。」；站上檐下 (2,2) 或灶边 (6,2) 烘干归零。
- 只湿干油：已湿的油再踩不叠加；任务外或身上无油不触发。
- 点灯门槛按干油算：湿着油到灯前按钮禁用，理由「还差 N 盏干灯油（有 M 盏被雨打湿，去檐下或灶边烘一烘）」。
- 亮灯反馈：雨丝层透明度 0.55 → 0.3，动画 0.9s → 1.6s；`pointer-events:none` 不变。
- 生产 430×932 全程走通：湿 → 烘干 → 2/3 → 3/3 → `final-kind=rain`；`pageerror=0`。
- 短屏 320×420：湿 1 时外壳不滚、`overflowX/Y=false`、积水点 2 个。
- 离线 `file://` 390×844：打湿与烘干均生效，`errors=[]`。
- 测试：core +1、dialog +1；全量 **292 文件 / 3421 项**全绿。
- 截图：`h5-production-rain-wet-430x932.png`、`h5-production-rain-wet-blocked-430x932.png`、`h5-production-rain-wet-320x420.png`、`h5-production-rain-lit-thin-430x932.png`、`h5-file-rain-dried-390x844.png`。
- 指标：`h5-production-rain-wet.json`、`h5-production-rain-wet-short-file.json`。
### 7.16 灯录「灯下旧事」（2026-12-01 增补）

- 已亮的灯卡可点开两行旧事，单开手风琴：切另一张自动收起，再点同一张收起；未入梦卡不响应。
- 430×932：四盏 4/4，点雨灯展开 `data-lamp-story="rain"` 两行；点风雪灯后雨灯收起、只开风雪灯；再点收起；三种状态外壳均不滚、无溢出。
- 390×844 / 768×1024：展开不滚动、`overflowX/Y=false`。
- 320×568：展开后 `scrollable=true`（此前不滚），头部与「合上」常驻、关闭键可点；320×420 同样可滚可关。
- 离线 `file://` 390×844：展开雨灯旧事；Esc 关闭后重开 `openCards=[]`，不残留。
- 测试：`lampRecord.spec` +1（四段 story 结构）、`LampRecordDialog.render.spec` +2（展开/收起/切换、未亮卡不响应）；全量 **292 文件 / 3424 项**全绿。
- 截图：`h5-production-lamp-story-rain-430x932.png`、`h5-production-lamp-story-snow-plus-430x932.png`、`h5-production-lamp-story-320x568.png`、`h5-production-lamp-story-320x420.png`、`h5-production-lamp-story-768x1024.png`、`h5-file-lamp-story-390x844.png`。
- 指标：`h5-production-lamp-story.json`、`h5-file-lamp-story.json`。
### 7.17 灯录封页与收束句（2026-12-01 增补）

- 封页「荒驿灯录 · 四夜」只在 4/4 出现，位于标题与列表之间；3/4 无。
- 收束句「旧事也都翻过了，睡罢。」只在四盏全亮 + 四段旧事都翻开过时出现；翻 1～3 段不出现。
- 430×932：4/4 封页在、题记在、收束句未出（shell 566 高、不滚）；依次翻四段后 625 高、不滚，收束句出现；关掉重开回 566、收束句归零。
- 390×844 / 768×1024：566 高不滚、无溢出。
- 320×568：4/4 时 566 > 542，需滚动；头部与「合上」常驻、关闭键可点。320×420：566 高、可滚可关。
- 离线 `file://` 390×844：封页与收束句正常，Esc 关闭后重开 `afterword=null`。
- 测试：`LampRecordDialog.render.spec` +2（封页显隐、收束句触发与重开归零）；全量 **292 文件 / 3426 项**全绿。
- 截图：`h5-production-lamp-cover-430x932.png`、`h5-production-lamp-afterword-430x932.png`、`h5-production-lamp-cover-320x568.png`、`h5-production-lamp-cover-320x420.png`、`h5-file-lamp-afterword-390x844.png`。
- 指标：`h5-production-lamp-cover.json`、`h5-file-lamp-cover.json`。
### 7.18 灯录首屏与重开复位（2026-12-01 增补）

- 320×568：4/4 + 封页 + 四卡 + 题记整卡 **521px < 542**，一屏放满、不出现初始滚动；封页不被标题栏压住（几何校验 head.bottom 67 < cover.top 72）。
- 320×420：整卡 521 > 394，内部滚动可滚；滚到底 `scrollTop=127`，关闭重开后 `scrollTop=0`。
- 430×932 / 390×844 / 768×1024：566px 不滚、无横向溢出，页脚「只记梦，不取物 · 不发奖励 · 不进战斗」正常显示（短屏 ≤620px 高时才收起）。
- 副标题：3/4 为「只记梦，不取物 · 3/4」；4/4 为「… · 4/4 · 已翻 0/4」，翻一张变 1/4，四张翻完 4/4 并出收束句；关掉重开回 0/4。
- 滚动中标题栏 sticky 贴住外壳上边缘，上边缘无内容缝（截图 `h5-production-lamp-cover-320x420-scrolled.png`）。
- 离线 `file://` 390×844 同值，`errors=[]`。
- 测试：`LampRecordDialog.render.spec` +2（副标题进度、重开复位）；全量 **292 文件 / 3428 项**。
- 截图：`h5-production-lamp-cover-320x568.png`（改后）、`h5-production-lamp-cover-320x420-scrolled.png`（新增）。
### 7.19 入口「还差哪一夜」（2026-12-01 增补）

- 位于两张小样卡之后、雨夜/灯录行之前，`data-lamp-entry-hint="1"`，同时带 `data-lamp-seen`。
- 文案：0/4「四夜一盏未点…」；1/4「已亮 1/4；还差「渡口灯」「风雪灯」「雨灯」。」；3/4「已亮 3/4；只差「雨灯」那一夜。」；4/4「四夜的灯都点过了；灯录里还留着几段旧事。」
- 记录变化即时刷新（`settings.lampSeen` 改动后无需重开界面）。
- 320×568：单行 15px、无横向溢出；430×932 同；离线 `file://` 390×844 同值，`errors=[]`。
- 全量 **292 文件 / 3431 项**。
- 截图：`h5-production-lamp-hint-430x932.png`（0/4）、`h5-production-lamp-hint-4of4-430x932.png`（4/4）、`h5-production-lamp-hint-320x568.png`（1/4）。
### 7.20 雨夜入口的「新」角标（2026-12-01 增补）

- 雨灯未亮（0/4、3/4）：入口标题行末尾出现 8px 描边「新」，`data-pixel-rain-new="1"`、按钮 `data-rain-new="1"`。
- 点亮雨灯（4/4）：角标消失，`data-pixel-rain-new` 查不到，按钮 `data-rain-new="0"`。
- 320×568：入口按钮高 43px 未变（不影响行距），角标完整落在按钮内、无截断、无横向溢出；430×932 同。
- 离线 `file://` 390×844：1/4 时有「新」，`errors=[]`。
- 全量 **292 文件 / 3432 项**。
- 截图：`h5-production-rain-new-430x932.png`、`h5-production-rain-new-320x568.png`。
### 7.21 雨夜「第二阵」（2026-12-01 增补）

- 触发条件：`phase=quest`、踩在 `wetSpots`、`dryOilCount===0`。手里有干油时仍走“打湿一盏”。
- 触发后：消息「雨又紧了一阵，檐下那圈干地缩了缩。」；`data-pixel-gust="1"`、`data-pixel-gust-count=1`；`.pq-gust` 在棋盘上；雨丝 `opacity .55 → .9`、`animation-duration .9s → .42s`。
- 1.4 秒后自动回落：`gust=0`、`opacity .55`、`duration .9s`；油数不变（1/3、湿 1）。
- 未接任务或其它三幕：`gustCount` 恒 0，无 `.pq-gust`。
- 离线 `file://` 390×844 同值，`errors=[]`。
- 全量 **292 文件 / 3433 项**（core +1、渲染 +0 断言并入既有用例）。
- 截图：`h5-production-rain-gust-430x932.png`。### 7.22 雨夜底噪：现场合成的雨声（2026-12-01 增补）

- 开雨夜入口（`sfxOn=true`）：棋盘 `data-pixel-rain-amb="1"`；无任何音频文件，`createBuffer` 现场生成 3 秒粉噪声，highpass 420 / lowpass 5200。
- 走到打湿（「湿 1」）与触发第二阵时 `amb` 保持 `1`（不重建节点）；第二阵落回后仍为 `1`。
- 关闭覆盖层：棋盘 DOM 撤掉（`amb=null`），底噪停；再开一局 `amb=1`，不残留、不叠层。
- `sfxOn=false`：`amb=0`，整场不出声；接任务、走格、踩水文案照常，`errors=[]`。
- 灯亮压一档（增益 ×0.55）、第二阵抬一档（×1.6，1.4s 后落回），淡入 0.9s / 淡出 0.7s，基准 0.075 低于 BGM。
- 离线 `file://` 390×844：`fileIntro.amb=1`、`fileGust.amb=1`，`errors=[]`。
- 全量 **293 文件 / 3440 项**（新增 `rainAmbience.spec` 7 项）。
- 截图：`h5-production-rain-amb-430x932.png`；数据 `h5-production-rain-amb.json`、`h5-file-rain-amb.json`。### 7.23 灯火三声：拾取 / 烘干 / 点灯（2026-12-01 增补）

- 用 `createOscillator` 计数验证真实发声节点（不是控制台日志）：入口 2 → 接任务 2（不响）→ 拾檐下 4（+2）→ 踩水打湿 4（+0）→ 站回檐下烘干 5（+1）→ 拾灶边 7 → 拾旧舟 9 → 点灯 11（+2，`data-pixel-quest-lit` 0→1）。
- 三记音一次动作只响一下：点灯 > 拾取 > 烘干 判定优先级，不叠音、不误响。
- `sfxOn=false` 同路径走完整一局：计数 11 → 11，一个节点都不新建；文案与玩法结果不变。
- 离线 `file://` 390×844：同一串 2/4/5/7/9/11，`errors=[]`。
- 全量 **293 文件 / 3442 项**（`sfx.spec` 扩到 11 个 id，+2 项）。
- 截图：`h5-production-quest-sfx-430x932.png`；数据 `h5-production-quest-sfx.json`、`h5-file-quest-sfx.json`。